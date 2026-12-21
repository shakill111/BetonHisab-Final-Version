import { BLOOD_GROUPS } from '../data/rmgReference';
import type {
  AttendanceRecord,
  EmploymentCategory,
  LeaveRequest,
  OvertimeRecord,
  WageScheduleId,
  WorkerProfile,
} from '../types/rmg';
import { getTodayIsoDate, parseIsoDateParts } from './dateHelpers';
import { isGradeIdCompatibleWithCategory } from './wageExperienceHelpers';
import { normalizeEmploymentCategory, normalizeWageScheduleId } from './wageScheduleResolver';

export type ProfileSaveStatus =
  | 'synced'
  | 'local_only'
  | 'cloud_failed'
  | 'superseded'
  | 'session_changed';

export interface ProfileSaveResult {
  ok: boolean;
  status: ProfileSaveStatus;
  dbSynced: boolean;
  savedLocally: boolean;
  superseded?: boolean;
  sessionChanged?: boolean;
  errorMessage?: string;
}

export const MAX_REASONABLE_SALARY_BDT = 10_000_000;
export const MAX_REASONABLE_ALLOWANCE_BDT = 1_000_000;
export const MAX_REASONABLE_OT_RATE_BDT = 100_000;
export const MIN_WEIGHT_KG = 1;
export const MAX_WEIGHT_KG = 300;
export const MIN_VALID_DOB_YEAR = 1900;

export const ALLOWED_PHOTO_MIME_TYPES: ReadonlySet<string> = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

export function normalizeWhitespace(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

export function normalizeCompanyOrBranchName(value: string): string {
  return normalizeWhitespace(value);
}

export function areNamesDuplicate(a: string, b: string): boolean {
  return normalizeWhitespace(a).toLowerCase() === normalizeWhitespace(b).toLowerCase();
}

export function isSafeImageUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (/^https?:\/\//i.test(trimmed)) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=]+$/i.test(trimmed)) {
    return true;
  }
  return false;
}

export function isValidPhotoFileType(mimeType: string | null | undefined): boolean {
  if (!mimeType || typeof mimeType !== 'string') return false;
  return ALLOWED_PHOTO_MIME_TYPES.has(mimeType.trim().toLowerCase());
}

export function sanitizeNonNegativeNumber(val: unknown, fallback = 0): number {
  if (typeof val === 'number') {
    return Number.isFinite(val) && val >= 0 ? val : fallback;
  }
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val.trim());
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  }
  return fallback;
}

export function sanitizePositiveOrNull(val: unknown): number | null {
  if (typeof val === 'number') {
    return Number.isFinite(val) && val > 0 ? val : null;
  }
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val.trim());
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return null;
}

export function sanitizeNonNegativeOrNull(val: unknown): number | null {
  if (typeof val === 'number') {
    return Number.isFinite(val) && val >= 0 ? val : null;
  }
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val.trim());
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  }
  return null;
}

export type NumericParseErrorCode =
  | 'invalid_number'
  | 'negative_value'
  | 'exceeds_max'
  | 'must_be_positive';

export type NumericParseResult =
  | { ok: true; value: number | null }
  | { ok: false; code: NumericParseErrorCode };

export function parseNumericField(
  raw: string,
  options: {
    allowEmpty?: boolean;
    requirePositive?: boolean;
    max?: number;
    roundDecimals?: number;
  } = {}
): NumericParseResult {
  const { allowEmpty = true, requirePositive = false, max = MAX_REASONABLE_SALARY_BDT, roundDecimals = 2 } = options;
  const trimmed = raw.trim();
  if (trimmed === '') {
    return allowEmpty ? { ok: true, value: null } : { ok: false, code: 'invalid_number' };
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num)) {
    return { ok: false, code: 'invalid_number' };
  }
  if (num < 0) {
    return { ok: false, code: 'negative_value' };
  }
  if (requirePositive && num === 0) {
    return { ok: false, code: 'must_be_positive' };
  }
  if (num > max) {
    return { ok: false, code: 'exceeds_max' };
  }
  const factor = 10 ** roundDecimals;
  return { ok: true, value: Math.round(num * factor) / factor };
}

export function isValidIsoDate(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  const parts = parseIsoDateParts(trimmed);
  if (!parts) return false;
  const dt = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  return (
    dt.getUTCFullYear() === parts.year &&
    dt.getUTCMonth() === parts.month - 1 &&
    dt.getUTCDate() === parts.day
  );
}

export type DobValidationErrorCode = 'invalid_date' | 'future_date' | 'too_old';

export function validateDateOfBirth(
  raw: string | null | undefined,
  todayIso: string = getTodayIsoDate()
): { ok: true; value: string | null } | { ok: false; code: DobValidationErrorCode } {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    return { ok: true, value: null };
  }
  if (!isValidIsoDate(trimmed)) {
    return { ok: false, code: 'invalid_date' };
  }
  const parts = parseIsoDateParts(trimmed);
  if (!parts) {
    return { ok: false, code: 'invalid_date' };
  }
  if (parts.year < MIN_VALID_DOB_YEAR) {
    return { ok: false, code: 'too_old' };
  }
  if (trimmed > todayIso) {
    return { ok: false, code: 'future_date' };
  }
  return { ok: true, value: trimmed };
}

export type JoinDateErrorCode = 'required' | 'invalid_date' | 'future_date';
export type JoinDateWarningCode = 'join_date_after_history';

export function getEarliestHistoricalDate(params: {
  attendance: AttendanceRecord[];
  overtime: OvertimeRecord[];
  leaves: LeaveRequest[];
  userId?: string | null;
}): string | null {
  const { attendance, overtime, leaves, userId } = params;
  const normalizedUserId = typeof userId === 'string' ? userId.trim() : '';
  if (!normalizedUserId) {
    // Fail closed when strict owner scope cannot be verified.
    return null;
  }
  const matchesOwner = (recordUserId: string | undefined) => {
    return typeof recordUserId === 'string' && recordUserId.trim() === normalizedUserId;
  };
  let earliest: string | null = null;
  const consider = (dateStr: string | undefined) => {
    if (!dateStr || !isValidIsoDate(dateStr)) return;
    const clean = dateStr.trim();
    if (!earliest || clean < earliest) {
      earliest = clean;
    }
  };
  for (const a of attendance) {
    if (matchesOwner(a.user_id)) consider(a.date);
  }
  for (const o of overtime) {
    if (matchesOwner(o.user_id)) consider(o.date);
  }
  for (const l of leaves) {
    if (matchesOwner(l.user_id)) consider(l.start_date);
  }
  return earliest;
}

export function validateJoinDate(
  raw: string | null | undefined,
  options?: { todayIso?: string; earliestHistoryDate?: string | null }
): {
  ok: true;
  value: string;
  warningCode?: JoinDateWarningCode;
} | {
  ok: false;
  code: JoinDateErrorCode;
} {
  const todayIso = options?.todayIso ?? getTodayIsoDate();
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    return { ok: false, code: 'required' };
  }
  if (!isValidIsoDate(trimmed)) {
    return { ok: false, code: 'invalid_date' };
  }
  if (trimmed > todayIso) {
    return { ok: false, code: 'future_date' };
  }
  if (options?.earliestHistoryDate && isValidIsoDate(options.earliestHistoryDate)) {
    if (trimmed > options.earliestHistoryDate.trim()) {
      return {
        ok: true,
        value: trimmed,
        warningCode: 'join_date_after_history',
      };
    }
  }
  return { ok: true, value: trimmed };
}

export function validateEmergencyPhone(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.length < 7 || trimmed.length > 20) return false;
  return /^[0-9+\-\s()]+$/.test(trimmed);
}

export interface PersonalProfileValidationErrors {
  full_name?: 'required';
  blood_group?: 'invalid';
  weight?: NumericParseErrorCode | 'out_of_range';
  emergency_contact_phone?: 'invalid';
  date_of_birth?: DobValidationErrorCode;
}

export function validatePersonalProfileInput(input: {
  fullName: string;
  gender: WorkerProfile['gender'];
  bloodGroup: string;
  height: string;
  weight: string;
  address: string;
  emergencyName: string;
  emergencyPhone: string;
  dateOfBirth?: string;
  todayIso?: string;
}): {
  ok: boolean;
  errors: PersonalProfileValidationErrors;
  sanitized?: {
    full_name: string;
    gender: '' | 'male' | 'female';
    blood_group: '' | (typeof BLOOD_GROUPS)[number];
    height: string;
    weight: number | null;
    address: string;
    emergency_contact_name: string;
    emergency_contact_phone: string;
    date_of_birth?: string | null;
  };
} {
  const errors: PersonalProfileValidationErrors = {};
  const cleanName = normalizeWhitespace(input.fullName);
  if (!cleanName) {
    errors.full_name = 'required';
  }

  const cleanBlood = input.bloodGroup.trim();
  if (cleanBlood && !BLOOD_GROUPS.includes(cleanBlood as (typeof BLOOD_GROUPS)[number])) {
    errors.blood_group = 'invalid';
  }

  const weightRes = parseNumericField(input.weight, {
    allowEmpty: true,
    requirePositive: true,
    max: MAX_WEIGHT_KG,
    roundDecimals: 1,
  });
  let parsedWeight: number | null = null;
  if (!weightRes.ok) {
    errors.weight = weightRes.code === 'exceeds_max' ? 'out_of_range' : weightRes.code;
  } else if (weightRes.value !== null) {
    if (weightRes.value < MIN_WEIGHT_KG || weightRes.value > MAX_WEIGHT_KG) {
      errors.weight = 'out_of_range';
    } else {
      parsedWeight = weightRes.value;
    }
  }

  if (!validateEmergencyPhone(input.emergencyPhone)) {
    errors.emergency_contact_phone = 'invalid';
  }

  let parsedDob: string | null | undefined;
  if (input.dateOfBirth !== undefined) {
    const dobRes = validateDateOfBirth(input.dateOfBirth, input.todayIso);
    if (!dobRes.ok) {
      errors.date_of_birth = dobRes.code;
    } else {
      parsedDob = dobRes.value;
    }
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    errors: {},
    sanitized: {
      full_name: cleanName,
      gender: input.gender === 'male' || input.gender === 'female' ? input.gender : '',
      blood_group: cleanBlood as '' | (typeof BLOOD_GROUPS)[number],
      height: normalizeWhitespace(input.height),
      weight: parsedWeight,
      address: input.address.trim(),
      emergency_contact_name: normalizeWhitespace(input.emergencyName),
      emergency_contact_phone: input.emergencyPhone.trim(),
      ...(input.dateOfBirth !== undefined ? { date_of_birth: parsedDob ?? null } : {}),
    },
  };
}

export interface JobProfileValidationErrors {
  join_date?: JoinDateErrorCode;
  wage_schedule_id?: 'unknown';
  grade_id?: 'required' | 'incompatible';
  base_salary?: NumericParseErrorCode;
  contract_basic_wage?: NumericParseErrorCode | 'exceeds_gross';
  custom_ot_rate?: NumericParseErrorCode;
  dearness_allowance?: NumericParseErrorCode;
  snack_bill_rate?: NumericParseErrorCode;
  night_bill_rate?: NumericParseErrorCode;
  attendance_bonus?: NumericParseErrorCode;
  target_bonus?: NumericParseErrorCode;
  festival_bonus?: NumericParseErrorCode;
}

export function validateJobProfileInput(input: {
  workerId: string;
  joinDate: string;
  companyId: string;
  branch: string;
  wageScheduleId: string;
  employmentCategory: EmploymentCategory;
  gradeId: string;
  designation: string;
  baseSalary: string;
  contractBasicWage: string;
  customOtRate: string;
  dearnessAllowance: string;
  snackBillRate: string;
  nightBillRate: string;
  attendanceBonus: string;
  targetBonus: string;
  festivalBonus: string;
  allowFestivalBonusEdit?: boolean;
  todayIso?: string;
  earliestHistoryDate?: string | null;
}): {
  ok: boolean;
  errors: JobProfileValidationErrors;
  warnings: JoinDateWarningCode[];
  sanitized?: {
    worker_id: string;
    join_date: string;
    company_id: string | null;
    branch: string;
    wage_schedule_id: WageScheduleId;
    employment_category: EmploymentCategory;
    grade_id: string | null;
    designation: string;
    base_salary: number;
    contract_basic_wage: number | null;
    custom_ot_rate: number | null;
    dearness_allowance: number;
    snack_bill_rate: number;
    night_bill_rate: number;
    attendance_bonus: number;
    target_bonus: number;
    festival_bonus?: number;
  };
} {
  const errors: JobProfileValidationErrors = {};
  const warnings: JoinDateWarningCode[] = [];

  const category = normalizeEmploymentCategory(input.employmentCategory);
  const scheduleId = normalizeWageScheduleId(input.wageScheduleId);
  if (!scheduleId) {
    errors.wage_schedule_id = 'unknown';
  }

  const joinRes = validateJoinDate(input.joinDate, {
    todayIso: input.todayIso,
    earliestHistoryDate: input.earliestHistoryDate,
  });
  if (!joinRes.ok) {
    errors.join_date = joinRes.code;
  } else if (joinRes.warningCode) {
    warnings.push(joinRes.warningCode);
  }

  const cleanGradeId = input.gradeId.trim();
  if (category === 'worker' && !cleanGradeId) {
    errors.grade_id = 'required';
  } else if (
    scheduleId &&
    cleanGradeId &&
    !isGradeIdCompatibleWithCategory(cleanGradeId, category, scheduleId)
  ) {
    errors.grade_id = 'incompatible';
  }

  const baseRes = parseNumericField(input.baseSalary, {
    allowEmpty: false,
    requirePositive: false,
    max: MAX_REASONABLE_SALARY_BDT,
  });
  if (!baseRes.ok) {
    errors.base_salary = baseRes.code;
  }

  let parsedContractBasic: number | null = null;
  if (category === 'employee') {
    const basicRes = parseNumericField(input.contractBasicWage, {
      allowEmpty: true,
      requirePositive: true,
      max: MAX_REASONABLE_SALARY_BDT,
    });
    if (!basicRes.ok) {
      errors.contract_basic_wage = basicRes.code;
    } else if (basicRes.value !== null) {
      if (baseRes.ok && baseRes.value !== null && baseRes.value > 0 && basicRes.value > baseRes.value) {
        errors.contract_basic_wage = 'exceeds_gross';
      } else {
        parsedContractBasic = basicRes.value;
      }
    }
  }

  const otRes = parseNumericField(input.customOtRate, {
    allowEmpty: true,
    requirePositive: true,
    max: MAX_REASONABLE_OT_RATE_BDT,
  });
  if (!otRes.ok) {
    errors.custom_ot_rate = otRes.code;
  }

  const daRes = parseNumericField(input.dearnessAllowance, {
    allowEmpty: true,
    max: MAX_REASONABLE_ALLOWANCE_BDT,
  });
  if (!daRes.ok) {
    errors.dearness_allowance = daRes.code;
  }

  const snackRes = parseNumericField(input.snackBillRate, {
    allowEmpty: true,
    max: MAX_REASONABLE_ALLOWANCE_BDT,
  });
  if (!snackRes.ok) {
    errors.snack_bill_rate = snackRes.code;
  }

  const nightRes = parseNumericField(input.nightBillRate, {
    allowEmpty: true,
    max: MAX_REASONABLE_ALLOWANCE_BDT,
  });
  if (!nightRes.ok) {
    errors.night_bill_rate = nightRes.code;
  }

  const attRes = parseNumericField(input.attendanceBonus, {
    allowEmpty: true,
    max: MAX_REASONABLE_ALLOWANCE_BDT,
  });
  if (!attRes.ok) {
    errors.attendance_bonus = attRes.code;
  }

  const targetRes = parseNumericField(input.targetBonus, {
    allowEmpty: true,
    max: MAX_REASONABLE_ALLOWANCE_BDT,
  });
  if (!targetRes.ok) {
    errors.target_bonus = targetRes.code;
  }

  let parsedFestivalBonus: number | undefined;
  if (input.allowFestivalBonusEdit) {
    const festRes = parseNumericField(input.festivalBonus, {
      allowEmpty: true,
      max: MAX_REASONABLE_SALARY_BDT,
    });
    if (!festRes.ok) {
      errors.festival_bonus = festRes.code;
    } else {
      parsedFestivalBonus = festRes.value ?? 0;
    }
  }

  if (Object.keys(errors).length > 0 || !joinRes.ok || !scheduleId || !baseRes.ok || !otRes.ok || !daRes.ok || !snackRes.ok || !nightRes.ok || !attRes.ok || !targetRes.ok) {
    return { ok: false, errors, warnings };
  }

  return {
    ok: true,
    errors: {},
    warnings,
    sanitized: {
      worker_id: normalizeWhitespace(input.workerId),
      join_date: joinRes.value,
      company_id: input.companyId.trim() || null,
      branch: normalizeCompanyOrBranchName(input.branch),
      wage_schedule_id: scheduleId,
      employment_category: category,
      grade_id: cleanGradeId || null,
      designation: normalizeWhitespace(input.designation),
      base_salary: baseRes.value ?? 0,
      contract_basic_wage: parsedContractBasic,
      custom_ot_rate: otRes.value,
      dearness_allowance: daRes.value ?? 0,
      snack_bill_rate: snackRes.value ?? 0,
      night_bill_rate: nightRes.value ?? 0,
      attendance_bonus: attRes.value ?? 0,
      target_bonus: targetRes.value ?? 0,
      ...(input.allowFestivalBonusEdit ? { festival_bonus: parsedFestivalBonus ?? 0 } : {}),
    },
  };
}
