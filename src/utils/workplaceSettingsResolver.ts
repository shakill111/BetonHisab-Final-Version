import type {
  ConfigProvenance,
  OvertimeRecord,
  PaySlip,
  WageGrade,
  WageScheduleId,
  WorkerProfile,
  WorkplaceAllowanceRule,
  WorkplaceBreakInterval,
  WorkplaceCompensationConfig,
  WorkplaceSettingsVersion,
} from '../types/rmg';
import { compareIsoDates, parseIsoDateParts } from './dateHelpers';

export const WORKPLACE_SETTINGS_STORAGE_PREFIX = 'betonhisab_workplace_settings_v1_';
export const WORKPLACE_SETTINGS_DOB_PREFIX = 'betonhisab_user_dob_v1_';

export type ShiftDataStatus = 'configured' | 'insufficient_data';

export interface ResolvedWorkplaceSettings {
  referenceDate: string;
  activeVersion: WorkplaceSettingsVersion | null;
  hasVersionedMatch: boolean;
  shiftDataStatus: ShiftDataStatus;
  shiftStart: string | null;
  shiftEnd: string | null;
  normalDailyWorkingHours: number | null;
  breakDurationMinutes: number | null;
  breakIntervals: WorkplaceBreakInterval[];
  isBreakPaid: boolean | null;
  weeklyOffDay: number;
  shiftProvenance: ConfigProvenance;
  snackBillAmount: number | null;
  snackBillProvenance: ConfigProvenance;
  snackTriggerCondition: string;
  nightBillAmount: number | null;
  nightBillProvenance: ConfigProvenance;
  nightTriggerCondition: string;
  compensation: WorkplaceCompensationConfig;
  hasOverlappingMatch?: boolean;
  overlappingVersionIds?: string[];
  warnings: string[];
}

function isValidIso(dateStr: string | null | undefined): dateStr is string {
  if (!dateStr || typeof dateStr !== 'string') return false;
  return parseIsoDateParts(dateStr) !== null;
}

function isValidTime(timeStr: string | null | undefined): timeStr is string {
  if (!timeStr || typeof timeStr !== 'string') return false;
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(timeStr.trim());
}

function nonNegFiniteOrNull(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100) / 100;
}

function posFiniteOrNull(value: unknown): number | null {
  const n = nonNegFiniteOrNull(value);
  return n !== null && n > 0 ? n : null;
}

function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function shiftIsoDateMinusOneDay(isoDate: string): string | null {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) return null;
  const dt = new Date(Date.UTC(parts.year, parts.month - 1, parts.day - 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

export function getWorkplaceSettingsStorageKey(userId: string): string {
  return `${WORKPLACE_SETTINGS_STORAGE_PREFIX}${userId || 'guest'}`;
}

export function getUserDobStorageKey(userId: string): string {
  return `${WORKPLACE_SETTINGS_DOB_PREFIX}${userId || 'guest'}`;
}

export function createDefaultCompensationConfig(): WorkplaceCompensationConfig {
  return {
    wage_basis: 'unverified',
    wage_basis_provenance: 'unverified',
    basic_component: null,
    basic_provenance: 'unverified',
    da_component: null,
    da_provenance: 'unverified',
    adhoc_interim_allowance: null,
    adhoc_interim_label: '',
    adhoc_interim_provenance: 'unverified',
    source_note: '',
    verification_status: 'unverified',
  };
}

export function createDefaultAllowanceRule(): WorkplaceAllowanceRule {
  return {
    snack_bill_amount: null,
    snack_bill_provenance: 'unverified',
    snack_trigger_condition: '',
    night_bill_amount: null,
    night_bill_provenance: 'unverified',
    night_trigger_condition: '',
  };
}

export function createBlankWorkplaceSettingsVersion(params: {
  id?: string;
  effectiveFrom: string;
  weeklyOffDay?: number;
}): WorkplaceSettingsVersion {
  const safeWeeklyOff =
    Number.isInteger(params.weeklyOffDay) &&
    (params.weeklyOffDay as number) >= 0 &&
    (params.weeklyOffDay as number) <= 6
      ? (params.weeklyOffDay as number)
      : 5;

  return {
    id: params.id ?? `wps-${Date.now()}`,
    effective_from: params.effectiveFrom,
    effective_to: null,
    shift_start: null,
    shift_end: null,
    normal_daily_working_hours: null,
    break_duration_minutes: null,
    break_intervals: [],
    is_break_paid: null,
    weekly_off_day: safeWeeklyOff,
    shift_provenance: 'unverified',
    allowances: createDefaultAllowanceRule(),
    compensation: createDefaultCompensationConfig(),
    updated_at: new Date().toISOString(),
  };
}

/**
 * Safely sanitizes a raw WorkplaceSettingsVersion parsed from storage without mutating or deleting valid fields.
 */
export function normalizeWorkplaceSettingsVersion(raw: unknown): WorkplaceSettingsVersion | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : '';
  const effFrom = typeof r.effective_from === 'string' ? r.effective_from.trim() : '';
  if (!id || !isValidIso(effFrom)) return null;

  const effToRaw = typeof r.effective_to === 'string' ? r.effective_to.trim() : '';
  const effTo = effToRaw && isValidIso(effToRaw) ? effToRaw : null;

  const rawBreaks = Array.isArray(r.break_intervals) ? r.break_intervals : [];
  const breakIntervals: WorkplaceBreakInterval[] = [];
  for (const b of rawBreaks) {
    if (!b || typeof b !== 'object') continue;
    const br = b as Record<string, unknown>;
    const start = isValidTime(br.start_time as string) ? (br.start_time as string) : '';
    const end = isValidTime(br.end_time as string) ? (br.end_time as string) : '';
    const dur = nonNegFiniteOrNull(br.duration_minutes);
    if (start && end && dur !== null) {
      breakIntervals.push({
        id: typeof br.id === 'string' && br.id ? br.id : `brk-${breakIntervals.length + 1}`,
        start_time: start,
        end_time: end,
        duration_minutes: Math.round(dur),
        is_paid: Boolean(br.is_paid),
      });
    }
  }

  const validProv = (v: unknown): ConfigProvenance =>
    v === 'user_entered' || v === 'verified_source' || v === 'system_default' || v === 'unverified'
      ? v
      : 'unverified';

  const rawAllow = (r.allowances && typeof r.allowances === 'object'
    ? r.allowances
    : {}) as Record<string, unknown>;
  const rawComp = (r.compensation && typeof r.compensation === 'object'
    ? r.compensation
    : {}) as Record<string, unknown>;

  const weeklyOff =
    typeof r.weekly_off_day === 'number' &&
    Number.isInteger(r.weekly_off_day) &&
    r.weekly_off_day >= 0 &&
    r.weekly_off_day <= 6
      ? r.weekly_off_day
      : 5;

  const wageBasis =
    rawComp.wage_basis === 'statutory_schedule' ||
    rawComp.wage_basis === 'contractual' ||
    rawComp.wage_basis === 'unverified'
      ? rawComp.wage_basis
      : 'unverified';

  const validSchedule = (v: unknown): WageScheduleId | null =>
    v === 'rmg-2023' || v === 'rmg-2026' ? v : null;

  return {
    id,
    ...(typeof r.user_id === 'string' && r.user_id.trim() ? { user_id: r.user_id.trim() } : {}),
    effective_from: effFrom,
    effective_to: effTo,
    shift_start: isValidTime(r.shift_start as string) ? (r.shift_start as string) : null,
    shift_end: isValidTime(r.shift_end as string) ? (r.shift_end as string) : null,
    normal_daily_working_hours: nonNegFiniteOrNull(r.normal_daily_working_hours),
    break_duration_minutes:
      nonNegFiniteOrNull(r.break_duration_minutes) !== null
        ? Math.round(nonNegFiniteOrNull(r.break_duration_minutes) as number)
        : null,
    break_intervals: breakIntervals,
    is_break_paid: typeof r.is_break_paid === 'boolean' ? r.is_break_paid : null,
    weekly_off_day: weeklyOff,
    shift_provenance: validProv(r.shift_provenance),
    allowances: {
      snack_bill_amount: nonNegFiniteOrNull(rawAllow.snack_bill_amount),
      snack_bill_provenance: validProv(rawAllow.snack_bill_provenance),
      snack_trigger_condition:
        typeof rawAllow.snack_trigger_condition === 'string'
          ? rawAllow.snack_trigger_condition.trim()
          : '',
      night_bill_amount: nonNegFiniteOrNull(rawAllow.night_bill_amount),
      night_bill_provenance: validProv(rawAllow.night_bill_provenance),
      night_trigger_condition:
        typeof rawAllow.night_trigger_condition === 'string'
          ? rawAllow.night_trigger_condition.trim()
          : '',
    },
    compensation: {
      wage_basis: wageBasis,
      wage_basis_provenance: validProv(rawComp.wage_basis_provenance),
      basic_component: nonNegFiniteOrNull(rawComp.basic_component),
      basic_provenance: validProv(rawComp.basic_provenance),
      da_component: nonNegFiniteOrNull(rawComp.da_component),
      da_provenance: validProv(rawComp.da_provenance),
      adhoc_interim_allowance: nonNegFiniteOrNull(rawComp.adhoc_interim_allowance),
      adhoc_interim_label:
        typeof rawComp.adhoc_interim_label === 'string' ? rawComp.adhoc_interim_label.trim() : '',
      adhoc_interim_provenance: validProv(rawComp.adhoc_interim_provenance),
      source_note: typeof rawComp.source_note === 'string' ? rawComp.source_note.trim() : '',
      verification_status: rawComp.verification_status === 'verified' ? 'verified' : 'unverified',
      ...(nonNegFiniteOrNull(rawComp.base_salary) !== null
        ? { base_salary: nonNegFiniteOrNull(rawComp.base_salary) }
        : {}),
      ...(rawComp.contract_basic_wage !== undefined
        ? { contract_basic_wage: posFiniteOrNull(rawComp.contract_basic_wage) }
        : {}),
      ...(nonNegFiniteOrNull(rawComp.house_rent) !== null
        ? { house_rent: nonNegFiniteOrNull(rawComp.house_rent) }
        : {}),
      ...(nonNegFiniteOrNull(rawComp.medical) !== null
        ? { medical: nonNegFiniteOrNull(rawComp.medical) }
        : {}),
      ...(nonNegFiniteOrNull(rawComp.conveyance) !== null
        ? { conveyance: nonNegFiniteOrNull(rawComp.conveyance) }
        : {}),
      ...(nonNegFiniteOrNull(rawComp.food) !== null
        ? { food: nonNegFiniteOrNull(rawComp.food) }
        : {}),
      ...(rawComp.custom_ot_rate !== undefined
        ? { custom_ot_rate: posFiniteOrNull(rawComp.custom_ot_rate) }
        : {}),
      ...(nonNegFiniteOrNull(rawComp.hourly_ot_rate) !== null
        ? { hourly_ot_rate: nonNegFiniteOrNull(rawComp.hourly_ot_rate) }
        : {}),
      ...(validSchedule(rawComp.wage_schedule_id)
        ? { wage_schedule_id: validSchedule(rawComp.wage_schedule_id) }
        : {}),
      ...(typeof rawComp.grade_id === 'string' && rawComp.grade_id.trim()
        ? { grade_id: rawComp.grade_id.trim() }
        : {}),
      ...(nonNegFiniteOrNull(rawComp.attendance_bonus) !== null
        ? { attendance_bonus: nonNegFiniteOrNull(rawComp.attendance_bonus) }
        : {}),
      ...(nonNegFiniteOrNull(rawComp.target_bonus) !== null
        ? { target_bonus: nonNegFiniteOrNull(rawComp.target_bonus) }
        : {}),
      ...(nonNegFiniteOrNull(rawComp.festival_bonus) !== null
        ? { festival_bonus: nonNegFiniteOrNull(rawComp.festival_bonus) }
        : {}),
    },
    ...(typeof r.created_at === 'string' && r.created_at ? { created_at: r.created_at } : {}),
    updated_at: typeof r.updated_at === 'string' ? r.updated_at : undefined,
  };
}

/**
 * Non-destructive load of user-scoped personal workplace settings versions from localStorage.
 */
export function loadWorkplaceSettingsVersions(userId: string): WorkplaceSettingsVersion[] {
  if (typeof window === 'undefined' || !userId) return [];
  try {
    const raw = window.localStorage.getItem(getWorkplaceSettingsStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeWorkplaceSettingsVersion)
      .filter((v): v is WorkplaceSettingsVersion => v !== null)
      .sort((a, b) => compareIsoDates(a.effective_from, b.effective_from));
  } catch {
    return [];
  }
}

export function saveWorkplaceSettingsVersions(
  userId: string,
  versions: WorkplaceSettingsVersion[]
): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    const sorted = [...versions].sort((a, b) => compareIsoDates(a.effective_from, b.effective_from));
    window.localStorage.setItem(getWorkplaceSettingsStorageKey(userId), JSON.stringify(sorted));
  } catch {
    // Ignore storage quota or private mode failures safely
  }
}

export function loadUserDobFromStorage(userId: string): string | null {
  if (typeof window === 'undefined' || !userId) return null;
  try {
    const raw = window.localStorage.getItem(getUserDobStorageKey(userId));
    if (!raw) return null;
    const trimmed = raw.trim();
    return isValidIso(trimmed) ? trimmed : null;
  } catch {
    return null;
  }
}

export function saveUserDobToStorage(userId: string, dob: string | null | undefined): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    const key = getUserDobStorageKey(userId);
    if (!dob || !dob.trim()) {
      window.localStorage.removeItem(key);
      return;
    }
    const trimmed = dob.trim();
    if (isValidIso(trimmed)) {
      window.localStorage.setItem(key, trimmed);
    }
  } catch {
    // Ignore storage quota or private mode failures safely
  }
}

/**
 * Adds or updates a date-effective workplace settings version WITHOUT rewriting historical versions.
 * When adding a new open-ended version effective after an earlier open-ended version, the earlier
 * version's `effective_to` is automatically closed to the day before `newVersion.effective_from`
 * so historical lookups remain permanently intact.
 */
export function upsertWorkplaceSettingsVersion(
  existing: WorkplaceSettingsVersion[],
  incoming: WorkplaceSettingsVersion
): WorkplaceSettingsVersion[] {
  const normalized = normalizeWorkplaceSettingsVersion({
    ...incoming,
    updated_at: new Date().toISOString(),
  });
  if (!normalized) return existing;

  const isSameId = existing.some((v) => v.id === normalized.id);
  const replaced = isSameId
    ? existing.map((v) => (v.id === normalized.id ? normalized : v))
    : [...existing, normalized];

  // Sort ascending by effective_from
  const sorted = replaced.sort((a, b) => compareIsoDates(a.effective_from, b.effective_from));

  // Ensure earlier open-ended versions do not swallow newer versions' date ranges.
  // Never change historical field values — only close open-ended effective_to if strictly overlapping a later version.
  const finalized = sorted.map((ver, idx) => {
    const nextVer = sorted[idx + 1];
    if (!nextVer) return ver;
    if (compareIsoDates(nextVer.effective_from, ver.effective_from) <= 0) return ver;
    if (!ver.effective_to || compareIsoDates(ver.effective_to, nextVer.effective_from) >= 0) {
      const closedEnd = shiftIsoDateMinusOneDay(nextVer.effective_from);
      if (closedEnd && compareIsoDates(closedEnd, ver.effective_from) >= 0) {
        return { ...ver, effective_to: closedEnd };
      }
    }
    return ver;
  });

  return finalized;
}

/**
 * Pure date-effective workplace settings resolver shared across all modules.
 * - Resolves the version active on `referenceDate` (`effective_from <= referenceDate && (!effective_to || referenceDate <= effective_to)`).
 * - Never fabricates missing shift/break hours: returns `shiftDataStatus: 'insufficient_data'` and `null` fields.
 * - Falls back cleanly to existing profile snack/night rates ONLY when no versioned allowance is set,
 *   explicitly marking provenance so callers distinguish versioned user rules vs legacy profile fallbacks.
 * - Keeps unverified/ad-hoc interim allowances strictly separate from statutory Basic/DA.
 */
function compareVersionsDescending(a: WorkplaceSettingsVersion, b: WorkplaceSettingsVersion): number {
  const byEffFrom = compareIsoDates(b.effective_from, a.effective_from);
  if (byEffFrom !== 0) return byEffFrom;
  const byUpdated = (b.updated_at ?? '').localeCompare(a.updated_at ?? '');
  if (byUpdated !== 0) return byUpdated;
  const byCreated = (b.created_at ?? '').localeCompare(a.created_at ?? '');
  if (byCreated !== 0) return byCreated;
  return b.id.localeCompare(a.id);
}

export interface EffectiveDateOverlap {
  versionAId: string;
  versionBId: string;
  overlapStart: string;
  overlapEnd: string | null;
  duplicateEffectiveFrom: boolean;
}

/**
 * Pure detector for overlapping or duplicate-start effective-dated version ranges.
 * Uses strict ISO YYYY-MM-DD comparisons so timezone offsets never affect boundaries.
 */
export function detectEffectiveDateOverlaps(
  versions: WorkplaceSettingsVersion[]
): EffectiveDateOverlap[] {
  const overlaps: EffectiveDateOverlap[] = [];
  for (let i = 0; i < versions.length; i++) {
    for (let j = i + 1; j < versions.length; j++) {
      const a = versions[i];
      const b = versions[j];
      const aEnd = a.effective_to ?? '9999-12-31';
      const bEnd = b.effective_to ?? '9999-12-31';
      if (compareIsoDates(a.effective_from, bEnd) <= 0 && compareIsoDates(b.effective_from, aEnd) <= 0) {
        const start = compareIsoDates(a.effective_from, b.effective_from) >= 0 ? a.effective_from : b.effective_from;
        const end: string | null =
          a.effective_to === null && b.effective_to === null
            ? null
            : compareIsoDates(aEnd, bEnd) <= 0
              ? a.effective_to ?? b.effective_to ?? null
              : b.effective_to ?? a.effective_to ?? null;
        overlaps.push({
          versionAId: a.id,
          versionBId: b.id,
          overlapStart: start,
          overlapEnd: end,
          duplicateEffectiveFrom: a.effective_from === b.effective_from,
        });
      }
    }
  }
  return overlaps;
}

export function resolveWorkplaceSettingsForDate(params: {
  versions: WorkplaceSettingsVersion[];
  referenceDate: string;
  profileFallback?: Pick<
    WorkerProfile,
    'snack_bill_rate' | 'night_bill_rate' | 'dearness_allowance' | 'contract_basic_wage'
  > | null;
  defaultWeeklyOffDay?: number;
}): ResolvedWorkplaceSettings {
  const { versions, referenceDate, profileFallback = null, defaultWeeklyOffDay = 5 } = params;
  const warnings: string[] = [];

  const validRef = isValidIso(referenceDate);
  const matching = validRef
    ? versions
        .filter((v) => {
          if (compareIsoDates(referenceDate, v.effective_from) < 0) return false;
          if (v.effective_to && compareIsoDates(referenceDate, v.effective_to) > 0) return false;
          return true;
        })
        .sort(compareVersionsDescending)
    : [];

  const hasOverlappingMatch = matching.length > 1;
  const overlappingVersionIds = hasOverlappingMatch ? matching.map((v) => v.id) : [];
  if (hasOverlappingMatch) {
    warnings.push('overlapping_effective_versions_detected');
  }

  const active = matching[0] ?? null;

  const shiftStart = active?.shift_start ?? null;
  const shiftEnd = active?.shift_end ?? null;
  const normalDailyWorkingHours = active?.normal_daily_working_hours ?? null;
  const breakDurationMinutes = active?.break_duration_minutes ?? null;
  const breakIntervals = active?.break_intervals ?? [];
  const isBreakPaid = active?.is_break_paid ?? null;

  const hasShiftCore = Boolean(
    shiftStart && shiftEnd && normalDailyWorkingHours !== null && breakDurationMinutes !== null
  );
  const shiftDataStatus: ShiftDataStatus = hasShiftCore ? 'configured' : 'insufficient_data';
  if (!hasShiftCore) {
    warnings.push('shift_or_break_settings_missing');
  }

  // Allowances (versioned takes precedence over profile fallback)
  let snackBillAmount: number | null = active?.allowances.snack_bill_amount ?? null;
  let snackBillProvenance: ConfigProvenance = active?.allowances.snack_bill_provenance ?? 'unverified';
  if (snackBillAmount === null) {
    const fb = nonNegFiniteOrNull(profileFallback?.snack_bill_rate);
    if (fb !== null) {
      snackBillAmount = fb;
      snackBillProvenance = 'user_entered';
    }
  }

  let nightBillAmount: number | null = active?.allowances.night_bill_amount ?? null;
  let nightBillProvenance: ConfigProvenance = active?.allowances.night_bill_provenance ?? 'unverified';
  if (nightBillAmount === null) {
    const fb = nonNegFiniteOrNull(profileFallback?.night_bill_rate);
    if (fb !== null) {
      nightBillAmount = fb;
      nightBillProvenance = 'user_entered';
    }
  }

  const compensation: WorkplaceCompensationConfig = active
    ? { ...active.compensation }
    : createDefaultCompensationConfig();

  if (
    compensation.adhoc_interim_allowance !== null &&
    compensation.adhoc_interim_allowance > 0 &&
    compensation.verification_status !== 'verified'
  ) {
    warnings.push('adhoc_allowance_unverified_separate_from_basic_da');
  }

  const weeklyOffDay =
    active &&
    Number.isInteger(active.weekly_off_day) &&
    active.weekly_off_day >= 0 &&
    active.weekly_off_day <= 6
      ? active.weekly_off_day
      : defaultWeeklyOffDay;

  return {
    referenceDate,
    activeVersion: active,
    hasVersionedMatch: active !== null,
    shiftDataStatus,
    shiftStart,
    shiftEnd,
    normalDailyWorkingHours,
    breakDurationMinutes,
    breakIntervals,
    isBreakPaid,
    weeklyOffDay,
    shiftProvenance: active ? active.shift_provenance : 'unverified',
    snackBillAmount,
    snackBillProvenance,
    snackTriggerCondition: active?.allowances.snack_trigger_condition ?? '',
    nightBillAmount,
    nightBillProvenance,
    nightTriggerCondition: active?.allowances.night_trigger_condition ?? '',
    compensation,
    ...(hasOverlappingMatch ? { hasOverlappingMatch: true, overlappingVersionIds } : {}),
    warnings,
  };
}

/**
 * Convenience helper for salary & daily OT paths needing date-effective snack/night bill rates.
 * Preserves existing fallback rates verbatim when no date-effective override is configured.
 */
export function resolveAllowanceRatesForDate(params: {
  versions?: WorkplaceSettingsVersion[];
  referenceDate: string;
  profileSnackRate?: number | null;
  profileNightRate?: number | null;
  defaultSnackRate: number;
  defaultNightRate: number;
}): {
  snackRate: number;
  nightRate: number;
  snackProvenance: ConfigProvenance;
  nightProvenance: ConfigProvenance;
} {
  const {
    versions = [],
    referenceDate,
    profileSnackRate,
    profileNightRate,
    defaultSnackRate,
    defaultNightRate,
  } = params;

  const resolved = resolveWorkplaceSettingsForDate({
    versions,
    referenceDate,
    profileFallback: {
      snack_bill_rate: profileSnackRate ?? undefined,
      night_bill_rate: profileNightRate ?? undefined,
    },
  });

  const snackRate = resolved.snackBillAmount !== null ? resolved.snackBillAmount : defaultSnackRate;
  const nightRate = resolved.nightBillAmount !== null ? resolved.nightBillAmount : defaultNightRate;

  return {
    snackRate,
    nightRate,
    snackProvenance:
      resolved.snackBillAmount !== null ? resolved.snackBillProvenance : 'system_default',
    nightProvenance:
      resolved.nightBillAmount !== null ? resolved.nightBillProvenance : 'system_default',
  };
}

/**
 * Resolves the date-effective weekly off weekday (0=Sun..6=Sat) for an exact ISO date.
 * - Uses a configured version only when its [effective_from, effective_to] covers referenceDate.
 * - Validates integer range 0..6 for both versioned and fallback values.
 * - Falls back to validated defaultWeeklyOffDay (or Friday=5 if default is invalid) without inventing history.
 */
export function resolveWeeklyOffDayForDate(params: {
  versions?: WorkplaceSettingsVersion[];
  referenceDate: string;
  defaultWeeklyOffDay?: number | null;
}): number {
  const { versions = [], referenceDate, defaultWeeklyOffDay } = params;
  const safeDefault =
    typeof defaultWeeklyOffDay === 'number' &&
    Number.isInteger(defaultWeeklyOffDay) &&
    defaultWeeklyOffDay >= 0 &&
    defaultWeeklyOffDay <= 6
      ? defaultWeeklyOffDay
      : 5;

  if (!isValidIso(referenceDate) || versions.length === 0) {
    return safeDefault;
  }

  const resolved = resolveWorkplaceSettingsForDate({
    versions,
    referenceDate,
    defaultWeeklyOffDay: safeDefault,
  });

  if (
    typeof resolved.weeklyOffDay === 'number' &&
    Number.isInteger(resolved.weeklyOffDay) &&
    resolved.weeklyOffDay >= 0 &&
    resolved.weeklyOffDay <= 6
  ) {
    return resolved.weeklyOffDay;
  }

  return safeDefault;
}

/**
 * Ensures ad-hoc/interim or unverified compensation entries are NEVER merged into verified statutory Basic/DA.
 */
export function separateStatutoryAndAdhocComponents(
  config: WorkplaceCompensationConfig
): {
  verifiedBasic: number | null;
  verifiedDa: number | null;
  unverifiedBasic: number | null;
  unverifiedDa: number | null;
  adhocInterimAllowance: number;
} {
  const isBasicVerified =
    config.basic_provenance === 'verified_source' && config.verification_status === 'verified';
  const isDaVerified =
    config.da_provenance === 'verified_source' && config.verification_status === 'verified';

  return {
    verifiedBasic: isBasicVerified ? config.basic_component : null,
    verifiedDa: isDaVerified ? config.da_component : null,
    unverifiedBasic: !isBasicVerified ? config.basic_component : null,
    unverifiedDa: !isDaVerified ? config.da_component : null,
    adhocInterimAllowance:
      config.adhoc_interim_allowance !== null && config.adhoc_interim_allowance > 0
        ? config.adhoc_interim_allowance
        : 0,
  };
}

// ============================================================================
// Effective-Dated Compensation Versioning, Audit & Cloud Sync Helpers
// ============================================================================

export const OVERTIME_CALCULATION_VERSION = 'bh-comp-v1';

function normalizeSafeOwnerId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (lower === 'null' || lower === 'undefined') return null;
  return trimmed;
}

/**
 * STRICT fail-closed owner isolation filter for workplace/compensation versions.
 * - Authenticated paths (default): returns ONLY versions whose `user_id` is a valid
 *   non-empty string matching `userId` identically. Ownerless records are EXCLUDED.
 * - Invalid/empty `userId` returns `[]` (fail-closed) when `allowTrustedLegacyLocal` is false.
 * - Trusted legacy-local migration callers may explicitly opt into
 *   `{ allowTrustedLegacyLocal: true }` ONLY for owner-scoped localStorage data.
 */
export function filterVersionsByOwner(
  versions: WorkplaceSettingsVersion[],
  userId?: string | null,
  options?: { allowTrustedLegacyLocal?: boolean }
): WorkplaceSettingsVersion[] {
  const target = normalizeSafeOwnerId(userId);
  if (!target) {
    return options?.allowTrustedLegacyLocal ? [] : [];
  }
  const allowLegacyOwnerless = options?.allowTrustedLegacyLocal === true;
  return versions.filter((v) => {
    const owner = normalizeSafeOwnerId(v?.user_id);
    if (!owner) return allowLegacyOwnerless;
    return owner === target;
  });
}

/**
 * Strict filter for cloud rows returned by Supabase. NEVER accepts ownerless rows
 * or rows whose `user_id` differs from the active authenticated `ownerUserId`.
 */
export function filterCloudVersionsByOwner(
  versions: WorkplaceSettingsVersion[],
  ownerUserId: string
): WorkplaceSettingsVersion[] {
  return filterVersionsByOwner(versions, ownerUserId, { allowTrustedLegacyLocal: false });
}

/**
 * Explicitly binds ownerless legacy records read from a verified user-scoped localStorage
 * key to `ownerUserId`, while quarantining any records carrying a different valid `user_id`.
 * Never leaks foreign records or mutates/deletes them silently.
 */
export function bindLegacyLocalVersionsToOwner(
  versions: WorkplaceSettingsVersion[],
  ownerUserId: string
): { owned: WorkplaceSettingsVersion[]; quarantined: WorkplaceSettingsVersion[] } {
  const target = normalizeSafeOwnerId(ownerUserId);
  if (!target) {
    return { owned: [], quarantined: [...versions] };
  }
  const owned: WorkplaceSettingsVersion[] = [];
  const quarantined: WorkplaceSettingsVersion[] = [];
  for (const v of versions) {
    const owner = normalizeSafeOwnerId(v?.user_id);
    if (!owner || owner === target) {
      owned.push({ ...v, user_id: target });
    } else {
      quarantined.push(v);
    }
  }
  return { owned, quarantined };
}

export type CompensationSnapshotCompleteness =
  | 'complete_snapshot'
  | 'incomplete_snapshot'
  | 'shift_allowance_only'
  | 'unknown_legacy'
  | 'no_version';

export function hasExplicitCompensationSnapshot(
  version: WorkplaceSettingsVersion | null | undefined
): boolean {
  if (!version?.compensation) return false;
  const c = version.compensation;
  return (
    c.base_salary !== undefined && c.base_salary !== null ||
    c.hourly_ot_rate !== undefined && c.hourly_ot_rate !== null ||
    c.custom_ot_rate !== undefined && c.custom_ot_rate !== null ||
    c.basic_component !== undefined && c.basic_component !== null ||
    c.attendance_bonus !== undefined && c.attendance_bonus !== null ||
    c.target_bonus !== undefined && c.target_bonus !== null ||
    c.festival_bonus !== undefined && c.festival_bonus !== null
  );
}

export function classifyCompensationSnapshot(
  version: WorkplaceSettingsVersion | null | undefined
): {
  completeness: CompensationSnapshotCompleteness;
  missingComponents: string[];
} {
  if (!version) {
    return { completeness: 'no_version', missingComponents: [] };
  }
  const c = version.compensation;
  const missing: string[] = [];
  const hasBase = c?.base_salary !== undefined && c?.base_salary !== null;
  const hasOt =
    (c?.hourly_ot_rate !== undefined && c?.hourly_ot_rate !== null) ||
    (c?.custom_ot_rate !== undefined && c?.custom_ot_rate !== null) ||
    (c?.basic_component !== undefined && c?.basic_component !== null && c?.wage_basis !== 'contractual');
  const hasSnack = version.allowances?.snack_bill_amount !== undefined && version.allowances?.snack_bill_amount !== null;
  const hasNight = version.allowances?.night_bill_amount !== undefined && version.allowances?.night_bill_amount !== null;
  const hasAttBonus = c?.attendance_bonus !== undefined && c?.attendance_bonus !== null;
  const hasTargetBonus = c?.target_bonus !== undefined && c?.target_bonus !== null;
  const hasFestBonus = c?.festival_bonus !== undefined && c?.festival_bonus !== null;

  if (!hasBase) missing.push('base_salary');
  if (!hasOt) missing.push('hourly_ot_rate');
  if (!hasSnack) missing.push('snack_bill_amount');
  if (!hasNight) missing.push('night_bill_amount');
  if (!hasAttBonus) missing.push('attendance_bonus');
  if (!hasTargetBonus) missing.push('target_bonus');
  if (!hasFestBonus) missing.push('festival_bonus');

  if (!hasBase && !hasOt && !hasAttBonus && !hasTargetBonus && !hasFestBonus) {
    return { completeness: 'shift_allowance_only', missingComponents: missing };
  }
  if (hasBase && hasOt && hasAttBonus && hasTargetBonus && hasFestBonus) {
    return { completeness: 'complete_snapshot', missingComponents: missing };
  }
  return { completeness: 'incomplete_snapshot', missingComponents: missing };
}

export interface ResolvedDateCompensation {
  referenceDate: string;
  versionId: string | null;
  activeVersion: WorkplaceSettingsVersion | null;
  hasVersionedCompensation: boolean;
  snapshotCompleteness: CompensationSnapshotCompleteness;
  missingComponents: string[];
  policyRequired: boolean;
  baseSalary: number | null;
  basicWage: number | null;
  houseRent: number | null;
  medical: number | null;
  conveyance: number | null;
  food: number | null;
  dearnessAllowance: number;
  contractBasicWage: number | null;
  customOtRate: number | null;
  hourlyOtRate: number | null;
  wageScheduleId: WageScheduleId | null;
  gradeId: string | null;
  snackRate: number;
  nightRate: number;
  attendanceBonus: number | null;
  targetBonus: number | null;
  festivalBonus: number | null;
  adhocInterimAllowance: number;
  snackProvenance: ConfigProvenance;
  nightProvenance: ConfigProvenance;
  otRateProvenance: 'effective_version' | 'profile_fallback' | 'unknown_legacy' | 'incomplete_snapshot';
}

function computeStatutoryHourlyOt(basicWage: number, da: number): number {
  const safeBase = Math.max(0, Number.isFinite(basicWage) ? basicWage : 0) + Math.max(0, Number.isFinite(da) ? da : 0);
  if (safeBase <= 0) return 0;
  return round2((safeBase / 208) * 2);
}

/**
 * Single authoritative date-effective compensation resolver shared by ALL payroll,
 * daily OT, lifetime OT, History, Reports, Calculator, and Final Settlement engines.
 *
 * Strict safety rules:
 * - Fail-closed owner filtering via `filterVersionsByOwner` (ownerless rows excluded
 *   whenever `userId` is provided).
 * - Pure ISO YYYY-MM-DD comparison so timezone offsets never shift effective dates.
 * - Distinguishes explicit `0` values from missing (`null` / `undefined`) components.
 * - When an active version exists with an incomplete or shift/allowance-only snapshot,
 *   missing historical compensation components do NOT silently inherit newer current-profile
 *   values; they return `null` with explicit `snapshotCompleteness` and `missingComponents`.
 * - When NO version covers `referenceDate` (`no_version`), unversioned single-profile
 *   compatibility fallback is preserved with `otRateProvenance: 'profile_fallback'`.
 */
export function resolveCompensationForDate(params: {
  versions?: WorkplaceSettingsVersion[];
  referenceDate: string;
  userId?: string | null;
  profileFallback?: Partial<WorkerProfile> | null;
  gradeFallback?: Partial<
    Pick<WageGrade, 'basic_wage' | 'house_rent' | 'medical' | 'conveyance' | 'food' | 'default_ot_rate' | 'is_contractual_unverified'>
  > | null;
  defaultSnackRate?: number;
  defaultNightRate?: number;
}): ResolvedDateCompensation {
  const {
    versions = [],
    referenceDate,
    userId,
    profileFallback = null,
    gradeFallback = null,
    defaultSnackRate = 40,
    defaultNightRate = 100,
  } = params;

  const ownerVersions = userId
    ? filterVersionsByOwner(versions, userId)
    : versions;
  const resolved = resolveWorkplaceSettingsForDate({
    versions: ownerVersions,
    referenceDate,
    profileFallback: profileFallback
      ? {
          snack_bill_rate: profileFallback.snack_bill_rate,
          night_bill_rate: profileFallback.night_bill_rate,
          dearness_allowance: profileFallback.dearness_allowance,
          contract_basic_wage: profileFallback.contract_basic_wage,
        }
      : null,
  });

  const active = resolved.activeVersion;
  const comp = active?.compensation;
  const snapInfo = classifyCompensationSnapshot(active);
  const hasActiveVersion = active !== null;
  const hasVersionedCompensation = hasExplicitCompensationSnapshot(active);
  const isPartialOrUncompVersion =
    hasActiveVersion &&
    (snapInfo.completeness === 'incomplete_snapshot' ||
      snapInfo.completeness === 'shift_allowance_only');

  // Helper: distinguish explicit 0 from missing (null/undefined)
  const hasNonNeg = (v: unknown): number | null => nonNegFiniteOrNull(v);

  const baseSalary = hasActiveVersion
    ? hasNonNeg(comp?.base_salary)
    : posFiniteOrNull(profileFallback?.base_salary);
  const basicWage = hasActiveVersion
    ? hasNonNeg(comp?.basic_component)
    : hasNonNeg(gradeFallback?.basic_wage);
  const houseRent = hasActiveVersion
    ? hasNonNeg(comp?.house_rent)
    : hasNonNeg(gradeFallback?.house_rent);
  const medical = hasActiveVersion
    ? hasNonNeg(comp?.medical)
    : hasNonNeg(gradeFallback?.medical);
  const conveyance = hasActiveVersion
    ? hasNonNeg(comp?.conveyance)
    : hasNonNeg(gradeFallback?.conveyance);
  const food = hasActiveVersion
    ? hasNonNeg(comp?.food)
    : hasNonNeg(gradeFallback?.food);
  const dearnessAllowance =
    hasNonNeg(comp?.da_component) !== null
      ? (hasNonNeg(comp?.da_component) as number)
      : hasActiveVersion
        ? 0
        : hasNonNeg(profileFallback?.dearness_allowance) ?? 0;
  const contractBasicWage = hasActiveVersion
    ? posFiniteOrNull(comp?.contract_basic_wage)
    : posFiniteOrNull(profileFallback?.contract_basic_wage);

  // OT rate resolution priority for referenceDate:
  // 1) Explicit versioned custom_ot_rate (if > 0)
  // 2) Explicit versioned hourly_ot_rate snapshot (if >= 0, preserving explicit 0!)
  // 3) Versioned basic_component + da_component statutory /208*2 (when not contractual unverified)
  // 4) If an active version EXISTS without OT rate data -> do NOT silently inherit newer profile OT rate!
  //    Return null with explicit 'unknown_legacy' / 'incomplete_snapshot'.
  // 5) Only when NO version covers referenceDate -> profile/grade fallback for unversioned compatibility.
  let hourlyOtRate: number | null = null;
  let otRateProvenance: ResolvedDateCompensation['otRateProvenance'] = hasActiveVersion
    ? snapInfo.completeness === 'shift_allowance_only'
      ? 'unknown_legacy'
      : 'incomplete_snapshot'
    : 'profile_fallback';
  let customOtRate: number | null = hasActiveVersion
    ? posFiniteOrNull(comp?.custom_ot_rate)
    : posFiniteOrNull(profileFallback?.custom_ot_rate);

  if (comp && comp.custom_ot_rate !== undefined && posFiniteOrNull(comp.custom_ot_rate) !== null) {
    customOtRate = posFiniteOrNull(comp.custom_ot_rate);
    hourlyOtRate = customOtRate;
    otRateProvenance = 'effective_version';
  } else if (comp && hasNonNeg(comp.hourly_ot_rate) !== null) {
    hourlyOtRate = hasNonNeg(comp.hourly_ot_rate);
    otRateProvenance = 'effective_version';
  } else if (
    comp &&
    hasNonNeg(comp.basic_component) !== null &&
    comp.wage_basis !== 'contractual'
  ) {
    hourlyOtRate = computeStatutoryHourlyOt(comp.basic_component as number, dearnessAllowance);
    otRateProvenance = 'effective_version';
  } else if (!hasActiveVersion) {
    const fallbackCustom = posFiniteOrNull(profileFallback?.custom_ot_rate);
    if (fallbackCustom !== null) {
      hourlyOtRate = fallbackCustom;
    } else if (gradeFallback?.is_contractual_unverified) {
      hourlyOtRate = 0;
    } else if (hasNonNeg(gradeFallback?.basic_wage) !== null) {
      hourlyOtRate = computeStatutoryHourlyOt(
        gradeFallback!.basic_wage as number,
        dearnessAllowance
      );
    } else if (hasNonNeg(gradeFallback?.default_ot_rate) !== null) {
      hourlyOtRate = hasNonNeg(gradeFallback!.default_ot_rate);
    }
  }

  const snackRate =
    active?.allowances.snack_bill_amount !== null && active?.allowances.snack_bill_amount !== undefined
      ? active.allowances.snack_bill_amount
      : resolved.snackBillAmount !== null
        ? resolved.snackBillAmount
        : defaultSnackRate;
  const nightRate =
    active?.allowances.night_bill_amount !== null && active?.allowances.night_bill_amount !== undefined
      ? active.allowances.night_bill_amount
      : resolved.nightBillAmount !== null
        ? resolved.nightBillAmount
        : defaultNightRate;

  const attendanceBonus = hasActiveVersion
    ? hasNonNeg(comp?.attendance_bonus)
    : hasNonNeg(profileFallback?.attendance_bonus);
  const targetBonus = hasActiveVersion
    ? hasNonNeg(comp?.target_bonus)
    : hasNonNeg(profileFallback?.target_bonus);
  const festivalBonus = hasActiveVersion
    ? hasNonNeg(comp?.festival_bonus)
    : hasNonNeg(profileFallback?.festival_bonus);

  return {
    referenceDate,
    versionId: active?.id ?? null,
    activeVersion: active,
    hasVersionedCompensation,
    snapshotCompleteness: snapInfo.completeness,
    missingComponents: snapInfo.missingComponents,
    policyRequired: isPartialOrUncompVersion && hourlyOtRate === null,
    baseSalary,
    basicWage,
    houseRent,
    medical,
    conveyance,
    food,
    dearnessAllowance,
    contractBasicWage,
    customOtRate,
    hourlyOtRate,
    wageScheduleId: hasActiveVersion
      ? comp?.wage_schedule_id ?? null
      : profileFallback?.wage_schedule_id ?? null,
    gradeId: hasActiveVersion ? comp?.grade_id ?? null : profileFallback?.grade_id ?? null,
    snackRate,
    nightRate,
    attendanceBonus,
    targetBonus,
    festivalBonus,
    adhocInterimAllowance:
      comp?.adhoc_interim_allowance != null && comp.adhoc_interim_allowance > 0
        ? comp.adhoc_interim_allowance
        : 0,
    snackProvenance:
      active?.allowances.snack_bill_amount !== null && active?.allowances.snack_bill_amount !== undefined
        ? active.allowances.snack_bill_provenance
        : resolved.snackBillAmount !== null
          ? resolved.snackBillProvenance
          : 'system_default',
    nightProvenance:
      active?.allowances.night_bill_amount !== null && active?.allowances.night_bill_amount !== undefined
        ? active.allowances.night_bill_provenance
        : resolved.nightBillAmount !== null
          ? resolved.nightBillProvenance
          : 'system_default',
    otRateProvenance,
  };
}

export function buildCompensationSnapshot(params: {
  profile: WorkerProfile;
  grade?: Pick<
    WageGrade,
    'basic_wage' | 'house_rent' | 'medical' | 'conveyance' | 'food' | 'default_ot_rate' | 'is_contractual_unverified'
  > | null;
  note?: string;
}): WorkplaceCompensationConfig {
  const { profile, grade = null, note = '' } = params;
  const da = nonNegFiniteOrNull(profile.dearness_allowance) ?? 0;
  const customOt = posFiniteOrNull(profile.custom_ot_rate);
  const contractBasic = posFiniteOrNull(profile.contract_basic_wage);
  const basic =
    grade && !grade.is_contractual_unverified
      ? nonNegFiniteOrNull(grade.basic_wage)
      : contractBasic;
  const hourlyOt =
    customOt !== null
      ? customOt
      : grade?.is_contractual_unverified
        ? 0
        : basic !== null
          ? computeStatutoryHourlyOt(basic, da)
          : nonNegFiniteOrNull(grade?.default_ot_rate) ?? 0;

  return {
    wage_basis: grade?.is_contractual_unverified ? 'contractual' : 'statutory_schedule',
    wage_basis_provenance: grade?.is_contractual_unverified ? 'user_entered' : 'verified_source',
    basic_component: basic,
    basic_provenance: basic !== null ? (grade?.is_contractual_unverified ? 'user_entered' : 'verified_source') : 'unverified',
    da_component: da,
    da_provenance: 'user_entered',
    adhoc_interim_allowance: null,
    adhoc_interim_label: '',
    adhoc_interim_provenance: 'unverified',
    source_note: note,
    verification_status: grade?.is_contractual_unverified ? 'unverified' : 'verified',
    base_salary: nonNegFiniteOrNull(profile.base_salary) ?? 0,
    contract_basic_wage: contractBasic,
    house_rent: nonNegFiniteOrNull(grade?.house_rent),
    medical: nonNegFiniteOrNull(grade?.medical),
    conveyance: nonNegFiniteOrNull(grade?.conveyance),
    food: nonNegFiniteOrNull(grade?.food),
    custom_ot_rate: customOt,
    hourly_ot_rate: round2(hourlyOt),
    wage_schedule_id: profile.wage_schedule_id ?? null,
    grade_id: profile.grade_id ?? null,
    attendance_bonus: nonNegFiniteOrNull(profile.attendance_bonus) ?? 0,
    target_bonus: nonNegFiniteOrNull(profile.target_bonus) ?? 0,
    festival_bonus: nonNegFiniteOrNull(profile.festival_bonus) ?? 0,
  };
}

export function hasCompensationProfileChanged(
  prevProfile: WorkerProfile,
  nextProfile: WorkerProfile
): boolean {
  const numEq = (a: unknown, b: unknown) =>
    (nonNegFiniteOrNull(a) ?? null) === (nonNegFiniteOrNull(b) ?? null);
  return (
    !numEq(prevProfile.base_salary, nextProfile.base_salary) ||
    !numEq(prevProfile.contract_basic_wage, nextProfile.contract_basic_wage) ||
    !numEq(prevProfile.custom_ot_rate, nextProfile.custom_ot_rate) ||
    !numEq(prevProfile.dearness_allowance, nextProfile.dearness_allowance) ||
    !numEq(prevProfile.snack_bill_rate, nextProfile.snack_bill_rate) ||
    !numEq(prevProfile.night_bill_rate, nextProfile.night_bill_rate) ||
    !numEq(prevProfile.attendance_bonus, nextProfile.attendance_bonus) ||
    !numEq(prevProfile.target_bonus, nextProfile.target_bonus) ||
    !numEq(prevProfile.festival_bonus, nextProfile.festival_bonus) ||
    (prevProfile.grade_id ?? null) !== (nextProfile.grade_id ?? null) ||
    (prevProfile.wage_schedule_id ?? null) !== (nextProfile.wage_schedule_id ?? null)
  );
}

function areVersionCompValuesEqual(
  a: WorkplaceSettingsVersion,
  b: WorkplaceSettingsVersion
): boolean {
  return (
    (a.allowances.snack_bill_amount ?? null) === (b.allowances.snack_bill_amount ?? null) &&
    (a.allowances.night_bill_amount ?? null) === (b.allowances.night_bill_amount ?? null) &&
    (a.compensation.base_salary ?? null) === (b.compensation.base_salary ?? null) &&
    (a.compensation.basic_component ?? null) === (b.compensation.basic_component ?? null) &&
    (a.compensation.da_component ?? null) === (b.compensation.da_component ?? null) &&
    (a.compensation.custom_ot_rate ?? null) === (b.compensation.custom_ot_rate ?? null) &&
    (a.compensation.hourly_ot_rate ?? null) === (b.compensation.hourly_ot_rate ?? null) &&
    (a.compensation.attendance_bonus ?? null) === (b.compensation.attendance_bonus ?? null) &&
    (a.compensation.target_bonus ?? null) === (b.compensation.target_bonus ?? null) &&
    (a.compensation.festival_bonus ?? null) === (b.compensation.festival_bonus ?? null) &&
    (a.compensation.grade_id ?? null) === (b.compensation.grade_id ?? null) &&
    (a.compensation.wage_schedule_id ?? null) === (b.compensation.wage_schedule_id ?? null)
  );
}

/**
 * Automatically creates an effective-dated compensation version when a user modifies
 * any salary, OT rate, allowance, bonus, grade, or wage schedule field.
 *
 * - Seeds an initial baseline version from `prevProfile` when no prior version covers
 *   dates before `effectiveFrom`, preserving ALL historical earnings permanently.
 * - Closes the preceding version's `effective_to` to the day before `effectiveFrom`.
 * - Idempotent: repeated identical saves on the same `effectiveFrom` create zero duplicates.
 * - Never mutates locked PaySlips or earlier historical versions' values.
 */
export function createCompensationVersionFromProfileChange(params: {
  existing: WorkplaceSettingsVersion[];
  userId?: string;
  prevProfile: WorkerProfile;
  nextProfile: WorkerProfile;
  prevGrade?: Pick<
    WageGrade,
    'basic_wage' | 'house_rent' | 'medical' | 'conveyance' | 'food' | 'default_ot_rate' | 'is_contractual_unverified'
  > | null;
  nextGrade?: Pick<
    WageGrade,
    'basic_wage' | 'house_rent' | 'medical' | 'conveyance' | 'food' | 'default_ot_rate' | 'is_contractual_unverified'
  > | null;
  effectiveFrom: string;
  earliestHistoricalDate?: string | null;
  defaultWeeklyOffDay?: number;
  nowIso?: string;
  overtimeRecords?: OvertimeRecord[];
  paySlips?: PaySlip[];
  allowOverrideUnlockedMonth?: string | null;
}): {
  versions: WorkplaceSettingsVersion[];
  createdVersion: WorkplaceSettingsVersion | null;
  baselineVersion: WorkplaceSettingsVersion | null;
  closedVersions: WorkplaceSettingsVersion[];
  backfilledVersions?: WorkplaceSettingsVersion[];
  changed: boolean;
  protectedBaselineSkipped?: boolean;
  protectedSameDayBlocked?: boolean;
  effectiveDateOverlapBlocked?: boolean;
  skippedProtectedVersionId?: string | null;
  blockedByVersionId?: string | null;
  blockedLockedPaySlipMonths?: string[];
  blockedReferencedDates?: string[];
  blockedExistingEndDate?: string | null;
} {
  const {
    existing,
    userId,
    prevProfile,
    nextProfile,
    prevGrade = null,
    nextGrade = null,
    effectiveFrom,
    earliestHistoricalDate = null,
    defaultWeeklyOffDay = 5,
    nowIso = new Date().toISOString(),
    overtimeRecords = [],
    paySlips = [],
    allowOverrideUnlockedMonth = null,
  } = params;

  if (!isValidIso(effectiveFrom) || !hasCompensationProfileChanged(prevProfile, nextProfile)) {
    return {
      versions: existing,
      createdVersion: null,
      baselineVersion: null,
      closedVersions: [],
      changed: false,
    };
  }

  const prevById = new Map(existing.map((v) => [v.id, v]));
  let working = [...existing].sort((a, b) => compareIsoDates(a.effective_from, b.effective_from));
  let baselineVersion: WorkplaceSettingsVersion | null = null;
  const collectedBackfilled: WorkplaceSettingsVersion[] = [];
  let protectedBaselineSkipped = false;
  let protectedSameDayBlocked = false;
  let skippedProtectedVersionId: string | null = null;

  const isProtected = (v: WorkplaceSettingsVersion): boolean => {
    const hasOt = overtimeRecords.some((o) => o.compensation_version_id === v.id);
    if (hasOt) return true;
    const slipOverlap = getLockedPaySlipOverlap(v, paySlips);
    return slipOverlap.overlaps;
  };

  // Require a prior version with an EXPLICIT compensation snapshot — a shift/allowance-only
  // rule must NOT suppress seeding the historical baseline from `prevProfile`.
  const priorCompVersion = working
    .filter((v) => compareIsoDates(v.effective_from, effectiveFrom) < 0 && hasExplicitCompensationSnapshot(v))
    .sort((a, b) => compareIsoDates(b.effective_from, a.effective_from))[0];
  if (!priorCompVersion) {
    const candidates = [
      isValidIso(prevProfile.join_date) ? prevProfile.join_date : null,
      isValidIso(earliestHistoricalDate) ? earliestHistoricalDate : null,
    ].filter((d): d is string => d !== null && compareIsoDates(d, effectiveFrom) < 0);

    const baselineStart =
      candidates.length > 0
        ? candidates.sort((a, b) => compareIsoDates(a, b))[0]
        : shiftIsoDateMinusOneDay(effectiveFrom);

    if (baselineStart && compareIsoDates(baselineStart, effectiveFrom) < 0) {
      const closedEnd = shiftIsoDateMinusOneDay(effectiveFrom);
      const existingShiftOnly = working.find((v) => v.effective_from === baselineStart) ?? null;

      // Never mutate a protected (OT-referenced or locked-PaySlip-overlapping) historical shift-only version.
      // Preserve it intact so the DB immutability trigger is never violated and historical shift rules stay clean.
      if (existingShiftOnly && isProtected(existingShiftOnly)) {
        protectedBaselineSkipped = true;
        skippedProtectedVersionId = existingShiftOnly.id;
      } else {
        const baseBlank = createBlankWorkplaceSettingsVersion({
          id: existingShiftOnly?.id ?? `wps-init-${baselineStart}`,
          effectiveFrom: baselineStart,
          weeklyOffDay: existingShiftOnly?.weekly_off_day ?? defaultWeeklyOffDay,
        });
        baselineVersion = {
          ...baseBlank,
          ...(existingShiftOnly
            ? {
                shift_start: existingShiftOnly.shift_start,
                shift_end: existingShiftOnly.shift_end,
                normal_daily_working_hours: existingShiftOnly.normal_daily_working_hours,
                break_duration_minutes: existingShiftOnly.break_duration_minutes,
                break_intervals: existingShiftOnly.break_intervals,
                is_break_paid: existingShiftOnly.is_break_paid,
                weekly_off_day: existingShiftOnly.weekly_off_day,
                shift_provenance: existingShiftOnly.shift_provenance,
              }
            : {}),
          ...(userId ? { user_id: userId } : {}),
          effective_to: existingShiftOnly?.effective_to ?? closedEnd,
          allowances: {
            snack_bill_amount:
              existingShiftOnly?.allowances.snack_bill_amount ??
              nonNegFiniteOrNull(prevProfile.snack_bill_rate) ??
              40,
            snack_bill_provenance: existingShiftOnly?.allowances.snack_bill_amount != null
              ? existingShiftOnly.allowances.snack_bill_provenance
              : 'user_entered',
            snack_trigger_condition: existingShiftOnly?.allowances.snack_trigger_condition ?? '',
            night_bill_amount:
              existingShiftOnly?.allowances.night_bill_amount ??
              nonNegFiniteOrNull(prevProfile.night_bill_rate) ??
              100,
            night_bill_provenance: existingShiftOnly?.allowances.night_bill_amount != null
              ? existingShiftOnly.allowances.night_bill_provenance
              : 'user_entered',
            night_trigger_condition: existingShiftOnly?.allowances.night_trigger_condition ?? '',
          },
          compensation: buildCompensationSnapshot({
            profile: prevProfile,
            grade: prevGrade,
            note: 'Initial baseline preserved before compensation change',
          }),
          created_at: existingShiftOnly?.created_at ?? nowIso,
          updated_at: nowIso,
        };
        working = upsertWorkplaceSettingsVersion(working, baselineVersion);
      }
    }

    // Fill any unprotected shift_allowance_only intermediate versions strictly before effectiveFrom
    // so creating a baseline does not get truncated before a shift-only edit and leave a compensation hole.
    const baselineSnapshot = buildCompensationSnapshot({
      profile: prevProfile,
      grade: prevGrade,
      note: 'Historical compensation preserved across shift/allowance rule',
    });
    const backfilledVersions: WorkplaceSettingsVersion[] = [];
    working = working.map((ver) => {
      if (compareIsoDates(ver.effective_from, effectiveFrom) >= 0) return ver;
      if (baselineStart && compareIsoDates(ver.effective_from, baselineStart) < 0) return ver;
      if (hasExplicitCompensationSnapshot(ver)) return ver;
      if (isProtected(ver)) return ver;
      const updated: WorkplaceSettingsVersion = {
        ...ver,
        allowances: {
          ...ver.allowances,
          snack_bill_amount:
            ver.allowances.snack_bill_amount ??
            nonNegFiniteOrNull(prevProfile.snack_bill_rate) ??
            40,
          snack_bill_provenance:
            ver.allowances.snack_bill_amount != null
              ? ver.allowances.snack_bill_provenance
              : 'user_entered',
          night_bill_amount:
            ver.allowances.night_bill_amount ??
            nonNegFiniteOrNull(prevProfile.night_bill_rate) ??
            100,
          night_bill_provenance:
            ver.allowances.night_bill_amount != null
              ? ver.allowances.night_bill_provenance
              : 'user_entered',
        },
        compensation: {
          ...baselineSnapshot,
          adhoc_interim_allowance: ver.compensation.adhoc_interim_allowance,
          adhoc_interim_label: ver.compensation.adhoc_interim_label,
          adhoc_interim_provenance: ver.compensation.adhoc_interim_provenance,
          source_note: ver.compensation.source_note || baselineSnapshot.source_note,
        },
        updated_at: nowIso,
      };
      backfilledVersions.push(updated);
      return updated;
    });
    // Store in outer scope variable via assignment below
    collectedBackfilled.push(...backfilledVersions);
  }

  const sameDayExisting = working.find((v) => v.effective_from === effectiveFrom) ?? null;
  const activeShiftSource =
    sameDayExisting ??
    working
      .filter((v) => compareIsoDates(v.effective_from, effectiveFrom) <= 0)
      .sort((a, b) => compareIsoDates(b.effective_from, a.effective_from))[0] ??
    null;

  const nextVersionId = sameDayExisting?.id ?? `wps-comp-${effectiveFrom}`;
  const candidate: WorkplaceSettingsVersion = {
    id: nextVersionId,
    ...(userId ? { user_id: userId } : {}),
    effective_from: effectiveFrom,
    effective_to: sameDayExisting?.effective_to ?? null,
    shift_start: activeShiftSource?.shift_start ?? null,
    shift_end: activeShiftSource?.shift_end ?? null,
    normal_daily_working_hours: activeShiftSource?.normal_daily_working_hours ?? null,
    break_duration_minutes: activeShiftSource?.break_duration_minutes ?? null,
    break_intervals: activeShiftSource?.break_intervals ?? [],
    is_break_paid: activeShiftSource?.is_break_paid ?? null,
    weekly_off_day: activeShiftSource?.weekly_off_day ?? defaultWeeklyOffDay,
    shift_provenance: activeShiftSource?.shift_provenance ?? 'unverified',
    allowances: {
      snack_bill_amount:
        nonNegFiniteOrNull(nextProfile.snack_bill_rate) ??
        activeShiftSource?.allowances.snack_bill_amount ??
        40,
      snack_bill_provenance: 'user_entered',
      snack_trigger_condition: activeShiftSource?.allowances.snack_trigger_condition ?? '',
      night_bill_amount:
        nonNegFiniteOrNull(nextProfile.night_bill_rate) ??
        activeShiftSource?.allowances.night_bill_amount ??
        100,
      night_bill_provenance: 'user_entered',
      night_trigger_condition: activeShiftSource?.allowances.night_trigger_condition ?? '',
    },
    compensation: buildCompensationSnapshot({
      profile: nextProfile,
      grade: nextGrade,
      note: 'Updated via profile compensation settings',
    }),
    created_at: sameDayExisting?.created_at ?? nowIso,
    updated_at: nowIso,
  };

  if (sameDayExisting && areVersionCompValuesEqual(sameDayExisting, candidate)) {
    const closedVersions = collectClosedVersions(prevById, working, baselineVersion?.id ?? null);
    return {
      versions: working,
      createdVersion: null,
      baselineVersion,
      closedVersions,
      backfilledVersions: collectedBackfilled,
      changed: baselineVersion !== null || closedVersions.length > 0 || collectedBackfilled.length > 0,
      ...(protectedBaselineSkipped ? { protectedBaselineSkipped, skippedProtectedVersionId } : {}),
    };
  }

  const cleanOverrideMonth =
    allowOverrideUnlockedMonth &&
    /^\d{4}-(0[1-9]|1[0-2])$/.test(allowOverrideUnlockedMonth) &&
    effectiveFrom === `${allowOverrideUnlockedMonth}-01` &&
    !paySlips.some((s) => s.locked !== false && s.month_year === allowOverrideUnlockedMonth)
      ? allowOverrideUnlockedMonth
      : null;

  const canOverrideSameDayForUnlockedMonth = (v: WorkplaceSettingsVersion): boolean => {
    if (!cleanOverrideMonth) return false;
    if (v.effective_from !== `${cleanOverrideMonth}-01`) return false;
    if (getLockedPaySlipOverlap(v, paySlips).overlaps) return false;
    const refs = overtimeRecords.filter((o) => o.compensation_version_id === v.id);
    return refs.every((o) => o.date.startsWith(`${cleanOverrideMonth}-`));
  };

  // Never overwrite a same-day version that is already referenced by OT or overlaps a locked PaySlip
  // (unless explicitly overriding the current unlocked month start where all refs stay inside that month).
  if (sameDayExisting && isProtected(sameDayExisting) && !canOverrideSameDayForUnlockedMonth(sameDayExisting)) {
    protectedSameDayBlocked = true;
    skippedProtectedVersionId = sameDayExisting.id;
    const slipOverlap = getLockedPaySlipOverlap(sameDayExisting, paySlips);
    const refDates = Array.from(
      new Set(
        overtimeRecords
          .filter((o) => o.compensation_version_id === sameDayExisting.id)
          .map((o) => o.date)
      )
    ).sort();
    const closedVersions = collectClosedVersions(prevById, working, baselineVersion?.id ?? null);
    return {
      versions: working,
      createdVersion: null,
      baselineVersion,
      closedVersions,
      backfilledVersions: collectedBackfilled,
      changed: baselineVersion !== null || closedVersions.length > 0 || collectedBackfilled.length > 0,
      ...(protectedBaselineSkipped ? { protectedBaselineSkipped } : {}),
      protectedSameDayBlocked,
      skippedProtectedVersionId,
      blockedLockedPaySlipMonths: slipOverlap.lockedMonths,
      blockedReferencedDates: refDates,
    };
  }

  // Validate any earlier open-ended version that upsertWorkplaceSettingsVersion would auto-close.
  // When explicitly recalculating the current unlocked month from YYYY-MM-01, OT records inside
  // that target month will be re-snapshotted onto the new version immediately after, so only
  // OT records outside that month guard closing the previous version at the prior month end.
  const overtimeForCloseCheck = cleanOverrideMonth
    ? overtimeRecords.filter((o) => !o.date.startsWith(`${cleanOverrideMonth}-`))
    : overtimeRecords;
  const candidateNextVersions = upsertWorkplaceSettingsVersion(working, candidate);
  const autoClosed = collectClosedVersions(prevById, candidateNextVersions, nextVersionId).filter(
    (cv) => cv.id !== baselineVersion?.id
  );
  for (const cv of autoClosed) {
    const orig = prevById.get(cv.id);
    if (!orig) continue;
    const closeCheck = canModifyCompensationVersion({
      existingVersion: orig,
      nextVersion: cv,
      overtimeRecords: overtimeForCloseCheck,
      paySlips,
    });
    if (!closeCheck.canModify) {
      // CRITICAL: Never create an overlapping open-ended/mid-month version when the
      // earlier protected version cannot safely close (e.g., locked PaySlip covers the month).
      return {
        versions: existing,
        createdVersion: null,
        baselineVersion: null,
        closedVersions: [],
        backfilledVersions: [],
        changed: false,
        effectiveDateOverlapBlocked: true,
        blockedByVersionId: orig.id,
        blockedLockedPaySlipMonths: closeCheck.lockedPaySlipMonths,
        blockedReferencedDates: closeCheck.referencedDates,
        ...(closeCheck.reason === 'invalid_effective_to_close' && orig.effective_to
          ? { blockedExistingEndDate: orig.effective_to }
          : {}),
        ...(protectedBaselineSkipped ? { protectedBaselineSkipped, skippedProtectedVersionId } : {}),
      };
    }
  }

  const finalBackfilled = collectedBackfilled.map(
    (bv) => candidateNextVersions.find((v) => v.id === bv.id) ?? bv
  );

  return {
    versions: candidateNextVersions,
    createdVersion: candidateNextVersions.find((v) => v.id === nextVersionId) ?? candidate,
    baselineVersion,
    closedVersions: autoClosed,
    backfilledVersions: finalBackfilled,
    changed: true,
    ...(protectedBaselineSkipped ? { protectedBaselineSkipped, skippedProtectedVersionId } : {}),
  };
}

export interface MonthCompensationPeriod {
  versionId: string | null;
  startDate: string;
  endDate: string;
  baseSalary: number | null;
  hourlyOtRate: number | null;
  snackRate: number | null;
  nightRate: number | null;
  attendanceBonus: number | null;
  targetBonus: number | null;
  festivalBonus: number | null;
}

export interface MidMonthCompensationAnalysis {
  monthYear: string;
  periods: MonthCompensationPeriod[];
  hasMidMonthChange: boolean;
  salaryChanged: boolean;
  otRateChanged: boolean;
  allowanceChanged: boolean;
  attendanceBonusChanged: boolean;
  targetBonusChanged: boolean;
  festivalBonusChanged: boolean;
  /** Never invents /26 or /30 proration divisors when salary or bonus changes mid-month. */
  prorationPolicyStatus: 'not_needed' | 'policy_required';
}

function getMonthEndIso(monthYear: string): string {
  const [y, m] = monthYear.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${monthYear}-${String(lastDay).padStart(2, '0')}`;
}

export function detectMidMonthCompensationChanges(params: {
  versions: WorkplaceSettingsVersion[];
  monthYear: string;
  userId?: string | null;
}): MidMonthCompensationAnalysis {
  const { versions, monthYear, userId } = params;
  const empty: MidMonthCompensationAnalysis = {
    monthYear,
    periods: [],
    hasMidMonthChange: false,
    salaryChanged: false,
    otRateChanged: false,
    allowanceChanged: false,
    attendanceBonusChanged: false,
    targetBonusChanged: false,
    festivalBonusChanged: false,
    prorationPolicyStatus: 'not_needed',
  };
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthYear) || versions.length === 0) {
    return empty;
  }

  const monthStart = `${monthYear}-01`;
  const monthEnd = getMonthEndIso(monthYear);
  const overlapping = filterVersionsByOwner(versions, userId)
    .filter((v) => {
      if (compareIsoDates(v.effective_from, monthEnd) > 0) return false;
      if (v.effective_to && compareIsoDates(v.effective_to, monthStart) < 0) return false;
      return true;
    })
    .sort((a, b) => compareIsoDates(a.effective_from, b.effective_from));

  if (overlapping.length <= 1) {
    return empty;
  }

  const periods: MonthCompensationPeriod[] = overlapping.map((v, idx) => {
    const start = compareIsoDates(v.effective_from, monthStart) > 0 ? v.effective_from : monthStart;
    let end = v.effective_to && compareIsoDates(v.effective_to, monthEnd) < 0 ? v.effective_to : monthEnd;
    const next = overlapping[idx + 1];
    if (next) {
      const dayBeforeNext = shiftIsoDateMinusOneDay(next.effective_from);
      if (dayBeforeNext && compareIsoDates(dayBeforeNext, end) < 0) {
        end = dayBeforeNext;
      }
    }
    return {
      versionId: v.id,
      startDate: start,
      endDate: end,
      baseSalary: v.compensation.base_salary ?? null,
      hourlyOtRate: v.compensation.hourly_ot_rate ?? v.compensation.custom_ot_rate ?? null,
      snackRate: v.allowances.snack_bill_amount ?? null,
      nightRate: v.allowances.night_bill_amount ?? null,
      attendanceBonus: v.compensation.attendance_bonus ?? null,
      targetBonus: v.compensation.target_bonus ?? null,
      festivalBonus: v.compensation.festival_bonus ?? null,
    };
  });

  const differs = (values: Array<number | null>): boolean => {
    const defined = values.filter((v): v is number => v !== null);
    if (defined.length <= 1) return false;
    return defined.some((v) => Math.abs(v - defined[0]) > 0.005);
  };

  const salaryChanged = differs(periods.map((p) => p.baseSalary));
  const otRateChanged = differs(periods.map((p) => p.hourlyOtRate));
  const allowanceChanged =
    differs(periods.map((p) => p.snackRate)) || differs(periods.map((p) => p.nightRate));
  const attendanceBonusChanged = differs(periods.map((p) => p.attendanceBonus));
  const targetBonusChanged = differs(periods.map((p) => p.targetBonus));
  const festivalBonusChanged = differs(periods.map((p) => p.festivalBonus));

  const needsPolicy =
    salaryChanged || attendanceBonusChanged || targetBonusChanged || festivalBonusChanged;

  return {
    monthYear,
    periods,
    hasMidMonthChange: true,
    salaryChanged,
    otRateChanged,
    allowanceChanged,
    attendanceBonusChanged,
    targetBonusChanged,
    festivalBonusChanged,
    prorationPolicyStatus: needsPolicy ? 'policy_required' : 'not_needed',
  };
}

function collectClosedVersions(
  prevById: Map<string, WorkplaceSettingsVersion>,
  nextVersions: WorkplaceSettingsVersion[],
  excludeId: string | null
): WorkplaceSettingsVersion[] {
  return nextVersions.filter((nv) => {
    if (excludeId && nv.id === excludeId) return false;
    const prev = prevById.get(nv.id);
    if (!prev) return false;
    return (prev.effective_to ?? null) !== (nv.effective_to ?? null);
  });
}

function getLockedPaySlipOverlap(
  version: Pick<WorkplaceSettingsVersion, 'effective_from' | 'effective_to'>,
  paySlips: PaySlip[]
): {
  overlaps: boolean;
  lockedMonths: string[];
  maxLockedMonthEnd: string | null;
} {
  const lockedMonths = Array.from(
    new Set(
      paySlips
        .filter((s) => s.locked !== false)
        .filter((s) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s.month_year))
        .filter((s) => {
          const mStart = `${s.month_year}-01`;
          const mEnd = getMonthEndIso(s.month_year);
          if (compareIsoDates(version.effective_from, mEnd) > 0) return false;
          if (version.effective_to && compareIsoDates(version.effective_to, mStart) < 0) return false;
          return true;
        })
        .map((s) => s.month_year)
    )
  ).sort();
  const maxLockedMonthEnd =
    lockedMonths.length > 0 ? getMonthEndIso(lockedMonths[lockedMonths.length - 1]) : null;
  return {
    overlaps: lockedMonths.length > 0,
    lockedMonths,
    maxLockedMonthEnd,
  };
}

function areProtectedVersionTermsEqual(
  a: WorkplaceSettingsVersion,
  b: WorkplaceSettingsVersion
): boolean {
  const stableJson = (v: unknown): string => JSON.stringify(v ?? null);
  return (
    a.effective_from === b.effective_from &&
    (a.shift_start ?? null) === (b.shift_start ?? null) &&
    (a.shift_end ?? null) === (b.shift_end ?? null) &&
    (a.normal_daily_working_hours ?? null) === (b.normal_daily_working_hours ?? null) &&
    (a.break_duration_minutes ?? null) === (b.break_duration_minutes ?? null) &&
    stableJson(a.break_intervals ?? []) === stableJson(b.break_intervals ?? []) &&
    (a.is_break_paid ?? null) === (b.is_break_paid ?? null) &&
    a.weekly_off_day === b.weekly_off_day &&
    a.shift_provenance === b.shift_provenance &&
    stableJson(a.allowances) === stableJson(b.allowances) &&
    stableJson(a.compensation) === stableJson(b.compensation)
  );
}

/**
 * Recognizes exceptions raised by the PostgreSQL immutability trigger
 * `trg_prevent_referenced_workplace_version_mutation` (SQLSTATE P0001).
 */
export function isImmutableTriggerError(error: { code?: unknown; message?: unknown } | null | undefined): boolean {
  if (!error) return false;
  const code = typeof error.code === 'string' ? error.code : '';
  const msg = typeof error.message === 'string' ? error.message.toLowerCase() : '';
  if (code === 'P0001') return true;
  return (
    msg.includes('cannot modify historical terms') ||
    msg.includes('cannot delete workplace_settings_versions') ||
    msg.includes('cannot close version') ||
    msg.includes('cannot reopen or alter an already-set effective_to') ||
    msg.includes('cannot rename client_version_id') ||
    msg.includes('cannot change owner user_id') ||
    msg.includes('cannot change workplace_settings_versions.id')
  );
}

export function canDeleteCompensationVersion(params: {
  versionId: string;
  overtimeRecords: OvertimeRecord[];
  paySlips?: PaySlip[];
  version?: WorkplaceSettingsVersion | null;
}): {
  canDelete: boolean;
  reason?: 'referenced_by_overtime' | 'overlaps_locked_payslip';
  referencedOvertimeCount: number;
  referencedDates: string[];
  lockedPaySlipMonths: string[];
} {
  const { versionId, overtimeRecords, paySlips = [], version = null } = params;
  const refs = overtimeRecords.filter((o) => o.compensation_version_id === versionId);
  if (refs.length > 0) {
    return {
      canDelete: false,
      reason: 'referenced_by_overtime',
      referencedOvertimeCount: refs.length,
      referencedDates: Array.from(new Set(refs.map((r) => r.date))).sort(),
      lockedPaySlipMonths: [],
    };
  }
  if (version && paySlips.length > 0) {
    const overlap = getLockedPaySlipOverlap(version, paySlips);
    if (overlap.overlaps) {
      return {
        canDelete: false,
        reason: 'overlaps_locked_payslip',
        referencedOvertimeCount: 0,
        referencedDates: [],
        lockedPaySlipMonths: overlap.lockedMonths,
      };
    }
  }
  return {
    canDelete: true,
    referencedOvertimeCount: 0,
    referencedDates: [],
    lockedPaySlipMonths: [],
  };
}

/**
 * Prevents silently rewriting identity, effective dates, compensation, allowances,
 * or shift rules on versions referenced by historical overtime records or locked PaySlips.
 * Matches the live PostgreSQL trigger `trg_prevent_referenced_workplace_version_mutation`:
 * - Identity fields (id, user_id, created_at) are immutable on ALL versions.
 * - On protected versions, ONLY closing `effective_to` from `null` to a non-null date
 *   that is >= MAX(referenced OT date) and >= MAX(locked PaySlip month-end) is allowed.
 * - Idempotent no-op updates (where only `updated_at` changes) remain allowed.
 */
export function canModifyCompensationVersion(params: {
  existingVersion: WorkplaceSettingsVersion;
  nextVersion: WorkplaceSettingsVersion;
  overtimeRecords: OvertimeRecord[];
  paySlips?: PaySlip[];
}): {
  canModify: boolean;
  reason?:
    | 'immutable_identity'
    | 'referenced_by_overtime'
    | 'overlaps_locked_payslip'
    | 'invalid_effective_to_close';
  referencedOvertimeCount: number;
  referencedDates: string[];
  lockedPaySlipMonths: string[];
} {
  const { existingVersion, nextVersion, overtimeRecords, paySlips = [] } = params;

  if (
    existingVersion.id !== nextVersion.id ||
    (existingVersion.user_id && nextVersion.user_id && existingVersion.user_id !== nextVersion.user_id) ||
    (existingVersion.created_at && nextVersion.created_at && existingVersion.created_at !== nextVersion.created_at)
  ) {
    return {
      canModify: false,
      reason: 'immutable_identity',
      referencedOvertimeCount: 0,
      referencedDates: [],
      lockedPaySlipMonths: [],
    };
  }

  const otRefs = overtimeRecords.filter((o) => o.compensation_version_id === existingVersion.id);
  const referencedDates = Array.from(new Set(otRefs.map((r) => r.date))).sort();
  const maxOtDate = referencedDates.length > 0 ? referencedDates[referencedDates.length - 1] : null;
  const slipOverlap = getLockedPaySlipOverlap(existingVersion, paySlips);
  const hasProtectedRef = otRefs.length > 0 || slipOverlap.overlaps;

  if (!hasProtectedRef) {
    return {
      canModify: true,
      referencedOvertimeCount: 0,
      referencedDates: [],
      lockedPaySlipMonths: [],
    };
  }

  const termsChanged = !areProtectedVersionTermsEqual(existingVersion, nextVersion);
  if (termsChanged) {
    return {
      canModify: false,
      reason: otRefs.length > 0 ? 'referenced_by_overtime' : 'overlaps_locked_payslip',
      referencedOvertimeCount: otRefs.length,
      referencedDates,
      lockedPaySlipMonths: slipOverlap.lockedMonths,
    };
  }

  const oldTo = existingVersion.effective_to ?? null;
  const newTo = nextVersion.effective_to ?? null;
  if (oldTo !== newTo) {
    if (oldTo !== null || newTo === null) {
      return {
        canModify: false,
        reason: 'invalid_effective_to_close',
        referencedOvertimeCount: otRefs.length,
        referencedDates,
        lockedPaySlipMonths: slipOverlap.lockedMonths,
      };
    }
    if (maxOtDate && compareIsoDates(newTo, maxOtDate) < 0) {
      return {
        canModify: false,
        reason: 'invalid_effective_to_close',
        referencedOvertimeCount: otRefs.length,
        referencedDates,
        lockedPaySlipMonths: slipOverlap.lockedMonths,
      };
    }
    if (slipOverlap.maxLockedMonthEnd && compareIsoDates(newTo, slipOverlap.maxLockedMonthEnd) < 0) {
      return {
        canModify: false,
        reason: 'invalid_effective_to_close',
        referencedOvertimeCount: otRefs.length,
        referencedDates,
        lockedPaySlipMonths: slipOverlap.lockedMonths,
      };
    }
  }

  return {
    canModify: true,
    referencedOvertimeCount: otRefs.length,
    referencedDates,
    lockedPaySlipMonths: slipOverlap.lockedMonths,
  };
}

export function analyzeBackdatedVersionImpact(params: {
  effectiveFrom: string;
  effectiveTo?: string | null;
  overtimeRecords: OvertimeRecord[];
  paySlips: PaySlip[];
}): {
  affectedOvertimeDates: string[];
  lockedPaySlipMonths: string[];
  hasLockedPaySlipOverlap: boolean;
} {
  const { effectiveFrom, effectiveTo = null, overtimeRecords, paySlips } = params;
  const affectedOvertimeDates = Array.from(
    new Set(
      overtimeRecords
        .filter((o) => {
          if (compareIsoDates(o.date, effectiveFrom) < 0) return false;
          if (effectiveTo && compareIsoDates(o.date, effectiveTo) > 0) return false;
          return true;
        })
        .map((o) => o.date)
    )
  ).sort();

  const lockedPaySlipMonths = Array.from(
    new Set(
      paySlips
        .filter((s) => s.locked !== false)
        .filter((s) => {
          const mStart = `${s.month_year}-01`;
          const mEnd = getMonthEndIso(s.month_year);
          if (compareIsoDates(effectiveFrom, mEnd) > 0) return false;
          if (effectiveTo && compareIsoDates(effectiveTo, mStart) < 0) return false;
          return true;
        })
        .map((s) => s.month_year)
    )
  ).sort();

  return {
    affectedOvertimeDates,
    lockedPaySlipMonths,
    hasLockedPaySlipOverlap: lockedPaySlipMonths.length > 0,
  };
}

export type HistoricalOvertimeClassification =
  | 'reliably_verified'
  | 'partially_verified'
  | 'unknown_legacy';

export function classifyHistoricalOvertimeRecord(
  record: OvertimeRecord
): {
  classification: HistoricalOvertimeClassification;
  missingFields: string[];
} {
  const missing: string[] = [];
  if (record.applied_hourly_ot_rate == null) missing.push('applied_hourly_ot_rate');
  if (record.pure_ot_amount == null) missing.push('pure_ot_amount');
  if (record.compensation_version_id == null) missing.push('compensation_version_id');
  if (record.snack_bill && record.applied_snack_rate == null && record.snack_allowance_amount == null) {
    missing.push('applied_snack_rate');
  }
  if (record.night_bill && record.applied_night_rate == null && record.night_allowance_amount == null) {
    missing.push('applied_night_rate');
  }

  if (record.rate_provenance === 'snapshot_verified' && missing.length === 0) {
    return { classification: 'reliably_verified', missingFields: [] };
  }
  if (
    record.rate_provenance === 'effective_version' ||
    record.rate_provenance === 'legacy_verified' ||
    record.applied_hourly_ot_rate != null ||
    record.pure_ot_amount != null
  ) {
    return { classification: 'partially_verified', missingFields: missing };
  }
  return { classification: 'unknown_legacy', missingFields: missing };
}

export function mapWorkplaceVersionToSupabaseRow(
  userId: string,
  version: WorkplaceSettingsVersion
): Record<string, unknown> {
  return {
    user_id: userId,
    client_version_id: version.id,
    effective_from: version.effective_from,
    effective_to: version.effective_to ?? null,
    shift_start: version.shift_start ?? null,
    shift_end: version.shift_end ?? null,
    normal_daily_working_hours: version.normal_daily_working_hours ?? null,
    break_duration_minutes: version.break_duration_minutes ?? null,
    break_intervals: version.break_intervals ?? [],
    is_break_paid: version.is_break_paid ?? null,
    weekly_off_day: version.weekly_off_day,
    shift_provenance: version.shift_provenance,
    allowances: version.allowances,
    compensation: version.compensation,
    updated_at: version.updated_at ?? new Date().toISOString(),
  };
}

export function mapSupabaseRowToWorkplaceVersion(
  row: Record<string, unknown>
): WorkplaceSettingsVersion | null {
  const clientId =
    typeof row.client_version_id === 'string' && row.client_version_id.trim()
      ? row.client_version_id.trim()
      : typeof row.id === 'string'
        ? row.id
        : '';
  if (!clientId) return null;
  return normalizeWorkplaceSettingsVersion({
    ...row,
    id: clientId,
    user_id: typeof row.user_id === 'string' ? row.user_id : undefined,
  });
}

export function mergeCloudAndLocalWorkplaceVersions(params: {
  cloudVersions: WorkplaceSettingsVersion[];
  localVersions: WorkplaceSettingsVersion[];
  pendingUpsertIds?: ReadonlySet<string>;
  pendingDeleteIds?: ReadonlySet<string>;
}): WorkplaceSettingsVersion[] {
  const {
    cloudVersions,
    localVersions,
    pendingUpsertIds = new Set<string>(),
    pendingDeleteIds = new Set<string>(),
  } = params;

  const mergedMap = new Map<string, WorkplaceSettingsVersion>();
  for (const lv of localVersions) {
    if (pendingDeleteIds.has(lv.id)) continue;
    mergedMap.set(lv.id, lv);
  }
  for (const cv of cloudVersions) {
    // Never let stale cloud rows resurrect a pending offline delete
    // or overwrite a pending offline upsert before sync replay finishes.
    if (pendingDeleteIds.has(cv.id)) continue;
    if (pendingUpsertIds.has(cv.id) && mergedMap.has(cv.id)) continue;
    mergedMap.set(cv.id, cv);
  }
  return Array.from(mergedMap.values()).sort((a, b) =>
    compareIsoDates(a.effective_from, b.effective_from)
  );
}

/**
 * Returns YYYY-MM-01 for any valid ISO date (YYYY-MM-DD) or month string (YYYY-MM).
 */
export function getMonthStartIso(dateOrMonth: string): string {
  const match = /^(\d{4})-(0[1-9]|1[0-2])/.exec((dateOrMonth ?? '').trim());
  if (!match) return dateOrMonth;
  return `${match[1]}-${match[2]}-01`;
}

/**
 * Returns the 1st day of the following month (YYYY-MM-01), rolling over December to January.
 */
export function getNextMonthStartIso(dateOrMonth: string): string {
  const match = /^(\d{4})-(0[1-9]|1[0-2])/.exec((dateOrMonth ?? '').trim());
  if (!match) return dateOrMonth;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month === 12) return `${year + 1}-01-01`;
  return `${year}-${String(month + 1).padStart(2, '0')}-01`;
}

/**
 * Safely recalculates overtime snapshot records ONLY for one explicitly selected
 * unlocked month (e.g., when a worker chooses "Apply from Current Month").
 *
 * - Strictly refuses to touch any month that has a locked PaySlip.
 * - Never modifies OT records from earlier or later months.
 * - Never modifies OT records owned by another user.
 */
export function recalculateUnlockedMonthOvertimeSnapshots(params: {
  overtimeRecords: OvertimeRecord[];
  monthYear: string;
  userId?: string | null;
  hourlyOtRate: number;
  snackRate: number;
  nightRate: number;
  compensationVersionId: string | null;
  paySlips?: PaySlip[];
  calculationVersion?: string;
}): {
  updatedOvertime: OvertimeRecord[];
  changedRecords: OvertimeRecord[];
  blockedByLockedPaySlip: boolean;
} {
  const {
    overtimeRecords,
    monthYear,
    userId,
    hourlyOtRate,
    snackRate,
    nightRate,
    compensationVersionId,
    paySlips = [],
    calculationVersion = OVERTIME_CALCULATION_VERSION,
  } = params;

  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthYear)) {
    return { updatedOvertime: overtimeRecords, changedRecords: [], blockedByLockedPaySlip: false };
  }

  const isLocked = paySlips.some(
    (s) =>
      s.locked !== false &&
      s.month_year === monthYear &&
      (!userId || !s.user_id || s.user_id === userId)
  );
  if (isLocked) {
    return { updatedOvertime: overtimeRecords, changedRecords: [], blockedByLockedPaySlip: true };
  }

  const safeOtRate = nonNegFiniteOrNull(hourlyOtRate) ?? 0;
  const safeSnackRate = nonNegFiniteOrNull(snackRate) ?? 0;
  const safeNightRate = nonNegFiniteOrNull(nightRate) ?? 0;
  const changedRecords: OvertimeRecord[] = [];
  const monthPrefix = `${monthYear}-`;

  const updatedOvertime = overtimeRecords.map((rec) => {
    if (!rec.date || !rec.date.startsWith(monthPrefix)) return rec;
    if (userId && rec.user_id && rec.user_id !== userId) return rec;
    const clampedHours = Math.min(16, Math.max(0, Number.isFinite(rec.hours) ? rec.hours : 0));
    const pureOtAmount = round2(clampedHours * safeOtRate);
    const snackAllowanceAmount = rec.snack_bill ? round2(safeSnackRate) : 0;
    const nightAllowanceAmount = rec.night_bill ? round2(safeNightRate) : 0;
    const total = round2(pureOtAmount + snackAllowanceAmount + nightAllowanceAmount);

    const updated: OvertimeRecord = {
      ...rec,
      applied_hourly_ot_rate: safeOtRate,
      applied_snack_rate: safeSnackRate,
      applied_night_rate: safeNightRate,
      pure_ot_amount: pureOtAmount,
      snack_allowance_amount: snackAllowanceAmount,
      night_allowance_amount: nightAllowanceAmount,
      calculated_amount: total,
      compensation_version_id: compensationVersionId,
      rate_provenance: 'snapshot_verified',
      calculation_version: calculationVersion,
    };
    changedRecords.push(updated);
    return updated;
  });

  return {
    updatedOvertime,
    changedRecords,
    blockedByLockedPaySlip: false,
  };
}

export interface JobEditCompensationDefaults {
  wage_schedule_id: string;
  employment_category: WorkerProfile['employment_category'];
  grade_id: string | null;
  base_salary: number;
  contract_basic_wage: number | null;
  custom_ot_rate: number | null;
  dearness_allowance: number;
  snack_bill_rate: number;
  night_bill_rate: number;
  attendance_bonus: number;
  target_bonus: number;
  festival_bonus: number;
  sourceVersionId: string | null;
  sourceEffectiveFrom: string | null;
  hasTargetVersion: boolean;
  isFromFutureScheduledVersion: boolean;
}

/**
 * Resolves the exact saved compensation values to prefill in Edit Job Details
 * for a chosen `targetDate` (e.g., Next Month `2027-01-01` or Current Month `2026-12-01`).
 *
 * Ensures repeated edits like:
 *   Dec active: snack 40, OT 100
 *   1st edit for Jan: snack 50, OT 110
 *   2nd edit for Jan: change only OT -> 120
 * automatically keep snack = 50 (never silently reverting untouched fields to Dec's 40).
 */
export function resolveJobEditCompensationDefaults(params: {
  versions?: WorkplaceSettingsVersion[];
  targetDate: string;
  todayIso: string;
  userId?: string | null;
  profile: Partial<WorkerProfile>;
  defaultSnackRate?: number;
  defaultNightRate?: number;
}): JobEditCompensationDefaults {
  const {
    versions = [],
    targetDate,
    todayIso,
    userId,
    profile,
    defaultSnackRate = 40,
    defaultNightRate = 100,
  } = params;

  const ownerVersions = userId ? filterVersionsByOwner(versions, userId) : versions;
  const resolved = resolveWorkplaceSettingsForDate({
    versions: ownerVersions,
    referenceDate: targetDate,
    profileFallback: {
      snack_bill_rate: profile.snack_bill_rate,
      night_bill_rate: profile.night_bill_rate,
      dearness_allowance: profile.dearness_allowance,
      contract_basic_wage: profile.contract_basic_wage,
    },
  });

  const active = resolved.activeVersion;
  const isFutureScheduled = Boolean(
    active && todayIso && compareIsoDates(active.effective_from, todayIso) > 0
  );
  const hasExplicitComp = hasExplicitCompensationSnapshot(active);
  const shouldReadFromVersion = Boolean(active && (isFutureScheduled || hasExplicitComp));
  const comp = shouldReadFromVersion ? active?.compensation : undefined;

  const baseProfile: JobEditCompensationDefaults = {
    wage_schedule_id: profile.wage_schedule_id ?? 'rmg-2023',
    employment_category: profile.employment_category ?? 'worker',
    grade_id: profile.grade_id ?? null,
    base_salary: nonNegFiniteOrNull(profile.base_salary) ?? 0,
    contract_basic_wage: posFiniteOrNull(profile.contract_basic_wage),
    custom_ot_rate: posFiniteOrNull(profile.custom_ot_rate),
    dearness_allowance: nonNegFiniteOrNull(profile.dearness_allowance) ?? 0,
    snack_bill_rate: nonNegFiniteOrNull(profile.snack_bill_rate) ?? defaultSnackRate,
    night_bill_rate: nonNegFiniteOrNull(profile.night_bill_rate) ?? defaultNightRate,
    attendance_bonus: nonNegFiniteOrNull(profile.attendance_bonus) ?? 0,
    target_bonus: nonNegFiniteOrNull(profile.target_bonus) ?? 0,
    festival_bonus: nonNegFiniteOrNull(profile.festival_bonus) ?? 0,
    sourceVersionId: shouldReadFromVersion && active ? active.id : null,
    sourceEffectiveFrom: shouldReadFromVersion && active ? active.effective_from : null,
    hasTargetVersion: shouldReadFromVersion,
    isFromFutureScheduledVersion: Boolean(shouldReadFromVersion && isFutureScheduled),
  };

  if (!shouldReadFromVersion || !active) {
    return baseProfile;
  }

  const versionSnack = nonNegFiniteOrNull(active.allowances.snack_bill_amount);
  const versionNight = nonNegFiniteOrNull(active.allowances.night_bill_amount);

  return {
    wage_schedule_id:
      comp && typeof comp.wage_schedule_id === 'string' && comp.wage_schedule_id.trim()
        ? comp.wage_schedule_id
        : baseProfile.wage_schedule_id,
    employment_category: baseProfile.employment_category,
    grade_id:
      comp && comp.grade_id !== undefined ? comp.grade_id ?? null : baseProfile.grade_id,
    base_salary: nonNegFiniteOrNull(comp?.base_salary) ?? baseProfile.base_salary,
    contract_basic_wage:
      comp && comp.contract_basic_wage !== undefined
        ? posFiniteOrNull(comp.contract_basic_wage)
        : baseProfile.contract_basic_wage,
    custom_ot_rate:
      comp && comp.custom_ot_rate !== undefined
        ? posFiniteOrNull(comp.custom_ot_rate)
        : baseProfile.custom_ot_rate,
    dearness_allowance:
      nonNegFiniteOrNull(comp?.da_component) ?? baseProfile.dearness_allowance,
    snack_bill_rate: versionSnack ?? baseProfile.snack_bill_rate,
    night_bill_rate: versionNight ?? baseProfile.night_bill_rate,
    attendance_bonus:
      nonNegFiniteOrNull(comp?.attendance_bonus) ?? baseProfile.attendance_bonus,
    target_bonus: nonNegFiniteOrNull(comp?.target_bonus) ?? baseProfile.target_bonus,
    festival_bonus: nonNegFiniteOrNull(comp?.festival_bonus) ?? baseProfile.festival_bonus,
    sourceVersionId: active.id,
    sourceEffectiveFrom: active.effective_from,
    hasTargetVersion: true,
    isFromFutureScheduledVersion: isFutureScheduled,
  };
}

export interface JobEditCompDraftValues {
  wage_schedule_id: string;
  employment_category: WorkerProfile['employment_category'];
  grade_id: string | null;
  base_salary: number;
  contract_basic_wage: number | null;
  custom_ot_rate: number | null;
  dearness_allowance: number;
  snack_bill_rate: number;
  night_bill_rate: number;
  attendance_bonus: number;
  target_bonus: number;
  festival_bonus: number;
}

/**
 * Compares the Edit Job Details form values against the resolved baseline
 * for the selected effective date (so both forward updates and reverts back
 * to active-month values are detected accurately).
 */
export function hasJobEditCompChanged(
  baseline: JobEditCompensationDefaults,
  draft: JobEditCompDraftValues
): boolean {
  const numEq = (a: unknown, b: unknown) =>
    (nonNegFiniteOrNull(a) ?? null) === (nonNegFiniteOrNull(b) ?? null);
  return (
    draft.wage_schedule_id !== baseline.wage_schedule_id ||
    draft.employment_category !== baseline.employment_category ||
    (draft.grade_id || null) !== (baseline.grade_id || null) ||
    !numEq(draft.base_salary, baseline.base_salary) ||
    (draft.employment_category === 'employee' &&
      (posFiniteOrNull(draft.contract_basic_wage) ?? null) !==
        (posFiniteOrNull(baseline.contract_basic_wage) ?? null)) ||
    (posFiniteOrNull(draft.custom_ot_rate) ?? null) !==
      (posFiniteOrNull(baseline.custom_ot_rate) ?? null) ||
    !numEq(draft.dearness_allowance, baseline.dearness_allowance) ||
    !numEq(draft.snack_bill_rate, baseline.snack_bill_rate) ||
    !numEq(draft.night_bill_rate, baseline.night_bill_rate) ||
    !numEq(draft.attendance_bonus, baseline.attendance_bonus) ||
    !numEq(draft.target_bonus, baseline.target_bonus) ||
    !numEq(draft.festival_bonus, baseline.festival_bonus)
  );
}

/**
 * Checks whether `nextProfile` differs from the saved compensation version
 * effective on `effectiveFrom` (including reverting a scheduled future rule
 * back to the current active profile's values).
 */
export function hasCompensationDiffAgainstTargetDate(params: {
  versions?: WorkplaceSettingsVersion[];
  effectiveFrom: string;
  todayIso: string;
  userId?: string | null;
  nextProfile: WorkerProfile;
  defaultSnackRate?: number;
  defaultNightRate?: number;
}): boolean {
  const {
    versions = [],
    effectiveFrom,
    todayIso,
    userId,
    nextProfile,
    defaultSnackRate = 40,
    defaultNightRate = 100,
  } = params;
  const baseline = resolveJobEditCompensationDefaults({
    versions,
    targetDate: effectiveFrom,
    todayIso,
    userId,
    profile: nextProfile,
    defaultSnackRate,
    defaultNightRate,
  });
  if (!baseline.hasTargetVersion) return false;
  return hasJobEditCompChanged(baseline, {
    wage_schedule_id: nextProfile.wage_schedule_id ?? 'rmg-2023',
    employment_category: nextProfile.employment_category ?? 'worker',
    grade_id: nextProfile.grade_id ?? null,
    base_salary: nonNegFiniteOrNull(nextProfile.base_salary) ?? 0,
    contract_basic_wage: posFiniteOrNull(nextProfile.contract_basic_wage),
    custom_ot_rate: posFiniteOrNull(nextProfile.custom_ot_rate),
    dearness_allowance: nonNegFiniteOrNull(nextProfile.dearness_allowance) ?? 0,
    snack_bill_rate: nonNegFiniteOrNull(nextProfile.snack_bill_rate) ?? defaultSnackRate,
    night_bill_rate: nonNegFiniteOrNull(nextProfile.night_bill_rate) ?? defaultNightRate,
    attendance_bonus: nonNegFiniteOrNull(nextProfile.attendance_bonus) ?? 0,
    target_bonus: nonNegFiniteOrNull(nextProfile.target_bonus) ?? 0,
    festival_bonus: nonNegFiniteOrNull(nextProfile.festival_bonus) ?? 0,
  });
}

/**
 * Merges ONLY the fields the user explicitly edited (`dirtyFields`) onto an
 * existing scheduled future compensation baseline — keeping the Edit Job Details
 * input boxes showing the CURRENT active values while ensuring repeat edits for
 * Next Month never revert untouched scheduled fields back to current values.
 */
export function mergeDirtyCompFieldsOntoTarget(params: {
  targetBaseline: JobEditCompensationDefaults;
  draft: JobEditCompDraftValues;
  dirtyFields: ReadonlySet<string>;
}): JobEditCompDraftValues {
  const { targetBaseline, draft, dirtyFields } = params;
  if (!targetBaseline.hasTargetVersion) {
    return draft;
  }
  const pick = <K extends keyof JobEditCompDraftValues>(key: K): JobEditCompDraftValues[K] =>
    dirtyFields.has(key) ? draft[key] : (targetBaseline[key] as JobEditCompDraftValues[K]);

  return {
    wage_schedule_id: pick('wage_schedule_id'),
    employment_category: pick('employment_category'),
    grade_id: pick('grade_id'),
    base_salary: pick('base_salary'),
    contract_basic_wage: pick('contract_basic_wage'),
    custom_ot_rate: pick('custom_ot_rate'),
    dearness_allowance: pick('dearness_allowance'),
    snack_bill_rate: pick('snack_bill_rate'),
    night_bill_rate: pick('night_bill_rate'),
    attendance_bonus: pick('attendance_bonus'),
    target_bonus: pick('target_bonus'),
    festival_bonus: pick('festival_bonus'),
  };
}
