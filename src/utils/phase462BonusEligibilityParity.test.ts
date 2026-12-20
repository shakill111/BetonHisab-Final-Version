import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import type {
  AttendanceRecord,
  LeaveRequest,
  OvertimeRecord,
  PaySlip,
  WageGrade,
  WorkerProfile,
} from '../types/rmg';
import { calculateMonthlyPayroll } from './calculations';
import {
  calculateFinalSettlement,
  reconcileAppDataForSettlement,
} from './finalSettlementEngine';
import {
  DEFAULT_ATTENDANCE_BONUS_MIN_PRESENT_DAYS,
  evaluateAttendanceBonus,
  evaluateTargetBonus,
  resolveAttendanceBonusMinPresentDays,
  roundCurrency,
} from './salaryCore';
import { buildPaySlipMonthSummaries, calculateMonthSalary } from './salaryEngine';
import { buildYearlyReportData } from './yearlyReportEngine';

const USER_ID = 'worker-p462';

const BASE_GRADE: WageGrade = {
  id: 'grade-4',
  grade_name: 'Grade 4',
  grade_name_bn: 'গ্রেড ৪',
  basic_wage: 8000,
  house_rent: 4000,
  medical: 750,
  conveyance: 450,
  food: 1250,
  default_ot_rate: 76.92,
};

function makeProfile(overrides: Partial<WorkerProfile> = {}): WorkerProfile {
  return {
    id: USER_ID,
    full_name: 'Karim Mia',
    company_id: 'comp-1',
    custom_company_name: 'Desh Knitwear',
    branch: 'Sewing',
    worker_id: 'DK-462',
    designation: 'Operator',
    join_date: '2025-01-01',
    grade_id: BASE_GRADE.id,
    wage_schedule_id: 'rmg-2023',
    employment_category: 'worker',
    base_salary: 14450,
    dearness_allowance: 0,
    custom_ot_rate: 0,
    snack_bill_rate: 40,
    night_bill_rate: 100,
    attendance_bonus: 1000,
    target_bonus: 500,
    festival_bonus: 8000,
    ...overrides,
  };
}

function makeAttendanceSeries(params: {
  yearMonth: string;
  presentDays: number;
  absentDays?: number;
  fridayDutyDays?: number;
  holidayDutyDays?: number;
  holidayAdjustmentDays?: number;
  extraStatuses?: string[];
}): AttendanceRecord[] {
  const {
    yearMonth,
    presentDays,
    absentDays = 0,
    fridayDutyDays = 0,
    holidayDutyDays = 0,
    holidayAdjustmentDays = 0,
    extraStatuses = [],
  } = params;
  const records: AttendanceRecord[] = [];
  let day = 1;
  const nextDate = () => `${yearMonth}-${String(day++).padStart(2, '0')}`;

  for (let i = 0; i < presentDays; i++) {
    records.push({
      id: `att-p-${yearMonth}-${i}`,
      user_id: USER_ID,
      date: nextDate(),
      status: 'present',
      note: '',
      is_holiday_adjustment: false,
    });
  }
  for (let i = 0; i < fridayDutyDays; i++) {
    records.push({
      id: `att-f-${yearMonth}-${i}`,
      user_id: USER_ID,
      date: nextDate(),
      status: 'friday_duty',
      note: '',
      is_holiday_adjustment: false,
    });
  }
  for (let i = 0; i < holidayDutyDays; i++) {
    records.push({
      id: `att-h-${yearMonth}-${i}`,
      user_id: USER_ID,
      date: nextDate(),
      status: 'holiday_duty',
      note: '',
      is_holiday_adjustment: false,
    });
  }
  for (let i = 0; i < absentDays; i++) {
    records.push({
      id: `att-a-${yearMonth}-${i}`,
      user_id: USER_ID,
      date: nextDate(),
      status: 'absent',
      note: '',
      is_holiday_adjustment: false,
    });
  }
  for (let i = 0; i < holidayAdjustmentDays; i++) {
    records.push({
      id: `att-adj-${yearMonth}-${i}`,
      user_id: USER_ID,
      date: nextDate(),
      status: 'present',
      note: '',
      is_holiday_adjustment: true,
    });
  }
  for (let i = 0; i < extraStatuses.length; i++) {
    records.push({
      id: `att-extra-${yearMonth}-${i}`,
      user_id: USER_ID,
      date: nextDate(),
      // Simulating legacy/malformed non-present status record
      status: extraStatuses[i] as AttendanceRecord['status'],
      note: '',
      is_holiday_adjustment: false,
    });
  }
  return records;
}

function makePaySlip(overrides: Partial<PaySlip> & { month_year: string }): PaySlip {
  return {
    id: `slip-${overrides.month_year}`,
    user_id: USER_ID,
    basic_salary: 14450,
    ot_hours: 0,
    ot_amount: 0,
    allowances: 0,
    attendance_bonus: 1000,
    target_bonus: 500,
    festival_bonus: 0,
    deductions: 0,
    net_salary: 15950,
    present_days: 26,
    absent_days: 0,
    locked: true,
    ...overrides,
  };
}

test('P46.2-01: Attendance Bonus threshold boundaries (25, 26, 27 & custom 24)', () => {
  const profile = makeProfile({ attendance_bonus: 1000, target_bonus: 0 });

  for (const [days, expectedEligible, expectedAmount, expectedStatus] of [
    [25, false, 0, 'ineligible_days'],
    [26, true, 1000, 'eligible'],
    [27, true, 1000, 'eligible'],
  ] as const) {
    const att = makeAttendanceSeries({ yearMonth: '2026-10', presentDays: days });
    const monthly = calculateMonthSalary(USER_ID, 10, 2026, {
      profile,
      grade: BASE_GRADE,
      attendance: att,
      overtime: [],
      manualTargetBonus: 0,
    });
    const dashboard = calculateMonthlyPayroll({
      monthYear: '2026-10',
      userId: USER_ID,
      profile,
      grade: BASE_GRADE,
      attendance: att,
      overtime: [],
    });
    const recon = reconcileAppDataForSettlement({
      userId: USER_ID,
      joinDate: '2025-01-01',
      separationDate: '2026-10-31',
      profile,
      grade: BASE_GRADE,
      attendance: att,
      overtime: [],
      leaves: [],
      paySlips: [],
    });

    assert.equal(monthly.attendanceBonusMinPresentDays, DEFAULT_ATTENDANCE_BONUS_MIN_PRESENT_DAYS);
    assert.equal(monthly.attendanceBonusEligible, expectedEligible);
    assert.equal(monthly.attendanceBonus, expectedAmount);
    assert.equal(monthly.attendanceBonusStatus, expectedStatus);
    assert.equal(dashboard.attendanceBonusMinPresentDays, DEFAULT_ATTENDANCE_BONUS_MIN_PRESENT_DAYS);
    assert.equal(dashboard.attendanceBonusEarned, expectedAmount);
    assert.equal(dashboard.attendanceBonusStatus, expectedStatus);
    assert.equal(recon.unpaid.attendanceBonusIncluded, expectedAmount);
    assert.equal(recon.unpaid.unpaidMonths[0].attendanceBonusStatus, expectedStatus);
  }

  // Custom threshold: 24 days
  const att24 = makeAttendanceSeries({ yearMonth: '2026-10', presentDays: 24 });
  const customMonthly = calculateMonthSalary(USER_ID, 10, 2026, {
    profile,
    grade: BASE_GRADE,
    attendance: att24,
    overtime: [],
    attendanceBonusMinPresentDays: 24,
  });
  const customDash = calculateMonthlyPayroll({
    monthYear: '2026-10',
    userId: USER_ID,
    profile,
    grade: BASE_GRADE,
    attendance: att24,
    overtime: [],
    attendanceBonusMinPresentDays: 24,
  });
  const customRecon = reconcileAppDataForSettlement({
    userId: USER_ID,
    joinDate: '2025-01-01',
    separationDate: '2026-10-31',
    profile,
    grade: BASE_GRADE,
    attendance: att24,
    overtime: [],
    leaves: [],
    paySlips: [],
    attendanceBonusMinPresentDays: 24,
  });
  assert.equal(customMonthly.attendanceBonusMinPresentDays, 24);
  assert.equal(customMonthly.attendanceBonus, 1000);
  assert.equal(customDash.attendanceBonusMinPresentDays, 24);
  assert.equal(customDash.attendanceBonusEarned, 1000);
  assert.equal(customRecon.unpaid.attendanceBonusIncluded, 1000);
  assert.equal(customRecon.unpaid.unpaidMonths[0].attendanceBonusMinPresentDays, 24);
});

test('P46.2-02: Absence forfeits Attendance Bonus; holiday adjustments & legacy non-present statuses excluded from count; paid vs unpaid leave preserved', () => {
  const profile = makeProfile({ attendance_bonus: 1200, target_bonus: 0 });

  // 26 present + 1 absent -> forfeited
  const withAbsent = makeAttendanceSeries({
    yearMonth: '2026-10',
    presentDays: 26,
    absentDays: 1,
  });
  const mAbsent = calculateMonthSalary(USER_ID, 10, 2026, {
    profile,
    grade: BASE_GRADE,
    attendance: withAbsent,
    overtime: [],
  });
  const rAbsent = reconcileAppDataForSettlement({
    userId: USER_ID,
    joinDate: '2025-01-01',
    separationDate: '2026-10-31',
    profile,
    grade: BASE_GRADE,
    attendance: withAbsent,
    overtime: [],
    leaves: [],
    paySlips: [],
  });
  assert.equal(mAbsent.attendanceBonus, 0);
  assert.equal(mAbsent.attendanceBonusStatus, 'ineligible_absent');
  assert.equal(rAbsent.unpaid.attendanceBonusIncluded, 0);
  assert.equal(rAbsent.unpaid.unpaidMonths[0].attendanceBonusStatus, 'ineligible_absent');

  // 24 present + 2 holiday adjustments + 2 legacy status:'leave' rows -> MUST NOT reach 26!
  const withNonQualifying = makeAttendanceSeries({
    yearMonth: '2026-10',
    presentDays: 24,
    holidayAdjustmentDays: 2,
    extraStatuses: ['leave', 'leave'],
  });
  const mNonQ = calculateMonthSalary(USER_ID, 10, 2026, {
    profile,
    grade: BASE_GRADE,
    attendance: withNonQualifying,
    overtime: [],
  });
  const rNonQ = reconcileAppDataForSettlement({
    userId: USER_ID,
    joinDate: '2025-01-01',
    separationDate: '2026-10-31',
    profile,
    grade: BASE_GRADE,
    attendance: withNonQualifying,
    overtime: [],
    leaves: [],
    paySlips: [],
  });
  assert.equal(mNonQ.presentDays, 24);
  assert.equal(mNonQ.attendanceBonus, 0);
  assert.equal(mNonQ.attendanceBonusStatus, 'ineligible_days');
  assert.equal(rNonQ.unpaid.attendanceBonusIncluded, 0);
  assert.equal(rNonQ.unpaid.unpaidMonths[0].attendanceBonusStatus, 'ineligible_days');

  // Paid vs unpaid leaves stay accurately distinguished while Attendance Bonus still counts actual qualifying duty days
  const att25 = makeAttendanceSeries({ yearMonth: '2026-10', presentDays: 25 });
  const leaves: LeaveRequest[] = [
    {
      id: 'lv-paid',
      user_id: USER_ID,
      leave_type: 'casual',
      start_date: '2026-10-26',
      end_date: '2026-10-26',
      total_days: 1,
      status: 'approved',
      reason: 'Personal work',
    },
    {
      id: 'lv-unpaid',
      user_id: USER_ID,
      leave_type: 'unpaid',
      start_date: '2026-10-27',
      end_date: '2026-10-27',
      total_days: 1,
      status: 'approved',
      reason: 'Unpaid leave',
    },
  ];
  const mLeave = calculateMonthSalary(USER_ID, 10, 2026, {
    profile,
    grade: BASE_GRADE,
    attendance: att25,
    overtime: [],
    leaves,
  });
  const rLeave = reconcileAppDataForSettlement({
    userId: USER_ID,
    joinDate: '2025-01-01',
    separationDate: '2026-10-31',
    profile,
    grade: BASE_GRADE,
    attendance: att25,
    overtime: [],
    leaves,
    paySlips: [],
  });
  assert.equal(mLeave.paidLeaveDays, 1);
  assert.equal(mLeave.unpaidLeaveDays, 1);
  assert.equal(mLeave.attendanceBonus, 0);
  assert.equal(rLeave.unpaid.unpaidMonths[0].paidApprovedLeaveDays, 1);
  assert.equal(rLeave.unpaid.attendanceBonusIncluded, 0);
});

test('P46.2-03: Target Bonus is strictly decoupled from Attendance Bonus eligibility', () => {
  const profile = makeProfile({ attendance_bonus: 1000, target_bonus: 400 });

  // Case A: 20 present days + 1 absence -> Attendance Bonus = 0, Target Bonus = 400 (unverified_policy, NOT gated on attendance!)
  const att20Abs1 = makeAttendanceSeries({
    yearMonth: '2026-10',
    presentDays: 20,
    absentDays: 1,
  });
  const mA = calculateMonthSalary(USER_ID, 10, 2026, {
    profile,
    grade: BASE_GRADE,
    attendance: att20Abs1,
    overtime: [],
    manualTargetBonus: 400,
  });
  const rA = reconcileAppDataForSettlement({
    userId: USER_ID,
    joinDate: '2025-01-01',
    separationDate: '2026-10-31',
    profile,
    grade: BASE_GRADE,
    attendance: att20Abs1,
    overtime: [],
    leaves: [],
    paySlips: [],
  });
  assert.equal(mA.attendanceBonus, 0);
  assert.equal(mA.targetBonus, 0);
  assert.equal(mA.targetBonusConfigured, 400);
  assert.equal(mA.targetBonusUnverifiedAmount, 400);
  assert.equal(mA.targetBonusStatus, 'unverified_policy');
  assert.equal(mA.targetBonusPolicyVerified, false);

  assert.equal(rA.unpaid.attendanceBonusIncluded, 0);
  assert.equal(rA.unpaid.targetBonusIncluded, 0);
  assert.equal(rA.unpaid.targetBonusUnverifiedTotal, 400);
  assert.equal(rA.unpaid.hasUnverifiedTargetBonusPolicy, true);
  assert.deepEqual(rA.unpaid.unverifiedTargetBonusMonths, ['2026-10']);
  assert.equal(rA.unpaid.unpaidMonths[0].targetBonusConfigured, 400);
  assert.equal(rA.unpaid.unpaidMonths[0].targetBonus, 0);
  assert.equal(rA.unpaid.unpaidMonths[0].targetBonusUnverifiedAmount, 400);
  assert.equal(rA.unpaid.unpaidMonths[0].targetBonusStatus, 'unverified_policy');
  assert.equal(rA.unpaid.unpaidMonths[0].targetBonusPolicyVerified, false);
  assert.equal(profile.target_bonus, 400);

  // Case B: 27 present days, 0 absences, explicit targetBonusEligible = false -> Attendance Bonus = 1000, Target Bonus = 0 (verified_ineligible)
  const att27 = makeAttendanceSeries({ yearMonth: '2026-11', presentDays: 27 });
  const mB = calculateMonthSalary(USER_ID, 11, 2026, {
    profile,
    grade: BASE_GRADE,
    attendance: att27,
    overtime: [],
    manualTargetBonus: 400,
    targetBonusEligible: false,
  });
  const rB = reconcileAppDataForSettlement({
    userId: USER_ID,
    joinDate: '2025-01-01',
    separationDate: '2026-11-30',
    profile,
    grade: BASE_GRADE,
    attendance: att27,
    overtime: [],
    leaves: [],
    paySlips: [],
    targetBonusEligibleByMonth: { '2026-11': false },
  });
  assert.equal(mB.attendanceBonus, 1000);
  assert.equal(mB.targetBonus, 0);
  assert.equal(mB.targetBonusStatus, 'verified_ineligible');
  assert.equal(mB.targetBonusPolicyVerified, true);

  assert.equal(rB.unpaid.attendanceBonusIncluded, 1000);
  assert.equal(rB.unpaid.targetBonusIncluded, 0);
  assert.equal(rB.unpaid.hasUnverifiedTargetBonusPolicy, false);
  assert.equal(rB.unpaid.unpaidMonths[0].targetBonusStatus, 'verified_ineligible');
});

test('P46.2-04: Different bonus amounts, thresholds, and Target Bonus rules across multiple months', () => {
  const profile = makeProfile({ attendance_bonus: 1000, target_bonus: 500 });
  const att = [
    ...makeAttendanceSeries({ yearMonth: '2026-09', presentDays: 24 }),
    ...makeAttendanceSeries({ yearMonth: '2026-10', presentDays: 25 }),
    ...makeAttendanceSeries({ yearMonth: '2026-11', presentDays: 26 }),
  ];
  const recon = reconcileAppDataForSettlement({
    userId: USER_ID,
    joinDate: '2025-01-01',
    separationDate: '2026-11-30',
    profile,
    grade: BASE_GRADE,
    attendance: att,
    overtime: [],
    leaves: [],
    paySlips: [],
    attendanceBonusMinPresentDaysByMonth: { '2026-09': 24, '2026-10': 26, '2026-11': 26 },
    attendanceBonusAmountByMonth: { '2026-09': 900, '2026-10': 1100, '2026-11': 1250 },
    targetBonusAmountByMonth: { '2026-09': 300, '2026-10': 450, '2026-11': 600 },
    targetBonusEligibleByMonth: { '2026-09': true, '2026-10': true, '2026-11': false },
  });

  const [sep, oct, nov] = recon.unpaid.unpaidMonths;
  assert.equal(sep.monthYear, '2026-09');
  assert.equal(sep.attendanceBonus, 900);
  assert.equal(sep.targetBonus, 300);
  assert.equal(sep.targetBonusStatus, 'verified_eligible');

  assert.equal(oct.monthYear, '2026-10');
  assert.equal(oct.attendanceBonus, 0);
  assert.equal(oct.targetBonus, 450);
  assert.equal(oct.targetBonusStatus, 'verified_eligible');

  assert.equal(nov.monthYear, '2026-11');
  assert.equal(nov.attendanceBonus, 1250);
  assert.equal(nov.targetBonus, 0);
  assert.equal(nov.targetBonusStatus, 'verified_ineligible');

  assert.equal(recon.unpaid.attendanceBonusIncluded, 2150);
  assert.equal(recon.unpaid.targetBonusIncluded, 750);
  assert.equal(recon.unpaid.hasUnverifiedTargetBonusPolicy, false);
  assert.equal(
    recon.unpaid.pendingAllowances,
    roundCurrency(
      recon.unpaid.pendingSnackNightPay +
        recon.unpaid.holidayDutyBonusIncluded +
        recon.unpaid.attendanceBonusIncluded +
        recon.unpaid.targetBonusIncluded
    )
  );
});

test('P46.2-05: Locked PaySlips are excluded and unlocked PaySlips preserve explicit 0 and positive saved bonuses without double counting', () => {
  const profile = makeProfile({ attendance_bonus: 1000, target_bonus: 500 });
  const att = [
    ...makeAttendanceSeries({ yearMonth: '2026-09', presentDays: 26 }),
    ...makeAttendanceSeries({ yearMonth: '2026-10', presentDays: 26 }),
    ...makeAttendanceSeries({ yearMonth: '2026-11', presentDays: 20, absentDays: 1 }),
  ];
  const paySlips: PaySlip[] = [
    makePaySlip({
      month_year: '2026-09',
      locked: true,
      attendance_bonus: 1000,
      target_bonus: 500,
    }),
    makePaySlip({
      month_year: '2026-10',
      locked: false,
      attendance_bonus: 0, // Explicitly saved 0 must be preserved!
      target_bonus: 0,
    }),
    makePaySlip({
      month_year: '2026-11',
      locked: false,
      attendance_bonus: 750, // Manually saved bonus must be preserved!
      target_bonus: 250,
    }),
  ];

  const recon = reconcileAppDataForSettlement({
    userId: USER_ID,
    joinDate: '2025-01-01',
    separationDate: '2026-11-30',
    profile,
    grade: BASE_GRADE,
    attendance: att,
    overtime: [],
    leaves: [],
    paySlips,
  });

  assert.equal(recon.unpaid.paidMonthsExcludedCount, 1);
  assert.deepEqual(
    recon.unpaid.unpaidMonths.map((m) => m.monthYear),
    ['2026-10', '2026-11']
  );

  const [oct, nov] = recon.unpaid.unpaidMonths;
  assert.equal(oct.attendanceBonus, 0);
  assert.equal(oct.attendanceBonusStatus, 'saved_payslip');
  assert.equal(oct.targetBonus, 0);
  assert.equal(oct.targetBonusStatus, 'saved_payslip');

  assert.equal(nov.attendanceBonus, 750);
  assert.equal(nov.attendanceBonusStatus, 'saved_payslip');
  assert.equal(nov.targetBonus, 250);
  assert.equal(nov.targetBonusStatus, 'saved_payslip');
  assert.equal(recon.unpaid.hasUnverifiedTargetBonusPolicy, false);

  assert.equal(recon.unpaid.attendanceBonusIncluded, 750);
  assert.equal(recon.unpaid.targetBonusIncluded, 250);
});

test('P46.2-06: Missing, NaN, negative, and zero bonus configs clamp safely without NaN propagation', () => {
  assert.equal(resolveAttendanceBonusMinPresentDays(NaN), DEFAULT_ATTENDANCE_BONUS_MIN_PRESENT_DAYS);
  assert.equal(resolveAttendanceBonusMinPresentDays(-5), DEFAULT_ATTENDANCE_BONUS_MIN_PRESENT_DAYS);

  const zeroCfg = evaluateAttendanceBonus({
    configuredAmount: 0,
    qualifyingPresentDays: 26,
    absentDays: 0,
  });
  assert.equal(zeroCfg.eligible, true);
  assert.equal(zeroCfg.amount, 0);
  assert.equal(zeroCfg.status, 'not_configured');

  const nanAtt = evaluateAttendanceBonus({
    configuredAmount: Number.NaN,
    qualifyingPresentDays: 26,
    absentDays: 0,
  });
  assert.equal(nanAtt.amount, 0);
  assert.equal(nanAtt.status, 'not_configured');

  const negTgt = evaluateTargetBonus({ configuredAmount: -300 });
  assert.equal(negTgt.amount, 0);
  assert.equal(negTgt.status, 'not_configured');
  assert.equal(negTgt.policyVerified, true);

  const profileNan = makeProfile({
    attendance_bonus: Number.NaN,
    target_bonus: -200,
  });
  const att26 = makeAttendanceSeries({ yearMonth: '2026-10', presentDays: 26 });
  const recon = reconcileAppDataForSettlement({
    userId: USER_ID,
    joinDate: '2025-01-01',
    separationDate: '2026-10-31',
    profile: profileNan,
    grade: BASE_GRADE,
    attendance: att26,
    overtime: [],
    leaves: [],
    paySlips: [],
  });
  assert.equal(Number.isFinite(recon.unpaid.attendanceBonusIncluded), true);
  assert.equal(Number.isFinite(recon.unpaid.targetBonusIncluded), true);
  assert.equal(Number.isFinite(recon.unpaid.pendingAllowances), true);
  assert.equal(recon.unpaid.attendanceBonusIncluded, 0);
  assert.equal(recon.unpaid.targetBonusIncluded, 0);
});

test('P46.2-07: Full parity across salaryEngine, Dashboard wrapper, PaySlip summaries, Yearly Report, and Final Settlement', () => {
  const profile = makeProfile({ attendance_bonus: 1000, target_bonus: 500 });
  const att = makeAttendanceSeries({ yearMonth: '2026-10', presentDays: 26 });
  const ot: OvertimeRecord[] = [
    {
      id: 'ot-1',
      user_id: USER_ID,
      date: '2026-10-10',
      hours: 2,
      snack_bill: true,
      night_bill: false,
      calculated_amount: 0,
    },
  ];

  const engine = calculateMonthSalary(USER_ID, 10, 2026, {
    profile,
    grade: BASE_GRADE,
    attendance: att,
    overtime: ot,
    manualTargetBonus: profile.target_bonus,
  });
  const dash = calculateMonthlyPayroll({
    monthYear: '2026-10',
    userId: USER_ID,
    profile,
    grade: BASE_GRADE,
    attendance: att,
    overtime: ot,
  });
  const summaries = buildPaySlipMonthSummaries({
    userId: USER_ID,
    selectedYear: 2026,
    currentMonthYear: '2026-10',
    profile,
    grade: BASE_GRADE,
    attendance: att,
    overtime: ot,
    paySlips: [],
  });
  const yearly = buildYearlyReportData({
    userId: USER_ID,
    year: 2026,
    profile,
    grade: BASE_GRADE,
    attendance: att,
    overtime: ot,
    paySlips: [],
    language: 'en',
  });
  const recon = reconcileAppDataForSettlement({
    userId: USER_ID,
    joinDate: '2025-01-01',
    separationDate: '2026-10-31',
    profile,
    grade: BASE_GRADE,
    attendance: att,
    overtime: ot,
    leaves: [],
    paySlips: [],
  });

  const octSummary = summaries.find((m) => m.monthYear === '2026-10')!;
  const octYearly = yearly.months.find((m) => m.monthYear === '2026-10')!;

  assert.equal(engine.attendanceBonus, 1000);
  assert.equal(dash.attendanceBonusEarned, engine.attendanceBonus);
  assert.equal(octYearly.attendanceBonus, engine.attendanceBonus);
  assert.equal(recon.unpaid.attendanceBonusIncluded, engine.attendanceBonus);

  // Unverified configured target bonus (500) must be preserved separately and excluded from confirmed payable totals
  assert.equal(engine.targetBonus, 0);
  assert.equal(engine.targetBonusConfigured, 500);
  assert.equal(engine.targetBonusUnverifiedAmount, 500);
  assert.equal(dash.targetBonus, 0);
  assert.equal(dash.targetBonusUnverifiedAmount, 500);
  assert.equal(octYearly.targetBonus, 0);
  assert.equal(octYearly.targetBonusUnverifiedAmount, 500);
  assert.equal(octSummary.targetBonusUnverifiedAmount, 500);
  assert.equal(recon.unpaid.targetBonusIncluded, 0);
  assert.equal(recon.unpaid.targetBonusUnverifiedTotal, 500);
  assert.equal(profile.target_bonus, 500);

  assert.equal(octSummary.estimatedNet, engine.netPay);
  assert.equal(octYearly.netSalary, engine.netPay);
  assert.equal(
    recon.unpaid.pendingAllowances,
    roundCurrency(
      recon.unpaid.pendingSnackNightPay +
        recon.unpaid.holidayDutyBonusIncluded +
        recon.unpaid.attendanceBonusIncluded +
        recon.unpaid.targetBonusIncluded
    )
  );
  // Confirm unverified target bonus (500) is NOT inside grossEarnings / netPay / pendingAllowances
  assert.equal(
    engine.grossEarnings,
    roundCurrency(
      engine.baseSalary +
        engine.otAmount +
        engine.allowances +
        engine.attendanceBonus +
        engine.festivalBonus
    )
  );
});

test('P46.2.1-01: Unverified Target Bonus never inflates Final Settlement pendingAllowances, totalEarnings, or netSettlement', () => {
  const profile = makeProfile({ attendance_bonus: 1000, target_bonus: 500 });
  const profileWithoutTarget = makeProfile({ attendance_bonus: 1000, target_bonus: 0 });
  const att = makeAttendanceSeries({ yearMonth: '2026-10', presentDays: 26 });

  const reconUnverified = reconcileAppDataForSettlement({
    userId: USER_ID,
    joinDate: '2025-01-01',
    separationDate: '2026-10-31',
    profile,
    grade: BASE_GRADE,
    attendance: att,
    overtime: [],
    leaves: [],
    paySlips: [],
  });
  const reconNoTarget = reconcileAppDataForSettlement({
    userId: USER_ID,
    joinDate: '2025-01-01',
    separationDate: '2026-10-31',
    profile: profileWithoutTarget,
    grade: BASE_GRADE,
    attendance: att,
    overtime: [],
    leaves: [],
    paySlips: [],
  });
  const reconVerifiedEligible = reconcileAppDataForSettlement({
    userId: USER_ID,
    joinDate: '2025-01-01',
    separationDate: '2026-10-31',
    profile,
    grade: BASE_GRADE,
    attendance: att,
    overtime: [],
    leaves: [],
    paySlips: [],
    targetBonusEligibleByMonth: { '2026-10': true },
  });

  // Unverified configured target bonus (500) must equal zero-target baseline on all confirmed totals
  assert.equal(reconUnverified.unpaid.targetBonusIncluded, 0);
  assert.equal(reconUnverified.unpaid.targetBonusUnverifiedTotal, 500);
  assert.equal(reconUnverified.unpaid.hasUnverifiedTargetBonusPolicy, true);
  assert.equal(reconUnverified.unpaid.pendingAllowances, reconNoTarget.unpaid.pendingAllowances);
  assert.equal(reconUnverified.unpaid.attendanceBonusIncluded, 1000);
  assert.equal(profile.target_bonus, 500);

  // Verified eligible target bonus adds exactly 500
  assert.equal(reconVerifiedEligible.unpaid.targetBonusIncluded, 500);
  assert.equal(reconVerifiedEligible.unpaid.targetBonusUnverifiedTotal, 0);
  assert.equal(
    reconVerifiedEligible.unpaid.pendingAllowances,
    roundCurrency(reconNoTarget.unpaid.pendingAllowances + 500)
  );

  const settleBase = calculateFinalSettlement({
    joinDate: '2025-01-01',
    separationDate: '2026-10-31',
    basicWage: BASE_GRADE.basic_wage,
    grossSalary: profile.base_salary,
    hourlyOtRate: BASE_GRADE.default_ot_rate,
    separationReason: 'resignation',
    noticeServedOrGiven: true,
    gratuityPolicy: 'statutory',
    unavailedEarnedLeaveDays: 0,
    pendingWorkedDays: reconNoTarget.unpaid.pendingWorkedDays,
    pendingOtHours: reconNoTarget.unpaid.pendingOtHours,
    pendingAllowances: reconNoTarget.unpaid.pendingAllowances,
  });
  const settleUnverified = calculateFinalSettlement({
    joinDate: '2025-01-01',
    separationDate: '2026-10-31',
    basicWage: BASE_GRADE.basic_wage,
    grossSalary: profile.base_salary,
    hourlyOtRate: BASE_GRADE.default_ot_rate,
    separationReason: 'resignation',
    noticeServedOrGiven: true,
    gratuityPolicy: 'statutory',
    unavailedEarnedLeaveDays: 0,
    pendingWorkedDays: reconUnverified.unpaid.pendingWorkedDays,
    pendingOtHours: reconUnverified.unpaid.pendingOtHours,
    pendingAllowances: reconUnverified.unpaid.pendingAllowances,
  });
  const settleVerified = calculateFinalSettlement({
    joinDate: '2025-01-01',
    separationDate: '2026-10-31',
    basicWage: BASE_GRADE.basic_wage,
    grossSalary: profile.base_salary,
    hourlyOtRate: BASE_GRADE.default_ot_rate,
    separationReason: 'resignation',
    noticeServedOrGiven: true,
    gratuityPolicy: 'statutory',
    unavailedEarnedLeaveDays: 0,
    pendingWorkedDays: reconVerifiedEligible.unpaid.pendingWorkedDays,
    pendingOtHours: reconVerifiedEligible.unpaid.pendingOtHours,
    pendingAllowances: reconVerifiedEligible.unpaid.pendingAllowances,
  });

  assert.equal(settleUnverified.totalEarnings, settleBase.totalEarnings);
  assert.equal(settleUnverified.netSettlement, settleBase.netSettlement);
  assert.equal(settleVerified.totalEarnings, roundCurrency(settleBase.totalEarnings + 500));
  assert.equal(settleVerified.netSettlement, roundCurrency(settleBase.netSettlement + 500));
});

test('P46.2-08: Source guards confirm DashboardPage, SalaryPage, and FinalSettlementPage handle unverified Target Bonus safely', () => {
  const dashSrc = fs.readFileSync(path.resolve('src/pages/DashboardPage.tsx'), 'utf8');
  assert.match(dashSrc, /payroll\.attendanceBonusMinPresentDays/);
  assert.doesNotMatch(dashSrc, /DEFAULT_ATTENDANCE_BONUS_MIN_PRESENT_DAYS/);
  assert.match(dashSrc, /targetBonusUnverifiedAmount/);

  const fsSrc = fs.readFileSync(path.resolve('src/pages/FinalSettlementPage.tsx'), 'utf8');
  assert.match(fsSrc, /hasUnverifiedTargetBonusPolicy/);
  assert.match(fsSrc, /targetBonusUnverifiedTotal/);
  assert.match(fsSrc, /targetBonusUnverifiedAmount/);
  assert.match(fsSrc, /settlement\.targetBonusUnverifiedPolicyNote/);
  assert.match(fsSrc, /settlement\.targetBonusPotentialShortLabel/);
  assert.match(fsSrc, /settlement\.attendanceBonusShortLabel/);
  assert.match(fsSrc, /settlement\.targetBonusShortLabel/);

  const salarySrc = fs.readFileSync(path.resolve('src/pages/SalaryPage.tsx'), 'utf8');
  assert.match(salarySrc, /hasManualTargetBonusEdit/);
  assert.doesNotMatch(
    salarySrc,
    /setTargetBonusInput\(activeMonthHasLogs \? String\(profile\.target_bonus/
  );
});
