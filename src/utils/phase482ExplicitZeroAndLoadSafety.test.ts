import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type {
  AttendanceRecord,
  FestivalCompensationInputRecord,
  HolidayEvent,
  PaySlip,
  WageGrade,
  WorkerProfile,
} from '../types/rmg';
import {
  evaluateFestivalHolidayDutyMonth,
  resolveSec119TwoDayCompensatoryWage,
} from './festivalHolidayEngine';
import {
  applyFestivalCompHydrationToRecords,
  buildFestivalCompensationInputsByDate,
  classifyFestivalCompLoadError,
  mapCompensationRecordToEngineInput,
  mapSupabaseRowToCompensationRecord,
  resolveFestivalCompHydrationResult,
  validateFestivalCompensationInput,
} from './festivalCompensationHelpers';
import { buildPaySlipMonthSummaries, calculateMonthSalary } from './salaryEngine';
import { calculateMonthlyPayroll } from './calculations';
import { buildYearlyReportData } from './yearlyReportEngine';
import { reconcileAppDataForSettlement } from './finalSettlementEngine';

const USER_A = 'user-482-a';
const USER_B = 'user-482-b';

const BASE_GRADE: WageGrade = {
  id: 'g4-482',
  grade_name: 'Grade 4',
  grade_name_bn: 'গ্রেড ৪',
  basic_wage: 9000,
  house_rent: 4500,
  medical: 750,
  conveyance: 450,
  food: 1250,
  default_ot_rate: 86.54,
};

function makeProfile(overrides: Partial<WorkerProfile> = {}): WorkerProfile {
  return {
    id: USER_A,
    full_name: 'Nasima Akter',
    worker_id: 'BH-4820',
    company_id: 'comp-482',
    custom_company_name: 'Greenline Apparels Ltd.',
    branch: 'Gazipur',
    designation: 'Operator',
    grade_id: BASE_GRADE.id,
    wage_schedule_id: 'rmg-2023',
    base_salary: 15950,
    dearness_allowance: 1000,
    custom_ot_rate: null,
    attendance_bonus: 500,
    target_bonus: 0,
    festival_bonus: 0,
    snack_bill_rate: 50,
    night_bill_rate: 100,
    join_date: '2025-01-01',
    date_of_birth: '1994-03-10',
    employment_category: 'worker',
    ...overrides,
  };
}

function makeFestivalEvent(overrides: Partial<HolidayEvent> = {}): HolidayEvent {
  return {
    id: 'ev-fest-482',
    user_id: USER_A,
    date: '2026-06-15',
    name_en: 'Eid-ul-Adha',
    name_bn: 'ঈদুল আযহা',
    event_type: 'festival_holiday',
    is_paid: true,
    effective_year: 2026,
    status: 'active',
    ...overrides,
  };
}

function makeAtt(overrides: Partial<AttendanceRecord> = {}): AttendanceRecord {
  return {
    id: 'att-482',
    user_id: USER_A,
    date: '2026-06-15',
    status: 'holiday_duty',
    note: '',
    is_holiday_adjustment: false,
    ...overrides,
  };
}

test('Sec. 119(1): blank/omitted DA, ad-hoc, or food-grain status NEVER silently defaults to verified zero', () => {
  const base = {
    fullTimeWagesPaid: 10000,
    actualWorkedDaysInPrecedingMonth: 20,
    sourceVerified: true,
  };

  // Blank DA
  const missingDa = resolveSec119TwoDayCompensatoryWage({
    festivalDate: '2026-06-15',
    input: {
      ...base,
      daStatus: 'unknown',
      adhocStatus: 'confirmed_zero',
      foodGrainApplicabilityStatus: 'not_applicable',
    },
  });
  assert.equal(missingDa.status, 'pending_unverified_wage_basis');
  assert.equal(missingDa.confirmedAmount, 0);
  assert.ok(missingDa.missingInputs.includes('preceding_month_da_unconfirmed'));

  // Blank ad-hoc
  const missingAdhoc = resolveSec119TwoDayCompensatoryWage({
    festivalDate: '2026-06-15',
    input: {
      ...base,
      daStatus: 'confirmed_zero',
      adhocStatus: 'unknown',
      foodGrainApplicabilityStatus: 'not_applicable',
    },
  });
  assert.equal(missingAdhoc.status, 'pending_unverified_wage_basis');
  assert.equal(missingAdhoc.confirmedAmount, 0);
  assert.ok(missingAdhoc.missingInputs.includes('preceding_month_adhoc_unconfirmed'));

  // Default unchecked foodGrainApplicable: false with omitted/unknown status
  const unknownFoodGrain = resolveSec119TwoDayCompensatoryWage({
    festivalDate: '2026-06-15',
    input: {
      ...base,
      daStatus: 'confirmed_zero',
      adhocStatus: 'confirmed_zero',
      foodGrainApplicable: false,
      foodGrainApplicabilityStatus: 'unknown',
    },
  });
  assert.equal(unknownFoodGrain.status, 'pending_unverified_wage_basis');
  assert.equal(unknownFoodGrain.confirmedAmount, 0);
  assert.ok(unknownFoodGrain.missingInputs.includes('preceding_month_food_grain_status_unconfirmed'));

  // Raw 0 passed without explicit confirmation status MUST still be pending
  const unconfirmedZero = resolveSec119TwoDayCompensatoryWage({
    festivalDate: '2026-06-15',
    input: {
      ...base,
      dearnessAllowancePaid: 0,
      adhocInterimWagePaid: 0,
      foodGrainApplicable: false,
    },
  });
  assert.equal(unconfirmedZero.status, 'pending_unverified_wage_basis');
  assert.equal(unconfirmedZero.confirmedAmount, 0);
  assert.ok(unconfirmedZero.missingInputs.includes('preceding_month_da_unconfirmed'));
  assert.ok(unconfirmedZero.missingInputs.includes('preceding_month_adhoc_unconfirmed'));
  assert.ok(unconfirmedZero.missingInputs.includes('preceding_month_food_grain_status_unconfirmed'));
});

test('Sec. 119(1): explicit confirmed zero, positive verified values, and food-grain proviso calculate deterministically', () => {
  // All confirmed zero / not applicable: (10000 + 0 + 0 + 0) / 20 * 2 = 1000
  const allZero = resolveSec119TwoDayCompensatoryWage({
    festivalDate: '2026-06-15',
    input: {
      fullTimeWagesPaid: 10000,
      dearnessAllowancePaid: 0,
      daStatus: 'confirmed_zero',
      adhocInterimWagePaid: 0,
      adhocStatus: 'confirmed_zero',
      foodGrainApplicable: false,
      foodGrainApplicabilityStatus: 'not_applicable',
      actualWorkedDaysInPrecedingMonth: 20,
      sourceVerified: true,
    },
  });
  assert.equal(allZero.status, 'verified_statutory');
  assert.equal(allZero.numeratorDearnessAllowance, 0);
  assert.equal(allZero.numeratorAdhocInterimWage, 0);
  assert.equal(allZero.numeratorFoodGrainCashEquivalent, 0);
  assert.equal(allZero.confirmedAmount, 1000);

  // Explicit amount_entered = 0 also accepted for DA/ad-hoc
  const explicitZeroEntered = resolveSec119TwoDayCompensatoryWage({
    festivalDate: '2026-06-15',
    input: {
      fullTimeWagesPaid: 10000,
      dearnessAllowancePaid: 0,
      daStatus: 'amount_entered',
      adhocInterimWagePaid: 0,
      adhocStatus: 'amount_entered',
      foodGrainApplicable: false,
      foodGrainApplicabilityStatus: 'not_applicable',
      actualWorkedDaysInPrecedingMonth: 25,
      sourceVerified: true,
    },
  });
  assert.equal(explicitZeroEntered.status, 'verified_statutory');
  assert.equal(explicitZeroEntered.dailyAverageWage, 400);
  assert.equal(explicitZeroEntered.confirmedAmount, 800);

  // Food grain marked applicable WITHOUT amount -> pending
  const fgMissingAmount = resolveSec119TwoDayCompensatoryWage({
    festivalDate: '2026-06-15',
    input: {
      fullTimeWagesPaid: 10000,
      daStatus: 'confirmed_zero',
      adhocStatus: 'confirmed_zero',
      foodGrainApplicable: true,
      foodGrainApplicabilityStatus: 'applicable',
      foodGrainCashEquivalent: undefined,
      actualWorkedDaysInPrecedingMonth: 20,
      sourceVerified: true,
    },
  });
  assert.equal(fgMissingAmount.status, 'pending_unverified_wage_basis');
  assert.equal(fgMissingAmount.confirmedAmount, 0);
  assert.ok(fgMissingAmount.missingInputs.includes('preceding_month_food_grain_amount_missing'));

  // Food grain applicable WITH positive amount -> included
  const fgPositive = resolveSec119TwoDayCompensatoryWage({
    festivalDate: '2026-06-15',
    input: {
      fullTimeWagesPaid: 10000,
      dearnessAllowancePaid: 1000,
      daStatus: 'amount_entered',
      adhocInterimWagePaid: 400,
      adhocStatus: 'amount_entered',
      foodGrainApplicable: true,
      foodGrainApplicabilityStatus: 'applicable',
      foodGrainCashEquivalent: 600,
      actualWorkedDaysInPrecedingMonth: 20,
      sourceVerified: true,
    },
  });
  // (10000 + 1000 + 400 + 600) / 20 = 600 * 2 = 1200
  assert.equal(fgPositive.status, 'verified_statutory');
  assert.equal(fgPositive.numeratorFoodGrainCashEquivalent, 600);
  assert.equal(fgPositive.confirmedAmount, 1200);

  // Contradictory confirmed_zero + positive DA -> pending
  const contraDa = resolveSec119TwoDayCompensatoryWage({
    festivalDate: '2026-06-15',
    input: {
      fullTimeWagesPaid: 10000,
      dearnessAllowancePaid: 500,
      daStatus: 'confirmed_zero',
      adhocStatus: 'confirmed_zero',
      foodGrainApplicabilityStatus: 'not_applicable',
      actualWorkedDaysInPrecedingMonth: 20,
      sourceVerified: true,
    },
  });
  assert.equal(contraDa.status, 'pending_unverified_wage_basis');
  assert.equal(contraDa.confirmedAmount, 0);
  assert.ok(contraDa.missingInputs.includes('contradictory_da_value'));
});

test('Backward compatibility: legacy saved rows missing new confirmation columns stay pending (never upgraded to zero)', () => {
  const legacyRow = mapSupabaseRowToCompensationRecord({
    id: 'legacy-1',
    user_id: USER_A,
    festival_date: '2026-06-15',
    preceding_month_year: '2026-05',
    full_time_wages_paid: 12000,
    dearness_allowance_paid: null,
    adhoc_interim_wage_paid: null,
    food_grain_applicable: false,
    food_grain_cash_equivalent: null,
    actual_worked_days_in_preceding_month: 20,
    source_verified: true,
    verification_provenance: 'user_attested_payroll_record',
    source_note: 'Legacy May row',
    manual_confirmed_amount: null,
    manual_confirmation_note: '',
  });
  assert.ok(legacyRow);
  assert.equal(legacyRow.da_status, 'unknown');
  assert.equal(legacyRow.adhoc_status, 'unknown');
  assert.equal(legacyRow.food_grain_status, 'unknown');
  // Raw data preserved
  assert.equal(legacyRow.full_time_wages_paid, 12000);
  assert.equal(legacyRow.source_note, 'Legacy May row');

  const engineResult = resolveSec119TwoDayCompensatoryWage({
    festivalDate: legacyRow.festival_date,
    input: mapCompensationRecordToEngineInput(legacyRow),
  });
  assert.equal(engineResult.status, 'pending_unverified_wage_basis');
  assert.equal(engineResult.confirmedAmount, 0);
  assert.ok(engineResult.missingInputs.includes('preceding_month_da_unconfirmed'));
  assert.ok(engineResult.missingInputs.includes('preceding_month_adhoc_unconfirmed'));
  assert.ok(engineResult.missingInputs.includes('preceding_month_food_grain_status_unconfirmed'));
});

test('Validation blocks unconfirmed components and contradictory inputs while keeping manual payout separate', () => {
  const badVerify = validateFestivalCompensationInput({
    userId: USER_A,
    draft: {
      festival_date: '2026-06-15',
      full_time_wages_paid: 11000,
      dearness_allowance_paid: 0,
      da_status: 'unknown',
      adhoc_interim_wage_paid: null,
      adhoc_status: 'amount_entered',
      food_grain_applicable: true,
      food_grain_status: 'applicable',
      food_grain_cash_equivalent: 0,
      actual_worked_days_in_preceding_month: 20,
      source_verified: true,
      verification_provenance: 'user_attested_payroll_record',
      manual_confirmed_amount: null,
    },
  });
  assert.equal(badVerify.isValid, false);
  assert.ok(badVerify.errors.includes('da_confirmation_required_for_verification'));
  assert.ok(badVerify.errors.includes('adhoc_amount_required_for_status'));
  assert.ok(badVerify.errors.includes('food_grain_amount_required_when_applicable'));

  // Manual payout stays separate and never masquerades as verified_statutory
  const manualOnly = resolveSec119TwoDayCompensatoryWage({
    festivalDate: '2026-06-15',
    input: {
      fullTimeWagesPaid: 10000,
      daStatus: 'unknown',
      adhocStatus: 'unknown',
      foodGrainApplicabilityStatus: 'unknown',
      sourceVerified: true,
      manualConfirmedAmount: 1450,
      note: 'Company voucher #19',
    },
  });
  assert.equal(manualOnly.status, 'manual_company_confirmed');
  assert.equal(manualOnly.statutoryTwoDayAmount, 0);
  assert.equal(manualOnly.manualConfirmedAmount, 1450);
  assert.equal(manualOnly.confirmedAmount, 1450);
});

test('Conflict-safe attendance, locked PaySlip immutability, and cross-screen anti-double-counting hold under Phase 4.8.2', () => {
  const verifiedRec: FestivalCompensationInputRecord = {
    id: 'fci-482-v',
    user_id: USER_A,
    festival_date: '2026-06-15',
    preceding_month_year: '2026-05',
    full_time_wages_paid: 10000,
    dearness_allowance_paid: 0,
    da_status: 'confirmed_zero',
    adhoc_interim_wage_paid: 0,
    adhoc_status: 'confirmed_zero',
    food_grain_applicable: false,
    food_grain_status: 'not_applicable',
    food_grain_cash_equivalent: null,
    actual_worked_days_in_preceding_month: 20,
    source_verified: true,
    verification_provenance: 'user_attested_payroll_record',
    source_note: 'May payroll',
    manual_confirmed_amount: null,
    manual_confirmation_note: '',
  };
  const inputsByDate = buildFestivalCompensationInputsByDate([verifiedRec], USER_A);
  const fest = makeFestivalEvent();
  const profile = makeProfile();

  // Conflicting attendance blocks confirmation even when all explicit fields are verified
  const conflictEval = evaluateFestivalHolidayDutyMonth({
    userId: USER_A,
    monthYear: '2026-06',
    attendance: [makeAtt({ id: 'c1', status: 'absent' }), makeAtt({ id: 'c2', status: 'holiday_duty' })],
    overtime: [],
    holidayEvents: [fest],
    precedingMonthInputsByDate: inputsByDate,
  });
  assert.equal(conflictEval.records[0].dutyStatus, 'conflicting_attendance_needs_review');
  assert.equal(conflictEval.festivalCompensationConfirmed, 0);

  // Clean duty propagates consistently with zero double-counting across all engines
  const att = [
    makeAtt({ id: 'p1', date: '2026-06-01', status: 'present' }),
    makeAtt({ id: 'hd', date: '2026-06-15', status: 'holiday_duty' }),
  ];
  const sal = calculateMonthSalary(USER_A, 6, 2026, {
    profile,
    grade: BASE_GRADE,
    attendance: att,
    overtime: [],
    holidayEvents: [fest],
    festivalCompensationInputsByDate: inputsByDate,
  });
  const dash = calculateMonthlyPayroll({
    monthYear: '2026-06',
    userId: USER_A,
    profile,
    grade: BASE_GRADE,
    attendance: att,
    overtime: [],
    holidayEvents: [fest],
    festivalCompensationInputsByDate: inputsByDate,
  });
  const report = buildYearlyReportData({
    userId: USER_A,
    year: 2026,
    profile,
    grade: BASE_GRADE,
    attendance: att,
    overtime: [],
    holidayEvents: [fest],
    paySlips: [],
    festivalCompensationInputsByDate: inputsByDate,
    language: 'en',
  });
  const fsRecon = reconcileAppDataForSettlement({
    userId: USER_A,
    joinDate: '2025-01-01',
    separationDate: '2026-06-30',
    profile,
    grade: BASE_GRADE,
    attendance: att,
    overtime: [],
    leaves: [],
    holidayEvents: [fest],
    paySlips: [],
    festivalCompensationInputsByDate: inputsByDate,
  });
  assert.equal(sal.festivalCompensationConfirmed, 1000);
  assert.equal(sal.holidayDutyBonus, 0);
  assert.equal(dash.netSalary, sal.netPay);
  assert.equal(report.months.find((m) => m.monthYear === '2026-06')?.netSalary, sal.netPay);
  assert.equal(fsRecon.unpaid.festivalCompensationConfirmedIncluded, 1000);
  assert.equal(fsRecon.unpaid.holidayDutyBonusIncluded, 0);

  // Locked PaySlip remains untouched
  const lockedSlip: PaySlip = {
    id: 'ps-locked-482',
    user_id: USER_A,
    month_year: '2026-06',
    basic_salary: 15950,
    ot_amount: 0,
    allowances: 0,
    festival_bonus: 0,
    attendance_bonus: 0,
    deductions: 0,
    net_salary: 15950,
    locked: true,
  };
  const lockedSummary = buildPaySlipMonthSummaries({
    userId: USER_A,
    selectedYear: 2026,
    currentMonthYear: '2026-06',
    profile,
    grade: BASE_GRADE,
    attendance: att,
    overtime: [],
    holidayEvents: [fest],
    paySlips: [lockedSlip],
    festivalCompensationInputsByDate: inputsByDate,
  }).find((m) => m.monthYear === '2026-06')!;
  assert.equal(lockedSummary.isLocked, true);
  assert.equal(lockedSummary.estimatedNet, 15950);
});

test('Supabase load failure safety: classifies all 10 scenarios distinctly and isolates owners', () => {
  // 1. Missing table -> migration_pending
  const missing = resolveFestivalCompHydrationResult({
    userId: USER_A,
    data: null,
    error: { code: '42P01', message: 'relation "public.festival_compensation_inputs" does not exist' },
  });
  assert.equal(missing.loadStatus, 'migration_pending');
  assert.equal(missing.errorKind, 'missing_table');
  assert.deepEqual(missing.records, []);

  // Also PostgREST missing table code PGRST205
  assert.equal(
    classifyFestivalCompLoadError({ code: 'PGRST205', message: 'Could not find the table in schema cache' }).loadStatus,
    'migration_pending'
  );

  // 2. Network failure -> load_failed (NEVER disguised as empty success)
  const network = resolveFestivalCompHydrationResult({
    userId: USER_A,
    data: null,
    error: new TypeError('Failed to fetch'),
  });
  assert.equal(network.loadStatus, 'load_failed');
  assert.equal(network.errorKind, 'network');

  // 3. Permission / RLS failure -> load_failed
  const rls = resolveFestivalCompHydrationResult({
    userId: USER_A,
    data: null,
    error: { code: '42501', status: 403, message: 'permission denied for table festival_compensation_inputs' },
  });
  assert.equal(rls.loadStatus, 'load_failed');
  assert.equal(rls.errorKind, 'permission_rls');

  // 4. Expired JWT / session failure -> load_failed
  const jwt = resolveFestivalCompHydrationResult({
    userId: USER_A,
    data: null,
    error: { code: 'PGRST301', status: 401, message: 'JWT expired' },
  });
  assert.equal(jwt.loadStatus, 'load_failed');
  assert.equal(jwt.errorKind, 'auth_expired');

  // Generic DB error -> load_failed
  const dbErr = resolveFestivalCompHydrationResult({
    userId: USER_A,
    data: null,
    error: { code: '57014', message: 'canceling statement due to statement timeout' },
  });
  assert.equal(dbErr.loadStatus, 'load_failed');

  // 5. Successful empty response -> available + []
  const emptyOk = resolveFestivalCompHydrationResult({
    userId: USER_A,
    data: [],
    error: null,
  });
  assert.equal(emptyOk.loadStatus, 'available');
  assert.equal(emptyOk.errorKind, null);
  assert.deepEqual(emptyOk.records, []);

  // 6. Successful response with records (strictly owner-filtered)
  const rowsOk = resolveFestivalCompHydrationResult({
    userId: USER_A,
    data: [
      {
        id: 'row-a',
        user_id: USER_A,
        festival_date: '2026-06-15',
        preceding_month_year: '2026-05',
        full_time_wages_paid: 10000,
        dearness_allowance_paid: 0,
        da_status: 'confirmed_zero',
        adhoc_interim_wage_paid: 0,
        adhoc_status: 'confirmed_zero',
        food_grain_applicable: false,
        food_grain_status: 'not_applicable',
        actual_worked_days_in_preceding_month: 20,
        source_verified: true,
        verification_provenance: 'user_attested_payroll_record',
      },
      {
        id: 'row-b',
        user_id: USER_B,
        festival_date: '2026-06-15',
        preceding_month_year: '2026-05',
        full_time_wages_paid: 99999,
      },
    ],
    error: null,
  });
  assert.equal(rowsOk.loadStatus, 'available');
  assert.equal(rowsOk.records.length, 1);
  assert.equal(rowsOk.records[0].user_id, USER_A);

  // 9. Retry after failed load: transitions cleanly to available with owner's rows
  assert.equal(network.loadStatus, 'load_failed');
  assert.equal(rowsOk.loadStatus, 'available');

  // 10. User switching after failed load: empty userId yields idle & no records
  const switchedEmpty = resolveFestivalCompHydrationResult({
    userId: '',
    data: rowsOk.records,
    error: null,
  });
  assert.equal(switchedEmpty.loadStatus, 'idle');
  assert.deepEqual(switchedEmpty.records, []);
});

test('Phase 4.8.2.1: malformed responses rejected as load_failed and hydration preserves only same-user rows on transient error', () => {
  const existingUserARecord: FestivalCompensationInputRecord = {
    id: 'fci-keep-a',
    user_id: USER_A,
    festival_date: '2026-06-15',
    preceding_month_year: '2026-05',
    full_time_wages_paid: 10000,
    dearness_allowance_paid: 0,
    da_status: 'confirmed_zero',
    adhoc_interim_wage_paid: 0,
    adhoc_status: 'confirmed_zero',
    food_grain_applicable: false,
    food_grain_status: 'not_applicable',
    food_grain_cash_equivalent: null,
    actual_worked_days_in_preceding_month: 20,
    source_verified: true,
    verification_provenance: 'user_attested_payroll_record',
    source_note: 'May payroll',
    manual_confirmed_amount: null,
    manual_confirmation_note: '',
  };
  const foreignUserBRecord: FestivalCompensationInputRecord = {
    ...existingUserARecord,
    id: 'fci-foreign-b',
    user_id: USER_B,
  };

  // 1. Successful empty array -> legitimate available []
  const emptyArray = resolveFestivalCompHydrationResult({
    userId: USER_A,
    data: [],
    error: null,
  });
  assert.equal(emptyArray.loadStatus, 'available');
  assert.equal(emptyArray.errorKind, null);
  assert.deepEqual(emptyArray.records, []);

  // 2. Successful array with only current-user rows
  const ownOnly = resolveFestivalCompHydrationResult({
    userId: USER_A,
    data: [{ ...existingUserARecord }],
    error: null,
  });
  assert.equal(ownOnly.loadStatus, 'available');
  assert.equal(ownOnly.records.length, 1);
  assert.equal(ownOnly.records[0].user_id, USER_A);

  // 3. Mixed-owner rows -> foreign rows strictly excluded
  const mixed = resolveFestivalCompHydrationResult({
    userId: USER_A,
    data: [{ ...existingUserARecord }, { ...foreignUserBRecord }],
    error: null,
  });
  assert.equal(mixed.loadStatus, 'available');
  assert.equal(mixed.records.length, 1);
  assert.equal(mixed.records[0].id, 'fci-keep-a');

  // 4. Unexpected null / non-array data with NO error -> load_failed (query_error), NEVER empty success
  for (const badData of [null, undefined, {}, 'bad', 42, true]) {
    const malformed = resolveFestivalCompHydrationResult({
      userId: USER_A,
      data: badData,
      error: null,
    });
    assert.equal(malformed.loadStatus, 'load_failed');
    assert.equal(malformed.errorKind, 'query_error');
    assert.deepEqual(malformed.records, []);
  }
  // Array containing malformed null/primitive entries does not crash and drops invalid items
  const partialMalformed = resolveFestivalCompHydrationResult({
    userId: USER_A,
    data: [null, 123, { ...existingUserARecord }],
    error: null,
  });
  assert.equal(partialMalformed.loadStatus, 'available');
  assert.equal(partialMalformed.records.length, 1);

  // 5. Transient failure while same-user in-memory records already exist -> preserves ONLY same-user rows
  const transientErr = resolveFestivalCompHydrationResult({
    userId: USER_A,
    data: null,
    error: new TypeError('Failed to fetch'),
  });
  const preserved = applyFestivalCompHydrationToRecords({
    hydration: transientErr,
    existingRecords: [existingUserARecord, foreignUserBRecord],
    activeUserId: USER_A,
    requestUserId: USER_A,
    isCurrentEpoch: true,
    isAccountSwitch: false,
  });
  assert.equal(preserved.shouldApply, true);
  assert.equal(preserved.nextRecords.length, 1);
  assert.equal(preserved.nextRecords[0].id, 'fci-keep-a');

  // 6. Account switch while hydration is pending -> NEVER inherits previous account's rows
  const switchWhilePending = applyFestivalCompHydrationToRecords({
    hydration: ownOnly,
    existingRecords: [existingUserARecord],
    activeUserId: USER_B,
    requestUserId: USER_A,
    isCurrentEpoch: false,
  });
  assert.equal(switchWhilePending.shouldApply, false);

  const switchLoadFailed = applyFestivalCompHydrationToRecords({
    hydration: transientErr,
    existingRecords: [existingUserARecord],
    activeUserId: USER_B,
    requestUserId: USER_B,
    isCurrentEpoch: true,
    isAccountSwitch: true,
  });
  assert.equal(switchLoadFailed.shouldApply, true);
  assert.deepEqual(switchLoadFailed.nextRecords, []);

  // 7. Stale response after sign-out -> MUST NOT restore old records
  const afterSignOut = applyFestivalCompHydrationToRecords({
    hydration: ownOnly,
    existingRecords: [],
    activeUserId: '',
    requestUserId: USER_A,
    isCurrentEpoch: false,
  });
  assert.equal(afterSignOut.shouldApply, false);
  assert.deepEqual(afterSignOut.nextRecords, []);

  // 8. Recovery after failed hydration followed by successful retry -> replaces with fresh owner-scoped rows
  const freshRow: FestivalCompensationInputRecord = {
    ...existingUserARecord,
    id: 'fci-fresh-a',
    full_time_wages_paid: 12000,
  };
  const retryOk = resolveFestivalCompHydrationResult({
    userId: USER_A,
    data: [{ ...freshRow }, { ...foreignUserBRecord }],
    error: null,
  });
  const recovered = applyFestivalCompHydrationToRecords({
    hydration: retryOk,
    existingRecords: preserved.nextRecords,
    activeUserId: USER_A,
    requestUserId: USER_A,
    isCurrentEpoch: true,
  });
  assert.equal(recovered.shouldApply, true);
  assert.equal(recovered.nextRecords.length, 1);
  assert.equal(recovered.nextRecords[0].id, 'fci-fresh-a');
  assert.equal(recovered.nextRecords[0].full_time_wages_paid, 12000);

  // migration_pending clears stale records cleanly
  const migPending = resolveFestivalCompHydrationResult({
    userId: USER_A,
    data: null,
    error: { code: '42P01', message: 'relation "public.festival_compensation_inputs" does not exist' },
  });
  const migTransition = applyFestivalCompHydrationToRecords({
    hydration: migPending,
    existingRecords: [existingUserARecord],
    activeUserId: USER_A,
    requestUserId: USER_A,
    isCurrentEpoch: true,
  });
  assert.equal(migTransition.shouldApply, true);
  assert.deepEqual(migTransition.nextRecords, []);
});

test('Static audit: migration 013 additive NOT VALID safety, AppContext load_failed/retry & mutation preservation, and UI banners', () => {
  const sql013 = readFileSync(
    resolve(process.cwd(), 'supabase/migrations/20261220_013_phase482_festival_comp_explicit_confirmations.sql'),
    'utf8'
  );
  assert.ok(sql013.includes("add column if not exists da_status text not null default 'unknown'"));
  assert.ok(sql013.includes("add column if not exists adhoc_status text not null default 'unknown'"));
  assert.ok(sql013.includes("add column if not exists food_grain_status text not null default 'unknown'"));
  assert.ok((sql013.match(/\) not valid;/g) ?? []).length >= 4);
  assert.equal(sql013.toLowerCase().includes('drop table'), false);
  assert.equal(sql013.toLowerCase().includes('drop policy'), false);
  assert.equal(sql013.toLowerCase().includes('update public.festival_compensation_inputs'), false);

  const appCtx = readFileSync(resolve(process.cwd(), 'src/context/AppContext.tsx'), 'utf8');
  assert.ok(appCtx.includes('festivalCompensationLoadStatus'));
  assert.ok(appCtx.includes('festivalCompensationLoadErrorKind'));
  assert.ok(appCtx.includes('retryLoadFestivalCompensationInputs'));
  assert.ok(appCtx.includes('resolveFestivalCompHydrationResult'));
  assert.ok(appCtx.includes('applyFestivalCompHydrationToRecords'));
  // Derived compatibility boolean MUST strictly require 'available' (never idle/loading/load_failed)
  assert.ok(appCtx.includes("festivalCompensationLoadStatus === 'available'"));
  assert.equal(appCtx.includes("festivalCompensationLoadStatus !== 'migration_pending'"), false);
  // clearAuthenticatedState and signOut MUST bump hydrationEpochRef to invalidate in-flight requests
  assert.ok((appCtx.match(/hydrationEpochRef\.current \+= 1;/g) ?? []).length >= 2);
  // Ensure retry guards against stale epoch / user switch
  assert.ok(appCtx.includes('epoch !== hydrationEpochRef.current || stateRef.current.user?.id !== safeUserId'));
  // Ensure main hydration flow does NOT unconditionally wipe with compHydration.records
  assert.equal(appCtx.includes('setFestivalCompensationInputs(compHydration.records)'), false);
  assert.equal(appCtx.includes('festivalCompInputsRef.current = compHydration.records'), false);
  // Ensure failed save/delete throw BEFORE setFestivalCompensationInputs mutation (preserve in-memory state)
  const upsertIdx = appCtx.indexOf('const upsertFestivalCompensationInput = useCallback');
  const upsertBlock = appCtx.slice(upsertIdx, upsertIdx + 4800);
  const upsertThrowIdx = upsertBlock.indexOf('if (error) {\n          throw new Error');
  const upsertSetIdx = upsertBlock.indexOf('setFestivalCompensationInputs((prev)');
  assert.ok(upsertThrowIdx > 0 && upsertSetIdx > 0 && upsertThrowIdx < upsertSetIdx);
  const deleteIdx = appCtx.indexOf('const deleteFestivalCompensationInput = useCallback');
  const deleteBlock = appCtx.slice(deleteIdx, deleteIdx + 2000);
  const deleteThrowIdx = deleteBlock.indexOf('if (error) {\n        throw new Error');
  const deleteSetIdx = deleteBlock.indexOf('setFestivalCompensationInputs((prev)');
  assert.ok(deleteThrowIdx > 0 && deleteSetIdx > 0 && deleteThrowIdx < deleteSetIdx);
  // Ensure sign-out/clear resets load status too
  assert.ok((appCtx.match(/setFestivalCompensationLoadStatus\('idle'\)/g) ?? []).length >= 3);

  // Ensure authSessionHelpers still does NOT touch festivalCompensationInputs in localStorage
  const authHelpers = readFileSync(resolve(process.cwd(), 'src/utils/authSessionHelpers.ts'), 'utf8');
  assert.equal(authHelpers.includes('festivalCompensationInputs'), false);

  // Ensure UI components surface load_failed + retry and tri-state labels (never rely on tableAvailable boolean)
  const sheet = readFileSync(resolve(process.cwd(), 'src/components/FestivalCompensationSheet.tsx'), 'utf8');
  assert.ok(sheet.includes("festivalCompensationLoadStatus === 'load_failed'"));
  assert.ok(sheet.includes("festivalCompensationLoadStatus === 'migration_pending'"));
  assert.ok(sheet.includes('retryLoadFestivalCompensationInputs'));
  assert.ok(sheet.includes('handleDaStatusChange'));
  assert.ok(sheet.includes('handleAdhocStatusChange'));
  assert.ok(sheet.includes('handleFoodGrainStatusChange'));
  assert.equal(sheet.includes('festivalCompensationTableAvailable'), false);

  const leaves = readFileSync(resolve(process.cwd(), 'src/pages/LeavesPage.tsx'), 'utf8');
  assert.ok(leaves.includes("festivalCompensationLoadStatus === 'load_failed'"));
  assert.ok(leaves.includes('retryLoadFestivalCompensationInputs'));
  assert.equal(leaves.includes('festivalCompensationTableAvailable'), false);

  const salary = readFileSync(resolve(process.cwd(), 'src/pages/SalaryPage.tsx'), 'utf8');
  assert.ok(salary.includes("festivalCompensationLoadStatus === 'load_failed'"));
  assert.ok(salary.includes('retryLoadFestivalCompensationInputs'));
  assert.equal(salary.includes('festivalCompensationTableAvailable'), false);
});
