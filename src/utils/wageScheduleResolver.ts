import {
  WAGE_SCHEDULES_METADATA,
  WAGE_SCHEDULE_REGISTRY,
  type VersionedWageScheduleRecord,
} from '../data/rmgReference';
import type {
  EmploymentCategory,
  LegalWageScheduleStatus,
  WageScheduleId,
  WorkerProfile,
} from '../types/rmg';

export const DEFAULT_LEGAL_WAGE_SCHEDULE_ID: WageScheduleId = 'rmg-2023';

export type ScheduleResolutionWarning =
  | 'draft_wage_schedule_selected'
  | 'historical_schedule_missing'
  | 'unknown_wage_schedule'
  | 'employee_category_no_statutory_grade';

export interface ScheduleResolutionResult {
  schedule: VersionedWageScheduleRecord | null;
  effectiveScheduleId: WageScheduleId | null;
  isLegallyEffective: boolean;
  warnings: ScheduleResolutionWarning[];
}

export interface EmployerCompensationOverrides {
  hasCustomBaseSalary: boolean;
  baseSalary: number;
  hasCustomOtRate: boolean;
  customOtRate: number | null;
  dearnessAllowance: number;
  snackBillRate: number | null;
  nightBillRate: number | null;
  attendanceBonus: number;
  targetBonus: number;
  festivalBonus: number;
  /** Always false: user-entered compensation overrides are never legally verified statutory rates. */
  isStatutoryVerified: false;
}

const KNOWN_SCHEDULE_IDS: ReadonlySet<string> = new Set(['rmg-2023', 'rmg-2026']);

export function normalizeWageScheduleId(raw: unknown): WageScheduleId | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return KNOWN_SCHEDULE_IDS.has(trimmed) ? (trimmed as WageScheduleId) : null;
}

export function normalizeEmploymentCategory(raw: unknown): EmploymentCategory {
  return raw === 'employee' ? 'employee' : 'worker';
}

export function isLegallyEffectiveStatus(status: LegalWageScheduleStatus | undefined): boolean {
  return status === 'verified_gazetted';
}

/**
 * Returns true ONLY when the schedule has legal status `verified_gazetted`, has a valid
 * `effective_from <= isoDate`, and has not expired (`!effective_to || isoDate <= effective_to`).
 * Draft, proposed, superseded, and unverified schedules ALWAYS return false.
 */
export function isScheduleLegallyEffective(
  schedule: Pick<
    VersionedWageScheduleRecord,
    'legal_status' | 'effective_from' | 'effective_to'
  >,
  onIsoDate: string
): boolean {
  if (!isLegallyEffectiveStatus(schedule.legal_status)) return false;
  if (!schedule.effective_from || !/^\d{4}-\d{2}-\d{2}$/.test(schedule.effective_from)) {
    return false;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(onIsoDate)) return false;
  if (onIsoDate < schedule.effective_from) return false;
  if (schedule.effective_to && /^\d{4}-\d{2}-\d{2}$/.test(schedule.effective_to)) {
    if (onIsoDate > schedule.effective_to) return false;
  }
  return true;
}

/**
 * Selects the latest legally effective schedule for a given ISO date and employment category.
 * NEVER selects a draft, proposed, superseded, or unverified schedule merely because it has a newer year.
 */
export function resolveEffectiveScheduleForDate(params: {
  date: string;
  employmentCategory?: EmploymentCategory;
  registry?: VersionedWageScheduleRecord[];
}): VersionedWageScheduleRecord | null {
  const { date, employmentCategory = 'worker', registry = WAGE_SCHEDULE_REGISTRY } = params;
  const effectiveMatches = registry
    .filter((rec) => rec.employment_category === employmentCategory)
    .filter((rec) => isScheduleLegallyEffective(rec, date))
    .sort((a, b) => {
      const fromCmp = (b.effective_from ?? '').localeCompare(a.effective_from ?? '');
      if (fromCmp !== 0) return fromCmp;
      return b.published_date.localeCompare(a.published_date);
    });
  return effectiveMatches[0] ?? null;
}

/**
 * Resolves the wage schedule for a salary calculation period.
 * - If an explicit known `requestedScheduleId` is provided, honors it and emits a warning if draft/proposed.
 * - If an unknown `requestedScheduleId` is provided, emits `unknown_wage_schedule` and falls back to the
 *   legally effective schedule for `periodDate` (never silently activating a draft).
 * - If no override is provided, selects the legally effective schedule for `periodDate`.
 * - For `employee` category without an explicit grade table override, emits
 *   `employee_category_no_statutory_grade` so employer-specific contract pay is used transparently.
 */
export function resolveScheduleForCalculation(params: {
  periodDate: string;
  requestedScheduleId?: string | null;
  employmentCategory?: EmploymentCategory;
  registry?: VersionedWageScheduleRecord[];
}): ScheduleResolutionResult {
  const {
    periodDate,
    requestedScheduleId,
    employmentCategory = 'worker',
    registry = WAGE_SCHEDULE_REGISTRY,
  } = params;
  const warnings: ScheduleResolutionWarning[] = [];

  if (requestedScheduleId !== undefined && requestedScheduleId !== null && String(requestedScheduleId).trim() !== '') {
    const normalized = normalizeWageScheduleId(requestedScheduleId);
    if (!normalized) {
      warnings.push('unknown_wage_schedule');
    } else {
      const matched = registry.find((r) => r.scheduleId === normalized && r.employment_category === 'worker') ?? null;
      if (matched) {
        const effectiveNow = isScheduleLegallyEffective(matched, periodDate);
        if (effectiveNow) {
          return {
            schedule: matched,
            effectiveScheduleId: normalized,
            isLegallyEffective: true,
            warnings,
          };
        }
        if (matched.legal_status === 'draft' || matched.legal_status === 'proposed') {
          warnings.push('draft_wage_schedule_selected');
          return {
            schedule: matched,
            effectiveScheduleId: normalized,
            isLegallyEffective: false,
            warnings,
          };
        }
        // Historical period before a verified_gazetted schedule took effect (or after expiry):
        // do NOT silently apply the schedule as legally effective.
        warnings.push('historical_schedule_missing');
        return {
          schedule: null,
          effectiveScheduleId: null,
          isLegallyEffective: false,
          warnings,
        };
      }
      warnings.push('unknown_wage_schedule');
    }
  }

  if (employmentCategory === 'employee') {
    const staffSched = resolveEffectiveScheduleForDate({
      date: periodDate,
      employmentCategory: 'employee',
      registry,
    });
    warnings.push('employee_category_no_statutory_grade');
    return {
      schedule: staffSched,
      effectiveScheduleId: null,
      isLegallyEffective: Boolean(staffSched && isScheduleLegallyEffective(staffSched, periodDate)),
      warnings,
    };
  }

  const effective = resolveEffectiveScheduleForDate({
    date: periodDate,
    employmentCategory: 'worker',
    registry,
  });

  if (!effective) {
    warnings.push('historical_schedule_missing');
    return {
      schedule: null,
      effectiveScheduleId: null,
      isLegallyEffective: false,
      warnings,
    };
  }

  return {
    schedule: effective,
    effectiveScheduleId: effective.scheduleId ?? null,
    isLegallyEffective: true,
    warnings,
  };
}

/**
 * Separates user-entered employer-specific compensation overrides from statutory wage schedules.
 * User-entered figures are always tagged `isStatutoryVerified: false`.
 */
export function buildEmployerCompensationProfile(
  profile: Pick<
    WorkerProfile,
    | 'base_salary'
    | 'custom_ot_rate'
    | 'dearness_allowance'
    | 'snack_bill_rate'
    | 'night_bill_rate'
    | 'attendance_bonus'
    | 'target_bonus'
    | 'festival_bonus'
  >
): EmployerCompensationOverrides {
  const numOrZero = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0;
  const positiveOrNull = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
  const nonNegOrNull = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;

  return {
    hasCustomBaseSalary: numOrZero(profile.base_salary) > 0,
    baseSalary: numOrZero(profile.base_salary),
    hasCustomOtRate: positiveOrNull(profile.custom_ot_rate) !== null,
    customOtRate: positiveOrNull(profile.custom_ot_rate),
    dearnessAllowance: numOrZero(profile.dearness_allowance),
    snackBillRate: nonNegOrNull(profile.snack_bill_rate),
    nightBillRate: nonNegOrNull(profile.night_bill_rate),
    attendanceBonus: numOrZero(profile.attendance_bonus),
    targetBonus: numOrZero(profile.target_bonus),
    festivalBonus: numOrZero(profile.festival_bonus),
    isStatutoryVerified: false,
  };
}

export function isDraftWageScheduleId(scheduleId?: WageScheduleId | null): boolean {
  if (!scheduleId) return false;
  const meta = WAGE_SCHEDULES_METADATA[scheduleId];
  return meta?.legal_status === 'draft' || meta?.legal_status === 'proposed';
}
