import { INITIAL_COMPANIES, OFFICIAL_2023_GRADES, getDefaultDesignationIdForGrade } from '../data/rmgReference';
import type { EmploymentCategory, Gender, WageScheduleId, WorkerProfile } from '../types/rmg';
import { DEFAULT_NIGHT_BILL_BDT, DEFAULT_SNACK_BILL_BDT } from './calculations';
import { getTodayIsoDate, parseIsoDateParts } from './dateHelpers';
import {
  isSafeImageUrl,
  isValidIsoDate,
  normalizeWhitespace,
  sanitizeNonNegativeNumber,
  sanitizeNonNegativeOrNull,
  sanitizePositiveOrNull,
} from './profileValidation';
import {
  DEFAULT_LEGAL_WAGE_SCHEDULE_ID,
  normalizeEmploymentCategory,
  normalizeWageScheduleId,
} from './wageScheduleResolver';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const WORKER_PROFILE_ALLOWED_KEYS: ReadonlySet<string> = new Set<keyof WorkerProfile>([
  'id',
  'full_name',
  'company_id',
  'custom_company_name',
  'branch',
  'worker_id',
  'join_date',
  'date_of_birth',
  'wage_schedule_id',
  'employment_category',
  'grade_id',
  'designation',
  'gender',
  'blood_group',
  'height',
  'weight',
  'address',
  'base_salary',
  'contract_basic_wage',
  'custom_ot_rate',
  'dearness_allowance',
  'snack_bill_rate',
  'night_bill_rate',
  'attendance_bonus',
  'target_bonus',
  'festival_bonus',
  'emergency_contact_name',
  'emergency_contact_phone',
  'photo_url',
]);

export function isUuid(value: string | null | undefined): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

export interface ProfileMetaSnapshot {
  completed: boolean;
  updated_at_ms?: number;
  db_synced?: boolean;
  full_name: string;
  company_id: string | null;
  custom_company_name?: string;
  branch: string;
  worker_id: string;
  join_date: string;
  wage_schedule_id: WageScheduleId;
  employment_category?: EmploymentCategory;
  grade_id: string | null;
  designation?: string;
  gender?: Gender | '';
  blood_group?: WorkerProfile['blood_group'];
  height?: string;
  weight?: number | null;
  address?: string;
  base_salary: number;
  contract_basic_wage?: number | null;
  custom_ot_rate: number | null;
  dearness_allowance?: number;
  snack_bill_rate?: number;
  night_bill_rate?: number;
  attendance_bonus: number;
  target_bonus: number;
  festival_bonus: number;
  emergency_contact_name?: string;
  emergency_contact_phone?: string;
}

export function createBlankProfile(userId: string): WorkerProfile {
  const defaultGrade = OFFICIAL_2023_GRADES[3] ?? OFFICIAL_2023_GRADES[0];
  return {
    id: userId,
    full_name: '',
    company_id: INITIAL_COMPANIES[0]?.id ?? null,
    custom_company_name: '',
    branch: INITIAL_COMPANIES[0]?.branches[0] ?? '',
    worker_id: '',
    join_date: getTodayIsoDate(),
    wage_schedule_id: DEFAULT_LEGAL_WAGE_SCHEDULE_ID,
    employment_category: 'worker',
    grade_id: defaultGrade.id,
    designation: getDefaultDesignationIdForGrade(defaultGrade.id),
    gender: '',
    blood_group: '',
    height: '',
    weight: null,
    address: '',
    base_salary:
      defaultGrade.basic_wage +
      defaultGrade.house_rent +
      defaultGrade.medical +
      defaultGrade.conveyance +
      defaultGrade.food,
    contract_basic_wage: null,
    custom_ot_rate: null,
    dearness_allowance: 0,
    snack_bill_rate: DEFAULT_SNACK_BILL_BDT,
    night_bill_rate: DEFAULT_NIGHT_BILL_BDT,
    attendance_bonus: 300,
    target_bonus: 0,
    festival_bonus: 0,
    emergency_contact_name: '',
    emergency_contact_phone: '',
  };
}

export function extractProfileMeta(
  prof: WorkerProfile,
  completed = true,
  options?: { updatedAtMs?: number; dbSynced?: boolean }
): ProfileMetaSnapshot {
  return {
    completed,
    updated_at_ms: options?.updatedAtMs ?? Date.now(),
    db_synced: options?.dbSynced ?? true,
    full_name: normalizeWhitespace(prof.full_name ?? ''),
    company_id: prof.company_id,
    custom_company_name: prof.custom_company_name ?? '',
    branch: prof.branch ?? '',
    worker_id: prof.worker_id ?? '',
    join_date: isValidIsoDate(prof.join_date) ? prof.join_date.trim() : getTodayIsoDate(),
    wage_schedule_id: normalizeWageScheduleId(prof.wage_schedule_id) ?? DEFAULT_LEGAL_WAGE_SCHEDULE_ID,
    employment_category: normalizeEmploymentCategory(prof.employment_category),
    grade_id: prof.grade_id,
    designation: prof.designation,
    gender: prof.gender,
    blood_group: prof.blood_group,
    height: prof.height,
    weight: sanitizePositiveOrNull(prof.weight),
    address: prof.address,
    base_salary: sanitizeNonNegativeNumber(prof.base_salary, 0),
    contract_basic_wage: sanitizePositiveOrNull(prof.contract_basic_wage),
    custom_ot_rate: sanitizePositiveOrNull(prof.custom_ot_rate),
    dearness_allowance: sanitizeNonNegativeNumber(prof.dearness_allowance, 0),
    snack_bill_rate: sanitizeNonNegativeNumber(prof.snack_bill_rate, DEFAULT_SNACK_BILL_BDT),
    night_bill_rate: sanitizeNonNegativeNumber(prof.night_bill_rate, DEFAULT_NIGHT_BILL_BDT),
    attendance_bonus: sanitizeNonNegativeNumber(prof.attendance_bonus, 0),
    target_bonus: sanitizeNonNegativeNumber(prof.target_bonus, 0),
    festival_bonus: sanitizeNonNegativeNumber(prof.festival_bonus, 0),
    emergency_contact_name: prof.emergency_contact_name,
    emergency_contact_phone: prof.emergency_contact_phone,
  };
}

export function buildSupabaseProfilePayload(prof: WorkerProfile) {
  const normalizedCategory = normalizeEmploymentCategory(prof.employment_category);
  const cleanPhotoUrl = isSafeImageUrl(prof.photo_url) ? (prof.photo_url ?? '').trim() : '';
  return {
    id: prof.id,
    full_name: normalizeWhitespace(prof.full_name ?? '') || 'Worker',
    company_id: isUuid(prof.company_id) ? prof.company_id : null,
    company_code: prof.company_id ?? '',
    branch: normalizeWhitespace(prof.branch ?? ''),
    worker_id: normalizeWhitespace(prof.worker_id ?? ''),
    join_date: isValidIsoDate(prof.join_date) ? prof.join_date.trim() : getTodayIsoDate(),
    wage_schedule_id: normalizeWageScheduleId(prof.wage_schedule_id) ?? DEFAULT_LEGAL_WAGE_SCHEDULE_ID,
    employment_category: normalizedCategory,
    grade_id: isUuid(prof.grade_id) ? prof.grade_id : null,
    grade_code: prof.grade_id ?? (normalizedCategory === 'employee' ? '' : 'grade-4'),
    designation:
      prof.designation ??
      (normalizedCategory === 'employee' ? '' : getDefaultDesignationIdForGrade(prof.grade_id)),
    gender: prof.gender === 'male' || prof.gender === 'female' ? prof.gender : '',
    blood_group: prof.blood_group ?? '',
    height: normalizeWhitespace(prof.height ?? ''),
    weight: sanitizePositiveOrNull(prof.weight),
    address: (prof.address ?? '').trim(),
    base_salary: sanitizeNonNegativeNumber(prof.base_salary, 0),
    custom_ot_rate: sanitizePositiveOrNull(prof.custom_ot_rate),
    dearness_allowance: sanitizeNonNegativeNumber(prof.dearness_allowance, 0),
    snack_bill_rate: sanitizeNonNegativeNumber(prof.snack_bill_rate, DEFAULT_SNACK_BILL_BDT),
    night_bill_rate: sanitizeNonNegativeNumber(prof.night_bill_rate, DEFAULT_NIGHT_BILL_BDT),
    attendance_bonus: sanitizeNonNegativeNumber(prof.attendance_bonus, 0),
    target_bonus: sanitizeNonNegativeNumber(prof.target_bonus, 0),
    festival_bonus: sanitizeNonNegativeNumber(prof.festival_bonus, 0),
    emergency_contact_name: normalizeWhitespace(prof.emergency_contact_name ?? ''),
    emergency_contact_phone: (prof.emergency_contact_phone ?? '').trim(),
    photo_url: cleanPhotoUrl,
  };
}

export function normalizeGender(val: unknown): Gender | '' {
  return val === 'male' || val === 'female' ? val : '';
}

export function parseProfileMeta(userMetadata: unknown): Partial<ProfileMetaSnapshot> | undefined {
  if (!userMetadata || typeof userMetadata !== 'object') return undefined;
  const metaRecord = userMetadata as Record<string, unknown>;
  const raw = metaRecord.sm_profile_meta;
  const topLevelGender = normalizeGender(metaRecord.gender);

  if (raw && typeof raw === 'object') {
    const parsed = raw as Partial<ProfileMetaSnapshot>;
    if (!normalizeGender(parsed.gender) && topLevelGender) {
      return { ...parsed, gender: topLevelGender };
    }
    return parsed;
  }

  if (topLevelGender) {
    return { gender: topLevelGender };
  }

  return undefined;
}

function isValidIsoDateString(val: unknown): val is string {
  return typeof val === 'string' && parseIsoDateParts(val) !== null;
}

/**
 * Merges blank defaults, local profile cache, auth metadata snapshot, and database profile row.
 * When `preferLocalOrMeta` is true (or `meta.db_synced === false`, meaning a profile DB upsert failed or
 * is still pending sync), local/metadata edits take priority over potentially stale `dbProfile` rows
 * so user changes like `join_date` never snap back to an older database default.
 */
export function mergeHydratedProfile(params: {
  uid: string;
  dbProfile: Record<string, unknown> | null;
  meta: Partial<ProfileMetaSnapshot> | undefined;
  localProfile: WorkerProfile | null;
  preferLocalOrMeta?: boolean;
}): WorkerProfile {
  const blank = createBlankProfile(params.uid);
  const local = params.localProfile;
  const meta = params.meta;
  const db = params.dbProfile as (Partial<WorkerProfile> & {
    company_code?: string;
    grade_code?: string;
  }) | null;

  const dbIsStaleOrUnsynced = Boolean(params.preferLocalOrMeta || meta?.db_synced === false);

  const orderedLayers: Array<Record<string, unknown> | null | undefined> = dbIsStaleOrUnsynced
    ? [
        blank as unknown as Record<string, unknown>,
        db as unknown as Record<string, unknown> | null,
        meta as unknown as Record<string, unknown> | undefined,
        local as unknown as Record<string, unknown> | null,
      ]
    : [
        blank as unknown as Record<string, unknown>,
        local as unknown as Record<string, unknown> | null,
        meta as unknown as Record<string, unknown> | undefined,
        db as unknown as Record<string, unknown> | null,
      ];

  const merged: WorkerProfile = { ...blank };
  for (const layer of orderedLayers) {
    if (!layer) continue;
    for (const [k, v] of Object.entries(layer)) {
      if (v !== undefined && WORKER_PROFILE_ALLOWED_KEYS.has(k)) {
        (merged as unknown as Record<string, unknown>)[k] = v;
      }
    }
  }

  const pickOrderedNumeric = (
    key: keyof WorkerProfile,
    sanitizer: (val: unknown) => number | null,
    fallback: number | null
  ): number | null => {
    const layers = dbIsStaleOrUnsynced ? [local, meta, db] : [db, meta, local];
    for (const layer of layers) {
      if (!layer || !(key in layer)) continue;
      const raw = (layer as Record<string, unknown>)[key];
      if (raw === undefined) continue;
      if (raw === null) return null;
      const sanitized = sanitizer(raw);
      if (sanitized !== null) return sanitized;
    }
    return fallback;
  };

  const resolvedBaseSalary =
    pickOrderedNumeric('base_salary', (v) => sanitizeNonNegativeOrNull(v), blank.base_salary) ??
    blank.base_salary;
  const resolvedDearnessAllowance =
    pickOrderedNumeric('dearness_allowance', (v) => sanitizeNonNegativeOrNull(v), 0) ?? 0;
  const resolvedSnackBillRate =
    pickOrderedNumeric(
      'snack_bill_rate',
      (v) => sanitizeNonNegativeOrNull(v),
      DEFAULT_SNACK_BILL_BDT
    ) ?? DEFAULT_SNACK_BILL_BDT;
  const resolvedNightBillRate =
    pickOrderedNumeric(
      'night_bill_rate',
      (v) => sanitizeNonNegativeOrNull(v),
      DEFAULT_NIGHT_BILL_BDT
    ) ?? DEFAULT_NIGHT_BILL_BDT;
  const resolvedAttendanceBonus =
    pickOrderedNumeric(
      'attendance_bonus',
      (v) => sanitizeNonNegativeOrNull(v),
      blank.attendance_bonus
    ) ?? blank.attendance_bonus;
  const resolvedTargetBonus =
    pickOrderedNumeric('target_bonus', (v) => sanitizeNonNegativeOrNull(v), 0) ?? 0;
  const resolvedFestivalBonus =
    pickOrderedNumeric('festival_bonus', (v) => sanitizeNonNegativeOrNull(v), 0) ?? 0;
  const resolvedCustomOtRate = pickOrderedNumeric('custom_ot_rate', sanitizePositiveOrNull, null);
  const resolvedWeight = pickOrderedNumeric('weight', sanitizePositiveOrNull, null);

  const dbPhotoRaw = db && 'photo_url' in db ? db.photo_url : undefined;
  const localPhotoRaw = local && 'photo_url' in local ? local.photo_url : undefined;
  const resolvedPhotoUrl: string | undefined = dbIsStaleOrUnsynced
    ? (typeof localPhotoRaw === 'string' && isSafeImageUrl(localPhotoRaw)
        ? localPhotoRaw.trim()
        : typeof dbPhotoRaw === 'string' && isSafeImageUrl(dbPhotoRaw)
          ? dbPhotoRaw.trim()
          : undefined)
    : dbPhotoRaw === undefined
      ? (typeof localPhotoRaw === 'string' && isSafeImageUrl(localPhotoRaw)
          ? localPhotoRaw.trim()
          : undefined)
      : typeof dbPhotoRaw === 'string' && isSafeImageUrl(dbPhotoRaw)
        ? dbPhotoRaw.trim()
        : '';

  const resolvedGradeId = dbIsStaleOrUnsynced
    ? (typeof local?.grade_id === 'string' && local.grade_id) ||
      (typeof meta?.grade_id === 'string' && meta.grade_id) ||
      (typeof db?.grade_code === 'string' && db.grade_code) ||
      (typeof db?.grade_id === 'string' && db.grade_id) ||
      blank.grade_id
    : (typeof db?.grade_code === 'string' && db.grade_code) ||
      (typeof meta?.grade_id === 'string' && meta.grade_id) ||
      (typeof local?.grade_id === 'string' && local.grade_id) ||
      (typeof db?.grade_id === 'string' && db.grade_id) ||
      blank.grade_id;

  const dbCompanyId =
    (typeof db?.company_id === 'string' && db.company_id) ||
    (typeof db?.company_code === 'string' && db.company_code) ||
    undefined;
  const metaCompanyId = meta && 'company_id' in meta ? meta.company_id : undefined;
  const localCompanyId = local && 'company_id' in local ? local.company_id : undefined;

  const resolvedCompanyId = dbIsStaleOrUnsynced
    ? localCompanyId !== undefined
      ? localCompanyId
      : metaCompanyId !== undefined
        ? metaCompanyId
        : dbCompanyId !== undefined
          ? dbCompanyId
          : blank.company_id
    : dbCompanyId !== undefined
      ? dbCompanyId
      : metaCompanyId !== undefined
        ? metaCompanyId
        : localCompanyId !== undefined
          ? localCompanyId
          : blank.company_id;

  const resolvedJoinDate = dbIsStaleOrUnsynced
    ? (isValidIsoDateString(local?.join_date) && local.join_date) ||
      (isValidIsoDateString(meta?.join_date) && meta.join_date) ||
      (isValidIsoDateString(db?.join_date) && db.join_date) ||
      blank.join_date
    : (isValidIsoDateString(db?.join_date) && db.join_date) ||
      (isValidIsoDateString(meta?.join_date) && meta.join_date) ||
      (isValidIsoDateString(local?.join_date) && local.join_date) ||
      blank.join_date;

  const resolvedDesignation = dbIsStaleOrUnsynced
    ? local?.designation ||
      meta?.designation ||
      (typeof db?.designation === 'string' && db.designation) ||
      getDefaultDesignationIdForGrade(resolvedGradeId ?? undefined)
    : (typeof db?.designation === 'string' && db.designation) ||
      meta?.designation ||
      local?.designation ||
      getDefaultDesignationIdForGrade(resolvedGradeId ?? undefined);

  const resolvedGender: Gender | '' = dbIsStaleOrUnsynced
    ? normalizeGender(local?.gender) ||
      normalizeGender(meta?.gender) ||
      normalizeGender(db?.gender) ||
      ''
    : normalizeGender(db?.gender) ||
      normalizeGender(meta?.gender) ||
      normalizeGender(local?.gender) ||
      '';

  const resolvedCustomCompanyName = dbIsStaleOrUnsynced
    ? (typeof local?.custom_company_name === 'string' && local.custom_company_name) ||
      (typeof meta?.custom_company_name === 'string' && meta.custom_company_name) ||
      ''
    : (typeof meta?.custom_company_name === 'string' && meta.custom_company_name) ||
      (typeof local?.custom_company_name === 'string' && local.custom_company_name) ||
      '';

  const dbScheduleId = normalizeWageScheduleId((db as Record<string, unknown> | null)?.wage_schedule_id);
  const metaScheduleId = normalizeWageScheduleId(meta?.wage_schedule_id);
  const localScheduleId = normalizeWageScheduleId(local?.wage_schedule_id);
  const resolvedWageScheduleId: WageScheduleId = dbIsStaleOrUnsynced
    ? localScheduleId ?? metaScheduleId ?? dbScheduleId ?? DEFAULT_LEGAL_WAGE_SCHEDULE_ID
    : dbScheduleId ?? metaScheduleId ?? localScheduleId ?? DEFAULT_LEGAL_WAGE_SCHEDULE_ID;

  const dbCategory = (db as Record<string, unknown> | null)?.employment_category;
  const resolvedEmploymentCategory: EmploymentCategory = dbIsStaleOrUnsynced
    ? normalizeEmploymentCategory(local?.employment_category ?? meta?.employment_category ?? dbCategory)
    : normalizeEmploymentCategory(dbCategory ?? meta?.employment_category ?? local?.employment_category);

  const nonEmptyOrNull = (val: unknown): string | null =>
    typeof val === 'string' && val.trim() ? val.trim() : null;

  const resolvedGradeIdForCategory: string | null =
    resolvedEmploymentCategory === 'employee'
      ? dbIsStaleOrUnsynced
        ? nonEmptyOrNull(local?.grade_id) ??
          nonEmptyOrNull(meta?.grade_id) ??
          nonEmptyOrNull(db?.grade_code) ??
          nonEmptyOrNull(db?.grade_id) ??
          null
        : (typeof db?.grade_code === 'string' && db.grade_code === ''
            ? null
            : nonEmptyOrNull(db?.grade_code)) ??
          nonEmptyOrNull(meta?.grade_id) ??
          nonEmptyOrNull(local?.grade_id) ??
          nonEmptyOrNull(db?.grade_id) ??
          null
      : resolvedGradeId ?? null;

  const resolvedDesignationForCategory: string =
    resolvedEmploymentCategory === 'employee'
      ? (dbIsStaleOrUnsynced
          ? local?.designation || meta?.designation || (typeof db?.designation === 'string' ? db.designation : '')
          : (typeof db?.designation === 'string' ? db.designation : '') ||
            meta?.designation ||
            local?.designation ||
            '')
      : resolvedDesignation;

  const resolvedContractBasicWage: number | null = dbIsStaleOrUnsynced
    ? (local && 'contract_basic_wage' in local
        ? sanitizePositiveOrNull(local.contract_basic_wage)
        : meta && 'contract_basic_wage' in meta
          ? sanitizePositiveOrNull(meta.contract_basic_wage)
          : sanitizePositiveOrNull(db?.contract_basic_wage))
    : (meta && 'contract_basic_wage' in meta
        ? sanitizePositiveOrNull(meta.contract_basic_wage)
        : local && 'contract_basic_wage' in local
          ? sanitizePositiveOrNull(local.contract_basic_wage)
          : sanitizePositiveOrNull(db?.contract_basic_wage));

  const resolvedDob =
    local && 'date_of_birth' in local ? local.date_of_birth : undefined;

  return {
    ...merged,
    id: params.uid,
    company_id: resolvedCompanyId ?? null,
    custom_company_name: resolvedCustomCompanyName,
    grade_id: resolvedGradeIdForCategory,
    join_date: resolvedJoinDate,
    wage_schedule_id: resolvedWageScheduleId,
    employment_category: resolvedEmploymentCategory,
    designation: resolvedDesignationForCategory,
    gender: resolvedGender,
    weight: resolvedWeight,
    base_salary: resolvedBaseSalary,
    contract_basic_wage: resolvedContractBasicWage,
    custom_ot_rate: resolvedCustomOtRate,
    dearness_allowance: resolvedDearnessAllowance,
    snack_bill_rate: resolvedSnackBillRate,
    night_bill_rate: resolvedNightBillRate,
    attendance_bonus: resolvedAttendanceBonus,
    target_bonus: resolvedTargetBonus,
    festival_bonus: resolvedFestivalBonus,
    ...(resolvedPhotoUrl !== undefined ? { photo_url: resolvedPhotoUrl } : {}),
    ...(resolvedDob !== undefined ? { date_of_birth: resolvedDob } : {}),
  };
}
