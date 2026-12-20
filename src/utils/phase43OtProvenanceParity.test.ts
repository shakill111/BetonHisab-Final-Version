import test from 'node:test';
import assert from 'node:assert/strict';
import { RMG_2026_GRADES } from '../data/rmgReference';
import type { AttendanceRecord, OvertimeRecord, WorkerProfile } from '../types/rmg';
import {
  MAX_DAILY_OT_HOURS,
  calculateDailyOtAmount,
  calculateLifetimeOtHours,
  calculateLifetimeOtSummary,
  calculateMonthlyPayroll,
  evaluateOtHours,
  resolveOvertimeEntryBreakdown,
  roundCurrency,
} from './calculations';
import { validateAndBuildMonthlyPreview } from './calculatorPreview';
import { reconcileAppDataForSettlement } from './finalSettlementEngine';
import { buildMonthlyGroupedHistory } from './historyGrouping';
import { calculateMonthSalary } from './salaryEngine';
import { buildYearlyReportData } from './yearlyReportEngine';

const grade4 = RMG_2026_GRADES[3]; // ৳17,000 gross, ৳9,180 basic, ৳88.27/hr OT
const RATE = 88.27;
const SNACK = 40;
const NIGHT = 100;

const profile: WorkerProfile = {
  id: 'u-p43',
  full_name: 'Phase 4.3 Worker',
  company_id: 'comp-1',
  branch: 'Main',
  worker_id: 'RMG-P43',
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

test('P4.3-01: Pure OT amount without allowances resolves to pure_ot_only', () => {
  const entry: OvertimeRecord = {
    id: 'o-pure',
    user_id: 'u-p43',
    date: '2026-12-01',
    hours: 2,
    snack_bill: false,
    night_bill: false,
    calculated_amount: roundCurrency(2 * RATE), // 176.54
  };
  const r = resolveOvertimeEntryBreakdown({
    entry,
    hourlyOtRate: RATE,
    snackRate: SNACK,
    nightRate: NIGHT,
    mode: 'auto',
    hasGrade: true,
  });
  assert.equal(r.storedAmountProvenance, 'pure_ot_only');
  assert.equal(r.pureOtPay, 176.54);
  assert.equal(r.snackAllowance, 0);
  assert.equal(r.nightAllowance, 0);
  assert.equal(r.allowancePay, 0);
  assert.equal(r.finalRecognizedOtAmount, 176.54);
  assert.equal(r.totalPay, 176.54);
  assert.equal(r.isUncertain, false);
  assert.deepEqual(r.warnings, []);
});

test('P4.3-02: OT amount including snack allowance resolves to ot_plus_snack with zero double-count', () => {
  const entry: OvertimeRecord = {
    id: 'o-snack',
    user_id: 'u-p43',
    date: '2026-12-02',
    hours: 3,
    snack_bill: true,
    night_bill: false,
    calculated_amount: roundCurrency(3 * RATE + SNACK), // 304.81
  };
  const r = resolveOvertimeEntryBreakdown({
    entry,
    hourlyOtRate: RATE,
    snackRate: SNACK,
    nightRate: NIGHT,
    mode: 'auto',
    hasGrade: true,
  });
  assert.equal(r.storedAmountProvenance, 'ot_plus_snack');
  assert.equal(r.pureOtPay, 264.81);
  assert.equal(r.snackAllowance, 40);
  assert.equal(r.nightAllowance, 0);
  assert.equal(r.allowancePay, 40);
  assert.equal(r.finalRecognizedOtAmount, 304.81);
  assert.equal(r.storedAmount, 304.81);
  assert.equal(r.isUncertain, false);
});

test('P4.3-03: OT amount including night allowance resolves to ot_plus_night with zero double-count', () => {
  const entry: OvertimeRecord = {
    id: 'o-night',
    user_id: 'u-p43',
    date: '2026-12-03',
    hours: 7,
    snack_bill: false,
    night_bill: true,
    calculated_amount: roundCurrency(7 * RATE + NIGHT), // 717.89
  };
  const r = resolveOvertimeEntryBreakdown({
    entry,
    hourlyOtRate: RATE,
    snackRate: SNACK,
    nightRate: NIGHT,
    mode: 'auto',
    hasGrade: true,
  });
  assert.equal(r.storedAmountProvenance, 'ot_plus_night');
  assert.equal(r.pureOtPay, 617.89);
  assert.equal(r.snackAllowance, 0);
  assert.equal(r.nightAllowance, 100);
  assert.equal(r.allowancePay, 100);
  assert.equal(r.finalRecognizedOtAmount, 717.89);
  assert.equal(r.isUncertain, false);
});

test('P4.3-04: OT amount including both snack and night allowances resolves to ot_plus_both_allowances', () => {
  const entry: OvertimeRecord = {
    id: 'o-both',
    user_id: 'u-p43',
    date: '2026-12-05',
    hours: 8,
    snack_bill: true,
    night_bill: true,
    calculated_amount: roundCurrency(8 * RATE + SNACK + NIGHT), // 846.16
  };
  const r = resolveOvertimeEntryBreakdown({
    entry,
    hourlyOtRate: RATE,
    snackRate: SNACK,
    nightRate: NIGHT,
    mode: 'auto',
    hasGrade: true,
  });
  assert.equal(r.storedAmountProvenance, 'ot_plus_both_allowances');
  assert.equal(r.pureOtPay, 706.16);
  assert.equal(r.snackAllowance, 40);
  assert.equal(r.nightAllowance, 100);
  assert.equal(r.allowancePay, 140);
  assert.equal(r.finalRecognizedOtAmount, 846.16);
  assert.equal(r.isUncertain, false);
});

test('P4.3-05: Unknown legacy amount preserves stored value without guessing, subtracting, or double-counting', () => {
  // Could be old-rate OT + snack (e.g., 2h * 70 + 40 = 180) OR pure OT (2h * 90 = 180).
  // Must NOT subtract 40 and must NOT add 40 on top.
  const entry: OvertimeRecord = {
    id: 'o-legacy',
    user_id: 'u-p43',
    date: '2026-12-06',
    hours: 2,
    snack_bill: true,
    night_bill: true,
    calculated_amount: 180,
  };
  const r = resolveOvertimeEntryBreakdown({
    entry,
    hourlyOtRate: RATE,
    snackRate: SNACK,
    nightRate: NIGHT,
    mode: 'auto',
    hasGrade: true,
  });
  assert.equal(r.storedAmountProvenance, 'unknown_legacy');
  assert.equal(r.storedAmount, 180);
  assert.equal(r.snackAllowance, 0);
  assert.equal(r.nightAllowance, 0);
  assert.equal(r.allowancePay, 0);
  assert.equal(r.finalRecognizedOtAmount, 180);
  assert.equal(r.isUncertain, true);
  assert.ok(r.warnings.includes('unknown_stored_amount_provenance'));
  assert.ok(r.warnings.includes('stored_amount_rate_mismatch'));
});

test('P4.3-06: Monthly salary prevents double-counting across mixed pure, snack, night, both, and legacy records', () => {
  const attendance: AttendanceRecord[] = [
    '2026-12-01',
    '2026-12-02',
    '2026-12-03',
    '2026-12-05',
    '2026-12-06',
  ].map((date, idx) => ({
    id: `att-${idx}`,
    user_id: 'u-p43',
    date,
    status: 'present' as const,
    note: '',
    is_holiday_adjustment: false,
  }));

  const overtime: OvertimeRecord[] = [
    { id: 'o1', user_id: 'u-p43', date: '2026-12-01', hours: 2, snack_bill: false, night_bill: false, calculated_amount: 176.54 }, // pure
    { id: 'o2', user_id: 'u-p43', date: '2026-12-02', hours: 3, snack_bill: true, night_bill: false, calculated_amount: 304.81 }, // +snack
    { id: 'o3', user_id: 'u-p43', date: '2026-12-03', hours: 7, snack_bill: false, night_bill: true, calculated_amount: 717.89 }, // +night
    { id: 'o4', user_id: 'u-p43', date: '2026-12-05', hours: 8, snack_bill: true, night_bill: true, calculated_amount: 846.16 }, // +both
    { id: 'o5', user_id: 'u-p43', date: '2026-12-06', hours: 2, snack_bill: true, night_bill: false, calculated_amount: 195.5 }, // unknown legacy (old rate)
  ];

  const sal = calculateMonthSalary('u-p43', 12, 2026, {
    profile,
    grade: grade4,
    attendance,
    overtime,
  });

  // Pure OT = 176.54 + 264.81 + 617.89 + 706.16 + 195.50 (preserved legacy) = 1960.90
  assert.equal(sal.otAmount, 1960.9);
  // Recognized bills: o2 snack (40) + o4 snack (40) = 80; o3 night (100) + o4 night (100) = 200
  // Legacy o5 snack flag is NOT double-counted!
  assert.equal(sal.snackBillCount, 2);
  assert.equal(sal.nightBillCount, 2);
  assert.equal(sal.snackAllowance, 80);
  assert.equal(sal.nightAllowance, 200);
  assert.equal(sal.snackAndNightAllowances, 280);
  // Exact total OT + bills = 176.54 + 304.81 + 717.89 + 846.16 + 195.50 = 2240.90
  assert.equal(roundCurrency(sal.otAmount + sal.snackAndNightAllowances), 2240.9);
  assert.deepEqual(sal.uncertainOtDates, ['2026-12-06']);
  assert.ok(sal.validationWarnings.includes('unknown_ot_amount_provenance'));
});

test('P4.3-07: Final settlement reconciliation matches monthly salary with zero double-counting', () => {
  const attendance: AttendanceRecord[] = [
    { id: 'a1', user_id: 'u-p43', date: '2026-12-02', status: 'present', note: '', is_holiday_adjustment: false },
    { id: 'a2', user_id: 'u-p43', date: '2026-12-05', status: 'present', note: '', is_holiday_adjustment: false },
    { id: 'a3', user_id: 'u-p43', date: '2026-12-06', status: 'present', note: '', is_holiday_adjustment: false },
  ];
  const overtime: OvertimeRecord[] = [
    { id: 'o1', user_id: 'u-p43', date: '2026-12-02', hours: 3, snack_bill: true, night_bill: false, calculated_amount: 304.81 },
    { id: 'o2', user_id: 'u-p43', date: '2026-12-05', hours: 8, snack_bill: true, night_bill: true, calculated_amount: 846.16 },
    { id: 'o3', user_id: 'u-p43', date: '2026-12-06', hours: 2, snack_bill: true, night_bill: true, calculated_amount: 199.99 },
  ];

  const sal = calculateMonthSalary('u-p43', 12, 2026, { profile, grade: grade4, attendance, overtime });
  const recon = reconcileAppDataForSettlement({
    userId: 'u-p43',
    joinDate: '2024-01-01',
    separationDate: '2026-12-31',
    profile,
    grade: grade4,
    attendance,
    overtime,
    leaves: [],
    paySlips: [],
  });

  // 304.81 + 846.16 + 199.99 = 1350.96
  assert.equal(recon.lifetimeStats.totalOtAndBillPay, 1350.96);
  assert.equal(recon.lifetimeStats.totalOtAndBillPay, roundCurrency(sal.otAmount + sal.snackAndNightAllowances));
  assert.equal(recon.lifetimeStats.snackCount, sal.snackBillCount);
  assert.equal(recon.lifetimeStats.nightCount, sal.nightBillCount);
  assert.equal(recon.unpaid.pendingAllowances, sal.snackAndNightAllowances);
  assert.deepEqual(recon.lifetimeStats.uncertainOtDates, ['2026-12-06']);
});

test('P4.3-08: Daily breakdown, Monthly Salary, Payroll wrapper, and Calculator preview stay in parity', () => {
  const attendance: AttendanceRecord[] = Array.from({ length: 10 }, (_, i) => ({
    id: `a-${i}`,
    user_id: 'u-p43',
    date: `2026-12-${String(i + 1).padStart(2, '0')}`,
    status: 'present' as const,
    note: '',
    is_holiday_adjustment: false,
  }));
  const overtime: OvertimeRecord[] = [
    { id: 'o1', user_id: 'u-p43', date: '2026-12-01', hours: 3, snack_bill: true, night_bill: false, calculated_amount: 304.81 },
    { id: 'o2', user_id: 'u-p43', date: '2026-12-02', hours: 7, snack_bill: true, night_bill: true, calculated_amount: 757.89 },
  ];

  const sumDaily = roundCurrency(
    overtime.reduce(
      (sum, entry) =>
        sum +
        resolveOvertimeEntryBreakdown({
          entry,
          hourlyOtRate: RATE,
          snackRate: SNACK,
          nightRate: NIGHT,
        }).finalRecognizedOtAmount,
      0
    )
  );
  const sal = calculateMonthSalary('u-p43', 12, 2026, { profile, grade: grade4, attendance, overtime });
  const payroll = calculateMonthlyPayroll({
    monthYear: '2026-12',
    userId: 'u-p43',
    profile,
    grade: grade4,
    attendance,
    overtime,
  });
  const preview = validateAndBuildMonthlyPreview({
    previewMonthYear: '2026-12',
    presentDaysInput: 10,
    absentDaysInput: 0,
    fridayDaysInput: 0,
    monthlyOtInput: 10,
    snackCountInput: 2,
    nightCountInput: 1,
    extraBonusInput: 0,
    advanceInput: 0,
    includeFestivalBonus: false,
    profile,
    grade: grade4,
    basicWage: grade4.basic_wage,
    grossSalary: 17000,
    dearnessAllowance: 0,
    snackRate: SNACK,
    nightRate: NIGHT,
    festivalBonus: 9180,
  });

  assert.equal(sumDaily, roundCurrency(sal.otAmount + sal.snackAndNightAllowances));
  assert.equal(payroll.otAmount, sal.otAmount);
  assert.equal(payroll.snackAndNightAllowances, sal.snackAndNightAllowances);
  assert.equal(payroll.netSalary, sal.netPay);
  assert.equal(preview.valid, true);
  assert.equal(preview.summary!.otPay, sal.otAmount);
  assert.equal(preview.summary!.snackNightPay, sal.snackAndNightAllowances);
  assert.equal(preview.summary!.netSalary, sal.netPay);
});

test('P4.3-09: History, Yearly Reports, and Lifetime OT summary stay in parity', () => {
  const attendance: AttendanceRecord[] = [
    { id: 'a1', user_id: 'u-p43', date: '2026-12-01', status: 'present', note: '', is_holiday_adjustment: false },
    { id: 'a2', user_id: 'u-p43', date: '2026-12-02', status: 'present', note: '', is_holiday_adjustment: false },
  ];
  const overtime: OvertimeRecord[] = [
    { id: 'o1', user_id: 'u-p43', date: '2026-12-01', hours: 3, snack_bill: true, night_bill: false, calculated_amount: 0 }, // live
    { id: 'o2', user_id: 'u-p43', date: '2026-12-02', hours: 4, snack_bill: true, night_bill: false, calculated_amount: 393.08 }, // ot_plus_snack
  ];

  const sal = calculateMonthSalary('u-p43', 12, 2026, { profile, grade: grade4, attendance, overtime });
  const hist = buildMonthlyGroupedHistory({
    attendance,
    overtime,
    grade: grade4,
    hourlyOtRate: RATE,
    snackRate: SNACK,
    nightRate: NIGHT,
  })[0];
  const report = buildYearlyReportData({
    userId: 'u-p43',
    year: 2026,
    profile,
    grade: grade4,
    attendance,
    overtime,
    paySlips: [],
    language: 'en',
  }).months.find((m) => m.monthYear === '2026-12')!;
  const lifetime = calculateLifetimeOtSummary({
    overtime,
    userId: 'u-p43',
    hourlyOtRate: RATE,
    snackRate: SNACK,
    nightRate: NIGHT,
  });

  const histOtTotal = roundCurrency(
    hist.logs.reduce((sum, log) => sum + (log.otBreakdown?.finalRecognizedOtAmount ?? 0), 0)
  );
  assert.equal(hist.totalOtHours, sal.otHours);
  assert.equal(histOtTotal, roundCurrency(sal.otAmount + sal.snackAndNightAllowances));
  assert.equal(report.otHours, sal.otHours);
  assert.equal(report.otAmount, sal.otAmount);
  assert.equal(report.allowances, sal.allowances);
  assert.equal(report.netSalary, sal.netPay);
  assert.equal(lifetime.totalHours, sal.otHours);
  assert.equal(lifetime.otPayOnly, sal.otAmount);
  assert.equal(lifetime.totalCombinedPay, roundCurrency(sal.otAmount + sal.snackAndNightAllowances));
});

test('P4.3-10: Raw vs validated vs payable OT hours are tracked separately without mutating record', () => {
  const entry: OvertimeRecord = {
    id: 'o-excess',
    user_id: 'u-p43',
    date: '2026-12-09',
    hours: 20,
    snack_bill: true,
    night_bill: true,
    calculated_amount: 0,
  };
  const resolved = resolveOvertimeEntryBreakdown({
    entry,
    hourlyOtRate: RATE,
    snackRate: SNACK,
    nightRate: NIGHT,
    mode: 'auto',
  });
  assert.equal(entry.hours, 20); // Original record untouched!
  assert.equal(resolved.rawHours, 20);
  assert.equal(resolved.validatedHours, 20);
  assert.equal(resolved.payableHours, MAX_DAILY_OT_HOURS); // 16
  assert.equal(resolved.hours, MAX_DAILY_OT_HOURS);
  assert.equal(resolved.pureOtPay, roundCurrency(16 * RATE));
  assert.equal(resolved.isUncertain, true);
  assert.ok(resolved.warnings.includes('exceeds_daily_limit_clamped'));

  const sal = calculateMonthSalary('u-p43', 12, 2026, {
    profile,
    grade: grade4,
    attendance: [],
    overtime: [entry],
  });
  assert.equal(sal.rawOtHours, 20);
  assert.equal(sal.otHours, 16);
  assert.ok(sal.validationWarnings.includes('ot_hours_exceeded_daily_limit'));

  const hist = buildMonthlyGroupedHistory({
    attendance: [],
    overtime: [entry],
    grade: grade4,
    hourlyOtRate: RATE,
  })[0];
  assert.equal(hist.rawTotalOtHours, 20);
  assert.equal(hist.totalOtHours, 16);
  assert.equal(calculateLifetimeOtHours([entry], 'u-p43'), 16);
});

test('P4.3-11: Invalid and excessive OT values produce safe numbers and explicit warnings', () => {
  const nanEval = evaluateOtHours(Number.NaN);
  assert.equal(nanEval.rawHours, 0);
  assert.equal(nanEval.validatedHours, 0);
  assert.equal(nanEval.payableHours, 0);
  assert.ok(nanEval.warnings.includes('invalid_hours_input'));

  const infEval = evaluateOtHours(Number.POSITIVE_INFINITY);
  assert.equal(infEval.payableHours, 0);
  assert.ok(infEval.warnings.includes('invalid_hours_input'));

  const negResolved = resolveOvertimeEntryBreakdown({
    entry: {
      hours: -4,
      snack_bill: false,
      night_bill: false,
      calculated_amount: -99,
    },
    hourlyOtRate: RATE,
    snackRate: SNACK,
    nightRate: NIGHT,
  });
  assert.equal(negResolved.rawHours, -4);
  assert.equal(negResolved.validatedHours, 0);
  assert.equal(negResolved.payableHours, 0);
  assert.equal(negResolved.storedAmount, 0);
  assert.equal(negResolved.finalRecognizedOtAmount, 0);
  assert.equal(negResolved.isUncertain, true);
  assert.ok(negResolved.warnings.includes('negative_hours_clamped'));
  assert.ok(negResolved.warnings.includes('negative_stored_amount_clamped'));

  const daily = calculateDailyOtAmount({ hours: 25, hourlyOtRate: RATE, snackBill: true });
  assert.equal(daily.rawHours, 25);
  assert.equal(daily.validatedHours, 25);
  assert.equal(daily.payableHours, MAX_DAILY_OT_HOURS);
  assert.ok(daily.warnings.includes('exceeds_daily_limit_clamped'));
});

test('P4.3-12: Unverified contractual employee grade never guesses statutory OT composition', () => {
  const entry: OvertimeRecord = {
    id: 'o-emp',
    user_id: 'u-p43',
    date: '2026-12-10',
    hours: 2,
    snack_bill: true,
    night_bill: false,
    calculated_amount: 216.54,
  };
  const resolved = resolveOvertimeEntryBreakdown({
    entry,
    hourlyOtRate: RATE,
    snackRate: SNACK,
    nightRate: NIGHT,
    mode: 'auto',
    hasGrade: false,
  });
  assert.equal(resolved.storedAmountProvenance, 'unknown_legacy');
  assert.equal(resolved.snackAllowance, 0);
  assert.equal(resolved.finalRecognizedOtAmount, 216.54);
  assert.equal(resolved.isUncertain, true);
  assert.ok(resolved.warnings.includes('unknown_stored_amount_provenance'));
});
