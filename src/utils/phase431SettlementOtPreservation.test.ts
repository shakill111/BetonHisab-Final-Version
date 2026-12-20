import test from 'node:test';
import assert from 'node:assert/strict';
import { RMG_2026_GRADES } from '../data/rmgReference';
import type { AttendanceRecord, OvertimeRecord, PaySlip, WorkerProfile } from '../types/rmg';
import { roundCurrency } from './calculations';
import {
  calculateFinalSettlement,
  reconcileAppDataForSettlement,
} from './finalSettlementEngine';
import { calculateMonthSalary } from './salaryEngine';

const grade4 = RMG_2026_GRADES[3]; // ৳17,000 gross, ৳9,180 basic, ৳88.27/hr OT
const RATE = 88.27;
const SNACK = 40;
const NIGHT = 100;

const profile: WorkerProfile = {
  id: 'u-p431',
  full_name: 'Phase 4.3.1 Worker',
  company_id: 'comp-1',
  branch: 'Main',
  worker_id: 'RMG-P431',
  join_date: '2024-01-01',
  wage_schedule_id: 'rmg-2026',
  grade_id: grade4.id,
  base_salary: 17000,
  custom_ot_rate: null,
  attendance_bonus: 300,
  target_bonus: 0,
  festival_bonus: 9180,
  snack_bill_rate: SNACK,
  night_bill_rate: NIGHT,
};

function runSettlementFromRecon(
  recon: ReturnType<typeof reconcileAppDataForSettlement>,
  overrides?: Partial<Parameters<typeof calculateFinalSettlement>[0]>
) {
  return calculateFinalSettlement({
    joinDate: '2024-01-01',
    separationDate: '2026-12-31',
    basicWage: recon.basicWage,
    dearnessAllowance: recon.dearnessAllowance,
    grossSalary: recon.grossSalary,
    hourlyOtRate: recon.hourlyOtRate,
    separationReason: 'resignation',
    noticeServedOrGiven: true,
    gratuityPolicy: 'statutory',
    unavailedEarnedLeaveDays: 0,
    pendingWorkedDays: recon.unpaid.pendingWorkedDays,
    pendingOtHours: recon.unpaid.pendingOtHours,
    pendingOtAmount: recon.unpaid.pendingOtAmount,
    pendingAllowances: recon.unpaid.pendingAllowances,
    uncertainOtDates: recon.unpaid.uncertainOtDates,
    ...overrides,
  });
}

test('P4.3.1-01: Unknown legacy OT amount in an unpaid month survives intact into Final Settlement', () => {
  const attendance: AttendanceRecord[] = [
    { id: 'a1', user_id: 'u-p431', date: '2026-12-01', status: 'present', note: '', is_holiday_adjustment: false },
  ];
  // 2h * 88.27 = 176.54 (pure), 216.54 (+snack), 316.54 (+both).
  // Stored 150 matches NONE of them -> unknown_legacy! Must remain exactly 150.
  const overtime: OvertimeRecord[] = [
    {
      id: 'o-legacy',
      user_id: 'u-p431',
      date: '2026-12-01',
      hours: 2,
      snack_bill: true,
      night_bill: true,
      calculated_amount: 150,
    },
  ];

  const recon = reconcileAppDataForSettlement({
    userId: 'u-p431',
    joinDate: '2024-01-01',
    separationDate: '2026-12-31',
    profile,
    grade: grade4,
    attendance,
    overtime,
    leaves: [],
    paySlips: [],
  });

  assert.equal(recon.unpaid.pendingOtHours, 2);
  assert.equal(recon.unpaid.pendingOtAmount, 150);
  assert.equal(recon.unpaid.pendingSnackAllowance, 0);
  assert.equal(recon.unpaid.pendingNightAllowance, 0);
  assert.equal(recon.unpaid.pendingSnackNightPay, 0);
  assert.equal(recon.unpaid.pendingFinalRecognizedOtAmount, 150);
  assert.deepEqual(recon.unpaid.uncertainOtDates, ['2026-12-01']);
  assert.ok(recon.unpaid.otWarnings.includes('unknown_stored_amount_provenance'));
  assert.equal(recon.lifetimeStats.snackCount, 0);
  assert.equal(recon.lifetimeStats.nightCount, 0);
  assert.equal(recon.lifetimeStats.totalOtAndBillPay, 150);

  const settlement = runSettlementFromRecon(recon);
  assert.equal(settlement.pendingOtAmountSource, 'authoritative_resolved');
  assert.equal(settlement.pendingOtAmount, 150);
  assert.equal(settlement.pendingAllowances, 0);
  assert.equal(roundCurrency(settlement.pendingOtAmount + settlement.pendingAllowances), 150);
  assert.deepEqual(settlement.uncertainOtDates, ['2026-12-01']);
});

test('P4.3.1-02: Historical stored pure OT amount at an old rate is NOT replaced by the current hourly rate', () => {
  const attendance: AttendanceRecord[] = [
    { id: 'a1', user_id: 'u-p431', date: '2026-12-02', status: 'present', note: '', is_holiday_adjustment: false },
  ];
  // Stored 193.26 = 3h * 64.42 (old 2023 RMG Grade 4 rate) vs current 3h * 88.27 = 264.81.
  const overtime: OvertimeRecord[] = [
    {
      id: 'o-old-rate',
      user_id: 'u-p431',
      date: '2026-12-02',
      hours: 3,
      snack_bill: false,
      night_bill: false,
      calculated_amount: 193.26,
    },
  ];

  const recon = reconcileAppDataForSettlement({
    userId: 'u-p431',
    joinDate: '2024-01-01',
    separationDate: '2026-12-31',
    profile,
    grade: grade4,
    attendance,
    overtime,
    leaves: [],
    paySlips: [],
  });
  const settlement = runSettlementFromRecon(recon);

  // Must preserve 193.26, NOT recalculate to 3 * 88.27 = 264.81!
  assert.equal(recon.unpaid.pendingOtAmount, 193.26);
  assert.equal(recon.unpaid.pendingFinalRecognizedOtAmount, 193.26);
  assert.equal(settlement.pendingOtAmount, 193.26);
  assert.equal(roundCurrency(settlement.pendingOtAmount + settlement.pendingAllowances), 193.26);
  assert.equal(recon.lifetimeStats.totalOtAndBillPay, 193.26);
});

test('P4.3.1-03: Stored OT including snack allowance is NOT double-counted in Final Settlement', () => {
  const attendance: AttendanceRecord[] = [
    { id: 'a1', user_id: 'u-p431', date: '2026-12-03', status: 'present', note: '', is_holiday_adjustment: false },
  ];
  const storedTotal = roundCurrency(3 * RATE + SNACK); // 304.81
  const overtime: OvertimeRecord[] = [
    {
      id: 'o-snack',
      user_id: 'u-p431',
      date: '2026-12-03',
      hours: 3,
      snack_bill: true,
      night_bill: false,
      calculated_amount: storedTotal,
    },
  ];

  const recon = reconcileAppDataForSettlement({
    userId: 'u-p431',
    joinDate: '2024-01-01',
    separationDate: '2026-12-31',
    profile,
    grade: grade4,
    attendance,
    overtime,
    leaves: [],
    paySlips: [],
  });
  const settlement = runSettlementFromRecon(recon);

  assert.equal(recon.unpaid.pendingOtAmount, 264.81);
  assert.equal(recon.unpaid.pendingSnackAllowance, 40);
  assert.equal(recon.unpaid.pendingNightAllowance, 0);
  assert.equal(recon.unpaid.pendingSnackNightPay, 40);
  assert.equal(recon.unpaid.pendingFinalRecognizedOtAmount, storedTotal);
  assert.equal(settlement.pendingOtAmount, 264.81);
  assert.equal(settlement.pendingAllowances, 40);
  assert.equal(roundCurrency(settlement.pendingOtAmount + settlement.pendingAllowances), storedTotal);
});

test('P4.3.1-04: Stored OT including night allowance is NOT double-counted in Final Settlement', () => {
  const attendance: AttendanceRecord[] = [
    { id: 'a1', user_id: 'u-p431', date: '2026-12-05', status: 'present', note: '', is_holiday_adjustment: false },
  ];
  const storedTotal = roundCurrency(7 * RATE + NIGHT); // 717.89
  const overtime: OvertimeRecord[] = [
    {
      id: 'o-night',
      user_id: 'u-p431',
      date: '2026-12-05',
      hours: 7,
      snack_bill: false,
      night_bill: true,
      calculated_amount: storedTotal,
    },
  ];

  const recon = reconcileAppDataForSettlement({
    userId: 'u-p431',
    joinDate: '2024-01-01',
    separationDate: '2026-12-31',
    profile,
    grade: grade4,
    attendance,
    overtime,
    leaves: [],
    paySlips: [],
  });
  const settlement = runSettlementFromRecon(recon);

  assert.equal(recon.unpaid.pendingOtAmount, 617.89);
  assert.equal(recon.unpaid.pendingSnackAllowance, 0);
  assert.equal(recon.unpaid.pendingNightAllowance, 100);
  assert.equal(recon.unpaid.pendingSnackNightPay, 100);
  assert.equal(recon.unpaid.pendingFinalRecognizedOtAmount, storedTotal);
  assert.equal(roundCurrency(settlement.pendingOtAmount + settlement.pendingAllowances), storedTotal);
});

test('P4.3.1-05: Stored OT including both snack and night allowances is NOT double-counted in Final Settlement', () => {
  const attendance: AttendanceRecord[] = [
    { id: 'a1', user_id: 'u-p431', date: '2026-12-07', status: 'present', note: '', is_holiday_adjustment: false },
  ];
  const storedTotal = roundCurrency(8 * RATE + SNACK + NIGHT); // 846.16
  const overtime: OvertimeRecord[] = [
    {
      id: 'o-both',
      user_id: 'u-p431',
      date: '2026-12-07',
      hours: 8,
      snack_bill: true,
      night_bill: true,
      calculated_amount: storedTotal,
    },
  ];

  const recon = reconcileAppDataForSettlement({
    userId: 'u-p431',
    joinDate: '2024-01-01',
    separationDate: '2026-12-31',
    profile,
    grade: grade4,
    attendance,
    overtime,
    leaves: [],
    paySlips: [],
  });
  const settlement = runSettlementFromRecon(recon);

  assert.equal(recon.unpaid.pendingOtAmount, 706.16);
  assert.equal(recon.unpaid.pendingSnackAllowance, 40);
  assert.equal(recon.unpaid.pendingNightAllowance, 100);
  assert.equal(recon.unpaid.pendingSnackNightPay, 140);
  assert.equal(recon.unpaid.pendingFinalRecognizedOtAmount, storedTotal);
  assert.equal(roundCurrency(settlement.pendingOtAmount + settlement.pendingAllowances), storedTotal);
});

test('P4.3.1-06: Monthly Salary and Final Settlement reconcile to exact same pendingOtAmount + pendingAllowances', () => {
  const attendance: AttendanceRecord[] = [
    '2026-12-01',
    '2026-12-02',
    '2026-12-03',
    '2026-12-05',
    '2026-12-06',
  ].map((date, idx) => ({
    id: `a-${idx}`,
    user_id: 'u-p431',
    date,
    status: 'present' as const,
    note: '',
    is_holiday_adjustment: false,
  }));

  const overtime: OvertimeRecord[] = [
    { id: 'o1', user_id: 'u-p431', date: '2026-12-01', hours: 2, snack_bill: false, night_bill: false, calculated_amount: 176.54 }, // pure
    { id: 'o2', user_id: 'u-p431', date: '2026-12-02', hours: 3, snack_bill: true, night_bill: false, calculated_amount: 304.81 }, // +snack
    { id: 'o3', user_id: 'u-p431', date: '2026-12-03', hours: 7, snack_bill: false, night_bill: true, calculated_amount: 717.89 }, // +night
    { id: 'o4', user_id: 'u-p431', date: '2026-12-05', hours: 8, snack_bill: true, night_bill: true, calculated_amount: 846.16 }, // +both
    { id: 'o5', user_id: 'u-p431', date: '2026-12-06', hours: 2, snack_bill: true, night_bill: false, calculated_amount: 155.75 }, // unknown legacy
  ];

  const monthly = calculateMonthSalary('u-p431', 12, 2026, {
    profile,
    grade: grade4,
    attendance,
    overtime,
  });
  const recon = reconcileAppDataForSettlement({
    userId: 'u-p431',
    joinDate: '2024-01-01',
    separationDate: '2026-12-31',
    profile,
    grade: grade4,
    attendance,
    overtime,
    leaves: [],
    paySlips: [],
  });
  const settlement = runSettlementFromRecon(recon);

  // Expected authoritative total = 176.54 + 304.81 + 717.89 + 846.16 + 155.75 = 2201.15
  const expectedTotal = 2201.15;
  assert.equal(roundCurrency(monthly.otAmount + monthly.snackAndNightAllowances), expectedTotal);
  assert.equal(recon.lifetimeStats.totalOtAndBillPay, expectedTotal);
  assert.equal(recon.unpaid.pendingFinalRecognizedOtAmount, expectedTotal);
  assert.equal(recon.unpaid.pendingOtAmount, monthly.otAmount);
  assert.equal(recon.unpaid.pendingSnackAllowance, monthly.snackAllowance);
  assert.equal(recon.unpaid.pendingNightAllowance, monthly.nightAllowance);
  assert.equal(recon.unpaid.pendingSnackNightPay, monthly.snackAndNightAllowances);
  assert.equal(roundCurrency(settlement.pendingOtAmount + settlement.pendingAllowances), expectedTotal);
  assert.deepEqual(settlement.uncertainOtDates, ['2026-12-06']);
  assert.deepEqual(recon.unpaid.uncertainOtDates, monthly.uncertainOtDates);
});

test('P4.3.1-07: Locked/paid months remain excluded from pending OT settlement and raw/payable hours stay separated', () => {
  const attendance: AttendanceRecord[] = [
    { id: 'a-nov', user_id: 'u-p431', date: '2026-11-10', status: 'present', note: '', is_holiday_adjustment: false },
    { id: 'a-dec', user_id: 'u-p431', date: '2026-12-10', status: 'present', note: '', is_holiday_adjustment: false },
  ];
  const overtime: OvertimeRecord[] = [
    // Locked November (must NOT appear in unpaid pending settlement)
    { id: 'o-nov', user_id: 'u-p431', date: '2026-11-10', hours: 5, snack_bill: true, night_bill: false, calculated_amount: 481.35 },
    // Unpaid December with excessive raw hours (20h -> payable 16h)
    { id: 'o-dec', user_id: 'u-p431', date: '2026-12-10', hours: 20, snack_bill: true, night_bill: true, calculated_amount: 0 },
  ];
  const lockedNovSlip: PaySlip = {
    id: 'ps-nov',
    user_id: 'u-p431',
    month_year: '2026-11',
    basic_salary: 9180,
    ot_hours: 5,
    ot_amount: 441.35,
    allowances: 40,
    attendance_bonus: 0,
    target_bonus: 0,
    festival_bonus: 0,
    deductions: 0,
    advance_deduction: 0,
    other_deduction: 0,
    net_salary: 17481.35,
    present_days: 1,
    absent_days: 0,
    locked: true,
  };

  const recon = reconcileAppDataForSettlement({
    userId: 'u-p431',
    joinDate: '2024-01-01',
    separationDate: '2026-12-31',
    profile,
    grade: grade4,
    attendance,
    overtime,
    leaves: [],
    paySlips: [lockedNovSlip],
  });
  const settlement = runSettlementFromRecon(recon);

  // Paid November excluded
  assert.equal(recon.unpaid.paidMonthsExcludedCount, 1);
  assert.equal(recon.unpaid.unpaidMonthCount, 1);
  assert.equal(recon.unpaid.unpaidMonths[0].monthYear, '2026-12');
  // Raw vs payable hours separated on unpaid December
  assert.equal(recon.unpaid.pendingRawOtHours, 20);
  assert.equal(recon.unpaid.pendingOtHours, 16);
  assert.ok(recon.unpaid.otWarnings.includes('exceeds_daily_limit_clamped'));
  // Only December (16h @ 88.27 + 40 + 100 = 1552.32) enters unpaid settlement
  const expectedDecPure = roundCurrency(16 * RATE); // 1412.32
  const expectedDecTotal = roundCurrency(expectedDecPure + SNACK + NIGHT); // 1552.32
  assert.equal(recon.unpaid.pendingOtAmount, expectedDecPure);
  assert.equal(recon.unpaid.pendingFinalRecognizedOtAmount, expectedDecTotal);
  assert.equal(roundCurrency(settlement.pendingOtAmount + settlement.pendingAllowances), expectedDecTotal);
});

test('P4.3.1-08: Manual hour-only call to calculateFinalSettlement still falls back to safeOtHours * safeOtRate', () => {
  const manual = calculateFinalSettlement({
    joinDate: '2024-01-01',
    separationDate: '2026-12-31',
    basicWage: grade4.basic_wage,
    grossSalary: 17000,
    hourlyOtRate: RATE,
    separationReason: 'resignation',
    noticeServedOrGiven: true,
    gratuityPolicy: 'statutory',
    unavailedEarnedLeaveDays: 0,
    pendingWorkedDays: 0,
    pendingOtHours: 5,
  });

  assert.equal(manual.pendingOtAmountSource, 'estimated_from_hours');
  assert.equal(manual.pendingOtAmount, roundCurrency(5 * RATE));
  assert.deepEqual(manual.uncertainOtDates, []);
});
