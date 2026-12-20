import type {
  AlternativeHolidayStatus,
  AttendanceRecord,
  HolidayEvent,
  HolidayEventType,
  LeaveRequest,
  OvertimeRecord,
  WorkplaceSettingsVersion,
} from '../types/rmg';
import {
  countInclusiveDays,
  getTodayIsoDate,
  isFridayIsoDate,
  parseIsoDateParts,
} from './dateHelpers';
import { resolveWeeklyOffDayForDate } from './workplaceSettingsResolver';

export const STANDARD_NORMAL_SHIFT_HOURS = 8;
export const DEFAULT_GENERAL_DUTY_BREAK_MINUTES = 60;

/**
 * Legal verification status for working-time rules under Bangladesh Labour Act, 2006
 * and 2025/2026 amendments (Ordinance No. 65 of 2025 / Act No. 43 of 2026).
 *
 * IMPORTANT: Official primary Gazette PDF text for Section 105 spread-over and
 * 2025/2026 amendment deltas could not be directly verified verbatim here.
 * Conflicting summaries exist (10h excluding intervals vs 10h inclusive vs 11h inclusive).
 * Therefore, Section 105 spread-over MUST NOT be treated or enforced as 11 hours.
 */
export const SECTION_105_SPREAD_OVER_LEGAL_STATUS = 'UNVERIFIED' as const;

export const WORKING_TIME_LEGAL_METADATA = {
  section100DailyNormalHours: {
    value: 8,
    maxWithOvertime: 10,
    source: 'Bangladesh Labour Act, 2006 Sec. 100 (bdlaws.minlaw.gov.bd)',
    verificationStatus: 'SECONDARY_SNIPPET_CHECKED' as const,
  },
  section101RestInterval: {
    source: 'Bangladesh Labour Act, 2006 Sec. 101 (bdlaws.minlaw.gov.bd)',
    verificationStatus: 'SECONDARY_SNIPPET_CHECKED' as const,
  },
  section102WeeklyHours: {
    normalWeeklyHours: 48,
    maxSingleWeekHours: 60,
    yearlyAverageMaxWeeklyHours: 56,
    source: 'Bangladesh Labour Act, 2006 Sec. 102 (bdlaws.minlaw.gov.bd)',
    verificationStatus: 'SECONDARY_SNIPPET_CHECKED' as const,
  },
  section103WeeklyHoliday: {
    source: 'Bangladesh Labour Act, 2006 Sec. 103 (bdlaws.minlaw.gov.bd)',
    verificationStatus: 'SECONDARY_SNIPPET_CHECKED' as const,
  },
  section104CompensatoryHoliday: {
    source: 'Bangladesh Labour Act, 2006 Sec. 104 (2025/2026 amendment wording pending PDF)',
    verificationStatus: 'UNVERIFIED' as const,
  },
  section105SpreadOver: {
    enforcedHours: null as number | null,
    status: SECTION_105_SPREAD_OVER_LEGAL_STATUS,
    note: 'Conflicting references found (10h excl. intervals vs 10h incl. vs 11h incl.); NOT enforced as 11 hours.',
  },
  section106NightShift: {
    source: 'Bangladesh Labour Act, 2006 Sec. 106 (bdlaws.minlaw.gov.bd)',
    verificationStatus: 'SECONDARY_SNIPPET_CHECKED' as const,
  },
} as const;

export interface TimeRangeResult {
  hours: number;
  rawMinutes: number;
  netMinutes: number;
  spansMidnight: boolean;
  isValid: boolean;
}

export interface GeneralDutyTimeRangeResult {
  totalSpanHours: number;
  breakHours: number;
  regularShiftHours: number;
  otHours: number;
  spansMidnight: boolean;
  endsAfter8Pm: boolean;
  endsAfterMidnight: boolean;
  isValid: boolean;
}

export interface AlternativeHolidayLink {
  workDate: string;
  holidayDate: string;
  status: AlternativeHolidayStatus;
  reason: string;
  sourceRecord: AttendanceRecord;
}

export type GeneralDutyValidationError =
  | 'missing_alternative_holiday'
  | 'invalid_alternative_holiday'
  | 'same_date_not_allowed';

export interface GeneralDutyValidationResult {
  valid: boolean;
  errors: GeneralDutyValidationError[];
  holidayConflictWith?: AttendanceRecord | null;
  existingWorkAttendance?: AttendanceRecord | null;
  existingWorkOvertime?: OvertimeRecord | null;
  requiresTypeSwitchConfirmation: boolean;
}

export type DayDutyClassification =
  | 'normal_workday'
  | 'general_duty'
  | 'weekday_ot_only'
  | 'weekly_off_overtime_duty'
  | 'holiday_duty'
  | 'legacy_friday_duty'
  | 'holiday_adjustment'
  | 'weekly_off_rest'
  | 'absent'
  | 'unknown_needs_review';

export type DayClassificationReason =
  | 'explicit_general_duty'
  | 'legacy_friday_with_alt_holiday'
  | 'explicit_weekly_off_overtime_duty'
  | 'explicit_holiday_duty'
  | 'legacy_friday_duty_preserved'
  | 'holiday_adjustment_flag'
  | 'normal_present_day'
  | 'weekday_ot_without_attendance'
  | 'ambiguous_weekly_off_ot_missing_duty_type'
  | 'ambiguous_weekly_off_present_missing_duty_type'
  | 'ambiguous_holiday_present_missing_duty_type'
  | 'general_duty_ot_without_attendance'
  | 'overtime_duty_on_non_weekly_off_date'
  | 'absent_with_positive_overtime'
  | 'explicit_absent'
  | 'unlogged_weekly_off'
  | 'no_record';

export type CompensatoryHolidayEvidenceStatus =
  | 'taken'
  | 'scheduled'
  | 'pending_confirmation'
  | 'not_applicable';

export type HolidayPrecedenceKind =
  | HolidayEventType
  | 'weekly_off'
  | 'none';

export interface HolidayPrecedenceResult {
  date: string;
  primaryType: HolidayPrecedenceKind;
  primaryEvent: HolidayEvent | null;
  allActiveEvents: HolidayEvent[];
  isWeeklyOff: boolean;
  isNonWorkingDay: boolean;
  hasOverlap: boolean;
  compensatoryStatus: CompensatoryHolidayEvidenceStatus;
}

export interface DayDutyClassificationResult {
  date: string;
  classification: DayDutyClassification;
  reason: DayClassificationReason;
  needsReview: boolean;
  isWeeklyOff: boolean;
  isOrdinaryWeekdayOtOnly: boolean;
  isWeeklyOffOtOnly: boolean;
  holidayPrecedence: HolidayPrecedenceResult;
}

export type WorkingHoursSufficiencyStatus =
  | 'complete'
  | 'partial'
  | 'insufficient_data';

export type WorkingHoursInsufficientReason =
  | 'no_worked_days_in_range'
  | 'missing_normal_shift_hours'
  | 'missing_break_duration'
  | 'missing_time_range_evidence'
  | 'incomplete_week_coverage'
  | 'insufficient_weeks_for_annual_average';

export interface DailyWorkingHoursRecord {
  date: string;
  classification: DayDutyClassification;
  normalHours: number | null;
  overtimeHours: number;
  breakMinutes: number | null;
  totalWorkingHours: number | null;
  hasCompleteData: boolean;
  missingFields: Array<'normal_hours' | 'break_minutes'>;
}

export interface WeeklyWorkingHoursSummary {
  weekStart: string;
  weekEnd: string;
  workedDays: number;
  completeDays: number;
  incompleteDays: number;
  totalNormalHours: number | null;
  totalOvertimeHours: number;
  totalBreakMinutes: number | null;
  totalWorkingHours: number | null;
  status: WorkingHoursSufficiencyStatus;
  insufficientReasons: WorkingHoursInsufficientReason[];
}

export interface WorkingHoursEvaluationResult {
  startDate: string;
  endDate: string;
  status: WorkingHoursSufficiencyStatus;
  workedDays: number;
  completeDays: number;
  incompleteDays: number;
  totalNormalHours: number | null;
  totalOvertimeHours: number;
  totalBreakMinutes: number | null;
  totalWorkingHours: number | null;
  averageWeeklyHours: number | null;
  annualAverageWeeklyHours: number | null;
  weeksCount: number;
  completeWeeksCount: number;
  insufficientReasons: WorkingHoursInsufficientReason[];
  dailyRecords: DailyWorkingHoursRecord[];
  weeklySummaries: WeeklyWorkingHoursSummary[];
  legalReferenceStatus: {
    section105SpreadOver: typeof SECTION_105_SPREAD_OVER_LEGAL_STATUS;
    note: string;
  };
}

/**
 * Deterministic holiday precedence order (highest to lowest).
 * Ensures overlapping events on the same calendar date resolve to a single primary type
 * and never double-count the same date.
 */
export const HOLIDAY_EVENT_PRECEDENCE_ORDER: readonly HolidayEventType[] = [
  'compensatory_weekly_holiday',
  'alternative_holiday',
  'government_holiday',
  'festival_holiday',
  'factory_declared_holiday',
  'weekly_off_override',
] as const;

export function roundHours(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function isValidIsoDateString(value: string | null | undefined): value is string {
  if (!value || typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  const parts = parseIsoDateParts(trimmed);
  if (!parts) return false;
  const check = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  return (
    check.getUTCFullYear() === parts.year &&
    check.getUTCMonth() + 1 === parts.month &&
    check.getUTCDate() === parts.day
  );
}

function parseComparableTimestampLocal(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) ? ms : null;
}

function stableSerializeLocal(record: unknown): string {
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
 * Local deterministic, array-order-independent selector matching `salaryCore.selectAuthoritativeRecord`
 * (kept local to avoid circular dependency between `fridayDutyEngine`, `leaveHolidayEngine`, and `salaryCore`).
 */
function pickAuthoritativeByDate<
  T extends { id?: string; date?: string; created_at?: string; updated_at?: string },
>(records: T[]): Map<string, T> {
  const map = new Map<string, T>();
  for (const row of records) {
    if (!row?.date) continue;
    const existing = map.get(row.date);
    if (!existing) {
      map.set(row.date, row);
      continue;
    }
    const updA = parseComparableTimestampLocal(existing.updated_at);
    const updB = parseComparableTimestampLocal(row.updated_at);
    if (updA !== null || updB !== null) {
      if (updA === null) {
        map.set(row.date, row);
        continue;
      }
      if (updB === null) continue;
      if (updA !== updB) {
        map.set(row.date, updB > updA ? row : existing);
        continue;
      }
    }
    const crA = parseComparableTimestampLocal(existing.created_at);
    const crB = parseComparableTimestampLocal(row.created_at);
    if (crA !== null || crB !== null) {
      if (crA === null) {
        map.set(row.date, row);
        continue;
      }
      if (crB === null) continue;
      if (crA !== crB) {
        map.set(row.date, crB > crA ? row : existing);
        continue;
      }
    }
    const idA = typeof existing.id === 'string' ? existing.id.trim() : '';
    const idB = typeof row.id === 'string' ? row.id.trim() : '';
    if (idA !== idB) {
      map.set(row.date, idB > idA ? row : existing);
      continue;
    }
    map.set(
      row.date,
      stableSerializeLocal(row) >= stableSerializeLocal(existing) ? row : existing
    );
  }
  return map;
}

/**
 * Checks whether a date is a factory weekly off (Friday by default in Bangladesh RMG).
 */
export function isWeeklyOffDate(isoDate: string, weeklyOffWeekday: number = 5): boolean {
  if (weeklyOffWeekday === 5) return isFridayIsoDate(isoDate);
  const parts = parseIsoDateParts(isoDate);
  if (!parts) return false;
  const safeDay =
    Number.isInteger(weeklyOffWeekday) && weeklyOffWeekday >= 0 && weeklyOffWeekday <= 6
      ? weeklyOffWeekday
      : 5;
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay() === safeDay;
}

/**
 * Resolves deterministic precedence across overlapping holiday events and weekly off on a single date.
 * Never silently marks a compensatory/alternative holiday as 'taken' without explicit `status === 'taken'`.
 */
export function resolveDayHolidayPrecedence(params: {
  date: string;
  holidayEvents?: HolidayEvent[];
  weeklyOffDay?: number;
  todayIso?: string;
}): HolidayPrecedenceResult {
  const {
    date,
    holidayEvents = [],
    weeklyOffDay = 5,
    todayIso = getTodayIsoDate(),
  } = params;

  const isWeeklyOff = isWeeklyOffDate(date, weeklyOffDay);
  const allActiveEvents = holidayEvents.filter(
    (h) => h.date === date && h.status !== 'cancelled'
  );

  let primaryEvent: HolidayEvent | null = null;
  let primaryType: HolidayPrecedenceKind = isWeeklyOff ? 'weekly_off' : 'none';

  for (const eventType of HOLIDAY_EVENT_PRECEDENCE_ORDER) {
    const matched = allActiveEvents.find((h) => h.event_type === eventType);
    if (matched) {
      primaryEvent = matched;
      primaryType = eventType;
      break;
    }
  }

  let compensatoryStatus: CompensatoryHolidayEvidenceStatus = 'not_applicable';
  const compEvent = allActiveEvents.find(
    (h) =>
      h.event_type === 'compensatory_weekly_holiday' ||
      h.event_type === 'alternative_holiday'
  );
  if (compEvent) {
    if (compEvent.status === 'taken') {
      compensatoryStatus = 'taken';
    } else if (compEvent.date > todayIso) {
      compensatoryStatus = 'scheduled';
    } else {
      compensatoryStatus = 'pending_confirmation';
    }
  }

  const distinctKinds = new Set<string>(allActiveEvents.map((h) => h.event_type));
  if (isWeeklyOff) distinctKinds.add('weekly_off');

  return {
    date,
    primaryType,
    primaryEvent,
    allActiveEvents,
    isWeeklyOff,
    isNonWorkingDay: isWeeklyOff || allActiveEvents.length > 0,
    hasOverlap: distinctKinds.size > 1,
    compensatoryStatus,
  };
}

/**
 * Determines whether Step 1 should expand directly into the Friday duty classification
 * choices (General Duty / Overtime Duty) or show the Weekly Off entry card first.
 */
export function resolveInitialFridayMenuExpanded(params: {
  isoDate: string;
  entrySource?: 'calendar' | 'daily_log';
  existingAttendance?: AttendanceRecord | null;
  existingOvertime?: OvertimeRecord | null;
  weeklyOffWeekday?: number;
}): boolean {
  const weeklyOffDay = params.weeklyOffWeekday ?? 5;
  if (!isWeeklyOffDate(params.isoDate, weeklyOffDay)) return false;
  if (params.entrySource === 'calendar') return true;
  if (isGeneralDutyRecord(params.existingAttendance)) return true;
  if (isOvertimeOnlyDutyRecord(params.existingOvertime, params.existingAttendance, weeklyOffDay)) {
    return true;
  }
  if (params.existingAttendance?.status === 'friday_duty') return true;
  return false;
}

/**
 * True when an AttendanceRecord represents a Friday General Duty
 * (either explicitly marked duty_type === 'general_duty' OR has an alternative_holiday_date link).
 * Legacy `status: 'friday_duty'` records without `duty_type` / `alternative_holiday_date` return false
 * so historical calculations stay 100% preserved.
 */
export function isGeneralDutyRecord(att?: AttendanceRecord | null): boolean {
  if (!att) return false;
  if (att.status === 'absent') return false;
  if (att.duty_type === 'general_duty') return true;
  if (att.status === 'friday_duty' && isValidIsoDateString(att.alternative_holiday_date)) {
    return true;
  }
  return false;
}

/**
 * True when an AttendanceRecord is a legacy/unlinked Friday duty or Govt Holiday duty
 * (eligible for legacy extra Basic/30 day share when not marked as holiday adjustment).
 */
export function isExtraWageHolidayDutyRecord(att?: AttendanceRecord | null): boolean {
  if (!att) return false;
  if (att.is_holiday_adjustment) return false;
  if (isGeneralDutyRecord(att)) return false;
  return att.status === 'friday_duty' || att.status === 'holiday_duty';
}

/**
 * True ONLY when a day's OvertimeRecord explicitly represents Weekly-Off Overtime-Only Duty:
 * 1. No attendance record exists on that date (neither non-absent nor conflicting `absent`).
 * 2. `ot.duty_type === 'overtime_duty'`.
 * 3. `ot.date` is a valid ISO date matching the configured `weeklyOffDay` (default: 5 = Friday).
 *
 * CRITICAL (Phase 4.2.1):
 * - `duty_type === 'overtime_duty'` on a normal weekday returns `false` (flagged `unknown_needs_review`).
 * - `absent` attendance combined with positive OT returns `false` (flagged `unknown_needs_review`).
 */
export function isOvertimeOnlyDutyRecord(
  ot?: OvertimeRecord | null,
  att?: AttendanceRecord | null,
  weeklyOffDay: number = 5
): boolean {
  if (!ot) return false;
  if (att) return false;
  if (ot.duty_type !== 'overtime_duty') return false;
  if (!isValidIsoDateString(ot.date)) return false;
  return isWeeklyOffDate(ot.date, weeklyOffDay);
}

/**
 * True when an OvertimeRecord exists with no non-absent attendance record (covers
 * explicit weekly-off OT-only, ordinary weekday OT-only, and ambiguous OT-only entries).
 */
export function isAttendanceLessOvertimeRecord(
  ot?: OvertimeRecord | null,
  att?: AttendanceRecord | null
): boolean {
  if (!ot || ot.hours <= 0) return false;
  return !att || att.status === 'absent';
}

/**
 * Single authoritative deterministic day-duty classifier across salary, history,
 * reports, calendar, and settlement.
 * Never silently reclassifies ambiguous records as general duty or Friday overtime.
 */
export function classifyDayDuty(params: {
  date: string;
  attendance?: AttendanceRecord | null;
  overtime?: OvertimeRecord | null;
  holidayEvents?: HolidayEvent[];
  weeklyOffDay?: number;
  todayIso?: string;
}): DayDutyClassificationResult {
  const {
    date,
    attendance = null,
    overtime = null,
    holidayEvents = [],
    weeklyOffDay = 5,
    todayIso = getTodayIsoDate(),
  } = params;

  const holidayPrecedence = resolveDayHolidayPrecedence({
    date,
    holidayEvents,
    weeklyOffDay,
    todayIso,
  });
  const isWeeklyOff = holidayPrecedence.isWeeklyOff;
  const hasPositiveOt = Boolean(overtime && overtime.hours > 0);

  // 1. Attendance-present records (explicit classifications preserved)
  if (attendance) {
    if (attendance.status === 'absent') {
      if (hasPositiveOt) {
        return {
          date,
          classification: 'unknown_needs_review',
          reason: 'absent_with_positive_overtime',
          needsReview: true,
          isWeeklyOff,
          isOrdinaryWeekdayOtOnly: false,
          isWeeklyOffOtOnly: false,
          holidayPrecedence,
        };
      }
      if (overtime?.duty_type === 'overtime_duty' && !isWeeklyOff) {
        return {
          date,
          classification: 'unknown_needs_review',
          reason: 'overtime_duty_on_non_weekly_off_date',
          needsReview: true,
          isWeeklyOff,
          isOrdinaryWeekdayOtOnly: false,
          isWeeklyOffOtOnly: false,
          holidayPrecedence,
        };
      }
      return {
        date,
        classification: 'absent',
        reason: 'explicit_absent',
        needsReview: false,
        isWeeklyOff,
        isOrdinaryWeekdayOtOnly: false,
        isWeeklyOffOtOnly: false,
        holidayPrecedence,
      };
    }

    if (attendance.is_holiday_adjustment) {
      return {
        date,
        classification: 'holiday_adjustment',
        reason: 'holiday_adjustment_flag',
        needsReview: false,
        isWeeklyOff,
        isOrdinaryWeekdayOtOnly: false,
        isWeeklyOffOtOnly: false,
        holidayPrecedence,
      };
    }

    if (isGeneralDutyRecord(attendance)) {
      return {
        date,
        classification: 'general_duty',
        reason:
          attendance.duty_type === 'general_duty'
            ? 'explicit_general_duty'
            : 'legacy_friday_with_alt_holiday',
        needsReview: false,
        isWeeklyOff,
        isOrdinaryWeekdayOtOnly: false,
        isWeeklyOffOtOnly: false,
        holidayPrecedence,
      };
    }

    if (attendance.status === 'holiday_duty') {
      return {
        date,
        classification: 'holiday_duty',
        reason: 'explicit_holiday_duty',
        needsReview: false,
        isWeeklyOff,
        isOrdinaryWeekdayOtOnly: false,
        isWeeklyOffOtOnly: false,
        holidayPrecedence,
      };
    }

    if (attendance.status === 'friday_duty') {
      return {
        date,
        classification: 'legacy_friday_duty',
        reason: 'legacy_friday_duty_preserved',
        needsReview: false,
        isWeeklyOff,
        isOrdinaryWeekdayOtOnly: false,
        isWeeklyOffOtOnly: false,
        holidayPrecedence,
      };
    }

    // Plain `status: 'present'` without explicit general_duty / alt holiday link
    if (isWeeklyOff) {
      return {
        date,
        classification: 'unknown_needs_review',
        reason: 'ambiguous_weekly_off_present_missing_duty_type',
        needsReview: true,
        isWeeklyOff,
        isOrdinaryWeekdayOtOnly: false,
        isWeeklyOffOtOnly: false,
        holidayPrecedence,
      };
    }

    if (holidayPrecedence.allActiveEvents.length > 0) {
      return {
        date,
        classification: 'unknown_needs_review',
        reason: 'ambiguous_holiday_present_missing_duty_type',
        needsReview: true,
        isWeeklyOff,
        isOrdinaryWeekdayOtOnly: false,
        isWeeklyOffOtOnly: false,
        holidayPrecedence,
      };
    }

    return {
      date,
      classification: 'normal_workday',
      reason: 'normal_present_day',
      needsReview: false,
      isWeeklyOff,
      isOrdinaryWeekdayOtOnly: false,
      isWeeklyOffOtOnly: false,
      holidayPrecedence,
    };
  }

  // 2. Attendance-less OT records
  if (overtime) {
    if (overtime.duty_type === 'overtime_duty') {
      if (!isWeeklyOff) {
        return {
          date,
          classification: 'unknown_needs_review',
          reason: 'overtime_duty_on_non_weekly_off_date',
          needsReview: true,
          isWeeklyOff,
          isOrdinaryWeekdayOtOnly: false,
          isWeeklyOffOtOnly: false,
          holidayPrecedence,
        };
      }
      return {
        date,
        classification: 'weekly_off_overtime_duty',
        reason: 'explicit_weekly_off_overtime_duty',
        needsReview: false,
        isWeeklyOff,
        isOrdinaryWeekdayOtOnly: false,
        isWeeklyOffOtOnly: true,
        holidayPrecedence,
      };
    }

    if (overtime.duty_type === 'general_duty_ot') {
      return {
        date,
        classification: 'unknown_needs_review',
        reason: 'general_duty_ot_without_attendance',
        needsReview: true,
        isWeeklyOff,
        isOrdinaryWeekdayOtOnly: false,
        isWeeklyOffOtOnly: false,
        holidayPrecedence,
      };
    }

    // Attendance-less OT on a weekly-off day without explicit duty_type is AMBIGUOUS!
    if (isWeeklyOff) {
      return {
        date,
        classification: 'unknown_needs_review',
        reason: 'ambiguous_weekly_off_ot_missing_duty_type',
        needsReview: true,
        isWeeklyOff,
        isOrdinaryWeekdayOtOnly: false,
        isWeeklyOffOtOnly: false,
        holidayPrecedence,
      };
    }

    // Attendance-less OT on a regular weekday with 'regular_ot' or unspecified duty_type stays ordinary OT!
    if (hasPositiveOt) {
      return {
        date,
        classification: 'weekday_ot_only',
        reason: 'weekday_ot_without_attendance',
        needsReview: false,
        isWeeklyOff,
        isOrdinaryWeekdayOtOnly: true,
        isWeeklyOffOtOnly: false,
        holidayPrecedence,
      };
    }
  }

  // 3. No attendance or OT record
  if (isWeeklyOff) {
    return {
      date,
      classification: 'weekly_off_rest',
      reason: 'unlogged_weekly_off',
      needsReview: false,
      isWeeklyOff,
      isOrdinaryWeekdayOtOnly: false,
      isWeeklyOffOtOnly: false,
      holidayPrecedence,
    };
  }

  return {
    date,
    classification: 'unknown_needs_review',
    reason: 'no_record',
    needsReview: false,
    isWeeklyOff,
    isOrdinaryWeekdayOtOnly: false,
    isWeeklyOffOtOnly: false,
    holidayPrecedence,
  };
}

export function parseHHMMToMinutes(timeStr: string | null | undefined): number | null {
  if (!timeStr || typeof timeStr !== 'string') return null;
  const match = /^(\d{2}):(\d{2})$/.exec(timeStr.trim());
  if (!match) return null;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return null;
  }
  return hh * 60 + mm;
}

/**
 * Calculates elapsed work hours from Start Time to End Time minus optional break (minutes).
 * Supports overnight shifts where endTime is earlier on the clock than startTime (e.g. 22:00 -> 02:00 = 4h).
 */
export function calculateTimeRangeDuration(params: {
  startTime: string;
  endTime: string;
  breakMinutes?: number;
}): TimeRangeResult {
  const startMin = parseHHMMToMinutes(params.startTime);
  const endMinRaw = parseHHMMToMinutes(params.endTime);

  if (startMin === null || endMinRaw === null) {
    return {
      hours: 0,
      rawMinutes: 0,
      netMinutes: 0,
      spansMidnight: false,
      isValid: false,
    };
  }

  let endMin = endMinRaw;
  let spansMidnight = false;
  if (endMin < startMin) {
    endMin += 24 * 60;
    spansMidnight = true;
  }

  const rawMinutes = endMin - startMin;
  const safeBreak = Math.max(0, Math.min(rawMinutes, Math.round(Number(params.breakMinutes) || 0)));
  const netMinutes = Math.max(0, rawMinutes - safeBreak);
  const hours = Math.min(16, roundHours(netMinutes / 60));

  return {
    hours,
    rawMinutes,
    netMinutes,
    spansMidnight,
    isValid: true,
  };
}

/**
 * Calculates additional overtime hours on a General Duty shift from full-shift Start/End Time.
 * Example: 08:00 - 22:00 (14h span) with 60m break and 8h regular shift = 5.0h OT (matches 17:00 -> 22:00).
 * With 0m break = 6.0h OT.
 */
export function calculateGeneralDutyOtFromTimeRange(params: {
  startTime: string;
  endTime: string;
  breakMinutes?: number;
  regularShiftHours?: number;
}): GeneralDutyTimeRangeResult {
  const startMin = parseHHMMToMinutes(params.startTime);
  const endMinRaw = parseHHMMToMinutes(params.endTime);

  if (startMin === null || endMinRaw === null) {
    return {
      totalSpanHours: 0,
      breakHours: 0,
      regularShiftHours: STANDARD_NORMAL_SHIFT_HOURS,
      otHours: 0,
      spansMidnight: false,
      endsAfter8Pm: false,
      endsAfterMidnight: false,
      isValid: false,
    };
  }

  let endMin = endMinRaw;
  let spansMidnight = false;
  if (endMin < startMin) {
    endMin += 24 * 60;
    spansMidnight = true;
  }

  const rawMinutes = endMin - startMin;
  const safeBreakMin = Math.max(0, Math.min(rawMinutes, Math.round(Number(params.breakMinutes) || 0)));
  const regularHours =
    typeof params.regularShiftHours === 'number' &&
    Number.isFinite(params.regularShiftHours) &&
    params.regularShiftHours > 0
      ? params.regularShiftHours
      : STANDARD_NORMAL_SHIFT_HOURS;
  const regularMinutes = Math.round(regularHours * 60);

  const workedMinutes = Math.max(0, rawMinutes - safeBreakMin);
  const otMinutes = Math.max(0, workedMinutes - regularMinutes);
  const otHours = Math.min(16, roundHours(otMinutes / 60));

  const endsAfterMidnight = spansMidnight || endMin >= 24 * 60;
  const endsAfter8Pm = endMin >= 20 * 60 || otHours >= 3;

  return {
    totalSpanHours: roundHours(rawMinutes / 60),
    breakHours: roundHours(safeBreakMin / 60),
    regularShiftHours: regularHours,
    otHours,
    spansMidnight,
    endsAfter8Pm,
    endsAfterMidnight,
    isValid: true,
  };
}

/**
 * Determines the status of a linked alternative/compensatory holiday WITHOUT silently
 * marking it as 'taken' solely because the calendar date has passed.
 *
 * - Future date -> 'scheduled'
 * - Past/current date WITH explicit confirmation (`explicitlyTaken === true`) -> 'taken'
 * - Past/current date WITHOUT explicit evidence -> 'pending_confirmation'
 */
export function resolveAlternativeHolidayStatus(
  alternativeHolidayDate: string,
  todayIso: string = getTodayIsoDate(),
  options?: {
    explicitlyTaken?: boolean;
  }
): AlternativeHolidayStatus {
  if (options?.explicitlyTaken === true) return 'taken';
  if (!isValidIsoDateString(alternativeHolidayDate)) return 'scheduled';
  if (alternativeHolidayDate > todayIso) return 'scheduled';
  return 'pending_confirmation';
}

/**
 * Builds bidirectional lookup maps between General Duty work dates and their linked Alternative Holiday dates.
 * Deduplicates attendance records deterministically before building links.
 * Never silently assumes a past alternative holiday was taken without explicit evidence.
 */
export function buildAlternativeHolidayLinks(
  attendance: AttendanceRecord[],
  todayIso: string = getTodayIsoDate(),
  options?: {
    confirmedTakenDates?: ReadonlySet<string>;
  }
): {
  links: AlternativeHolidayLink[];
  byHolidayDate: Map<string, AlternativeHolidayLink>;
  byWorkDate: Map<string, AlternativeHolidayLink>;
  scheduledCount: number;
  pendingConfirmationCount: number;
  takenCount: number;
} {
  const dedupedAtt = Array.from(pickAuthoritativeByDate(attendance).values());
  const links: AlternativeHolidayLink[] = [];
  const byHolidayDate = new Map<string, AlternativeHolidayLink>();
  const byWorkDate = new Map<string, AlternativeHolidayLink>();
  let scheduledCount = 0;
  let pendingConfirmationCount = 0;
  let takenCount = 0;

  for (const att of dedupedAtt) {
    if (!isGeneralDutyRecord(att)) continue;
    const holidayDate = att.alternative_holiday_date;
    if (!isValidIsoDateString(holidayDate)) continue;

    const explicitlyTaken = Boolean(options?.confirmedTakenDates?.has(holidayDate));
    const status = resolveAlternativeHolidayStatus(holidayDate, todayIso, {
      explicitlyTaken,
    });
    const link: AlternativeHolidayLink = {
      workDate: att.date,
      holidayDate,
      status,
      reason: att.holiday_reason?.trim() || att.note?.trim() || '',
      sourceRecord: att,
    };

    links.push(link);
    byHolidayDate.set(holidayDate, link);
    byWorkDate.set(att.date, link);

    if (status === 'scheduled') {
      scheduledCount += 1;
    } else if (status === 'taken') {
      takenCount += 1;
    } else {
      pendingConfirmationCount += 1;
    }
  }

  return {
    links,
    byHolidayDate,
    byWorkDate,
    scheduledCount,
    pendingConfirmationCount,
    takenCount,
  };
}

/**
 * Validates General Duty entry & detects duplicate work-date or alternative-holiday conflicts.
 * Uses deterministic date deduplication so in-memory duplicate records resolve consistently.
 */
export function validateGeneralDutyInput(params: {
  workDate: string;
  alternativeHolidayDate: string;
  attendance: AttendanceRecord[];
  overtime: OvertimeRecord[];
}): GeneralDutyValidationResult {
  const { workDate, alternativeHolidayDate, attendance, overtime } = params;
  const errors: GeneralDutyValidationError[] = [];

  const attByDate = pickAuthoritativeByDate(attendance);
  const otByDate = pickAuthoritativeByDate(overtime);

  const trimmedAlt = (alternativeHolidayDate ?? '').trim();
  if (!trimmedAlt) {
    errors.push('missing_alternative_holiday');
  } else if (!isValidIsoDateString(trimmedAlt)) {
    errors.push('invalid_alternative_holiday');
  } else if (trimmedAlt === workDate) {
    errors.push('same_date_not_allowed');
  }

  let holidayConflictWith: AttendanceRecord | null = null;
  if (trimmedAlt) {
    for (const a of attByDate.values()) {
      if (
        a.date !== workDate &&
        isGeneralDutyRecord(a) &&
        a.alternative_holiday_date === trimmedAlt
      ) {
        holidayConflictWith = a;
        break;
      }
    }
  }

  const existingWorkAttendance = attByDate.get(workDate) ?? null;
  const existingWorkOvertime = otByDate.get(workDate) ?? null;

  const requiresTypeSwitchConfirmation = Boolean(
    existingWorkOvertime?.duty_type === 'overtime_duty' ||
      (!existingWorkAttendance && existingWorkOvertime && existingWorkOvertime.hours > 0)
  );

  return {
    valid: errors.length === 0,
    errors,
    holidayConflictWith,
    existingWorkAttendance,
    existingWorkOvertime,
    requiresTypeSwitchConfirmation,
  };
}

/**
 * Checks whether switching to Friday Overtime Duty requires confirmation because
 * an existing attendance/general-duty record exists on that date.
 */
export function checkOvertimeDutyConflict(params: {
  workDate: string;
  attendance: AttendanceRecord[];
  overtime: OvertimeRecord[];
}): {
  existingAttendance: AttendanceRecord | null;
  existingOvertime: OvertimeRecord | null;
  hasExistingGeneralOrAttendance: boolean;
} {
  const attByDate = pickAuthoritativeByDate(params.attendance);
  const otByDate = pickAuthoritativeByDate(params.overtime);
  const existingAttendance = attByDate.get(params.workDate) ?? null;
  const existingOvertime = otByDate.get(params.workDate) ?? null;
  return {
    existingAttendance,
    existingOvertime,
    hasExistingGeneralOrAttendance: Boolean(existingAttendance),
  };
}

function shiftIsoDateByDaysLocal(isoDate: string, daysDelta: number): string | null {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) return null;
  const dt = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + daysDelta));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

function getIsoWeekStartMonday(isoDate: string): string {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) return isoDate;
  const dt = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  const day = dt.getUTCDay(); // 0=Sun..6=Sat
  const offset = day === 0 ? -6 : 1 - day;
  return shiftIsoDateByDaysLocal(isoDate, offset) ?? isoDate;
}

/**
 * Evaluates actual recorded working hours over a date range WITHOUT fabricating
 * default shift lengths (never assumes every present day = 8h) or default break durations.
 *
 * Weekly averages and annual weekly averages are returned ONLY when complete,
 * reliable source data exists for the worked days in the evaluated period.
 */
export function evaluateWorkingHoursSummary(params: {
  attendance: AttendanceRecord[];
  overtime: OvertimeRecord[];
  holidayEvents?: HolidayEvent[];
  startDate: string;
  endDate: string;
  weeklyOffDay?: number;
  workplaceSettingsVersions?: WorkplaceSettingsVersion[];
  /** Optional explicit recorded normal shift hours by ISO date (YYYY-MM-DD). */
  recordedNormalHoursByDate?: Readonly<Record<string, number>>;
  /** Optional explicit recorded break minutes by ISO date (YYYY-MM-DD). */
  recordedBreakMinutesByDate?: Readonly<Record<string, number>>;
}): WorkingHoursEvaluationResult {
  const {
    attendance,
    overtime,
    holidayEvents = [],
    startDate,
    endDate,
    weeklyOffDay = 5,
    workplaceSettingsVersions = [],
    recordedNormalHoursByDate = {},
    recordedBreakMinutesByDate = {},
  } = params;

  const legalReferenceStatus = {
    section105SpreadOver: SECTION_105_SPREAD_OVER_LEGAL_STATUS,
    note: WORKING_TIME_LEGAL_METADATA.section105SpreadOver.note,
  };

  if (
    !isValidIsoDateString(startDate) ||
    !isValidIsoDateString(endDate) ||
    startDate > endDate
  ) {
    return {
      startDate,
      endDate,
      status: 'insufficient_data',
      workedDays: 0,
      completeDays: 0,
      incompleteDays: 0,
      totalNormalHours: null,
      totalOvertimeHours: 0,
      totalBreakMinutes: null,
      totalWorkingHours: null,
      averageWeeklyHours: null,
      annualAverageWeeklyHours: null,
      weeksCount: 0,
      completeWeeksCount: 0,
      insufficientReasons: ['no_worked_days_in_range'],
      dailyRecords: [],
      weeklySummaries: [],
      legalReferenceStatus,
    };
  }

  const attByDate = pickAuthoritativeByDate(attendance);
  const otByDate = pickAuthoritativeByDate(overtime);

  const dateSet = new Set<string>();
  for (const d of attByDate.keys()) {
    if (d >= startDate && d <= endDate) dateSet.add(d);
  }
  for (const d of otByDate.keys()) {
    if (d >= startDate && d <= endDate) dateSet.add(d);
  }
  const sortedDates = Array.from(dateSet).sort();

  const dailyRecords: DailyWorkingHoursRecord[] = [];
  const overallReasons = new Set<WorkingHoursInsufficientReason>();
  const weekBuckets = new Map<string, DailyWorkingHoursRecord[]>();

  let totalOvertimeHours = 0;
  let totalNormalHoursSum = 0;
  let totalBreakMinutesSum = 0;
  let totalWorkingHoursSum = 0;
  let workedDays = 0;
  let completeDays = 0;
  let incompleteDays = 0;

  for (const date of sortedDates) {
    const att = attByDate.get(date) ?? null;
    const ot = otByDate.get(date) ?? null;
    const dateWeeklyOffDay = resolveWeeklyOffDayForDate({
      versions: workplaceSettingsVersions,
      referenceDate: date,
      defaultWeeklyOffDay: weeklyOffDay,
    });
    const dayInfo = classifyDayDuty({
      date,
      attendance: att,
      overtime: ot,
      holidayEvents,
      weeklyOffDay: dateWeeklyOffDay,
    });

    const isWorked =
      (Boolean(att) && att?.status !== 'absent' && !att?.is_holiday_adjustment) ||
      Boolean(ot && ot.hours > 0);
    if (!isWorked) continue;

    workedDays += 1;
    const otHours =
      ot && Number.isFinite(ot.hours) && ot.hours > 0
        ? Math.min(16, roundHours(ot.hours))
        : 0;
    totalOvertimeHours = roundHours(totalOvertimeHours + otHours);

    const isOtOnlyDay =
      dayInfo.classification === 'weekly_off_overtime_duty' ||
      dayInfo.classification === 'weekday_ot_only';

    const explicitNormal = recordedNormalHoursByDate[date];
    const hasExplicitNormal =
      typeof explicitNormal === 'number' &&
      Number.isFinite(explicitNormal) &&
      explicitNormal >= 0;

    let normalHours: number | null = null;
    if (isOtOnlyDay) {
      normalHours = 0;
    } else if (hasExplicitNormal) {
      normalHours = roundHours(explicitNormal);
    }

    const explicitBreak = recordedBreakMinutesByDate[date];
    const hasExplicitRecordedBreak =
      typeof explicitBreak === 'number' &&
      Number.isFinite(explicitBreak) &&
      explicitBreak >= 0;
    const hasTimeRangeBreak =
      ot?.overtime_entry_method === 'time_range' &&
      typeof ot.overtime_start_time === 'string' &&
      typeof ot.overtime_end_time === 'string' &&
      typeof ot.overtime_break_duration === 'number' &&
      Number.isFinite(ot.overtime_break_duration) &&
      ot.overtime_break_duration >= 0;

    let breakMinutes: number | null = null;
    if (hasExplicitRecordedBreak) {
      breakMinutes = Math.round(explicitBreak);
    } else if (hasTimeRangeBreak) {
      breakMinutes = Math.round(ot!.overtime_break_duration!);
    }

    const missingFields: Array<'normal_hours' | 'break_minutes'> = [];
    if (normalHours === null) {
      missingFields.push('normal_hours');
      overallReasons.add('missing_normal_shift_hours');
    }
    if (breakMinutes === null) {
      missingFields.push('break_minutes');
      overallReasons.add('missing_break_duration');
    }

    const hasCompleteData = missingFields.length === 0;
    const totalWorkingHours =
      normalHours !== null ? roundHours(normalHours + otHours) : null;

    if (hasCompleteData && normalHours !== null && breakMinutes !== null && totalWorkingHours !== null) {
      completeDays += 1;
      totalNormalHoursSum = roundHours(totalNormalHoursSum + normalHours);
      totalBreakMinutesSum += breakMinutes;
      totalWorkingHoursSum = roundHours(totalWorkingHoursSum + totalWorkingHours);
    } else {
      incompleteDays += 1;
    }

    const rec: DailyWorkingHoursRecord = {
      date,
      classification: dayInfo.classification,
      normalHours,
      overtimeHours: otHours,
      breakMinutes,
      totalWorkingHours,
      hasCompleteData,
      missingFields,
    };
    dailyRecords.push(rec);

    const weekStart = getIsoWeekStartMonday(date);
    const arr = weekBuckets.get(weekStart) ?? [];
    arr.push(rec);
    weekBuckets.set(weekStart, arr);
  }

  if (workedDays === 0) {
    overallReasons.add('no_worked_days_in_range');
  }

  const weeklySummaries: WeeklyWorkingHoursSummary[] = [];
  let completeWeeksCount = 0;
  let completeWeeksWorkingHoursSum = 0;

  for (const [weekStart, recs] of Array.from(weekBuckets.entries()).sort((a, b) =>
    a[0].localeCompare(b[0])
  )) {
    const weekEnd = shiftIsoDateByDaysLocal(weekStart, 6) ?? weekStart;
    const wComplete = recs.filter((r) => r.hasCompleteData);
    const wIncomplete = recs.length - wComplete.length;
    const wOt = roundHours(recs.reduce((s, r) => s + r.overtimeHours, 0));
    const wReasons = new Set<WorkingHoursInsufficientReason>();
    if (recs.some((r) => r.missingFields.includes('normal_hours'))) {
      wReasons.add('missing_normal_shift_hours');
    }
    if (recs.some((r) => r.missingFields.includes('break_minutes'))) {
      wReasons.add('missing_break_duration');
    }

    const wStatus: WorkingHoursSufficiencyStatus =
      wComplete.length === recs.length && recs.length > 0
        ? 'complete'
        : wComplete.length > 0
          ? 'partial'
          : 'insufficient_data';

    const wNormal =
      wStatus === 'complete'
        ? roundHours(wComplete.reduce((s, r) => s + (r.normalHours ?? 0), 0))
        : null;
    const wBreak =
      wStatus === 'complete'
        ? wComplete.reduce((s, r) => s + (r.breakMinutes ?? 0), 0)
        : null;
    const wTotal =
      wStatus === 'complete' && wNormal !== null ? roundHours(wNormal + wOt) : null;

    if (wStatus === 'complete' && wTotal !== null) {
      completeWeeksCount += 1;
      completeWeeksWorkingHoursSum = roundHours(completeWeeksWorkingHoursSum + wTotal);
    }

    weeklySummaries.push({
      weekStart,
      weekEnd,
      workedDays: recs.length,
      completeDays: wComplete.length,
      incompleteDays: wIncomplete,
      totalNormalHours: wNormal,
      totalOvertimeHours: wOt,
      totalBreakMinutes: wBreak,
      totalWorkingHours: wTotal,
      status: wStatus,
      insufficientReasons: Array.from(wReasons),
    });
  }

  let status: WorkingHoursSufficiencyStatus = 'insufficient_data';
  if (workedDays > 0 && completeDays === workedDays) {
    status = 'complete';
  } else if (completeDays > 0) {
    status = 'partial';
    overallReasons.add('incomplete_week_coverage');
  }

  const weeksCount = weeklySummaries.length;
  const averageWeeklyHours =
    status === 'complete' && completeWeeksCount > 0
      ? roundHours(completeWeeksWorkingHoursSum / completeWeeksCount)
      : null;
  const annualAverageWeeklyHours =
    status === 'complete' && completeWeeksCount >= 52
      ? roundHours(completeWeeksWorkingHoursSum / completeWeeksCount)
      : null;
  if (status === 'complete' && completeWeeksCount < 52) {
    overallReasons.add('insufficient_weeks_for_annual_average');
  }

  return {
    startDate,
    endDate,
    status,
    workedDays,
    completeDays,
    incompleteDays,
    totalNormalHours: status === 'complete' ? totalNormalHoursSum : null,
    totalOvertimeHours,
    totalBreakMinutes: status === 'complete' ? totalBreakMinutesSum : null,
    totalWorkingHours: status === 'complete' ? totalWorkingHoursSum : null,
    averageWeeklyHours,
    annualAverageWeeklyHours,
    weeksCount,
    completeWeeksCount,
    insufficientReasons: Array.from(overallReasons),
    dailyRecords,
    weeklySummaries,
    legalReferenceStatus,
  };
}

/**
 * Computes active (approved/taken/partially_taken) leave dates within a specific YYYY-MM month
 * for calendar display/neutral separation. Excludes draft, pending, rejected, and cancelled.
 */
export function buildApprovedLeaveDateSet(
  leaves: LeaveRequest[],
  monthYear?: string,
  options?: { paidOnly?: boolean; unpaidOnly?: boolean }
): Set<string> {
  const result = new Set<string>();
  for (const lv of leaves) {
    if (lv.status !== 'approved' && lv.status !== 'taken' && lv.status !== 'partially_taken') {
      continue;
    }
    if (options?.paidOnly && lv.leave_type === 'unpaid') continue;
    if (options?.unpaidOnly && lv.leave_type !== 'unpaid') continue;
    const count = countInclusiveDays(lv.start_date, lv.end_date);
    if (count <= 0 || count > 366) continue;
    const startParts = parseIsoDateParts(lv.start_date);
    if (!startParts) continue;
    for (let i = 0; i < count; i++) {
      const dt = new Date(Date.UTC(startParts.year, startParts.month - 1, startParts.day + i));
      const iso = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
        dt.getUTCDate()
      ).padStart(2, '0')}`;
      if (!monthYear || iso.startsWith(monthYear)) {
        result.add(iso);
      }
    }
  }
  return result;
}
