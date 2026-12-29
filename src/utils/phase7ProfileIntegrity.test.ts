import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

import {
  createCustomGradeId,
  resolveDesignationLabel,
} from '../data/rmgReference';
import type {
  AttendanceRecord,
  LeaveRequest,
  OvertimeRecord,
  PaySlip,
  WorkerProfile,
  WorkplaceSettingsVersion,
} from '../types/rmg';
import { buildAccountBackupPayload } from './accountSecurityHelpers';
import { calculateHourlyOtRate } from './calculations';
import {
  buildSupabaseProfilePayload,
  createBlankProfile,
  extractProfileMeta,
  mergeHydratedProfile,
} from './profileHydrationHelpers';
import {
  areNamesDuplicate,
  getEarliestHistoricalDate,
  isSafeImageUrl,
  isValidIsoDate,
  isValidPhotoFileType,
  normalizeCompanyOrBranchName,
  parseNumericField,
  sanitizeNonNegativeNumber,
  sanitizePositiveOrNull,
  validateDateOfBirth,
  validateEmergencyPhone,
  validateJobProfileInput,
  validateJoinDate,
  validatePersonalProfileInput,
} from './profileValidation';
import { buildPaySlipMonthSummaries } from './salaryEngine';
import { createBlankWorkplaceSettingsVersion } from './workplaceSettingsResolver';

const ROOT = process.cwd();
const readSource = (relPath: string) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

describe('Phase 7 — Profile validation & normalization', () => {
  it('normalizes whitespace and detects duplicate company/branch names', () => {
    assert.equal(normalizeCompanyOrBranchName('  Apex   Holdings  '), 'Apex Holdings');
    assert.equal(areNamesDuplicate('Apex  Holdings', ' apex holdings '), true);
    assert.equal(areNamesDuplicate('Apex Holdings', 'Beta Textiles'), false);
  });

  it('validates safe photo MIME types and image URLs', () => {
    assert.equal(isValidPhotoFileType('image/png'), true);
    assert.equal(isValidPhotoFileType('image/jpeg'), true);
    assert.equal(isValidPhotoFileType('image/webp'), true);
    assert.equal(isValidPhotoFileType('image/gif'), true);
    assert.equal(isValidPhotoFileType('image/svg+xml'), false);
    assert.equal(isValidPhotoFileType('text/html'), false);

    assert.equal(isSafeImageUrl('https://example.com/photo.png'), true);
    assert.equal(isSafeImageUrl('data:image/png;base64,iVBORw0KGgo='), true);
    assert.equal(isSafeImageUrl('javascript:alert(1)'), false);
    assert.equal(isSafeImageUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
    assert.equal(isSafeImageUrl(''), false);
  });

  it('rejects negative, NaN, Infinity, and excessive numeric values', () => {
    assert.deepEqual(parseNumericField('-100'), { ok: false, code: 'negative_value' });
    assert.deepEqual(parseNumericField('NaN'), { ok: false, code: 'invalid_number' });
    assert.deepEqual(parseNumericField('Infinity'), { ok: false, code: 'invalid_number' });
    assert.deepEqual(parseNumericField('999999999', { max: 10_000_000 }), {
      ok: false,
      code: 'exceeds_max',
    });
    assert.deepEqual(parseNumericField('0', { requirePositive: true }), {
      ok: false,
      code: 'must_be_positive',
    });
    assert.deepEqual(parseNumericField('15250.556'), { ok: true, value: 15250.56 });

    assert.equal(sanitizeNonNegativeNumber('12500.50', 0), 12500.5);
    assert.equal(sanitizeNonNegativeNumber('-50', 99), 99);
    assert.equal(sanitizeNonNegativeNumber(Infinity, 0), 0);
    assert.equal(sanitizePositiveOrNull('85.5'), 85.5);
    assert.equal(sanitizePositiveOrNull('0'), null);
    assert.equal(sanitizePositiveOrNull('-10'), null);
  });

  it('validates date of birth bounds and ISO formatting', () => {
    assert.equal(isValidIsoDate('2024-02-29'), true);
    assert.equal(isValidIsoDate('2023-02-29'), false);
    assert.deepEqual(validateDateOfBirth('', '2026-06-01'), { ok: true, value: null });
    assert.deepEqual(validateDateOfBirth('2000-05-15', '2026-06-01'), {
      ok: true,
      value: '2000-05-15',
    });
    assert.deepEqual(validateDateOfBirth('2027-01-01', '2026-06-01'), {
      ok: false,
      code: 'future_date',
    });
    assert.deepEqual(validateDateOfBirth('1899-12-31', '2026-06-01'), {
      ok: false,
      code: 'too_old',
    });
  });

  it('validates join date and emits warning when later than earliest recorded log', () => {
    const attendance: AttendanceRecord[] = [
      {
        id: 'a1',
        user_id: 'u1',
        date: '2025-02-10',
        status: 'present',
        note: '',
        is_holiday_adjustment: false,
      },
      {
        id: 'a-other',
        user_id: 'u2',
        date: '2020-01-01',
        status: 'present',
        note: '',
        is_holiday_adjustment: false,
      },
    ];
    const overtime: OvertimeRecord[] = [];
    const leaves: LeaveRequest[] = [];
    const earliest = getEarliestHistoricalDate({ attendance, overtime, leaves, userId: 'u1' });
    assert.equal(earliest, '2025-02-10');

    assert.deepEqual(
      validateJoinDate('2025-03-01', { todayIso: '2026-06-01', earliestHistoryDate: earliest }),
      { ok: true, value: '2025-03-01', warningCode: 'join_date_after_history' }
    );
    assert.deepEqual(validateJoinDate('2027-01-01', { todayIso: '2026-06-01' }), {
      ok: false,
      code: 'future_date',
    });
    assert.deepEqual(validateJoinDate('', { todayIso: '2026-06-01' }), {
      ok: false,
      code: 'required',
    });
  });

  it('validates personal profile required/optional fields and emergency phone', () => {
    assert.equal(validateEmergencyPhone(''), true);
    assert.equal(validateEmergencyPhone('+880 1711-123456'), true);
    assert.equal(validateEmergencyPhone('123'), false);
    assert.equal(validateEmergencyPhone('abc-defg'), false);

    const invalid = validatePersonalProfileInput({
      fullName: '   ',
      gender: '',
      bloodGroup: 'INVALID',
      height: '5 ft 4',
      weight: '999',
      address: 'Gazipur',
      emergencyName: 'Rahim',
      emergencyPhone: '12',
    });
    assert.equal(invalid.ok, false);
    assert.equal(invalid.errors.full_name, 'required');
    assert.equal(invalid.errors.blood_group, 'invalid');
    assert.equal(invalid.errors.weight, 'out_of_range');
    assert.equal(invalid.errors.emergency_contact_phone, 'invalid');

    const valid = validatePersonalProfileInput({
      fullName: '  Rahima   Khatun  ',
      gender: 'female',
      bloodGroup: 'O+',
      height: '5 ft 3 in',
      weight: '52.45',
      address: ' Ashulia, Savar ',
      emergencyName: ' Karim  Uddin ',
      emergencyPhone: '01711-123456',
    });
    assert.equal(valid.ok, true);
    assert.equal(valid.sanitized?.full_name, 'Rahima Khatun');
    assert.equal(valid.sanitized?.weight, 52.5);
    assert.equal(valid.sanitized?.emergency_contact_name, 'Karim Uddin');
  });

  it('validates job profile category/grade compatibility, contract basic <= gross, and custom grades', () => {
    const incompatible = validateJobProfileInput({
      workerId: 'W-1',
      joinDate: '2024-01-01',
      companyId: 'c1',
      branch: 'Gazipur',
      wageScheduleId: 'rmg-2023',
      employmentCategory: 'employee',
      gradeId: 'grade-4', // worker grade under employee category
      designation: 'supervisor',
      baseSalary: '20000',
      contractBasicWage: '25000', // exceeds gross
      customOtRate: '-5',
      dearnessAllowance: 'Infinity',
      snackBillRate: '40',
      nightBillRate: '100',
      attendanceBonus: '500',
      targetBonus: '0',
      festivalBonus: '0',
      todayIso: '2026-06-01',
    });
    assert.equal(incompatible.ok, false);
    assert.equal(incompatible.errors.grade_id, 'incompatible');
    assert.equal(incompatible.errors.contract_basic_wage, 'exceeds_gross');
    assert.equal(incompatible.errors.custom_ot_rate, 'negative_value');
    assert.equal(incompatible.errors.dearness_allowance, 'invalid_number');

    const customValid = validateJobProfileInput({
      workerId: ' EMP-99 ',
      joinDate: '2024-01-01',
      companyId: 'c1',
      branch: '  Tongi   Unit  ',
      wageScheduleId: 'rmg-2026',
      employmentCategory: 'employee',
      gradeId: createCustomGradeId('Sr Supervisor'),
      designation: 'supervisor',
      baseSalary: '30000',
      contractBasicWage: '16000',
      customOtRate: '150',
      dearnessAllowance: '1200',
      snackBillRate: '60',
      nightBillRate: '120',
      attendanceBonus: '0',
      targetBonus: '2000',
      festivalBonus: '16000',
      allowFestivalBonusEdit: true,
      todayIso: '2026-06-01',
    });
    assert.equal(customValid.ok, true);
    assert.equal(customValid.sanitized?.branch, 'Tongi Unit');
    assert.equal(customValid.sanitized?.dearness_allowance, 1200);
    assert.equal(customValid.sanitized?.contract_basic_wage, 16000);
    assert.equal(customValid.sanitized?.festival_bonus, 16000);
  });
});

describe('Phase 7 — Profile hydration, payload sanitization & isolation', () => {
  it('excludes date_of_birth, sanitizes invalid numbers, and strips unsafe photo URLs in Supabase payload', () => {
    const profile: WorkerProfile = {
      ...createBlankProfile('11111111-1111-4111-8111-111111111111'),
      full_name: '  Test   Worker  ',
      date_of_birth: '1998-04-12',
      base_salary: -500,
      custom_ot_rate: Infinity,
      dearness_allowance: NaN,
      snack_bill_rate: -10,
      night_bill_rate: -20,
      attendance_bonus: -300,
      target_bonus: -50,
      festival_bonus: -100,
      join_date: 'not-a-date',
      photo_url: 'javascript:alert(1)',
    };
    const payload = buildSupabaseProfilePayload(profile);
    assert.equal('date_of_birth' in payload, false);
    assert.equal(payload.full_name, 'Test Worker');
    assert.equal(payload.base_salary, 0);
    assert.equal(payload.custom_ot_rate, null);
    assert.equal(payload.dearness_allowance, 0);
    assert.equal(payload.snack_bill_rate, 40);
    assert.equal(payload.night_bill_rate, 100);
    assert.equal(payload.attendance_bonus, 0);
    assert.equal(payload.target_bonus, 0);
    assert.equal(payload.festival_bonus, 0);
    assert.equal(payload.photo_url, '');
    assert.equal(isValidIsoDate(payload.join_date), true);

    const meta = extractProfileMeta(profile, true, { dbSynced: false });
    assert.equal(meta.base_salary, 0);
    assert.equal(meta.custom_ot_rate, null);
    assert.equal(meta.dearness_allowance, 0);
    assert.equal(meta.db_synced, false);
  });

  it('strips stray DB columns, coerces Postgres numeric strings, and preserves local photo_url/DOB', () => {
    const uid = '22222222-2222-4222-8222-222222222222';
    const localProfile: WorkerProfile = {
      ...createBlankProfile(uid),
      photo_url: 'data:image/jpeg;base64,abc123==',
      date_of_birth: '1995-08-20',
      full_name: 'Local Name',
    };
    const hydrated = mergeHydratedProfile({
      uid,
      localProfile,
      meta: undefined,
      dbProfile: {
        id: uid,
        full_name: 'DB Name',
        base_salary: '18500.50',
        dearness_allowance: '1500.00',
        custom_ot_rate: '110.25',
        attendance_bonus: '-50',
        company_code: 'comp-apex',
        grade_code: 'grade-3',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-02T00:00:00Z',
      },
    });
    assert.equal(hydrated.full_name, 'DB Name');
    assert.equal(hydrated.base_salary, 18500.5);
    assert.equal(hydrated.dearness_allowance, 1500);
    assert.equal(hydrated.custom_ot_rate, 110.25);
    assert.equal(hydrated.attendance_bonus, 300); // negative DB value ignored, falls back to local/blank
    assert.equal(hydrated.photo_url, 'data:image/jpeg;base64,abc123==');
    assert.equal(hydrated.date_of_birth, '1995-08-20');
    assert.equal('created_at' in hydrated, false);
    assert.equal('updated_at' in hydrated, false);
    assert.equal('company_code' in hydrated, false);
    assert.equal('grade_code' in hydrated, false);
  });

  it('prefers local/meta edits over stale DB when meta.db_synced === false', () => {
    const uid = '33333333-3333-4333-8333-333333333333';
    const localProfile: WorkerProfile = {
      ...createBlankProfile(uid),
      join_date: '2024-06-15',
      dearness_allowance: 2000,
    };
    const meta = extractProfileMeta(localProfile, true, { dbSynced: false });
    const hydrated = mergeHydratedProfile({
      uid,
      localProfile,
      meta,
      dbProfile: {
        id: uid,
        join_date: '2022-01-01',
        dearness_allowance: 0,
      },
    });
    assert.equal(hydrated.join_date, '2024-06-15');
    assert.equal(hydrated.dearness_allowance, 2000);
  });
});

describe('Phase 7 — Integration, historical snapshots & save reliability contracts', () => {
  it('resolves empty employee designation as empty string without worker fallback', () => {
    assert.equal(resolveDesignationLabel('', null, 'en', 'employee'), '');
    assert.equal(resolveDesignationLabel('   ', 'grade-4', 'bn', 'employee'), '');
    assert.notEqual(resolveDesignationLabel('', 'grade-4', 'en', 'worker'), '');
    assert.notEqual(resolveDesignationLabel('', 'grade-4', 'en'), '');
  });

  it('includes dearness allowance in hourly OT rate calculation when no custom OT override is set', () => {
    assert.equal(calculateHourlyOtRate(6700, null, 0), calculateHourlyOtRate(6700, null));
    assert.ok(calculateHourlyOtRate(6700, null, 1000) > calculateHourlyOtRate(6700, null, 0));
    assert.equal(calculateHourlyOtRate(6700, 95, 1000), 95);
  });

  it('includes workplaceSettingsVersions in account backup payload without secrets', () => {
    const version: WorkplaceSettingsVersion = createBlankWorkplaceSettingsVersion({
      id: 'wps-1',
      effectiveFrom: '2025-01-01',
      weeklyOffDay: 5,
    });
    const payload = buildAccountBackupPayload({
      userId: 'u1',
      email: 'test@example.com',
      profile: createBlankProfile('u1'),
      attendance: [],
      overtime: [],
      leaves: [],
      paySlips: [],
      holidayCompensationTarget: 0,
      notificationPrefs: {
        pushEnabled: false,
        dailyLogReminder: false,
        paydayAlert: false,
        holidayCompAlert: false,
      },
      workplaceSettingsVersions: [version],
    });
    assert.equal(payload.workplaceSettingsVersions?.length, 1);
    assert.equal(payload.workplaceSettingsVersions?.[0]?.id, 'wps-1');
    const serialized = JSON.stringify(payload);
    assert.equal(/password|token|secret/i.test(serialized), false);
  });

  it('keeps locked PaySlip snapshots unchanged when profile wage or company changes', () => {
    const lockedSlip: PaySlip = {
      id: 'slip-1',
      user_id: 'u1',
      month_year: '2025-05',
      basic_salary: 12500,
      ot_hours: 20,
      ot_amount: 1288,
      allowances: 600,
      attendance_bonus: 300,
      target_bonus: 0,
      festival_bonus: 0,
      deductions: 0,
      net_salary: 14688,
      locked: true,
      company_name: 'Old Factory Ltd',
      worker_name: 'Rahima',
      worker_id: 'W-101',
      grade_name: 'Grade 4',
      designation: 'Senior Operator',
      join_date: '2022-01-01',
    };
    const changedProfile: WorkerProfile = {
      ...createBlankProfile('u1'),
      base_salary: 25000,
      grade_id: 'grade-1',
      custom_ot_rate: 200,
      company_id: 'comp-new',
      branch: 'New Branch',
    };
    const summaries = buildPaySlipMonthSummaries({
      userId: 'u1',
      selectedYear: 2025,
      currentMonthYear: '2025-06',
      profile: changedProfile,
      grade: {
        basic_wage: 10000,
        house_rent: 5000,
        medical: 1000,
        conveyance: 500,
        food: 1500,
      },
      attendance: [],
      overtime: [],
      paySlips: [lockedSlip],
    });
    const maySummary = summaries.find((s) => s.monthYear === '2025-05');
    assert.ok(maySummary);
    assert.equal(maySummary.isLocked, true);
    assert.equal(maySummary.savedSlip?.basic_salary, 12500);
    assert.equal(maySummary.savedSlip?.net_salary, 14688);
    assert.equal(maySummary.savedSlip?.company_name, 'Old Factory Ltd');

    const salaryPageSrc = readSource('src/pages/SalaryPage.tsx');
    assert.match(
      salaryPageSrc,
      /branchName:\s*!saved\.company_name \|\| saved\.company_name === companyName \? profile\.branch : ''/
    );
  });

  it('enforces honest ProfileSaveResult, serialized per-user write coordinator, and gender-specific retry', () => {
    const appCtx = readSource('src/context/AppContext.tsx');
    assert.match(
      appCtx,
      /updateProfile:\s*\(\s*patch: Partial<WorkerProfile>(?:,\s*options\?:\s*\{[\s\S]*?effectiveFrom\?: string[\s\S]*?\})?\s*\)\s*=>\s*Promise<ProfileSaveResult>/
    );
    assert.match(appCtx, /profileWriteCoordinatorRef = useRef\(createProfileWriteCoordinator\(\)\)/);
    assert.match(appCtx, /profileWriteCoordinatorRef\.current\.enqueue\(/);
    assert.match(appCtx, /persistProfileSnapshotToSupabase\(/);

    const queueSrc = readSource('src/utils/profilePersistenceQueue.ts');
    assert.match(queueSrc, /latestSeqByUser\.get\(userId\) !== seq/);
    assert.match(queueSrc, /\/gender\/i\.test\(profileError\.message\)/);
    assert.match(queueSrc, /status:\s*'cloud_failed'/);
    assert.match(queueSrc, /status:\s*'synced'/);

    const profilePage = readSource('src/pages/ProfilePage.tsx');
    assert.match(
      profilePage,
      /if \(result\.status === 'superseded' \|\| result\.status === 'session_changed'\) \{\s*return;\s*\}/
    );
    assert.match(profilePage, /if \(!result\.ok\) \{\s*toast\.error\(t\('profile\.saveFailedCloudError'\)\);\s*return;/);
    assert.match(profilePage, /workplaceSettingsVersions,/);
  });
});
