import type {
  ConfigProvenance,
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
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100) / 100;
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

  return {
    id,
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
    },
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
        .sort((a, b) => compareIsoDates(b.effective_from, a.effective_from))
    : [];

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
