import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateAuthoritativeEarnedLeave,
  computeAllLeaveBalances,
} from './leaveHolidayEngine';
import {
  calculateFinalSettlement,
  reconcileAppDataForSettlement,
} from './finalSettlementEngine';
import type {
  AttendanceRecord,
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
  locked = true
): PaySlip {
  return {
    id: `slip-${userId}-${monthYear}`,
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
    id: 'user-p442',
    full_name: 'Worker P442',
    employee_id: 'EMP-442',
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
    user_id: 'user-p442',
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

test('P442-01: Invalid join date with supplied workedDates returns INSUFFICIENT_DATA / UNVERIFIED', () => {
  const res = calculateAuthoritativeEarnedLeave({
    joinDate: '2024-02-30',
    asOfDate: '2026-06-01',
    dateOfBirth: '1995-05-10',
    establishmentType: 'factory',
    eligibleWorkedDays: 36,
    workedDates: makeIsoRange('2026-04-01', 36),
  });
  assert.equal(res.calculationStatus, 'INSUFFICIENT_DATA');
  assert.equal(res.ruleVerificationStatus, 'UNVERIFIED');
  assert.equal(res.hasUnverifiedCalculation, true);
  assert.equal(res.divisor, null);
  assert.equal(res.normalCapDays, null);
  assert.equal(res.grossAccruedDays, 0);
  assert.equal(res.exactAccruedDays, null);
});

test('P442-02: Invalid service date range (joinDate > asOfDate) never returns verified_statutory', () => {
  const withDates = calculateAuthoritativeEarnedLeave({
    joinDate: '2026-07-01',
    asOfDate: '2026-06-01',
    dateOfBirth: '1995-05-10',
    establishmentType: 'factory',
    eligibleWorkedDays: 20,
    workedDates: makeIsoRange('2026-05-01', 20),
  });
  const withoutDates = calculateAuthoritativeEarnedLeave({
    joinDate: '2026-07-01',
    asOfDate: '2026-06-01',
    dateOfBirth: '1995-05-10',
    establishmentType: 'factory',
    eligibleWorkedDays: 20,
  });
  assert.equal(withDates.calculationStatus, 'INSUFFICIENT_DATA');
  assert.notEqual(withDates.calculationStatus, 'verified_statutory');
  assert.equal(withDates.hasUnverifiedCalculation, true);
  assert.equal(withoutDates.calculationStatus, 'INSUFFICIENT_DATA');
  assert.notEqual(withoutDates.calculationStatus, 'verified_statutory');
  assert.equal(withoutDates.hasUnverifiedCalculation, true);
});

test('P442-03: Missing workedDates across a legal transition remains INSUFFICIENT_DATA', () => {
  const res = calculateAuthoritativeEarnedLeave({
    joinDate: '2024-01-01',
    asOfDate: '2026-05-15',
    dateOfBirth: '2010-06-15',
    establishmentType: 'factory',
    eligibleWorkedDays: 90,
  });
  assert.equal(res.calculationStatus, 'INSUFFICIENT_DATA');
  assert.equal(res.ruleVerificationStatus, 'UNVERIFIED');
  assert.equal(res.hasUnverifiedCalculation, true);
  assert.equal(res.divisor, null);
  assert.equal(res.normalCapDays, null);
  assert.equal(res.grossAccruedDays, 0);
  assert.equal(res.exactAccruedDays, null);
});

test('P442-04: hasUnverifiedCalculation is true for every INSUFFICIENT_DATA case', () => {
  const cases = [
    calculateAuthoritativeEarnedLeave({
      joinDate: '',
      asOfDate: '2026-06-01',
      dateOfBirth: '1995-05-10',
      establishmentType: 'factory',
      eligibleWorkedDays: 18,
      workedDates: makeIsoRange('2026-05-01', 18),
    }),
    calculateAuthoritativeEarnedLeave({
      joinDate: 'bad-date',
      asOfDate: '2026-06-01',
      dateOfBirth: '1995-05-10',
      establishmentType: 'factory',
      eligibleWorkedDays: 18,
    }),
    calculateAuthoritativeEarnedLeave({
      joinDate: '2024-01-01',
      asOfDate: '2026-05-01',
      dateOfBirth: '2010-06-15',
      establishmentType: 'factory',
      eligibleWorkedDays: 45,
    }),
  ];
  for (const c of cases) {
    assert.equal(c.calculationStatus, 'INSUFFICIENT_DATA');
    assert.equal(c.ruleVerificationStatus, 'UNVERIFIED');
    assert.equal(c.hasUnverifiedCalculation, true);
    assert.equal(c.grossAccruedDays, 0);
    assert.equal(c.exactAccruedDays, null);
  }
});

test('P442-05: No statutory accrual is fabricated when exact dates are required but unavailable', () => {
  const res = calculateAuthoritativeEarnedLeave({
    joinDate: '2026-01-01',
    asOfDate: '2026-05-01',
    dateOfBirth: '2008-03-15', // turns 18 on 2026-03-15 inside tenure
    establishmentType: 'factory',
    eligibleWorkedDays: 100,
    minServiceMonths: 0,
  });
  assert.equal(res.calculationStatus, 'INSUFFICIENT_DATA');
  assert.equal(res.grossAccruedDays, 0);
  assert.equal(res.exactAccruedDays, null);
});

test('P442-06: Existing balances and Sec. 117(7) refused leave remain preserved during INSUFFICIENT_DATA', () => {
  const res = calculateAuthoritativeEarnedLeave({
    joinDate: 'invalid-join',
    asOfDate: '2026-06-01',
    dateOfBirth: '1995-05-10',
    establishmentType: 'factory',
    eligibleWorkedDays: 36,
    workedDates: makeIsoRange('2026-04-01', 36),
    openingBalance: 42, // exceeds normal cap of 40; must NOT be silently capped during INSUFFICIENT_DATA
    carryForwardDays: 5,
    manualAdjustments: 3,
    refusedLeaveAdjustments: 6,
    usedDays: 4,
  });
  assert.equal(res.calculationStatus, 'INSUFFICIENT_DATA');
  assert.equal(res.normalCapDays, null);
  assert.equal(res.normalRemainingDays, 46); // 42 + 5 + 3 - 4
  assert.equal(res.refusedLeavePreservedDays, 6);
  assert.equal(res.totalAvailableWithRefusedDays, 52);
});

test('P442-07: Final Settlement does NOT discard reliable payslip-derived worked days when no transition boundary exists', () => {
  // Adult factory worker (1:18, no transition boundary across tenure)
  const attDates = makeIsoRange('2026-04-01', 18); // 18 days from attendance logs
  const slip = makePaySlip('user-p442', '2026-03', 18, true); // 18 days from locked payslip (no March att)
  const slipSnapshot = JSON.stringify(slip);

  const recon = reconcileAppDataForSettlement({
    userId: 'user-p442',
    joinDate: '2024-01-01',
    separationDate: '2026-04-30',
    profile: baseProfile({ date_of_birth: '1995-05-10' }),
    grade: baseGrade,
    attendance: makeAttendance('user-p442', attDates),
    overtime: [],
    leaves: [],
    paySlips: [slip],
    establishmentType: 'factory',
    dateOfBirth: '1995-05-10',
  });

  // 18 attendance + 18 payslip = 36 worked days -> 36 / 18 = 2 days accrued (non-segmented safe path)
  assert.equal(recon.earnedLeave.calculationStatus, 'verified_statutory');
  assert.equal(recon.earnedLeave.workedDaysSource, 'attendance_plus_payslip_aggregate');
  assert.equal(recon.earnedLeave.payslipAggregateWorkedDays, 18);
  assert.deepEqual(recon.earnedLeave.payslipAggregateMonths, ['2026-03']);
  assert.equal(recon.earnedLeave.appLoggedWorkedDays, 36);
  assert.equal(recon.earnedLeave.grossAccruedDays, 2);
  assert.equal(recon.earnedLeave.usedSegmentedAccrual, false);
  assert.ok(
    (recon.earnedLeave.warnings ?? []).some((w) =>
      w.startsWith('non_segmented_payslip_aggregate_included:18')
    )
  );
  // Locked PaySlip untouched
  assert.equal(JSON.stringify(slip), slipSnapshot);
});

test('P442-08: Attendance and payslip months are deduplicated (never double-counted)', () => {
  // March has 20 attendance rows AND a payslip with present_days = 26 -> March MUST NOT add 26 again
  const marAtt = makeIsoRange('2026-03-01', 20);
  const marSlip = makePaySlip('user-p442', '2026-03', 26, true);
  // February has NO attendance rows and a payslip with present_days = 16 -> included once
  const febSlip = makePaySlip('user-p442', '2026-02', 16, true);

  const recon = reconcileAppDataForSettlement({
    userId: 'user-p442',
    joinDate: '2024-01-01',
    separationDate: '2026-03-31',
    profile: baseProfile({ date_of_birth: '1995-05-10' }),
    grade: baseGrade,
    attendance: makeAttendance('user-p442', marAtt),
    overtime: [],
    leaves: [],
    paySlips: [marSlip, febSlip],
    establishmentType: 'factory',
    dateOfBirth: '1995-05-10',
  });

  // 20 (March att) + 16 (Feb slip) = 36 (NOT 62), and March is flagged as unresolved overlap
  assert.equal(recon.earnedLeave.payslipAggregateWorkedDays, 16);
  assert.deepEqual(recon.earnedLeave.payslipAggregateMonths, ['2026-02']);
  assert.equal(recon.earnedLeave.appLoggedWorkedDays, 36);
  assert.equal(recon.earnedLeave.workedDaysSource, 'mixed_overlap_unresolved');
  assert.equal(recon.earnedLeave.hasUnresolvedOverlap, true);
  assert.deepEqual(recon.earnedLeave.mixedOverlapMonths, ['2026-03']);
  assert.equal(recon.earnedLeave.mixedOverlapPayslipWorkedDays, 26);
  assert.equal(recon.earnedLeave.calculationStatus, 'INSUFFICIENT_DATA');
  assert.equal(recon.earnedLeave.grossAccruedDays, 0);
});

test('P442-09: Aggregate-only payslip data across a legal transition boundary returns INSUFFICIENT_DATA', () => {
  // Adolescent factory worker crossing 2026-04-10 (1:15 -> 1:14)
  const aprAtt = makeIsoRange('2026-04-10', 14);
  const marSlip = makePaySlip('user-p442', '2026-03', 20, true); // aggregate-only month

  const recon = reconcileAppDataForSettlement({
    userId: 'user-p442',
    joinDate: '2024-01-01',
    separationDate: '2026-04-30',
    profile: baseProfile({ date_of_birth: '2010-06-15' }),
    grade: baseGrade,
    attendance: makeAttendance('user-p442', aprAtt),
    overtime: [],
    leaves: [],
    paySlips: [marSlip],
    establishmentType: 'factory',
    dateOfBirth: '2010-06-15',
  });

  assert.equal(recon.earnedLeave.calculationStatus, 'INSUFFICIENT_DATA');
  assert.equal(recon.earnedLeave.authoritativeResult?.ruleVerificationStatus, 'UNVERIFIED');
  assert.equal(recon.earnedLeave.authoritativeResult?.hasUnverifiedCalculation, true);
  assert.equal(recon.earnedLeave.grossAccruedDays, 0);
  assert.equal(recon.earnedLeave.payslipAggregateWorkedDays, 20);
  assert.ok(
    (recon.earnedLeave.warnings ?? []).some((w) =>
      w.startsWith('payslip_aggregate_across_transition:2026-03')
    )
  );
});

test('P442-10: LeaveBalanceSnapshot, Leaves engine, and Final Settlement expose consistent INSUFFICIENT_DATA status', () => {
  const profile = baseProfile({ join_date: 'invalid-join', date_of_birth: '1995-05-10' });
  const att = makeAttendance('user-p442', makeIsoRange('2026-04-01', 20));

  const balances = computeAllLeaveBalances({
    rules: [annualRule],
    year: 2026,
    leaves: [],
    adjustments: [],
    attendance: att,
    overtime: [],
    holidayEvents: [],
    policy: basePolicy(),
    joinDate: profile.join_date,
    dateOfBirth: profile.date_of_birth,
    asOfDate: '2026-04-30',
  });

  const recon = reconcileAppDataForSettlement({
    userId: 'user-p442',
    joinDate: profile.join_date,
    separationDate: '2026-04-30',
    profile,
    grade: baseGrade,
    attendance: att,
    overtime: [],
    leaves: [],
    paySlips: [],
    establishmentType: 'factory',
    dateOfBirth: profile.date_of_birth,
  });

  assert.equal(balances[0].calculation_status, 'INSUFFICIENT_DATA');
  assert.equal(balances[0].has_unverified_calculation, true);
  assert.equal(balances[0].rule_verification_status, 'UNVERIFIED');
  assert.equal(recon.earnedLeave.calculationStatus, balances[0].calculation_status);
  assert.equal(
    recon.earnedLeave.authoritativeResult?.hasUnverifiedCalculation,
    balances[0].has_unverified_calculation
  );
  assert.equal(
    recon.earnedLeave.authoritativeResult?.ruleVerificationStatus,
    balances[0].rule_verification_status
  );
});

test('P442-11: Existing adult/adolescent statutory divisor rules remain intact', () => {
  const adult = calculateAuthoritativeEarnedLeave({
    joinDate: '2024-01-01',
    asOfDate: '2026-06-01',
    dateOfBirth: '1990-01-01',
    establishmentType: 'factory',
    eligibleWorkedDays: 180,
  });
  assert.equal(adult.calculationStatus, 'verified_statutory');
  assert.equal(adult.divisor, 18);
  assert.equal(adult.normalCapDays, 40);
  assert.equal(adult.grossAccruedDays, 10);

  const adolPost = calculateAuthoritativeEarnedLeave({
    joinDate: '2024-01-01',
    asOfDate: '2026-05-15',
    dateOfBirth: '2010-06-15',
    establishmentType: 'factory',
    eligibleWorkedDays: 28,
    workedDates: makeIsoRange('2026-04-10', 28),
  });
  assert.equal(adolPost.calculationStatus, 'verified_statutory');
  assert.equal(adolPost.divisor, 14);
  assert.equal(adolPost.normalCapDays, 60);
  assert.equal(adolPost.grossAccruedDays, 2);
});

test('P442-12: Phase 4.1.1 under-12-month eligibility & voluntary benefit separation remain intact', () => {
  const settlement = calculateFinalSettlement({
    joinDate: '2026-01-01',
    separationDate: '2026-06-01',
    basicWage: 7000,
    grossSalary: 12500,
    hourlyOtRate: 67.31,
    separationReason: 'resignation',
    noticeServedOrGiven: true,
    gratuityPolicy: 'statutory',
    unavailedEarnedLeaveDays: 10,
    voluntaryCompanyLeaveBenefitAmount: 2500,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  });
  assert.equal(settlement.leaveEncashmentAmount, 0);
  assert.equal(settlement.voluntaryCompanyLeaveBenefitAmount, 2500);
});
