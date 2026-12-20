import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateAuthoritativeEarnedLeave,
  computeAllLeaveBalances,
  reconcileEarnedLeaveWorkedSources,
} from './leaveHolidayEngine';
import { reconcileAppDataForSettlement } from './finalSettlementEngine';
import type {
  AttendanceRecord,
  LeaveBalanceAdjustment,
  LeaveCategoryRule,
  LeavePolicySettings,
  PaySlip,
  WageGrade,
  WorkerProfile,
} from '../types/rmg';

function makeIsoRange(startIso: string, count: number): string[] {
  const [y, m, d] = startIso.split('-').map(Number);
  const out: string[] = [];
  const cur = new Date(Date.UTC(y, m - 1, d));
  for (let i = 0; i < count; i++) {
    const yy = String(cur.getUTCFullYear()).padStart(4, '0');
    const mm = String(cur.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(cur.getUTCDate()).padStart(2, '0');
    out.push(`${yy}-${mm}-${dd}`);
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out;
}

function makeAttendance(userId: string, dates: string[]): AttendanceRecord[] {
  return dates.map((date, idx) => ({
    id: `att-${userId}-${idx}-${date}`,
    user_id: userId,
    date,
    status: 'present',
    in_time: '08:00',
    out_time: '17:00',
    is_holiday_adjustment: false,
    note: '',
  })) as unknown as AttendanceRecord[];
}

function makePaySlip(
  userId: string,
  monthYear: string,
  presentDays: number,
  locked = true,
  idSuffix = ''
): PaySlip {
  return {
    id: `slip-${userId}-${monthYear}${idSuffix}`,
    user_id: userId,
    month_year: monthYear,
    basic_salary: 7000,
    ot_amount: 0,
    allowances: 0,
    festival_bonus: 0,
    attendance_bonus: 0,
    deductions: 0,
    net_salary: 12500,
    present_days: presentDays,
    locked,
  };
}

const baseProfile = (overrides: Partial<WorkerProfile> = {}): WorkerProfile =>
  ({
    id: 'user-p443',
    full_name: 'Worker P443',
    employee_id: 'EMP-443',
    company_id: 'comp-1',
    grade_id: 'g-1',
    employment_category: 'garments_rmg',
    wage_schedule_id: 'rmg-2023',
    base_salary: 12500,
    join_date: '2024-01-01',
    date_of_birth: '1995-05-10',
    attendance_bonus: 500,
    target_bonus: 0,
    snack_bill_rate: 60,
    night_bill_rate: 100,
    ...overrides,
  }) as WorkerProfile;

const baseGrade: Pick<
  WageGrade,
  'basic_wage' | 'house_rent' | 'medical' | 'conveyance' | 'food' | 'is_contractual_unverified'
> = {
  basic_wage: 7000,
  house_rent: 3500,
  medical: 750,
  conveyance: 450,
  food: 800,
  is_contractual_unverified: false,
};

const basePolicy = (overrides: Partial<LeavePolicySettings> = {}): LeavePolicySettings =>
  ({
    user_id: 'user-p443',
    establishment_type: 'factory',
    weekly_off_day: 5,
    earned_leave_divisor: 18,
    earned_leave_max_cap: 40,
    casual_days: 10,
    sick_days: 14,
    festival_days: 11,
    maternity_days: 112,
    ...overrides,
  }) as unknown as LeavePolicySettings;

const annualRule: LeaveCategoryRule = {
  id: 'rule-annual-2006',
  user_id: 'system',
  leave_type: 'annual',
  label_en: 'Earned Leave (BLA)',
  label_bn: 'অর্জিত ছুটি (শ্রম আইন)',
  source_type: 'statutory_default',
  is_paid: true,
  annual_entitlement: 0,
  accrual_method: 'per_workday',
  accrual_rate: 18,
  carry_forward_allowed: true,
  max_accumulation: 40,
  min_service_months: 12,
  encashment_eligible: true,
  effective_from: '2006-10-11',
  active: true,
  is_system_preset: true,
} as unknown as LeaveCategoryRule;

test('P443-01: Attendance-only month uses exact validated dates and segmented accrual', () => {
  const att = makeAttendance('user-p443', makeIsoRange('2026-04-01', 18));
  const recon = reconcileAppDataForSettlement({
    userId: 'user-p443',
    joinDate: '2024-01-01',
    separationDate: '2026-04-30',
    profile: baseProfile(),
    grade: baseGrade,
    attendance: att,
    overtime: [],
    leaves: [],
    paySlips: [],
    establishmentType: 'factory',
    dateOfBirth: '1995-05-10',
  });

  assert.equal(recon.earnedLeave.workedDaysSource, 'attendance_dates');
  assert.equal(recon.earnedLeave.calculationStatus, 'verified_statutory');
  assert.equal(recon.earnedLeave.hasUnresolvedOverlap, false);
  assert.deepEqual(recon.earnedLeave.mixedOverlapMonths, []);
  assert.equal(recon.earnedLeave.eligibleWorkedDates?.length, 18);
  assert.equal(recon.earnedLeave.grossAccruedDays, 1);
  assert.equal(recon.earnedLeave.usedSegmentedAccrual, true);
});

test('P443-02: Payslip-only month retains aggregate worked days via safe non-segmented path when no transition exists', () => {
  const slip = makePaySlip('user-p443', '2026-03', 18, true);
  const recon = reconcileAppDataForSettlement({
    userId: 'user-p443',
    joinDate: '2024-01-01',
    separationDate: '2026-04-30',
    profile: baseProfile(),
    grade: baseGrade,
    attendance: [],
    overtime: [],
    leaves: [],
    paySlips: [slip],
    establishmentType: 'factory',
    dateOfBirth: '1995-05-10',
  });

  assert.equal(recon.earnedLeave.workedDaysSource, 'payslip_aggregate');
  assert.equal(recon.earnedLeave.calculationStatus, 'verified_statutory');
  assert.equal(recon.earnedLeave.hasUnresolvedOverlap, false);
  assert.equal(recon.earnedLeave.payslipAggregateWorkedDays, 18);
  assert.deepEqual(recon.earnedLeave.payslipAggregateMonths, ['2026-03']);
  assert.equal(recon.earnedLeave.eligibleWorkedDates?.length, 0);
  assert.equal(recon.earnedLeave.grossAccruedDays, 1);
});

test('P443-03: Mixed month with partial attendance neither discards nor blindly adds the payslip aggregate', () => {
  // Only 3 attendance rows in March, but payslip says 24 present days
  const att = makeAttendance('user-p443', makeIsoRange('2026-03-01', 3));
  const slip = makePaySlip('user-p443', '2026-03', 24, true);

  const recon = reconcileAppDataForSettlement({
    userId: 'user-p443',
    joinDate: '2024-01-01',
    separationDate: '2026-03-31',
    profile: baseProfile(),
    grade: baseGrade,
    attendance: att,
    overtime: [],
    leaves: [],
    paySlips: [slip],
    establishmentType: 'factory',
    dateOfBirth: '1995-05-10',
  });

  assert.equal(recon.earnedLeave.workedDaysSource, 'mixed_overlap_unresolved');
  assert.equal(recon.earnedLeave.hasUnresolvedOverlap, true);
  assert.deepEqual(recon.earnedLeave.mixedOverlapMonths, ['2026-03']);
  assert.equal(recon.earnedLeave.mixedOverlapPayslipWorkedDays, 24);
  assert.deepEqual(recon.earnedLeave.mixedOverlapDetails, [
    { monthYear: '2026-03', attendanceDateCount: 3, payslipPresentDays: 24 },
  ]);
  // Attendance dates preserved separately (3), NOT expanded with 24 (NOT 27)
  assert.equal(recon.earnedLeave.eligibleWorkedDates?.length, 3);
  assert.equal(recon.earnedLeave.payslipAggregateWorkedDays, 0);
  assert.ok(
    (recon.earnedLeave.warnings ?? []).includes('attendance_payslip_overlap_unresolved:2026-03')
  );
});

test('P443-04: Mixed month with unresolved overlap never returns a falsely verified result (even with no transition)', () => {
  const att = makeAttendance('user-p443', makeIsoRange('2026-03-01', 5));
  const slip = makePaySlip('user-p443', '2026-03', 22, true);

  const recon = reconcileAppDataForSettlement({
    userId: 'user-p443',
    joinDate: '2024-01-01',
    separationDate: '2026-03-31',
    profile: baseProfile({ date_of_birth: '1995-05-10' }),
    grade: baseGrade,
    attendance: att,
    overtime: [],
    leaves: [],
    paySlips: [slip],
    establishmentType: 'factory',
    dateOfBirth: '1995-05-10',
  });

  const balances = computeAllLeaveBalances({
    rules: [annualRule],
    year: 2026,
    leaves: [],
    adjustments: [],
    attendance: att,
    overtime: [],
    holidayEvents: [],
    policy: basePolicy(),
    joinDate: '2024-01-01',
    dateOfBirth: '1995-05-10',
    asOfDate: '2026-03-31',
    paySlips: [slip],
    userId: 'user-p443',
  });

  // Final Settlement & LeaveBalanceSnapshot agree — neither is falsely verified
  assert.equal(recon.earnedLeave.calculationStatus, 'INSUFFICIENT_DATA');
  assert.equal(recon.earnedLeave.authoritativeResult?.ruleVerificationStatus, 'UNVERIFIED');
  assert.equal(recon.earnedLeave.authoritativeResult?.hasUnverifiedCalculation, true);
  assert.equal(recon.earnedLeave.divisor, null);
  assert.equal(recon.earnedLeave.normalCapDays, null);
  assert.equal(recon.earnedLeave.grossAccruedDays, 0);
  assert.equal(recon.earnedLeave.authoritativeResult?.exactAccruedDays, null);

  assert.equal(balances[0].calculation_status, 'INSUFFICIENT_DATA');
  assert.equal(balances[0].rule_verification_status, 'UNVERIFIED');
  assert.equal(balances[0].has_unverified_calculation, true);
  assert.equal(balances[0].worked_days_source, 'mixed_overlap_unresolved');
  assert.deepEqual(balances[0].mixed_overlap_months, ['2026-03']);
  assert.ok((balances[0].warnings ?? []).includes('attendance_payslip_overlap_unresolved:2026-03'));
});

test('P443-05: Mixed-source overlap across a legal transition boundary returns INSUFFICIENT_DATA with transition warning', () => {
  // Adolescent factory worker crossing 2026-04-10 (1:15 -> 1:14)
  const att = makeAttendance('user-p443', makeIsoRange('2026-04-10', 4));
  const slip = makePaySlip('user-p443', '2026-04', 20, true);

  const recon = reconcileAppDataForSettlement({
    userId: 'user-p443',
    joinDate: '2024-01-01',
    separationDate: '2026-04-30',
    profile: baseProfile({ date_of_birth: '2010-06-15' }),
    grade: baseGrade,
    attendance: att,
    overtime: [],
    leaves: [],
    paySlips: [slip],
    establishmentType: 'factory',
    dateOfBirth: '2010-06-15',
  });

  assert.equal(recon.earnedLeave.calculationStatus, 'INSUFFICIENT_DATA');
  assert.equal(recon.earnedLeave.authoritativeResult?.ruleVerificationStatus, 'UNVERIFIED');
  assert.equal(recon.earnedLeave.authoritativeResult?.hasUnverifiedCalculation, true);
  assert.equal(recon.earnedLeave.divisor, null);
  assert.equal(recon.earnedLeave.normalCapDays, null);
  assert.equal(recon.earnedLeave.grossAccruedDays, 0);
  assert.equal(recon.earnedLeave.authoritativeResult?.exactAccruedDays, null);
  assert.ok(
    (recon.earnedLeave.warnings ?? []).includes('attendance_payslip_overlap_unresolved:2026-04')
  );
  assert.ok(
    (recon.earnedLeave.warnings ?? []).includes('payslip_overlap_across_transition:2026-04')
  );
});

test('P443-06: No fabricated attendance dates are created from monthly payslip totals', () => {
  const res = reconcileEarnedLeaveWorkedSources({
    eligibleWorkedDates: ['2026-03-01', '2026-03-02'],
    paySlips: [makePaySlip('user-p443', '2026-02', 22), makePaySlip('user-p443', '2026-03', 25)],
    joinDate: '2024-01-01',
    asOfDate: '2026-03-31',
    userId: 'user-p443',
  });
  assert.deepEqual(res.eligibleWorkedDates, ['2026-03-01', '2026-03-02']);
  assert.equal(res.attendanceWorkedDays, 2);
  assert.equal(res.payslipAggregateWorkedDays, 22);
  assert.equal(res.mixedOverlapPayslipWorkedDays, 25);
});

test('P443-07: Multiple mixed months are reported deterministically in sorted order', () => {
  const att = makeAttendance('user-p443', ['2026-04-02', '2026-02-05']);
  const slips = [
    makePaySlip('user-p443', '2026-04', 21),
    makePaySlip('user-p443', '2026-02', 19),
    makePaySlip('user-p443', '2026-01', 20), // payslip-only
  ];

  const res = reconcileEarnedLeaveWorkedSources({
    eligibleWorkedDates: ['2026-04-02', '2026-02-05'],
    attendance: att,
    paySlips: slips,
    joinDate: '2024-01-01',
    asOfDate: '2026-04-30',
    userId: 'user-p443',
  });

  assert.deepEqual(res.mixedOverlapMonths, ['2026-02', '2026-04']);
  assert.deepEqual(res.payslipAggregateMonths, ['2026-01']);
  assert.equal(res.payslipAggregateWorkedDays, 20);
  assert.equal(res.mixedOverlapPayslipWorkedDays, 40);
  assert.ok(res.warnings.includes('attendance_payslip_overlap_unresolved:2026-02,2026-04'));
});

test('P443-08: Duplicate payslips for the same month do not double-count', () => {
  const slips = [
    makePaySlip('user-p443', '2026-02', 20, true, '-a'),
    makePaySlip('user-p443', '2026-02', 20, true, '-b'),
  ];
  const res = reconcileEarnedLeaveWorkedSources({
    eligibleWorkedDates: [],
    paySlips: slips,
    joinDate: '2024-01-01',
    asOfDate: '2026-02-28',
    userId: 'user-p443',
  });
  assert.equal(res.payslipAggregateWorkedDays, 20);
  assert.deepEqual(res.payslipAggregateMonths, ['2026-02']);
});

test('P443-09: Attendance-only and payslip-only reconciliation paths remain intact side-by-side', () => {
  const att = makeAttendance('user-p443', makeIsoRange('2026-03-01', 18)); // March attendance-only
  const febSlip = makePaySlip('user-p443', '2026-02', 18, true); // Feb payslip-only
  const recon = reconcileAppDataForSettlement({
    userId: 'user-p443',
    joinDate: '2024-01-01',
    separationDate: '2026-03-31',
    profile: baseProfile(),
    grade: baseGrade,
    attendance: att,
    overtime: [],
    leaves: [],
    paySlips: [febSlip],
    establishmentType: 'factory',
    dateOfBirth: '1995-05-10',
  });
  assert.equal(recon.earnedLeave.workedDaysSource, 'attendance_plus_payslip_aggregate');
  assert.equal(recon.earnedLeave.hasUnresolvedOverlap, false);
  assert.equal(recon.earnedLeave.calculationStatus, 'verified_statutory');
  assert.equal(recon.earnedLeave.appLoggedWorkedDays, 36);
  assert.equal(recon.earnedLeave.grossAccruedDays, 2);
});

test('P443-10: Locked payslip records remain completely unmutated during overlap reconciliation', () => {
  const slip = makePaySlip('user-p443', '2026-03', 24, true);
  const snapshot = JSON.stringify(slip);
  reconcileAppDataForSettlement({
    userId: 'user-p443',
    joinDate: '2024-01-01',
    separationDate: '2026-03-31',
    profile: baseProfile(),
    grade: baseGrade,
    attendance: makeAttendance('user-p443', ['2026-03-01']),
    overtime: [],
    leaves: [],
    paySlips: [slip],
    establishmentType: 'factory',
    dateOfBirth: '1995-05-10',
  });
  assert.equal(JSON.stringify(slip), snapshot);
});

test('P443-11: Existing leave balances and Sec. 117(7) refused-leave adjustments remain preserved during unresolved overlap', () => {
  const adjs: LeaveBalanceAdjustment[] = [
    {
      id: 'adj-open',
      user_id: 'user-p443',
      leave_type: 'annual',
      leave_year: 2026,
      adjustment_type: 'opening_balance',
      days: 42,
      reason: 'Prior ledger',
      effective_date: '2026-01-01',
    },
    {
      id: 'adj-cf',
      user_id: 'user-p443',
      leave_type: 'annual',
      leave_year: 2026,
      adjustment_type: 'carry_forward',
      days: 3,
      reason: 'CF',
      effective_date: '2026-01-01',
    },
    {
      id: 'adj-refused',
      user_id: 'user-p443',
      leave_type: 'annual',
      leave_year: 2026,
      adjustment_type: 'refused_leave_adjustment',
      days: 5,
      reason: 'Sec 117(7)',
      effective_date: '2026-02-01',
    },
  ] as unknown as LeaveBalanceAdjustment[];

  const recon = reconcileAppDataForSettlement({
    userId: 'user-p443',
    joinDate: '2024-01-01',
    separationDate: '2026-03-31',
    profile: baseProfile(),
    grade: baseGrade,
    attendance: makeAttendance('user-p443', ['2026-03-01']),
    overtime: [],
    leaves: [],
    paySlips: [makePaySlip('user-p443', '2026-03', 24, true)],
    leaveAdjustments: adjs,
    establishmentType: 'factory',
    dateOfBirth: '1995-05-10',
  });

  assert.equal(recon.earnedLeave.calculationStatus, 'INSUFFICIENT_DATA');
  assert.equal(recon.earnedLeave.authoritativeResult?.normalCapDays, null);
  assert.equal(recon.earnedLeave.authoritativeResult?.normalRemainingDays, 45);
  assert.equal(recon.earnedLeave.authoritativeResult?.refusedLeavePreservedDays, 5);
  assert.equal(recon.earnedLeave.authoritativeResult?.totalAvailableWithRefusedDays, 50);
});

test('P443-12: Adult/adolescent legal transition calculations remain unchanged when exact dates are available', () => {
  const preDates = makeIsoRange('2026-03-26', 14); // 14/15
  const postDates = makeIsoRange('2026-04-10', 2); // 2/14
  const res = calculateAuthoritativeEarnedLeave({
    joinDate: '2024-01-01',
    asOfDate: '2026-04-30',
    dateOfBirth: '2010-06-15',
    establishmentType: 'factory',
    eligibleWorkedDays: preDates.length + postDates.length,
    workedDates: [...preDates, ...postDates],
  });
  assert.equal(res.calculationStatus, 'verified_statutory');
  assert.equal(res.usedSegmentedAccrual, true);
  assert.equal(res.grossAccruedDays, 1);
  assert.ok(res.exactAccruedDays !== null);
  assert.ok(Math.abs(res.exactAccruedDays - (14 / 15 + 2 / 14)) < 1e-4);
});
