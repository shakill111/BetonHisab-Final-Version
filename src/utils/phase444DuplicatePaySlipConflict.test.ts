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
  presentDays: number | undefined,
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
    id: 'user-p444',
    full_name: 'Worker P444',
    employee_id: 'EMP-444',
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
    user_id: 'user-p444',
    establishment_type: 'factory',
    weekly_off_day: 5,
    earned_leave_divisor: 18,
    earned_leave_max_cap: 40,
    casual_days: 10,
    sick_days: 14,
    festival_days: 11,
    maternity_days: 112,
    reserve_pending_balance: false,
    ...overrides,
  }) as unknown as LeavePolicySettings;

const annualRule: LeaveCategoryRule = {
  id: 'rule-annual-2006',
  user_id: 'system',
  leave_type: 'annual',
  label_en: 'Earned Leave (BLA)',
  label_bn: 'অর্জিত ছুটি (শ্রম আইন)',
  source_type: 'statutory',
  is_paid: true,
  annual_entitlement: 0,
  accrual_method: 'per_workday',
  accrual_rate: 18,
  min_service_months: 12,
  carry_forward_allowed: true,
  max_accumulation: 40,
  encashment_eligible: true,
  requires_medical_doc: false,
  partial_day_allowed: true,
  effective_from: '2006-10-11',
  is_active: true,
  establishment_types: ['factory'],
  legal_source: 'BLA Sec. 117',
  legal_section: 'Sec. 117',
  verification_status: 'verified_gazetted',
  verification_note_en: 'Test statutory rule',
  verification_note_bn: 'টেস্ট বিধিবদ্ধ নিয়ম',
};

const companyOverrideRule: LeaveCategoryRule = {
  ...annualRule,
  id: 'rule-company-el-override',
  user_id: 'user-p444',
  source_type: 'company_policy',
  label_en: 'Company Override EL',
  label_bn: 'কোম্পানি নীতি অর্জিত ছুটি',
  accrual_rate: 15,
  max_accumulation: 50,
  legal_source: 'Appointment Letter Override',
};

test('P444-01: identical duplicate monthly PaySlips deduplicate safely and count month once', () => {
  const slipA = makePaySlip('user-p444', '2025-02', 20, true, '-a');
  const slipB = makePaySlip('user-p444', '2025-02', 20, true, '-b');

  const recon = reconcileEarnedLeaveWorkedSources({
    eligibleWorkedDates: [],
    attendance: [],
    paySlips: [slipA, slipB],
    joinDate: '2024-01-01',
    asOfDate: '2025-12-31',
    userId: 'user-p444',
  });

  assert.equal(recon.workedDaysSource, 'payslip_aggregate');
  assert.equal(recon.payslipAggregateWorkedDays, 20);
  assert.deepEqual(recon.payslipAggregateMonths, ['2025-02']);
  assert.equal(recon.hasDuplicateMonthConflict, false);
  assert.deepEqual(recon.duplicateConflictMonths, []);
  assert.deepEqual(recon.duplicateConflictDetails, []);
  assert.equal(recon.hasUnresolvedOverlap, false);
  assert.deepEqual(recon.warnings, []);
});

test('P444-02: conflicting duplicate monthly PaySlips never pick first or last, sum, or average', () => {
  const slip20 = makePaySlip('user-p444', '2025-02', 20, true, '-a');
  const slip24 = makePaySlip('user-p444', '2025-02', 24, true, '-b');

  const recon = reconcileEarnedLeaveWorkedSources({
    eligibleWorkedDates: [],
    attendance: [],
    paySlips: [slip20, slip24],
    joinDate: '2024-01-01',
    asOfDate: '2025-12-31',
    userId: 'user-p444',
  });

  assert.equal(recon.workedDaysSource, 'duplicate_month_conflict');
  assert.equal(recon.hasDuplicateMonthConflict, true);
  assert.equal(recon.payslipAggregateWorkedDays, 0);
  assert.deepEqual(recon.payslipAggregateMonths, []);
  assert.deepEqual(recon.duplicateConflictMonths, ['2025-02']);
  assert.deepEqual(recon.duplicateConflictDetails, [
    {
      monthYear: '2025-02',
      conflictingPresentDays: [20, 24],
      recordCount: 2,
      slipIds: ['slip-user-p444-2025-02-a', 'slip-user-p444-2025-02-b'],
    },
  ]);
  assert.equal(recon.warnings.includes('payslip_duplicate_month_conflict:2025-02'), true);
});

test('P444-03: reversed PaySlip array order produces byte-for-byte identical reconciliation', () => {
  const s1 = makePaySlip('user-p444', '2025-05', 22, true, '-x');
  const s2 = makePaySlip('user-p444', '2025-02', 18, true, '-a');
  const s3 = makePaySlip('user-p444', '2025-02', 25, true, '-b');
  const s4 = makePaySlip('user-p444', '2025-05', 19, true, '-y');

  const forward = reconcileEarnedLeaveWorkedSources({
    eligibleWorkedDates: [],
    attendance: [],
    paySlips: [s1, s2, s3, s4],
    joinDate: '2024-01-01',
    asOfDate: '2025-12-31',
    userId: 'user-p444',
  });

  const reversed = reconcileEarnedLeaveWorkedSources({
    eligibleWorkedDates: [],
    attendance: [],
    paySlips: [s4, s3, s2, s1],
    joinDate: '2024-01-01',
    asOfDate: '2025-12-31',
    userId: 'user-p444',
  });

  assert.deepEqual(forward, reversed);
  assert.deepEqual(forward.duplicateConflictMonths, ['2025-02', '2025-05']);
  assert.equal(
    forward.warnings.includes('payslip_duplicate_month_conflict:2025-02,2025-05'),
    true
  );
});

test('P444-04: conflict without attendance returns INSUFFICIENT_DATA / UNVERIFIED and null divisor/cap', () => {
  const recon = reconcileEarnedLeaveWorkedSources({
    eligibleWorkedDates: [],
    attendance: [],
    paySlips: [
      makePaySlip('user-p444', '2025-02', 18, true, '-1'),
      makePaySlip('user-p444', '2025-02', 21, true, '-2'),
    ],
    joinDate: '2024-01-01',
    asOfDate: '2025-12-31',
    userId: 'user-p444',
  });

  const el = calculateAuthoritativeEarnedLeave({
    joinDate: '2024-01-01',
    asOfDate: '2025-12-31',
    dateOfBirth: '1995-05-10',
    establishmentType: 'factory',
    eligibleWorkedDays: recon.attendanceWorkedDays + recon.payslipAggregateWorkedDays,
    workedDates: undefined,
    hasUnresolvedOverlap: recon.hasUnresolvedOverlap,
    hasDuplicateMonthConflict: recon.hasDuplicateMonthConflict,
    extraWarnings: recon.warnings,
  });

  assert.equal(el.calculationStatus, 'INSUFFICIENT_DATA');
  assert.equal(el.ruleVerificationStatus, 'UNVERIFIED');
  assert.equal(el.hasUnverifiedCalculation, true);
  assert.equal(el.divisor, null);
  assert.equal(el.normalCapDays, null);
  assert.equal(el.grossAccruedDays, 0);
  assert.equal(el.exactAccruedDays, null);
  assert.equal(el.warnings.includes('payslip_duplicate_month_conflict:2025-02'), true);
});

test('P444-05: conflict alongside attendance preserves mixed-overlap detection and emits both warnings', () => {
  const attDates = ['2025-03-02', '2025-03-03', '2025-03-04'];
  const recon = reconcileEarnedLeaveWorkedSources({
    eligibleWorkedDates: attDates,
    attendance: makeAttendance('user-p444', attDates),
    paySlips: [
      makePaySlip('user-p444', '2025-03', 20, true, '-a'),
      makePaySlip('user-p444', '2025-03', 23, true, '-b'),
    ],
    joinDate: '2024-01-01',
    asOfDate: '2025-12-31',
    userId: 'user-p444',
  });

  assert.equal(recon.workedDaysSource, 'duplicate_month_conflict');
  assert.equal(recon.hasDuplicateMonthConflict, true);
  assert.equal(recon.hasUnresolvedOverlap, true);
  assert.deepEqual(recon.duplicateConflictMonths, ['2025-03']);
  assert.deepEqual(recon.mixedOverlapMonths, ['2025-03']);
  assert.equal(recon.mixedOverlapPayslipWorkedDays, 0);
  assert.deepEqual(recon.mixedOverlapDetails, []);
  assert.equal(recon.warnings.includes('payslip_duplicate_month_conflict:2025-03'), true);
  assert.equal(recon.warnings.includes('attendance_payslip_overlap_unresolved:2025-03'), true);
});

test('P444-06: Case C — invalid values (NaN, Infinity, -5, undefined) never override a valid positive value', () => {
  const recon = reconcileEarnedLeaveWorkedSources({
    eligibleWorkedDates: [],
    attendance: [],
    paySlips: [
      makePaySlip('user-p444', '2025-04', Number.NaN, true, '-nan'),
      makePaySlip('user-p444', '2025-04', -5, true, '-neg'),
      makePaySlip('user-p444', '2025-04', Number.POSITIVE_INFINITY, true, '-inf'),
      makePaySlip('user-p444', '2025-04', undefined, true, '-undef'),
      makePaySlip('user-p444', '2025-04', 20, true, '-valid'),
    ],
    joinDate: '2024-01-01',
    asOfDate: '2025-12-31',
    userId: 'user-p444',
  });

  assert.equal(recon.hasDuplicateMonthConflict, false);
  assert.equal(recon.workedDaysSource, 'payslip_aggregate');
  assert.equal(recon.payslipAggregateWorkedDays, 20);
  assert.deepEqual(recon.payslipAggregateMonths, ['2025-04']);
});

test('P444-07: Case C — finite zero alongside positive value IS flagged as a conflict [0, 20]', () => {
  const recon = reconcileEarnedLeaveWorkedSources({
    eligibleWorkedDates: [],
    attendance: [],
    paySlips: [
      makePaySlip('user-p444', '2025-04', 20, true, '-pos'),
      makePaySlip('user-p444', '2025-04', 0, true, '-zero'),
    ],
    joinDate: '2024-01-01',
    asOfDate: '2025-12-31',
    userId: 'user-p444',
  });

  assert.equal(recon.hasDuplicateMonthConflict, true);
  assert.equal(recon.workedDaysSource, 'duplicate_month_conflict');
  assert.equal(recon.payslipAggregateWorkedDays, 0);
  assert.deepEqual(recon.duplicateConflictDetails[0].conflictingPresentDays, [0, 20]);
});

test('P444-08: Case C — all zero or invalid months are safely skipped without false conflict', () => {
  const recon = reconcileEarnedLeaveWorkedSources({
    eligibleWorkedDates: [],
    attendance: [],
    paySlips: [
      makePaySlip('user-p444', '2025-04', 0, true, '-z1'),
      makePaySlip('user-p444', '2025-04', Number.NaN, true, '-nan'),
      makePaySlip('user-p444', '2025-04', -2, true, '-neg'),
    ],
    joinDate: '2024-01-01',
    asOfDate: '2025-12-31',
    userId: 'user-p444',
  });

  assert.equal(recon.hasDuplicateMonthConflict, false);
  assert.equal(recon.workedDaysSource, 'none');
  assert.equal(recon.payslipAggregateWorkedDays, 0);
  assert.deepEqual(recon.warnings, []);
});

test('P444-09: explicit company override CANNOT conceal an unresolved duplicate-month conflict', () => {
  const el = calculateAuthoritativeEarnedLeave({
    joinDate: '2024-01-01',
    asOfDate: '2025-12-31',
    dateOfBirth: '1995-05-10',
    establishmentType: 'factory',
    eligibleWorkedDays: 200,
    explicitOverride: {
      divisor: 15,
      normalCapDays: 50,
      sourceLabel: 'Appointment Letter Override',
      provenance: 'company_policy',
    },
    hasDuplicateMonthConflict: true,
    extraWarnings: ['payslip_duplicate_month_conflict:2025-02'],
  });

  assert.equal(el.calculationStatus, 'INSUFFICIENT_DATA');
  assert.equal(el.ruleVerificationStatus, 'UNVERIFIED');
  assert.equal(el.hasUnverifiedCalculation, true);
  assert.equal(el.divisor, null);
  assert.equal(el.normalCapDays, null);
  assert.equal(el.grossAccruedDays, 0);
  assert.equal(el.exactAccruedDays, null);
  assert.equal(el.isOverrideApplied, false);
  assert.equal(el.warnings.includes('payslip_duplicate_month_conflict:2025-02'), true);

  // Also verify through computeAllLeaveBalances with a company_policy rule
  const snaps = computeAllLeaveBalances({
    rules: [companyOverrideRule],
    year: 2025,
    leaves: [],
    adjustments: [],
    attendance: [],
    policy: basePolicy(),
    joinDate: '2024-01-01',
    asOfDate: '2025-12-31',
    dateOfBirth: '1995-05-10',
    paySlips: [
      makePaySlip('user-p444', '2025-02', 18, true, '-a'),
      makePaySlip('user-p444', '2025-02', 22, true, '-b'),
    ],
    userId: 'user-p444',
  });

  assert.equal(snaps[0].calculation_status, 'INSUFFICIENT_DATA');
  assert.equal(snaps[0].rule_verification_status, 'UNVERIFIED');
  assert.equal(snaps[0].has_unverified_calculation, true);
  assert.equal(snaps[0].worked_days_source, 'duplicate_month_conflict');
  assert.deepEqual(snaps[0].duplicate_conflict_months, ['2025-02']);
  assert.equal(snaps[0].accrued_leave, 0);
});

test('P444-10: historical balances and Sec. 117(7) refused leave are preserved during conflict', () => {
  const adjustments: LeaveBalanceAdjustment[] = [
    {
      id: 'adj-open',
      user_id: 'user-p444',
      leave_type: 'annual',
      leave_year: 2025,
      adjustment_type: 'opening_balance',
      days: 5,
      effective_date: '2025-01-01',
      reason: 'Opening balance',
      created_at: '2025-01-01T00:00:00Z',
    },
    {
      id: 'adj-cf',
      user_id: 'user-p444',
      leave_type: 'annual',
      leave_year: 2025,
      adjustment_type: 'carry_forward',
      days: 3,
      effective_date: '2025-01-01',
      reason: 'Carry forward',
      created_at: '2025-01-01T00:00:00Z',
    },
    {
      id: 'adj-manual',
      user_id: 'user-p444',
      leave_type: 'annual',
      leave_year: 2025,
      adjustment_type: 'manual_adjustment',
      days: 2,
      effective_date: '2025-01-02',
      reason: 'Manual adjustment',
      created_at: '2025-01-02T00:00:00Z',
    },
    {
      id: 'adj-refused',
      user_id: 'user-p444',
      leave_type: 'annual',
      leave_year: 2025,
      adjustment_type: 'refused_leave_adjustment',
      days: 4,
      effective_date: '2025-06-01',
      reason: 'Sec. 117(7) refused leave',
      created_at: '2025-06-01T00:00:00Z',
    },
  ];

  const snaps = computeAllLeaveBalances({
    rules: [annualRule],
    year: 2025,
    leaves: [],
    adjustments,
    attendance: [],
    policy: basePolicy(),
    joinDate: '2024-01-01',
    asOfDate: '2025-12-31',
    dateOfBirth: '1995-05-10',
    paySlips: [
      makePaySlip('user-p444', '2025-02', 19, true, '-a'),
      makePaySlip('user-p444', '2025-02', 21, true, '-b'),
    ],
    userId: 'user-p444',
  });

  const s = snaps[0];
  assert.equal(s.accrued_leave, 0);
  assert.equal(s.opening_balance, 5);
  assert.equal(s.carry_forward, 3);
  assert.equal(s.refused_leave_preserved, 4);
  assert.equal(s.remaining_balance, 14);
  assert.equal(s.calculation_status, 'INSUFFICIENT_DATA');
  assert.equal(s.worked_days_source, 'duplicate_month_conflict');
});

test('P444-11: locked PaySlip inputs are never mutated', () => {
  const slipA = Object.freeze(makePaySlip('user-p444', '2025-02', 20, true, '-a'));
  const slipB = Object.freeze(makePaySlip('user-p444', '2025-02', 24, true, '-b'));
  const snapshotBefore = JSON.stringify([slipA, slipB]);

  const recon = reconcileEarnedLeaveWorkedSources({
    eligibleWorkedDates: [],
    attendance: [],
    paySlips: [slipA, slipB],
    joinDate: '2024-01-01',
    asOfDate: '2025-12-31',
    userId: 'user-p444',
  });

  assert.equal(recon.hasDuplicateMonthConflict, true);
  assert.equal(JSON.stringify([slipA, slipB]), snapshotBefore);
});

test('P444-12: Final Settlement and LeaveBalanceSnapshot agree on conflict status, and attendance-only / payslip-only remain unchanged', () => {
  const conflictingSlips = [
    makePaySlip('user-p444', '2025-02', 20, true, '-a'),
    makePaySlip('user-p444', '2025-02', 22, true, '-b'),
  ];

  const settlementConflict = reconcileAppDataForSettlement({
    profile: baseProfile(),
    grade: baseGrade,
    joinDate: '2024-01-01',
    separationDate: '2025-12-31',
    attendance: [],
    overtime: [],
    leaves: [],
    paySlips: conflictingSlips,
    establishmentType: 'factory',
    dateOfBirth: '1995-05-10',
  });

  const snapshotConflict = computeAllLeaveBalances({
    rules: [annualRule],
    year: 2025,
    leaves: [],
    adjustments: [],
    attendance: [],
    policy: basePolicy(),
    joinDate: '2024-01-01',
    asOfDate: '2025-12-31',
    dateOfBirth: '1995-05-10',
    paySlips: conflictingSlips,
    userId: 'user-p444',
  })[0];

  assert.equal(settlementConflict.earnedLeave.workedDaysSource, 'duplicate_month_conflict');
  assert.equal(snapshotConflict.worked_days_source, 'duplicate_month_conflict');
  assert.equal(settlementConflict.earnedLeave.calculationStatus, 'INSUFFICIENT_DATA');
  assert.equal(snapshotConflict.calculation_status, 'INSUFFICIENT_DATA');
  assert.equal(settlementConflict.earnedLeave.hasDuplicateMonthConflict, true);
  assert.deepEqual(settlementConflict.earnedLeave.duplicateConflictMonths, ['2025-02']);
  assert.deepEqual(snapshotConflict.duplicate_conflict_months, ['2025-02']);
  assert.equal(
    settlementConflict.earnedLeave.warnings?.includes('payslip_duplicate_month_conflict:2025-02'),
    true
  );
  assert.equal(
    snapshotConflict.warnings?.includes('payslip_duplicate_month_conflict:2025-02'),
    true
  );

  // Attendance-only unchanged
  const attDates = makeIsoRange('2025-01-01', 18);
  const attOnlyRecon = reconcileEarnedLeaveWorkedSources({
    eligibleWorkedDates: attDates,
    attendance: makeAttendance('user-p444', attDates),
    paySlips: [],
    joinDate: '2024-01-01',
    asOfDate: '2025-12-31',
    userId: 'user-p444',
  });
  assert.equal(attOnlyRecon.workedDaysSource, 'attendance_dates');
  assert.equal(attOnlyRecon.attendanceWorkedDays, 18);
  assert.equal(attOnlyRecon.hasDuplicateMonthConflict, false);

  // Payslip-only unchanged
  const slipOnlyRecon = reconcileEarnedLeaveWorkedSources({
    eligibleWorkedDates: [],
    attendance: [],
    paySlips: [makePaySlip('user-p444', '2025-06', 24, true)],
    joinDate: '2024-01-01',
    asOfDate: '2025-12-31',
    userId: 'user-p444',
  });
  assert.equal(slipOnlyRecon.workedDaysSource, 'payslip_aggregate');
  assert.equal(slipOnlyRecon.payslipAggregateWorkedDays, 24);
  assert.equal(slipOnlyRecon.hasDuplicateMonthConflict, false);
});
