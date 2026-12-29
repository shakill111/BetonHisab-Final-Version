import type {
  AttendanceRecord,
  HolidayEvent,
  LeaveCategoryRule,
  LeaveRequest,
  OvertimeRecord,
  WageGrade,
  WageScheduleId,
  WorkerProfile,
  WorkplaceSettingsVersion,
} from '../types/rmg';
import {
  DEFAULT_ATTENDANCE_BONUS_MIN_PRESENT_DAYS,
  DEFAULT_NIGHT_BILL_BDT,
  DEFAULT_SNACK_BILL_BDT,
  MAX_DAILY_OT_HOURS,
  OT_PROVENANCE_MATCH_TOLERANCE,
  RMG_MONTHLY_OT_DIVISOR,
  STANDARD_SHIFT_END_MINUTES,
  type AttendanceBonusEligibilityStatus,
  type AttendanceBonusEvaluation,
  type AuthoritativeOvertimeBreakdown,
  type OtBreakdownWarning,
  type OtCalculationMode,
  type OtHoursEvaluation,
  type OtStoredAmountProvenance,
  type TargetBonusEligibilityStatus,
  type TargetBonusEvaluation,
  calculateGrossFromGrade,
  calculateHolidayDutyBonus,
  calculateHourlyOtRate,
  resolveAttendanceBonusMinPresentDays,
  resolveEffectiveHourlyOtRate,
  calculateDailyOtAmount,
  evaluateAttendanceBonus,
  toFiniteNumberOrNull,
  evaluateOtHours,
  evaluateTargetBonus,
  resolveOvertimeEntryBreakdown,
  roundCurrency,
  toNonNegativeFinite,
  deduplicateAttendanceByDate,
  deduplicateOvertimeByDate,
  scopeRecordsByOwner,
} from './salaryCore';
import {
  resolveAllowanceRatesForDate,
  resolveCompensationForDate,
} from './workplaceSettingsResolver';
import { isGeneralDutyRecord, isValidIsoDateString, isWeeklyOffDate } from './fridayDutyEngine';
import { calculateMonthSalary, type PayrollValidationWarning } from './salaryEngine';

export {
  DEFAULT_ATTENDANCE_BONUS_MIN_PRESENT_DAYS,
  DEFAULT_NIGHT_BILL_BDT,
  DEFAULT_SNACK_BILL_BDT,
  MAX_DAILY_OT_HOURS,
  OT_PROVENANCE_MATCH_TOLERANCE,
  RMG_MONTHLY_OT_DIVISOR,
  STANDARD_SHIFT_END_MINUTES,
  type AttendanceBonusEligibilityStatus,
  type AttendanceBonusEvaluation,
  type AuthoritativeOvertimeBreakdown,
  type OtBreakdownWarning,
  type OtCalculationMode,
  type OtHoursEvaluation,
  type OtStoredAmountProvenance,
  type TargetBonusEligibilityStatus,
  type TargetBonusEvaluation,
  calculateDailyOtAmount,
  calculateGrossFromGrade,
  calculateHourlyOtRate,
  evaluateAttendanceBonus,
  evaluateOtHours,
  evaluateTargetBonus,
  resolveAttendanceBonusMinPresentDays,
  resolveEffectiveHourlyOtRate,
  resolveOvertimeEntryBreakdown,
  roundCurrency,
};

/**
 * Calculates OT hours from a HH:mm (24h) end time relative to the effective shift end time
 * (falls back to STANDARD_SHIFT_END_MINUTES = 17:00 when shiftEndMinutes is omitted or invalid).
 * Next-day overnight wrapping applies only when the configured shift end is strictly after 06:00,
 * the entered end time is in the early-morning window (00:00..07:59, covering 05:59, 06:00, 06:01+),
 * earlier than the shift end, and within MAX_DAILY_OT_HOURS — preventing night shifts ending at or
 * before 06:00 and ordinary same-day times (e.g. 09:00, 16:00) from being misclassified as overnight.
 */
export function calculateOtFromEndTime(
  endTimeHHMM: string,
  shiftEndMinutes?: number | null
): {
  hours: number;
  endsAfter8Pm: boolean;
  endsAfterMidnight: boolean;
} {
  if (typeof endTimeHHMM !== 'string') {
    return { hours: 0, endsAfter8Pm: false, endsAfterMidnight: false };
  }
  const match = /^(\d{2}):(\d{2})$/.exec(endTimeHHMM.trim());
  if (!match) {
    return { hours: 0, endsAfter8Pm: false, endsAfterMidnight: false };
  }
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return { hours: 0, endsAfter8Pm: false, endsAfterMidnight: false };
  }

  const effectiveShiftEnd =
    typeof shiftEndMinutes === 'number' &&
    Number.isFinite(shiftEndMinutes) &&
    shiftEndMinutes >= 0 &&
    shiftEndMinutes < 24 * 60
      ? shiftEndMinutes
      : STANDARD_SHIFT_END_MINUTES;

  const rawMinutes = hh * 60 + mm;
  const OVERNIGHT_SHIFT_END_FLOOR_MINUTES = 6 * 60; // 06:00: night shifts ending <= 06:00 never wrap
  const OVERNIGHT_END_WINDOW_MINUTES = 8 * 60; // 08:00: next-day morning cutoff (includes 06:00, 06:01+)
  const wrappedOtMinutes = rawMinutes + 24 * 60 - effectiveShiftEnd;
  const shouldWrapOvernight =
    effectiveShiftEnd > OVERNIGHT_SHIFT_END_FLOOR_MINUTES &&
    rawMinutes < effectiveShiftEnd &&
    rawMinutes < OVERNIGHT_END_WINDOW_MINUTES &&
    wrappedOtMinutes <= MAX_DAILY_OT_HOURS * 60;
  const totalMinutes = shouldWrapOvernight ? rawMinutes + 24 * 60 : rawMinutes;
  const endsAfterMidnight = shouldWrapOvernight;

  const otMinutes = Math.max(0, totalMinutes - effectiveShiftEnd);
  const hours = roundCurrency(otMinutes / 60);
  const endsAfter8Pm = totalMinutes >= 20 * 60; // At or after 8:00 PM

  return { hours, endsAfter8Pm, endsAfterMidnight };
}

export type AttendanceBonusBannerState = 'missed' | 'eligible' | 'in_progress';

/**
 * Determines which Dashboard attendance bonus banner state should be shown.
 * Green 'eligible' requires BOTH zero absences AND verified eligibility.
 */
export function resolveAttendanceBonusBannerState(params: {
  absentDays: number;
  attendanceBonusEligible: boolean;
}): AttendanceBonusBannerState {
  if (params.absentDays > 0) return 'missed';
  if (params.attendanceBonusEligible) return 'eligible';
  return 'in_progress';
}

/**
 * Smart RMG allowance defaults:
 * - Ends at/after 8:00 PM (or >= 3 hrs OT in hours mode) -> Snacks auto-enabled
 * - Ends after midnight (or >= 7 hrs OT in hours mode) -> Night Bill + Snacks auto-enabled
 * Accepts optional shiftEndMinutes so endTime interpretation matches calculateOtFromEndTime().
 */
export function getSmartAllowancesForOt(params: {
  mode: 'hours' | 'endTime';
  hours: number;
  endTime?: string;
  shiftEndMinutes?: number | null;
}): { snackBill: boolean; nightBill: boolean } {
  if (params.mode === 'endTime' && params.endTime) {
    const parsed = calculateOtFromEndTime(params.endTime, params.shiftEndMinutes);
    if (parsed.endsAfterMidnight) {
      return { snackBill: true, nightBill: true };
    }
    return { snackBill: parsed.endsAfter8Pm, nightBill: false };
  }

  const safeHours = toNonNegativeFinite(params.hours);
  if (safeHours >= 7) {
    return { snackBill: true, nightBill: true };
  }
  if (safeHours >= 3) {
    return { snackBill: true, nightBill: false };
  }
  return { snackBill: false, nightBill: false };
}

export interface DailyEarningBreakdown {
  formulaType:
    | 'present'
    | 'friday_or_holiday'
    | 'holiday_adjustment'
    | 'overtime_only'
    | 'weekday_ot_only'
    | 'needs_review'
    | 'absent';
  baseWageComponent: number;
  otComponent: number;
  total: number;
}

export function calculateDailyEarningBreakdown(params: {
  status?: AttendanceRecord['status'];
  date?: string;
  isHolidayAdjustment?: boolean;
  dutyType?: AttendanceRecord['duty_type'];
  alternativeHolidayDate?: string | null;
  overtimeDutyType?: OvertimeRecord['duty_type'];
  weeklyOffDay?: number;
  grade: Pick<WageGrade, 'basic_wage' | 'house_rent' | 'medical' | 'conveyance' | 'food'> &
    Partial<Pick<WageGrade, 'unallocated_gross'>>;
  dearnessAllowance?: number | null;
  otEarned?: number;
}): DailyEarningBreakdown {
  const {
    status,
    date,
    isHolidayAdjustment = false,
    dutyType,
    alternativeHolidayDate,
    overtimeDutyType,
    weeklyOffDay = 5,
    grade,
    dearnessAllowance = 0,
    otEarned = 0,
  } = params;
  const safeOt = roundCurrency(toNonNegativeFinite(otEarned));

  if (!status) {
    if (overtimeDutyType === 'overtime_duty') {
      if (date && !isWeeklyOffDate(date, weeklyOffDay)) {
        return {
          formulaType: 'needs_review',
          baseWageComponent: 0,
          otComponent: safeOt,
          total: safeOt,
        };
      }
      return {
        formulaType: 'overtime_only',
        baseWageComponent: 0,
        otComponent: safeOt,
        total: safeOt,
      };
    }
    if (safeOt > 0) {
      if (overtimeDutyType === 'general_duty_ot') {
        return {
          formulaType: 'needs_review',
          baseWageComponent: 0,
          otComponent: safeOt,
          total: safeOt,
        };
      }
      if (date && isWeeklyOffDate(date, weeklyOffDay)) {
        return {
          formulaType: 'needs_review',
          baseWageComponent: 0,
          otComponent: safeOt,
          total: safeOt,
        };
      }
      return {
        formulaType: 'weekday_ot_only',
        baseWageComponent: 0,
        otComponent: safeOt,
        total: safeOt,
      };
    }
    return {
      formulaType: 'absent',
      baseWageComponent: 0,
      otComponent: 0,
      total: 0,
    };
  }

  if (status === 'absent') {
    return {
      formulaType: 'absent',
      baseWageComponent: 0,
      otComponent: 0,
      total: 0,
    };
  }

  if (isHolidayAdjustment) {
    return {
      formulaType: 'holiday_adjustment',
      baseWageComponent: 0,
      otComponent: safeOt,
      total: safeOt,
    };
  }

  // General Duty (worked in exchange for an alternative holiday) follows normal working-day rules
  if (
    dutyType === 'general_duty' ||
    (status === 'friday_duty' && isValidIsoDateString(alternativeHolidayDate))
  ) {
    const gross = calculateGrossFromGrade(grade);
    const baseDaily = roundCurrency(gross / 26);
    return {
      formulaType: 'present',
      baseWageComponent: baseDaily,
      otComponent: safeOt,
      total: roundCurrency(baseDaily + safeOt),
    };
  }

  if (status === 'friday_duty' || status === 'holiday_duty') {
    const fridayDailyWage = calculateHolidayDutyBonus(
      grade.basic_wage,
      toNonNegativeFinite(dearnessAllowance),
      1
    );
    return {
      formulaType: 'friday_or_holiday',
      baseWageComponent: fridayDailyWage,
      otComponent: safeOt,
      total: roundCurrency(fridayDailyWage + safeOt),
    };
  }

  const gross = calculateGrossFromGrade(grade);
  const baseDaily = roundCurrency(gross / 26);
  return {
    formulaType: 'present',
    baseWageComponent: baseDaily,
    otComponent: safeOt,
    total: roundCurrency(baseDaily + safeOt),
  };
}

export function calculateDailyTotalEarned(params: {
  status?: AttendanceRecord['status'];
  date?: string;
  isHolidayAdjustment?: boolean;
  dutyType?: AttendanceRecord['duty_type'];
  alternativeHolidayDate?: string | null;
  overtimeDutyType?: OvertimeRecord['duty_type'];
  weeklyOffDay?: number;
  grade: Pick<WageGrade, 'basic_wage' | 'house_rent' | 'medical' | 'conveyance' | 'food'> &
    Partial<Pick<WageGrade, 'unallocated_gross'>>;
  dearnessAllowance?: number | null;
  otEarned?: number;
}): number {
  return calculateDailyEarningBreakdown(params).total;
}

export function countCompletedHolidayAdjustments(
  attendance: AttendanceRecord[],
  monthYear?: string,
  userId?: string,
  options?: { allowUnscoped?: boolean }
): number {
  const scoped = scopeRecordsByOwner(attendance, userId, options);
  const deduped = Array.from(deduplicateAttendanceByDate(scoped).values());
  return deduped.filter(
    (a) => a.is_holiday_adjustment && (!monthYear || a.date.startsWith(monthYear))
  ).length;
}

export interface MonthlyPayrollSummary {
  monthYear: string;
  calendarDaysInMonth: number;
  basicSalary: number;
  houseRent: number;
  medical: number;
  conveyance: number;
  food: number;
  grossBaseSalary: number;
  hourlyOtRate: number;
  rawTotalOtHours: number;
  totalOtHours: number;
  otAmount: number;
  snackBillCount: number;
  nightBillCount: number;
  snackAllowance: number;
  nightAllowance: number;
  /** Snack + night bills ONLY (cleanly separated from grade base line items). */
  snackAndNightAllowances: number;
  /** Legacy compatibility field: non-basic salary components + snack & night bills. */
  otAllowancePay: number;
  presentDays: number;
  normalPresentDays: number;
  generalDutyDays: number;
  fridayOvertimeDutyDays: number;
  fridayOvertimeHours: number;
  weekdayOtOnlyDays: number;
  weekdayOtOnlyHours: number;
  generalDutyOtHours: number;
  needsReviewDates: string[];
  uncertainOtDates: string[];
  absentDays: number;
  fridayDutyDays: number;
  holidayDutyDays: number;
  unadjustedHolidayDutyDays: number;
  holidayDutyBonus: number;
  attendanceBonusMinPresentDays: number;
  attendanceBonusConfigured?: number;
  attendanceBonusEligible: boolean;
  attendanceBonusStatus?: AttendanceBonusEligibilityStatus;
  attendanceBonusEarned: number;
  hasMixedOtRates?: boolean;
  hasMixedSnackRates?: boolean;
  hasMixedNightRates?: boolean;
  targetBonus: number;
  targetBonusConfigured?: number;
  targetBonusUnverifiedAmount?: number;
  targetBonusStatus?: TargetBonusEligibilityStatus;
  targetBonusPolicyVerified?: boolean;
  festivalBonus: number;
  absenceDeduction: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  unpaidLeaveDeduction: number;
  festivalHolidayDutyDays: number;
  festivalCompensationStatutoryConfirmed: number;
  festivalCompensationManualConfirmed: number;
  festivalCompensationConfirmed: number;
  festivalCompensationPendingDays: number;
  festivalSubstituteHolidaysPending: number;
  grossEarnings: number;
  totalDeductions: number;
  netSalary: number;
  validationWarnings: PayrollValidationWarning[];
}

/**
 * Thin delegation wrapper around the single authoritative `calculateMonthSalary()` engine.
 * Contains ZERO duplicate calculation logic — guarantees 100% mathematical parity across every screen.
 */
export function calculateMonthlyPayroll(params: {
  monthYear: string;
  userId?: string;
  profile: WorkerProfile;
  grade: WageGrade;
  wageScheduleId?: WageScheduleId;
  attendance: AttendanceRecord[];
  overtime: OvertimeRecord[];
  includeFestivalBonus?: boolean;
  leaves?: LeaveRequest[];
  leaveRules?: LeaveCategoryRule[];
  holidayEvents?: HolidayEvent[];
  weeklyOffDay?: number;
  advanceDeduction?: number;
  otherDeduction?: number;
  attendanceBonusMinPresentDays?: number;
  targetBonusEligible?: boolean;
  otCalculationMode?: 'auto' | 'live';
  workplaceSettingsVersions?: WorkplaceSettingsVersion[];
  paySlips?: import('../types/rmg').PaySlip[];
  festivalCompensationInputsByDate?: Record<string, import('./festivalHolidayEngine').FestivalSec119WageBasisInput>;
  todayIso?: string;
}): MonthlyPayrollSummary {
  const {
    monthYear,
    userId,
    profile,
    grade,
    wageScheduleId,
    attendance,
    overtime,
    includeFestivalBonus = false,
    leaves = [],
    leaveRules,
    holidayEvents = [],
    weeklyOffDay,
    advanceDeduction = 0,
    otherDeduction = 0,
    attendanceBonusMinPresentDays,
    targetBonusEligible,
    otCalculationMode = 'auto',
    workplaceSettingsVersions,
    paySlips,
    festivalCompensationInputsByDate,
    todayIso,
  } = params;

  const [yrRaw, moRaw] = monthYear.split('-').map(Number);
  const year = Number.isFinite(yrRaw) && yrRaw > 0 ? yrRaw : 2026;
  const month = Number.isFinite(moRaw) && moRaw >= 1 && moRaw <= 12 ? moRaw : 1;
  const scopedUserId = userId ?? profile.id ?? '';

  const calc = calculateMonthSalary(scopedUserId, month, year, {
    profile,
    grade,
    wageScheduleId,
    attendance,
    overtime,
    leaves,
    leaveRules,
    holidayEvents,
    weeklyOffDay,
    manualTargetBonus: profile.target_bonus ?? 0,
    advanceDeduction,
    otherDeduction,
    includeFestivalBonus,
    attendanceBonusMinPresentDays,
    targetBonusEligible,
    otCalculationMode,
    workplaceSettingsVersions,
    paySlips,
    festivalCompensationInputsByDate,
    todayIso,
  });

  const nonBasicAllowances = roundCurrency(
    calc.houseRent + calc.medical + calc.conveyance + calc.food
  );

  return {
    monthYear: calc.monthYear,
    calendarDaysInMonth: calc.calendarDaysInMonth,
    basicSalary: calc.basicWage,
    houseRent: calc.houseRent,
    medical: calc.medical,
    conveyance: calc.conveyance,
    food: calc.food,
    grossBaseSalary: calc.baseSalary,
    hourlyOtRate: calc.hourlyOtRate,
    rawTotalOtHours: calc.rawOtHours,
    totalOtHours: calc.otHours,
    otAmount: calc.otAmount,
    snackBillCount: calc.snackBillCount,
    nightBillCount: calc.nightBillCount,
    snackAllowance: calc.snackAllowance,
    nightAllowance: calc.nightAllowance,
    snackAndNightAllowances: calc.snackAndNightAllowances,
    otAllowancePay: roundCurrency(nonBasicAllowances + calc.snackAndNightAllowances),
    presentDays: calc.presentDays,
    normalPresentDays: calc.normalPresentDays,
    generalDutyDays: calc.generalDutyDays,
    fridayOvertimeDutyDays: calc.fridayOvertimeDays,
    fridayOvertimeHours: calc.fridayOvertimeHours,
    weekdayOtOnlyDays: calc.weekdayOtOnlyDays,
    weekdayOtOnlyHours: calc.weekdayOtOnlyHours,
    generalDutyOtHours: calc.generalDutyOtHours,
    needsReviewDates: calc.needsReviewDates,
    uncertainOtDates: calc.uncertainOtDates,
    absentDays: calc.absentDays,
    fridayDutyDays: calc.fridayDutyDays,
    holidayDutyDays: calc.holidayDutyDays,
    unadjustedHolidayDutyDays: calc.unadjustedHolidayDutyDays,
    holidayDutyBonus: calc.holidayDutyBonus,
    attendanceBonusMinPresentDays: calc.attendanceBonusMinPresentDays,
    attendanceBonusConfigured: calc.attendanceBonusConfigured,
    attendanceBonusEligible: calc.attendanceBonusEligible,
    attendanceBonusStatus: calc.attendanceBonusStatus,
    attendanceBonusEarned: calc.attendanceBonus,
    hasMixedOtRates: calc.hasMixedOtRates,
    hasMixedSnackRates: calc.hasMixedSnackRates,
    hasMixedNightRates: calc.hasMixedNightRates,
    targetBonus: calc.targetBonus,
    targetBonusConfigured: calc.targetBonusConfigured,
    targetBonusUnverifiedAmount: calc.targetBonusUnverifiedAmount,
    targetBonusStatus: calc.targetBonusStatus,
    targetBonusPolicyVerified: calc.targetBonusPolicyVerified,
    festivalBonus: calc.festivalBonus,
    absenceDeduction: calc.absenceDeduction,
    paidLeaveDays: calc.paidLeaveDays,
    unpaidLeaveDays: calc.unpaidLeaveDays,
    unpaidLeaveDeduction: calc.unpaidLeaveDeduction,
    festivalHolidayDutyDays: calc.festivalHolidayDutyDays,
    festivalCompensationStatutoryConfirmed: calc.festivalCompensationStatutoryConfirmed,
    festivalCompensationManualConfirmed: calc.festivalCompensationManualConfirmed,
    festivalCompensationConfirmed: calc.festivalCompensationConfirmed,
    festivalCompensationPendingDays: calc.festivalCompensationPendingDays,
    festivalSubstituteHolidaysPending: calc.festivalSubstituteHolidaysPending,
    grossEarnings: calc.grossEarnings,
    totalDeductions: calc.deductions,
    netSalary: calc.netPay,
    validationWarnings: calc.validationWarnings,
  };
}

export function calculateLifetimeOtHours(
  overtime: OvertimeRecord[],
  userId?: string,
  options?: { allowUnscoped?: boolean }
): number {
  const scoped = scopeRecordsByOwner(overtime, userId, options);
  const unique = Array.from(deduplicateOvertimeByDate(scoped).values());
  const total = unique.reduce(
    (sum, entry) => sum + evaluateOtHours(entry.hours).payableHours,
    0
  );
  return roundCurrency(total);
}

export interface LifetimeOtSummary {
  rawTotalHours: number;
  totalHours: number;
  hourlyOtRate: number;
  otPayOnly: number;
  snackCount: number;
  snackRate: number;
  snackPay: number;
  nightCount: number;
  nightRate: number;
  nightPay: number;
  totalCombinedPay: number;
  hasMixedOtRates?: boolean;
  hasMixedSnackRates?: boolean;
  hasMixedNightRates?: boolean;
  uncertainOtDates: string[];
}

export function calculateLifetimeOtSummary(params: {
  overtime: OvertimeRecord[];
  userId?: string;
  /** Explicit opt-in for isolated standalone unit tests only. Never use in authenticated production paths. */
  allowUnscoped?: boolean;
  hourlyOtRate: number;
  snackRate?: number;
  nightRate?: number;
  workplaceSettingsVersions?: WorkplaceSettingsVersion[];
  otCalculationMode?: OtCalculationMode;
  /** Optional grade availability flag so contractual employees with custom_ot_rate match salaryEngine/historyGrouping/finalSettlementEngine provenance. */
  hasGrade?: boolean;
  /** Optional profile/grade fallbacks for per-date effective-dated compensation resolution. */
  profile?: Partial<WorkerProfile>;
  grade?: Partial<
    Pick<
      WageGrade,
      'basic_wage' | 'house_rent' | 'medical' | 'conveyance' | 'food' | 'default_ot_rate' | 'is_contractual_unverified'
    >
  >;
}): LifetimeOtSummary {
  const safeRate = toNonNegativeFinite(params.hourlyOtRate);
  const rawSnackRate = toFiniteNumberOrNull(params.snackRate);
  const rawNightRate = toFiniteNumberOrNull(params.nightRate);
  const safeSnackRate =
    rawSnackRate !== null && rawSnackRate >= 0
      ? rawSnackRate
      : DEFAULT_SNACK_BILL_BDT;
  const safeNightRate =
    rawNightRate !== null && rawNightRate >= 0
      ? rawNightRate
      : DEFAULT_NIGHT_BILL_BDT;
  const versions = params.workplaceSettingsVersions ?? [];

  const scoped = scopeRecordsByOwner(params.overtime, params.userId, {
    allowUnscoped: params.allowUnscoped,
  });
  const uniqueOvertime = Array.from(deduplicateOvertimeByDate(scoped).values());

  let rawTotalHours = 0;
  let totalHours = 0;
  let otPayOnly = 0;
  let snackPay = 0;
  let nightPay = 0;
  let snackCount = 0;
  let nightCount = 0;
  const distinctOtRates = new Set<number>();
  const distinctSnackRates = new Set<number>();
  const distinctNightRates = new Set<number>();
  const uncertainOtDates: string[] = [];

  for (const entry of uniqueOvertime) {
    const entryComp =
      versions.length > 0 && entry.date
        ? resolveCompensationForDate({
            versions,
            referenceDate: entry.date,
            userId: params.userId,
            profileFallback: params.profile ?? {
              snack_bill_rate: safeSnackRate,
              night_bill_rate: safeNightRate,
            },
            gradeFallback: params.grade ?? null,
            defaultSnackRate: DEFAULT_SNACK_BILL_BDT,
            defaultNightRate: DEFAULT_NIGHT_BILL_BDT,
          })
        : null;
    const entryRates =
      versions.length > 0 && entry.date
        ? resolveAllowanceRatesForDate({
            versions,
            referenceDate: entry.date,
            profileSnackRate: safeSnackRate,
            profileNightRate: safeNightRate,
            defaultSnackRate: DEFAULT_SNACK_BILL_BDT,
            defaultNightRate: DEFAULT_NIGHT_BILL_BDT,
          })
        : { snackRate: safeSnackRate, nightRate: safeNightRate };
    const resolved = resolveOvertimeEntryBreakdown({
      entry,
      hourlyOtRate: entryComp?.hourlyOtRate ?? safeRate,
      snackRate: entryComp?.snackRate ?? entryRates.snackRate,
      nightRate: entryComp?.nightRate ?? entryRates.nightRate,
      mode: params.otCalculationMode ?? 'auto',
      hasGrade: params.hasGrade ?? safeRate > 0,
    });
    rawTotalHours += resolved.rawHours;
    totalHours += resolved.payableHours;
    otPayOnly += resolved.pureOtPay;
    snackPay += resolved.snackAllowance;
    nightPay += resolved.nightAllowance;
    if (resolved.storedAmountProvenance !== 'unknown_legacy') {
      if (resolved.payableHours > 0) {
        distinctOtRates.add(roundCurrency(resolved.appliedHourlyOtRate ?? resolved.hourlyOtRate));
      }
      if (entry.snack_bill) {
        snackCount += 1;
        distinctSnackRates.add(roundCurrency(resolved.snackAllowance));
      }
      if (entry.night_bill) {
        nightCount += 1;
        distinctNightRates.add(roundCurrency(resolved.nightAllowance));
      }
    } else if (entry.date) {
      uncertainOtDates.push(entry.date);
    }
  }

  rawTotalHours = roundCurrency(rawTotalHours);
  totalHours = roundCurrency(totalHours);
  otPayOnly = roundCurrency(otPayOnly);
  snackPay = roundCurrency(snackPay);
  nightPay = roundCurrency(nightPay);
  const totalCombinedPay = roundCurrency(otPayOnly + snackPay + nightPay);

  return {
    rawTotalHours,
    totalHours,
    hourlyOtRate: safeRate,
    otPayOnly,
    snackCount,
    snackRate: safeSnackRate,
    snackPay,
    nightCount,
    nightRate: safeNightRate,
    nightPay,
    totalCombinedPay,
    hasMixedOtRates: distinctOtRates.size > 1,
    hasMixedSnackRates: distinctSnackRates.size > 1,
    hasMixedNightRates: distinctNightRates.size > 1,
    uncertainOtDates: uncertainOtDates.sort(),
  };
}

export function calculatePresentDaysForMonth(
  attendance: AttendanceRecord[],
  monthYear: string,
  userId?: string,
  options?: { allowUnscoped?: boolean }
): number {
  const scoped = scopeRecordsByOwner(attendance, userId, options);
  const monthMap = deduplicateAttendanceByDate(scoped.filter((a) => a.date.startsWith(monthYear)));
  let count = 0;
  for (const a of monthMap.values()) {
    if (
      !a.is_holiday_adjustment &&
      (a.status === 'present' ||
        a.status === 'friday_duty' ||
        a.status === 'holiday_duty' ||
        isGeneralDutyRecord(a))
    ) {
      count += 1;
    }
  }
  return count;
}
