import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type {
  AttendanceRecord,
  FestivalCompensationInputRecord,
  HolidayEvent,
  OvertimeRecord,
  PaySlip,
  WageGrade,
  WorkerProfile,
} from '../types/rmg';
import { evaluateFestivalHolidayDutyMonth } from './festivalHolidayEngine';
import {
  buildFestivalCompensationInputsByDate,
  mapCompensationRecordToSupabasePayload,
  mapSupabaseRowToCompensationRecord,
  validateFestivalCompensationInput,
} from './festivalCompensationHelpers';
import { calculateMonthlyPayroll } from './calculations';
import { buildPaySlipMonthSummaries, calculateMonthSalary } from './salaryEngine';
import { buildYearlyReportData } from './yearlyReportEngine';
import { reconcileAppDataForSettlement } from './finalSettlementEngine';

const USER_A = 'user-481-a';
const USER_B = 'user-481-b';

const BASE_GRADE: WageGrade = {
  id: 'g4-481',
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
    full_name: 'Salma Khatun',
    worker_id: 'BH-4810',
    company_id: 'comp-481',
    custom_company_name: 'Prime Knitwear Ltd.',
    branch: 'Ashulia',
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
    date_of_birth: '1995-04-12',
    employment_category: 'worker',
    ...overrides,
  };
}

function makeFestivalEvent(overrides: Partial<HolidayEvent> = {}): HolidayEvent {
  return {
    id: 'ev-fest-481',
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
    id: 'att-481',
    user_id: USER_A,
    date: '2026-06-15',
    status: 'present',
    note: '',
    is_holiday_adjustment: false,
    ...overrides,
  };
}

function makeOt(overrides: Partial<OvertimeRecord> = {}): OvertimeRecord {
  return {
    id: 'ot-481',
    user_id: USER_A,
    date: '2026-06-15',
    hours: 3,
    snack_bill: false,
    night_bill: false,
    calculated_amount: 0,
    ...overrides,
  };
}

function makeCompRecord(
  overrides: Partial<FestivalCompensationInputRecord> = {}
): FestivalCompensationInputRecord {
  return {
    id: 'fci-481-a',
    user_id: USER_A,
    festival_date: '2026-06-15',
    preceding_month_year: '2026-05',
    full_time_wages_paid: 11000,
    dearness_allowance_paid: 1000,
    da_status: 'amount_entered',
    adhoc_interim_wage_paid: 0,
    adhoc_status: 'confirmed_zero',
    food_grain_applicable: false,
    food_grain_status: 'not_applicable',
    food_grain_cash_equivalent: null,
    actual_worked_days_in_preceding_month: 20,
    source_verified: true,
    verification_provenance: 'user_attested_payroll_record',
    source_note: 'May payroll sheet #14',
    manual_confirmed_amount: null,
    manual_confirmation_note: '',
    ...overrides,
  };
}

test('Conflict 1-2 & 5: absent + present and absent + holiday_duty halt qualification regardless of input order', () => {
  const fest = makeFestivalEvent();
  const inputsByDate = buildFestivalCompensationInputsByDate([makeCompRecord()], USER_A);

  const pairs: Array<[string, AttendanceRecord[]]> = [
    ['absent + present', [makeAtt({ id: 'a1', status: 'absent' }), makeAtt({ id: 'a2', status: 'present' })]],
    ['present + absent', [makeAtt({ id: 'a2', status: 'present' }), makeAtt({ id: 'a1', status: 'absent' })]],
    ['absent + holiday_duty', [makeAtt({ id: 'a1', status: 'absent' }), makeAtt({ id: 'a2', status: 'holiday_duty' })]],
    ['holiday_duty + absent', [makeAtt({ id: 'a2', status: 'holiday_duty' }), makeAtt({ id: 'a1', status: 'absent' })]],
  ];

  for (const [label, rows] of pairs) {
    const res = evaluateFestivalHolidayDutyMonth({
      userId: USER_A,
      monthYear: '2026-06',
      attendance: rows,
      overtime: [],
      holidayEvents: [fest],
      precedingMonthInputsByDate: inputsByDate,
    });
    assert.equal(res.qualifiedDutyDays, 0, `${label}: must not qualify`);
    assert.equal(res.records[0].dutyStatus, 'conflicting_attendance_needs_review', label);
    assert.equal(res.records[0].attendanceConflict, true, label);
    assert.equal(res.records[0].compensation.status, 'not_applicable', label);
    assert.equal(res.records[0].compensation.confirmedAmount, 0, label);
    assert.equal(res.festivalCompensationConfirmed, 0, label);
    assert.equal(res.records[0].hasLegacyOneDayBonusSuppressed, false, label);
    assert.deepEqual(res.suppressedLegacyHolidayDutyDates, [], label);
    assert.deepEqual(res.conflictingAttendanceDates, ['2026-06-15'], label);
    assert.ok(res.warnings.includes('conflicting_attendance_on_festival_date'), label);
    assert.equal(rows.length, 2, `${label}: must preserve source records`);
  }

  // Also ensure manual/company-confirmed payout is NOT confirmed while conflict is unresolved
  const manualOnlyMap = buildFestivalCompensationInputsByDate(
    [
      makeCompRecord({
        source_verified: false,
        verification_provenance: 'unverified',
        manual_confirmed_amount: 1500,
        manual_confirmation_note: 'HR voucher #12',
      }),
    ],
    USER_A
  );
  const manualConflict = evaluateFestivalHolidayDutyMonth({
    userId: USER_A,
    monthYear: '2026-06',
    attendance: [makeAtt({ id: 'a1', status: 'absent' }), makeAtt({ id: 'a2', status: 'present' })],
    overtime: [],
    holidayEvents: [fest],
    precedingMonthInputsByDate: manualOnlyMap,
  });
  assert.equal(manualConflict.records[0].dutyStatus, 'conflicting_attendance_needs_review');
  assert.equal(manualConflict.festivalCompensationManualConfirmed, 0);
  assert.equal(manualConflict.festivalCompensationConfirmed, 0);
});

test('Conflict 3-4: identical duplicate present and holiday_duty records do NOT trigger false conflict', () => {
  const fest = makeFestivalEvent();
  const inputsByDate = buildFestivalCompensationInputsByDate([makeCompRecord()], USER_A);

  for (const status of ['present', 'holiday_duty'] as const) {
    const res = evaluateFestivalHolidayDutyMonth({
      userId: USER_A,
      monthYear: '2026-06',
      attendance: [makeAtt({ id: 'd1', status }), makeAtt({ id: 'd2', status })],
      overtime: [],
      holidayEvents: [fest],
      precedingMonthInputsByDate: inputsByDate,
    });
    assert.equal(res.qualifiedDutyDays, 1, status);
    assert.equal(res.records[0].attendanceConflict, false, status);
    assert.equal(res.records[0].dutyStatus, 'qualified_duty', status);
    assert.equal(res.festivalCompensationConfirmed, 1200, status);
    assert.ok(res.warnings.includes('duplicate_attendance_deduplicated'), status);
    assert.equal(res.warnings.includes('conflicting_attendance_on_festival_date'), false, status);
  }
});

test('Conflict 6-7: contradictory attendance with positive OT and valid substitute link stays blocked and does not reserve substitute date', () => {
  const fest1 = makeFestivalEvent({ id: 'f1', date: '2026-06-15' });
  const fest2 = makeFestivalEvent({ id: 'f2', date: '2026-06-16' });
  const subEvent: HolidayEvent = {
    id: 'sub-shared',
    user_id: USER_A,
    date: '2026-06-22',
    name_en: 'Substitute',
    name_bn: 'বিকল্প ছুটি',
    event_type: 'alternative_holiday',
    is_paid: true,
    effective_year: 2026,
    linked_duty_date: '2026-06-15',
    status: 'taken',
  };
  const inputsByDate = buildFestivalCompensationInputsByDate(
    [makeCompRecord({ festival_date: '2026-06-15' }), makeCompRecord({ id: 'fci-2', festival_date: '2026-06-16' })],
    USER_A
  );

  const res = evaluateFestivalHolidayDutyMonth({
    userId: USER_A,
    monthYear: '2026-06',
    attendance: [
      makeAtt({ id: 'c1', date: '2026-06-15', status: 'absent', alternative_holiday_date: '2026-06-22' }),
      makeAtt({ id: 'c2', date: '2026-06-15', status: 'holiday_duty', alternative_holiday_date: '2026-06-22' }),
      makeAtt({ id: 'v1', date: '2026-06-16', status: 'present', alternative_holiday_date: '2026-06-22' }),
    ],
    overtime: [makeOt({ date: '2026-06-15', hours: 5 })],
    holidayEvents: [fest1, fest2, subEvent],
    precedingMonthInputsByDate: inputsByDate,
    todayIso: '2026-06-25',
  });

  const rec15 = res.records.find((r) => r.date === '2026-06-15')!;
  const rec16 = res.records.find((r) => r.date === '2026-06-16')!;
  assert.equal(rec15.dutyStatus, 'conflicting_attendance_needs_review');
  assert.equal(rec15.substituteHoliday.status, 'not_applicable');
  assert.equal(rec15.compensation.confirmedAmount, 0);
  assert.equal(rec15.hasLegacyOneDayBonusSuppressed, false);

  // Valid second festival duty must NOT be poisoned by conflicted date's unconfirmed reservation
  assert.equal(rec16.dutyStatus, 'qualified_duty');
  assert.equal(rec16.substituteHoliday.linkedDate, '2026-06-22');
  assert.equal(res.qualifiedDutyDays, 1);
  assert.equal(res.festivalCompensationConfirmed, 1200);

  // Salary engine propagates conflict warning AND does not suppress legacy holiday duty amount
  const sal = calculateMonthSalary(USER_A, 6, 2026, {
    profile: makeProfile(),
    grade: BASE_GRADE,
    attendance: [
      makeAtt({ id: 'c1', date: '2026-06-15', status: 'absent' }),
      makeAtt({ id: 'c2', date: '2026-06-15', status: 'holiday_duty' }),
    ],
    overtime: [makeOt({ date: '2026-06-15', hours: 5 })],
    holidayEvents: [fest1],
    festivalCompensationInputsByDate: inputsByDate,
  });
  assert.equal(sal.festivalCompensationConfirmed, 0);
  assert.ok(sal.validationWarnings.includes('festival_attendance_conflict_needs_review'));
});

test('Conflict 8: confirmed compensation resumes cleanly once attendance conflict is resolved', () => {
  const fest = makeFestivalEvent();
  const inputsByDate = buildFestivalCompensationInputsByDate([makeCompRecord()], USER_A);

  const unresolved = evaluateFestivalHolidayDutyMonth({
    userId: USER_A,
    monthYear: '2026-06',
    attendance: [makeAtt({ id: 'a1', status: 'absent' }), makeAtt({ id: 'a2', status: 'present' })],
    overtime: [],
    holidayEvents: [fest],
    precedingMonthInputsByDate: inputsByDate,
  });
  assert.equal(unresolved.festivalCompensationConfirmed, 0);

  const resolved = evaluateFestivalHolidayDutyMonth({
    userId: USER_A,
    monthYear: '2026-06',
    attendance: [makeAtt({ id: 'a2', status: 'present' })],
    overtime: [],
    holidayEvents: [fest],
    precedingMonthInputsByDate: inputsByDate,
  });
  assert.equal(resolved.qualifiedDutyDays, 1);
  assert.equal(resolved.records[0].dutyStatus, 'qualified_duty');
  assert.equal(resolved.records[0].compensation.status, 'verified_statutory');
  assert.equal(resolved.festivalCompensationConfirmed, 1200);
});

test('Validation, provenance, owner isolation, and Supabase row mapping safeguards', () => {
  const conflictSlips: PaySlip[] = [
    {
      id: 's1',
      user_id: USER_A,
      month_year: '2026-05',
      basic_salary: 15950,
      ot_amount: 0,
      allowances: 0,
      festival_bonus: 0,
      attendance_bonus: 0,
      deductions: 0,
      net_salary: 15950,
      present_days: 22,
      locked: true,
    },
    {
      id: 's2',
      user_id: USER_A,
      month_year: '2026-05',
      basic_salary: 15950,
      ot_amount: 0,
      allowances: 0,
      festival_bonus: 0,
      attendance_bonus: 0,
      deductions: 0,
      net_salary: 16400,
      present_days: 24,
      locked: true,
    },
  ];

  // Rejects invalid/missing fields & food-grain misuse
  const bad = validateFestivalCompensationInput({
    userId: USER_A,
    draft: {
      festival_date: '2026-06-15',
      preceding_month_year: '2026-04',
      full_time_wages_paid: -100,
      dearness_allowance_paid: 0,
      da_status: 'unknown',
      adhoc_interim_wage_paid: 0,
      adhoc_status: 'unknown',
      food_grain_applicable: false,
      food_grain_status: 'not_applicable',
      food_grain_cash_equivalent: 300,
      actual_worked_days_in_preceding_month: 35,
      source_verified: true,
      verification_provenance: 'unverified',
      manual_confirmed_amount: -50,
    },
    paySlips: conflictSlips,
  });
  assert.equal(bad.isValid, false);
  assert.ok(bad.errors.includes('invalid_preceding_month'));
  assert.ok(bad.errors.includes('negative_or_invalid_full_time_wages'));
  assert.ok(bad.errors.includes('food_grain_not_applicable'));
  assert.ok(bad.errors.includes('actual_worked_days_exceeds_month'));
  assert.ok(bad.errors.includes('contradictory_verification_provenance'));
  assert.ok(bad.errors.includes('conflicting_preceding_month_payslip'));
  assert.ok(bad.errors.includes('negative_or_invalid_manual_amount'));

  // Blocks zero/empty denominators when verifying
  const missingDenom = validateFestivalCompensationInput({
    userId: USER_A,
    draft: {
      festival_date: '2026-06-15',
      full_time_wages_paid: 11000,
      dearness_allowance_paid: null,
      da_status: 'unknown',
      adhoc_interim_wage_paid: null,
      adhoc_status: 'unknown',
      food_grain_applicable: false,
      food_grain_status: 'unknown',
      food_grain_cash_equivalent: null,
      actual_worked_days_in_preceding_month: null,
      source_verified: true,
      verification_provenance: 'user_attested_payroll_record',
      manual_confirmed_amount: null,
    },
  });
  assert.equal(missingDenom.isValid, false);
  assert.ok(missingDenom.errors.includes('actual_worked_days_required_for_verification'));
  assert.ok(missingDenom.errors.includes('da_confirmation_required_for_verification'));
  assert.ok(missingDenom.errors.includes('adhoc_confirmation_required_for_verification'));
  assert.ok(missingDenom.errors.includes('food_grain_status_required_for_verification'));

  // Valid unverified input stays pending (confirmedAmount: 0)
  const unverifiedMap = buildFestivalCompensationInputsByDate(
    [makeCompRecord({ source_verified: false, verification_provenance: 'unverified' })],
    USER_A
  );
  const unverifiedEval = evaluateFestivalHolidayDutyMonth({
    userId: USER_A,
    monthYear: '2026-06',
    attendance: [makeAtt({ status: 'present' })],
    overtime: [],
    holidayEvents: [makeFestivalEvent()],
    precedingMonthInputsByDate: unverifiedMap,
  });
  assert.equal(unverifiedEval.festivalCompensationConfirmed, 0);
  assert.equal(unverifiedEval.records[0].compensation.status, 'pending_unverified_wage_basis');

  // Foreign user's input MUST NEVER leak into USER_A
  const crossUserMap = buildFestivalCompensationInputsByDate(
    [makeCompRecord({ user_id: USER_B })],
    USER_A
  );
  assert.deepEqual(crossUserMap, {});

  // PostgREST string numeric parsing & food-grain gating
  const mappedRow = mapSupabaseRowToCompensationRecord({
    id: 'uuid-1',
    user_id: USER_A,
    festival_date: '2026-06-15',
    preceding_month_year: '2026-05',
    full_time_wages_paid: '11500.50',
    dearness_allowance_paid: '1000.00',
    adhoc_interim_wage_paid: null,
    food_grain_applicable: false,
    food_grain_cash_equivalent: '999', // must be dropped because flag is false
    actual_worked_days_in_preceding_month: '22',
    source_verified: true,
    verification_provenance: 'user_attested_payroll_record',
    source_note: 'Slip',
    manual_confirmed_amount: null,
    manual_confirmation_note: '',
  });
  assert.ok(mappedRow);
  assert.equal(mappedRow.full_time_wages_paid, 11500.5);
  assert.equal(mappedRow.food_grain_cash_equivalent, null);
  // Legacy row missing explicit confirmation columns MUST map strictly to 'unknown'
  assert.equal(mappedRow.da_status, 'unknown');
  assert.equal(mappedRow.adhoc_status, 'unknown');
  assert.equal(mappedRow.food_grain_status, 'unknown');

  const payload = mapCompensationRecordToSupabasePayload({
    userId: USER_A,
    draft: {
      festival_date: '2026-06-15',
      full_time_wages_paid: 11000,
      dearness_allowance_paid: 1000,
      da_status: 'amount_entered',
      adhoc_interim_wage_paid: null,
      adhoc_status: 'unknown',
      food_grain_applicable: false,
      food_grain_status: 'not_applicable',
      food_grain_cash_equivalent: 500,
      actual_worked_days_in_preceding_month: 20,
      source_verified: false,
      manual_confirmed_amount: null,
    },
  });
  assert.equal(payload.food_grain_cash_equivalent, null);
  assert.equal(payload.verification_provenance, 'unverified');
  assert.equal(payload.da_status, 'amount_entered');
  assert.equal(payload.adhoc_status, 'unknown');
  assert.equal(payload.food_grain_status, 'not_applicable');
});

test('End-to-end persisted input record parity across Salary, Dashboard, PaySlip summary, Yearly Report, Final Settlement, and locked PaySlip immutability', () => {
  const profile = makeProfile();
  const fest = makeFestivalEvent();
  const att: AttendanceRecord[] = [
    { id: 'p1', user_id: USER_A, date: '2026-06-01', status: 'present', note: '', is_holiday_adjustment: false },
    { id: 'hd', user_id: USER_A, date: '2026-06-15', status: 'holiday_duty', note: '', is_holiday_adjustment: false },
  ];
  const inputsByDate = buildFestivalCompensationInputsByDate([makeCompRecord()], USER_A);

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
  const slips = buildPaySlipMonthSummaries({
    userId: USER_A,
    selectedYear: 2026,
    currentMonthYear: '2026-06',
    profile,
    grade: BASE_GRADE,
    attendance: att,
    overtime: [],
    holidayEvents: [fest],
    paySlips: [],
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

  assert.equal(sal.festivalCompensationConfirmed, 1200);
  assert.equal(sal.holidayDutyBonus, 0);
  assert.equal(dash.netSalary, sal.netPay);
  assert.equal(slips.find((m) => m.monthYear === '2026-06')?.estimatedNet, sal.netPay);
  assert.equal(report.months.find((m) => m.monthYear === '2026-06')?.netSalary, sal.netPay);
  assert.equal(fsRecon.unpaid.festivalCompensationConfirmedIncluded, 1200);
  assert.equal(fsRecon.unpaid.holidayDutyBonusIncluded, 0);

  // Locked PaySlip remains completely untouched even after new input is entered
  const lockedSlip: PaySlip = {
    id: 'ps-locked',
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

test('Static audit: migration 012 RLS, zero localStorage persistence, and all UI callers wired', () => {
  const sql = readFileSync(
    resolve(process.cwd(), 'supabase/migrations/20261220_012_phase481_festival_compensation_inputs.sql'),
    'utf8'
  );
  assert.ok(sql.includes('create table if not exists public.festival_compensation_inputs'));
  assert.ok(sql.includes('unique (user_id, festival_date)'));
  assert.ok(sql.includes('revoke all on table public.festival_compensation_inputs from public, anon'));
  assert.ok(sql.includes('alter table public.festival_compensation_inputs enable row level security'));
  assert.ok(sql.includes('for select\n  to authenticated\n  using (auth.uid() = user_id)'));
  assert.ok(sql.includes('for insert\n  to authenticated\n  with check (auth.uid() = user_id)'));
  assert.ok(sql.includes('for update\n  to authenticated\n  using (auth.uid() = user_id)\n  with check (auth.uid() = user_id)'));
  assert.ok(sql.includes('for delete\n  to authenticated\n  using (auth.uid() = user_id)'));

  const requiredWiredFiles = [
    'src/pages/DashboardPage.tsx',
    'src/pages/HistoryPage.tsx',
    'src/pages/SalaryPage.tsx',
    'src/pages/ReportsPage.tsx',
    'src/pages/FinalSettlementPage.tsx',
    'src/pages/LeavesPage.tsx',
  ];
  for (const rel of requiredWiredFiles) {
    const content = readFileSync(resolve(process.cwd(), rel), 'utf8');
    assert.ok(
      content.includes('festivalCompensationInputsByDate'),
      `${rel} must wire festivalCompensationInputsByDate`
    );
  }

  // Ensure authSessionHelpers does NOT persist financial compensation inputs in localStorage cache
  const authHelpers = readFileSync(resolve(process.cwd(), 'src/utils/authSessionHelpers.ts'), 'utf8');
  assert.equal(authHelpers.includes('festivalCompensationInputs'), false);

  // Ensure AppContext wipes festivalCompensationInputs on sign-out / clear
  const appCtx = readFileSync(resolve(process.cwd(), 'src/context/AppContext.tsx'), 'utf8');
  assert.ok((appCtx.match(/setFestivalCompensationInputs\(\[\]\)/g) ?? []).length >= 4);
});
