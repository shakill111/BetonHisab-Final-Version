import type {
  AttendanceRecord,
  FestivalFoodGrainStatus,
  FestivalWageComponentStatus,
  HolidayEvent,
  OvertimeRecord,
  PaySlip,
} from '../types/rmg';
import { isGeneralDutyRecord, isValidIsoDateString } from './fridayDutyEngine';
import {
  deduplicateAttendanceByDate,
  deduplicateOvertimeByDate,
  matchesScopedUser,
  reconcileMonthlyPaySlips,
  roundCurrency,
  toNonNegativeFinite,
} from './salaryCore';

/**
 * Official statutory references verified against bdlaws.minlaw.gov.bd:
 * - Section 118(1): 13 paid festival holidays per calendar year (Sec. 28, Act No. 43 of 2026).
 * - Section 118(3): 1 substitute holiday + 2 days' compensatory wages for work on a festival holiday
 *   (substituted by Sec. 17, Bangladesh Labour (Amendment) Act, 2018 / Act No. 58 of 2018).
 * - Section 119(1): Daily average of full-time wages, dearness allowance, and ad-hoc/interim wage
 *   (excluding overtime allowance and bonus) earned for days actually worked in the immediately
 *   preceding month, plus cash equivalent of food-grain supply advantage ONLY where the statutory
 *   proviso applies.
 */
export const BLA_SEC_118_FESTIVAL_HOLIDAY_DAYS_2026 = 13;
export const BLA_SEC_118_FESTIVAL_HOLIDAY_DAYS_LEGACY = 11;
export const BLA_SEC_118_3_SOURCE =
  'Bangladesh Labour Act, 2006, Sec. 118(3) (substituted by Sec. 17, Act No. 58 of 2018)';
export const BLA_SEC_119_1_SOURCE =
  'Bangladesh Labour Act, 2006, Sec. 119(1) (daily average for days actually worked in immediately preceding month)';
export const BLA_SEC_118_3_OFFICIAL_URL =
  'https://bdlaws.minlaw.gov.bd/act-print-952/section-print-29445.html';

export type FestivalHolidayDutyStatus =
  | 'not_worked'
  | 'absent_not_qualifying'
  | 'holiday_adjustment_excluded'
  | 'ambiguous_ot_only_needs_review'
  | 'conflicting_attendance_needs_review'
  | 'qualified_duty';

export type FestivalSubstituteHolidayStatus =
  | 'not_applicable'
  | 'pending_missing'
  | 'scheduled'
  | 'pending_confirmation'
  | 'taken'
  | 'invalid_date'
  | 'duplicate_conflict';

export type FestivalCompensatoryWageStatus =
  | 'not_applicable'
  | 'verified_statutory'
  | 'manual_company_confirmed'
  | 'pending_unverified_wage_basis';

export type FestivalHolidayWarningCode =
  | 'duplicate_festival_event_deduplicated'
  | 'duplicate_attendance_deduplicated'
  | 'conflicting_attendance_on_festival_date'
  | 'festival_ot_only_needs_review'
  | 'distinct_sec104_not_counted'
  | 'invalid_substitute_holiday_date'
  | 'duplicate_substitute_holiday_link'
  | 'conflicting_substitute_holiday_links'
  | 'substitute_holiday_pending'
  | 'conflicting_preceding_month_payslip'
  | 'missing_sec119_wage_basis'
  | 'food_grain_not_verified_excluded'
  | 'saved_unlocked_payslip_festival_review';

export interface FestivalSec119WageBasisInput {
  /** Full-time wages paid for actual days worked in the immediately preceding month (EXCLUDING OT & bonus). */
  fullTimeWagesPaid?: number;
  /** Applicable dearness allowance paid for those days in the immediately preceding month. */
  dearnessAllowancePaid?: number;
  /**
   * Explicit confirmation status for dearness allowance.
   * Omitted or 'unknown' is NEVER treated as verified zero.
   */
  daStatus?: FestivalWageComponentStatus;
  /** Applicable ad-hoc or interim wage paid for those days in the immediately preceding month. */
  adhocInterimWagePaid?: number;
  /**
   * Explicit confirmation status for ad-hoc/interim wage.
   * Omitted or 'unknown' is NEVER treated as verified zero.
   */
  adhocStatus?: FestivalWageComponentStatus;
  /** True ONLY when the statutory Sec. 119(1) proviso (food-grain supply advantage cash equivalent) applies. */
  foodGrainApplicable?: boolean;
  /**
   * Explicit tri-state decision for the statutory food-grain proviso.
   * Omitted or 'unknown' is NEVER treated as verified non-applicable.
   */
  foodGrainApplicabilityStatus?: FestivalFoodGrainStatus;
  /** Cash equivalent of food-grain supply advantage; included ONLY when food-grain proviso is explicitly 'applicable'. */
  foodGrainCashEquivalent?: number;
  /** Actual number of days worked in the immediately preceding calendar month (denominator per Sec. 119(1)). */
  actualWorkedDaysInPrecedingMonth?: number;
  /** True ONLY when the preceding-month wage basis has been reliably verified (never assumes /26 or /30). */
  sourceVerified?: boolean;
  /** Optional explicit user-entered / company-confirmed 2-day payout (kept strictly separate from statutory math). */
  manualConfirmedAmount?: number;
  note?: string;
}

export interface FestivalSec119WageBreakdown {
  status: FestivalCompensatoryWageStatus;
  precedingMonthYear: string;
  /** Confirmed payable amount (0 when pending/unverified). */
  confirmedAmount: number;
  /** Statutory calculated 2-day wage when `status === 'verified_statutory'`, else 0. */
  statutoryTwoDayAmount: number;
  /** Manual/company-confirmed amount when `status === 'manual_company_confirmed'`, else 0. */
  manualConfirmedAmount: number;
  dailyAverageWage: number | null;
  numeratorFullTimeWages: number | null;
  numeratorDearnessAllowance: number | null;
  numeratorAdhocInterimWage: number | null;
  numeratorFoodGrainCashEquivalent: number | null;
  numeratorTotal: number | null;
  denominatorActualWorkedDays: number | null;
  excludedComponents: string[];
  missingInputs: string[];
  source: string;
  legalSection: string;
}

export interface FestivalSubstituteHolidayLink {
  status: FestivalSubstituteHolidayStatus;
  linkedDate: string | null;
  source: 'holiday_event' | 'attendance_record' | 'none' | 'conflict';
  candidateDates: string[];
}

export interface FestivalHolidayDutyRecord {
  date: string;
  festivalEvent: HolidayEvent;
  duplicateEventCount: number;
  attendanceConflict: boolean;
  dutyStatus: FestivalHolidayDutyStatus;
  substituteHoliday: FestivalSubstituteHolidayLink;
  compensation: FestivalSec119WageBreakdown;
  hasLegacyOneDayBonusSuppressed: boolean;
  warnings: FestivalHolidayWarningCode[];
}

export interface FestivalHolidayMonthEvaluation {
  monthYear: string;
  records: FestivalHolidayDutyRecord[];
  qualifiedDutyDays: number;
  substituteHolidaysLinkedCount: number;
  substituteHolidaysTakenCount: number;
  substituteHolidaysPendingCount: number;
  festivalCompensationStatutoryConfirmed: number;
  festivalCompensationManualConfirmed: number;
  festivalCompensationConfirmed: number;
  festivalCompensationPendingDays: number;
  ambiguousOtOnlyDates: string[];
  conflictingAttendanceDates: string[];
  suppressedLegacyHolidayDutyDates: string[];
  warnings: FestivalHolidayWarningCode[];
}

/**
 * Returns the immediately preceding calendar month (`YYYY-MM`) for a valid ISO date or `YYYY-MM`.
 */
export function getPrecedingMonthYear(dateOrMonth: string): string {
  const match = /^(\d{4})-(\d{2})/.exec((dateOrMonth ?? '').trim());
  if (!match) return '';
  let yr = Number(match[1]);
  let mo = Number(match[2]) - 1;
  if (mo < 1) {
    mo = 12;
    yr -= 1;
  }
  return `${yr}-${String(mo).padStart(2, '0')}`;
}

/**
 * Evaluates a single explicitly-confirmed non-negative wage component (DA or ad-hoc/interim wage).
 * Blank/missing/omitted status is NEVER converted to verified zero.
 */
function resolveExplicitWageComponent(params: {
  status: FestivalWageComponentStatus | undefined;
  rawValue: number | undefined;
  unconfirmedCode: string;
  amountMissingCode: string;
  invalidCode: string;
  contradictsZeroCode: string;
}): { ok: boolean; value: number; issue: string | null } {
  const { status, rawValue, unconfirmedCode, amountMissingCode, invalidCode, contradictsZeroCode } =
    params;

  const hasDefinedValue = rawValue !== undefined;
  const isValidNonNeg =
    typeof rawValue === 'number' && Number.isFinite(rawValue) && rawValue >= 0;

  if (hasDefinedValue && !isValidNonNeg) {
    return { ok: false, value: 0, issue: invalidCode };
  }

  if (status === 'confirmed_zero') {
    if (hasDefinedValue && rawValue! > 0) {
      return { ok: false, value: 0, issue: contradictsZeroCode };
    }
    return { ok: true, value: 0, issue: null };
  }

  if (status === 'amount_entered') {
    if (!hasDefinedValue || !isValidNonNeg) {
      return { ok: false, value: 0, issue: amountMissingCode };
    }
    return { ok: true, value: roundCurrency(rawValue!), issue: null };
  }

  // Omitted or 'unknown' — NEVER silently treat as verified zero.
  return { ok: false, value: 0, issue: unconfirmedCode };
}

/**
 * Pure BLA Section 119(1) calculator for two days' statutory compensatory wages under Section 118(3).
 *
 * Strictly enforces:
 * - Denominator = actual days worked in the immediately preceding month (NEVER defaults to /26 or /30).
 * - Numerator = full-time wages + explicitly confirmed DA + explicitly confirmed ad-hoc/interim wage
 *   (+ food-grain cash equivalent ONLY when `foodGrainApplicabilityStatus === 'applicable'`).
 * - Blank or missing DA, ad-hoc, or food-grain applicability decision is NEVER treated as verified zero
 *   or verified non-applicable.
 * - Excludes overtime allowance and bonuses.
 * - Unknown / unverified / incomplete / contradictory inputs return `pending_unverified_wage_basis`
 *   with `confirmedAmount: 0`.
 * - Explicit manual/company-confirmed payout is preserved separately with `manual_company_confirmed` provenance.
 */
export function resolveSec119TwoDayCompensatoryWage(params: {
  festivalDate: string;
  input?: FestivalSec119WageBasisInput | null;
  precedingMonthHasPaySlipConflict?: boolean;
}): FestivalSec119WageBreakdown {
  const { festivalDate, input, precedingMonthHasPaySlipConflict = false } = params;
  const precedingMonthYear = getPrecedingMonthYear(festivalDate);
  const excludedComponents = [
    'overtime_allowance',
    'attendance_bonus',
    'target_bonus',
    'festival_bonus',
    'holiday_duty_bonus',
    'snack_allowance',
    'night_allowance',
  ];

  const missingInputs: string[] = [];
  if (precedingMonthHasPaySlipConflict) {
    missingInputs.push('conflicting_preceding_month_payslip');
  }

  const manualConfirmed =
    typeof input?.manualConfirmedAmount === 'number' &&
    Number.isFinite(input.manualConfirmedAmount) &&
    input.manualConfirmedAmount > 0
      ? roundCurrency(input.manualConfirmedAmount)
      : 0;

  if (!input) {
    missingInputs.push('preceding_month_verified_wage_basis');
    missingInputs.push('preceding_month_actual_worked_days');
    missingInputs.push('preceding_month_da_unconfirmed');
    missingInputs.push('preceding_month_adhoc_unconfirmed');
    missingInputs.push('preceding_month_food_grain_status_unconfirmed');
    return {
      status: 'pending_unverified_wage_basis',
      precedingMonthYear,
      confirmedAmount: 0,
      statutoryTwoDayAmount: 0,
      manualConfirmedAmount: 0,
      dailyAverageWage: null,
      numeratorFullTimeWages: null,
      numeratorDearnessAllowance: null,
      numeratorAdhocInterimWage: null,
      numeratorFoodGrainCashEquivalent: null,
      numeratorTotal: null,
      denominatorActualWorkedDays: null,
      excludedComponents,
      missingInputs,
      source: 'unverified_missing_preceding_month_inputs',
      legalSection: 'BLA Sec. 118(3) & Sec. 119(1)',
    };
  }

  const actualWorkedDaysValid =
    typeof input.actualWorkedDaysInPrecedingMonth === 'number' &&
    Number.isFinite(input.actualWorkedDaysInPrecedingMonth) &&
    input.actualWorkedDaysInPrecedingMonth > 0;
  const actualWorkedDays = actualWorkedDaysValid ? input.actualWorkedDaysInPrecedingMonth! : 0;

  const fullTimeWagesInvalid =
    input.fullTimeWagesPaid !== undefined &&
    (typeof input.fullTimeWagesPaid !== 'number' ||
      !Number.isFinite(input.fullTimeWagesPaid) ||
      input.fullTimeWagesPaid < 0);
  const fullTimeWagesValid =
    typeof input.fullTimeWagesPaid === 'number' &&
    Number.isFinite(input.fullTimeWagesPaid) &&
    input.fullTimeWagesPaid > 0;
  const fullTimeWages = fullTimeWagesValid ? input.fullTimeWagesPaid! : 0;

  const daCheck = resolveExplicitWageComponent({
    status: input.daStatus,
    rawValue: input.dearnessAllowancePaid,
    unconfirmedCode: 'preceding_month_da_unconfirmed',
    amountMissingCode: 'preceding_month_da_amount_missing',
    invalidCode: 'invalid_da_value',
    contradictsZeroCode: 'contradictory_da_value',
  });

  const adhocCheck = resolveExplicitWageComponent({
    status: input.adhocStatus,
    rawValue: input.adhocInterimWagePaid,
    unconfirmedCode: 'preceding_month_adhoc_unconfirmed',
    amountMissingCode: 'preceding_month_adhoc_amount_missing',
    invalidCode: 'invalid_adhoc_value',
    contradictsZeroCode: 'contradictory_adhoc_value',
  });

  const fgStatus: FestivalFoodGrainStatus =
    input.foodGrainApplicabilityStatus === 'applicable' ||
    input.foodGrainApplicabilityStatus === 'not_applicable'
      ? input.foodGrainApplicabilityStatus
      : 'unknown';

  const fgRaw = input.foodGrainCashEquivalent;
  const fgHasDefinedValue = fgRaw !== undefined;
  const fgIsValidNonNeg =
    typeof fgRaw === 'number' && Number.isFinite(fgRaw) && fgRaw >= 0;

  let fgOk = false;
  let foodGrainIncluded = 0;
  let fgIssue: string | null = null;

  if (fgStatus === 'not_applicable') {
    if (
      input.foodGrainApplicable === true ||
      (fgHasDefinedValue && (!fgIsValidNonNeg || fgRaw! > 0))
    ) {
      fgOk = false;
      fgIssue = 'contradictory_food_grain_status';
      if (toNonNegativeFinite(fgRaw) > 0) {
        excludedComponents.push('food_grain_unverified_or_not_applicable');
      }
    } else {
      fgOk = true;
      foodGrainIncluded = 0;
    }
  } else if (fgStatus === 'applicable') {
    if (input.foodGrainApplicable === false) {
      fgOk = false;
      fgIssue = 'contradictory_food_grain_status';
    } else if (!fgHasDefinedValue || !fgIsValidNonNeg || fgRaw! <= 0) {
      fgOk = false;
      fgIssue = 'preceding_month_food_grain_amount_missing';
    } else {
      fgOk = true;
      foodGrainIncluded = roundCurrency(fgRaw!);
    }
  } else {
    // 'unknown' or omitted: NEVER treat default false as verified not-applicable!
    fgOk = false;
    fgIssue = 'preceding_month_food_grain_status_unconfirmed';
    if (toNonNegativeFinite(fgRaw) > 0) {
      excludedComponents.push('food_grain_unverified_or_not_applicable');
    }
  }

  if (input.sourceVerified !== true) missingInputs.push('preceding_month_verified_wage_basis');
  if (fullTimeWagesInvalid) missingInputs.push('invalid_full_time_wages');
  else if (!fullTimeWagesValid) missingInputs.push('preceding_month_full_time_wages');
  if (!actualWorkedDaysValid) missingInputs.push('preceding_month_actual_worked_days');
  if (daCheck.issue) missingInputs.push(daCheck.issue);
  if (adhocCheck.issue) missingInputs.push(adhocCheck.issue);
  if (fgIssue) missingInputs.push(fgIssue);

  const canVerifyStatutory =
    input.sourceVerified === true &&
    !precedingMonthHasPaySlipConflict &&
    !fullTimeWagesInvalid &&
    fullTimeWagesValid &&
    actualWorkedDaysValid &&
    daCheck.ok &&
    adhocCheck.ok &&
    fgOk;

  if (canVerifyStatutory) {
    const numeratorTotal = roundCurrency(
      fullTimeWages + daCheck.value + adhocCheck.value + foodGrainIncluded
    );
    const dailyAverageWage = roundCurrency(numeratorTotal / actualWorkedDays);
    const twoDayAmount = roundCurrency(dailyAverageWage * 2);
    return {
      status: 'verified_statutory',
      precedingMonthYear,
      confirmedAmount: twoDayAmount,
      statutoryTwoDayAmount: twoDayAmount,
      manualConfirmedAmount: 0,
      dailyAverageWage,
      numeratorFullTimeWages: roundCurrency(fullTimeWages),
      numeratorDearnessAllowance: daCheck.value,
      numeratorAdhocInterimWage: adhocCheck.value,
      numeratorFoodGrainCashEquivalent: foodGrainIncluded,
      numeratorTotal,
      denominatorActualWorkedDays: actualWorkedDays,
      excludedComponents,
      missingInputs: [],
      source: BLA_SEC_119_1_SOURCE,
      legalSection: 'BLA Sec. 118(3) & Sec. 119(1)',
    };
  }

  if (manualConfirmed > 0) {
    return {
      status: 'manual_company_confirmed',
      precedingMonthYear,
      confirmedAmount: manualConfirmed,
      statutoryTwoDayAmount: 0,
      manualConfirmedAmount: manualConfirmed,
      dailyAverageWage: null,
      numeratorFullTimeWages: null,
      numeratorDearnessAllowance: null,
      numeratorAdhocInterimWage: null,
      numeratorFoodGrainCashEquivalent: null,
      numeratorTotal: null,
      denominatorActualWorkedDays: null,
      excludedComponents,
      missingInputs: [],
      source: input.note?.trim() || 'manual_company_confirmed_payout',
      legalSection: 'Company / Manual Confirmation (distinct from verified BLA Sec. 119(1))',
    };
  }

  return {
    status: 'pending_unverified_wage_basis',
    precedingMonthYear,
    confirmedAmount: 0,
    statutoryTwoDayAmount: 0,
    manualConfirmedAmount: 0,
    dailyAverageWage: null,
    numeratorFullTimeWages: null,
    numeratorDearnessAllowance: null,
    numeratorAdhocInterimWage: null,
    numeratorFoodGrainCashEquivalent: null,
    numeratorTotal: null,
    denominatorActualWorkedDays: null,
    excludedComponents,
    missingInputs: Array.from(new Set(missingInputs)),
    source: 'unverified_incomplete_preceding_month_inputs',
    legalSection: 'BLA Sec. 118(3) & Sec. 119(1)',
  };
}

/**
 * Authoritative evaluator for BLA Section 118(3) festival-holiday duty in a given `YYYY-MM` month.
 *
 * Guarantees:
 * - Strictly owner-scoped to `userId` when provided.
 * - Counts ONLY active non-cancelled `festival_holiday` events (never promotes govt/factory/weekly holidays).
 * - Deduplicates duplicate festival events and duplicate attendance rows per date.
 * - Excludes absent, unworked, and `is_holiday_adjustment` records.
 * - Flags OT-only festival records as `ambiguous_ot_only_needs_review` (never infers duty from OT alone).
 * - Links exactly one substitute holiday per qualifying festival duty (rejects invalid, same-date, Sec. 104, or duplicate links).
 * - Suppresses legacy 1-day `holidayDutyBonus` for dates with confirmed Sec. 118(3) / manual compensation (zero double-counting).
 * - Leaves unverified wage bases strictly pending (`confirmedAmount: 0`).
 */
export function evaluateFestivalHolidayDutyMonth(params: {
  userId: string;
  monthYear: string;
  attendance: AttendanceRecord[];
  overtime: OvertimeRecord[];
  holidayEvents: HolidayEvent[];
  paySlips?: PaySlip[];
  precedingMonthInputsByDate?: Record<string, FestivalSec119WageBasisInput>;
  todayIso?: string;
}): FestivalHolidayMonthEvaluation {
  const {
    userId,
    monthYear,
    attendance,
    overtime,
    holidayEvents,
    paySlips = [],
    precedingMonthInputsByDate,
    todayIso = new Date().toISOString().slice(0, 10),
  } = params;

  const warningsSet = new Set<FestivalHolidayWarningCode>();

  // Owner-scope all inputs
  const scopedEvents = holidayEvents.filter((h) => matchesScopedUser(h.user_id, userId));
  const scopedAttendance = attendance.filter((a) => matchesScopedUser(a.user_id, userId));
  const scopedOvertime = overtime.filter((o) => matchesScopedUser(o.user_id, userId));

  // Deduplicate active festival_holiday events in target month
  const festivalByDate = new Map<string, { event: HolidayEvent; count: number }>();
  for (const h of scopedEvents) {
    if (h.status === 'cancelled') continue;
    if (h.event_type !== 'festival_holiday') continue;
    if (!isValidIsoDateString(h.date) || !h.date.startsWith(monthYear)) continue;
    const prev = festivalByDate.get(h.date);
    if (prev) {
      prev.count += 1;
      warningsSet.add('duplicate_festival_event_deduplicated');
    } else {
      festivalByDate.set(h.date, { event: h, count: 1 });
    }
  }

  if (festivalByDate.size === 0) {
    return {
      monthYear,
      records: [],
      qualifiedDutyDays: 0,
      substituteHolidaysLinkedCount: 0,
      substituteHolidaysTakenCount: 0,
      substituteHolidaysPendingCount: 0,
      festivalCompensationStatutoryConfirmed: 0,
      festivalCompensationManualConfirmed: 0,
      festivalCompensationConfirmed: 0,
      festivalCompensationPendingDays: 0,
      ambiguousOtOnlyDates: [],
      conflictingAttendanceDates: [],
      suppressedLegacyHolidayDutyDates: [],
      warnings: [],
    };
  }

  // Detect conflicting attendance rows (absent + non-absent) on same date
  const attendanceStatusesByDate = new Map<string, Set<AttendanceRecord['status']>>();
  const attendanceCountByDate = new Map<string, number>();
  for (const a of scopedAttendance) {
    if (!isValidIsoDateString(a.date)) continue;
    attendanceCountByDate.set(a.date, (attendanceCountByDate.get(a.date) ?? 0) + 1);
    const set = attendanceStatusesByDate.get(a.date) ?? new Set<AttendanceRecord['status']>();
    set.add(a.status);
    attendanceStatusesByDate.set(a.date, set);
  }

  const attByDate = deduplicateAttendanceByDate(scopedAttendance);
  const otByDate = deduplicateOvertimeByDate(scopedOvertime);

  // Track preceding-month PaySlip conflicts once
  const precedingMonth = getPrecedingMonthYear(monthYear);
  const prevSlipRecon = precedingMonth
    ? reconcileMonthlyPaySlips(paySlips, userId, { yearPrefix: precedingMonth })
    : { hasConflict: false, conflictingMonths: [] as string[] };
  const precedingMonthHasConflict = prevSlipRecon.conflictingMonths.includes(precedingMonth);

  // Map existing non-festival general-duty alternative holiday dates so a substitute date cannot be double-used
  const reservedSubstituteDateOwners = new Map<string, Set<string>>();
  const registerReserve = (subDate: string, workDate: string) => {
    const owners = reservedSubstituteDateOwners.get(subDate) ?? new Set<string>();
    owners.add(workDate);
    reservedSubstituteDateOwners.set(subDate, owners);
  };
  for (const a of attByDate.values()) {
    if (
      !festivalByDate.has(a.date) &&
      isGeneralDutyRecord(a) &&
      a.alternative_holiday_date &&
      isValidIsoDateString(a.alternative_holiday_date)
    ) {
      registerReserve(a.alternative_holiday_date, a.date);
    }
  }

  // First pass: collect candidate substitute holiday links for qualifying festival dates
  const candidateSubByFestivalDate = new Map<
    string,
    {
      dates: string[];
      sources: Set<'holiday_event' | 'attendance_record'>;
      linkedEventStatuses: Map<string, HolidayEvent['status']>;
      hasSec104Link: boolean;
      hasInvalidRawDate: boolean;
      rawInvalidValue: string | null;
    }
  >();

  for (const [fDate] of festivalByDate.entries()) {
    const fStatuses = attendanceStatusesByDate.get(fDate);
    const fHasAttendanceConflict = Boolean(
      fStatuses && fStatuses.has('absent') && fStatuses.size > 1
    );
    const att = attByDate.get(fDate);
    const datesSet = new Set<string>();
    const sources = new Set<'holiday_event' | 'attendance_record'>();
    const linkedEventStatuses = new Map<string, HolidayEvent['status']>();
    let hasSec104Link = false;
    let hasInvalidRawDate = false;
    let rawInvalidValue: string | null = null;

    if (!fHasAttendanceConflict) {
      for (const h of scopedEvents) {
        if (h.status === 'cancelled') continue;
        if (h.linked_duty_date !== fDate) continue;
        if (h.event_type === 'compensatory_weekly_holiday') {
          hasSec104Link = true;
          continue;
        }
        if (h.event_type === 'alternative_holiday') {
          if (!isValidIsoDateString(h.date) || h.date === fDate) {
            hasInvalidRawDate = true;
            rawInvalidValue = h.date;
          } else {
            datesSet.add(h.date);
            sources.add('holiday_event');
            linkedEventStatuses.set(h.date, h.status);
            registerReserve(h.date, fDate);
          }
        }
      }

      if (att && att.alternative_holiday_date != null && String(att.alternative_holiday_date).trim() !== '') {
        const rawAlt = String(att.alternative_holiday_date).trim();
        if (!isValidIsoDateString(rawAlt) || rawAlt === fDate) {
          hasInvalidRawDate = true;
          rawInvalidValue = rawAlt;
        } else {
          datesSet.add(rawAlt);
          sources.add('attendance_record');
          registerReserve(rawAlt, fDate);
        }
      }
    }

    candidateSubByFestivalDate.set(fDate, {
      dates: Array.from(datesSet).sort(),
      sources,
      linkedEventStatuses,
      hasSec104Link,
      hasInvalidRawDate,
      rawInvalidValue,
    });
  }

  const records: FestivalHolidayDutyRecord[] = [];
  const ambiguousOtOnlyDates: string[] = [];
  const conflictingAttendanceDates: string[] = [];
  const suppressedLegacyHolidayDutyDates: string[] = [];

  let qualifiedDutyDays = 0;
  let substituteHolidaysLinkedCount = 0;
  let substituteHolidaysTakenCount = 0;
  let substituteHolidaysPendingCount = 0;
  let festivalCompensationStatutoryConfirmed = 0;
  let festivalCompensationManualConfirmed = 0;
  let festivalCompensationPendingDays = 0;

  const sortedDates = Array.from(festivalByDate.keys()).sort();

  for (const fDate of sortedDates) {
    const { event, count: duplicateEventCount } = festivalByDate.get(fDate)!;
    const att = attByDate.get(fDate);
    const ot = otByDate.get(fDate);
    const rowWarnings: FestivalHolidayWarningCode[] = [];

    if (duplicateEventCount > 1) {
      rowWarnings.push('duplicate_festival_event_deduplicated');
    }
    if ((attendanceCountByDate.get(fDate) ?? 0) > 1) {
      rowWarnings.push('duplicate_attendance_deduplicated');
      warningsSet.add('duplicate_attendance_deduplicated');
    }

    const statuses = attendanceStatusesByDate.get(fDate);
    const attendanceConflict = Boolean(
      statuses && statuses.has('absent') && statuses.size > 1
    );
    if (attendanceConflict) {
      rowWarnings.push('conflicting_attendance_on_festival_date');
      warningsSet.add('conflicting_attendance_on_festival_date');
    }

    // Contradictory attendance (e.g., absent + present / holiday_duty / friday_duty) must always
    // halt qualification deterministically regardless of input row ordering.
    // All source records remain preserved untouched; never silently rewrite or suppress legacy pay.
    let dutyStatus: FestivalHolidayDutyStatus;
    if (attendanceConflict) {
      dutyStatus = 'conflicting_attendance_needs_review';
      conflictingAttendanceDates.push(fDate);
    } else if (!att) {
      if (ot && ot.hours > 0) {
        dutyStatus = 'ambiguous_ot_only_needs_review';
        ambiguousOtOnlyDates.push(fDate);
        rowWarnings.push('festival_ot_only_needs_review');
        warningsSet.add('festival_ot_only_needs_review');
      } else {
        dutyStatus = 'not_worked';
      }
    } else if (att.status === 'absent') {
      dutyStatus = 'absent_not_qualifying';
    } else if (att.is_holiday_adjustment) {
      dutyStatus = 'holiday_adjustment_excluded';
    } else {
      dutyStatus = 'qualified_duty';
    }

    if (dutyStatus !== 'qualified_duty') {
      records.push({
        date: fDate,
        festivalEvent: event,
        duplicateEventCount,
        attendanceConflict,
        dutyStatus,
        substituteHoliday: {
          status: 'not_applicable',
          linkedDate: null,
          source: 'none',
          candidateDates: [],
        },
        compensation: {
          status: 'not_applicable',
          precedingMonthYear: precedingMonth,
          confirmedAmount: 0,
          statutoryTwoDayAmount: 0,
          manualConfirmedAmount: 0,
          dailyAverageWage: null,
          numeratorFullTimeWages: null,
          numeratorDearnessAllowance: null,
          numeratorAdhocInterimWage: null,
          numeratorFoodGrainCashEquivalent: null,
          numeratorTotal: null,
          denominatorActualWorkedDays: null,
          excludedComponents: [],
          missingInputs: [],
          source: 'not_applicable',
          legalSection: 'BLA Sec. 118(3)',
        },
        hasLegacyOneDayBonusSuppressed: false,
        warnings: rowWarnings,
      });
      continue;
    }

    qualifiedDutyDays += 1;

    // Resolve single substitute holiday link
    const cand = candidateSubByFestivalDate.get(fDate)!;
    if (cand.hasSec104Link) {
      rowWarnings.push('distinct_sec104_not_counted');
      warningsSet.add('distinct_sec104_not_counted');
    }

    let substituteHoliday: FestivalSubstituteHolidayLink;
    if (cand.hasInvalidRawDate && cand.dates.length === 0) {
      rowWarnings.push('invalid_substitute_holiday_date');
      warningsSet.add('invalid_substitute_holiday_date');
      substituteHolidaysPendingCount += 1;
      substituteHoliday = {
        status: 'invalid_date',
        linkedDate: null,
        source: 'none',
        candidateDates: cand.rawInvalidValue ? [cand.rawInvalidValue] : [],
      };
    } else if (cand.dates.length > 1) {
      rowWarnings.push('conflicting_substitute_holiday_links');
      warningsSet.add('conflicting_substitute_holiday_links');
      substituteHolidaysPendingCount += 1;
      substituteHoliday = {
        status: 'duplicate_conflict',
        linkedDate: null,
        source: 'conflict',
        candidateDates: cand.dates,
      };
    } else if (cand.dates.length === 1) {
      const subDate = cand.dates[0];
      const owners = reservedSubstituteDateOwners.get(subDate);
      if (owners && owners.size > 1) {
        rowWarnings.push('duplicate_substitute_holiday_link');
        warningsSet.add('duplicate_substitute_holiday_link');
        substituteHolidaysPendingCount += 1;
        substituteHoliday = {
          status: 'duplicate_conflict',
          linkedDate: subDate,
          source: cand.sources.has('holiday_event') ? 'holiday_event' : 'attendance_record',
          candidateDates: [subDate],
        };
      } else {
        const linkedEventStatus = cand.linkedEventStatuses.get(subDate);
        const explicitlyTaken =
          linkedEventStatus === 'taken' || att?.alternative_holiday_status === 'taken';
        const subStatus: FestivalSubstituteHolidayStatus = explicitlyTaken
          ? 'taken'
          : subDate > todayIso
            ? 'scheduled'
            : 'pending_confirmation';

        substituteHolidaysLinkedCount += 1;
        if (subStatus === 'taken') {
          substituteHolidaysTakenCount += 1;
        } else {
          substituteHolidaysPendingCount += 1;
        }

        substituteHoliday = {
          status: subStatus,
          linkedDate: subDate,
          source: cand.sources.has('holiday_event') ? 'holiday_event' : 'attendance_record',
          candidateDates: [subDate],
        };
      }
    } else {
      rowWarnings.push('substitute_holiday_pending');
      warningsSet.add('substitute_holiday_pending');
      substituteHolidaysPendingCount += 1;
      substituteHoliday = {
        status: 'pending_missing',
        linkedDate: null,
        source: 'none',
        candidateDates: [],
      };
    }

    // Resolve 2-day compensatory wages per Sec. 119(1)
    const explicitInput = precedingMonthInputsByDate?.[fDate] ?? null;
    const compensation = resolveSec119TwoDayCompensatoryWage({
      festivalDate: fDate,
      input: explicitInput,
      precedingMonthHasPaySlipConflict: precedingMonthHasConflict,
    });

    if (
      explicitInput &&
      explicitInput.foodGrainApplicable !== true &&
      toNonNegativeFinite(explicitInput.foodGrainCashEquivalent) > 0
    ) {
      rowWarnings.push('food_grain_not_verified_excluded');
      warningsSet.add('food_grain_not_verified_excluded');
    }

    if (precedingMonthHasConflict) {
      rowWarnings.push('conflicting_preceding_month_payslip');
      warningsSet.add('conflicting_preceding_month_payslip');
    }

    let hasLegacyOneDayBonusSuppressed = false;
    if (compensation.status === 'verified_statutory') {
      festivalCompensationStatutoryConfirmed = roundCurrency(
        festivalCompensationStatutoryConfirmed + compensation.statutoryTwoDayAmount
      );
      hasLegacyOneDayBonusSuppressed = true;
      suppressedLegacyHolidayDutyDates.push(fDate);
    } else if (compensation.status === 'manual_company_confirmed') {
      festivalCompensationManualConfirmed = roundCurrency(
        festivalCompensationManualConfirmed + compensation.manualConfirmedAmount
      );
      hasLegacyOneDayBonusSuppressed = true;
      suppressedLegacyHolidayDutyDates.push(fDate);
    } else {
      festivalCompensationPendingDays += 1;
      rowWarnings.push('missing_sec119_wage_basis');
      warningsSet.add('missing_sec119_wage_basis');
    }

    records.push({
      date: fDate,
      festivalEvent: event,
      duplicateEventCount,
      attendanceConflict,
      dutyStatus,
      substituteHoliday,
      compensation,
      hasLegacyOneDayBonusSuppressed,
      warnings: rowWarnings,
    });
  }

  const festivalCompensationConfirmed = roundCurrency(
    festivalCompensationStatutoryConfirmed + festivalCompensationManualConfirmed
  );

  return {
    monthYear,
    records,
    qualifiedDutyDays,
    substituteHolidaysLinkedCount,
    substituteHolidaysTakenCount,
    substituteHolidaysPendingCount,
    festivalCompensationStatutoryConfirmed,
    festivalCompensationManualConfirmed,
    festivalCompensationConfirmed,
    festivalCompensationPendingDays,
    ambiguousOtOnlyDates: Array.from(new Set(ambiguousOtOnlyDates)).sort(),
    conflictingAttendanceDates: Array.from(new Set(conflictingAttendanceDates)).sort(),
    suppressedLegacyHolidayDutyDates: Array.from(new Set(suppressedLegacyHolidayDutyDates)).sort(),
    warnings: Array.from(warningsSet),
  };
}
