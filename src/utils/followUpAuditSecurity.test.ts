import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  AttendanceRecord,
  OvertimeRecord,
  PaySlip,
  WageGrade,
  WorkerProfile,
  WorkplaceSettingsVersion,
} from '../types/rmg';
import {
  bindLegacyLocalVersionsToOwner,
  canModifyCompensationVersion,
  classifyCompensationSnapshot,
  createBlankWorkplaceSettingsVersion,
  createCompensationVersionFromProfileChange,
  filterCloudVersionsByOwner,
  filterVersionsByOwner,
  resolveCompensationForDate,
} from './workplaceSettingsResolver';
import { calculateMonthSalary } from './salaryEngine';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const DEMO_USER = 'demo-worker-local';

const GRADE_4_2023: WageGrade = {
  id: 'g4',
  grade_name: 'Grade 4',
  grade_name_bn: 'গ্রেড ৪',
  basic_wage: 6700,
  house_rent: 3350,
  medical: 750,
  conveyance: 450,
  food: 1250,
  default_ot_rate: 64.42,
};

function makeProfile(overrides: Partial<WorkerProfile> = {}): WorkerProfile {
  return {
    id: USER_A,
    name: 'Test Worker',
    phone: '',
    role: 'user',
    employment_category: 'worker',
    wage_schedule_id: 'rmg-2023',
    grade_id: 'g4',
    base_salary: 12500,
    dearness_allowance: 0,
    custom_ot_rate: null,
    snack_bill_rate: 40,
    night_bill_rate: 100,
    attendance_bonus: 500,
    target_bonus: 200,
    festival_bonus: 6700,
    join_date: '2026-01-01',
    language: 'en',
    theme: 'light',
    ...overrides,
  } as unknown as WorkerProfile;
}

function makeCompleteVersion(
  id: string,
  userId: string,
  effectiveFrom: string,
  effectiveTo: string | null,
  overrides: Partial<WorkplaceSettingsVersion['compensation']> = {},
  allowanceOverrides: Partial<WorkplaceSettingsVersion['allowances']> = {}
): WorkplaceSettingsVersion {
  const base = createBlankWorkplaceSettingsVersion({ id, effectiveFrom });
  return {
    ...base,
    user_id: userId,
    effective_to: effectiveTo,
    shift_start: '08:00',
    shift_end: '17:00',
    normal_daily_working_hours: 8,
    break_duration_minutes: 60,
    is_break_paid: false,
    shift_provenance: 'user_entered',
    allowances: {
      ...base.allowances,
      snack_bill_amount: 40,
      snack_bill_provenance: 'user_entered',
      night_bill_amount: 100,
      night_bill_provenance: 'user_entered',
      ...allowanceOverrides,
    },
    compensation: {
      ...base.compensation,
      wage_basis: 'statutory_schedule',
      wage_basis_provenance: 'verified_source',
      basic_component: 6700,
      basic_provenance: 'verified_source',
      da_component: 0,
      da_provenance: 'user_entered',
      verification_status: 'verified',
      base_salary: 12500,
      custom_ot_rate: null,
      hourly_ot_rate: 64.42,
      attendance_bonus: 500,
      target_bonus: 200,
      festival_bonus: 6700,
      ...overrides,
    },
  };
}

// ---------------------------------------------------------------------------
// 1. Fail-closed owner isolation & local legacy binding
// ---------------------------------------------------------------------------

test('Follow-Up Sec 1: filterVersionsByOwner and filterCloudVersionsByOwner exclude ownerless and foreign rows', () => {
  const ownerA = makeCompleteVersion('va', USER_A, '2026-01-01', null);
  const ownerB = makeCompleteVersion('vb', USER_B, '2026-01-01', null);
  const ownerless = createBlankWorkplaceSettingsVersion({ id: 'v-none', effectiveFrom: '2026-01-01' });
  const whitespaceOwner = {
    ...createBlankWorkplaceSettingsVersion({ id: 'v-ws', effectiveFrom: '2026-01-01' }),
    user_id: '   ',
  };
  const stringNullOwner = {
    ...createBlankWorkplaceSettingsVersion({ id: 'v-str-null', effectiveFrom: '2026-01-01' }),
    user_id: 'null',
  };
  const stringUndefinedOwner = {
    ...createBlankWorkplaceSettingsVersion({ id: 'v-str-undef', effectiveFrom: '2026-01-01' }),
    user_id: 'undefined',
  };

  const mixed = [ownerA, ownerB, ownerless, whitespaceOwner, stringNullOwner, stringUndefinedOwner];

  assert.deepEqual(
    filterVersionsByOwner(mixed, USER_A).map((v) => v.id),
    ['va']
  );
  assert.deepEqual(
    filterCloudVersionsByOwner(mixed, USER_A).map((v) => v.id),
    ['va']
  );
  // Invalid target user IDs must fail closed
  for (const invalid of [null, undefined, '', '   ', 'null', 'undefined', 'NULL']) {
    assert.deepEqual(filterVersionsByOwner(mixed, invalid), []);
    assert.deepEqual(filterCloudVersionsByOwner(mixed, invalid as string), []);
  }
});

test('Follow-Up Sec 2: bindLegacyLocalVersionsToOwner binds ownerless local rows and quarantines foreign rows', () => {
  const ownerA = makeCompleteVersion('va', USER_A, '2026-01-01', '2026-03-31');
  const legacyLocal = createBlankWorkplaceSettingsVersion({ id: 'v-legacy', effectiveFrom: '2026-04-01' });
  const foreignB = makeCompleteVersion('vb', USER_B, '2026-01-01', null);

  const bound = bindLegacyLocalVersionsToOwner([ownerA, legacyLocal, foreignB], USER_A);
  assert.deepEqual(
    bound.owned.map((v) => v.id),
    ['va', 'v-legacy']
  );
  assert.ok(bound.owned.every((v) => v.user_id === USER_A));
  assert.deepEqual(
    bound.quarantined.map((v) => v.id),
    ['vb']
  );

  // Invalid owner quarantines everything
  const invalidBound = bindLegacyLocalVersionsToOwner([ownerA, legacyLocal], 'undefined');
  assert.equal(invalidBound.owned.length, 0);
  assert.equal(invalidBound.quarantined.length, 2);
});

test('Follow-Up Sec 3: Demo and authenticated user versions remain strictly isolated', () => {
  const demoVer = makeCompleteVersion('v-demo', DEMO_USER, '2026-01-01', null, { base_salary: 18000 });
  const realVer = makeCompleteVersion('v-real', USER_A, '2026-01-01', null, { base_salary: 12500 });
  const mixed = [demoVer, realVer];

  assert.deepEqual(
    filterVersionsByOwner(mixed, USER_A).map((v) => v.id),
    ['v-real']
  );
  assert.deepEqual(
    filterVersionsByOwner(mixed, DEMO_USER).map((v) => v.id),
    ['v-demo']
  );
});

// ---------------------------------------------------------------------------
// 2. Incomplete / shift-allowance-only snapshot protection (no silent profile fallback)
// ---------------------------------------------------------------------------

test('Follow-Up Sec 4: shift/allowance-only historical version does NOT inherit newer profile salary or OT rate', () => {
  const shiftOnly = createBlankWorkplaceSettingsVersion({ id: 'v-shift', effectiveFrom: '2026-01-01' });
  shiftOnly.user_id = USER_A;
  shiftOnly.shift_start = '08:00';
  shiftOnly.shift_end = '17:00';
  shiftOnly.normal_daily_working_hours = 8;
  shiftOnly.allowances.snack_bill_amount = 45;
  shiftOnly.allowances.snack_bill_provenance = 'user_entered';

  const snap = classifyCompensationSnapshot(shiftOnly);
  assert.equal(snap.completeness, 'shift_allowance_only');
  assert.ok(snap.missingComponents.includes('base_salary'));
  assert.ok(snap.missingComponents.includes('hourly_ot_rate'));

  const newerProfile = makeProfile({
    base_salary: 22000,
    custom_ot_rate: 150,
    attendance_bonus: 1500,
    target_bonus: 800,
    festival_bonus: 12000,
  });

  const resolved = resolveCompensationForDate({
    versions: [shiftOnly],
    referenceDate: '2026-02-15',
    userId: USER_A,
    profileFallback: newerProfile,
    gradeFallback: GRADE_4_2023,
  });

  assert.equal(resolved.snapshotCompleteness, 'shift_allowance_only');
  assert.equal(resolved.otRateProvenance, 'unknown_legacy');
  assert.equal(resolved.policyRequired, true);
  assert.equal(resolved.baseSalary, null);
  assert.equal(resolved.hourlyOtRate, null);
  assert.equal(resolved.attendanceBonus, null);
  assert.equal(resolved.targetBonus, null);
  assert.equal(resolved.festivalBonus, null);
  assert.equal(resolved.snackRate, 45);
});

test('Follow-Up Sec 5: partial compensation snapshot preserves explicit 0 bonus and flags missing bonus as null', () => {
  const partial = createBlankWorkplaceSettingsVersion({ id: 'v-part', effectiveFrom: '2026-01-01' });
  partial.user_id = USER_A;
  partial.compensation = {
    ...partial.compensation,
    base_salary: 14000,
    hourly_ot_rate: 75,
    attendance_bonus: 0, // explicit zero must be preserved!
    // target_bonus & festival_bonus intentionally missing
  };

  const resolved = resolveCompensationForDate({
    versions: [partial],
    referenceDate: '2026-02-10',
    userId: USER_A,
    profileFallback: makeProfile({ attendance_bonus: 1200, target_bonus: 900, festival_bonus: 9000 }),
  });

  assert.equal(resolved.snapshotCompleteness, 'incomplete_snapshot');
  assert.equal(resolved.otRateProvenance, 'effective_version');
  assert.equal(resolved.baseSalary, 14000);
  assert.equal(resolved.hourlyOtRate, 75);
  assert.equal(resolved.attendanceBonus, 0); // NOT overwritten by 1200!
  assert.equal(resolved.targetBonus, null); // NOT overwritten by 900!
  assert.equal(resolved.festivalBonus, null); // NOT overwritten by 9000!
  assert.ok(resolved.missingComponents.includes('target_bonus'));
  assert.ok(resolved.missingComponents.includes('festival_bonus'));
});

// ---------------------------------------------------------------------------
// 3. Baseline creation when prior version is shift/allowance-only
// ---------------------------------------------------------------------------

test('Follow-Up Sec 6: createCompensationVersionFromProfileChange seeds baseline even if shift-only rule exists earlier', () => {
  const shiftOnly = createBlankWorkplaceSettingsVersion({
    id: 'v-shift-init',
    effectiveFrom: '2026-01-01',
    weeklyOffDay: 4,
  });
  shiftOnly.user_id = USER_A;
  shiftOnly.shift_start = '08:30';
  shiftOnly.shift_end = '17:30';
  shiftOnly.normal_daily_working_hours = 8;
  shiftOnly.allowances.snack_bill_amount = 45;
  shiftOnly.allowances.snack_bill_provenance = 'user_entered';
  shiftOnly.allowances.night_bill_amount = 110;
  shiftOnly.allowances.night_bill_provenance = 'user_entered';

  const prevProfile = makeProfile({
    join_date: '2026-01-01',
    base_salary: 12500,
    custom_ot_rate: 65,
    attendance_bonus: 500,
    target_bonus: 200,
    festival_bonus: 6700,
  });
  const nextProfile = makeProfile({
    join_date: '2026-01-01',
    base_salary: 16000,
    custom_ot_rate: 95,
    attendance_bonus: 800,
    target_bonus: 400,
    festival_bonus: 9000,
  });

  const res = createCompensationVersionFromProfileChange({
    existing: [shiftOnly],
    userId: USER_A,
    prevProfile,
    nextProfile,
    prevGrade: GRADE_4_2023,
    nextGrade: GRADE_4_2023,
    effectiveFrom: '2026-04-01',
  });

  assert.equal(res.changed, true);
  assert.ok(res.baselineVersion !== null);
  assert.equal(res.baselineVersion.effective_from, '2026-01-01');
  assert.equal(res.baselineVersion.effective_to, '2026-03-31');
  // Shift & allowance fields from earlier shift-only rule must be preserved
  assert.equal(res.baselineVersion.shift_start, '08:30');
  assert.equal(res.baselineVersion.weekly_off_day, 4);
  assert.equal(res.baselineVersion.allowances.snack_bill_amount, 45);
  assert.equal(res.baselineVersion.allowances.night_bill_amount, 110);
  // Historical baseline compensation seeded from prevProfile
  assert.equal(res.baselineVersion.compensation.base_salary, 12500);
  assert.equal(res.baselineVersion.compensation.custom_ot_rate, 65);
  // New effective version carries nextProfile starting 2026-04-01
  assert.equal(res.createdVersion?.effective_from, '2026-04-01');
  assert.equal(res.createdVersion?.compensation.base_salary, 16000);
  assert.equal(res.createdVersion?.compensation.custom_ot_rate, 95);
});

// ---------------------------------------------------------------------------
// 4. Modification guard on historical versions referenced by OT or locked PaySlips
// ---------------------------------------------------------------------------

test('Follow-Up Sec 7: canModifyCompensationVersion blocks changing rates/dates on OT-referenced or locked-PaySlip versions', () => {
  const existing = makeCompleteVersion('v-hist', USER_A, '2026-01-01', '2026-03-31');
  const rateEdited = makeCompleteVersion('v-hist', USER_A, '2026-01-01', '2026-03-31', {
    hourly_ot_rate: 99,
  });
  const dateEdited = makeCompleteVersion('v-hist', USER_A, '2026-01-15', '2026-03-31');
  const shiftNoteOnly = {
    ...existing,
    compensation: {
      ...existing.compensation,
      source_note: 'Updated note only',
    },
  };

  const otRef: OvertimeRecord[] = [
    {
      id: 'ot-ref-1',
      user_id: USER_A,
      date: '2026-02-12',
      hours: 2,
      snack_bill: false,
      night_bill: false,
      calculated_amount: 128.84,
      compensation_version_id: 'v-hist',
      applied_hourly_ot_rate: 64.42,
      pure_ot_amount: 128.84,
      rate_provenance: 'snapshot_verified',
    },
  ];

  // Blocked when rate changes on OT-referenced version
  const rateBlock = canModifyCompensationVersion({
    existingVersion: existing,
    nextVersion: rateEdited,
    overtimeRecords: otRef,
  });
  assert.equal(rateBlock.canModify, false);
  assert.equal(rateBlock.reason, 'referenced_by_overtime');
  assert.equal(rateBlock.referencedOvertimeCount, 1);

  // Blocked when effective date changes on OT-referenced version
  const dateBlock = canModifyCompensationVersion({
    existingVersion: existing,
    nextVersion: dateEdited,
    overtimeRecords: otRef,
  });
  assert.equal(dateBlock.canModify, false);
  assert.equal(dateBlock.reason, 'referenced_by_overtime');

  // Changing compensation.source_note on an OT-referenced version is now blocked to match the live DB trigger
  const noteBlocked = canModifyCompensationVersion({
    existingVersion: existing,
    nextVersion: shiftNoteOnly,
    overtimeRecords: otRef,
  });
  assert.equal(noteBlocked.canModify, false);
  assert.equal(noteBlocked.reason, 'referenced_by_overtime');

  // Idempotent no-op update (only updated_at changed) remains allowed
  const noopAllowed = canModifyCompensationVersion({
    existingVersion: existing,
    nextVersion: { ...existing, updated_at: '2026-12-23T12:00:00Z' },
    overtimeRecords: otRef,
  });
  assert.equal(noopAllowed.canModify, true);

  // Blocked when overlapping a locked PaySlip month even without OT version link
  const lockedSlips: PaySlip[] = [
    {
      id: 'ps-2026-02',
      user_id: USER_A,
      month_year: '2026-02',
      present_days: 26,
      absent_days: 0,
      ot_hours: 10,
      basic_salary: 6700,
      ot_amount: 644.2,
      allowances: 0,
      attendance_bonus: 500,
      festival_bonus: 0,
      deductions: 0,
      net_salary: 7844.2,
      locked: true,
    },
  ];
  const slipBlock = canModifyCompensationVersion({
    existingVersion: existing,
    nextVersion: rateEdited,
    overtimeRecords: [],
    paySlips: lockedSlips,
  });
  assert.equal(slipBlock.canModify, false);
  assert.equal(slipBlock.reason, 'overlaps_locked_payslip');
  assert.deepEqual(slipBlock.lockedPaySlipMonths, ['2026-02']);
});

// ---------------------------------------------------------------------------
// 5. SalaryEngine historical version resolution & incomplete warning + mixed-owner scoping
// ---------------------------------------------------------------------------

test('Follow-Up Sec 8: calculateMonthSalary resolves single-month historical base/bonus and blocks foreign versions', () => {
  const histFeb = makeCompleteVersion('v-feb', USER_A, '2026-01-01', '2026-03-31', {
    base_salary: 12500,
    hourly_ot_rate: 64.42,
    attendance_bonus: 500,
    target_bonus: 200,
    festival_bonus: 6700,
  });
  const foreignFeb = makeCompleteVersion(
    'v-foreign',
    USER_B,
    '2026-01-01',
    null,
    { base_salary: 99000, hourly_ot_rate: 500, attendance_bonus: 9999 },
    { snack_bill_amount: 999, night_bill_amount: 999 }
  );
  const newerProfile = makeProfile({
    base_salary: 20000,
    custom_ot_rate: 120,
    attendance_bonus: 1500,
    target_bonus: 900,
    festival_bonus: 12000,
  });

  const att: AttendanceRecord[] = Array.from({ length: 26 }, (_, i) => ({
    id: `att-${i}`,
    user_id: USER_A,
    date: `2026-02-${String(i + 1).padStart(2, '0')}`,
    status: 'present',
    note: '',
    is_holiday_adjustment: false,
  }));
  const ot: OvertimeRecord[] = [
    {
      id: 'ot-feb',
      user_id: USER_A,
      date: '2026-02-10',
      hours: 2,
      snack_bill: true,
      night_bill: false,
      calculated_amount: 0,
    },
  ];

  const calc = calculateMonthSalary(USER_A, 2, 2026, {
    profile: newerProfile,
    grade: GRADE_4_2023,
    attendance: att,
    overtime: ot,
    workplaceSettingsVersions: [foreignFeb, histFeb],
  });

  assert.equal(calc.baseSalary, 12500);
  assert.equal(calc.attendanceBonus, 500);
  assert.equal(calc.otAmount, 128.84);
  assert.equal(calc.snackAllowance, 40); // foreign 999 blocked!
});

test('Follow-Up Sec 9: calculateMonthSalary warns historical_compensation_incomplete for unverified shift-only rule', () => {
  const shiftOnly = createBlankWorkplaceSettingsVersion({ id: 'v-shift-only', effectiveFrom: '2026-01-01' });
  shiftOnly.user_id = USER_A;
  shiftOnly.allowances.snack_bill_amount = 45;

  const ot: OvertimeRecord[] = [
    {
      id: 'ot-warn',
      user_id: USER_A,
      date: '2026-02-10',
      hours: 2,
      snack_bill: true,
      night_bill: false,
      calculated_amount: 0,
    },
  ];

  const calc = calculateMonthSalary(USER_A, 2, 2026, {
    profile: makeProfile(),
    grade: GRADE_4_2023,
    attendance: [],
    overtime: ot,
    workplaceSettingsVersions: [shiftOnly],
  });

  assert.ok(calc.validationWarnings.includes('historical_compensation_incomplete'));
});
