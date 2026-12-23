import type {
  AttendanceRecord,
  EmploymentCategory,
  LeaveCategoryRule,
  LeaveRequest,
  OvertimeRecord,
  PaySlip,
  WageGrade,
  WageScheduleId,
} from '../types/rmg';
import {
  getEmployeeGradesForSchedule,
  isCustomGradeId,
  resolveGradeFromSchedule,
} from '../data/rmgReference';
import { reconcileLeaveDaysByDate } from './leaveHolidayEngine';

export const RMG_MONTHLY_OT_DIVISOR = 208; // 26 working days * 8 hours/day (BLA Sec. 108 & Rule 102)
export const DEFAULT_SNACK_BILL_BDT = 40;
export const DEFAULT_NIGHT_BILL_BDT = 100;
export const DEFAULT_ATTENDANCE_BONUS_MIN_PRESENT_DAYS = 26;
export const STANDARD_SHIFT_END_MINUTES = 17 * 60; // 5:00 PM standard RMG off-time
export const MAX_DAILY_OT_HOURS = 16;
/**
 * Narrow tolerance for matching stored `calculated_amount` against expected OT formulas
 * to absorb 2-dp rounding / unrounded intermediate rate differences without ever
 * confusing a different historical wage rate or an embedded allowance (40/100 BDT).
 */
export const OT_PROVENANCE_MATCH_TOLERANCE = 0.1;

/**
 * Curated statutory RMG hourly OT rates shipped across BetonHisab versions:
 * - Dec 2026 Draft Gazette (`RMG_2026_DRAFT_GAZETTE_GRADES`): 117.12, 107.50, 102.38, 88.27
 * - Legacy pre-gazette 2026 table (`RMG_2026_GRADES` / Migration 002): 114.42, 105.77, 100.96, 88.27
 * - Official 2023 Gazette (`OFFICIAL_2023_GRADES`): 80.67, 75.79, 71.15, 64.42
 * - Legacy Migration 002 2023 seed: 78.85, 74.52, 69.71, 64.42
 * Used strictly for unambiguous exact-match provenance recovery on previously saved OT rows.
 */
export const HISTORICAL_STATUTORY_RMG_OT_RATES: readonly number[] = [
  117.12,
  114.42,
  107.5,
  105.77,
  102.38,
  100.96,
  88.27,
  80.67,
  78.85,
  75.79,
  74.52,
  71.15,
  69.71,
  64.42,
];

export type OtCalculationMode = 'auto' | 'live';

export type OtStoredAmountProvenance =
  | 'live_computed'
  | 'pure_ot_only'
  | 'ot_plus_snack'
  | 'ot_plus_night'
  | 'ot_plus_both_allowances'
  | 'unknown_legacy';

export type OtBreakdownWarning =
  | 'negative_hours_clamped'
  | 'invalid_hours_input'
  | 'exceeds_daily_limit_clamped'
  | 'negative_stored_amount_clamped'
  | 'invalid_stored_amount_input'
  | 'unknown_stored_amount_provenance'
  | 'stored_amount_rate_mismatch';

export interface OtHoursEvaluation {
  rawHours: number;
  validatedHours: number;
  payableHours: number;
  warnings: OtBreakdownWarning[];
}

export interface AuthoritativeOvertimeBreakdown {
  /** Raw entered hours preserved for audit/display (0 when input is non-finite). */
  rawHours: number;
  /** Validated non-negative finite hours prior to daily cap clamping. */
  validatedHours: number;
  /** Payable hours clamped to [0, MAX_DAILY_OT_HOURS]. */
  payableHours: number;
  /** Backward-compatible alias equal to `payableHours`. */
  hours: number;
  hourlyOtRate: number;
  pureOtPay: number;
  snackAllowance: number;
  nightAllowance: number;
  allowancePay: number;
  storedAmount: number;
  storedAmountProvenance: OtStoredAmountProvenance;
  /** Authoritative recognized OT total (pure OT + recognized allowances, zero double-counting). */
  finalRecognizedOtAmount: number;
  /** Backward-compatible alias equal to `finalRecognizedOtAmount`. */
  totalPay: number;
  isUncertain: boolean;
  warnings: OtBreakdownWarning[];
  /** Effective applied rates & provenance metadata (populated for snapshots and date-effective lookups). */
  appliedHourlyOtRate?: number | null;
  appliedSnackRate?: number | null;
  appliedNightRate?: number | null;
  compensationVersionId?: string | null;
  rateProvenance?: OvertimeRecord['rate_provenance'];
}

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
 * Safely coerces a numeric or numeric-string value to a finite number, preserving null/undefined/blank as null.
 * Prevents PostgreSQL numeric(10, 2) strings from silently dropping to defaults under strict typeof checks.
 */
export function toFiniteNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return null;
  return Object.is(num, -0) ? 0 : num;
}

/**
 * Normalizes numeric fields on hydrated OvertimeRecord rows (handles PostgreSQL numeric strings safely).
 */
export function normalizeOvertimeRecord<T extends OvertimeRecord>(row: T): T {
  const breakDur = toFiniteNumberOrNull(row.overtime_break_duration);
  const optNonNeg = (v: unknown): number | null | undefined => {
    if (v === undefined) return undefined;
    const n = toFiniteNumberOrNull(v);
    return n !== null && n >= 0 ? n : null;
  };
  const appliedHourly = optNonNeg(row.applied_hourly_ot_rate);
  const appliedSnack = optNonNeg(row.applied_snack_rate);
  const appliedNight = optNonNeg(row.applied_night_rate);
  const pureOt = optNonNeg(row.pure_ot_amount);
  const snackAmt = optNonNeg(row.snack_allowance_amount);
  const nightAmt = optNonNeg(row.night_allowance_amount);
  return {
    ...row,
    hours: toNonNegativeFinite(row.hours, 0),
    calculated_amount: toNonNegativeFinite(row.calculated_amount, 0),
    ...(row.overtime_break_duration !== undefined
      ? { overtime_break_duration: breakDur !== null && breakDur >= 0 ? breakDur : null }
      : {}),
    ...(appliedHourly !== undefined ? { applied_hourly_ot_rate: appliedHourly } : {}),
    ...(appliedSnack !== undefined ? { applied_snack_rate: appliedSnack } : {}),
    ...(appliedNight !== undefined ? { applied_night_rate: appliedNight } : {}),
    ...(pureOt !== undefined ? { pure_ot_amount: pureOt } : {}),
    ...(snackAmt !== undefined ? { snack_allowance_amount: snackAmt } : {}),
    ...(nightAmt !== undefined ? { night_allowance_amount: nightAmt } : {}),
  };
}

/**
 * Normalizes numeric fields on hydrated PaySlip rows (handles PostgreSQL numeric strings safely).
 */
export function normalizePaySlipRecord<T extends PaySlip>(row: T): T {
  const optNonNeg = (v: unknown): number | undefined => {
    const n = toFiniteNumberOrNull(v);
    return n !== null && n >= 0 ? n : undefined;
  };
  const targetBonus = optNonNeg(row.target_bonus);
  const advanceDeduction = optNonNeg(row.advance_deduction);
  const otherDeduction = optNonNeg(row.other_deduction);
  const otHours = optNonNeg(row.ot_hours);
  const presentDays = optNonNeg(row.present_days);
  const absentDays = optNonNeg(row.absent_days);
  return {
    ...row,
    basic_salary: toNonNegativeFinite(row.basic_salary, 0),
    ot_amount: toNonNegativeFinite(row.ot_amount, 0),
    allowances: toNonNegativeFinite(row.allowances, 0),
    festival_bonus: toNonNegativeFinite(row.festival_bonus, 0),
    attendance_bonus: toNonNegativeFinite(row.attendance_bonus, 0),
    deductions: toNonNegativeFinite(row.deductions, 0),
    net_salary: toNonNegativeFinite(row.net_salary, 0),
    ...(row.target_bonus !== undefined && targetBonus !== undefined ? { target_bonus: targetBonus } : {}),
    ...(row.advance_deduction !== undefined && advanceDeduction !== undefined ? { advance_deduction: advanceDeduction } : {}),
    ...(row.other_deduction !== undefined && otherDeduction !== undefined ? { other_deduction: otherDeduction } : {}),
    ...(row.ot_hours !== undefined && otHours !== undefined ? { ot_hours: otHours } : {}),
    ...(row.present_days !== undefined && presentDays !== undefined ? { present_days: presentDays } : {}),
    ...(row.absent_days !== undefined && absentDays !== undefined ? { absent_days: absentDays } : {}),
  };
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
 * Evaluates raw OT hours into separate raw, validated, and payable values
 * without mutating the underlying record.
 */
export function evaluateOtHours(rawInput: unknown): OtHoursEvaluation {
  const warnings: OtBreakdownWarning[] = [];
  const coerced = typeof rawInput === 'number' ? rawInput : Number(rawInput);
  if (!Number.isFinite(coerced)) {
    warnings.push('invalid_hours_input');
    return {
      rawHours: 0,
      validatedHours: 0,
      payableHours: 0,
      warnings,
    };
  }
  const rawHours = Object.is(coerced, -0) ? 0 : coerced;
  if (rawHours < 0) {
    warnings.push('negative_hours_clamped');
    return {
      rawHours,
      validatedHours: 0,
      payableHours: 0,
      warnings,
    };
  }
  if (rawHours > MAX_DAILY_OT_HOURS) {
    warnings.push('exceeds_daily_limit_clamped');
    return {
      rawHours,
      validatedHours: rawHours,
      payableHours: MAX_DAILY_OT_HOURS,
      warnings,
    };
  }
  return {
    rawHours,
    validatedHours: rawHours,
    payableHours: rawHours,
    warnings,
  };
}

/**
 * Daily OT amount calculation clamped safely to [0, MAX_DAILY_OT_HOURS] hours.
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
  snackAllowance: number;
  nightAllowance: number;
  allowancePay: number;
  total: number;
  rawHours: number;
  validatedHours: number;
  payableHours: number;
  warnings: OtBreakdownWarning[];
} {
  const hoursEval = evaluateOtHours(params.hours);
  const safeRate = toNonNegativeFinite(params.hourlyOtRate);
  const otPay = roundCurrency(hoursEval.payableHours * safeRate);
  const snackAllowance = params.snackBill
    ? toNonNegativeFinite(params.snackAmount, DEFAULT_SNACK_BILL_BDT)
    : 0;
  const nightAllowance = params.nightBill
    ? toNonNegativeFinite(params.nightAmount, DEFAULT_NIGHT_BILL_BDT)
    : 0;
  const allowancePay = roundCurrency(snackAllowance + nightAllowance);

  return {
    otPay,
    snackAllowance,
    nightAllowance,
    allowancePay,
    total: roundCurrency(otPay + allowancePay),
    rawHours: hoursEval.rawHours,
    validatedHours: hoursEval.validatedHours,
    payableHours: hoursEval.payableHours,
    warnings: hoursEval.warnings,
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
 * Single authoritative daily OT breakdown resolver.
 *
 * Strictly establishes `calculated_amount` provenance without guessing or double-counting:
 * - `live_computed`: `mode === 'live'` or `storedAmount <= 0`.
 * - `ot_plus_both_allowances`: stored matches `expectedPureOt + snack + night` within tolerance.
 * - `ot_plus_snack`: stored matches `expectedPureOt + snack` within tolerance.
 * - `ot_plus_night`: stored matches `expectedPureOt + night` within tolerance.
 * - `pure_ot_only`: stored matches `expectedPureOt` within tolerance.
 * - `unknown_legacy`: stored amount does not reliably match any known composition (or rate/grade
 *   is unverified). Preserves `storedAmount` untouched, NEVER subtracts allowances from it, and
 *   NEVER adds unverified allowances on top of it.
 */
export function resolveOvertimeEntryBreakdown(params: {
  entry: Pick<
    OvertimeRecord,
    | 'hours'
    | 'snack_bill'
    | 'night_bill'
    | 'calculated_amount'
    | 'applied_hourly_ot_rate'
    | 'applied_snack_rate'
    | 'applied_night_rate'
    | 'pure_ot_amount'
    | 'snack_allowance_amount'
    | 'night_allowance_amount'
    | 'compensation_version_id'
    | 'rate_provenance'
  >;
  hourlyOtRate: number;
  snackRate: number;
  nightRate: number;
  mode?: OtCalculationMode;
  hasGrade?: boolean;
}): AuthoritativeOvertimeBreakdown {
  const {
    entry,
    hourlyOtRate,
    snackRate,
    nightRate,
    mode = 'auto',
    hasGrade = true,
  } = params;

  const hoursEval = evaluateOtHours(entry.hours);
  const warnings: OtBreakdownWarning[] = [...hoursEval.warnings];
  const payableHours = hoursEval.payableHours;

  const safeRate = toNonNegativeFinite(hourlyOtRate);
  const safeSnackRate = toNonNegativeFinite(snackRate, DEFAULT_SNACK_BILL_BDT);
  const safeNightRate = toNonNegativeFinite(nightRate, DEFAULT_NIGHT_BILL_BDT);

  const flaggedSnackAllowance = entry.snack_bill ? safeSnackRate : 0;
  const flaggedNightAllowance = entry.night_bill ? safeNightRate : 0;
  const expectedPureOt = roundCurrency(payableHours * safeRate);

  const rawStored =
    typeof entry.calculated_amount === 'number'
      ? entry.calculated_amount
      : Number(entry.calculated_amount);
  let storedAmount = 0;
  if (!Number.isFinite(rawStored)) {
    warnings.push('invalid_stored_amount_input');
  } else if (rawStored < 0) {
    warnings.push('negative_stored_amount_clamped');
  } else {
    storedAmount = roundCurrency(Object.is(rawStored, -0) ? 0 : rawStored);
  }

  let pureOtPay = expectedPureOt;
  let snackAllowance = flaggedSnackAllowance;
  let nightAllowance = flaggedNightAllowance;
  let storedAmountProvenance: OtStoredAmountProvenance = 'live_computed';
  let isUncertain = warnings.length > 0;
  let appliedHourlyOut: number | null = safeRate;
  let appliedSnackOut: number | null = safeSnackRate;
  let appliedNightOut: number | null = safeNightRate;
  let resolvedRateProvenance: OvertimeRecord['rate_provenance'] = 'effective_version';

  // Priority 1: Deterministic saved rate/amount snapshot — NEVER recalculated by later rate changes.
  const snapRate = toFiniteNumberOrNull(entry.applied_hourly_ot_rate);
  const snapPureRaw = toFiniteNumberOrNull(entry.pure_ot_amount);
  const snapSnackRateRaw = toFiniteNumberOrNull(entry.applied_snack_rate);
  const snapNightRateRaw = toFiniteNumberOrNull(entry.applied_night_rate);
  const snapSnackAmtRaw = toFiniteNumberOrNull(entry.snack_allowance_amount);
  const snapNightAmtRaw = toFiniteNumberOrNull(entry.night_allowance_amount);
  const hasVerifiedSnapshot =
    mode === 'auto' &&
    snapRate !== null &&
    snapRate >= 0 &&
    (entry.rate_provenance === 'snapshot_verified' || snapPureRaw !== null);

  let usedSnapshot = false;
  if (hasVerifiedSnapshot) {
    const snapPure =
      snapPureRaw !== null && snapPureRaw >= 0
        ? roundCurrency(snapPureRaw)
        : roundCurrency(payableHours * (snapRate as number));
    const snapSnack = entry.snack_bill
      ? roundCurrency(
          snapSnackAmtRaw !== null && snapSnackAmtRaw >= 0
            ? snapSnackAmtRaw
            : snapSnackRateRaw !== null && snapSnackRateRaw >= 0
              ? snapSnackRateRaw
              : safeSnackRate
        )
      : 0;
    const snapNight = entry.night_bill
      ? roundCurrency(
          snapNightAmtRaw !== null && snapNightAmtRaw >= 0
            ? snapNightAmtRaw
            : snapNightRateRaw !== null && snapNightRateRaw >= 0
              ? snapNightRateRaw
              : safeNightRate
        )
      : 0;
    const snapTotal = roundCurrency(snapPure + snapSnack + snapNight);
    if (storedAmount === 0 || Math.abs(snapTotal - storedAmount) <= OT_PROVENANCE_MATCH_TOLERANCE) {
      usedSnapshot = true;
      pureOtPay = snapPure;
      snackAllowance = snapSnack;
      nightAllowance = snapNight;
      appliedHourlyOut = roundCurrency(snapRate as number);
      appliedSnackOut = entry.snack_bill ? snapSnack : snapSnackRateRaw;
      appliedNightOut = entry.night_bill ? snapNight : snapNightRateRaw;
      resolvedRateProvenance = 'snapshot_verified';
      storedAmountProvenance =
        snapSnack > 0 && snapNight > 0
          ? 'ot_plus_both_allowances'
          : snapSnack > 0
            ? 'ot_plus_snack'
            : snapNight > 0
              ? 'ot_plus_night'
              : 'pure_ot_only';
    }
  }

  if (!usedSnapshot && mode === 'auto' && storedAmount > 0) {
    const canVerifyAgainstExpected =
      hasGrade &&
      (safeRate > 0 || (payableHours === 0 && (flaggedSnackAllowance > 0 || flaggedNightAllowance > 0)));
    const matches = (target: number) =>
      Math.abs(storedAmount - roundCurrency(target)) <= OT_PROVENANCE_MATCH_TOLERANCE;

    if (
      canVerifyAgainstExpected &&
      flaggedSnackAllowance > 0 &&
      flaggedNightAllowance > 0 &&
      matches(expectedPureOt + flaggedSnackAllowance + flaggedNightAllowance)
    ) {
      storedAmountProvenance = 'ot_plus_both_allowances';
      pureOtPay = roundCurrency(
        Math.max(0, storedAmount - flaggedSnackAllowance - flaggedNightAllowance)
      );
      snackAllowance = flaggedSnackAllowance;
      nightAllowance = flaggedNightAllowance;
    } else if (
      canVerifyAgainstExpected &&
      flaggedSnackAllowance > 0 &&
      matches(expectedPureOt + flaggedSnackAllowance)
    ) {
      storedAmountProvenance = 'ot_plus_snack';
      pureOtPay = roundCurrency(Math.max(0, storedAmount - flaggedSnackAllowance));
      snackAllowance = flaggedSnackAllowance;
      nightAllowance = flaggedNightAllowance;
    } else if (
      canVerifyAgainstExpected &&
      flaggedNightAllowance > 0 &&
      matches(expectedPureOt + flaggedNightAllowance)
    ) {
      storedAmountProvenance = 'ot_plus_night';
      pureOtPay = roundCurrency(Math.max(0, storedAmount - flaggedNightAllowance));
      snackAllowance = flaggedSnackAllowance;
      nightAllowance = flaggedNightAllowance;
    } else if (canVerifyAgainstExpected && matches(expectedPureOt)) {
      storedAmountProvenance = 'pure_ot_only';
      pureOtPay = storedAmount;
      snackAllowance = flaggedSnackAllowance;
      nightAllowance = flaggedNightAllowance;
    } else {
      // Narrow, unambiguous historical statutory RMG rate recovery:
      // Only runs when hasGrade is true and payableHours > 0, checks known BetonHisab
      // statutory grade OT rates against the entry's declared allowance flags, and only
      // accepts a match when EXACTLY ONE candidate matches within OT_PROVENANCE_MATCH_TOLERANCE.
      const historicalCandidates: Array<{
        provenance: OtStoredAmountProvenance;
        snack: number;
        night: number;
        rate: number;
      }> = [];

      if (canVerifyAgainstExpected && payableHours > 0) {
        const ratePairs: Array<{ s: number; n: number }> = [
          { s: safeSnackRate, n: safeNightRate },
        ];
        if (
          (entry.snack_bill || entry.night_bill) &&
          (safeSnackRate !== DEFAULT_SNACK_BILL_BDT || safeNightRate !== DEFAULT_NIGHT_BILL_BDT)
        ) {
          ratePairs.push({ s: DEFAULT_SNACK_BILL_BDT, n: DEFAULT_NIGHT_BILL_BDT });
        }

        for (const pair of ratePairs) {
          const snackAmt = entry.snack_bill ? pair.s : 0;
          const nightAmt = entry.night_bill ? pair.n : 0;
          const provenance: OtStoredAmountProvenance =
            snackAmt > 0 && nightAmt > 0
              ? 'ot_plus_both_allowances'
              : snackAmt > 0
                ? 'ot_plus_snack'
                : nightAmt > 0
                  ? 'ot_plus_night'
                  : 'pure_ot_only';

          for (const histRate of HISTORICAL_STATUTORY_RMG_OT_RATES) {
            if (Math.abs(histRate - safeRate) <= 0.005) continue;
            if (matches(roundCurrency(payableHours * histRate) + snackAmt + nightAmt)) {
              historicalCandidates.push({
                provenance,
                snack: snackAmt,
                night: nightAmt,
                rate: histRate,
              });
            }
          }
          // Prefer current snack/night rate pair when it yields a unique match
          if (historicalCandidates.length > 0) break;
        }
      }

      if (historicalCandidates.length === 1) {
        const matched = historicalCandidates[0];
        storedAmountProvenance = matched.provenance;
        snackAllowance = matched.snack;
        nightAllowance = matched.night;
        pureOtPay = roundCurrency(Math.max(0, storedAmount - matched.snack - matched.night));
        appliedHourlyOut = matched.rate;
        appliedSnackOut = matched.snack;
        appliedNightOut = matched.night;
        resolvedRateProvenance = 'legacy_verified';
        warnings.push('stored_amount_rate_mismatch');
      } else {
        // Unknown / legacy provenance: preserve stored value verbatim.
        // Never subtract allowances from an unverified total, and never add unverified allowances on top.
        storedAmountProvenance = 'unknown_legacy';
        pureOtPay = storedAmount;
        snackAllowance = 0;
        nightAllowance = 0;
        appliedHourlyOut = null;
        appliedSnackOut = null;
        appliedNightOut = null;
        resolvedRateProvenance = 'unknown_legacy';
        isUncertain = true;
        warnings.push('unknown_stored_amount_provenance');
        if (canVerifyAgainstExpected) {
          warnings.push('stored_amount_rate_mismatch');
        }
      }
    }
  }

  const allowancePay = roundCurrency(snackAllowance + nightAllowance);
  const finalRecognizedOtAmount = roundCurrency(pureOtPay + allowancePay);

  return {
    rawHours: hoursEval.rawHours,
    validatedHours: hoursEval.validatedHours,
    payableHours,
    hours: payableHours,
    hourlyOtRate: usedSnapshot && appliedHourlyOut !== null ? appliedHourlyOut : safeRate,
    pureOtPay,
    snackAllowance,
    nightAllowance,
    allowancePay,
    storedAmount,
    storedAmountProvenance,
    finalRecognizedOtAmount,
    totalPay: finalRecognizedOtAmount,
    isUncertain,
    warnings,
    appliedHourlyOtRate: appliedHourlyOut,
    appliedSnackRate: appliedSnackOut,
    appliedNightRate: appliedNightOut,
    compensationVersionId: entry.compensation_version_id ?? null,
    rateProvenance: resolvedRateProvenance,
  };
}

/**
 * Reconciles active paid & unpaid leave days for a single `YYYY-MM` month.
 * Delegates 100% to the shared authoritative `reconcileLeaveDaysByDate()` helper
 * so monthly payroll, Earned Leave, Leave Balances, and Final Settlement share
 * identical effective-date custom rule classification, overlap caps, and deduplication.
 */
export function reconcileMonthLeaveDays(params: {
  monthYear: string;
  userId?: string;
  leaves: LeaveRequest[];
  absentDateSet: ReadonlySet<string>;
  leaveRules?: LeaveCategoryRule[];
}): {
  paidLeaveDays: number;
  unpaidLeaveDays: number;
} {
  const { monthYear, userId, leaves, absentDateSet, leaveRules } = params;
  const byDate = reconcileLeaveDaysByDate({
    leaves,
    leaveRules,
    userId,
    monthYear,
    absentDateSet,
    strictUserScope: true,
  });

  let paidLeaveDays = 0;
  let unpaidLeaveDays = 0;
  for (const info of byDate.values()) {
    paidLeaveDays += info.paid;
    unpaidLeaveDays += info.unpaid;
  }

  return {
    paidLeaveDays: roundCurrency(paidLeaveDays),
    unpaidLeaveDays: roundCurrency(unpaidLeaveDays),
  };
}

export const PAYSLIP_COMPARED_FIELDS = [
  'basic_salary',
  'ot_amount',
  'allowances',
  'festival_bonus',
  'attendance_bonus',
  'deductions',
  'net_salary',
  'target_bonus',
  'advance_deduction',
  'other_deduction',
  'ot_hours',
  'present_days',
  'absent_days',
  'locked',
] as const;

export type PaySlipComparedField = (typeof PAYSLIP_COMPARED_FIELDS)[number];

export interface MonthlyPaySlipConflictDetail {
  monthYear: string;
  recordCount: number;
  slipIds: string[];
  differingFields: PaySlipComparedField[];
}

export interface MonthlyPaySlipReconciliation {
  /** Authoritative resolved PaySlip by YYYY-MM (conflicting months are strictly excluded). */
  resolvedByMonth: Map<string, PaySlip>;
  /** Locked months among resolved (non-conflicting) PaySlips only. */
  lockedMonths: Set<string>;
  /** Sorted YYYY-MM months containing conflicting duplicate PaySlips. */
  conflictingMonths: string[];
  /** Detailed conflict provenance per conflicting month. */
  conflictDetails: MonthlyPaySlipConflictDetail[];
  /** True when at least one month has conflicting duplicate PaySlips. */
  hasConflict: boolean;
  /** Count of exact identical duplicate PaySlip records safely collapsed. */
  identicalDuplicatesCollapsed: number;
}

function normalizePaySlipFieldForComparison(
  slip: PaySlip,
  field: PaySlipComparedField
): number | boolean | null {
  if (field === 'locked') {
    return slip.locked !== false;
  }
  const value = slip[field];
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }
  return roundCurrency(value);
}

/**
 * Deterministic monthly PaySlip reconciler (Phase 4.5.1 / D6).
 * - Strictly scoped by owner userId.
 * - Optional yearPrefix (e.g. "2026-") or month range [minMonthYear, maxMonthYear].
 * - Identical duplicates (across ALL compared financial fields & lock state) collapse deterministically.
 * - Conflicting duplicates are NEVER resolved by array order (first/last), NEVER summed/averaged,
 *   NEVER mutated, and are excluded from `resolvedByMonth` / `lockedMonths`.
 */
export function reconcileMonthlyPaySlips(
  paySlips: PaySlip[],
  userId?: string,
  options?: {
    yearPrefix?: string;
    minMonthYear?: string;
    maxMonthYear?: string;
  }
): MonthlyPaySlipReconciliation {
  const byMonth = new Map<string, PaySlip[]>();
  const yearPrefix = options?.yearPrefix;
  const minMonthYear = options?.minMonthYear;
  const maxMonthYear = options?.maxMonthYear;

  for (const slip of paySlips) {
    if (!matchesScopedUser(slip.user_id, userId)) continue;
    const ym = slip.month_year;
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) continue;
    if (yearPrefix && !ym.startsWith(yearPrefix)) continue;
    if (minMonthYear && ym < minMonthYear) continue;
    if (maxMonthYear && ym > maxMonthYear) continue;

    const bucket = byMonth.get(ym) ?? [];
    bucket.push(slip);
    byMonth.set(ym, bucket);
  }

  const resolvedByMonth = new Map<string, PaySlip>();
  const lockedMonths = new Set<string>();
  const conflictingMonths: string[] = [];
  const conflictDetails: MonthlyPaySlipConflictDetail[] = [];
  let identicalDuplicatesCollapsed = 0;

  const sortedMonths = Array.from(byMonth.keys()).sort();

  for (const monthYear of sortedMonths) {
    const group = byMonth.get(monthYear)!;
    if (group.length === 1) {
      const single = group[0];
      resolvedByMonth.set(monthYear, single);
      if (single.locked !== false) {
        lockedMonths.add(monthYear);
      }
      continue;
    }

    const baseline = group[0];
    const differingFieldSet = new Set<PaySlipComparedField>();

    for (let i = 1; i < group.length; i++) {
      const candidate = group[i];
      for (const field of PAYSLIP_COMPARED_FIELDS) {
        if (
          normalizePaySlipFieldForComparison(baseline, field) !==
          normalizePaySlipFieldForComparison(candidate, field)
        ) {
          differingFieldSet.add(field);
        }
      }
    }

    if (differingFieldSet.size === 0) {
      // Order-independent deterministic pick when all financial fields & lock status match
      const stablePick = [...group].sort((a, b) => (a.id ?? '').localeCompare(b.id ?? ''))[0];
      resolvedByMonth.set(monthYear, stablePick);
      if (stablePick.locked !== false) {
        lockedMonths.add(monthYear);
      }
      identicalDuplicatesCollapsed += group.length - 1;
    } else {
      conflictingMonths.push(monthYear);
      conflictDetails.push({
        monthYear,
        recordCount: group.length,
        slipIds: Array.from(
          new Set(group.map((s) => s.id).filter((id): id is string => Boolean(id)))
        ).sort(),
        differingFields: PAYSLIP_COMPARED_FIELDS.filter((f) => differingFieldSet.has(f)),
      });
    }
  }

  return {
    resolvedByMonth,
    lockedMonths,
    conflictingMonths,
    conflictDetails,
    hasConflict: conflictingMonths.length > 0,
    identicalDuplicatesCollapsed,
  };
}

export type AttendanceBonusEligibilityStatus =
  | 'saved_payslip'
  | 'not_configured'
  | 'eligible'
  | 'ineligible_absent'
  | 'ineligible_days';

export type TargetBonusEligibilityStatus =
  | 'saved_payslip'
  | 'not_configured'
  | 'verified_eligible'
  | 'verified_ineligible'
  | 'unverified_policy';

export interface AttendanceBonusEvaluation {
  minPresentDays: number;
  qualifyingPresentDays: number;
  absentDays: number;
  configuredAmount: number;
  eligible: boolean;
  amount: number;
  status: AttendanceBonusEligibilityStatus;
}

export interface TargetBonusEvaluation {
  /** User-configured or per-month Target Bonus amount preserved regardless of eligibility. */
  configuredAmount: number;
  /** Confirmed payable Target Bonus amount (0 when unverified or ineligible). */
  amount: number;
  /** Potential Target Bonus amount excluded from confirmed payable totals because eligibility is unverified. */
  unverifiedAmount: number;
  /** True only when explicitly verified eligible (or saved on an unlocked PaySlip with amount > 0). */
  eligible: boolean;
  status: TargetBonusEligibilityStatus;
  policyVerified: boolean;
}

/**
 * Resolves a configurable minimum present-day threshold for Attendance Bonus.
 * Clamps invalid/negative values safely and defaults to DEFAULT_ATTENDANCE_BONUS_MIN_PRESENT_DAYS (26).
 */
export function resolveAttendanceBonusMinPresentDays(value: unknown): number {
  return Math.max(
    0,
    Math.round(toNonNegativeFinite(value, DEFAULT_ATTENDANCE_BONUS_MIN_PRESENT_DAYS))
  );
}

/**
 * Single authoritative Attendance Bonus eligibility evaluator shared across
 * monthly payroll, Dashboard, Pay Slip summaries, Yearly Reports, and Final Settlement.
 *
 * Preserves unlocked saved PaySlip values (including explicit 0) when provided.
 * Note: When configuredAmount is 0 and attendance conditions are met, `eligible` remains
 * true with `amount: 0` and `status: 'not_configured'` for backward compatibility.
 */
export function evaluateAttendanceBonus(params: {
  configuredAmount: unknown;
  qualifyingPresentDays: number;
  absentDays: number;
  minPresentDays?: number;
  savedUnlockedSlipAmount?: number;
}): AttendanceBonusEvaluation {
  const minPresentDays = resolveAttendanceBonusMinPresentDays(params.minPresentDays);
  const qualifyingPresentDays = Math.max(
    0,
    Math.round(toNonNegativeFinite(params.qualifyingPresentDays))
  );
  const absentDays = Math.max(0, Math.round(toNonNegativeFinite(params.absentDays)));
  const configuredAmount = roundCurrency(toNonNegativeFinite(params.configuredAmount));

  if (
    typeof params.savedUnlockedSlipAmount === 'number' &&
    Number.isFinite(params.savedUnlockedSlipAmount)
  ) {
    const savedAmount = roundCurrency(toNonNegativeFinite(params.savedUnlockedSlipAmount));
    return {
      minPresentDays,
      qualifyingPresentDays,
      absentDays,
      configuredAmount,
      eligible: savedAmount > 0,
      amount: savedAmount,
      status: 'saved_payslip',
    };
  }

  const eligible = absentDays === 0 && qualifyingPresentDays >= minPresentDays;
  let status: AttendanceBonusEligibilityStatus;
  if (configuredAmount === 0) {
    status = 'not_configured';
  } else if (absentDays > 0) {
    status = 'ineligible_absent';
  } else if (qualifyingPresentDays < minPresentDays) {
    status = 'ineligible_days';
  } else {
    status = 'eligible';
  }

  return {
    minPresentDays,
    qualifyingPresentDays,
    absentDays,
    configuredAmount,
    eligible,
    amount: eligible ? configuredAmount : 0,
    status,
  };
}

/**
 * Single authoritative Target Bonus evaluator strictly decoupled from Attendance Bonus rules.
 *
 * Never gates Target Bonus on zero absences or attendance-bonus present-day thresholds.
 * When no unlocked PaySlip value and no explicit `explicitEligible` boolean exist, preserves
 * the user-entered amount in `configuredAmount` and `unverifiedAmount`, returns payable
 * `amount: 0` with `eligible: false`, `status: 'unverified_policy'`, and `policyVerified: false`
 * so unverified potential bonuses never inflate confirmed payable totals.
 */
export function evaluateTargetBonus(params: {
  configuredAmount: unknown;
  explicitEligible?: boolean;
  savedUnlockedSlipAmount?: number;
}): TargetBonusEvaluation {
  const configuredAmount = roundCurrency(toNonNegativeFinite(params.configuredAmount));

  if (
    typeof params.savedUnlockedSlipAmount === 'number' &&
    Number.isFinite(params.savedUnlockedSlipAmount)
  ) {
    const savedAmount = roundCurrency(toNonNegativeFinite(params.savedUnlockedSlipAmount));
    return {
      configuredAmount,
      eligible: savedAmount > 0,
      amount: savedAmount,
      unverifiedAmount: 0,
      status: 'saved_payslip',
      policyVerified: true,
    };
  }

  if (configuredAmount === 0) {
    return {
      configuredAmount: 0,
      eligible: false,
      amount: 0,
      unverifiedAmount: 0,
      status: 'not_configured',
      policyVerified: true,
    };
  }

  if (params.explicitEligible === false) {
    return {
      configuredAmount,
      eligible: false,
      amount: 0,
      unverifiedAmount: 0,
      status: 'verified_ineligible',
      policyVerified: true,
    };
  }

  if (params.explicitEligible === true) {
    return {
      configuredAmount,
      eligible: true,
      amount: configuredAmount,
      unverifiedAmount: 0,
      status: 'verified_eligible',
      policyVerified: true,
    };
  }

  return {
    configuredAmount,
    eligible: false,
    amount: 0,
    unverifiedAmount: configuredAmount,
    status: 'unverified_policy',
    policyVerified: false,
  };
}

