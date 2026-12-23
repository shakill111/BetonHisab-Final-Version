import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  OvertimeRecord,
  PaySlip,
  WageGrade,
  WorkerProfile,
  WorkplaceSettingsVersion,
} from '../types/rmg';
import {
  canDeleteCompensationVersion,
  canModifyCompensationVersion,
  createBlankWorkplaceSettingsVersion,
  createCompensationVersionFromProfileChange,
  detectEffectiveDateOverlaps,
  filterCloudVersionsByOwner,
  filterVersionsByOwner,
  isImmutableTriggerError,
  resolveCompensationForDate,
  resolveWorkplaceSettingsForDate,
} from './workplaceSettingsResolver';
import { calculateMonthSalary } from './salaryEngine';
import { buildYearlyReportData } from './yearlyReportEngine';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const DEMO_USER = 'demo-worker-local';

const GRADE_4: WageGrade = {
  id: 'g4',
  grade_name: 'Grade 4',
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
    name: 'Audit Worker',
    phone: '',
    role: 'user',
    employment_category: 'worker',
    wage_schedule_id: 'rmg-2023',
    grade_id: 'g4',
    base_salary: 12500,
    dearness_allowance: 0,
    custom_ot_rate: 100,
    snack_bill_rate: 40,
    night_bill_rate: 100,
    attendance_bonus: 500,
    target_bonus: 0,
    festival_bonus: 6700,
    join_date: '2026-01-01',
    language: 'en',
    theme: 'light',
    ...overrides,
  } as unknown as WorkerProfile;
}

function makeLockedSlip(userId: string, monthYear: string, netSalary = 8500): PaySlip {
  return {
    id: `ps-${monthYear}`,
    user_id: userId,
    month_year: monthYear,
    present_days: 26,
    absent_days: 0,
    ot_hours: 10,
    basic_salary: 6700,
    ot_amount: 1000,
    allowances: 300,
    attendance_bonus: 500,
    festival_bonus: 0,
    deductions: 0,
    net_salary: netSalary,
    locked: true,
  };
}

function makeVersion(
  id: string,
  userId: string,
  effectiveFrom: string,
  effectiveTo: string | null,
  overrides: Partial<WorkplaceSettingsVersion> = {}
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
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
    allowances: {
      ...base.allowances,
      snack_bill_amount: 40,
      snack_bill_provenance: 'user_entered',
      night_bill_amount: 100,
      night_bill_provenance: 'user_entered',
      ...(overrides.allowances ?? {}),
    },
    compensation: {
      ...base.compensation,
      base_salary: 12500,
      hourly_ot_rate: 100,
      custom_ot_rate: 100,
      attendance_bonus: 500,
      target_bonus: 0,
      festival_bonus: 6700,
      ...(overrides.compensation ?? {}),
    },
  };
}

// ---------------------------------------------------------------------------
// 1. DB Trigger Parity: effective_to, identity, shift columns, delete guard
// ---------------------------------------------------------------------------

test('Final Audit 1: Valid effective_to NULL->date close allowed; reopen, move, and retroactive cut blocked', () => {
  const openVer = makeVersion('v-open', USER_A, '2026-01-01', null);
  const otRef: OvertimeRecord[] = [
    {
      id: 'o1',
      user_id: USER_A,
      date: '2026-03-20',
      hours: 2,
      snack_bill: false,
      night_bill: false,
      calculated_amount: 200,
      compensation_version_id: 'v-open',
      applied_hourly_ot_rate: 100,
      pure_ot_amount: 200,
      rate_provenance: 'snapshot_verified',
    },
  ];
  const lockedFeb = [makeLockedSlip(USER_A, '2026-02')];

  // Valid close after both max OT date (2026-03-20) and locked PaySlip month end (2026-02-28)
  const validClose = canModifyCompensationVersion({
    existingVersion: openVer,
    nextVersion: { ...openVer, effective_to: '2026-03-31', updated_at: '2026-04-01T00:00:00Z' },
    overtimeRecords: otRef,
    paySlips: lockedFeb,
  });
  assert.equal(validClose.canModify, true);

  // Invalid close cutting before max OT date (2026-03-20)
  const cutOt = canModifyCompensationVersion({
    existingVersion: openVer,
    nextVersion: { ...openVer, effective_to: '2026-03-10' },
    overtimeRecords: otRef,
    paySlips: lockedFeb,
  });
  assert.equal(cutOt.canModify, false);
  assert.equal(cutOt.reason, 'invalid_effective_to_close');

  // Invalid close cutting through locked PaySlip month (2026-02-28)
  const cutSlip = canModifyCompensationVersion({
    existingVersion: openVer,
    nextVersion: { ...openVer, effective_to: '2026-02-15' },
    overtimeRecords: [],
    paySlips: lockedFeb,
  });
  assert.equal(cutSlip.canModify, false);
  assert.equal(cutSlip.reason, 'invalid_effective_to_close');

  // Cannot reopen already-closed version back to NULL or move effective_to
  const closedVer = makeVersion('v-closed', USER_A, '2026-01-01', '2026-03-31');
  const reopen = canModifyCompensationVersion({
    existingVersion: closedVer,
    nextVersion: { ...closedVer, effective_to: null },
    overtimeRecords: [],
    paySlips: lockedFeb,
  });
  assert.equal(reopen.canModify, false);
  assert.equal(reopen.reason, 'invalid_effective_to_close');
});

test('Final Audit 2: Identity mutation and protected shift/allowance edits rejected; locked PaySlip blocks delete', () => {
  const unref = makeVersion('v-unref', USER_A, '2026-06-01', null);
  assert.equal(
    canModifyCompensationVersion({
      existingVersion: unref,
      nextVersion: { ...unref, id: 'v-renamed' },
      overtimeRecords: [],
    }).reason,
    'immutable_identity'
  );
  assert.equal(
    canModifyCompensationVersion({
      existingVersion: unref,
      nextVersion: { ...unref, user_id: USER_B },
      overtimeRecords: [],
    }).reason,
    'immutable_identity'
  );

  const lockedVer = makeVersion('v-feb', USER_A, '2026-01-01', '2026-03-31');
  const lockedSlips = [makeLockedSlip(USER_A, '2026-02')];

  // Shift column edit on locked PaySlip overlapping version must be blocked
  const shiftEdit = canModifyCompensationVersion({
    existingVersion: lockedVer,
    nextVersion: { ...lockedVer, weekly_off_day: 6 },
    overtimeRecords: [],
    paySlips: lockedSlips,
  });
  assert.equal(shiftEdit.canModify, false);
  assert.equal(shiftEdit.reason, 'overlaps_locked_payslip');

  // Delete blocked even with ZERO OT references when overlapping locked PaySlip
  const delBlocked = canDeleteCompensationVersion({
    versionId: lockedVer.id,
    overtimeRecords: [],
    paySlips: lockedSlips,
    version: lockedVer,
  });
  assert.equal(delBlocked.canDelete, false);
  assert.equal(delBlocked.reason, 'overlaps_locked_payslip');
  assert.deepEqual(delBlocked.lockedPaySlipMonths, ['2026-02']);

  // Trigger error recognizer catches P0001 and trigger messages, ignores network error
  assert.equal(isImmutableTriggerError({ code: 'P0001', message: 'Custom exception' }), true);
  assert.equal(isImmutableTriggerError({ code: '42501', message: 'Cannot delete workplace_settings_versions row x' }), true);
  assert.equal(isImmutableTriggerError({ code: '08006', message: 'connection failed' }), false);
});

// ---------------------------------------------------------------------------
// 2. Critical Legacy Shift-Only Scenarios (Section 4)
// ---------------------------------------------------------------------------

test('Final Audit 3: Shift-only version overlapping locked PaySlip or referenced by OT is NOT mutated on profile update', () => {
  const shiftOnly = createBlankWorkplaceSettingsVersion({
    id: 'v-shift-legacy',
    effectiveFrom: '2026-01-01',
    weeklyOffDay: 4,
  });
  shiftOnly.user_id = USER_A;
  shiftOnly.shift_start = '09:00';
  shiftOnly.shift_end = '18:00';
  shiftOnly.allowances.snack_bill_amount = 45;
  shiftOnly.allowances.snack_bill_provenance = 'user_entered';
  const shiftOnlyBefore = JSON.stringify(shiftOnly);

  const prevProfile = makeProfile({ base_salary: 12500, custom_ot_rate: 100, snack_bill_rate: 45 });
  const nextProfile = makeProfile({ base_salary: 17000, custom_ot_rate: 130, snack_bill_rate: 60 });

  // Case A: overlaps locked PaySlip 2026-02
  const resSlip = createCompensationVersionFromProfileChange({
    existing: [shiftOnly],
    userId: USER_A,
    prevProfile,
    nextProfile,
    prevGrade: GRADE_4,
    nextGrade: GRADE_4,
    effectiveFrom: '2026-04-01',
    paySlips: [makeLockedSlip(USER_A, '2026-02')],
  });
  assert.equal(resSlip.protectedBaselineSkipped, true);
  assert.equal(resSlip.skippedProtectedVersionId, 'v-shift-legacy');
  const retainedA = resSlip.versions.find((v) => v.id === 'v-shift-legacy')!;
  // Existing protected shift-only row's compensation must remain untouched
  assert.equal(retainedA.compensation.base_salary, undefined);
  assert.equal(retainedA.allowances.snack_bill_amount, 45);
  assert.equal(retainedA.effective_to, '2026-03-31'); // valid close after 2026-02-28
  assert.ok(resSlip.closedVersions.some((v) => v.id === 'v-shift-legacy'));
  assert.equal(resSlip.createdVersion?.effective_from, '2026-04-01');
  assert.equal(resSlip.createdVersion?.compensation.custom_ot_rate, 130);
  assert.equal(resSlip.createdVersion?.allowances.snack_bill_amount, 60);
  // Input object never mutated in place
  assert.equal(JSON.stringify(shiftOnly), shiftOnlyBefore);

  // Case B: referenced by OT record
  const resOt = createCompensationVersionFromProfileChange({
    existing: [shiftOnly],
    userId: USER_A,
    prevProfile,
    nextProfile,
    prevGrade: GRADE_4,
    nextGrade: GRADE_4,
    effectiveFrom: '2026-04-01',
    overtimeRecords: [
      {
        id: 'ot-shift-ref',
        user_id: USER_A,
        date: '2026-02-15',
        hours: 3,
        snack_bill: true,
        night_bill: false,
        calculated_amount: 300,
        compensation_version_id: 'v-shift-legacy',
        rate_provenance: 'snapshot_verified',
      },
    ],
  });
  assert.equal(resOt.protectedBaselineSkipped, true);
  assert.equal(resOt.versions.find((v) => v.id === 'v-shift-legacy')?.compensation.base_salary, undefined);
  assert.equal(resOt.createdVersion?.compensation.custom_ot_rate, 130);
});

test('Final Audit 4: Same-day protected version is never overwritten by profile compensation change', () => {
  const sameDayProtected = makeVersion('v-same', USER_A, '2026-04-01', null);
  const res = createCompensationVersionFromProfileChange({
    existing: [sameDayProtected],
    userId: USER_A,
    prevProfile: makeProfile({ custom_ot_rate: 100 }),
    nextProfile: makeProfile({ custom_ot_rate: 150 }),
    effectiveFrom: '2026-04-01',
    overtimeRecords: [
      {
        id: 'ot-same',
        user_id: USER_A,
        date: '2026-04-01',
        hours: 2,
        snack_bill: false,
        night_bill: false,
        calculated_amount: 200,
        compensation_version_id: 'v-same',
        applied_hourly_ot_rate: 100,
        pure_ot_amount: 200,
        rate_provenance: 'snapshot_verified',
      },
    ],
  });
  assert.equal(res.protectedSameDayBlocked, true);
  assert.equal(res.createdVersion, null);
  assert.ok(res.baselineVersion !== null);
  assert.equal(res.changed, true);
  assert.equal(res.versions.find((v) => v.id === 'v-same')?.compensation.custom_ot_rate, 100);
});

// ---------------------------------------------------------------------------
// 3. Historical OT Exact Example (10h * 100 + 1h * 130 = 11h / 1,130) & Unknown Legacy
// ---------------------------------------------------------------------------

test('Final Audit 5: 10h@100 + 1h@130 = 11h / 1130; rate decrease and unknown legacy preserved', () => {
  const v1 = makeVersion('v1', USER_A, '2026-01-01', '2026-03-14', {
    compensation: {
      wage_basis: 'statutory_schedule',
      wage_basis_provenance: 'verified_source',
      basic_component: 6700,
      basic_provenance: 'verified_source',
      da_component: 0,
      da_provenance: 'user_entered',
      adhoc_interim_allowance: null,
      adhoc_interim_label: '',
      adhoc_interim_provenance: 'unverified',
      source_note: '',
      verification_status: 'verified',
      base_salary: 12500,
      custom_ot_rate: 100,
      hourly_ot_rate: 100,
      attendance_bonus: 500,
      target_bonus: 0,
      festival_bonus: 6700,
    },
  });
  const v2 = makeVersion('v2', USER_A, '2026-03-15', '2026-03-25', {
    compensation: {
      ...v1.compensation,
      custom_ot_rate: 130,
      hourly_ot_rate: 130,
    },
  });
  const v3Decrease = makeVersion('v3', USER_A, '2026-03-26', null, {
    compensation: {
      ...v1.compensation,
      custom_ot_rate: 110,
      hourly_ot_rate: 110,
    },
  });

  const otEntries: OvertimeRecord[] = [
    {
      id: 'ot-old',
      user_id: USER_A,
      date: '2026-03-10',
      hours: 10,
      snack_bill: false,
      night_bill: false,
      calculated_amount: 1000,
      applied_hourly_ot_rate: 100,
      pure_ot_amount: 1000,
      compensation_version_id: 'v1',
      rate_provenance: 'snapshot_verified',
    },
    {
      id: 'ot-new',
      user_id: USER_A,
      date: '2026-03-20',
      hours: 1,
      snack_bill: false,
      night_bill: false,
      calculated_amount: 0,
    },
  ];

  // Current profile changed to 200/hr — must NOT affect historical 10h or date-resolved 1h!
  const calc = calculateMonthSalary(USER_A, 3, 2026, {
    profile: makeProfile({ custom_ot_rate: 200 }),
    grade: GRADE_4,
    attendance: [],
    overtime: otEntries,
    workplaceSettingsVersions: [v1, v2, v3Decrease],
  });
  assert.equal(calc.otHours, 11);
  assert.equal(calc.otAmount, 1130);

  // Rate decrease applies only on/after 2026-03-26
  const resolvedDec = resolveCompensationForDate({
    versions: [v1, v2, v3Decrease],
    referenceDate: '2026-03-27',
    userId: USER_A,
    profileFallback: makeProfile({ custom_ot_rate: 200 }),
  });
  assert.equal(resolvedDec.hourlyOtRate, 110);

  // Unknown legacy OT preserves exact calculated_amount (never recalculated at 200/hr)
  const legacyCalc = calculateMonthSalary(USER_A, 3, 2026, {
    profile: makeProfile({ custom_ot_rate: 200 }),
    grade: GRADE_4,
    attendance: [],
    overtime: [
      {
        id: 'ot-legacy',
        user_id: USER_A,
        date: '2026-03-05',
        hours: 3,
        snack_bill: true,
        night_bill: false,
        calculated_amount: 417,
      },
    ],
    workplaceSettingsVersions: [],
  });
  assert.equal(legacyCalc.otAmount, 417);
  assert.equal(legacyCalc.snackAllowance, 0);
  assert.deepEqual(legacyCalc.uncertainOtDates, ['2026-03-05']);
});

// ---------------------------------------------------------------------------
// 4. Locked PaySlip Immutability & Owner/Demo Isolation
// ---------------------------------------------------------------------------

test('Final Audit 6: Yearly report preserves locked PaySlip regardless of current profile changes & isolates owners/demo', () => {
  const lockedFeb = makeLockedSlip(USER_A, '2026-02', 8500);
  const inflatedProfile = makeProfile({ base_salary: 50000, custom_ot_rate: 500 });

  const report = buildYearlyReportData({
    userId: USER_A,
    year: 2026,
    profile: inflatedProfile,
    grade: GRADE_4,
    attendance: [],
    overtime: [],
    paySlips: [lockedFeb],
    language: 'en',
  });
  const feb = report.months[1];
  assert.equal(feb.isLocked, true);
  assert.equal(feb.netSalary, 8500);
  assert.equal(feb.otAmount, 1000);

  const mixed = [
    makeVersion('va', USER_A, '2026-01-01', null),
    makeVersion('vb', USER_B, '2026-01-01', null),
    makeVersion('vd', DEMO_USER, '2026-01-01', null),
  ];
  assert.deepEqual(filterCloudVersionsByOwner(mixed, USER_A).map((v) => v.id), ['va']);
  assert.deepEqual(filterVersionsByOwner(mixed, DEMO_USER).map((v) => v.id), ['vd']);
});

// ---------------------------------------------------------------------------
// 5. Effective-Date Overlap & Deterministic Resolution Audit
// ---------------------------------------------------------------------------

test('Final Audit 7: Mid-month change during locked PaySlip month blocks creating overlapping version; first-of-next-month succeeds', () => {
  const v1 = makeVersion('v-jan', USER_A, '2026-01-01', null);
  const lockedJan = [makeLockedSlip(USER_A, '2026-01', 9000)];
  const prevProfile = makeProfile({ base_salary: 12500, custom_ot_rate: 100 });
  const nextProfile = makeProfile({ base_salary: 18000, custom_ot_rate: 140 });

  // Scenario B: Mid-month salary change effective 2026-01-15 inside locked 2026-01
  const midMonthBlocked = createCompensationVersionFromProfileChange({
    existing: [v1],
    userId: USER_A,
    prevProfile,
    nextProfile,
    effectiveFrom: '2026-01-15',
    paySlips: lockedJan,
  });
  assert.equal(midMonthBlocked.changed, false);
  assert.equal(midMonthBlocked.createdVersion, null);
  assert.equal(midMonthBlocked.effectiveDateOverlapBlocked, true);
  assert.equal(midMonthBlocked.blockedByVersionId, 'v-jan');
  assert.deepEqual(midMonthBlocked.blockedLockedPaySlipMonths, ['2026-01']);
  assert.equal(midMonthBlocked.versions.length, 1);
  assert.equal(midMonthBlocked.versions[0].effective_to, null);
  assert.equal(detectEffectiveDateOverlaps(midMonthBlocked.versions).length, 0);

  // Scenario D: Allowance-only change during locked 2026-01 must also NOT create overlap
  const allowanceBlocked = createCompensationVersionFromProfileChange({
    existing: [v1],
    userId: USER_A,
    prevProfile: makeProfile({ snack_bill_rate: 40 }),
    nextProfile: makeProfile({ snack_bill_rate: 70 }),
    effectiveFrom: '2026-01-20',
    paySlips: lockedJan,
  });
  assert.equal(allowanceBlocked.changed, false);
  assert.equal(allowanceBlocked.effectiveDateOverlapBlocked, true);
  assert.equal(allowanceBlocked.versions.length, 1);

  // Scenario A: Salary change on 2026-02-01 (first day AFTER locked 2026-01) cleanly closes v1 at 2026-01-31
  const nextMonthOk = createCompensationVersionFromProfileChange({
    existing: [v1],
    userId: USER_A,
    prevProfile,
    nextProfile,
    effectiveFrom: '2026-02-01',
    paySlips: lockedJan,
  });
  assert.equal(nextMonthOk.changed, true);
  assert.equal(nextMonthOk.effectiveDateOverlapBlocked, undefined);
  assert.equal(nextMonthOk.versions.find((v) => v.id === 'v-jan')?.effective_to, '2026-01-31');
  assert.equal(nextMonthOk.createdVersion?.effective_from, '2026-02-01');
  assert.equal(detectEffectiveDateOverlaps(nextMonthOk.versions).length, 0);
});

test('Final Audit 8: Backdated change before referenced OT date blocks creating overlapping version', () => {
  const v1 = makeVersion('v-ot-prot', USER_A, '2026-01-01', null);
  const otRef: OvertimeRecord[] = [
    {
      id: 'ot-jan-20',
      user_id: USER_A,
      date: '2026-01-20',
      hours: 2,
      snack_bill: false,
      night_bill: false,
      calculated_amount: 200,
      compensation_version_id: 'v-ot-prot',
      applied_hourly_ot_rate: 100,
      pure_ot_amount: 200,
      rate_provenance: 'snapshot_verified',
    },
  ];
  const blocked = createCompensationVersionFromProfileChange({
    existing: [v1],
    userId: USER_A,
    prevProfile: makeProfile({ custom_ot_rate: 100 }),
    nextProfile: makeProfile({ custom_ot_rate: 130 }),
    effectiveFrom: '2026-01-15',
    overtimeRecords: otRef,
  });
  assert.equal(blocked.changed, false);
  assert.equal(blocked.effectiveDateOverlapBlocked, true);
  assert.deepEqual(blocked.blockedReferencedDates, ['2026-01-20']);
  assert.equal(blocked.versions.length, 1);
  assert.equal(detectEffectiveDateOverlaps(blocked.versions).length, 0);
});

test('Final Audit 9: detectEffectiveDateOverlaps and resolveWorkplaceSettingsForDate are deterministic regardless of array order', () => {
  const dupA = makeVersion('v-dup-a', USER_A, '2026-03-01', null, {
    updated_at: '2026-03-01T08:00:00Z',
  });
  const dupB = makeVersion('v-dup-b', USER_A, '2026-03-01', null, {
    updated_at: '2026-03-01T10:00:00Z',
  });

  const overlaps = detectEffectiveDateOverlaps([dupA, dupB]);
  assert.equal(overlaps.length, 1);
  assert.equal(overlaps[0].duplicateEffectiveFrom, true);
  assert.equal(overlaps[0].overlapStart, '2026-03-01');
  assert.equal(overlaps[0].overlapEnd, null);

  // Order independence: [dupA, dupB] and [dupB, dupA] must resolve identically
  const res1 = resolveWorkplaceSettingsForDate({
    versions: [dupA, dupB],
    referenceDate: '2026-03-10',
  });
  const res2 = resolveWorkplaceSettingsForDate({
    versions: [dupB, dupA],
    referenceDate: '2026-03-10',
  });
  assert.equal(res1.activeVersion?.id, 'v-dup-b');
  assert.equal(res2.activeVersion?.id, 'v-dup-b');
  assert.equal(res1.hasOverlappingMatch, true);
  assert.ok(res1.warnings.includes('overlapping_effective_versions_detected'));
  assert.deepEqual(res1.overlappingVersionIds, ['v-dup-b', 'v-dup-a']);
});

