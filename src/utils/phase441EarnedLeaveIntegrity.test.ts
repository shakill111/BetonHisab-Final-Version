import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateAuthoritativeEarnedLeave,
  calculateSegmentedEarnedLeaveAccrual,
  classifyWorkerAgeForDate,
  computeAllLeaveBalances,
  getAgeMilestoneBirthdayIso,
  getEighteenthBirthdayIso,
  getEligibleWorkedDatesForEarnedLeave,
  resolveSection117EarnedLeaveRule,
} from './leaveHolidayEngine';
import {
  calculateFinalSettlement,
  reconcileAppDataForSettlement,
} from './finalSettlementEngine';
import { buildSupabaseProfilePayload } from './profileHydrationHelpers';
import {
  getUserDobStorageKey,
  loadUserDobFromStorage,
  saveUserDobToStorage,
} from './workplaceSettingsResolver';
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

const baseProfile = (overrides: Partial<WorkerProfile> = {}): WorkerProfile =>
  ({
    id: 'user-a',
    full_name: 'Test Worker',
    employee_id: 'EMP-001',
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
    user_id: 'user-a',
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

test('P441-01: Missing DOB with known factory establishment returns UNVERIFIED_AGE and does NOT assume 1:18 / 40', () => {
  const res = calculateAuthoritativeEarnedLeave({
    joinDate: '2023-01-01',
    asOfDate: '2026-06-01',
    dateOfBirth: null,
    establishmentType: 'factory',
    eligibleWorkedDays: 180,
    divisor: 18,
    maxAccumulationCap: 40,
    openingBalance: 12,
    carryForwardDays: 5,
    manualAdjustments: 2,
    refusedLeaveAdjustments: 3,
    usedDays: 4,
  });

  assert.equal(res.calculationStatus, 'UNVERIFIED_AGE');
  assert.equal(res.hasUnverifiedCalculation, true);
  assert.equal(res.divisor, null);
  assert.equal(res.normalCapDays, null);
  assert.equal(res.maxAccumulationCap, null);
  assert.equal(res.grossAccruedDays, 0);
  // Existing recorded balances must be preserved (12 + 5 + 2 - 4 = 15; refused = 3 separately)
  assert.equal(res.normalRemainingDays, 15);
  assert.equal(res.refusedLeavePreservedDays, 3);
  assert.equal(res.totalAvailableWithRefusedDays, 18);
});

test('P441-02: Invalid DOB string with known establishment returns UNVERIFIED_AGE without assumed statutory rate', () => {
  const res = calculateAuthoritativeEarnedLeave({
    joinDate: '2023-01-01',
    asOfDate: '2026-06-01',
    dateOfBirth: '2000-02-30',
    establishmentType: 'factory',
    eligibleWorkedDays: 180,
  });
  assert.equal(res.calculationStatus, 'UNVERIFIED_AGE');
  assert.equal(res.divisor, null);
  assert.equal(res.normalCapDays, null);
  assert.equal(res.ageClassification, 'unverified');
});

test('P441-03: Verified adult factory worker uses 1:18 divisor and 40 cap', () => {
  const res = calculateAuthoritativeEarnedLeave({
    joinDate: '2023-01-01',
    asOfDate: '2026-06-01',
    dateOfBirth: '1995-05-10',
    establishmentType: 'factory',
    eligibleWorkedDays: 180,
  });
  assert.equal(res.calculationStatus, 'verified_statutory');
  assert.equal(res.divisor, 18);
  assert.equal(res.normalCapDays, 40);
  assert.equal(res.grossAccruedDays, 10);
});

test('P441-04: Verified adolescent factory worker before 2026-04-10 uses 1:15 divisor and 60 cap', () => {
  const res = calculateAuthoritativeEarnedLeave({
    joinDate: '2024-01-01',
    asOfDate: '2026-04-09',
    dateOfBirth: '2010-06-15',
    establishmentType: 'factory',
    eligibleWorkedDays: 150,
  });
  assert.equal(res.calculationStatus, 'verified_statutory');
  assert.equal(res.ageClassification, 'adolescent');
  assert.equal(res.divisor, 15);
  assert.equal(res.normalCapDays, 60);
  assert.equal(res.grossAccruedDays, 10);
});

test('P441-05: Verified adolescent factory worker on/after 2026-04-10 uses 1:14 divisor and 60 cap', () => {
  const rule = resolveSection117EarnedLeaveRule({
    establishmentType: 'factory',
    ageClassification: 'adolescent',
    referenceDate: '2026-04-10',
  });
  assert.equal(rule.divisor, 14);
  assert.equal(rule.normalCapDays, 60);

  const workedDates = makeIsoRange('2026-04-10', 28);
  const res = calculateAuthoritativeEarnedLeave({
    joinDate: '2024-01-01',
    asOfDate: '2026-05-20',
    dateOfBirth: '2010-06-15',
    establishmentType: 'factory',
    eligibleWorkedDays: workedDates.length,
    workedDates,
  });
  assert.equal(res.calculationStatus, 'verified_statutory');
  assert.equal(res.divisor, 14);
  assert.equal(res.normalCapDays, 60);
  assert.equal(res.grossAccruedDays, 2);
});

test('P441-06: Legacy default policy divisor/cap (18/40) cannot override verified statutory adolescent rule (1:14/60)', () => {
  const workedDates = makeIsoRange('2026-04-10', 28);
  const res = calculateAuthoritativeEarnedLeave({
    joinDate: '2024-01-01',
    asOfDate: '2026-05-20',
    dateOfBirth: '2010-06-15',
    establishmentType: 'factory',
    eligibleWorkedDays: workedDates.length,
    workedDates,
    divisor: 18,
    maxAccumulationCap: 40,
  });
  assert.equal(res.calculationStatus, 'verified_statutory');
  assert.equal(res.divisor, 14);
  assert.equal(res.normalCapDays, 60);
  assert.equal(res.isOverrideApplied, false);
});

test('P441-07: Explicit company/contractual override is applied and clearly distinguishable from statutory rule', () => {
  const res = calculateAuthoritativeEarnedLeave({
    joinDate: '2023-01-01',
    asOfDate: '2026-06-01',
    dateOfBirth: '1995-05-10',
    establishmentType: 'factory',
    eligibleWorkedDays: 120,
    explicitOverride: {
      divisor: 12,
      normalCapDays: 50,
      sourceLabel: 'CBA 2026',
      provenance: 'company_policy',
    },
  });
  assert.equal(res.calculationStatus, 'explicit_override');
  assert.equal(res.isOverrideApplied, true);
  assert.equal(res.ruleVerificationStatus, 'override');
  assert.equal(res.divisor, 12);
  assert.equal(res.normalCapDays, 50);
  assert.equal(res.grossAccruedDays, 10);
  assert.equal(res.overrideSourceLabel, 'CBA 2026');
  assert.equal(res.overrideProvenance, 'company_policy');
});

test('P441-08: Segmented accrual runs inside calculateAuthoritativeEarnedLeave across 18th birthday transition', () => {
  // DOB 2008-06-10 -> turns 18 on 2026-06-10
  // Worked 15 days before 2026-06-10 (adolescent factory post-Apr-10 => 1:14)
  // Worked 18 days on/after 2026-06-10 (adult factory => 1:18)
  const preDates = makeIsoRange('2026-05-20', 14); // 14/14 = 1
  const postDates = makeIsoRange('2026-06-10', 18); // 18/18 = 1
  const res = calculateAuthoritativeEarnedLeave({
    joinDate: '2024-01-01',
    asOfDate: '2026-07-05',
    dateOfBirth: '2008-06-10',
    establishmentType: 'factory',
    eligibleWorkedDays: preDates.length + postDates.length,
    workedDates: [...preDates, ...postDates],
  });
  assert.equal(res.calculationStatus, 'verified_statutory');
  assert.equal(res.usedSegmentedAccrual, true);
  // 2024-01-01..2026-04-09 (1:15), 2026-04-10..2026-06-09 (1:14), 2026-06-10..2026-07-05 (1:18)
  assert.equal(res.segments.length, 3);
  assert.equal(res.segments[0].divisor, 15);
  assert.equal(res.segments[1].divisor, 14);
  assert.equal(res.segments[2].divisor, 18);
  assert.equal(res.grossAccruedDays, 2);
});

test('P441-09: Segmented accrual splits at 2026-04-10 Act No. 43 of 2026 effective date for adolescent factory worker', () => {
  const preDates = makeIsoRange('2026-03-25', 15); // 2026-03-25 .. 2026-04-08 (15 days, 1:15)
  const postDates = makeIsoRange('2026-04-10', 14); // 2026-04-10 .. 2026-04-23 (14 days, 1:14)
  const res = calculateSegmentedEarnedLeaveAccrual({
    establishmentType: 'factory',
    dateOfBirth: '2010-06-15',
    joinDate: '2024-01-01',
    asOfDate: '2026-04-30',
    workedDates: [...preDates, ...postDates],
  });
  assert.equal(res.calculationStatus, 'verified_statutory');
  assert.equal(res.hasTransitionBoundary, true);
  // 2024-01-01..2024-06-14 (pre-14, 0 worked), 2024-06-15..2026-04-09 (1:15), 2026-04-10..2026-04-30 (1:14)
  const activeSegs = res.segments.filter((s) => s.workedDays > 0);
  assert.equal(activeSegs.length, 2);
  assert.equal(activeSegs[0].divisor, 15);
  assert.equal(activeSegs[1].divisor, 14);
  assert.equal(res.totalAccruedDays, 2);
});

test('P441-10: Exact fractional accrual preserved across segments before flooring (14/15 + 2/14 = 1.0762 -> 1)', () => {
  const preDates = makeIsoRange('2026-03-26', 14); // 14 days at 1:15
  const postDates = makeIsoRange('2026-04-10', 2); // 2 days at 1:14
  const res = calculateSegmentedEarnedLeaveAccrual({
    establishmentType: 'factory',
    dateOfBirth: '2010-06-15',
    joinDate: '2024-01-01',
    asOfDate: '2026-04-20',
    workedDates: [...preDates, ...postDates],
  });
  assert.equal(res.calculationStatus, 'verified_statutory');
  assert.equal(res.totalAccruedDays, 1);
  assert.ok(res.totalExactAccruedDays !== null);
  assert.ok(Math.abs(res.totalExactAccruedDays - (14 / 15 + 2 / 14)) < 1e-4);
});

test('P441-11: Missing workedDates across a transition boundary returns INSUFFICIENT_DATA', () => {
  const res = calculateAuthoritativeEarnedLeave({
    joinDate: '2024-01-01',
    asOfDate: '2026-05-01',
    dateOfBirth: '2010-06-15',
    establishmentType: 'factory',
    eligibleWorkedDays: 60,
  });
  assert.equal(res.calculationStatus, 'INSUFFICIENT_DATA');
  assert.equal(res.hasUnverifiedCalculation, true);
  assert.equal(res.grossAccruedDays, 0);
});

test('P441-12: Invalid and duplicate worked dates are excluded from segmented accrual', () => {
  const res = calculateSegmentedEarnedLeaveAccrual({
    establishmentType: 'factory',
    dateOfBirth: '1995-01-01',
    joinDate: '2024-01-01',
    asOfDate: '2026-05-01',
    workedDates: [
      '2026-04-01',
      '2026-04-01', // duplicate
      '2026-02-30', // invalid
      'not-a-date', // invalid
      ...makeIsoRange('2026-04-02', 17), // total 18 unique valid dates
    ],
  });
  assert.equal(res.duplicateDatesRemoved, 1);
  assert.equal(res.excludedInvalidDates, 2);
  assert.equal(res.totalWorkedDays, 18);
  assert.equal(res.totalAccruedDays, 1);
});

test('P441-13: Leaves balance engine and Final Settlement reconciliation achieve parity for segmented accrual', () => {
  const preDates = makeIsoRange('2026-03-26', 14);
  const postDates = makeIsoRange('2026-04-10', 2);
  const att = makeAttendance('user-a', [...preDates, ...postDates]);
  const profile = baseProfile({ join_date: '2024-01-01', date_of_birth: '2010-06-15' });
  const policy = basePolicy({ establishment_type: 'factory' });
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

  const balances = computeAllLeaveBalances({
    rules: [annualRule],
    year: 2026,
    leaves: [],
    adjustments: [],
    attendance: att,
    overtime: [],
    holidayEvents: [],
    policy,
    joinDate: profile.join_date,
    dateOfBirth: profile.date_of_birth,
    asOfDate: '2026-04-30',
  });

  const recon = reconcileAppDataForSettlement({
    userId: 'user-a',
    joinDate: profile.join_date,
    separationDate: '2026-04-30',
    profile,
    grade: baseGrade,
    attendance: att,
    overtime: [],
    leaves: [],
    paySlips: [],
    holidayEvents: [],
    leaveAdjustments: [],
    weeklyOffDay: 5,
    establishmentType: 'factory',
    dateOfBirth: profile.date_of_birth,
  });

  const workedDates = getEligibleWorkedDatesForEarnedLeave({
    attendance: att,
    overtime: [],
    leaves: [],
    holidayEvents: [],
    joinDate: profile.join_date,
    asOfDate: '2026-04-30',
    weeklyOffDay: 5,
  });

  assert.equal(workedDates.length, 16);
  assert.equal(balances[0].accrued_leave, 1);
  assert.equal(recon.earnedLeave.calculationStatus, 'verified_statutory');
  assert.equal(recon.earnedLeave.grossAccruedDays, 1);
  assert.equal(recon.earnedLeave.remainingDays, balances[0].remaining_balance);
  assert.equal(recon.earnedLeave.usedSegmentedAccrual, true);
});

test('P441-14: Local DOB storage isolates User A and User B cleanly', () => {
  const store = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  };
  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = { localStorage: mockLocalStorage };
  try {
    saveUserDobToStorage('uid-alice', '2009-04-15');
    saveUserDobToStorage('uid-bob', null);
    assert.equal(loadUserDobFromStorage('uid-alice'), '2009-04-15');
    assert.equal(loadUserDobFromStorage('uid-bob'), null);
    assert.notEqual(getUserDobStorageKey('uid-alice'), getUserDobStorageKey('uid-bob'));
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});

test('P441-15: buildSupabaseProfilePayload never includes date_of_birth', () => {
  const payload = buildSupabaseProfilePayload(baseProfile({ date_of_birth: '2001-03-14' }));
  assert.equal('date_of_birth' in payload, false);
  assert.equal(JSON.stringify(payload).includes('2001-03-14'), false);
});

test('P441-16: Leap-day DOB (Feb 29) maps to Mar 1 in non-leap years for BOTH 14th and 18th milestones', () => {
  // 14th milestone: DOB 2012-02-29 -> 2026 is non-leap -> milestone is 2026-03-01
  assert.equal(getAgeMilestoneBirthdayIso('2012-02-29', 14), '2026-03-01');
  const d14Feb28 = classifyWorkerAgeForDate({
    dateOfBirth: '2012-02-29',
    referenceDate: '2026-02-28',
  });
  const d14Mar01 = classifyWorkerAgeForDate({
    dateOfBirth: '2012-02-29',
    referenceDate: '2026-03-01',
  });
  assert.equal(d14Feb28.ageYears, 13);
  assert.equal(d14Feb28.classification, 'unverified');
  assert.equal(d14Feb28.reason, 'under_adolescent_age');
  assert.equal(d14Mar01.ageYears, 14);
  assert.equal(d14Mar01.classification, 'adolescent');

  // 18th milestone: DOB 2008-02-29 -> 2026 is non-leap -> milestone is 2026-03-01
  assert.equal(getEighteenthBirthdayIso('2008-02-29'), '2026-03-01');
  const d18Feb28 = classifyWorkerAgeForDate({
    dateOfBirth: '2008-02-29',
    referenceDate: '2026-02-28',
  });
  const d18Mar01 = classifyWorkerAgeForDate({
    dateOfBirth: '2008-02-29',
    referenceDate: '2026-03-01',
  });
  assert.equal(d18Feb28.ageYears, 17);
  assert.equal(d18Feb28.classification, 'adolescent');
  assert.equal(d18Mar01.ageYears, 18);
  assert.equal(d18Mar01.classification, 'adult');
});

test('P441-17: Section 117(7) refused leave is preserved separately beyond normal cap (40)', () => {
  const res = calculateAuthoritativeEarnedLeave({
    joinDate: '2020-01-01',
    asOfDate: '2026-06-01',
    dateOfBirth: '1992-01-01',
    establishmentType: 'factory',
    eligibleWorkedDays: 180,
    openingBalance: 35,
    refusedLeaveAdjustments: 7,
  });
  assert.equal(res.normalCapDays, 40);
  assert.equal(res.normalRemainingDays, 40);
  assert.equal(res.refusedLeavePreservedDays, 7);
  assert.equal(res.totalAvailableWithRefusedDays, 47);
});

test('P441-18: Phase 4.1.1 under-12-month eligibility stays intact and separates voluntary benefit', () => {
  const el = calculateAuthoritativeEarnedLeave({
    joinDate: '2026-01-01',
    asOfDate: '2026-06-01',
    dateOfBirth: '1995-01-01',
    establishmentType: 'factory',
    eligibleWorkedDays: 90,
  });
  assert.equal(el.eligibleServiceCompleted, false);
  assert.equal(el.grossAccruedDays, 0);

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
    voluntaryCompanyLeaveBenefitAmount: 1500,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  });
  assert.equal(settlement.leaveEncashmentAmount, 0);
  assert.equal(settlement.voluntaryCompanyLeaveBenefitAmount, 1500);
});

test('P441-19: Historical leave adjustments and locked PaySlips remain completely unmutated during reconciliation', () => {
  const lockedSlip = {
    id: 'slip-2026-03',
    user_id: 'user-a',
    month_year: '2026-03',
    basic_wage: 7000,
    basic_salary: 7000,
    gross_salary: 12500,
    present_days: 26,
    ot_hours: 10,
    ot_amount: 673.1,
    allowances: 0,
    festival_bonus: 0,
    attendance_bonus: 0,
    net_payable: 13173.1,
    locked: true,
  } as unknown as PaySlip;
  const slipSnapshot = JSON.stringify(lockedSlip);
  const adj = {
    id: 'adj-1',
    user_id: 'user-a',
    leave_type: 'annual',
    leave_year: 2026,
    adjustment_type: 'opening_balance',
    days: 10,
    reason: 'Carried from prior ledger',
    effective_date: '2026-01-01',
    created_at: '2026-01-01T00:00:00Z',
  } as unknown as LeaveBalanceAdjustment;
  const adjSnapshot = JSON.stringify(adj);

  const recon = reconcileAppDataForSettlement({
    userId: 'user-a',
    joinDate: '2024-01-01',
    separationDate: '2026-04-30',
    profile: baseProfile({ date_of_birth: null }),
    grade: baseGrade,
    attendance: [],
    overtime: [],
    leaves: [],
    paySlips: [lockedSlip],
    leaveAdjustments: [adj],
    establishmentType: 'factory',
    dateOfBirth: null,
  });

  assert.equal(JSON.stringify(lockedSlip), slipSnapshot);
  assert.equal(JSON.stringify(adj), adjSnapshot);
  assert.equal(recon.earnedLeave.calculationStatus, 'UNVERIFIED_AGE');
  assert.equal(recon.earnedLeave.authoritativeResult?.openingBalance, 10);
  assert.equal(recon.earnedLeave.authoritativeResult?.normalRemainingDays, 10);
  assert.equal(recon.unpaid.paidMonthsExcludedCount, 1);
});
