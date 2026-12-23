import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MATERNITY_CONTINUITY_DAYS_FROM_2026,
  MATERNITY_CONTINUITY_DAYS_PRE_2026,
  SECTION_117_EFFECTIVE_DATE_2026,
  calculateAuthoritativeEarnedLeave,
  calculateSegmentedEarnedLeaveAccrual,
  classifyWorkerAgeForDate,
  computeLeaveBalanceForRule,
  createDefaultLeavePolicySettings,
  evaluateSection117Continuity,
  resolveEffectiveLeaveRules,
  resolveSection117EarnedLeaveRule,
} from './leaveHolidayEngine';
import {
  createBlankWorkplaceSettingsVersion,
  resolveAllowanceRatesForDate,
  resolveWorkplaceSettingsForDate,
  separateStatutoryAndAdhocComponents,
  upsertWorkplaceSettingsVersion,
} from './workplaceSettingsResolver';
import { calculateMonthSalary } from './salaryEngine';
import { reconcileAppDataForSettlement } from './finalSettlementEngine';
import { resolveAlternativeHolidayStatus } from './fridayDutyEngine';
import type {
  AttendanceRecord,
  OvertimeRecord,
  WageGrade,
  WorkerProfile,
  WorkplaceSettingsVersion,
} from '../types/rmg';

const BASE_GRADE: WageGrade = {
  id: 'grade-4',
  grade_name: 'Grade 4',
  basic_wage: 7000,
  house_rent: 3500,
  medical: 750,
  conveyance: 450,
  food: 1250,
  default_ot_rate: 67.31,
};

const BASE_PROFILE: WorkerProfile = {
  id: 'u-p44',
  full_name: 'Test Worker',
  company_id: 'c1',
  branch: 'Dhaka',
  worker_id: 'W-44',
  join_date: '2024-01-01',
  grade_id: 'grade-4',
  base_salary: 12950,
  custom_ot_rate: null,
  dearness_allowance: 0,
  snack_bill_rate: 40,
  night_bill_rate: 100,
  attendance_bonus: 500,
  target_bonus: 0,
  festival_bonus: 0,
};

test('P44-1: Adult factory worker uses 1:18 divisor and 40-day normal cap', () => {
  const age = classifyWorkerAgeForDate({
    dateOfBirth: '1998-05-10',
    referenceDate: '2026-06-01',
  });
  assert.equal(age.classification, 'adult');

  const rule = resolveSection117EarnedLeaveRule({
    establishmentType: 'factory',
    ageClassification: age.classification,
    referenceDate: '2026-06-01',
  });
  assert.equal(rule.divisor, 18);
  assert.equal(rule.normalCapDays, 40);
  assert.equal(rule.divisorVerificationStatus, 'verified');
});

test('P44-2: Adolescent factory worker uses 1:14 divisor on/after 2026-04-10 (Act No. 43 of 2026)', () => {
  const age = classifyWorkerAgeForDate({
    dateOfBirth: '2010-01-15',
    referenceDate: SECTION_117_EFFECTIVE_DATE_2026,
  });
  assert.equal(age.classification, 'adolescent');

  const rule = resolveSection117EarnedLeaveRule({
    establishmentType: 'factory',
    ageClassification: age.classification,
    referenceDate: '2026-04-10',
  });
  assert.equal(rule.divisor, 14);
  assert.equal(rule.normalCapDays, 60);
  assert.equal(rule.effectiveFrom, '2026-04-10');
});

test('P44-3: Historical adolescent factory worker uses 1:15 divisor before 2026-04-10', () => {
  const rule = resolveSection117EarnedLeaveRule({
    establishmentType: 'factory',
    ageClassification: 'adolescent',
    referenceDate: '2026-04-09',
  });
  assert.equal(rule.divisor, 15);
  assert.equal(rule.normalCapDays, 60);
  assert.equal(rule.effectiveTo, '2026-04-09');
});

test('P44-4: Adult factory calculation is unaffected by 2026 adolescent 1:14 amendment', () => {
  const pre = resolveSection117EarnedLeaveRule({
    establishmentType: 'factory',
    ageClassification: 'adult',
    referenceDate: '2026-04-09',
  });
  const post = resolveSection117EarnedLeaveRule({
    establishmentType: 'factory',
    ageClassification: 'adult',
    referenceDate: '2026-04-10',
  });
  assert.equal(pre.divisor, 18);
  assert.equal(post.divisor, 18);
  assert.equal(pre.normalCapDays, 40);
  assert.equal(post.normalCapDays, 40);
});

test('P44-5: Tea plantation rules — adult 1:22 (cap 60) and adolescent 1:18 (cap 60)', () => {
  const adult = resolveSection117EarnedLeaveRule({
    establishmentType: 'tea_plantation',
    ageClassification: 'adult',
    referenceDate: '2026-05-01',
  });
  const adol = resolveSection117EarnedLeaveRule({
    establishmentType: 'tea_plantation',
    ageClassification: 'adolescent',
    referenceDate: '2026-05-01',
  });
  assert.equal(adult.divisor, 22);
  assert.equal(adult.normalCapDays, 60);
  assert.equal(adol.divisor, 18);
  assert.equal(adol.normalCapDays, 60);
});

test('P44-6: Shop/commercial/industrial rules — adult 1:18 (cap 60) and adolescent 1:14 (cap 80)', () => {
  for (const est of ['shop', 'commercial_industrial'] as const) {
    const adult = resolveSection117EarnedLeaveRule({
      establishmentType: est,
      ageClassification: 'adult',
      referenceDate: '2026-05-01',
    });
    const adol = resolveSection117EarnedLeaveRule({
      establishmentType: est,
      ageClassification: 'adolescent',
      referenceDate: '2026-05-01',
    });
    assert.equal(adult.divisor, 18);
    assert.equal(adult.normalCapDays, 60);
    assert.equal(adol.divisor, 14);
    assert.equal(adol.normalCapDays, 80);
  }
});

test('P44-7: Missing or invalid DOB returns unverified and never assumes adult or adolescent', () => {
  const missing = classifyWorkerAgeForDate({ dateOfBirth: null, referenceDate: '2026-06-01' });
  const empty = classifyWorkerAgeForDate({ dateOfBirth: '', referenceDate: '2026-06-01' });
  const invalid = classifyWorkerAgeForDate({ dateOfBirth: '1999-13-40', referenceDate: '2026-06-01' });
  const future = classifyWorkerAgeForDate({ dateOfBirth: '2030-01-01', referenceDate: '2026-06-01' });
  const under14 = classifyWorkerAgeForDate({ dateOfBirth: '2015-01-01', referenceDate: '2026-06-01' });

  for (const res of [missing, empty, invalid, future, under14]) {
    assert.equal(res.classification, 'unverified');
  }

  const rule = resolveSection117EarnedLeaveRule({
    establishmentType: 'factory',
    ageClassification: missing.classification,
    referenceDate: '2026-06-01',
  });
  assert.equal(rule.divisor, null);
  assert.equal(rule.normalCapDays, null);
  assert.equal(rule.divisorVerificationStatus, 'UNVERIFIED');
});

test('P44-8: Age transition during employment splits adolescent (1:15 / 1:14) and adult (1:18) segments accurately', () => {
  // Born 2008-07-01 -> turns 18 on 2026-07-01
  // Employed 2026-01-01 to 2026-12-31
  const workedDates = [
    // 15 days pre-2026-04-10 (adolescent factory 1:15 -> 1 day)
    ...Array.from({ length: 15 }, (_, i) => `2026-01-${String(i + 1).padStart(2, '0')}`),
    // 14 days in May 2026 (adolescent factory post-2026-04-10 1:14 -> 1 day)
    ...Array.from({ length: 14 }, (_, i) => `2026-05-${String(i + 1).padStart(2, '0')}`),
    // 18 days in Aug 2026 (adult factory 1:18 -> 1 day)
    ...Array.from({ length: 18 }, (_, i) => `2026-08-${String(i + 1).padStart(2, '0')}`),
  ];

  const segmented = calculateSegmentedEarnedLeaveAccrual({
    joinDate: '2026-01-01',
    asOfDate: '2026-12-31',
    dateOfBirth: '2008-07-01',
    establishmentType: 'factory',
    workedDates,
  });

  assert.equal(segmented.segments.length, 3);
  assert.equal(segmented.segments[0].ageClassification, 'adolescent');
  assert.equal(segmented.segments[0].divisor, 15);
  assert.equal(segmented.segments[0].accruedDays, 1);

  assert.equal(segmented.segments[1].ageClassification, 'adolescent');
  assert.equal(segmented.segments[1].divisor, 14);
  assert.equal(segmented.segments[1].accruedDays, 1);

  assert.equal(segmented.segments[2].ageClassification, 'adult');
  assert.equal(segmented.segments[2].divisor, 18);
  assert.equal(segmented.segments[2].accruedDays, 1);

  assert.equal(segmented.totalAccruedDays, 3);
  assert.equal(segmented.endAgeClassification, 'adult');
});

test('P44-9: Adult and adolescent accumulation caps (40 / 60 / 80) and unverified establishment categories', () => {
  const adultFactory = resolveSection117EarnedLeaveRule({
    establishmentType: 'factory',
    ageClassification: 'adult',
    referenceDate: '2026-06-01',
  });
  const adultCommercial = resolveSection117EarnedLeaveRule({
    establishmentType: 'commercial_industrial',
    ageClassification: 'adult',
    referenceDate: '2026-06-01',
  });
  const adolFactory = resolveSection117EarnedLeaveRule({
    establishmentType: 'factory',
    ageClassification: 'adolescent',
    referenceDate: '2026-06-01',
  });
  const adolShop = resolveSection117EarnedLeaveRule({
    establishmentType: 'shop',
    ageClassification: 'adolescent',
    referenceDate: '2026-06-01',
  });
  const adolRoad = resolveSection117EarnedLeaveRule({
    establishmentType: 'road_transport',
    ageClassification: 'adolescent',
    referenceDate: '2026-06-01',
  });
  const adultNewspaper = resolveSection117EarnedLeaveRule({
    establishmentType: 'newspaper',
    ageClassification: 'adult',
    referenceDate: '2026-06-01',
  });

  assert.equal(adultFactory.normalCapDays, 40);
  assert.equal(adultCommercial.normalCapDays, 60);
  assert.equal(adolFactory.normalCapDays, 60);
  assert.equal(adolShop.normalCapDays, 80);
  assert.equal(adolRoad.capVerificationStatus, 'UNVERIFIED');
  assert.equal(adolRoad.divisor, null);
  assert.equal(adultNewspaper.divisor, 11);
  assert.equal(adultNewspaper.capVerificationStatus, 'UNVERIFIED');
});

test('P44-10: Refused leave under Sec. 117(7) is preserved separately beyond normal cap without silent discarding', () => {
  const el = calculateAuthoritativeEarnedLeave({
    joinDate: '2020-01-01',
    asOfDate: '2026-12-31',
    dateOfBirth: '1995-01-01',
    establishmentType: 'factory',
    eligibleWorkedDays: 900, // 50 normal days -> capped at 40
    divisor: 18,
    maxAccumulationCap: 40,
    refusedLeaveAdjustments: 30, // 40 + 30 = 70 (MUST NOT be truncated at 60!)
  });

  assert.equal(el.normalCapDays, 40);
  assert.equal(el.normalRemainingDays, 40);
  assert.equal(el.refusedLeavePreservedDays, 30);
  assert.equal(el.totalAvailableWithRefusedDays, 70);
  assert.equal(el.remainingDays, 70);
  assert.equal(el.cappedAtLimit, true);

  // Verify computeLeaveBalanceForRule preserves refused_leave_preserved too
  const rules = resolveEffectiveLeaveRules({
    year: 2026,
    policy: createDefaultLeavePolicySettings(),
  });
  const annualRule = rules.find((r) => r.leave_type === 'annual')!;
  const snap = computeLeaveBalanceForRule({
    rule: annualRule,
    year: 2026,
    leaves: [],
    adjustments: [
      {
        id: 'adj-ref',
        user_id: 'u-p44',
        leave_type: 'annual',
        leave_year: 2026,
        adjustment_type: 'refused_leave_adjustment',
        days: 30,
        reason: 'Refused by employer',
        effective_date: '2026-12-01',
      },
    ],
    eligibleWorkedDaysForYear: 900,
    joinDate: '2020-01-01',
    asOfDate: '2026-12-31',
    dateOfBirth: '1995-01-01',
    establishmentType: 'factory',
  });
  assert.equal(snap.normal_cap_days, 40);
  assert.equal(snap.refused_leave_preserved, 30);
  assert.equal(snap.remaining_balance, 70);
});

test('P44-11: Sec. 117(8) continuity honors holidays, paid/unpaid sick leave, maternity 112/120, layoff, legal strike/illegal lockout', () => {
  const pre2026 = evaluateSection117Continuity({
    referenceDate: '2026-04-09',
    interruptions: [
      { kind: 'holiday', days: 15 },
      { kind: 'paid_leave', days: 10 },
      { kind: 'sick_or_accident_paid', days: 5 },
      { kind: 'sick_or_accident_unpaid', days: 7 },
      { kind: 'maternity_leave', days: 120 }, // 8 days over pre-2026 112 limit
      { kind: 'layoff', days: 4 },
      { kind: 'legal_strike_or_illegal_lockout', days: 3 },
    ],
  });
  assert.equal(pre2026.maternityStatutoryLimitDays, MATERNITY_CONTINUITY_DAYS_PRE_2026);
  assert.equal(pre2026.maternityCountedDays, 112);
  assert.equal(pre2026.maternityExcessDays, 8);
  assert.equal(pre2026.nonBreakingDays, 15 + 10 + 5 + 7 + 112 + 4 + 3);
  assert.equal(pre2026.hasConfirmedContinuityBreak, false);

  const post2026 = evaluateSection117Continuity({
    referenceDate: '2026-04-10',
    interruptions: [
      { kind: 'maternity_leave', days: 120 },
      { kind: 'sick_or_accident_unpaid', days: 12 },
      { kind: 'other_unverified_absence', days: 2 },
    ],
  });
  assert.equal(post2026.maternityStatutoryLimitDays, MATERNITY_CONTINUITY_DAYS_FROM_2026);
  assert.equal(post2026.maternityCountedDays, 120);
  assert.equal(post2026.maternityExcessDays, 0);
  assert.equal(post2026.hasConfirmedContinuityBreak, false);
  assert.ok(post2026.warnings.includes('unverified_absence_not_assumed_continuity_break'));
});

test('P44-12: Missing shift/break settings return insufficient_data and unverified (never fabricated hours)', () => {
  const missing = resolveWorkplaceSettingsForDate({
    versions: [],
    referenceDate: '2026-05-01',
    profileFallback: BASE_PROFILE,
  });
  assert.equal(missing.shiftDataStatus, 'insufficient_data');
  assert.equal(missing.shiftStart, null);
  assert.equal(missing.shiftEnd, null);
  assert.equal(missing.normalDailyWorkingHours, null);
  assert.equal(missing.breakDurationMinutes, null);
  assert.equal(missing.shiftProvenance, 'unverified');

  const configuredVersion: WorkplaceSettingsVersion = {
    ...createBlankWorkplaceSettingsVersion({ id: 'v1', effectiveFrom: '2026-01-01' }),
    shift_start: '08:00',
    shift_end: '17:00',
    normal_daily_working_hours: 8,
    break_duration_minutes: 60,
    is_break_paid: false,
    shift_provenance: 'user_entered',
  };
  const configured = resolveWorkplaceSettingsForDate({
    versions: [configuredVersion],
    referenceDate: '2026-05-01',
  });
  assert.equal(configured.shiftDataStatus, 'configured');
  assert.equal(configured.normalDailyWorkingHours, 8);
  assert.equal(configured.breakDurationMinutes, 60);
  assert.equal(configured.isBreakPaid, false);
  assert.equal(configured.shiftProvenance, 'user_entered');
});

test('P44-13: Date-effective snack and night bill settings resolve accurately by reference date', () => {
  const v1: WorkplaceSettingsVersion = {
    ...createBlankWorkplaceSettingsVersion({ id: 'v1', effectiveFrom: '2026-01-01' }),
    allowances: {
      snack_bill_amount: 40,
      snack_bill_provenance: 'user_entered',
      snack_trigger_condition: 'after 8 PM',
      night_bill_amount: 100,
      night_bill_provenance: 'user_entered',
      night_trigger_condition: 'after 10 PM',
    },
  };
  const v2: WorkplaceSettingsVersion = {
    ...createBlankWorkplaceSettingsVersion({ id: 'v2', effectiveFrom: '2026-06-01' }),
    allowances: {
      snack_bill_amount: 60,
      snack_bill_provenance: 'user_entered',
      snack_trigger_condition: 'after 7:30 PM',
      night_bill_amount: 150,
      night_bill_provenance: 'user_entered',
      night_trigger_condition: 'after 10 PM',
    },
  };
  const versions = upsertWorkplaceSettingsVersion(upsertWorkplaceSettingsVersion([], v1), v2);

  const mayRates = resolveAllowanceRatesForDate({
    versions,
    referenceDate: '2026-05-15',
    defaultSnackRate: 40,
    defaultNightRate: 100,
  });
  const junRates = resolveAllowanceRatesForDate({
    versions,
    referenceDate: '2026-06-05',
    defaultSnackRate: 40,
    defaultNightRate: 100,
  });

  assert.equal(mayRates.snackRate, 40);
  assert.equal(mayRates.nightRate, 100);
  assert.equal(junRates.snackRate, 60);
  assert.equal(junRates.nightRate, 150);
});

test('P44-14: Historical workplace settings remain unchanged after newer settings are added', () => {
  const v1: WorkplaceSettingsVersion = {
    ...createBlankWorkplaceSettingsVersion({ id: 'v1', effectiveFrom: '2026-01-01' }),
    shift_start: '08:00',
    shift_end: '17:00',
    normal_daily_working_hours: 8,
    break_duration_minutes: 60,
    shift_provenance: 'user_entered',
    allowances: {
      snack_bill_amount: 40,
      snack_bill_provenance: 'user_entered',
      snack_trigger_condition: '',
      night_bill_amount: 100,
      night_bill_provenance: 'user_entered',
      night_trigger_condition: '',
    },
  };
  const v2: WorkplaceSettingsVersion = {
    ...createBlankWorkplaceSettingsVersion({ id: 'v2', effectiveFrom: '2026-07-01' }),
    shift_start: '09:00',
    shift_end: '18:00',
    normal_daily_working_hours: 8,
    break_duration_minutes: 60,
    shift_provenance: 'user_entered',
    allowances: {
      snack_bill_amount: 75,
      snack_bill_provenance: 'user_entered',
      snack_trigger_condition: '',
      night_bill_amount: 180,
      night_bill_provenance: 'user_entered',
      night_trigger_condition: '',
    },
  };

  const saved = upsertWorkplaceSettingsVersion(upsertWorkplaceSettingsVersion([], v1), v2);
  // Prior version auto-closed to day before v2 without mutating its values
  assert.equal(saved[0].effective_to, '2026-06-30');
  assert.equal(saved[0].shift_start, '08:00');
  assert.equal(saved[0].allowances.snack_bill_amount, 40);

  const febCheck = resolveWorkplaceSettingsForDate({ versions: saved, referenceDate: '2026-02-15' });
  const augCheck = resolveWorkplaceSettingsForDate({ versions: saved, referenceDate: '2026-08-15' });
  assert.equal(febCheck.shiftStart, '08:00');
  assert.equal(febCheck.snackBillAmount, 40);
  assert.equal(augCheck.shiftStart, '09:00');
  assert.equal(augCheck.snackBillAmount, 75);
});

test('P44-15: Unverified wage components and ad-hoc allowances stay separate from verified statutory Basic/DA', () => {
  const split = separateStatutoryAndAdhocComponents({
    wage_basis: 'contractual',
    wage_basis_provenance: 'user_entered',
    basic_component: 8000,
    basic_provenance: 'user_entered',
    da_component: 1000,
    da_provenance: 'user_entered',
    adhoc_interim_allowance: 500,
    adhoc_interim_label: 'Special interim support',
    adhoc_interim_provenance: 'user_entered',
    source_note: 'Personal payslip note',
    verification_status: 'unverified',
  });
  assert.equal(split.verifiedBasic, null);
  assert.equal(split.verifiedDa, null);
  assert.equal(split.unverifiedBasic, 8000);
  assert.equal(split.unverifiedDa, 1000);
  assert.equal(split.adhocInterimAllowance, 500);

  // Verify salaryEngine keeps adhocInterimAllowance separate from basicWage & dearnessAllowance
  const v: WorkplaceSettingsVersion = {
    ...createBlankWorkplaceSettingsVersion({ id: 'v-adhoc', effectiveFrom: '2026-01-01' }),
    user_id: 'u-p44',
    compensation: {
      wage_basis: 'contractual',
      wage_basis_provenance: 'user_entered',
      basic_component: 8000,
      basic_provenance: 'user_entered',
      da_component: 1000,
      da_provenance: 'user_entered',
      adhoc_interim_allowance: 500,
      adhoc_interim_label: 'Interim',
      adhoc_interim_provenance: 'user_entered',
      source_note: '',
      verification_status: 'unverified',
    },
  };
  const sal = calculateMonthSalary('u-p44', 5, 2026, {
    profile: BASE_PROFILE,
    grade: BASE_GRADE,
    attendance: [],
    overtime: [],
    workplaceSettingsVersions: [v],
  });
  assert.equal(sal.basicWage, 7000);
  assert.equal(sal.dearnessAllowance, 0);
  assert.equal(sal.adhocInterimAllowance, 500);
});

test('P44-16: Monthly Salary, Leave Calendar, and Final Settlement share the exact same resolvers', () => {
  const dob = '2010-02-01'; // adolescent in May 2026
  const versions: WorkplaceSettingsVersion[] = [
    {
      ...createBlankWorkplaceSettingsVersion({ id: 'v-sync', effectiveFrom: '2026-05-01' }),
      user_id: 'u-p44',
      allowances: {
        snack_bill_amount: 55,
        snack_bill_provenance: 'user_entered',
        snack_trigger_condition: '',
        night_bill_amount: 125,
        night_bill_provenance: 'user_entered',
        night_trigger_condition: '',
      },
    },
  ];
  const att: AttendanceRecord[] = [
    {
      id: 'a1',
      user_id: 'u-p44',
      date: '2026-05-04',
      status: 'present',
      note: '',
      is_holiday_adjustment: false,
    },
  ];
  const ot: OvertimeRecord[] = [
    {
      id: 'o1',
      user_id: 'u-p44',
      date: '2026-05-04',
      hours: 2,
      snack_bill: true,
      night_bill: true,
      calculated_amount: 0,
    },
  ];

  const monthly = calculateMonthSalary('u-p44', 5, 2026, {
    profile: { ...BASE_PROFILE, date_of_birth: dob },
    grade: BASE_GRADE,
    attendance: att,
    overtime: ot,
    workplaceSettingsVersions: versions,
  });

  const settlement = reconcileAppDataForSettlement({
    userId: 'u-p44',
    joinDate: '2024-01-01',
    separationDate: '2026-05-31',
    profile: { ...BASE_PROFILE, date_of_birth: dob },
    grade: BASE_GRADE,
    attendance: att,
    overtime: ot,
    leaves: [],
    paySlips: [],
    establishmentType: 'factory',
    dateOfBirth: dob,
    workplaceSettingsVersions: versions,
  });

  const directElRule = resolveSection117EarnedLeaveRule({
    establishmentType: 'factory',
    ageClassification: 'adolescent',
    referenceDate: '2026-05-31',
  });

  assert.equal(monthly.snackAllowance, 55);
  assert.equal(monthly.nightAllowance, 125);
  assert.equal(settlement.unpaid.pendingSnackAllowance, 55);
  assert.equal(settlement.unpaid.pendingNightAllowance, 125);
  assert.equal(settlement.earnedLeave.ageClassification, 'adolescent');
  assert.equal(settlement.earnedLeave.section117Rule?.divisor, directElRule.divisor);
  assert.equal(settlement.earnedLeave.section117Rule?.normalCapDays, directElRule.normalCapDays);
});

test('P44-17: Alternative holiday status stays user-confirmable (never auto-marked taken based on date)', () => {
  assert.equal(resolveAlternativeHolidayStatus('2026-06-20', '2026-06-15'), 'scheduled');
  assert.equal(resolveAlternativeHolidayStatus('2026-06-10', '2026-06-15'), 'pending_confirmation');
  assert.equal(
    resolveAlternativeHolidayStatus('2026-06-10', '2026-06-15', { explicitlyTaken: true }),
    'taken'
  );
});
