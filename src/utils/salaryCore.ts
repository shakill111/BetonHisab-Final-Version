import type {
  AttendanceRecord,
  EmploymentCategory,
  LeaveRequest,
  OvertimeRecord,
  WageGrade,
  WageScheduleId,
} from '../types/rmg';
import {
  getEmployeeGradesForSchedule,
  isCustomGradeId,
  resolveGradeFromSchedule,
} from '../data/rmgReference';
import { ACTIVE_LEAVE_STATUSES, expandLeaveDates } from './leaveHolidayEngine';

export const RMG_MONTHLY_OT_DIVISOR = 208; // 26 working days * 8 hours/day (BLA Sec. 108 & Rule 102)
export const DEFAULT_SNACK_BILL_BDT = 40;
export const DEFAULT_NIGHT_BILL_BDT = 100;
export const DEFAULT_ATTENDANCE_BONUS_MIN_PRESENT_DAYS = 26;
export const STANDARD_SHIFT_END_MINUTES = 17 * 60; // 5:00 PM standard RMG off-time
export const MAX_DAILY_OT_HOURS = 16;

export type OtCalculationMode = 'auto' | 'live';

/**
 * Safely coerces any numeric input to a non-negative finite number.
 * Eliminates NaN, Infinity, negative inputs, and -0 propagation.
 */
export function toNonNegativeFinite(value: unknown, fallback = 0): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num < 0) {
    return Object.is(fallback, -0) || !Number.isFinite(fallback) || fallback < 0 ? 0 : fallback;
  }
  return Object.is(num, -0) ? 0 : num;
}

/**
 * Single authoritative currency rounding helper (symmetric half-up to 2 decimal places).
 * Never returns NaN, Infinity, or -0.
 */
export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const sign = value < 0 ? -1 : 1;
  const rounded = (sign * Math.round((Math.abs(value) + Number.EPSILON) * 100)) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Exact calendar day count for a given 1-based month and year (handles leap years: 28, 29, 30, 31).
 */
export function getDaysInCalendarMonth(month: number, year: number): number {
  const safeMonth = Math.max(1, Math.min(12, Math.round(month)));
  const safeYear = Number.isFinite(year) && year > 0 ? Math.round(year) : 2026;
  return new Date(Date.UTC(safeYear, safeMonth, 0)).getUTCDate();
}

/**
 * Resolves the effective wage grade using explicit schedule when requested.
 * Never maps Employees to Worker Schedule "Ka" grades, and never mutates locked historical PaySlip snapshots.
 */
export function resolveEffectiveWageGrade(params: {
  grade?: Pick<
    WageGrade,
    'basic_wage' | 'house_rent' | 'medical' | 'conveyance' | 'food' | 'unallocated_gross' | 'is_contractual_unverified'
  >;
  gradeId?: string | null;
  baseSalary?: number;
  wageScheduleId?: WageScheduleId;
  customOtRate?: number | null;
  employmentCategory?: EmploymentCategory;
}): Pick<
  WageGrade,
  'basic_wage' | 'house_rent' | 'medical' | 'conveyance' | 'food' | 'unallocated_gross' | 'is_contractual_unverified'
> | undefined {
  if (params.employmentCategory === 'employee') {
    if (params.grade && !params.grade.is_contractual_unverified && !params.wageScheduleId) {
      return params.grade;
    }
    if (params.wageScheduleId && params.gradeId && !isCustomGradeId(params.gradeId)) {
      const staffGrades = getEmployeeGradesForSchedule(params.wageScheduleId);
      const matched = staffGrades.find((g) => g.id === params.gradeId);
      if (matched) return matched;
    }
    if (params.grade && !params.grade.is_contractual_unverified) {
      return params.grade;
    }
    return undefined;
  }

  if (params.grade && !params.wageScheduleId) {
    return params.grade;
  }
  if (params.wageScheduleId) {
    return resolveGradeFromSchedule(
      params.gradeId,
      toNonNegativeFinite(params.baseSalary),
      params.wageScheduleId,
      params.customOtRate
    );
  }
  return params.grade;
}

/**
 * Computes gross monthly wage sum from grade line items (including optional unallocated contractual gross).
 */
export function calculateGrossFromGrade(
  grade: Pick<
    WageGrade,
    'basic_wage' | 'house_rent' | 'medical' | 'conveyance' | 'food' | 'unallocated_gross'
  >
): number {
  return roundCurrency(
    toNonNegativeFinite(grade.basic_wage) +
      toNonNegativeFinite(grade.house_rent) +
      toNonNegativeFinite(grade.medical) +
      toNonNegativeFinite(grade.conveyance) +
      toNonNegativeFinite(grade.food) +
      toNonNegativeFinite(grade.unallocated_gross)
  );
}

/**
 * Standard Bangladesh RMG Overtime Formula (BLA Sec. 108 & Labour Rules 2015 Rule 102):
 * hourly_ot_rate = ((basic_wage + dearness_allowance) / 208) * 2
 * Excludes house rent, medical, conveyance, and food allowances from the OT base.
 * Respects employer-overridden custom_ot_rate when strictly positive.
 */
export function calculateHourlyOtRate(
  basicWage: number,
  customOtRate?: number | null,
  dearnessAllowance = 0
): number {
  if (typeof customOtRate === 'number' && Number.isFinite(customOtRate) && customOtRate > 0) {
    return roundCurrency(customOtRate);
  }
  const safeBasic = toNonNegativeFinite(basicWage);
  if (safeBasic <= 0) {
    return 0;
  }
  const safeDearness = toNonNegativeFinite(dearnessAllowance);
  const rate = ((safeBasic + safeDearness) / RMG_MONTHLY_OT_DIVISOR) * 2;
  return roundCurrency(rate);
}

/**
 * Resolves the effective hourly OT rate without automatically applying the
 * Worker statutory (/208 * 2) formula to unverified contractual Employees.
 * For unverified contractual grades, zero means "not configured / unknown",
 * not proof of legal non-entitlement.
 */
export function resolveEffectiveHourlyOtRate(params: {
  basicWage: number;
  customOtRate?: number | null;
  dearnessAllowance?: number | null;
  isContractualUnverified?: boolean;
}): number {
  if (params.isContractualUnverified) {
    return typeof params.customOtRate === 'number' &&
      Number.isFinite(params.customOtRate) &&
      params.customOtRate > 0
      ? roundCurrency(params.customOtRate)
      : 0;
  }
  return calculateHourlyOtRate(
    params.basicWage,
    params.customOtRate,
    params.dearnessAllowance ?? 0
  );
}

/**
 * Daily OT amount calculation clamped safely to [0, 16] hours.
 */
export function calculateDailyOtAmount(params: {
  hours: number;
  hourlyOtRate: number;
  snackBill?: boolean;
  nightBill?: boolean;
  snackAmount?: number;
  nightAmount?: number;
}): {
  otPay: number;
  allowancePay: number;
  total: number;
} {
  const safeHours = Math.min(MAX_DAILY_OT_HOURS, toNonNegativeFinite(params.hours));
  const safeRate = toNonNegativeFinite(params.hourlyOtRate);
  const otPay = roundCurrency(safeHours * safeRate);
  const snackAllowance = params.snackBill
    ? toNonNegativeFinite(params.snackAmount, DEFAULT_SNACK_BILL_BDT)
    : 0;
  const nightAllowance = params.nightBill
    ? toNonNegativeFinite(params.nightAmount, DEFAULT_NIGHT_BILL_BDT)
    : 0;
  const allowancePay = roundCurrency(snackAllowance + nightAllowance);

  return {
    otPay,
    allowancePay,
    total: roundCurrency(otPay + allowancePay),
  };
}

/**
 * Canonical statutory daily absence deduction: (basic_wage / 30) * days.
 */
export function calculateAbsenceDeduction(basicWage: number, absentOrUnpaidDays: number): number {
  const safeBasic = toNonNegativeFinite(basicWage);
  const safeDays = toNonNegativeFinite(absentOrUnpaidDays);
  if (safeBasic <= 0 || safeDays <= 0) return 0;
  return roundCurrency((safeBasic / 30) * safeDays);
}

/**
 * Canonical unadjusted Friday / Govt Holiday duty extra wage bonus:
 * ((basic_wage + dearness_allowance) / 30) * unadjustedHolidayDutyDays
 */
export function calculateHolidayDutyBonus(
  basicWage: number,
  dearnessAllowance: number,
  unadjustedHolidayDutyDays: number
): number {
  const safeDays = toNonNegativeFinite(unadjustedHolidayDutyDays);
  if (safeDays <= 0) return 0;
  const safeBasic = toNonNegativeFinite(basicWage);
  const safeDearness = toNonNegativeFinite(dearnessAllowance);
  if (safeBasic + safeDearness <= 0) return 0;
  return roundCurrency(((safeBasic + safeDearness) / 30) * safeDays);
}

/**
 * Normalizes a user ID for strict ownership checks.
 * Rejects missing, null, undefined, non-string, empty, whitespace-only, and sentinel literals.
 */
export function normalizeOwnerId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (lower === 'null' || lower === 'undefined') return null;
  return trimmed;
}

/**
 * STRICT ownership validation for authenticated-user calculation paths.
 * Returns true ONLY when BOTH `rowUserId` and `targetUserId` are valid non-empty IDs
 * and match identically. Never accepts missing, null, undefined, empty, or foreign IDs.
 */
export function matchesScopedUser(
  rowUserId: unknown,
  targetUserId: unknown
): boolean {
  const owner = normalizeOwnerId(rowUserId);
  const target = normalizeOwnerId(targetUserId);
  if (!owner || !target) return false;
  return owner === target;
}

/**
 * Strictly filters user-owned records for `targetUserId`.
 * - By default, missing/null/undefined/empty/invalid `targetUserId` returns `[]` (fail-closed!).
 * - Callers working with explicitly isolated single-user test fixtures must pass
 *   `{ allowUnscoped: true }` to opt out of owner filtering.
 */
export function scopeRecordsByOwner<T extends { user_id?: unknown }>(
  records: T[],
  targetUserId: unknown,
  options?: { allowUnscoped?: boolean }
): T[] {
  if (options?.allowUnscoped === true && targetUserId === undefined) {
    return records;
  }
  const target = normalizeOwnerId(targetUserId);
  if (!target) return [];
  return records.filter((row) => matchesScopedUser(row?.user_id, target));
}

/**
 * Filters `LeaveCategoryRule`-style rows where `null`/missing `user_id` indicates a shared
 * system preset rule, while any non-empty foreign `user_id` is strictly excluded.
 */
export function scopeRulesAllowingSystemPresets<T extends { user_id?: unknown }>(
  rules: T[],
  targetUserId: unknown
): T[] {
  const target = normalizeOwnerId(targetUserId);
  if (!target) return rules.filter((r) => !normalizeOwnerId(r?.user_id));
  return rules.filter((r) => {
    const owner = normalizeOwnerId(r?.user_id);
    return !owner || owner === target;
  });
}

/**
 * Safely resolves ownership for legacy single-owner records during verified migration/hydration.
 * - Rows with valid `user_id === ownerUserId` remain in `owned`.
 * - Rows with missing/null/empty `user_id` are bound to `ownerUserId` ONLY when caller has
 *   already verified the source storage belongs to `ownerUserId`.
 * - Rows with a DIFFERENT valid `user_id` are NEVER reassigned or deleted; they are placed
 *   in `quarantined` to prevent cross-user leakage.
 */
export function resolveLegacyRecordsOwnership<T extends { user_id?: unknown }>(
  records: T[],
  ownerUserId: string
): { owned: T[]; quarantined: T[] } {
  const verifiedOwner = normalizeOwnerId(ownerUserId);
  if (!verifiedOwner) {
    return { owned: [], quarantined: [...records] };
  }
  const owned: T[] = [];
  const quarantined: T[] = [];
  for (const row of records) {
    const rowOwner = normalizeOwnerId(row?.user_id);
    if (rowOwner === verifiedOwner) {
      owned.push({ ...row, user_id: verifiedOwner });
    } else if (!rowOwner) {
      owned.push({ ...row, user_id: verifiedOwner });
    } else {
      quarantined.push(row);
    }
  }
  return { owned, quarantined };
}

function parseComparableTimestamp(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) ? ms : null;
}

function stableSerializeRecord(record: unknown): string {
  if (!record || typeof record !== 'object') return String(record);
  const obj = record as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  const ordered: Record<string, unknown> = {};
  for (const k of keys) {
    ordered[k] = obj[k];
  }
  return JSON.stringify(ordered);
}

/**
 * Deterministic, array-order-independent authoritative record selector for duplicate dates.
 * Precedence:
 * 1. Latest valid `updated_at` timestamp (if present).
 * 2. Latest valid `created_at` timestamp (if present).
 * 3. Deterministic canonical fallback (lexicographically larger non-empty `id`, then
 *    sorted-key serialized content) — NEVER assumes array order equals latest update
 *    and NEVER invents timestamps.
 *
 * Limitation: Current Postgres `attendance` and `overtime` schemas define `UNIQUE(user_id, date)`
 * and `created_at` (no `updated_at` column). When neither timestamp is present on duplicate
 * in-memory/legacy entries, tie-breaking is purely deterministic and order-independent.
 */
export function selectAuthoritativeRecord<
  T extends { id?: string; created_at?: string; updated_at?: string },
>(candidateA: T, candidateB: T): T {
  const updA = parseComparableTimestamp(candidateA.updated_at);
  const updB = parseComparableTimestamp(candidateB.updated_at);
  if (updA !== null || updB !== null) {
    if (updA === null) return candidateB;
    if (updB === null) return candidateA;
    if (updA !== updB) return updA > updB ? candidateA : candidateB;
  }

  const crA = parseComparableTimestamp(candidateA.created_at);
  const crB = parseComparableTimestamp(candidateB.created_at);
  if (crA !== null || crB !== null) {
    if (crA === null) return candidateB;
    if (crB === null) return candidateA;
    if (crA !== crB) return crA > crB ? candidateA : candidateB;
  }

  const idA = typeof candidateA.id === 'string' ? candidateA.id.trim() : '';
  const idB = typeof candidateB.id === 'string' ? candidateB.id.trim() : '';
  if (idA !== idB) {
    return idA > idB ? candidateA : candidateB;
  }

  const serA = stableSerializeRecord(candidateA);
  const serB = stableSerializeRecord(candidateB);
  return serA >= serB ? candidateA : candidateB;
}

/**
 * Deduplicates attendance records by ISO date (`YYYY-MM-DD`) deterministically,
 * independent of input array ordering.
 */
export function deduplicateAttendanceByDate(records: AttendanceRecord[]): Map<string, AttendanceRecord> {
  const map = new Map<string, AttendanceRecord>();
  for (const row of records) {
    if (!row.date) continue;
    const existing = map.get(row.date);
    map.set(row.date, existing ? selectAuthoritativeRecord(existing, row) : row);
  }
  return map;
}

/**
 * Deduplicates overtime records by ISO date (`YYYY-MM-DD`) deterministically,
 * independent of input array ordering.
 */
export function deduplicateOvertimeByDate(records: OvertimeRecord[]): Map<string, OvertimeRecord> {
  const map = new Map<string, OvertimeRecord>();
  for (const row of records) {
    if (!row.date) continue;
    const existing = map.get(row.date);
    map.set(row.date, existing ? selectAuthoritativeRecord(existing, row) : row);
  }
  return map;
}

/**
 * Resolves a single overtime record's clamped hours, pure OT pay, and snack/night allowances
 * without double-counting embedded allowances in historical `calculated_amount`.
 */
export function resolveOvertimeEntryBreakdown(params: {
  entry: Pick<OvertimeRecord, 'hours' | 'snack_bill' | 'night_bill' | 'calculated_amount'>;
  hourlyOtRate: number;
  snackRate: number;
  nightRate: number;
  mode?: OtCalculationMode;
  hasGrade?: boolean;
}): {
  hours: number;
  pureOtPay: number;
  snackAllowance: number;
  nightAllowance: number;
  allowancePay: number;
  totalPay: number;
} {
  const {
    entry,
    hourlyOtRate,
    snackRate,
    nightRate,
    mode = 'auto',
    hasGrade = true,
  } = params;

  const hours = Math.min(MAX_DAILY_OT_HOURS, toNonNegativeFinite(entry.hours));
  const safeRate = toNonNegativeFinite(hourlyOtRate);
  const safeSnackRate = toNonNegativeFinite(snackRate, DEFAULT_SNACK_BILL_BDT);
  const safeNightRate = toNonNegativeFinite(nightRate, DEFAULT_NIGHT_BILL_BDT);

  const snackAllowance = entry.snack_bill ? safeSnackRate : 0;
  const nightAllowance = entry.night_bill ? safeNightRate : 0;
  const allowancePay = roundCurrency(snackAllowance + nightAllowance);
  const expectedPureOt = roundCurrency(hours * safeRate);

  let pureOtPay = expectedPureOt;

  if (mode === 'auto') {
    const storedAmount = toNonNegativeFinite(entry.calculated_amount);
    if (storedAmount > 0) {
      if (
        hasGrade &&
        allowancePay > 0 &&
        Math.abs(storedAmount - (expectedPureOt + allowancePay)) < 1.5
      ) {
        pureOtPay = roundCurrency(Math.max(0, storedAmount - allowancePay));
      } else {
        pureOtPay = roundCurrency(storedAmount);
      }
    }
  }

  return {
    hours,
    pureOtPay,
    snackAllowance,
    nightAllowance,
    allowancePay,
    totalPay: roundCurrency(pureOtPay + allowancePay),
  };
}

/**
 * Reconciles active paid & unpaid leave days for a single `YYYY-MM` month.
 * Deduplicates overlapping active leave dates (capped at 1.0 day per calendar date)
 * and excludes unpaid leave dates already marked `absent` to prevent double deduction.
 */
export function reconcileMonthLeaveDays(params: {
  monthYear: string;
  userId?: string;
  leaves: LeaveRequest[];
  absentDateSet: ReadonlySet<string>;
}): {
  paidLeaveDays: number;
  unpaidLeaveDays: number;
} {
  const { monthYear, userId, leaves, absentDateSet } = params;
  const paidByDate = new Map<string, number>();
  const unpaidByDate = new Map<string, number>();

  for (const lv of leaves) {
    if (!matchesScopedUser(lv.user_id, userId)) continue;
    if (!ACTIVE_LEAVE_STATUSES.has(lv.status)) continue;
    const dates = expandLeaveDates(lv);
    const isHalfDay =
      dates.length === 1 && (lv.day_portion === 'first_half' || lv.day_portion === 'second_half');
    const weight = isHalfDay ? 0.5 : 1;

    for (const d of dates) {
      if (!d.startsWith(monthYear)) continue;
      if (lv.leave_type === 'unpaid') {
        if (absentDateSet.has(d)) continue;
        const prev = unpaidByDate.get(d) ?? 0;
        unpaidByDate.set(d, Math.min(1, Math.max(prev, weight)));
      } else {
        const prev = paidByDate.get(d) ?? 0;
        paidByDate.set(d, Math.min(1, Math.max(prev, weight)));
      }
    }
  }

  let paidLeaveDays = 0;
  for (const w of paidByDate.values()) paidLeaveDays += w;
  let unpaidLeaveDays = 0;
  for (const w of unpaidByDate.values()) unpaidLeaveDays += w;

  return {
    paidLeaveDays: roundCurrency(paidLeaveDays),
    unpaidLeaveDays: roundCurrency(unpaidLeaveDays),
  };
}
