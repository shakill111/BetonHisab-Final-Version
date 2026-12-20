import type {
  AttendanceRecord,
  EstablishmentType,
  Gender,
  HolidayEvent,
  HolidayEventType,
  LeaveAccrualMethod,
  LeaveBalanceAdjustment,
  LeaveBalanceSnapshot,
  LeaveCategoryRule,
  LeaveDayPortion,
  LeavePolicySettings,
  LeaveRequest,
  LeaveStatus,
  LeaveType,
  OvertimeRecord,
  PaySlip,
  WorkerAgeClassification,
  WorkplaceSettingsVersion,
} from '../types/rmg';
import {
  calculateServiceTenure,
  compareIsoDates,
  countInclusiveDays,
  getTodayIsoDate,
  parseIsoDateParts,
} from './dateHelpers';
import {
  isGeneralDutyRecord,
  isOvertimeOnlyDutyRecord,
  isValidIsoDateString,
  resolveDayHolidayPrecedence,
} from './fridayDutyEngine';
import { resolveWeeklyOffDayForDate } from './workplaceSettingsResolver';

export const ACTIVE_LEAVE_STATUSES: ReadonlySet<LeaveStatus> = new Set([
  'approved',
  'taken',
  'partially_taken',
]);

export const NON_DEDUCTING_LEAVE_STATUSES: ReadonlySet<LeaveStatus> = new Set([
  'draft',
  'rejected',
  'cancelled',
]);

export const UNPAID_LEAVE_TYPES: ReadonlySet<LeaveType> = new Set(['unpaid']);

export const DEFAULT_WEEKLY_OFF_DAY = 5; // Friday (0=Sun ... 5=Fri, 6=Sat)

/** Effective date of Bangladesh Labour (Amendment) Act, 2026 (Act No. 43 of 2026) — Gazette published 10 April 2026. */
export const SECTION_117_EFFECTIVE_DATE_2026 = '2026-04-10';
export const MATERNITY_CONTINUITY_DAYS_PRE_2026 = 112;
export const MATERNITY_CONTINUITY_DAYS_FROM_2026 = 120;

export interface WorkerAgeClassificationResult {
  classification: WorkerAgeClassification;
  ageYears: number | null;
  fourteenthBirthdayIso: string | null;
  eighteenthBirthdayIso: string | null;
  reason:
    | 'valid_adult'
    | 'valid_adolescent'
    | 'missing_dob'
    | 'invalid_dob'
    | 'invalid_reference_date'
    | 'dob_after_reference_date'
    | 'under_adolescent_age';
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * Returns the birthday ISO date in `targetYear`.
 * Strictly follows the documented February 29 -> March 1 rule in non-leap years
 * for EVERY age milestone (including 14th and 18th birthdays).
 */
export function getBirthdayIsoInYear(dateOfBirth: string, targetYear: number): string | null {
  const dob = parseIsoDateParts(dateOfBirth);
  if (!dob || !isValidIsoDateString(dateOfBirth) || !Number.isInteger(targetYear)) return null;
  if (dob.month === 2 && dob.day === 29 && !isLeapYear(targetYear)) {
    return `${targetYear}-03-01`;
  }
  return `${targetYear}-${String(dob.month).padStart(2, '0')}-${String(dob.day).padStart(2, '0')}`;
}

/**
 * Returns the ISO date of a specific age milestone birthday (Feb 29 -> Mar 1 in non-leap years).
 */
export function getAgeMilestoneBirthdayIso(dateOfBirth: string, years: number): string | null {
  const dob = parseIsoDateParts(dateOfBirth);
  if (!dob || !isValidIsoDateString(dateOfBirth) || !Number.isInteger(years) || years < 0) {
    return null;
  }
  return getBirthdayIsoInYear(dateOfBirth, dob.year + years);
}

/**
 * Returns the ISO date of the worker's 18th birthday (handles Feb 29 -> Mar 1 in non-leap years).
 */
export function getEighteenthBirthdayIso(dateOfBirth: string): string | null {
  return getAgeMilestoneBirthdayIso(dateOfBirth, 18);
}

/**
 * Computes legal age classification strictly from valid dateOfBirth evaluated at referenceDate.
 * - Adult: >= 18 completed years on referenceDate
 * - Adolescent: >= 14 and < 18 completed years on referenceDate
 * - Missing, invalid, future, or < 14 returns 'unverified' (NEVER assumes adult or adolescent).
 * - Consistently applies February 29 -> March 1 in non-leap years across all age milestones.
 */
export function classifyWorkerAgeForDate(params: {
  dateOfBirth?: string | null;
  referenceDate: string;
}): WorkerAgeClassificationResult {
  const dobRaw = typeof params.dateOfBirth === 'string' ? params.dateOfBirth.trim() : '';
  if (!dobRaw) {
    return {
      classification: 'unverified',
      ageYears: null,
      fourteenthBirthdayIso: null,
      eighteenthBirthdayIso: null,
      reason: 'missing_dob',
    };
  }
  const dob = parseIsoDateParts(dobRaw);
  if (!dob || !isValidIsoDateString(dobRaw)) {
    return {
      classification: 'unverified',
      ageYears: null,
      fourteenthBirthdayIso: null,
      eighteenthBirthdayIso: null,
      reason: 'invalid_dob',
    };
  }
  const ref = parseIsoDateParts(params.referenceDate);
  if (!ref || !isValidIsoDateString(params.referenceDate)) {
    return {
      classification: 'unverified',
      ageYears: null,
      fourteenthBirthdayIso: null,
      eighteenthBirthdayIso: null,
      reason: 'invalid_reference_date',
    };
  }
  if (compareIsoDates(dobRaw, params.referenceDate) > 0) {
    return {
      classification: 'unverified',
      ageYears: null,
      fourteenthBirthdayIso: null,
      eighteenthBirthdayIso: null,
      reason: 'dob_after_reference_date',
    };
  }

  const birthdayThisYearIso = getBirthdayIsoInYear(dobRaw, ref.year);
  let age = ref.year - dob.year;
  if (birthdayThisYearIso && compareIsoDates(params.referenceDate, birthdayThisYearIso) < 0) {
    age -= 1;
  }

  const fourteenthBirthdayIso = getAgeMilestoneBirthdayIso(dobRaw, 14);
  const eighteenthBirthdayIso = getAgeMilestoneBirthdayIso(dobRaw, 18);

  if (age >= 18) {
    return {
      classification: 'adult',
      ageYears: age,
      fourteenthBirthdayIso,
      eighteenthBirthdayIso,
      reason: 'valid_adult',
    };
  }
  if (age >= 14) {
    return {
      classification: 'adolescent',
      ageYears: age,
      fourteenthBirthdayIso,
      eighteenthBirthdayIso,
      reason: 'valid_adolescent',
    };
  }
  return {
    classification: 'unverified',
    ageYears: age,
    fourteenthBirthdayIso,
    eighteenthBirthdayIso,
    reason: 'under_adolescent_age',
  };
}

export interface Section117RuleResolution {
  establishmentType: EstablishmentType;
  ageClassification: WorkerAgeClassification;
  referenceDate: string;
  divisor: number | null;
  normalCapDays: number | null;
  capVerificationStatus: 'verified' | 'UNVERIFIED';
  divisorVerificationStatus: 'verified' | 'UNVERIFIED';
  legalSection: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  source: string;
  refusedLeaveSeparateBeyondCap: true;
  maternityContinuityLimitDays: number;
  note: string;
}

/**
 * Date-effective Section 117 earned leave rule resolver (BLA 2006 + Act No. 43 of 2026).
 *
 * Verified rules:
 * - Adult Sec. 117(1):
 *   - factory / road_transport: 1:18, cap 40
 *   - shop / commercial_industrial: 1:18, cap 60
 *   - tea_plantation: 1:22, cap 60
 *   - newspaper: 1:11, cap UNVERIFIED
 * - Adolescent Sec. 117(2):
 *   - factory: 1:15 BEFORE 2026-04-10, 1:14 ON/AFTER 2026-04-10 (Act No. 43 of 2026), cap 60
 *   - tea_plantation: 1:18, cap 60
 *   - shop / commercial_industrial: 1:14, cap 80
 *   - road_transport / newspaper / custom: UNVERIFIED (never invent rules)
 * - Unverified age: returns null divisor/cap with UNVERIFIED status.
 */
export function resolveSection117EarnedLeaveRule(params: {
  establishmentType: EstablishmentType;
  ageClassification: WorkerAgeClassification;
  referenceDate: string;
}): Section117RuleResolution {
  const { establishmentType, ageClassification, referenceDate } = params;
  const isPost2026 =
    isValidIsoDateString(referenceDate) &&
    compareIsoDates(referenceDate, SECTION_117_EFFECTIVE_DATE_2026) >= 0;
  const maternityContinuityLimitDays = isPost2026
    ? MATERNITY_CONTINUITY_DAYS_FROM_2026
    : MATERNITY_CONTINUITY_DAYS_PRE_2026;

  if (ageClassification === 'unverified') {
    return {
      establishmentType,
      ageClassification,
      referenceDate,
      divisor: null,
      normalCapDays: null,
      capVerificationStatus: 'UNVERIFIED',
      divisorVerificationStatus: 'UNVERIFIED',
      legalSection: 'Sec. 117 (age unverified)',
      effectiveFrom: isPost2026 ? SECTION_117_EFFECTIVE_DATE_2026 : '2006-10-11',
      effectiveTo: null,
      source: 'Bangladesh Labour Act, 2006 & Act No. 43 of 2026',
      refusedLeaveSeparateBeyondCap: true,
      maternityContinuityLimitDays,
      note: 'Date of birth is missing or invalid; age classification is unverified so no statutory divisor/cap is assumed.',
    };
  }

  if (ageClassification === 'adult') {
    switch (establishmentType) {
      case 'factory':
        return {
          establishmentType,
          ageClassification,
          referenceDate,
          divisor: 18,
          normalCapDays: 40,
          capVerificationStatus: 'verified',
          divisorVerificationStatus: 'verified',
          legalSection: 'Sec. 117(1)(a) & Sec. 117(5)(a)',
          effectiveFrom: '2006-10-11',
          effectiveTo: null,
          source: 'Bangladesh Labour Act, 2006 (adult factory unaffected by 2026 adolescent amendment)',
          refusedLeaveSeparateBeyondCap: true,
          maternityContinuityLimitDays,
          note: 'Adult factory worker: 1 day per 18 workdays, normal cap 40 days.',
        };
      case 'road_transport':
        return {
          establishmentType,
          ageClassification,
          referenceDate,
          divisor: 18,
          normalCapDays: 40,
          capVerificationStatus: 'verified',
          divisorVerificationStatus: 'verified',
          legalSection: 'Sec. 117(1)(a) & Sec. 117(5)(a)',
          effectiveFrom: '2006-10-11',
          effectiveTo: null,
          source: 'Bangladesh Labour Act, 2006',
          refusedLeaveSeparateBeyondCap: true,
          maternityContinuityLimitDays,
          note: 'Adult road transport worker: 1 day per 18 workdays, normal cap 40 days.',
        };
      case 'shop':
      case 'commercial_industrial':
        return {
          establishmentType,
          ageClassification,
          referenceDate,
          divisor: 18,
          normalCapDays: 60,
          capVerificationStatus: 'verified',
          divisorVerificationStatus: 'verified',
          legalSection: 'Sec. 117(1)(a) & Sec. 117(5)(b)',
          effectiveFrom: '2006-10-11',
          effectiveTo: null,
          source: 'Bangladesh Labour Act, 2006',
          refusedLeaveSeparateBeyondCap: true,
          maternityContinuityLimitDays,
          note: 'Adult shop/commercial/industrial worker: 1 day per 18 workdays, normal cap 60 days.',
        };
      case 'tea_plantation':
        return {
          establishmentType,
          ageClassification,
          referenceDate,
          divisor: 22,
          normalCapDays: 60,
          capVerificationStatus: 'verified',
          divisorVerificationStatus: 'verified',
          legalSection: 'Sec. 117(1)(b) & Sec. 117(5)(b)',
          effectiveFrom: '2006-10-11',
          effectiveTo: null,
          source: 'Bangladesh Labour Act, 2006',
          refusedLeaveSeparateBeyondCap: true,
          maternityContinuityLimitDays,
          note: 'Adult tea plantation worker: 1 day per 22 workdays, normal cap 60 days.',
        };
      case 'newspaper':
        return {
          establishmentType,
          ageClassification,
          referenceDate,
          divisor: 11,
          normalCapDays: null,
          capVerificationStatus: 'UNVERIFIED',
          divisorVerificationStatus: 'verified',
          legalSection: 'Sec. 117(1)(c)',
          effectiveFrom: '2006-10-11',
          effectiveTo: null,
          source: 'Bangladesh Labour Act, 2006',
          refusedLeaveSeparateBeyondCap: true,
          maternityContinuityLimitDays,
          note: 'Adult newspaper worker: 1 day per 11 workdays. Accumulation cap is UNVERIFIED from primary text in this session.',
        };
      case 'custom':
      default:
        return {
          establishmentType,
          ageClassification,
          referenceDate,
          divisor: null,
          normalCapDays: null,
          capVerificationStatus: 'UNVERIFIED',
          divisorVerificationStatus: 'UNVERIFIED',
          legalSection: 'Sec. 117 (custom category)',
          effectiveFrom: '2006-10-11',
          effectiveTo: null,
          source: 'User-configured establishment',
          refusedLeaveSeparateBeyondCap: true,
          maternityContinuityLimitDays,
          note: 'Custom establishment category has no verified statutory divisor/cap; marked UNVERIFIED.',
        };
    }
  }

  // Adolescent (Sec. 117(2))
  switch (establishmentType) {
    case 'factory':
      return {
        establishmentType,
        ageClassification,
        referenceDate,
        divisor: isPost2026 ? 14 : 15,
        normalCapDays: 60,
        capVerificationStatus: 'verified',
        divisorVerificationStatus: 'verified',
        legalSection: 'Sec. 117(2)(a) & Sec. 117(6)(a)',
        effectiveFrom: isPost2026 ? SECTION_117_EFFECTIVE_DATE_2026 : '2006-10-11',
        effectiveTo: isPost2026 ? null : '2026-04-09',
        source: isPost2026
          ? 'Bangladesh Labour (Amendment) Act, 2026 (Act No. 43 of 2026)'
          : 'Bangladesh Labour Act, 2006 (Pre-2026-04-10)',
        refusedLeaveSeparateBeyondCap: true,
        maternityContinuityLimitDays,
        note: isPost2026
          ? 'Adolescent factory worker (on/after 2026-04-10): 1 day per 14 workdays, normal cap 60 days.'
          : 'Adolescent factory worker (before 2026-04-10): 1 day per 15 workdays, normal cap 60 days.',
      };
    case 'tea_plantation':
      return {
        establishmentType,
        ageClassification,
        referenceDate,
        divisor: 18,
        normalCapDays: 60,
        capVerificationStatus: 'verified',
        divisorVerificationStatus: 'verified',
        legalSection: 'Sec. 117(2)(b) & Sec. 117(6)(a)',
        effectiveFrom: '2006-10-11',
        effectiveTo: null,
        source: 'Bangladesh Labour Act, 2006',
        refusedLeaveSeparateBeyondCap: true,
        maternityContinuityLimitDays,
        note: 'Adolescent tea plantation worker: 1 day per 18 workdays, normal cap 60 days.',
      };
    case 'shop':
    case 'commercial_industrial':
      return {
        establishmentType,
        ageClassification,
        referenceDate,
        divisor: 14,
        normalCapDays: 80,
        capVerificationStatus: 'verified',
        divisorVerificationStatus: 'verified',
        legalSection: 'Sec. 117(2)(c) & Sec. 117(6)(b)',
        effectiveFrom: '2006-10-11',
        effectiveTo: null,
        source: 'Bangladesh Labour Act, 2006',
        refusedLeaveSeparateBeyondCap: true,
        maternityContinuityLimitDays,
        note: 'Adolescent shop/commercial/industrial worker: 1 day per 14 workdays, normal cap 80 days.',
      };
    case 'road_transport':
    case 'newspaper':
    case 'custom':
    default:
      return {
        establishmentType,
        ageClassification,
        referenceDate,
        divisor: null,
        normalCapDays: null,
        capVerificationStatus: 'UNVERIFIED',
        divisorVerificationStatus: 'UNVERIFIED',
        legalSection: 'Sec. 117(2) (unverified category)',
        effectiveFrom: isPost2026 ? SECTION_117_EFFECTIVE_DATE_2026 : '2006-10-11',
        effectiveTo: null,
        source: 'Bangladesh Labour Act, 2006 & Act No. 43 of 2026',
        refusedLeaveSeparateBeyondCap: true,
        maternityContinuityLimitDays,
        note: 'Adolescent rule for this establishment category is UNVERIFIED from primary sources; no divisor/cap invented.',
      };
  }
}

export type EarnedLeaveCalculationStatus =
  | 'verified_statutory'
  | 'explicit_override'
  | 'UNVERIFIED_AGE'
  | 'UNVERIFIED_CATEGORY'
  | 'INSUFFICIENT_DATA';

export interface EarnedLeaveOverrideConfig {
  divisor: number;
  normalCapDays?: number | null;
  sourceLabel: string;
  provenance: 'explicit_contractual' | 'company_policy' | 'manual_override';
}

export interface SegmentedEarnedLeaveSegment {
  startDate: string;
  endDate: string;
  ageClassification: WorkerAgeClassification;
  divisor: number | null;
  normalCapDays: number | null;
  workedDays: number;
  /** Exact fractional accrual (`workedDays / divisor`) for this segment before cross-segment flooring. */
  exactAccruedDays: number | null;
  /** Per-segment floored value for informational display only; total accrual sums exact fractions first. */
  flooredAccruedDays: number;
  accruedDays: number;
  legalSection: string;
  verificationStatus: 'verified' | 'UNVERIFIED';
}

export interface SegmentedEarnedLeaveResult {
  calculationStatus: Exclude<EarnedLeaveCalculationStatus, 'explicit_override'>;
  segments: SegmentedEarnedLeaveSegment[];
  totalWorkedDays: number;
  /** Exact sum of fractional accruals across all verified segments; null when any worked segment is unverified. */
  totalExactAccruedDays: number | null;
  /** Floored total using exact rational arithmetic so legitimate fractional accrual is never lost across segments. */
  totalAccruedDays: number;
  endAgeClassification: WorkerAgeClassification;
  endRule: Section117RuleResolution;
  hasTransitionBoundary: boolean;
  transitionDates: string[];
  excludedInvalidDates: number;
  duplicateDatesRemoved: number;
  warnings: string[];
}

function shiftIsoDateByDaysLocal(isoDate: string, deltaDays: number): string | null {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) return null;
  const dt = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + deltaDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

function gcdBigInt(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0n ? 1n : x;
}

/**
 * Checks whether `[joinDate .. asOfDate]` crosses a legally meaningful rule boundary:
 * 1) Worker's 18th birthday (adolescent -> adult)
 * 2) 2026-04-10 (ONLY when the worker is adolescent on 2026-04-09 in a factory)
 */
export function getRelevantEarnedLeaveTransitionDates(params: {
  joinDate?: string;
  asOfDate: string;
  dateOfBirth?: string | null;
  establishmentType: EstablishmentType;
}): string[] {
  const { joinDate, asOfDate, dateOfBirth, establishmentType } = params;
  if (
    !joinDate ||
    !isValidIsoDateString(joinDate) ||
    !isValidIsoDateString(asOfDate) ||
    compareIsoDates(joinDate, asOfDate) >= 0
  ) {
    return [];
  }

  const transitions = new Set<string>();
  const eighteenth =
    dateOfBirth && isValidIsoDateString(dateOfBirth)
      ? getEighteenthBirthdayIso(dateOfBirth)
      : null;

  if (
    eighteenth &&
    compareIsoDates(eighteenth, joinDate) > 0 &&
    compareIsoDates(eighteenth, asOfDate) <= 0
  ) {
    transitions.add(eighteenth);
  }

  if (
    establishmentType === 'factory' &&
    compareIsoDates(SECTION_117_EFFECTIVE_DATE_2026, joinDate) > 0 &&
    compareIsoDates(SECTION_117_EFFECTIVE_DATE_2026, asOfDate) <= 0
  ) {
    const ageBefore2026 = classifyWorkerAgeForDate({
      dateOfBirth,
      referenceDate: '2026-04-09',
    });
    if (ageBefore2026.classification === 'adolescent') {
      transitions.add(SECTION_117_EFFECTIVE_DATE_2026);
    }
  }

  return Array.from(transitions).sort(compareIsoDates);
}

/**
 * Splits a multi-year employment span across:
 * 1) The worker's 18th birthday (adolescent -> adult transition)
 * 2) 2026-04-10 (Act No. 43 of 2026 adolescent factory 1:15 -> 1:14 transition)
 *
 * Phase 4.4.1 guarantees:
 * - Never applies the adolescent 1:14 rate to adult periods or post-2026 rates to pre-2026 periods.
 * - Never assumes a fallback divisor (e.g., 18) when age or establishment rule is unverified.
 * - Deduplicates and strictly excludes invalid or out-of-range worked dates.
 * - Uses exact BigInt rational addition across segments so legitimate fractional accrual is never lost.
 */
export function calculateSegmentedEarnedLeaveAccrual(params: {
  joinDate: string;
  asOfDate: string;
  dateOfBirth?: string | null;
  establishmentType: EstablishmentType;
  workedDates?: string[] | ReadonlySet<string>;
  /** Optional per-date weight overrides in [0..1] (e.g. 0.5 for a day with half-day unpaid leave and other half worked). */
  workedDateWeights?: ReadonlyMap<string, number>;
}): SegmentedEarnedLeaveResult {
  const { joinDate, asOfDate, dateOfBirth, establishmentType, workedDates, workedDateWeights } = params;

  const endAge = classifyWorkerAgeForDate({ dateOfBirth, referenceDate: asOfDate });
  const endRule = resolveSection117EarnedLeaveRule({
    establishmentType,
    ageClassification: endAge.classification,
    referenceDate: asOfDate,
  });

  if (
    !isValidIsoDateString(joinDate) ||
    !isValidIsoDateString(asOfDate) ||
    compareIsoDates(joinDate, asOfDate) > 0
  ) {
    return {
      calculationStatus: 'INSUFFICIENT_DATA',
      segments: [],
      totalWorkedDays: 0,
      totalExactAccruedDays: null,
      totalAccruedDays: 0,
      endAgeClassification: endAge.classification,
      endRule,
      hasTransitionBoundary: false,
      transitionDates: [],
      excludedInvalidDates: 0,
      duplicateDatesRemoved: 0,
      warnings: ['invalid_service_date_range'],
    };
  }

  const transitionDates = getRelevantEarnedLeaveTransitionDates({
    joinDate,
    asOfDate,
    dateOfBirth,
    establishmentType,
  });

  // Always split at 14th birthday, 18th birthday, and 2026-04-10 when inside (joinDate..asOfDate] and age is valid
  const splitBoundaries = new Set<string>(transitionDates);
  if (dateOfBirth && isValidIsoDateString(dateOfBirth)) {
    const fourteenth = getAgeMilestoneBirthdayIso(dateOfBirth, 14);
    if (
      fourteenth &&
      compareIsoDates(fourteenth, joinDate) > 0 &&
      compareIsoDates(fourteenth, asOfDate) <= 0
    ) {
      splitBoundaries.add(fourteenth);
    }
  }
  const ranges: Array<{ startDate: string; endDate: string }> = [];
  let cursor = joinDate;
  for (const b of Array.from(splitBoundaries).sort(compareIsoDates)) {
    const dayBefore = shiftIsoDateByDaysLocal(b, -1);
    if (dayBefore && compareIsoDates(dayBefore, cursor) >= 0) {
      ranges.push({ startDate: cursor, endDate: dayBefore });
    }
    cursor = b;
  }
  ranges.push({ startDate: cursor, endDate: asOfDate });

  // Validate, range-filter, and deduplicate workedDates
  const rawInput = workedDates ? Array.from(workedDates) : [];
  const seen = new Set<string>();
  let excludedInvalidDates = 0;
  let duplicateDatesRemoved = 0;
  for (const raw of rawInput) {
    const d = typeof raw === 'string' ? raw.trim() : '';
    if (
      !d ||
      !isValidIsoDateString(d) ||
      compareIsoDates(d, joinDate) < 0 ||
      compareIsoDates(d, asOfDate) > 0
    ) {
      excludedInvalidDates += 1;
      continue;
    }
    if (seen.has(d)) {
      duplicateDatesRemoved += 1;
      continue;
    }
    seen.add(d);
  }
  const uniqueValidDates = Array.from(seen).sort(compareIsoDates);

  const warnings: string[] = [];
  if (excludedInvalidDates > 0) {
    warnings.push(`excluded_invalid_or_out_of_range_dates:${excludedInvalidDates}`);
  }
  if (duplicateDatesRemoved > 0) {
    warnings.push(`removed_duplicate_worked_dates:${duplicateDatesRemoved}`);
  }

  const segments: SegmentedEarnedLeaveSegment[] = [];
  let totalWorkedDays = 0;
  let exactNum = 0n;
  let exactDen = 1n;
  let hasUnverifiedAgeSegment = false;
  let hasUnverifiedCategorySegment = false;

  for (const r of ranges) {
    const ageAtStart = classifyWorkerAgeForDate({
      dateOfBirth,
      referenceDate: r.startDate,
    });
    const rule = resolveSection117EarnedLeaveRule({
      establishmentType,
      ageClassification: ageAtStart.classification,
      referenceDate: r.startDate,
    });
    const segDates = uniqueValidDates.filter(
      (d) => compareIsoDates(d, r.startDate) >= 0 && compareIsoDates(d, r.endDate) <= 0
    );
    let countHalves = 0;
    for (const d of segDates) {
      const w = workedDateWeights?.get(d);
      const clampedW =
        typeof w === 'number' && Number.isFinite(w) ? Math.max(0, Math.min(1, w)) : 1;
      // Preserve exact half-day precision (0 / 0.5 / 1) without floating-point drift
      countHalves += Math.round(clampedW * 2);
    }
    const count = countHalves / 2;

    const isVerified = rule.divisor !== null && rule.divisorVerificationStatus === 'verified';
    let exactSeg: number | null = null;
    let flooredSeg = 0;

    if (isVerified && rule.divisor !== null && rule.divisor > 0) {
      exactSeg = Math.round((count / rule.divisor) * 10000) / 10000;
      flooredSeg = Math.floor(count / rule.divisor);
      const numB = BigInt(countHalves);
      const denB = BigInt(Math.round(rule.divisor)) * 2n;
      const newNum = exactNum * denB + numB * exactDen;
      const newDen = exactDen * denB;
      const g = gcdBigInt(newNum, newDen);
      exactNum = newNum / g;
      exactDen = newDen / g;
    } else if (count > 0 || ranges.length === 1) {
      if (ageAtStart.classification === 'unverified') {
        hasUnverifiedAgeSegment = true;
      } else {
        hasUnverifiedCategorySegment = true;
      }
    }

    totalWorkedDays = round2(totalWorkedDays + count);
    segments.push({
      startDate: r.startDate,
      endDate: r.endDate,
      ageClassification: ageAtStart.classification,
      divisor: rule.divisor,
      normalCapDays: rule.normalCapDays,
      workedDays: count,
      exactAccruedDays: exactSeg,
      flooredAccruedDays: flooredSeg,
      accruedDays: flooredSeg,
      legalSection: rule.legalSection,
      verificationStatus: isVerified ? 'verified' : 'UNVERIFIED',
    });
  }

  let calculationStatus: Exclude<EarnedLeaveCalculationStatus, 'explicit_override'> =
    'verified_statutory';
  let totalExactAccruedDays: number | null =
    Math.round((Number(exactNum) / Number(exactDen)) * 10000) / 10000;
  let totalAccruedDays = Number(exactNum / exactDen);

  if (endAge.classification === 'unverified' || hasUnverifiedAgeSegment) {
    calculationStatus = 'UNVERIFIED_AGE';
    totalExactAccruedDays = null;
    totalAccruedDays = 0;
    warnings.push('age_unverified_no_statutory_divisor_applied');
  } else if (endRule.divisorVerificationStatus !== 'verified' || hasUnverifiedCategorySegment) {
    calculationStatus = 'UNVERIFIED_CATEGORY';
    totalExactAccruedDays = null;
    totalAccruedDays = 0;
    warnings.push('establishment_category_unverified_no_statutory_divisor_applied');
  } else if (!workedDates) {
    calculationStatus = 'INSUFFICIENT_DATA';
    totalExactAccruedDays = null;
    totalAccruedDays = 0;
    warnings.push('worked_dates_missing_for_segmented_accrual');
  }

  if (
    calculationStatus === 'verified_statutory' &&
    endRule.capVerificationStatus === 'UNVERIFIED'
  ) {
    warnings.push('accumulation_cap_unverified');
  }

  return {
    calculationStatus,
    segments,
    totalWorkedDays,
    totalExactAccruedDays,
    totalAccruedDays,
    endAgeClassification: endAge.classification,
    endRule,
    hasTransitionBoundary: transitionDates.length > 0,
    transitionDates,
    excludedInvalidDates,
    duplicateDatesRemoved,
    warnings,
  };
}

export type ContinuityInterruptionKind =
  | 'holiday'
  | 'paid_leave'
  | 'sick_or_accident_paid'
  | 'sick_or_accident_unpaid'
  | 'maternity_leave'
  | 'layoff'
  | 'legal_strike_or_illegal_lockout'
  | 'unauthorized_absence'
  | 'other_unverified_absence';

export interface ContinuityInterruptionEntry {
  kind: ContinuityInterruptionKind;
  days: number;
  note?: string;
}

export interface Section117ContinuityResult {
  referenceDate: string;
  maternityStatutoryLimitDays: number;
  nonBreakingDays: number;
  maternityCountedDays: number;
  maternityExcessDays: number;
  flaggedAbsenceDays: number;
  hasConfirmedContinuityBreak: boolean;
  warnings: string[];
  breakdown: Record<ContinuityInterruptionKind, number>;
}

/**
 * Evaluates Section 117(8) continuous service interruptions.
 * Does NOT treat holidays, paid leave, sick/accident leave (paid or unpaid),
 * maternity leave up to statutory limit (112 pre-2026-04-10 / 120 on/after 2026-04-10),
 * lay-off, or legal strike / illegal lockout as breaking continuous service.
 * Flags unauthorized or unverified absences without silently declaring every absence a break.
 */
export function evaluateSection117Continuity(params: {
  referenceDate: string;
  interruptions: ContinuityInterruptionEntry[];
}): Section117ContinuityResult {
  const isPost2026 =
    isValidIsoDateString(params.referenceDate) &&
    compareIsoDates(params.referenceDate, SECTION_117_EFFECTIVE_DATE_2026) >= 0;
  const maternityLimit = isPost2026
    ? MATERNITY_CONTINUITY_DAYS_FROM_2026
    : MATERNITY_CONTINUITY_DAYS_PRE_2026;

  const breakdown: Record<ContinuityInterruptionKind, number> = {
    holiday: 0,
    paid_leave: 0,
    sick_or_accident_paid: 0,
    sick_or_accident_unpaid: 0,
    maternity_leave: 0,
    layoff: 0,
    legal_strike_or_illegal_lockout: 0,
    unauthorized_absence: 0,
    other_unverified_absence: 0,
  };

  for (const item of params.interruptions) {
    const safeDays = Math.max(0, Number.isFinite(item.days) ? item.days : 0);
    breakdown[item.kind] += safeDays;
  }

  const maternityCountedDays = Math.min(maternityLimit, breakdown.maternity_leave);
  const maternityExcessDays = Math.max(0, breakdown.maternity_leave - maternityLimit);
  const nonBreakingDays = round2(
    breakdown.holiday +
      breakdown.paid_leave +
      breakdown.sick_or_accident_paid +
      breakdown.sick_or_accident_unpaid +
      maternityCountedDays +
      breakdown.layoff +
      breakdown.legal_strike_or_illegal_lockout
  );
  const flaggedAbsenceDays = round2(
    breakdown.unauthorized_absence + breakdown.other_unverified_absence + maternityExcessDays
  );

  const warnings: string[] = [];
  if (maternityExcessDays > 0) {
    warnings.push(
      `maternity_exceeds_statutory_limit_${maternityLimit}_days_by_${round2(maternityExcessDays)}`
    );
  }
  if (breakdown.unauthorized_absence > 0) {
    warnings.push('unauthorized_absence_needs_review_for_continuity');
  }
  if (breakdown.other_unverified_absence > 0) {
    warnings.push('unverified_absence_not_assumed_continuity_break');
  }

  return {
    referenceDate: params.referenceDate,
    maternityStatutoryLimitDays: maternityLimit,
    nonBreakingDays,
    maternityCountedDays: round2(maternityCountedDays),
    maternityExcessDays: round2(maternityExcessDays),
    flaggedAbsenceDays,
    // Never automatically break continuity without explicit employer/legal determination; flag for review.
    hasConfirmedContinuityBreak: false,
    warnings,
    breakdown,
  };
}

export function createDefaultLeavePolicySettings(): LeavePolicySettings {
  return {
    establishment_type: 'factory',
    weekly_off_day: DEFAULT_WEEKLY_OFF_DAY,
    earned_leave_divisor: 18,
    earned_leave_max_cap: 40,
    maternity_entitlement_days: 120,
    festival_holiday_entitlement_days: 13,
    reserve_pending_balance: false,
    allow_intentional_overlap: false,
    updated_at: '2026-01-01T00:00:00.000Z',
  };
}

/**
 * Authoritative baseline statutory leave & holiday rules mapped against
 * Bangladesh Labour Act, 2006 and 2025/2026 Amendment updates.
 * Rules whose exact Gazette/DIFE text could not be fetched directly are explicitly
 * marked `secondary_verified_pending_gazette` or `unverified` and remain user-configurable.
 */
export const STATUTORY_LEAVE_RULE_DEFAULTS: LeaveCategoryRule[] = [
  {
    id: 'rule-casual-2006',
    leave_type: 'casual',
    label_en: 'Casual Leave (CL)',
    label_bn: 'নৈমিত্তিক ছুটি (CL)',
    source_type: 'statutory',
    is_paid: true,
    annual_entitlement: 10,
    accrual_method: 'fixed_annual',
    accrual_rate: 10,
    min_service_months: 0,
    carry_forward_allowed: false,
    max_accumulation: 10,
    encashment_eligible: false,
    requires_medical_doc: false,
    partial_day_allowed: true,
    effective_from: '2006-10-11',
    effective_to: null,
    is_active: true,
    establishment_types: ['factory', 'commercial_industrial', 'shop', 'road_transport', 'newspaper'],
    legal_source: 'Bangladesh Labour Act, 2006',
    legal_section: 'Sec. 115',
    verification_status: 'secondary_verified_pending_gazette',
    verification_note_en: '10 paid days per calendar year; does not carry forward (lapses at year-end). Tea plantation workers excluded under Sec. 115. Under Labour Rules 2015 Rule 106, mid-year joiners receive proportionate CL; prefixed/suffixed holidays do not count, while holidays falling inside a CL block count.',
    verification_note_bn: 'প্রতি পঞ্জিকা বর্ষে ১০ দিন সবেতন; পরবর্তী বছরে জমা হয় না (বছর শেষে মেয়াদোত্তীর্ণ হয়)। চা-বাগান শ্রমিকরা ধারা ১১৫ থেকে বাদ। শ্রম বিধিমালা ২০১৫-এর বিধি ১০৬ অনুযায়ী বছরের মাঝপথে যোগদানকারীরা আনুপাতিক CL পান; ছুটির আগে/পরের সাপ্তাহিক/উৎসব ছুটি গণনা হয় না, তবে মাঝের ছুটি গণনা হয়।',
  },
  {
    id: 'rule-sick-2006',
    leave_type: 'sick',
    label_en: 'Sick Leave (SL)',
    label_bn: 'অসুস্থতাজনিত ছুটি (SL)',
    source_type: 'statutory',
    is_paid: true,
    annual_entitlement: 14,
    accrual_method: 'fixed_annual',
    accrual_rate: 14,
    min_service_months: 0,
    carry_forward_allowed: false,
    max_accumulation: 14,
    encashment_eligible: false,
    requires_medical_doc: true,
    partial_day_allowed: true,
    effective_from: '2006-10-11',
    effective_to: null,
    is_active: true,
    establishment_types: ['factory', 'commercial_industrial', 'shop', 'road_transport', 'tea_plantation'],
    legal_source: 'Bangladesh Labour Act, 2006',
    legal_section: 'Sec. 116',
    verification_status: 'secondary_verified_pending_gazette',
    verification_note_en: '14 paid days per calendar year; medical certificate from a registered practitioner is required. Does not carry forward (lapses at year-end). Newspaper workers follow a separate half-wage rule (1/18 of service, Sec. 116(2)). Rule 106 proportionate & in-block holiday rules apply.',
    verification_note_bn: 'প্রতি পঞ্জিকা বর্ষে ১৪ দিন সবেতন; নিবন্ধিত চিকিৎসকের সনদ প্রয়োজন। পরবর্তী বছরে জমা হয় না (বছর শেষে মেয়াদোত্তীর্ণ হয়)। সংবাদপত্র কর্মীদের ক্ষেত্রে আলাদা অর্ধ-মজুরি নিয়ম প্রযোজ্য (চাকরিকালের ১/১৮ অংশ, ধারা ১১৬(২))। বিধি ১০৬ অনুযায়ী আনুপাতিক ও মাঝের ছুটির নিয়ম প্রযোজ্য।',
  },
  {
    id: 'rule-annual-2006',
    leave_type: 'annual',
    label_en: 'Earned / Annual Leave (EL)',
    label_bn: 'অর্জিত / বাৎসরিক ছুটি (EL)',
    source_type: 'statutory',
    is_paid: true,
    annual_entitlement: 0,
    accrual_method: 'per_workday',
    accrual_rate: 18,
    min_service_months: 12,
    carry_forward_allowed: true,
    max_accumulation: 40,
    encashment_eligible: true,
    requires_medical_doc: false,
    partial_day_allowed: true,
    effective_from: '2006-10-11',
    effective_to: null,
    is_active: true,
    establishment_types: ['factory', 'commercial_industrial', 'shop', 'road_transport', 'tea_plantation', 'newspaper'],
    legal_source: 'Bangladesh Labour Act, 2006 & 2025/2026 Amendments',
    legal_section: 'Sec. 117 & Sec. 119',
    verification_status: 'secondary_verified_pending_gazette',
    verification_note_en: 'Adult BLA 2006 Sec. 117(1): 1:18 (factory/shop/commercial/industrial/transport), 1:22 (tea plantation), 1:11 (newspaper) after 12 months service. Adolescent Sec. 117(2): factory 1:15 pre-2026-04-10 and 1:14 from 2026-04-10 (Act No. 43 of 2026); tea 1:18; shop/commercial/industrial 1:14. Normal caps: adult 40/60, adolescent 60/80. Refused leave (Sec. 117(7)) preserved separately beyond normal cap. Labour Rules 2015 Rule 107(2): encashment capped at 50% of unspent EL, once per year.',
    verification_note_bn: 'প্রাপ্তবয়স্ক ধারা ১১৭(১): ১২ মাস চাকরির পর কারখানা/দোকান/বাণিজ্যিক/শিল্প/পরিবহনে ১:১৮, চা-বাগানে ১:২২, সংবাদপত্রে ১:১১। কিশোর ধারা ১১৭(২): কারখানায় ১০ এপ্রিল ২০২৬-এর আগে ১:১৫ ও পরে ১:১৪ (২০২৬ সনের ৪৩ নং আইন); চা-বাগান ১:১৮; দোকান/বাণিজ্যিক/শিল্প ১:১৪। সাধারণ সীমা প্রাপ্তবয়স্ক ৪০/৬০, কিশোর ৬০/৮০। প্রত্যাখ্যাত ছুটি (ধারা ১১৭(৭)) সাধারণ সীমার বাইরে আলাদাভাবে সংরক্ষিত থাকে। বিধি ১০৭(২): অব্যবহৃত অর্জিত ছুটির সর্বোচ্চ ৫০% বছরে একবার নগদায়নযোগ্য।',
  },
  {
    id: 'rule-maternity-2026',
    leave_type: 'maternity',
    label_en: 'Maternity Leave (ML)',
    label_bn: 'মাতৃত্বকালীন ছুটি (ML)',
    source_type: 'statutory',
    is_paid: true,
    annual_entitlement: 120,
    accrual_method: 'fixed_annual',
    accrual_rate: 120,
    min_service_months: 6,
    carry_forward_allowed: false,
    max_accumulation: 120,
    encashment_eligible: false,
    requires_medical_doc: true,
    partial_day_allowed: false,
    effective_from: '2025-11-17',
    effective_to: null,
    is_active: true,
    establishment_types: ['factory', 'commercial_industrial', 'shop', 'road_transport', 'tea_plantation', 'newspaper'],
    legal_source: 'Bangladesh Labour (Amendment) Ordinance, 2025 / Act 2026',
    legal_section: 'Sec. 46',
    verification_status: 'secondary_verified_pending_gazette',
    verification_note_en: 'Extended from 112 days (16 weeks) to 120 days (60 pre-natal + 60 post-natal) for eligible female workers with 6+ months service. Legacy 112-day rule remains configurable for pre-amendment or transition policies.',
    verification_note_bn: '২০২৫/২০২৬ সংশোধনীতে যোগ্য নারী শ্রমিকদের (কমপক্ষে ৬ মাস চাকরি) মাতৃত্বকালীন ছুটি ১১২ দিন থেকে বাড়িয়ে ১২০ দিন (৬০+৬০) করা হয়েছে। পুরোনো ১১২ দিনের নিয়ম প্রয়োজনে পরিবর্তনযোগ্য।',
  },
  {
    id: 'rule-maternity-legacy',
    leave_type: 'maternity',
    label_en: 'Maternity Leave (ML)',
    label_bn: 'মাতৃত্বকালীন ছুটি (ML)',
    source_type: 'statutory',
    is_paid: true,
    annual_entitlement: 112,
    accrual_method: 'fixed_annual',
    accrual_rate: 112,
    min_service_months: 6,
    carry_forward_allowed: false,
    max_accumulation: 112,
    encashment_eligible: false,
    requires_medical_doc: true,
    partial_day_allowed: false,
    effective_from: '2006-10-11',
    effective_to: '2025-11-16',
    is_active: true,
    establishment_types: ['factory', 'commercial_industrial', 'shop', 'road_transport', 'tea_plantation', 'newspaper'],
    legal_source: 'Bangladesh Labour Act, 2006 (Pre-2025 Amendment)',
    legal_section: 'Sec. 46',
    verification_status: 'secondary_verified_pending_gazette',
    verification_note_en: 'Pre-amendment statutory rule: 16 weeks (112 days) — 8 weeks before and 8 weeks after delivery.',
    verification_note_bn: 'সংশোধন-পূর্ব নিয়ম: ১৬ সপ্তাহ (১১২ দিন) — প্রসবের আগে ৮ সপ্তাহ ও পরে ৮ সপ্তাহ।',
  },
  {
    id: 'rule-festival-2026',
    leave_type: 'festival_holiday',
    label_en: 'Festival Holiday (FH)',
    label_bn: 'উৎসব ছুটি (FH)',
    source_type: 'statutory',
    is_paid: true,
    annual_entitlement: 13,
    accrual_method: 'fixed_annual',
    accrual_rate: 13,
    min_service_months: 0,
    carry_forward_allowed: false,
    max_accumulation: 13,
    encashment_eligible: false,
    requires_medical_doc: false,
    partial_day_allowed: false,
    effective_from: '2025-11-17',
    effective_to: null,
    is_active: true,
    establishment_types: ['factory', 'commercial_industrial', 'shop', 'road_transport', 'tea_plantation', 'newspaper'],
    legal_source: 'Bangladesh Labour (Amendment) Ordinance, 2025 / Act 2026',
    legal_section: 'Sec. 118(1)',
    verification_status: 'secondary_verified_pending_gazette',
    verification_note_en: 'Increased from 11 to at least 13 paid festival holidays per calendar year. Working on a festival holiday triggers separate festival compensation.',
    verification_note_bn: 'সংশোধনী অনুযায়ী বছরে ন্যূনতম সবেতন উৎসব ছুটি ১১ দিন থেকে বাড়িয়ে ১৩ দিন করা হয়েছে। উৎসব ছুটিতে ডিউটি করলে আলাদা ক্ষতিপূরণ প্রযোজ্য।',
  },
  {
    id: 'rule-festival-legacy',
    leave_type: 'festival_holiday',
    label_en: 'Festival Holiday (FH)',
    label_bn: 'উৎসব ছুটি (FH)',
    source_type: 'statutory',
    is_paid: true,
    annual_entitlement: 11,
    accrual_method: 'fixed_annual',
    accrual_rate: 11,
    min_service_months: 0,
    carry_forward_allowed: false,
    max_accumulation: 11,
    encashment_eligible: false,
    requires_medical_doc: false,
    partial_day_allowed: false,
    effective_from: '2006-10-11',
    effective_to: '2025-11-16',
    is_active: true,
    establishment_types: ['factory', 'commercial_industrial', 'shop', 'road_transport', 'tea_plantation', 'newspaper'],
    legal_source: 'Bangladesh Labour Act, 2006 (Pre-2025 Amendment)',
    legal_section: 'Sec. 118(1)',
    verification_status: 'secondary_verified_pending_gazette',
    verification_note_en: 'Pre-amendment minimum 11 paid festival holidays per calendar year.',
    verification_note_bn: 'সংশোধন-পূর্ব বছরে ন্যূনতম ১১ দিন সবেতন উৎসব ছুটি।',
  },
  {
    id: 'rule-cwh-2006',
    leave_type: 'compensatory_weekly_holiday',
    label_en: 'Compensatory Weekly Holiday (CWH)',
    label_bn: 'ক্ষতিপূরণমূলক সাপ্তাহিক ছুটি (CWH)',
    source_type: 'statutory',
    is_paid: true,
    annual_entitlement: 0,
    accrual_method: 'manual',
    accrual_rate: 0,
    min_service_months: 0,
    carry_forward_allowed: false,
    max_accumulation: 30,
    encashment_eligible: false,
    requires_medical_doc: false,
    partial_day_allowed: false,
    effective_from: '2006-10-11',
    effective_to: null,
    is_active: true,
    establishment_types: ['factory', 'commercial_industrial', 'shop', 'road_transport'],
    legal_source: 'Bangladesh Labour Act, 2006',
    legal_section: 'Sec. 103 & Sec. 104',
    verification_status: 'secondary_verified_pending_gazette',
    verification_note_en: 'Compensatory holiday of equal duration when exempted from a weekly holiday. Distinct from Alternative Holiday linked to Friday General Duty.',
    verification_note_bn: 'সাপ্তাহিক ছুটি থেকে অব্যাহতি দেওয়া হলে সমসংখ্যক ক্ষতিপূরণমূলক ছুটি প্রাপ্য। এটি জেনারেল ডিউটির বিকল্প ছুটি থেকে আলাদা।',
  },
  {
    id: 'rule-unpaid-policy',
    leave_type: 'unpaid',
    label_en: 'Leave Without Pay (LWP)',
    label_bn: 'বিনা বেতনে ছুটি (LWP)',
    source_type: 'company_policy',
    is_paid: false,
    annual_entitlement: 0,
    accrual_method: 'company_defined',
    accrual_rate: 0,
    min_service_months: 0,
    carry_forward_allowed: false,
    max_accumulation: 365,
    encashment_eligible: false,
    requires_medical_doc: false,
    partial_day_allowed: true,
    effective_from: '2006-10-11',
    effective_to: null,
    is_active: true,
    establishment_types: ['factory', 'commercial_industrial', 'shop', 'road_transport', 'tea_plantation', 'newspaper', 'custom'],
    legal_source: 'Company Policy',
    legal_section: 'N/A',
    verification_status: 'company_policy',
    verification_note_en: 'Unpaid leave approved by the employer. Deducted once from payroll and excluded from earned-leave worked days.',
    verification_note_bn: 'কর্তৃপক্ষ কর্তৃক অনুমোদিত বিনা বেতনে ছুটি। বেতন থেকে একবার কর্তন হয় এবং অর্জিত ছুটির কর্মদিবসে গণ্য হয় না।',
  },
];

export function getDefaultAccrualDivisorForEstablishment(
  establishmentType: EstablishmentType
): number {
  switch (establishmentType) {
    case 'tea_plantation':
      return 22;
    case 'newspaper':
      return 11;
    case 'factory':
    case 'commercial_industrial':
    case 'shop':
    case 'road_transport':
    case 'custom':
    default:
      return 18;
  }
}

export function getDefaultEarnedLeaveCapForEstablishment(
  establishmentType: EstablishmentType
): number {
  return establishmentType === 'commercial_industrial' ||
    establishmentType === 'shop' ||
    establishmentType === 'tea_plantation'
    ? 60
    : 40;
}

export function getWeeklyHolidayEntitlementDays(establishmentType: EstablishmentType): number {
  return establishmentType === 'commercial_industrial' || establishmentType === 'shop' ? 1.5 : 1;
}

/**
 * Returns the baseline statutory minimum fixed entitlement days for a leave type on a given date,
 * or null when the entitlement is accrual-based, manual, or not statutory.
 * Used to warn (never silently block) when a custom/company override falls below statutory minimums.
 */
export function getStatutoryMinimumForLeaveType(
  leaveType: LeaveType,
  referenceDateIso: string,
  establishmentType?: EstablishmentType
): number | null {
  const safeRef = isValidIsoDateString(referenceDateIso) ? referenceDateIso : getTodayIsoDate();
  if (leaveType === 'casual') {
    return establishmentType === 'tea_plantation' ? null : 10;
  }
  if (leaveType === 'sick') {
    return establishmentType === 'newspaper' ? null : 14;
  }
  if (leaveType === 'maternity') {
    return compareIsoDates(safeRef, '2025-11-17') >= 0 ? 120 : 112;
  }
  if (leaveType === 'festival_holiday') {
    return compareIsoDates(safeRef, '2025-11-17') >= 0 ? 13 : 11;
  }
  return null;
}

/**
 * Checks whether a date falls on the employee's configured weekly-off weekday.
 * Default weekday is 5 (Friday) to match Bangladesh RMG norms.
 */
export function isConfiguredWeeklyOffDate(
  isoDate: string,
  weeklyOffDay: number = DEFAULT_WEEKLY_OFF_DAY
): boolean {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) return false;
  const safeDay = Number.isInteger(weeklyOffDay) && weeklyOffDay >= 0 && weeklyOffDay <= 6
    ? weeklyOffDay
    : DEFAULT_WEEKLY_OFF_DAY;
  const dt = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  return dt.getUTCDay() === safeDay;
}

/**
 * Returns the effective day count of a leave record, honoring half-day / partial-day selections.
 */
export function getLeaveRecordDayCount(lv: Pick<LeaveRequest, 'start_date' | 'end_date' | 'day_portion' | 'total_days'>): number {
  if (typeof lv.total_days === 'number' && Number.isFinite(lv.total_days) && lv.total_days > 0) {
    return Math.round(lv.total_days * 100) / 100;
  }
  const inclusive = countInclusiveDays(lv.start_date, lv.end_date);
  if (inclusive <= 0) return 0;
  if (
    inclusive === 1 &&
    (lv.day_portion === 'first_half' || lv.day_portion === 'second_half')
  ) {
    return 0.5;
  }
  return inclusive;
}

/**
 * Enumerates all ISO dates covered by a leave record.
 */
export function expandLeaveDates(lv: Pick<LeaveRequest, 'start_date' | 'end_date'>): string[] {
  const count = countInclusiveDays(lv.start_date, lv.end_date);
  if (count <= 0 || count > 366) return [];
  const start = parseIsoDateParts(lv.start_date);
  if (!start) return [];
  const dates: string[] = [];
  for (let i = 0; i < count; i++) {
    const dt = new Date(Date.UTC(start.year, start.month - 1, start.day + i));
    dates.push(
      `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
        dt.getUTCDate()
      ).padStart(2, '0')}`
    );
  }
  return dates;
}

export function getLeaveRecordYear(lv: Pick<LeaveRequest, 'start_date' | 'leave_year'>): number {
  if (typeof lv.leave_year === 'number' && Number.isInteger(lv.leave_year) && lv.leave_year >= 2000) {
    return lv.leave_year;
  }
  const parts = parseIsoDateParts(lv.start_date);
  return parts?.year ?? new Date().getFullYear();
}

export function isRuleEffectiveForDate(rule: LeaveCategoryRule, referenceDateIso: string): boolean {
  if (!rule.is_active) return false;
  if (rule.effective_from && compareIsoDates(referenceDateIso, rule.effective_from) < 0) {
    return false;
  }
  if (rule.effective_to && compareIsoDates(referenceDateIso, rule.effective_to) > 0) {
    return false;
  }
  return true;
}

/**
 * Resolves active leave rules for a given calendar year and policy configuration.
 * Historical years keep rules effective on that year's reference date so policy updates
 * never retroactively distort past leave records.
 */
export function resolveEffectiveLeaveRules(params: {
  year: number;
  policy: LeavePolicySettings;
  customRules?: LeaveCategoryRule[];
  referenceDateIso?: string;
}): LeaveCategoryRule[] {
  const { year, policy, customRules = [] } = params;
  const refDate = params.referenceDateIso ?? `${year}-12-31`;

  // Start with statutory defaults effective on refDate, latest effective_from wins per leave_type
  const selectedByKey = new Map<string, LeaveCategoryRule>();
  const sortedDefaults = [...STATUTORY_LEAVE_RULE_DEFAULTS].sort((a, b) =>
    a.effective_from.localeCompare(b.effective_from)
  );

  for (const base of sortedDefaults) {
    if (!isRuleEffectiveForDate(base, refDate)) continue;
    const rule: LeaveCategoryRule = { ...base };

    // Apply policy overrides cleanly for forward years or explicit user policy
    if (rule.leave_type === 'annual') {
      rule.accrual_rate =
        policy.earned_leave_divisor > 0
          ? policy.earned_leave_divisor
          : getDefaultAccrualDivisorForEstablishment(policy.establishment_type);
      rule.max_accumulation =
        policy.earned_leave_max_cap > 0
          ? policy.earned_leave_max_cap
          : getDefaultEarnedLeaveCapForEstablishment(policy.establishment_type);
    } else if (rule.leave_type === 'maternity' && year >= 2026) {
      if (policy.maternity_entitlement_days > 0) {
        rule.annual_entitlement = policy.maternity_entitlement_days;
        rule.accrual_rate = policy.maternity_entitlement_days;
        rule.max_accumulation = policy.maternity_entitlement_days;
      }
    } else if (rule.leave_type === 'festival_holiday' && year >= 2026) {
      if (policy.festival_holiday_entitlement_days > 0) {
        rule.annual_entitlement = policy.festival_holiday_entitlement_days;
        rule.accrual_rate = policy.festival_holiday_entitlement_days;
        rule.max_accumulation = policy.festival_holiday_entitlement_days;
      }
    }

    selectedByKey.set(rule.leave_type, rule);
  }

  // Merge user/company overrides and custom leave categories
  const sortedCustom = [...customRules].sort((a, b) =>
    a.effective_from.localeCompare(b.effective_from)
  );
  for (const cr of sortedCustom) {
    if (!isRuleEffectiveForDate(cr, refDate)) continue;
    const key = cr.leave_type === 'custom' ? cr.id : cr.leave_type;
    selectedByKey.set(key, { ...cr });
  }

  return Array.from(selectedByKey.values());
}

/**
 * Checks whether a leave rule is marked as paid using its configured rule (fallback for LWP).
 * When `referenceDateIso` is provided, only active rules effective on that calendar date apply
 * (latest `effective_from` wins); future, expired, or inactive custom rules never apply retroactively.
 */
export function isLeaveTypePaid(
  leaveType: LeaveType,
  customCategoryId: string | null | undefined,
  rules: LeaveCategoryRule[],
  referenceDateIso?: string
): boolean {
  if (UNPAID_LEAVE_TYPES.has(leaveType)) return false;

  const candidates =
    leaveType === 'custom' && customCategoryId
      ? rules.filter((r) => r.id === customCategoryId)
      : rules.filter((r) => r.leave_type === leaveType);

  if (candidates.length === 0) return true;

  if (referenceDateIso && isValidIsoDateString(referenceDateIso)) {
    const effective = candidates
      .filter((r) => isRuleEffectiveForDate(r, referenceDateIso))
      .sort((a, b) =>
        compareIsoDates(a.effective_from || '0000-01-01', b.effective_from || '0000-01-01')
      );
    if (effective.length > 0) {
      return effective[effective.length - 1].is_paid;
    }
    // No matching rule is effective on this date: do not retroactively apply a future/expired/inactive rule.
    return true;
  }

  const active = candidates.filter((r) => r.is_active !== false);
  const pool = (active.length > 0 ? active : candidates).sort((a, b) =>
    compareIsoDates(a.effective_from || '0000-01-01', b.effective_from || '0000-01-01')
  );
  return pool[pool.length - 1].is_paid;
}

export interface ReconciledDateLeaveSummary {
  paid: number;
  unpaid: number;
  total: number;
  hasFullPaid: boolean;
  hasFullUnpaid: boolean;
  hasFirstHalfPaid: boolean;
  hasFirstHalfUnpaid: boolean;
  hasSecondHalfPaid: boolean;
  hasSecondHalfUnpaid: boolean;
}

function normalizeLeaveOwnerId(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Single authoritative per-calendar-date leave reconciler shared across monthly payroll,
 * Earned Leave eligibility, Leave Balance cards, and Final Settlement.
 *
 * Guarantees:
 * - Preserves system preset rules (empty/null `user_id`) while strictly excluding foreign users' custom rules.
 * - Enforces owner matching on leave rows when `strictUserScope` is true or a non-empty `userId` is supplied.
 * - Classifies paid vs. unpaid per calendar date using `isLeaveTypePaid(..., referenceDateIso)` when `leaveRules` is provided.
 * - Caps combined `paid + unpaid <= 1.0` per calendar date while supporting complementary `first_half` + `second_half` entries.
 * - Keeps duplicate identical leave entries strictly idempotent.
 * - Excludes unpaid leave portions on `absentDateSet` dates to prevent double deduction.
 */
export function reconcileLeaveDaysByDate(params: {
  leaves: LeaveRequest[];
  leaveRules?: LeaveCategoryRule[];
  userId?: string;
  rangeStart?: string;
  rangeEnd?: string;
  monthYear?: string;
  filterType?: LeaveType;
  filterCustomCategoryId?: string | null;
  absentDateSet?: ReadonlySet<string>;
  strictUserScope?: boolean;
}): Map<string, ReconciledDateLeaveSummary> {
  const {
    leaves,
    leaveRules,
    userId,
    rangeStart,
    rangeEnd,
    monthYear,
    filterType,
    filterCustomCategoryId,
    absentDateSet,
    strictUserScope = false,
  } = params;

  const targetUser = normalizeLeaveOwnerId(userId);
  const enforceOwnerMatch = strictUserScope || targetUser !== '';

  const scopedRules = leaveRules
    ? leaveRules.filter((r) => {
        const ruleOwner = normalizeLeaveOwnerId(r?.user_id);
        return !ruleOwner || (targetUser !== '' && ruleOwner === targetUser);
      })
    : null;

  interface DateLeaveSlots {
    fullPaid: boolean;
    fullUnpaid: boolean;
    firstPaid: boolean;
    firstUnpaid: boolean;
    secondPaid: boolean;
    secondUnpaid: boolean;
  }

  const slotsByDate = new Map<string, DateLeaveSlots>();
  const hasStart = Boolean(rangeStart && isValidIsoDateString(rangeStart));
  const hasEnd = Boolean(rangeEnd && isValidIsoDateString(rangeEnd));

  for (const lv of leaves) {
    if (enforceOwnerMatch) {
      const rowOwner = normalizeLeaveOwnerId(lv?.user_id);
      if (!targetUser || !rowOwner || rowOwner !== targetUser) continue;
    }
    if (!ACTIVE_LEAVE_STATUSES.has(lv.status)) continue;
    if (filterType) {
      if (lv.leave_type !== filterType) continue;
      if (filterType === 'custom' && filterCustomCategoryId !== undefined) {
        if ((lv.custom_category_id ?? null) !== (filterCustomCategoryId ?? null)) continue;
      }
    }

    const dates = expandLeaveDates(lv);
    if (dates.length === 0) continue;

    const isFirstHalf = dates.length === 1 && lv.day_portion === 'first_half';
    const isSecondHalf = dates.length === 1 && lv.day_portion === 'second_half';

    for (const d of dates) {
      if (monthYear && !d.startsWith(monthYear)) continue;
      if (hasStart && compareIsoDates(d, rangeStart!) < 0) continue;
      if (hasEnd && compareIsoDates(d, rangeEnd!) > 0) continue;

      const isPaid = scopedRules
        ? isLeaveTypePaid(lv.leave_type, lv.custom_category_id, scopedRules, d)
        : !UNPAID_LEAVE_TYPES.has(lv.leave_type);

      let slot = slotsByDate.get(d);
      if (!slot) {
        slot = {
          fullPaid: false,
          fullUnpaid: false,
          firstPaid: false,
          firstUnpaid: false,
          secondPaid: false,
          secondUnpaid: false,
        };
        slotsByDate.set(d, slot);
      }

      if (isFirstHalf) {
        if (isPaid) slot.firstPaid = true;
        else slot.firstUnpaid = true;
      } else if (isSecondHalf) {
        if (isPaid) slot.secondPaid = true;
        else slot.secondUnpaid = true;
      } else {
        if (isPaid) slot.fullPaid = true;
        else slot.fullUnpaid = true;
      }
    }
  }

  const resolved = new Map<string, ReconciledDateLeaveSummary>();
  for (const [d, slot] of slotsByDate.entries()) {
    let paid = 0;
    let unpaid = 0;

    if (slot.fullPaid) {
      paid = 1;
    } else {
      paid = (slot.firstPaid ? 0.5 : 0) + (slot.secondPaid ? 0.5 : 0);
      if (!absentDateSet?.has(d)) {
        if (slot.fullUnpaid) {
          unpaid = Math.max(0, 1 - paid);
        } else {
          const firstIsUnpaid = !slot.firstPaid && slot.firstUnpaid;
          const secondIsUnpaid = !slot.secondPaid && slot.secondUnpaid;
          unpaid = (firstIsUnpaid ? 0.5 : 0) + (secondIsUnpaid ? 0.5 : 0);
        }
      }
    }

    const cleanPaid = round2(paid);
    const cleanUnpaid = round2(unpaid);
    resolved.set(d, {
      paid: cleanPaid,
      unpaid: cleanUnpaid,
      total: round2(cleanPaid + cleanUnpaid),
      hasFullPaid: slot.fullPaid,
      hasFullUnpaid: slot.fullUnpaid,
      hasFirstHalfPaid: slot.firstPaid,
      hasFirstHalfUnpaid: slot.firstUnpaid,
      hasSecondHalfPaid: slot.secondPaid,
      hasSecondHalfUnpaid: slot.secondUnpaid,
    });
  }

  return resolved;
}

/**
 * Returns per-date fractional worked weights (0.5 for days with half-day unpaid leave and other half worked)
 * derived from the same authoritative `reconcileLeaveDaysByDate()` helper.
 */
export function buildEarnedLeaveWorkedDateWeights(params: {
  leaves?: LeaveRequest[];
  leaveRules?: LeaveCategoryRule[];
  userId?: string;
  joinDate?: string;
  asOfDate: string;
}): Map<string, number> {
  const { leaves = [], leaveRules, userId, joinDate, asOfDate } = params;
  const leaveByDate = reconcileLeaveDaysByDate({
    leaves,
    leaveRules,
    userId,
    rangeStart: joinDate,
    rangeEnd: asOfDate,
  });
  const weights = new Map<string, number>();
  for (const [d, info] of leaveByDate.entries()) {
    if (info.unpaid > 0) {
      weights.set(d, round2(Math.max(0, 1 - info.unpaid)));
    }
  }
  return weights;
}

/**
 * Returns a fractional day count for a specific leave record strictly inside a given YYYY-MM month
 * or YYYY year or [rangeStart .. rangeEnd] date window.
 */
export function countLeaveDaysInRange(
  lv: LeaveRequest,
  rangeStart: string,
  rangeEnd: string
): number {
  const dates = expandLeaveDates(lv);
  if (dates.length === 0) return 0;
  const isHalfDay =
    dates.length === 1 &&
    (lv.day_portion === 'first_half' || lv.day_portion === 'second_half');
  let total = 0;
  for (const d of dates) {
    if (compareIsoDates(d, rangeStart) >= 0 && compareIsoDates(d, rangeEnd) <= 0) {
      total += isHalfDay ? 0.5 : 1;
    }
  }
  return Math.round(total * 100) / 100;
}

/**
 * Counts strictly eligible worked days from attendance records for Earned Leave accrual.
 * Explicitly excludes:
 * - Absent days
 * - Compensatory / holiday adjustment off-days (`is_holiday_adjustment`)
 * - Weekly-off days without General Duty
 * - Ordinary holiday dates unless actually worked
 * - OT-only duty (not present in `attendance`)
 * - Approved unpaid leave dates
 */
export function getEligibleWorkedDatesForEarnedLeave(params: {
  attendance: AttendanceRecord[];
  overtime?: OvertimeRecord[];
  leaves?: LeaveRequest[];
  leaveRules?: LeaveCategoryRule[];
  userId?: string;
  holidayEvents?: HolidayEvent[];
  joinDate?: string;
  asOfDate: string;
  weeklyOffDay?: number;
  workplaceSettingsVersions?: WorkplaceSettingsVersion[];
}): string[] {
  const {
    attendance,
    overtime = [],
    leaves = [],
    leaveRules,
    userId,
    holidayEvents = [],
    joinDate,
    asOfDate,
    weeklyOffDay = DEFAULT_WEEKLY_OFF_DAY,
    workplaceSettingsVersions = [],
  } = params;

  const otByDate = new Map<string, OvertimeRecord>();
  for (const ot of overtime) {
    if (ot.date) otByDate.set(ot.date, ot);
  }

  const nonWorkingHolidayDates = new Set<string>();
  for (const h of holidayEvents) {
    if (h.status === 'cancelled') continue;
    if (
      h.event_type === 'government_holiday' ||
      h.event_type === 'factory_declared_holiday' ||
      h.event_type === 'festival_holiday' ||
      h.event_type === 'weekly_off_override' ||
      h.event_type === 'compensatory_weekly_holiday' ||
      h.event_type === 'alternative_holiday'
    ) {
      nonWorkingHolidayDates.add(h.date);
    }
  }

  const leaveByDate = reconcileLeaveDaysByDate({
    leaves,
    leaveRules,
    userId,
    rangeStart: joinDate,
    rangeEnd: asOfDate,
  });

  const eligibleDates = new Set<string>();
  for (const att of attendance) {
    if (!isValidIsoDateString(att.date)) continue;
    if (joinDate && isValidIsoDateString(joinDate) && compareIsoDates(att.date, joinDate) < 0) {
      continue;
    }
    if (isValidIsoDateString(asOfDate) && compareIsoDates(att.date, asOfDate) > 0) {
      continue;
    }
    if (att.status === 'absent') continue;
    if (att.is_holiday_adjustment) continue;
    // Exclude only full-day unpaid leave (unpaid >= 1.0); partial half-day unpaid leave
    // leaves the other worked half eligible (weighted at 0.5 by buildEarnedLeaveWorkedDateWeights).
    if ((leaveByDate.get(att.date)?.unpaid ?? 0) >= 1) continue;
    const dateWeeklyOffDay = resolveWeeklyOffDayForDate({
      versions: workplaceSettingsVersions,
      referenceDate: att.date,
      defaultWeeklyOffDay: weeklyOffDay,
    });
    // Skip pure OT-only records if mis-attached
    const ot = otByDate.get(att.date);
    if (isOvertimeOnlyDutyRecord(ot, att, dateWeeklyOffDay)) continue;

    // General Duty counts as a normal eligible worked day
    if (isGeneralDutyRecord(att)) {
      eligibleDates.add(att.date);
      continue;
    }

    // Legacy unlinked friday_duty / holiday_duty actually worked count as worked days
    if (att.status === 'friday_duty' || att.status === 'holiday_duty') {
      eligibleDates.add(att.date);
      continue;
    }

    // Regular present day — exclude if it's purely a non-worked weekly off/holiday placeholder
    if (att.status === 'present') {
      // An explicit 'present' log on a non-weekly-off / non-holiday date is eligible;
      // on a weekly off or holiday, it only counts if the worker explicitly worked (not marked as off).
      if (!isConfiguredWeeklyOffDate(att.date, dateWeeklyOffDay) || !nonWorkingHolidayDates.has(att.date)) {
        eligibleDates.add(att.date);
      }
    }
  }

  return Array.from(eligibleDates).sort(compareIsoDates);
}

export function countEligibleWorkedDaysForEarnedLeave(params: {
  attendance: AttendanceRecord[];
  overtime?: OvertimeRecord[];
  leaves?: LeaveRequest[];
  leaveRules?: LeaveCategoryRule[];
  userId?: string;
  holidayEvents?: HolidayEvent[];
  joinDate?: string;
  asOfDate: string;
  weeklyOffDay?: number;
  workplaceSettingsVersions?: WorkplaceSettingsVersion[];
}): number {
  const dates = getEligibleWorkedDatesForEarnedLeave(params);
  const weights = buildEarnedLeaveWorkedDateWeights({
    leaves: params.leaves,
    leaveRules: params.leaveRules,
    userId: params.userId,
    joinDate: params.joinDate,
    asOfDate: params.asOfDate,
  });
  let total = 0;
  for (const d of dates) {
    const w = weights.get(d);
    total += typeof w === 'number' && Number.isFinite(w) ? Math.max(0, Math.min(1, w)) : 1;
  }
  return round2(total);
}

/**
 * Non-destructive diagnostic helper that identifies plain `status: 'present'` attendance rows
 * falling on a configured weekly-off day or non-working holiday event without an explicit
 * `duty_type` or `alternative_holiday_date`. Does NOT alter eligibility counts or mutate records.
 */
export function findAmbiguousOffDayAttendanceDates(params: {
  attendance: AttendanceRecord[];
  holidayEvents?: HolidayEvent[];
  weeklyOffDay?: number;
  workplaceSettingsVersions?: WorkplaceSettingsVersion[];
}): string[] {
  const {
    attendance,
    holidayEvents = [],
    weeklyOffDay = DEFAULT_WEEKLY_OFF_DAY,
    workplaceSettingsVersions = [],
  } = params;

  const nonWorkingHolidayDates = new Set<string>();
  for (const h of holidayEvents) {
    if (h.status === 'cancelled') continue;
    if (
      h.event_type === 'government_holiday' ||
      h.event_type === 'factory_declared_holiday' ||
      h.event_type === 'festival_holiday' ||
      h.event_type === 'weekly_off_override' ||
      h.event_type === 'compensatory_weekly_holiday' ||
      h.event_type === 'alternative_holiday'
    ) {
      nonWorkingHolidayDates.add(h.date);
    }
  }

  const ambiguous = new Set<string>();
  for (const att of attendance) {
    if (!isValidIsoDateString(att.date)) continue;
    if (att.status !== 'present') continue;
    if (att.is_holiday_adjustment) continue;
    if (isGeneralDutyRecord(att)) continue;
    if (att.duty_type) continue;
    if (att.alternative_holiday_date) continue;
    const dateWeeklyOffDay = resolveWeeklyOffDayForDate({
      versions: workplaceSettingsVersions,
      referenceDate: att.date,
      defaultWeeklyOffDay: weeklyOffDay,
    });
    if (isConfiguredWeeklyOffDate(att.date, dateWeeklyOffDay) || nonWorkingHolidayDates.has(att.date)) {
      ambiguous.add(att.date);
    }
  }

  return Array.from(ambiguous).sort(compareIsoDates);
}

export type EarnedLeaveWorkedDaysSource =
  | 'attendance_dates'
  | 'payslip_aggregate'
  | 'attendance_plus_payslip_aggregate'
  | 'mixed_overlap_unresolved'
  | 'duplicate_month_conflict'
  | 'none';

export interface MixedOverlapMonthDetail {
  monthYear: string;
  attendanceDateCount: number;
  payslipPresentDays: number;
}

export interface DuplicateMonthConflictDetail {
  monthYear: string;
  conflictingPresentDays: number[];
  recordCount: number;
  slipIds: string[];
}

export interface EarnedLeaveSourceReconciliation {
  workedDaysSource: EarnedLeaveWorkedDaysSource;
  eligibleWorkedDates: string[];
  attendanceWorkedDays: number;
  payslipAggregateWorkedDays: number;
  payslipAggregateMonths: string[];
  mixedOverlapMonths: string[];
  mixedOverlapPayslipWorkedDays: number;
  mixedOverlapDetails: MixedOverlapMonthDetail[];
  hasUnresolvedOverlap: boolean;
  duplicateConflictMonths: string[];
  duplicateConflictDetails: DuplicateMonthConflictDetail[];
  hasDuplicateMonthConflict: boolean;
  warnings: string[];
}

/**
 * Single authoritative monthly attendance vs. PaySlip aggregate reconciliation helper (Phase 4.4.3).
 *
 * Rules:
 * - Attendance-only month: uses validated exact attendance dates.
 * - Payslip-only month (no attendance rows, finite positive present_days): tracks aggregate count without fabricating dates.
 * - Mixed month (attendance rows AND finite positive payslip present_days): NEVER discards payslip aggregate and
 *   NEVER blindly adds it to attendance dates; flags the month as `mixed_overlap_unresolved` with full provenance.
 * - Deduplicates multiple PaySlips for the same `month_year`.
 */
export function reconcileEarnedLeaveWorkedSources(params: {
  eligibleWorkedDates: string[];
  attendanceDatesInRange?: ReadonlyArray<string> | ReadonlySet<string>;
  attendance?: AttendanceRecord[];
  paySlips?: PaySlip[];
  joinDate?: string;
  asOfDate: string;
  userId?: string;
}): EarnedLeaveSourceReconciliation {
  const {
    eligibleWorkedDates,
    attendanceDatesInRange,
    attendance = [],
    paySlips = [],
    joinDate,
    asOfDate,
    userId,
  } = params;

  const hasValidRange =
    Boolean(joinDate) &&
    isValidIsoDateString(joinDate) &&
    isValidIsoDateString(asOfDate) &&
    compareIsoDates(joinDate!, asOfDate) <= 0;
  const joinYm = hasValidRange ? joinDate!.slice(0, 7) : null;
  const asOfYm = isValidIsoDateString(asOfDate) ? asOfDate.slice(0, 7) : null;

  // Deduplicate exact attendance worked dates
  const uniqueWorkedDates = Array.from(new Set(eligibleWorkedDates)).sort(compareIsoDates);

  // Build unique attendance date count per month (tracks ANY attendance row in range, even partial/absent)
  const attDatesByMonth = new Map<string, Set<string>>();
  const recordAttDate = (isoDate: string) => {
    if (!isValidIsoDateString(isoDate)) return;
    if (hasValidRange && (compareIsoDates(isoDate, joinDate!) < 0 || compareIsoDates(isoDate, asOfDate) > 0)) {
      return;
    }
    const ym = isoDate.slice(0, 7);
    const set = attDatesByMonth.get(ym) ?? new Set<string>();
    set.add(isoDate);
    attDatesByMonth.set(ym, set);
  };

  if (attendanceDatesInRange) {
    for (const d of attendanceDatesInRange) recordAttDate(d);
  } else {
    for (const a of attendance) {
      if (userId && a.user_id && a.user_id !== userId) continue;
      recordAttDate(a.date);
    }
  }
  for (const d of uniqueWorkedDates) recordAttDate(d);

  // Group PaySlips strictly by month_year inside range (order-independent)
  const slipsByMonth = new Map<string, PaySlip[]>();
  for (const s of paySlips) {
    if (!s || typeof s.month_year !== 'string' || !/^\d{4}-\d{2}$/.test(s.month_year)) continue;
    if (userId && s.user_id && s.user_id !== userId) continue;
    if (joinYm && asOfYm && (s.month_year < joinYm || s.month_year > asOfYm)) continue;
    const list = slipsByMonth.get(s.month_year) ?? [];
    list.push(s);
    slipsByMonth.set(s.month_year, list);
  }

  let payslipAggregateWorkedDays = 0;
  const payslipAggregateMonths: string[] = [];
  let mixedOverlapPayslipWorkedDays = 0;
  const mixedOverlapMonths: string[] = [];
  const mixedOverlapDetails: MixedOverlapMonthDetail[] = [];
  const duplicateConflictMonths: string[] = [];
  const duplicateConflictDetails: DuplicateMonthConflictDetail[] = [];

  for (const ym of Array.from(slipsByMonth.keys()).sort()) {
    const list = slipsByMonth.get(ym)!;
    const positiveSet = new Set<number>();
    const finiteNonNegSet = new Set<number>();

    for (const s of list) {
      if (typeof s.present_days === 'number' && Number.isFinite(s.present_days)) {
        if (s.present_days >= 0) {
          finiteNonNegSet.add(s.present_days);
        }
        if (s.present_days > 0) {
          positiveSet.add(s.present_days);
        }
      }
    }

    // Case C: No valid finite positive present_days in this month (all zero/negative/NaN/Infinity/missing)
    if (positiveSet.size === 0) continue;

    const attSet = attDatesByMonth.get(ym);

    // Case B: Conflicting finite non-negative present_days values (including e.g. [0, 20] or [20, 22])
    if (finiteNonNegSet.size > 1) {
      const conflictingPresentDays = Array.from(finiteNonNegSet).sort((a, b) => a - b);
      const slipIds = Array.from(
        new Set(
          list
            .map((x) => x.id)
            .filter((id): id is string => typeof id === 'string')
        )
      ).sort();
      duplicateConflictMonths.push(ym);
      duplicateConflictDetails.push({
        monthYear: ym,
        conflictingPresentDays,
        recordCount: list.length,
        slipIds,
      });
      // If attendance rows also exist in this month, preserve mixed-overlap visibility without picking one PaySlip value
      if (attSet && attSet.size > 0) {
        mixedOverlapMonths.push(ym);
      }
      continue;
    }

    // Case A: Single unique finite positive present_days (identical duplicates deduplicated; invalid values ignored)
    const uniquePresentDays = Array.from(positiveSet)[0];
    if (attSet && attSet.size > 0) {
      mixedOverlapMonths.push(ym);
      mixedOverlapPayslipWorkedDays += uniquePresentDays;
      mixedOverlapDetails.push({
        monthYear: ym,
        attendanceDateCount: attSet.size,
        payslipPresentDays: uniquePresentDays,
      });
    } else {
      payslipAggregateWorkedDays += uniquePresentDays;
      payslipAggregateMonths.push(ym);
    }
  }

  const hasDuplicateMonthConflict = duplicateConflictMonths.length > 0;
  const hasUnresolvedOverlap = mixedOverlapMonths.length > 0;
  const workedDaysSource: EarnedLeaveWorkedDaysSource = hasDuplicateMonthConflict
    ? 'duplicate_month_conflict'
    : hasUnresolvedOverlap
      ? 'mixed_overlap_unresolved'
      : payslipAggregateWorkedDays > 0 && uniqueWorkedDates.length > 0
        ? 'attendance_plus_payslip_aggregate'
        : payslipAggregateWorkedDays > 0
          ? 'payslip_aggregate'
          : uniqueWorkedDates.length > 0
            ? 'attendance_dates'
            : 'none';

  const warnings: string[] = [];
  if (hasDuplicateMonthConflict) {
    warnings.push(`payslip_duplicate_month_conflict:${duplicateConflictMonths.join(',')}`);
  }
  if (hasUnresolvedOverlap) {
    warnings.push(`attendance_payslip_overlap_unresolved:${mixedOverlapMonths.join(',')}`);
  }

  return {
    workedDaysSource,
    eligibleWorkedDates: uniqueWorkedDates,
    attendanceWorkedDays: uniqueWorkedDates.length,
    payslipAggregateWorkedDays,
    payslipAggregateMonths,
    mixedOverlapMonths,
    mixedOverlapPayslipWorkedDays,
    mixedOverlapDetails,
    hasUnresolvedOverlap,
    duplicateConflictMonths,
    duplicateConflictDetails,
    hasDuplicateMonthConflict,
    warnings,
  };
}

export type ServiceEligibilityStatus = 'eligible' | 'under_tenure' | 'unverified_join_date';

export interface AuthoritativeEarnedLeaveResult {
  calculationStatus: EarnedLeaveCalculationStatus;
  hasUnverifiedCalculation: boolean;
  eligibleServiceCompleted: boolean;
  serviceEligibilityStatus: ServiceEligibilityStatus;
  serviceMonths: number;
  eligibleWorkedDays: number;
  /** Effective statutory or override divisor; null when unverified (never silently defaulted to 18). */
  divisor: number | null;
  exactAccruedDays: number | null;
  grossAccruedDays: number;
  openingBalance: number;
  carryForwardDays: number;
  manualAdjustments: number;
  refusedLeaveAdjustments: number;
  /** Sec. 117(7) refused leave days preserved separately beyond the normal accumulation cap. */
  refusedLeavePreservedDays: number;
  usedDays: number;
  encashedDays: number;
  uncappedBalance: number;
  /** Normal statutory accumulation cap (e.g., 40/60/80) or null when unverified — never silently absorbs refused leave. */
  normalCapDays: number | null;
  normalRemainingDays: number;
  maxAccumulationCap: number | null;
  cappedAtLimit: boolean;
  remainingDays: number;
  /** Total available days including normal balance + separately preserved refused leave. */
  totalAvailableWithRefusedDays: number;
  encashableDays: number;
  ageClassification: WorkerAgeClassification;
  appliedRuleSource: string;
  appliedLegalSection: string;
  ruleVerificationStatus: 'verified' | 'UNVERIFIED' | 'override';
  isOverrideApplied: boolean;
  overrideSourceLabel: string | null;
  overrideProvenance: EarnedLeaveOverrideConfig['provenance'] | null;
  usedSegmentedAccrual: boolean;
  segments: SegmentedEarnedLeaveSegment[];
  warnings: string[];
}

/**
 * Single authoritative Earned Leave (EL) calculation engine shared across
 * LeavesPage, Dashboard LeaveSummaryHeroCard, FinalSettlementPage, and Balance Ledger.
 *
 * Phase 4.4.1 guarantees:
 * 1) Unverified age with a known establishmentType NEVER silently falls back to adult/adolescent divisor/cap.
 *    Returns `calculationStatus: 'UNVERIFIED_AGE'` while preserving opening/carry-forward/manual/refused/used balances.
 * 2) Verified statutory Section 117 rules ALWAYS take precedence over legacy default policy divisor/cap.
 * 3) Explicit contractual/company overrides must be passed via `explicitOverride` and stay distinctly traceable.
 * 4) When `workedDates` are supplied, segmented accrual runs in the real production path with exact rational math.
 * 5) Preserves Phase 4.1.1 tenure eligibility (>= 12 months) and Section 117(7) refused leave beyond normal cap.
 */
export function calculateAuthoritativeEarnedLeave(params: {
  joinDate?: string;
  asOfDate: string;
  dateOfBirth?: string | null;
  establishmentType?: EstablishmentType;
  eligibleWorkedDays: number;
  workedDates?: string[] | ReadonlySet<string>;
  /** Optional per-date fractional worked weights (e.g. 0.5 for half-day unpaid leave + other half worked). */
  workedDateWeights?: ReadonlyMap<string, number>;
  divisor?: number | null;
  maxAccumulationCap?: number | null;
  explicitOverride?: EarnedLeaveOverrideConfig | null;
  minServiceMonths?: number;
  openingBalance?: number;
  carryForwardDays?: number;
  manualAdjustments?: number;
  refusedLeaveAdjustments?: number;
  usedDays?: number;
  encashedDays?: number;
  encashmentEligible?: boolean;
  /** Phase 4.4.3: When true, unresolved mixed attendance/payslip overlap blocks verified statutory accrual. */
  hasUnresolvedOverlap?: boolean;
  /** Phase 4.4.4: When true, conflicting duplicate PaySlips block accrual even under an explicit override. */
  hasDuplicateMonthConflict?: boolean;
  /** Phase 4.4.3 / 4.4.4: Additional provenance warnings to retain on the result. */
  extraWarnings?: string[];
}): AuthoritativeEarnedLeaveResult {
  const safeWorkedFallback = Math.max(
    0,
    Math.floor(Number.isFinite(params.eligibleWorkedDays) ? params.eligibleWorkedDays : 0)
  );
  const ageRes = classifyWorkerAgeForDate({
    dateOfBirth: params.dateOfBirth,
    referenceDate: params.asOfDate,
  });
  const sec117Rule = params.establishmentType
    ? resolveSection117EarnedLeaveRule({
        establishmentType: params.establishmentType,
        ageClassification: ageRes.classification,
        referenceDate: params.asOfDate,
      })
    : null;
  const minServiceMonths = Math.max(0, params.minServiceMonths ?? 12);

  let serviceMonths = 0;
  let serviceEligibilityStatus: ServiceEligibilityStatus = 'unverified_join_date';
  if (
    params.joinDate &&
    isValidIsoDateString(params.joinDate) &&
    isValidIsoDateString(params.asOfDate)
  ) {
    const tenure = calculateServiceTenure(params.joinDate, params.asOfDate);
    if (tenure.isValid) {
      serviceMonths = tenure.years * 12 + tenure.months;
      serviceEligibilityStatus = serviceMonths >= minServiceMonths ? 'eligible' : 'under_tenure';
    }
  }
  const eligibleServiceCompleted =
    minServiceMonths === 0 ? true : serviceEligibilityStatus === 'eligible';

  const openingBalance = Number(params.openingBalance ?? 0) || 0;
  const carryForwardDays = Math.max(0, Number(params.carryForwardDays ?? 0) || 0);
  const manualAdjustments = Number(params.manualAdjustments ?? 0) || 0;
  const refusedLeaveAdjustments = Math.max(0, Number(params.refusedLeaveAdjustments ?? 0) || 0);
  const usedDays = Math.max(0, Number(params.usedDays ?? 0) || 0);
  const encashedDays = Math.max(0, Number(params.encashedDays ?? 0) || 0);

  const hasValidExplicitOverride = Boolean(
    params.explicitOverride &&
      Number.isFinite(params.explicitOverride.divisor) &&
      params.explicitOverride.divisor > 0 &&
      params.explicitOverride.sourceLabel.trim()
  );

  let calculationStatus: EarnedLeaveCalculationStatus = 'verified_statutory';
  let ruleVerificationStatus: AuthoritativeEarnedLeaveResult['ruleVerificationStatus'] = 'verified';
  let resolvedDivisor: number | null = null;
  let resolvedNormalCap: number | null = null;
  let grossAccruedDays = 0;
  let exactAccruedDays: number | null = null;
  let eligibleWorkedDays = safeWorkedFallback;
  let usedSegmentedAccrual = false;
  let segments: SegmentedEarnedLeaveSegment[] = [];
  let appliedRuleSource = sec117Rule?.source ?? 'Configured leave policy / override';
  let appliedLegalSection = sec117Rule?.legalSection ?? 'Sec. 117';
  let isOverrideApplied = false;
  let overrideSourceLabel: string | null = null;
  let overrideProvenance: EarnedLeaveOverrideConfig['provenance'] | null = null;
  const warnings: string[] = [...(params.extraWarnings ?? [])];

  if (params.hasDuplicateMonthConflict) {
    // Phase 4.4.4: Conflicting duplicate monthly PaySlips must NEVER be concealed by statutory fallback or explicit overrides.
    calculationStatus = 'INSUFFICIENT_DATA';
    ruleVerificationStatus = 'UNVERIFIED';
    resolvedDivisor = null;
    resolvedNormalCap = null;
    grossAccruedDays = 0;
    exactAccruedDays = null;
    usedSegmentedAccrual = false;
    if (!warnings.some((w) => w.startsWith('payslip_duplicate_month_conflict'))) {
      warnings.push('payslip_duplicate_month_conflict');
    }
  } else if (hasValidExplicitOverride && params.explicitOverride) {
    // 1. Explicit, traceable contractual/company policy override
    isOverrideApplied = true;
    overrideSourceLabel = params.explicitOverride.sourceLabel.trim();
    overrideProvenance = params.explicitOverride.provenance;
    resolvedDivisor = Math.max(1, Math.floor(params.explicitOverride.divisor));
    resolvedNormalCap =
      typeof params.explicitOverride.normalCapDays === 'number' &&
      Number.isFinite(params.explicitOverride.normalCapDays) &&
      params.explicitOverride.normalCapDays > 0
        ? params.explicitOverride.normalCapDays
        : null;
    calculationStatus = 'explicit_override';
    ruleVerificationStatus = 'override';
    appliedRuleSource = overrideSourceLabel;
    appliedLegalSection = `Override (${overrideProvenance})`;

    if (params.workedDates) {
      const seen = new Set<string>();
      let weightedHalves = 0;
      for (const raw of params.workedDates) {
        const d = typeof raw === 'string' ? raw.trim() : '';
        if (!d || !isValidIsoDateString(d)) continue;
        if (params.joinDate && isValidIsoDateString(params.joinDate) && compareIsoDates(d, params.joinDate) < 0) continue;
        if (isValidIsoDateString(params.asOfDate) && compareIsoDates(d, params.asOfDate) > 0) continue;
        if (seen.has(d)) continue;
        seen.add(d);
        const w = params.workedDateWeights?.get(d);
        const clampedW =
          typeof w === 'number' && Number.isFinite(w) ? Math.max(0, Math.min(1, w)) : 1;
        weightedHalves += Math.round(clampedW * 2);
      }
      eligibleWorkedDays = weightedHalves / 2;
    }

    if (eligibleServiceCompleted) {
      exactAccruedDays = Math.round((eligibleWorkedDays / resolvedDivisor) * 10000) / 10000;
      grossAccruedDays = Math.floor(eligibleWorkedDays / resolvedDivisor);
    }
  } else if (params.establishmentType && sec117Rule) {
    // 2. Statutory resolution mode — Section 117 takes strict precedence over legacy defaults
    if (ageRes.classification === 'unverified') {
      calculationStatus = 'UNVERIFIED_AGE';
      ruleVerificationStatus = 'UNVERIFIED';
      resolvedDivisor = null;
      resolvedNormalCap = null;
      grossAccruedDays = 0;
      exactAccruedDays = null;
      warnings.push('age_unverified_dob_missing_or_invalid');
    } else if (params.hasUnresolvedOverlap) {
      // Phase 4.4.3: Never guess or fabricate overlap resolution between partial attendance and monthly PaySlip aggregates.
      calculationStatus = 'INSUFFICIENT_DATA';
      ruleVerificationStatus = 'UNVERIFIED';
      resolvedDivisor = null;
      resolvedNormalCap = null;
      grossAccruedDays = 0;
      exactAccruedDays = null;
      usedSegmentedAccrual = false;
      if (!warnings.some((w) => w.startsWith('attendance_payslip_overlap_unresolved'))) {
        warnings.push('attendance_payslip_overlap_unresolved');
      }
    } else if (params.workedDates) {
      // Real production segmented accrual path
      const segResult = calculateSegmentedEarnedLeaveAccrual({
        joinDate: params.joinDate ?? '',
        asOfDate: params.asOfDate,
        dateOfBirth: params.dateOfBirth,
        establishmentType: params.establishmentType,
        workedDates: params.workedDates,
        workedDateWeights: params.workedDateWeights,
      });
      usedSegmentedAccrual = segResult.segments.length > 0;
      segments = segResult.segments;
      warnings.push(...segResult.warnings);

      if (params.joinDate && isValidIsoDateString(params.joinDate) && isValidIsoDateString(params.asOfDate)) {
        eligibleWorkedDays = segResult.totalWorkedDays;
      }

      if (segResult.calculationStatus === 'UNVERIFIED_AGE') {
        calculationStatus = 'UNVERIFIED_AGE';
        ruleVerificationStatus = 'UNVERIFIED';
        resolvedDivisor = null;
        resolvedNormalCap = null;
        grossAccruedDays = 0;
        exactAccruedDays = null;
      } else if (segResult.calculationStatus === 'UNVERIFIED_CATEGORY') {
        calculationStatus = 'UNVERIFIED_CATEGORY';
        ruleVerificationStatus = 'UNVERIFIED';
        resolvedDivisor = sec117Rule.divisor;
        resolvedNormalCap = sec117Rule.normalCapDays;
        grossAccruedDays = 0;
        exactAccruedDays = null;
      } else if (segResult.calculationStatus === 'INSUFFICIENT_DATA') {
        calculationStatus = 'INSUFFICIENT_DATA';
        ruleVerificationStatus = 'UNVERIFIED';
        resolvedDivisor = null;
        resolvedNormalCap = null;
        grossAccruedDays = 0;
        exactAccruedDays = null;
        if (!warnings.includes('invalid_service_date_range')) {
          warnings.push('insufficient_data_for_statutory_calculation');
        }
      } else {
        calculationStatus = 'verified_statutory';
        ruleVerificationStatus =
          sec117Rule.capVerificationStatus === 'verified' ? 'verified' : 'UNVERIFIED';
        resolvedDivisor = sec117Rule.divisor;
        resolvedNormalCap = sec117Rule.normalCapDays;
        if (eligibleServiceCompleted) {
          exactAccruedDays = segResult.totalExactAccruedDays;
          grossAccruedDays = segResult.totalAccruedDays;
        }
      }
    } else {
      // No workedDates supplied: check whether tenure crosses a legal transition boundary
      const transitions = getRelevantEarnedLeaveTransitionDates({
        joinDate: params.joinDate,
        asOfDate: params.asOfDate,
        dateOfBirth: params.dateOfBirth,
        establishmentType: params.establishmentType,
      });
      if (sec117Rule.divisorVerificationStatus !== 'verified' || sec117Rule.divisor === null) {
        calculationStatus = 'UNVERIFIED_CATEGORY';
        ruleVerificationStatus = 'UNVERIFIED';
        resolvedDivisor = null;
        resolvedNormalCap = null;
        grossAccruedDays = 0;
        exactAccruedDays = null;
        warnings.push('establishment_category_unverified');
      } else if (
        !params.joinDate ||
        !isValidIsoDateString(params.joinDate) ||
        !isValidIsoDateString(params.asOfDate) ||
        compareIsoDates(params.joinDate, params.asOfDate) > 0
      ) {
        calculationStatus = 'INSUFFICIENT_DATA';
        ruleVerificationStatus = 'UNVERIFIED';
        resolvedDivisor = null;
        resolvedNormalCap = null;
        grossAccruedDays = 0;
        exactAccruedDays = null;
        warnings.push('invalid_service_date_range');
      } else if (transitions.length > 0 && eligibleWorkedDays > 0 && eligibleServiceCompleted) {
        // Cannot fabricate dated records across a transition boundary
        calculationStatus = 'INSUFFICIENT_DATA';
        ruleVerificationStatus = 'UNVERIFIED';
        resolvedDivisor = null;
        resolvedNormalCap = null;
        grossAccruedDays = 0;
        exactAccruedDays = null;
        warnings.push('worked_dates_required_for_segmented_accrual');
      } else {
        calculationStatus = 'verified_statutory';
        ruleVerificationStatus =
          sec117Rule.capVerificationStatus === 'verified' ? 'verified' : 'UNVERIFIED';
        resolvedDivisor = sec117Rule.divisor;
        resolvedNormalCap = sec117Rule.normalCapDays;
        if (eligibleServiceCompleted && resolvedDivisor > 0) {
          exactAccruedDays = Math.round((eligibleWorkedDays / resolvedDivisor) * 10000) / 10000;
          grossAccruedDays = Math.floor(eligibleWorkedDays / resolvedDivisor);
        }
        if (sec117Rule.capVerificationStatus === 'UNVERIFIED') {
          warnings.push('accumulation_cap_unverified');
        }
      }
    }
  } else {
    // 3. Backward-compatible explicit-input mode when establishmentType is omitted
    resolvedDivisor =
      typeof params.divisor === 'number' && Number.isFinite(params.divisor) && params.divisor > 0
        ? Math.floor(params.divisor)
        : 18;
    resolvedNormalCap =
      typeof params.maxAccumulationCap === 'number' &&
      Number.isFinite(params.maxAccumulationCap) &&
      params.maxAccumulationCap > 0
        ? params.maxAccumulationCap
        : 40;
    calculationStatus = 'explicit_override';
    ruleVerificationStatus = 'override';
    if (eligibleServiceCompleted) {
      exactAccruedDays = Math.round((eligibleWorkedDays / resolvedDivisor) * 10000) / 10000;
      grossAccruedDays = Math.floor(eligibleWorkedDays / resolvedDivisor);
    }
  }

  // Separate normal leave pool from Sec. 117(7) refused leave so refused leave is NEVER silently capped/discarded.
  // Historical balances (opening, carry-forward, manual adjustments, refused leave, used, encashed) are ALWAYS preserved.
  const rawNormalPool =
    openingBalance +
    grossAccruedDays +
    carryForwardDays +
    manualAdjustments -
    usedDays -
    encashedDays;
  const normalDeficit = rawNormalPool < 0 ? Math.abs(rawNormalPool) : 0;
  const normalUncappedPositive = Math.max(0, round2(rawNormalPool));
  const normalCappedAtLimit =
    resolvedNormalCap !== null && normalUncappedPositive > resolvedNormalCap;
  const normalRemainingDays =
    resolvedNormalCap !== null
      ? Math.min(resolvedNormalCap, normalUncappedPositive)
      : normalUncappedPositive;

  // Refused leave stays intact beyond the normal cap; only consumed if usage exceeds the entire normal pool.
  const refusedLeavePreservedDays = Math.max(0, round2(refusedLeaveAdjustments - normalDeficit));
  const totalAvailableWithRefusedDays = round2(normalRemainingDays + refusedLeavePreservedDays);
  const uncappedBalance = Math.max(0, round2(rawNormalPool + refusedLeaveAdjustments));
  const encashableDays = params.encashmentEligible === false ? 0 : totalAvailableWithRefusedDays;
  const hasUnverifiedCalculation =
    calculationStatus === 'UNVERIFIED_AGE' ||
    calculationStatus === 'UNVERIFIED_CATEGORY' ||
    calculationStatus === 'INSUFFICIENT_DATA' ||
    ruleVerificationStatus === 'UNVERIFIED';

  return {
    calculationStatus,
    hasUnverifiedCalculation,
    eligibleServiceCompleted,
    serviceEligibilityStatus,
    serviceMonths,
    eligibleWorkedDays,
    divisor: resolvedDivisor,
    exactAccruedDays,
    grossAccruedDays,
    openingBalance,
    carryForwardDays,
    manualAdjustments,
    refusedLeaveAdjustments,
    refusedLeavePreservedDays,
    usedDays,
    encashedDays,
    uncappedBalance,
    normalCapDays: resolvedNormalCap,
    normalRemainingDays,
    maxAccumulationCap: resolvedNormalCap,
    cappedAtLimit: normalCappedAtLimit,
    remainingDays: totalAvailableWithRefusedDays,
    totalAvailableWithRefusedDays,
    encashableDays,
    ageClassification: ageRes.classification,
    appliedRuleSource,
    appliedLegalSection,
    ruleVerificationStatus,
    isOverrideApplied,
    overrideSourceLabel,
    overrideProvenance,
    usedSegmentedAccrual,
    segments,
    warnings,
  };
}

/**
 * Checks Maternity Leave eligibility under Bangladesh Labour Act Sec. 46.
 */
export function evaluateMaternityEligibility(params: {
  joinDate?: string;
  referenceDate: string;
  gender?: Gender | '';
  minServiceMonths?: number;
}): {
  serviceEligible: boolean;
  serviceMonths: number;
  genderNote: 'eligible' | 'female_only_notice' | 'unspecified';
} {
  const minMonths = Math.max(0, params.minServiceMonths ?? 6);
  let serviceMonths = 0;
  if (params.joinDate && isValidIsoDateString(params.joinDate) && isValidIsoDateString(params.referenceDate)) {
    const tenure = calculateServiceTenure(params.joinDate, params.referenceDate);
    serviceMonths = tenure.isValid ? tenure.years * 12 + tenure.months : 0;
  }
  const genderNote =
    params.gender === 'female'
      ? 'eligible'
      : params.gender === 'male'
        ? 'female_only_notice'
        : 'unspecified';

  return {
    serviceEligible: serviceMonths >= minMonths,
    serviceMonths,
    genderNote,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Computes a complete, consistent leave balance snapshot for one rule/category in a given year.
 * Formula:
 *   Remaining = Opening + Eligible Accrued + Carry Forward + Approved Adjustments - Used - Encashment
 *   (Pending reduces Remaining ONLY when `reservePendingBalance` is true.)
 * Rejected, cancelled, and draft applications NEVER deduct leave.
 */
export function computeLeaveBalanceForRule(params: {
  rule: LeaveCategoryRule;
  year: number;
  leaves: LeaveRequest[];
  adjustments: LeaveBalanceAdjustment[];
  reservePendingBalance?: boolean;
  eligibleWorkedDaysForYear?: number;
  workedDatesForYear?: string[] | ReadonlySet<string>;
  workedDateWeights?: ReadonlyMap<string, number>;
  joinDate?: string;
  asOfDate?: string;
  todayIso?: string;
  dateOfBirth?: string | null;
  establishmentType?: EstablishmentType;
  holidayEvents?: HolidayEvent[];
  weeklyOffDay?: number;
  workplaceSettingsVersions?: WorkplaceSettingsVersion[];
  userId?: string;
  /** Phase 4.4.3: Pre-reconciled source provenance from reconcileEarnedLeaveWorkedSources(). */
  sourceReconciliation?: EarnedLeaveSourceReconciliation;
}): LeaveBalanceSnapshot {
  const {
    rule,
    year,
    leaves,
    adjustments,
    reservePendingBalance = false,
    eligibleWorkedDaysForYear = 0,
    workedDatesForYear,
    workedDateWeights,
    joinDate,
    asOfDate = `${year}-12-31`,
    todayIso = getTodayIsoDate(),
    dateOfBirth,
    establishmentType,
    holidayEvents = [],
    weeklyOffDay = DEFAULT_WEEKLY_OFF_DAY,
    workplaceSettingsVersions = [],
    userId,
    sourceReconciliation,
  } = params;

  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;
  const currentYear = Number(todayIso.slice(0, 4)) || getTodayYearSafe();
  const isPastYear = year < currentYear;
  const isFutureProjection =
    year > currentYear ||
    (params.asOfDate !== undefined &&
      isValidIsoDateString(params.asOfDate) &&
      isValidIsoDateString(todayIso) &&
      compareIsoDates(params.asOfDate, todayIso) > 0);

  const matchesRule = (lv: LeaveRequest) =>
    rule.leave_type === 'custom'
      ? lv.leave_type === 'custom' && lv.custom_category_id === rule.id
      : lv.leave_type === rule.leave_type;

  const targetUser = normalizeLeaveOwnerId(userId);
  const ownerFilteredLeaves = targetUser
    ? leaves.filter((lv) => normalizeLeaveOwnerId(lv?.user_id) === targetUser)
    : leaves;
  const ownerFilteredAdjustments = targetUser
    ? adjustments.filter((a) => normalizeLeaveOwnerId(a?.user_id) === targetUser)
    : adjustments;

  // Per-date slot reconciliation prevents duplicate/overlapping active leave entries from summing > 1.0/day
  const activeDatesThisRule = new Map<string, { full: boolean; first: boolean; second: boolean }>();
  const pendingDatesThisRule = new Map<string, { full: boolean; first: boolean; second: boolean }>();
  const otherActiveDates = new Set<string>();
  const overlapConflictDates = new Set<string>();
  const holidayInsideLeaveDates = new Set<string>();

  const nonWorkingHolidayDates = new Set<string>();
  if (rule.leave_type === 'casual' || rule.leave_type === 'sick') {
    for (const h of holidayEvents) {
      if (h.status === 'cancelled') continue;
      if (
        h.event_type === 'government_holiday' ||
        h.event_type === 'festival_holiday' ||
        h.event_type === 'factory_declared_holiday'
      ) {
        nonWorkingHolidayDates.add(h.date);
      }
    }
  }

  let rejectedDays = 0;
  let cancelledDays = 0;

  // Track other active categories' dates for cross-category overlap warning
  for (const lv of ownerFilteredLeaves) {
    if (!ACTIVE_LEAVE_STATUSES.has(lv.status)) continue;
    if (matchesRule(lv)) continue;
    for (const d of expandLeaveDates(lv)) {
      if (compareIsoDates(d, yearStart) >= 0 && compareIsoDates(d, yearEnd) <= 0) {
        otherActiveDates.add(d);
      }
    }
  }

  for (const lv of ownerFilteredLeaves) {
    if (!matchesRule(lv)) continue;
    const allDates = expandLeaveDates(lv);
    if (allDates.length === 0) continue;
    const daysInYear = countLeaveDaysInRange(lv, yearStart, yearEnd);
    if (daysInYear <= 0) continue;

    if (lv.status === 'rejected') {
      rejectedDays += daysInYear;
      continue;
    }
    if (lv.status === 'cancelled') {
      cancelledDays += daysInYear;
      continue;
    }
    if (lv.status === 'draft') {
      continue;
    }

    const isFirstHalf = allDates.length === 1 && lv.day_portion === 'first_half';
    const isSecondHalf = allDates.length === 1 && lv.day_portion === 'second_half';
    const isPending = lv.status === 'pending';
    const targetMap = isPending ? pendingDatesThisRule : activeDatesThisRule;

    // Bangladesh Labour Rules 2015 Rule 106: weekly/festival holiday strictly inside a CL/SL block
    if (!isPending && (rule.leave_type === 'casual' || rule.leave_type === 'sick') && allDates.length >= 3) {
      for (let i = 1; i < allDates.length - 1; i++) {
        const d = allDates[i];
        if (compareIsoDates(d, yearStart) < 0 || compareIsoDates(d, yearEnd) > 0) continue;
        const offDay = resolveWeeklyOffDayForDate({
          versions: workplaceSettingsVersions,
          referenceDate: d,
          defaultWeeklyOffDay: weeklyOffDay,
        });
        if (isConfiguredWeeklyOffDate(d, offDay) || nonWorkingHolidayDates.has(d)) {
          holidayInsideLeaveDates.add(d);
        }
      }
    }

    for (const d of allDates) {
      if (compareIsoDates(d, yearStart) < 0 || compareIsoDates(d, yearEnd) > 0) continue;
      if (!isPending && otherActiveDates.has(d)) {
        overlapConflictDates.add(d);
      }
      const existing = targetMap.get(d) ?? { full: false, first: false, second: false };
      if (isFirstHalf) {
        if (!isPending && (existing.full || existing.first)) overlapConflictDates.add(d);
        existing.first = true;
      } else if (isSecondHalf) {
        if (!isPending && (existing.full || existing.second)) overlapConflictDates.add(d);
        existing.second = true;
      } else {
        if (!isPending && (existing.full || existing.first || existing.second)) {
          overlapConflictDates.add(d);
        }
        existing.full = true;
      }
      targetMap.set(d, existing);
    }
  }

  let usedDays = 0;
  for (const slot of activeDatesThisRule.values()) {
    if (slot.full) usedDays += 1;
    else usedDays += (slot.first ? 0.5 : 0) + (slot.second ? 0.5 : 0);
  }
  const approvedDays = usedDays;

  let pendingDays = 0;
  for (const [d, slot] of pendingDatesThisRule.entries()) {
    const activeSlot = activeDatesThisRule.get(d);
    if (activeSlot?.full) continue;
    if (slot.full) {
      const activeUsed = activeSlot ? (activeSlot.first ? 0.5 : 0) + (activeSlot.second ? 0.5 : 0) : 0;
      pendingDays += Math.max(0, 1 - activeUsed);
    } else {
      if (slot.first && !activeSlot?.first) pendingDays += 0.5;
      if (slot.second && !activeSlot?.second) pendingDays += 0.5;
    }
  }
  const pendingReserved = reservePendingBalance ? round2(pendingDays) : 0;

  let openingBalance = 0;
  let carryForward = 0;
  let manualAdjustment = 0;
  let refusedAdjustment = 0;
  let encashment = 0;

  for (const adj of ownerFilteredAdjustments) {
    if (adj.leave_year !== year) continue;
    const adjMatch =
      rule.leave_type === 'custom'
        ? adj.leave_type === 'custom' && adj.custom_category_id === rule.id
        : adj.leave_type === rule.leave_type;
    if (!adjMatch) continue;

    switch (adj.adjustment_type) {
      case 'opening_balance':
        openingBalance += adj.days;
        break;
      case 'carry_forward':
        carryForward += adj.days;
        break;
      case 'manual_adjustment':
        manualAdjustment += adj.days;
        break;
      case 'refused_leave_adjustment':
        refusedAdjustment += Math.max(0, adj.days);
        break;
      case 'encashment':
        encashment += Math.max(0, adj.days);
        break;
    }
  }

  // Enforce carry-forward eligibility
  if (!rule.carry_forward_allowed) {
    carryForward = 0;
  }

  // Check whether a company_policy / custom override is below a verified statutory minimum
  const statutoryMinimumDays = getStatutoryMinimumForLeaveType(
    rule.leave_type,
    asOfDate,
    establishmentType
  );
  const belowStatutoryMinimum = Boolean(
    rule.source_type === 'company_policy' &&
      statutoryMinimumDays !== null &&
      rule.accrual_method === 'fixed_annual' &&
      rule.annual_entitlement < statutoryMinimumDays
  );

  let accruedLeave = 0;
  let annualEntitlement = rule.annual_entitlement;
  let cappedAtLimit = false;
  let remainingBalance = 0;
  let expiredLeave = 0;
  let normalRemainingDays = 0;
  let refusedLeavePreserved = 0;
  let normalCapDays: number | undefined;
  let ageClassification: WorkerAgeClassification | undefined;
  let elCalculationStatus: EarnedLeaveCalculationStatus | undefined;
  let elHasUnverifiedCalculation: boolean | undefined;
  let elRuleVerificationStatus: AuthoritativeEarnedLeaveResult['ruleVerificationStatus'] | undefined;
  let elWorkedDaysSource: EarnedLeaveWorkedDaysSource | undefined;
  let elMixedOverlapMonths: string[] | undefined;
  let elDuplicateConflictMonths: string[] | undefined;
  let elDivisor: number | null | undefined;
  let elExactAccruedDays: number | null | undefined;
  let elEligibleWorkedDays: number | undefined;
  let elServiceEligibilityStatus: ServiceEligibilityStatus | undefined;
  let elServiceMonths: number | undefined;
  let elAppliedLegalSection: string | undefined;
  let elAppliedRuleSource: string | undefined;
  let elIsOverrideApplied: boolean | undefined;
  let elOverrideSourceLabel: string | null | undefined;
  let elUsedSegmentedAccrual: boolean | undefined;
  let elSegmentCount: number | undefined;
  const collectedWarnings: string[] = [];

  if (overlapConflictDates.size > 0) {
    collectedWarnings.push(`overlapping_active_leave:${Array.from(overlapConflictDates).sort(compareIsoDates).join(',')}`);
  }
  if (holidayInsideLeaveDates.size > 0) {
    collectedWarnings.push(`holiday_inside_leave_rule106:${Array.from(holidayInsideLeaveDates).sort(compareIsoDates).join(',')}`);
  }
  if (belowStatutoryMinimum && statutoryMinimumDays !== null) {
    collectedWarnings.push(`below_statutory_minimum:${statutoryMinimumDays}`);
  }

  if (rule.accrual_method === 'per_workday') {
    const isExplicitCompanyOverride =
      rule.source_type === 'company_policy' && rule.id !== 'rule-annual-2006' && rule.accrual_rate > 0;
    const explicitOverride: EarnedLeaveOverrideConfig | null = isExplicitCompanyOverride
      ? {
          divisor: rule.accrual_rate,
          normalCapDays: rule.max_accumulation > 0 ? rule.max_accumulation : null,
          sourceLabel: rule.legal_source || rule.label_en || 'Company Policy',
          provenance: 'company_policy',
        }
      : null;

    const hasDuplicateConflict = Boolean(sourceReconciliation?.hasDuplicateMonthConflict);
    const hasAggregateOnly = Boolean(
      sourceReconciliation &&
        !hasDuplicateConflict &&
        !sourceReconciliation.hasUnresolvedOverlap &&
        sourceReconciliation.payslipAggregateWorkedDays > 0
    );
    const hasOverlap = Boolean(sourceReconciliation?.hasUnresolvedOverlap);
    const totalWorkedDays = sourceReconciliation
      ? sourceReconciliation.attendanceWorkedDays + sourceReconciliation.payslipAggregateWorkedDays
      : eligibleWorkedDaysForYear;

    const el = calculateAuthoritativeEarnedLeave({
      joinDate,
      asOfDate,
      dateOfBirth,
      establishmentType,
      eligibleWorkedDays: totalWorkedDays,
      workedDates:
        hasAggregateOnly || hasOverlap || hasDuplicateConflict ? undefined : workedDatesForYear,
      workedDateWeights:
        hasAggregateOnly || hasOverlap || hasDuplicateConflict ? undefined : workedDateWeights,
      divisor: isExplicitCompanyOverride ? rule.accrual_rate : undefined,
      maxAccumulationCap: isExplicitCompanyOverride ? rule.max_accumulation : undefined,
      explicitOverride,
      minServiceMonths: rule.min_service_months,
      openingBalance,
      carryForwardDays: carryForward,
      manualAdjustments: manualAdjustment,
      refusedLeaveAdjustments: refusedAdjustment,
      usedDays: usedDays + pendingReserved,
      encashedDays: encashment,
      encashmentEligible: rule.encashment_eligible,
      hasUnresolvedOverlap: hasOverlap,
      hasDuplicateMonthConflict: hasDuplicateConflict,
      extraWarnings: sourceReconciliation?.warnings,
    });
    accruedLeave = el.grossAccruedDays;
    annualEntitlement = el.grossAccruedDays;
    cappedAtLimit = el.cappedAtLimit;
    remainingBalance = el.remainingDays;
    normalRemainingDays = el.normalRemainingDays;
    refusedLeavePreserved = el.refusedLeavePreservedDays;
    normalCapDays = el.normalCapDays ?? undefined;
    // Normal pool excess beyond normal cap lapses (Sec. 117(5)/(6)), never touching Sec. 117(7) refused leave
    if (el.normalCapDays !== null) {
      const normalPoolBeforeCap = Math.max(
        0,
        round2(
          openingBalance +
            el.grossAccruedDays +
            carryForward +
            manualAdjustment -
            (usedDays + pendingReserved) -
            encashment
        )
      );
      expiredLeave = round2(Math.max(0, normalPoolBeforeCap - el.normalCapDays));
    }
    ageClassification = el.ageClassification;
    elCalculationStatus = el.calculationStatus;
    elHasUnverifiedCalculation = el.hasUnverifiedCalculation;
    elRuleVerificationStatus = el.ruleVerificationStatus;
    elWorkedDaysSource = sourceReconciliation?.workedDaysSource;
    elMixedOverlapMonths =
      sourceReconciliation && sourceReconciliation.mixedOverlapMonths.length > 0
        ? sourceReconciliation.mixedOverlapMonths
        : undefined;
    elDuplicateConflictMonths =
      sourceReconciliation && sourceReconciliation.duplicateConflictMonths.length > 0
        ? sourceReconciliation.duplicateConflictMonths
        : undefined;
    elDivisor = el.divisor;
    elExactAccruedDays = el.exactAccruedDays;
    elEligibleWorkedDays = el.eligibleWorkedDays;
    elServiceEligibilityStatus = el.serviceEligibilityStatus;
    elServiceMonths = el.serviceMonths;
    elAppliedLegalSection = el.appliedLegalSection;
    elAppliedRuleSource = el.appliedRuleSource;
    elIsOverrideApplied = el.isOverrideApplied;
    elOverrideSourceLabel = el.overrideSourceLabel;
    elUsedSegmentedAccrual = el.usedSegmentedAccrual;
    elSegmentCount = el.segments.length;
    collectedWarnings.push(...el.warnings);
  } else if (rule.accrual_method === 'per_service_period') {
    let completedMonths = 0;
    if (joinDate && isValidIsoDateString(joinDate) && isValidIsoDateString(asOfDate)) {
      const tenure = calculateServiceTenure(joinDate, asOfDate);
      if (tenure.isValid) {
        completedMonths = Math.min(12, tenure.years * 12 + tenure.months);
      }
    }
    accruedLeave = round2(completedMonths * Math.max(0, rule.accrual_rate));
    const rawRemaining =
      openingBalance +
      accruedLeave +
      carryForward +
      manualAdjustment +
      refusedAdjustment -
      usedDays -
      encashment -
      pendingReserved;
    const cappedVal =
      rule.max_accumulation > 0 ? Math.min(rule.max_accumulation, rawRemaining) : rawRemaining;
    cappedAtLimit = rule.max_accumulation > 0 && rawRemaining > rule.max_accumulation;
    remainingBalance = round2(Math.max(0, cappedVal));
    normalRemainingDays = remainingBalance;
    if (cappedAtLimit && rule.max_accumulation > 0) {
      expiredLeave = round2(Math.max(0, rawRemaining - rule.max_accumulation));
    } else if (isPastYear && !rule.carry_forward_allowed) {
      expiredLeave = remainingBalance;
    }
  } else {
    // Fixed annual, manual, or company_defined
    const rawEntitlement =
      rule.accrual_method === 'fixed_annual' ? Math.max(0, rule.annual_entitlement) : 0;
    const rawRemaining =
      openingBalance +
      rawEntitlement +
      carryForward +
      manualAdjustment +
      refusedAdjustment -
      usedDays -
      encashment -
      pendingReserved;
    remainingBalance =
      rule.leave_type === 'unpaid' ? 0 : round2(Math.max(0, rawRemaining));
    normalRemainingDays = remainingBalance;
    if (rule.leave_type !== 'unpaid' && !rule.carry_forward_allowed && isPastYear) {
      expiredLeave = remainingBalance;
    }
  }

  const snapshot: LeaveBalanceSnapshot = {
    leave_type: rule.leave_type,
    custom_category_id: rule.leave_type === 'custom' ? rule.id : null,
    rule_id: rule.id,
    year,
    opening_balance: round2(openingBalance),
    annual_entitlement: round2(annualEntitlement),
    accrued_leave: round2(accruedLeave),
    carry_forward: round2(carryForward),
    used_leave: round2(usedDays),
    pending_leave: round2(pendingDays),
    approved_leave: round2(approvedDays),
    rejected_leave: round2(rejectedDays),
    cancelled_leave: round2(cancelledDays),
    manual_adjustment: round2(manualAdjustment + refusedAdjustment),
    encashment: round2(encashment),
    remaining_balance: round2(remainingBalance),
    capped_at_limit: cappedAtLimit,
    source_type: rule.source_type,
    pending_reserved: pendingReserved,
    expired_leave: round2(expiredLeave),
    normal_remaining_days: round2(normalRemainingDays),
    is_future_projection: isFutureProjection,
    ...(normalCapDays !== undefined ? { normal_cap_days: normalCapDays } : {}),
    ...(refusedLeavePreserved > 0 ? { refused_leave_preserved: refusedLeavePreserved } : {}),
    ...(ageClassification !== undefined ? { age_classification: ageClassification } : {}),
    ...(elCalculationStatus !== undefined ? { calculation_status: elCalculationStatus } : {}),
    ...(elHasUnverifiedCalculation !== undefined
      ? { has_unverified_calculation: elHasUnverifiedCalculation }
      : {}),
    ...(elRuleVerificationStatus !== undefined
      ? { rule_verification_status: elRuleVerificationStatus }
      : {}),
    ...(elWorkedDaysSource !== undefined ? { worked_days_source: elWorkedDaysSource } : {}),
    ...(elMixedOverlapMonths !== undefined ? { mixed_overlap_months: elMixedOverlapMonths } : {}),
    ...(elDuplicateConflictMonths !== undefined
      ? { duplicate_conflict_months: elDuplicateConflictMonths }
      : {}),
    ...(overlapConflictDates.size > 0
      ? { overlap_conflict_dates: Array.from(overlapConflictDates).sort(compareIsoDates) }
      : {}),
    ...(holidayInsideLeaveDates.size > 0
      ? { holiday_inside_leave_dates: Array.from(holidayInsideLeaveDates).sort(compareIsoDates) }
      : {}),
    ...(elDivisor !== undefined ? { divisor: elDivisor } : {}),
    ...(elExactAccruedDays !== undefined ? { exact_accrued_days: elExactAccruedDays } : {}),
    ...(elEligibleWorkedDays !== undefined ? { eligible_worked_days: elEligibleWorkedDays } : {}),
    ...(elServiceEligibilityStatus !== undefined
      ? { service_eligibility_status: elServiceEligibilityStatus }
      : {}),
    ...(elServiceMonths !== undefined ? { service_months: elServiceMonths } : {}),
    ...(elAppliedLegalSection !== undefined ? { applied_legal_section: elAppliedLegalSection } : {}),
    ...(elAppliedRuleSource !== undefined ? { applied_rule_source: elAppliedRuleSource } : {}),
    ...(elIsOverrideApplied !== undefined ? { is_override_applied: elIsOverrideApplied } : {}),
    ...(elOverrideSourceLabel !== undefined
      ? { override_source_label: elOverrideSourceLabel }
      : {}),
    ...(elUsedSegmentedAccrual !== undefined
      ? { used_segmented_accrual: elUsedSegmentedAccrual }
      : {}),
    ...(elSegmentCount !== undefined ? { segment_count: elSegmentCount } : {}),
    ...(belowStatutoryMinimum && statutoryMinimumDays !== null
      ? { below_statutory_minimum: true, statutory_minimum_days: statutoryMinimumDays }
      : {}),
    ...(collectedWarnings.length > 0 ? { warnings: Array.from(new Set(collectedWarnings)) } : {}),
  };

  snapshot.carry_forward_to_next_year = computeCarryForwardToNextYear({
    rule,
    fromYearSnapshot: snapshot,
  });

  return snapshot;
}

/**
 * Computes eligible carry-forward balance rolling over from `fromYear` into `fromYear + 1`.
 * Returns `null` when the source snapshot calculation is unverified (never coerces unknown to 0).
 * Returns numeric `0` for non-carry-forward categories or verified zero remaining balances.
 * Preserves Sec. 117(7) refused leave separately beyond the normal accumulation cap.
 */
export function computeCarryForwardToNextYear(params: {
  rule: LeaveCategoryRule;
  fromYearSnapshot: LeaveBalanceSnapshot;
}): number | null {
  const { rule, fromYearSnapshot } = params;
  if (!rule.carry_forward_allowed) return 0;
  if (fromYearSnapshot.has_unverified_calculation) return null;
  const refusedPreserved = Math.max(0, fromYearSnapshot.refused_leave_preserved ?? 0);
  const normalPool = Math.max(
    0,
    fromYearSnapshot.normal_remaining_days ??
      round2(fromYearSnapshot.remaining_balance - refusedPreserved)
  );
  const normalCap =
    fromYearSnapshot.normal_cap_days ??
    (rule.max_accumulation > 0 ? rule.max_accumulation : normalPool);
  const carriedNormal = Math.min(normalCap, normalPool);
  // Sec. 117(7): refused leave is ALWAYS preserved beyond the normal cap
  return round2(Math.max(0, carriedNormal + refusedPreserved));
}

export type YearTransitionStatus =
  | 'ready_to_apply'
  | 'already_carried_forward'
  | 'opening_balance_exists'
  | 'not_eligible_lapses'
  | 'insufficient_data'
  | 'nothing_to_carry';

export interface YearTransitionPlanItem {
  ruleId: string;
  leaveType: LeaveType;
  customCategoryId: string | null;
  fromYear: number;
  toYear: number;
  status: YearTransitionStatus;
  carryForwardDays: number | null;
  refusedLeavePreserved: number;
  expiredDays: number;
  existingCarryForwardDays: number;
  existingOpeningBalanceDays: number;
  sourceVerified: boolean;
  reason: string;
}

/**
 * Deterministic, idempotent calendar-year transition planner.
 * Guarantees:
 * - Never duplicates an existing `carry_forward` entry for the same `(leave_type, custom_category_id, toYear)`.
 * - Never silently overwrites an existing `opening_balance` in `toYear`.
 * - Flags `insufficient_data` when prior-year calculation is unverified (never commits fabricated 0).
 * - Preserves Sec. 117(7) refused leave beyond normal cap.
 */
export function planYearTransitionCarryForward(params: {
  fromYear: number;
  rules: LeaveCategoryRule[];
  fromYearSnapshots: LeaveBalanceSnapshot[];
  existingAdjustments: LeaveBalanceAdjustment[];
  userId?: string;
}): YearTransitionPlanItem[] {
  const { fromYear, rules, fromYearSnapshots, existingAdjustments, userId } = params;
  const toYear = fromYear + 1;
  const targetUser = normalizeLeaveOwnerId(userId);
  const scopedAdjs = targetUser
    ? existingAdjustments.filter((a) => normalizeLeaveOwnerId(a?.user_id) === targetUser)
    : existingAdjustments;

  const items: YearTransitionPlanItem[] = [];

  for (const rule of rules) {
    if (rule.leave_type === 'unpaid') continue;
    const snap = fromYearSnapshots.find((s) => s.rule_id === rule.id);
    if (!snap) continue;

    const customCatId = rule.leave_type === 'custom' ? rule.id : null;
    const targetAdjs = scopedAdjs.filter(
      (a) =>
        a.leave_year === toYear &&
        a.leave_type === rule.leave_type &&
        (rule.leave_type === 'custom' ? (a.custom_category_id ?? null) === customCatId : true)
    );
    const existingCarryForwardDays = round2(
      targetAdjs
        .filter((a) => a.adjustment_type === 'carry_forward')
        .reduce((sum, a) => sum + a.days, 0)
    );
    const existingOpeningBalanceDays = round2(
      targetAdjs
        .filter((a) => a.adjustment_type === 'opening_balance')
        .reduce((sum, a) => sum + a.days, 0)
    );
    const hasExistingCarry = targetAdjs.some((a) => a.adjustment_type === 'carry_forward');
    const hasExistingOpening = targetAdjs.some((a) => a.adjustment_type === 'opening_balance');

    const refusedPreserved = Math.max(0, snap.refused_leave_preserved ?? 0);

    if (!rule.carry_forward_allowed) {
      items.push({
        ruleId: rule.id,
        leaveType: rule.leave_type,
        customCategoryId: customCatId,
        fromYear,
        toYear,
        status: 'not_eligible_lapses',
        carryForwardDays: 0,
        refusedLeavePreserved: 0,
        expiredDays: round2(Math.max(0, snap.remaining_balance)),
        existingCarryForwardDays,
        existingOpeningBalanceDays,
        sourceVerified: !snap.has_unverified_calculation,
        reason: 'non_carry_forward_category',
      });
      continue;
    }

    const cfDays = computeCarryForwardToNextYear({ rule, fromYearSnapshot: snap });
    if (snap.has_unverified_calculation || cfDays === null) {
      items.push({
        ruleId: rule.id,
        leaveType: rule.leave_type,
        customCategoryId: customCatId,
        fromYear,
        toYear,
        status: 'insufficient_data',
        carryForwardDays: null,
        refusedLeavePreserved: refusedPreserved,
        expiredDays: 0,
        existingCarryForwardDays,
        existingOpeningBalanceDays,
        sourceVerified: false,
        reason: snap.calculation_status ?? 'unverified_prior_year_balance',
      });
      continue;
    }

    const expiredDays = round2(Math.max(0, snap.expired_leave ?? 0));

    let status: YearTransitionStatus = 'ready_to_apply';
    let reason = 'eligible_rollover';
    if (hasExistingCarry) {
      status = 'already_carried_forward';
      reason = 'carry_forward_already_recorded';
    } else if (hasExistingOpening) {
      status = 'opening_balance_exists';
      reason = 'opening_balance_already_exists_review_required';
    } else if (cfDays <= 0) {
      status = 'nothing_to_carry';
      reason = 'zero_remaining_balance';
    }

    items.push({
      ruleId: rule.id,
      leaveType: rule.leave_type,
      customCategoryId: customCatId,
      fromYear,
      toYear,
      status,
      carryForwardDays: cfDays,
      refusedLeavePreserved: refusedPreserved,
      expiredDays,
      existingCarryForwardDays,
      existingOpeningBalanceDays,
      sourceVerified: true,
      reason,
    });
  }

  return items;
}

export function computeAllLeaveBalances(params: {
  rules: LeaveCategoryRule[];
  /** Optional full owner-scoped leaveRules preserving all historical effective_from/effective_to versions. */
  leaveRules?: LeaveCategoryRule[];
  year: number;
  leaves: LeaveRequest[];
  adjustments: LeaveBalanceAdjustment[];
  attendance: AttendanceRecord[];
  overtime?: OvertimeRecord[];
  holidayEvents?: HolidayEvent[];
  policy: LeavePolicySettings;
  joinDate?: string;
  asOfDate?: string;
  todayIso?: string;
  dateOfBirth?: string | null;
  /** Phase 4.4.3: Optional PaySlips for consistent mixed attendance/payslip overlap detection. */
  paySlips?: PaySlip[];
  userId?: string;
  /** Optional date-effective workplace settings versions for consistent weekly-off day resolution. */
  workplaceSettingsVersions?: WorkplaceSettingsVersion[];
}): LeaveBalanceSnapshot[] {
  const {
    rules,
    leaveRules,
    year,
    leaves,
    adjustments,
    attendance,
    overtime = [],
    holidayEvents = [],
    policy,
    joinDate,
    asOfDate = `${year}-12-31`,
    todayIso = getTodayIsoDate(),
    dateOfBirth,
    paySlips = [],
    userId,
    workplaceSettingsVersions = [],
  } = params;

  const effectiveClassificationRules = leaveRules ?? rules;

  const workedDatesForYear = getEligibleWorkedDatesForEarnedLeave({
    attendance,
    overtime,
    leaves,
    leaveRules: effectiveClassificationRules,
    userId,
    holidayEvents,
    joinDate,
    asOfDate,
    weeklyOffDay: policy.weekly_off_day,
    workplaceSettingsVersions,
  });

  const workedDateWeights = buildEarnedLeaveWorkedDateWeights({
    leaves,
    leaveRules: effectiveClassificationRules,
    userId,
    joinDate,
    asOfDate,
  });

  let weightedWorkedDays = 0;
  for (const d of workedDatesForYear) {
    const w = workedDateWeights.get(d);
    weightedWorkedDays += typeof w === 'number' && Number.isFinite(w) ? Math.max(0, Math.min(1, w)) : 1;
  }
  weightedWorkedDays = round2(weightedWorkedDays);

  const sourceReconciliation =
    paySlips.length > 0
      ? reconcileEarnedLeaveWorkedSources({
          eligibleWorkedDates: workedDatesForYear,
          attendance,
          paySlips,
          joinDate,
          asOfDate,
          userId,
        })
      : undefined;

  return rules.map((rule) =>
    computeLeaveBalanceForRule({
      rule,
      year,
      leaves,
      adjustments,
      reservePendingBalance: policy.reserve_pending_balance,
      eligibleWorkedDaysForYear: weightedWorkedDays,
      workedDatesForYear,
      workedDateWeights,
      joinDate,
      asOfDate,
      todayIso,
      dateOfBirth,
      establishmentType: policy.establishment_type,
      holidayEvents,
      weeklyOffDay: policy.weekly_off_day,
      workplaceSettingsVersions,
      userId,
      sourceReconciliation,
    })
  );
}

export type LeaveValidationErrorCode =
  | 'invalid_date_range'
  | 'reason_required'
  | 'invalid_category'
  | 'invalid_partial_day_range'
  | 'overlapping_leave'
  | 'attendance_conflict'
  | 'insufficient_balance';

export interface LeaveValidationResult {
  valid: boolean;
  errors: LeaveValidationErrorCode[];
  warnings: LeaveValidationErrorCode[];
  requestedDays: number;
  availableBalance: number | null;
  conflictingLeave?: LeaveRequest | null;
  conflictingAttendance?: AttendanceRecord | null;
}

/**
 * Validates a leave request before insert/update:
 * - Invalid date ranges
 * - Invalid/inactive category
 * - Half-day selected across multi-day span
 * - Overlapping applications (unless intentional overlap is allowed or complementary halves)
 * - Conflict with normal Present attendance
 * - Balance sufficiency (blocks or warns consistently; unpaid leave has no quota block)
 */
export function validateLeaveApplication(params: {
  editingId?: string | null;
  leaveType: LeaveType;
  customCategoryId?: string | null;
  startDate: string;
  endDate: string;
  dayPortion: LeaveDayPortion;
  status: LeaveStatus;
  reason: string;
  rules: LeaveCategoryRule[];
  balances: LeaveBalanceSnapshot[];
  existingLeaves: LeaveRequest[];
  attendance: AttendanceRecord[];
  allowIntentionalOverlap?: boolean;
}): LeaveValidationResult {
  const {
    editingId = null,
    leaveType,
    customCategoryId = null,
    startDate,
    endDate,
    dayPortion,
    status,
    reason,
    rules,
    balances,
    existingLeaves,
    attendance,
    allowIntentionalOverlap = false,
  } = params;

  const errors: LeaveValidationErrorCode[] = [];
  const warnings: LeaveValidationErrorCode[] = [];

  if (!isValidIsoDateString(startDate) || !isValidIsoDateString(endDate)) {
    errors.push('invalid_date_range');
  } else if (compareIsoDates(endDate, startDate) < 0) {
    errors.push('invalid_date_range');
  }

  const inclusive = isValidIsoDateString(startDate) && isValidIsoDateString(endDate)
    ? countInclusiveDays(startDate, endDate)
    : 0;

  if (!reason.trim()) {
    errors.push('reason_required');
  }

  const matchedRule =
    leaveType === 'custom'
      ? rules.find((r) => r.id === customCategoryId && r.is_active)
      : rules.find((r) => r.leave_type === leaveType && r.is_active);
  if (!matchedRule) {
    errors.push('invalid_category');
  }

  if (dayPortion !== 'full_day') {
    if (inclusive > 1 || (matchedRule && !matchedRule.partial_day_allowed)) {
      errors.push('invalid_partial_day_range');
    }
  }

  const requestedDays =
    inclusive <= 0 ? 0 : inclusive === 1 && dayPortion !== 'full_day' ? 0.5 : inclusive;

  // Overlap check against active/pending leaves (ignore rejected, cancelled, draft, and self when editing)
  let conflictingLeave: LeaveRequest | null = null;
  if (!NON_DEDUCTING_LEAVE_STATUSES.has(status) && inclusive > 0) {
    for (const lv of existingLeaves) {
      if (editingId && lv.id === editingId) continue;
      if (NON_DEDUCTING_LEAVE_STATUSES.has(lv.status)) continue;
      const overlaps =
        compareIsoDates(startDate, lv.end_date) <= 0 &&
        compareIsoDates(endDate, lv.start_date) >= 0;
      if (!overlaps) continue;

      // Permit complementary half-days on the exact same single date (first_half + second_half)
      const sameSingleDay =
        inclusive === 1 &&
        lv.start_date === startDate &&
        lv.end_date === endDate &&
        dayPortion !== 'full_day' &&
        lv.day_portion &&
        lv.day_portion !== 'full_day' &&
        lv.day_portion !== dayPortion;
      if (sameSingleDay) continue;

      conflictingLeave = lv;
      if (allowIntentionalOverlap) {
        warnings.push('overlapping_leave');
      } else {
        errors.push('overlapping_leave');
      }
      break;
    }
  }

  // Attendance conflict check: full-day approved/taken leave must not collide with normal Present attendance
  let conflictingAttendance: AttendanceRecord | null = null;
  if (
    ACTIVE_LEAVE_STATUSES.has(status) &&
    dayPortion === 'full_day' &&
    inclusive > 0
  ) {
    const requestedDates = new Set(expandLeaveDates({ start_date: startDate, end_date: endDate }));
    const hit = attendance.find(
      (a) =>
        requestedDates.has(a.date) &&
        a.status !== 'absent' &&
        !a.is_holiday_adjustment
    );
    if (hit) {
      conflictingAttendance = hit;
      errors.push('attendance_conflict');
    }
  }

  // Balance sufficiency check (skip for unpaid/manual unlimited categories or non-deducting statuses)
  let availableBalance: number | null = null;
  if (
    matchedRule &&
    matchedRule.leave_type !== 'unpaid' &&
    matchedRule.accrual_method !== 'manual' &&
    matchedRule.accrual_method !== 'company_defined' &&
    ACTIVE_LEAVE_STATUSES.has(status) &&
    requestedDays > 0
  ) {
    const bal = balances.find((b) =>
      leaveType === 'custom'
        ? b.custom_category_id === customCategoryId
        : b.leave_type === leaveType
    );
    if (bal) {
      // When editing an existing active leave of the exact same category, restore its previous days for validation
      let priorCredit = 0;
      if (editingId) {
        const prev = existingLeaves.find((l) => l.id === editingId);
        const sameCategory =
          prev &&
          prev.leave_type === leaveType &&
          (leaveType !== 'custom' || (prev.custom_category_id ?? null) === (customCategoryId ?? null));
        if (prev && ACTIVE_LEAVE_STATUSES.has(prev.status) && sameCategory) {
          priorCredit = getLeaveRecordDayCount(prev);
        }
      }
      if (!bal.has_unverified_calculation) {
        availableBalance = round2(bal.remaining_balance + priorCredit);
        if (requestedDays > availableBalance) {
          warnings.push('insufficient_balance');
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    requestedDays,
    availableBalance,
    conflictingLeave,
    conflictingAttendance,
  };
}

/**
 * Transitions a leave record cleanly to a new status, recording timestamped status history
 * without creating duplicate history entries for idempotent updates.
 */
export function applyLeaveStatusTransition(params: {
  record: LeaveRequest;
  nextStatus: LeaveStatus;
  note?: string;
  nowIso?: string;
}): LeaveRequest {
  const { record, nextStatus, note, nowIso = new Date().toISOString() } = params;
  const existingHistory = Array.isArray(record.status_history) ? record.status_history : [];
  if (record.status === nextStatus) {
    return record;
  }
  const nextHistory = [
    ...existingHistory,
    { status: nextStatus, changed_at: nowIso, ...(note ? { note: note.trim() } : {}) },
  ];
  return {
    ...record,
    status: nextStatus,
    status_history: nextHistory,
    updated_at: nowIso,
    cancelled_at: nextStatus === 'cancelled' ? nowIso : record.cancelled_at ?? null,
    cancelled_reason: nextStatus === 'cancelled' ? (note?.trim() ?? record.cancelled_reason ?? '') : record.cancelled_reason,
  };
}

/**
 * Validates a HolidayEvent before saving, preventing duplicate compensatory weekly holiday
 * links for the same missed weekly off date.
 */
export function validateHolidayEvent(params: {
  editingId?: string | null;
  event: Omit<HolidayEvent, 'id' | 'user_id'>;
  existingEvents: HolidayEvent[];
}): { valid: boolean; error: 'invalid_date' | 'name_required' | 'duplicate_cwh_link' | 'same_linked_date' | null } {
  const { editingId = null, event, existingEvents } = params;
  if (!isValidIsoDateString(event.date)) {
    return { valid: false, error: 'invalid_date' };
  }
  if (!event.name_en.trim() && !event.name_bn.trim()) {
    return { valid: false, error: 'name_required' };
  }
  if (event.event_type === 'compensatory_weekly_holiday' && event.linked_duty_date) {
    if (event.linked_duty_date === event.date) {
      return { valid: false, error: 'same_linked_date' };
    }
    const duplicate = existingEvents.find(
      (h) =>
        h.id !== editingId &&
        h.status !== 'cancelled' &&
        h.event_type === 'compensatory_weekly_holiday' &&
        h.linked_duty_date === event.linked_duty_date
    );
    if (duplicate) {
      return { valid: false, error: 'duplicate_cwh_link' };
    }
  }
  return { valid: true, error: null };
}

export type CalendarDayClassification =
  | 'present'
  | 'absent'
  | 'weekly_off'
  | 'government_holiday'
  | 'factory_declared_holiday'
  | 'festival_holiday'
  | 'general_duty'
  | 'overtime_only_duty'
  | 'friday_duty_legacy'
  | 'holiday_duty_legacy'
  | 'alternative_holiday'
  | 'compensatory_weekly_holiday'
  | 'casual_leave'
  | 'sick_leave'
  | 'earned_leave'
  | 'maternity_leave'
  | 'unpaid_leave'
  | 'custom_leave'
  | 'none';

/**
 * Structured-data classifier for a calendar date across attendance, OT, Friday General Duty links,
 * approved/taken leaves, and independent holiday events.
 * Salary/attendance engines MUST rely on underlying structured records, never UI colors.
 */
export function classifyCalendarDay(params: {
  isoDate: string;
  att?: AttendanceRecord | null;
  ot?: OvertimeRecord | null;
  hasLinkedAltHoliday?: boolean;
  leavesForDate?: LeaveRequest[];
  holidayEventsForDate?: HolidayEvent[];
  weeklyOffDay?: number;
}): CalendarDayClassification {
  const {
    isoDate,
    att,
    ot,
    hasLinkedAltHoliday = false,
    leavesForDate = [],
    holidayEventsForDate = [],
    weeklyOffDay = DEFAULT_WEEKLY_OFF_DAY,
  } = params;

  const activeHolidays = holidayEventsForDate.filter((h) => h.status !== 'cancelled');
  const activeLeaves = leavesForDate.filter((l) => ACTIVE_LEAVE_STATUSES.has(l.status));

  if (att && isGeneralDutyRecord(att)) return 'general_duty';
  if (isOvertimeOnlyDutyRecord(ot, att, weeklyOffDay)) return 'overtime_only_duty';
  if (att?.status === 'present') return 'present';
  if (att?.status === 'absent') return 'absent';
  if (att?.status === 'friday_duty') return 'friday_duty_legacy';
  if (att?.status === 'holiday_duty') return 'holiday_duty_legacy';

  if (hasLinkedAltHoliday) return 'alternative_holiday';

  const precedence = resolveDayHolidayPrecedence({
    date: isoDate,
    holidayEvents: activeHolidays,
    weeklyOffDay,
  });

  if (precedence.primaryType === 'compensatory_weekly_holiday') {
    return 'compensatory_weekly_holiday';
  }
  if (precedence.primaryType === 'alternative_holiday') {
    return 'alternative_holiday';
  }
  if (precedence.primaryType === 'government_holiday') {
    return 'government_holiday';
  }
  if (precedence.primaryType === 'festival_holiday') {
    return 'festival_holiday';
  }
  if (precedence.primaryType === 'factory_declared_holiday') {
    return 'factory_declared_holiday';
  }

  if (activeLeaves.length > 0) {
    const lv = activeLeaves[0];
    switch (lv.leave_type) {
      case 'casual':
        return 'casual_leave';
      case 'sick':
        return 'sick_leave';
      case 'annual':
        return 'earned_leave';
      case 'maternity':
        return 'maternity_leave';
      case 'unpaid':
        return 'unpaid_leave';
      case 'festival_holiday':
        return 'festival_holiday';
      case 'compensatory_weekly_holiday':
        return 'compensatory_weekly_holiday';
      case 'custom':
      default:
        return 'custom_leave';
    }
  }

  if (precedence.primaryType === 'weekly_off_override' || precedence.isWeeklyOff) {
    return 'weekly_off';
  }

  return 'none';
}

export function getHolidayEventsByDateMap(holidayEvents: HolidayEvent[]): Map<string, HolidayEvent[]> {
  const map = new Map<string, HolidayEvent[]>();
  for (const h of holidayEvents) {
    if (!h.date || h.status === 'cancelled') continue;
    const arr = map.get(h.date) ?? [];
    arr.push(h);
    map.set(h.date, arr);
  }
  return map;
}

export function getLeavesByDateMap(
  leaves: LeaveRequest[],
  options?: { includePending?: boolean }
): Map<string, LeaveRequest[]> {
  const map = new Map<string, LeaveRequest[]>();
  for (const lv of leaves) {
    if (ACTIVE_LEAVE_STATUSES.has(lv.status) || (options?.includePending && lv.status === 'pending')) {
      for (const d of expandLeaveDates(lv)) {
        const arr = map.get(d) ?? [];
        arr.push(lv);
        map.set(d, arr);
      }
    }
  }
  return map;
}

export function getHolidayEventTypeBadgeColor(eventType: HolidayEventType): string {
  switch (eventType) {
    case 'government_holiday':
      return '#090D0A';
    case 'festival_holiday':
      return '#D97706';
    case 'factory_declared_holiday':
      return '#4F46E5';
    case 'compensatory_weekly_holiday':
      return '#0891B2';
    case 'alternative_holiday':
      return '#9333EA';
    case 'weekly_off_override':
    default:
      return '#64748B';
  }
}

export function countFestivalHolidayDutiesInMonth(
  attendance: AttendanceRecord[],
  holidayEvents: HolidayEvent[],
  monthYear: string
): number {
  const festivalDates = new Set(
    holidayEvents
      .filter(
        (h) =>
          h.status !== 'cancelled' &&
          h.event_type === 'festival_holiday' &&
          h.date.startsWith(monthYear)
      )
      .map((h) => h.date)
  );
  if (festivalDates.size === 0) return 0;
  const workedFestivalDates = new Set(
    attendance
      .filter(
        (a) =>
          a.date.startsWith(monthYear) &&
          a.status !== 'absent' &&
          !a.is_holiday_adjustment &&
          festivalDates.has(a.date)
      )
      .map((a) => a.date)
  );
  return workedFestivalDates.size;
}

export function getTodayYearSafe(): number {
  return Number(getTodayIsoDate().slice(0, 4)) || new Date().getFullYear();
}

export interface FestivalHolidayDutyClassification {
  /** True when an active non-cancelled festival_holiday event exists on this date. */
  isActiveFestivalHolidayEvent: boolean;
  /** True when the attendance record uses legacy 1-day ((Basic+DA)/30) bonus formula (friday_duty / holiday_duty, non-adjustment, non-general-duty). */
  hasLegacyOneDayBonus: boolean;
  /** True ONLY when an active matching non-cancelled festival_holiday event establishes Sec. 118(3) review provenance. */
  isStatutorySec118ReviewRequired: boolean;
  /** 'UNVERIFIED' only when an active matching festival_holiday event exists; otherwise 'NOT_APPLICABLE'. */
  statutoryCompensationStatus: 'UNVERIFIED' | 'NOT_APPLICABLE';
}

/**
 * Classifies whether a day's worked attendance relates to a statutory festival holiday (BLA Sec. 118(3))
 * versus a legacy unlinked 1-day ((Basic+DA)/30) duty bonus (Phase 4.5.1.1 / D5).
 * Never infers a statutory festival holiday event from attendance status alone.
 * Does NOT calculate or add any unverified 2-day statutory payout.
 */
export function classifyFestivalHolidayDutyProvenance(params: {
  attendance?: AttendanceRecord | null;
  holidayEvents?: HolidayEvent[];
}): FestivalHolidayDutyClassification {
  const { attendance, holidayEvents = [] } = params;
  if (!attendance || attendance.status === 'absent' || attendance.is_holiday_adjustment) {
    return {
      isActiveFestivalHolidayEvent: false,
      hasLegacyOneDayBonus: false,
      isStatutorySec118ReviewRequired: false,
      statutoryCompensationStatus: 'NOT_APPLICABLE',
    };
  }

  const isActiveFestivalHolidayEvent = holidayEvents.some(
    (h) =>
      h.date === attendance.date &&
      h.status !== 'cancelled' &&
      h.event_type === 'festival_holiday'
  );
  const hasLegacyOneDayBonus =
    !isGeneralDutyRecord(attendance) &&
    (attendance.status === 'holiday_duty' || attendance.status === 'friday_duty');
  const isStatutorySec118ReviewRequired = isActiveFestivalHolidayEvent;

  return {
    isActiveFestivalHolidayEvent,
    hasLegacyOneDayBonus,
    isStatutorySec118ReviewRequired,
    statutoryCompensationStatus: isStatutorySec118ReviewRequired ? 'UNVERIFIED' : 'NOT_APPLICABLE',
  };
}

