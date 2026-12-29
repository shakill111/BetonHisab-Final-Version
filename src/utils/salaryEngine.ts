import type {
  AttendanceRecord,
  HolidayEvent,
  LeaveCategoryRule,
  LeaveRequest,
  OvertimeRecord,
  PaySlip,
  WageGrade,
  WageScheduleId,
  WorkerProfile,
  WorkplaceSettingsVersion,
} from '../types/rmg';
import {
  type MonthCompensationPeriod,
  detectMidMonthCompensationChanges,
  filterVersionsByOwner,
  resolveAllowanceRatesForDate,
  resolveCompensationForDate,
  resolveWeeklyOffDayForDate,
  resolveWorkplaceSettingsForDate,
} from './workplaceSettingsResolver';
import {
  classifyDayDuty,
  isExtraWageHolidayDutyRecord,
  isGeneralDutyRecord,
  isOvertimeOnlyDutyRecord,
} from './fridayDutyEngine';
import { countFestivalHolidayDutiesInMonth } from './leaveHolidayEngine';
import {
  type FestivalHolidayMonthEvaluation,
  type FestivalSec119WageBasisInput,
  evaluateFestivalHolidayDutyMonth,
} from './festivalHolidayEngine';
import {
  DEFAULT_ATTENDANCE_BONUS_MIN_PRESENT_DAYS,
  DEFAULT_NIGHT_BILL_BDT,
  DEFAULT_SNACK_BILL_BDT,
  type AttendanceBonusEligibilityStatus,
  type AuthoritativeOvertimeBreakdown,
  type MonthlyPaySlipConflictDetail,
  type OtCalculationMode,
  type TargetBonusEligibilityStatus,
  calculateAbsenceDeduction,
  calculateGrossFromGrade,
  calculateHolidayDutyBonus,
  calculateHourlyOtRate,
  deduplicateAttendanceByDate,
  deduplicateOvertimeByDate,
  evaluateAttendanceBonus,
  evaluateTargetBonus,
  getDaysInCalendarMonth,
  matchesScopedUser,
  reconcileMonthLeaveDays,
  reconcileMonthlyPaySlips,
  resolveEffectiveWageGrade,
  resolveOvertimeEntryBreakdown,
  roundCurrency,
  toFiniteNumberOrNull,
  toNonNegativeFinite,
} from './salaryCore';
import { resolveScheduleForCalculation } from './wageScheduleResolver';

export type PayrollValidationWarning =
  | 'missing_grade_estimated_basic'
  | 'negative_input_clamped'
  | 'duplicate_attendance_dates_deduplicated'
  | 'duplicate_overtime_dates_deduplicated'
  | 'unowned_records_excluded'
  | 'draft_wage_schedule_selected'
  | 'historical_schedule_missing'
  | 'unknown_wage_schedule'
  | 'employee_category_no_statutory_grade'
  | 'employee_contract_compensation_unverified'
  | 'employee_contract_basic_missing'
  | 'employee_ot_requires_contract_info'
  | 'ambiguous_duty_classification_needs_review'
  | 'unknown_ot_amount_provenance'
  | 'ot_hours_exceeded_daily_limit'
  | 'festival_ot_only_needs_review'
  | 'festival_attendance_conflict_needs_review'
  | 'festival_substitute_holiday_pending'
  | 'festival_compensation_unverified'
  | 'mid_month_salary_change_policy_required'
  | 'mid_month_bonus_change_policy_required'
  | 'historical_compensation_incomplete';

export interface SalaryEngineDataSources {
  profile: WorkerProfile;
  grade?: Pick<
    WageGrade,
    'basic_wage' | 'house_rent' | 'medical' | 'conveyance' | 'food' | 'unallocated_gross' | 'is_contractual_unverified'
  >;
  /** Optional explicit schedule override (e.g., 'rmg-2023' for historical pre-Dec-2026 months). */
  wageScheduleId?: WageScheduleId;
  attendance: AttendanceRecord[];
  overtime: OvertimeRecord[];
  leaves?: LeaveRequest[];
  leaveRules?: LeaveCategoryRule[];
  holidayEvents?: HolidayEvent[];
  weeklyOffDay?: number;
  manualTargetBonus?: number;
  advanceDeduction?: number;
  otherDeduction?: number;
  includeFestivalBonus?: boolean;
  /** Configurable threshold for attendance bonus eligibility (default: 26 days). */
  attendanceBonusMinPresentDays?: number;
  /** Optional explicit Target Bonus eligibility decision (strictly separate from Attendance Bonus). */
  targetBonusEligible?: boolean;
  /**
   * 'auto' (default): preserves historical stored OT calculated_amount when present and strips embedded allowances.
   * 'live': always computes OT fresh from hours * hourlyOtRate.
   */
  otCalculationMode?: OtCalculationMode;
  /** Optional date-effective personal workplace settings versions (Phase 4.4). */
  workplaceSettingsVersions?: WorkplaceSettingsVersion[];
  /** Optional saved PaySlips for preceding-month Sec. 119(1) conflict detection (never mutates locked slips). */
  paySlips?: PaySlip[];
  /** Optional verified preceding-month Sec. 119(1) wage inputs keyed by festival duty date (YYYY-MM-DD). */
  festivalCompensationInputsByDate?: Record<string, FestivalSec119WageBasisInput>;
  /** Optional ISO reference date for substitute-holiday scheduled vs. pending_confirmation status. */
  todayIso?: string;
}

export interface CalculatedMonthSalary {
  userId: string;
  month: number;
  year: number;
  monthYear: string;
  calendarDaysInMonth: number;
  baseSalary: number;
  basicWage: number;
  houseRent: number;
  medical: number;
  conveyance: number;
  food: number;
  dearnessAllowance: number;
  /** Phase 4.4: Explicit ad-hoc / interim allowance kept strictly separate from statutory Basic/DA. */
  adhocInterimAllowance?: number;
  rawOtHours: number;
  otHours: number;
  hourlyOtRate: number;
  otAmount: number;
  snackBillCount: number;
  nightBillCount: number;
  snackAllowance: number;
  nightAllowance: number;
  /** Snack + night bills ONLY (excludes holiday duty bonus & base salary line items). */
  snackAndNightAllowances: number;
  /** Total non-base monthly allowances: snack + night + unadjusted holiday/Friday duty bonus. */
  allowances: number;
  holidayDutyBonus: number;
  presentDays: number;
  normalPresentDays: number;
  generalDutyDays: number;
  fridayDutyDays: number;
  holidayDutyDays: number;
  unadjustedHolidayDutyDays: number;
  fridayOvertimeDays: number;
  fridayOvertimeHours: number;
  weekdayOtOnlyDays: number;
  weekdayOtOnlyHours: number;
  generalDutyOtHours: number;
  needsReviewDates: string[];
  uncertainOtDates: string[];
  otBreakdownsByDate: Record<string, AuthoritativeOvertimeBreakdown>;
  absentDays: number;
  attendanceBonusMinPresentDays: number;
  attendanceBonusConfigured?: number;
  attendanceBonusEligible: boolean;
  attendanceBonusStatus?: AttendanceBonusEligibilityStatus;
  attendanceBonus: number;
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
  advanceDeduction: number;
  otherDeduction: number;
  festivalHolidayDutyDays: number;
  festivalCompensationStatutoryConfirmed: number;
  festivalCompensationManualConfirmed: number;
  festivalCompensationConfirmed: number;
  festivalCompensationPendingDays: number;
  festivalSubstituteHolidaysPending: number;
  festivalCompensationEvaluation: FestivalHolidayMonthEvaluation;
  deductions: number;
  grossEarnings: number;
  netPay: number;
  hasMidMonthSalaryChange?: boolean;
  hasMidMonthBonusChange?: boolean;
  compensationPeriods?: MonthCompensationPeriod[];
  validationWarnings: PayrollValidationWarning[];
}

/**
 * Authoritative Single Source of Truth Monthly Payroll Engine for BetonHisab.
 * Used identically across Dashboard, History, Pay Slip, Reports, and Calculator.
 *
 * Formulas:
 * - baseSalary = profile.base_salary (if > 0) else calculateGrossFromGrade(grade)
 * - hourlyOtRate = Worker/verified Schedule "Kha" grade: custom_ot_rate (if > 0) else roundCurrency(((basicWage + dearnessAllowance) / 208) * 2)
 *   Unverified contractual Employee (no statutory grade): explicit custom_ot_rate (if > 0) else 0 (not configured / unknown, never auto-derived from Worker /208 * 2)
 * - otAmount = sum of clamped [0..16h] daily OT pay (no double-counted snack/night bills)
 * - snackAndNightAllowances = snackBillCount * snackRate + nightBillCount * nightRate
 * - holidayDutyBonus = roundCurrency(((basicWage + dearnessAllowance) / 30) * unadjustedHolidayDutyDays)
 * - allowances = snackAndNightAllowances + holidayDutyBonus
 * - attendanceBonus = (absentDays === 0 && presentDays >= attendanceBonusMinPresentDays) ? profile.attendance_bonus : 0
 * - absenceDeduction = roundCurrency((basicWage / 30) * absentDays)
 * - unpaidLeaveDeduction = roundCurrency((basicWage / 30) * unpaidLeaveDays)  // deduped & excludes absent dates
 * - deductions = advanceDeduction + otherDeduction + absenceDeduction + unpaidLeaveDeduction
 * - grossEarnings = baseSalary + otAmount + allowances + attendanceBonus + targetBonus + festivalBonus
 * - netPay = roundCurrency(max(0, grossEarnings - deductions))
 */
export function calculateMonthSalary(
  userId: string,
  month: number,
  year: number,
  sources: SalaryEngineDataSources
): CalculatedMonthSalary {
  const {
    profile,
    grade: providedGrade,
    wageScheduleId,
    attendance,
    overtime,
    leaves = [],
    leaveRules,
    holidayEvents = [],
    weeklyOffDay = 5,
    manualTargetBonus = 0,
    advanceDeduction = 0,
    otherDeduction = 0,
    includeFestivalBonus = false,
    attendanceBonusMinPresentDays = DEFAULT_ATTENDANCE_BONUS_MIN_PRESENT_DAYS,
    targetBonusEligible,
    otCalculationMode = 'auto',
    workplaceSettingsVersions = [],
    paySlips = [],
    festivalCompensationInputsByDate,
    todayIso,
  } = sources;

  const warnings: PayrollValidationWarning[] = [];

  const safeMonth = Math.max(1, Math.min(12, Math.round(Number(month) || 1)));
  const safeYear = Number.isFinite(year) && year > 0 ? Math.round(year) : 2026;
  const monthYear = `${safeYear}-${String(safeMonth).padStart(2, '0')}`;
  const calendarDaysInMonth = getDaysInCalendarMonth(safeMonth, safeYear);

  const scopedVersions = filterVersionsByOwner(workplaceSettingsVersions, userId);

  const midMonthAnalysisEarly = detectMidMonthCompensationChanges({
    versions: scopedVersions,
    monthYear,
    userId,
  });
  const monthEndIso = `${monthYear}-${String(calendarDaysInMonth).padStart(2, '0')}`;
  const monthRefDateForComp = midMonthAnalysisEarly.hasMidMonthChange
    ? monthEndIso
    : `${monthYear}-01`;
  const monthRefComp =
    scopedVersions.length > 0
      ? resolveCompensationForDate({
          versions: scopedVersions,
          referenceDate: monthRefDateForComp,
          userId,
          profileFallback: profile,
          gradeFallback: providedGrade
            ? {
                basic_wage: providedGrade.basic_wage,
                house_rent: providedGrade.house_rent,
                medical: providedGrade.medical,
                conveyance: providedGrade.conveyance,
                food: providedGrade.food,
                is_contractual_unverified: providedGrade.is_contractual_unverified,
              }
            : null,
          defaultSnackRate: DEFAULT_SNACK_BILL_BDT,
          defaultNightRate: DEFAULT_NIGHT_BILL_BDT,
        })
      : null;
  const hasCompleteMonthVersion =
    monthRefComp?.snapshotCompleteness === 'complete_snapshot';

  const rawBaseSalary = hasCompleteMonthVersion && monthRefComp.baseSalary !== null
    ? monthRefComp.baseSalary
    : toFiniteNumberOrNull(profile.base_salary);
  const rawAttendanceBonus = hasCompleteMonthVersion && monthRefComp.attendanceBonus !== null
    ? monthRefComp.attendanceBonus
    : toFiniteNumberOrNull(profile.attendance_bonus);
  const rawDearnessAllowance = hasCompleteMonthVersion
    ? monthRefComp.dearnessAllowance
    : toFiniteNumberOrNull(profile.dearness_allowance);
  const rawSnackBillRate = toFiniteNumberOrNull(profile.snack_bill_rate);
  const rawNightBillRate = toFiniteNumberOrNull(profile.night_bill_rate);
  const rawCustomOtRate = hasCompleteMonthVersion
    ? monthRefComp.customOtRate
    : toFiniteNumberOrNull(profile.custom_ot_rate);
  const rawContractBasicWage = hasCompleteMonthVersion
    ? monthRefComp.contractBasicWage
    : toFiniteNumberOrNull(profile.contract_basic_wage);

  if (
    manualTargetBonus < 0 ||
    advanceDeduction < 0 ||
    otherDeduction < 0 ||
    (rawBaseSalary !== null && rawBaseSalary < 0) ||
    (rawAttendanceBonus !== null && rawAttendanceBonus < 0) ||
    (rawDearnessAllowance !== null && rawDearnessAllowance < 0) ||
    (rawSnackBillRate !== null && rawSnackBillRate < 0) ||
    (rawNightBillRate !== null && rawNightBillRate < 0)
  ) {
    warnings.push('negative_input_clamped');
  }

  let resolvedScheduleId: WageScheduleId | undefined =
    wageScheduleId ??
    (hasCompleteMonthVersion && monthRefComp.wageScheduleId
      ? monthRefComp.wageScheduleId
      : undefined);
  if (!providedGrade || wageScheduleId !== undefined) {
    const scheduleRes = resolveScheduleForCalculation({
      periodDate: `${monthYear}-01`,
      requestedScheduleId: wageScheduleId ?? undefined,
      employmentCategory: profile.employment_category ?? 'worker',
    });
    for (const w of scheduleRes.warnings) {
      if (!warnings.includes(w)) {
        warnings.push(w);
      }
    }
    const hasPositiveBaseSalary = rawBaseSalary !== null && rawBaseSalary > 0;
    if (scheduleRes.effectiveScheduleId && (wageScheduleId !== undefined || hasPositiveBaseSalary)) {
      resolvedScheduleId = scheduleRes.effectiveScheduleId;
    } else if (!scheduleRes.effectiveScheduleId) {
      resolvedScheduleId = undefined;
    }
  }

  const isEmployeeCategory = profile.employment_category === 'employee';
  const versionedMonthGrade: SalaryEngineDataSources['grade'] | undefined =
    hasCompleteMonthVersion &&
    monthRefComp.basicWage !== null
      ? {
          basic_wage: monthRefComp.basicWage,
          house_rent: monthRefComp.houseRent ?? 0,
          medical: monthRefComp.medical ?? 0,
          conveyance: monthRefComp.conveyance ?? 0,
          food: monthRefComp.food ?? 0,
          is_contractual_unverified:
            monthRefComp.activeVersion?.compensation.wage_basis === 'contractual'
              ? true
              : providedGrade?.is_contractual_unverified,
          ...(monthRefComp.activeVersion?.compensation.wage_basis === 'contractual' &&
          monthRefComp.baseSalary !== null
            ? {
                unallocated_gross: roundCurrency(
                  Math.max(
                    0,
                    monthRefComp.baseSalary -
                      (monthRefComp.basicWage +
                        (monthRefComp.houseRent ?? 0) +
                        (monthRefComp.medical ?? 0) +
                        (monthRefComp.conveyance ?? 0) +
                        (monthRefComp.food ?? 0))
                  )
                ),
              }
            : providedGrade?.unallocated_gross !== undefined
              ? { unallocated_gross: providedGrade.unallocated_gross }
              : {}),
        }
      : providedGrade;
  const effectiveGrade = resolveEffectiveWageGrade({
    grade: versionedMonthGrade,
    gradeId:
      hasCompleteMonthVersion && monthRefComp.gradeId
        ? monthRefComp.gradeId
        : profile.grade_id,
    baseSalary: rawBaseSalary !== null && rawBaseSalary > 0 ? rawBaseSalary : 0,
    wageScheduleId: resolvedScheduleId,
    customOtRate: rawCustomOtRate,
    employmentCategory: profile.employment_category,
  });

  const baseSalary =
    rawBaseSalary !== null && rawBaseSalary > 0
      ? roundCurrency(rawBaseSalary)
      : effectiveGrade
        ? calculateGrossFromGrade(effectiveGrade)
        : versionedMonthGrade
          ? calculateGrossFromGrade(versionedMonthGrade)
          : 0;

  const dearnessAllowance = roundCurrency(toNonNegativeFinite(rawDearnessAllowance));
  const hasExplicitCustomOt = rawCustomOtRate !== null && rawCustomOtRate > 0;
  const hasExplicitContractBasic = rawContractBasicWage !== null && rawContractBasicWage > 0;

  let basicWage: number;
  let houseRent: number;
  let medical: number;
  let conveyance: number;
  let food: number;
  let hourlyOtRate: number;

  if (effectiveGrade) {
    basicWage = roundCurrency(toNonNegativeFinite(effectiveGrade.basic_wage));
    houseRent = roundCurrency(toNonNegativeFinite(effectiveGrade.house_rent));
    medical = roundCurrency(toNonNegativeFinite(effectiveGrade.medical));
    conveyance = roundCurrency(toNonNegativeFinite(effectiveGrade.conveyance));
    food = roundCurrency(toNonNegativeFinite(effectiveGrade.food));
    hourlyOtRate =
      !hasExplicitCustomOt &&
      hasCompleteMonthVersion &&
      monthRefComp.hourlyOtRate !== null
        ? roundCurrency(monthRefComp.hourlyOtRate)
        : calculateHourlyOtRate(basicWage, rawCustomOtRate, dearnessAllowance);
  } else if (isEmployeeCategory) {
    // Employee without a verified statutory Schedule "Kha" grade:
    // NEVER invent a 54% Basic Wage, Worker Schedule "Ka" splits, or statutory OT from assumed Basic.
    if (!warnings.includes('employee_category_no_statutory_grade')) {
      warnings.push('employee_category_no_statutory_grade');
    }
    if (!warnings.includes('employee_contract_compensation_unverified')) {
      warnings.push('employee_contract_compensation_unverified');
    }
    houseRent = 0;
    medical = 0;
    conveyance = 0;
    food = 0;

    if (hasExplicitContractBasic) {
      basicWage = roundCurrency(rawContractBasicWage as number);
    } else {
      basicWage = 0;
      if (baseSalary > 0 && !warnings.includes('employee_contract_basic_missing')) {
        warnings.push('employee_contract_basic_missing');
      }
    }

    // NEVER infer Worker statutory (/208 * 2) OT eligibility from an Employee's Basic Wage.
    // A zero rate here means "not configured / unknown", NOT proof of legal non-entitlement.
    if (hasExplicitCustomOt) {
      hourlyOtRate = roundCurrency(rawCustomOtRate as number);
    } else if (hasCompleteMonthVersion && monthRefComp.hourlyOtRate !== null) {
      hourlyOtRate = roundCurrency(monthRefComp.hourlyOtRate);
    } else {
      hourlyOtRate = 0;
      if (!warnings.includes('employee_ot_requires_contract_info')) {
        warnings.push('employee_ot_requires_contract_info');
      }
    }
  } else {
    basicWage = roundCurrency(baseSalary * 0.54);
    houseRent = 0;
    medical = 0;
    conveyance = 0;
    food = 0;
    if (baseSalary > 0) {
      warnings.push('missing_grade_estimated_basic');
    }
    hourlyOtRate =
      !hasExplicitCustomOt &&
      hasCompleteMonthVersion &&
      monthRefComp.hourlyOtRate !== null
        ? roundCurrency(monthRefComp.hourlyOtRate)
        : calculateHourlyOtRate(basicWage, rawCustomOtRate, dearnessAllowance);
  }
  const profileSnackRate =
    rawSnackBillRate !== null && rawSnackBillRate >= 0
      ? rawSnackBillRate
      : DEFAULT_SNACK_BILL_BDT;
  const profileNightRate =
    rawNightBillRate !== null && rawNightBillRate >= 0
      ? rawNightBillRate
      : DEFAULT_NIGHT_BILL_BDT;
  const monthRefDate = `${monthYear}-01`;
  const monthWorkplaceSettings =
    scopedVersions.length > 0
      ? resolveWorkplaceSettingsForDate({
          versions: scopedVersions,
          referenceDate: monthRefDate,
          profileFallback: profile,
          defaultWeeklyOffDay: weeklyOffDay,
        })
      : null;
  const monthRates = resolveAllowanceRatesForDate({
    versions: scopedVersions,
    referenceDate: monthRefDate,
    profileSnackRate,
    profileNightRate,
    defaultSnackRate: DEFAULT_SNACK_BILL_BDT,
    defaultNightRate: DEFAULT_NIGHT_BILL_BDT,
  });
  const snackRate = monthRates.snackRate;
  const nightRate = monthRates.nightRate;
  const adhocInterimAllowance =
    monthWorkplaceSettings?.compensation.adhoc_interim_allowance &&
    monthWorkplaceSettings.compensation.adhoc_interim_allowance > 0
      ? roundCurrency(monthWorkplaceSettings.compensation.adhoc_interim_allowance)
      : 0;

  const monthAttendanceAll = attendance.filter((a) => a.date.startsWith(monthYear));
  const monthOvertimeAll = overtime.filter((o) => o.date.startsWith(monthYear));
  const rawMonthAttendance = monthAttendanceAll.filter((a) => matchesScopedUser(a.user_id, userId));
  const rawMonthOvertime = monthOvertimeAll.filter((o) => matchesScopedUser(o.user_id, userId));

  if (
    rawMonthAttendance.length < monthAttendanceAll.length ||
    rawMonthOvertime.length < monthOvertimeAll.length
  ) {
    warnings.push('unowned_records_excluded');
  }

  // Deduplicate by ISO date so duplicate DB rows never inflate days or double-pay OT
  const attByDate = deduplicateAttendanceByDate(rawMonthAttendance);
  const otByDate = deduplicateOvertimeByDate(rawMonthOvertime);

  if (attByDate.size < rawMonthAttendance.length) {
    warnings.push('duplicate_attendance_dates_deduplicated');
  }
  if (otByDate.size < rawMonthOvertime.length) {
    warnings.push('duplicate_overtime_dates_deduplicated');
  }

  const uniqueAttendance = Array.from(attByDate.values());
  const uniqueOvertime = Array.from(otByDate.values());

  let rawOtHours = 0;
  let otHours = 0;
  let otAmount = 0;
  let snackBillCount = 0;
  let nightBillCount = 0;
  let snackAllowance = 0;
  let nightAllowance = 0;
  let fridayOvertimeDays = 0;
  let fridayOvertimeHours = 0;
  let weekdayOtOnlyDays = 0;
  let weekdayOtOnlyHours = 0;
  let generalDutyOtHours = 0;
  const scopedHolidayEvents = holidayEvents.filter((h) => matchesScopedUser(h.user_id, userId));
  const needsReviewDateSet = new Set<string>();
  const uncertainOtDateSet = new Set<string>();
  const otBreakdownsByDate: Record<string, AuthoritativeOvertimeBreakdown> = {};

  for (const att of uniqueAttendance) {
    const attWeeklyOffDay = resolveWeeklyOffDayForDate({
      versions: scopedVersions,
      referenceDate: att.date,
      defaultWeeklyOffDay: weeklyOffDay,
    });
    const info = classifyDayDuty({
      date: att.date,
      attendance: att,
      overtime: otByDate.get(att.date) ?? null,
      holidayEvents: scopedHolidayEvents,
      weeklyOffDay: attWeeklyOffDay,
    });
    if (info.needsReview) {
      needsReviewDateSet.add(att.date);
    }
  }

  for (const entry of uniqueOvertime) {
    const attForDate = attByDate.get(entry.date);
    const entryComp =
      scopedVersions.length > 0
        ? resolveCompensationForDate({
            versions: scopedVersions,
            referenceDate: entry.date,
            userId,
            profileFallback: profile,
            gradeFallback: effectiveGrade
              ? {
                  basic_wage: effectiveGrade.basic_wage,
                  house_rent: effectiveGrade.house_rent,
                  medical: effectiveGrade.medical,
                  conveyance: effectiveGrade.conveyance,
                  food: effectiveGrade.food,
                  is_contractual_unverified: effectiveGrade.is_contractual_unverified,
                }
              : null,
            defaultSnackRate: DEFAULT_SNACK_BILL_BDT,
            defaultNightRate: DEFAULT_NIGHT_BILL_BDT,
          })
        : null;
    const entryRates =
      scopedVersions.length > 0
        ? resolveAllowanceRatesForDate({
            versions: scopedVersions,
            referenceDate: entry.date,
            profileSnackRate,
            profileNightRate,
            defaultSnackRate: DEFAULT_SNACK_BILL_BDT,
            defaultNightRate: DEFAULT_NIGHT_BILL_BDT,
          })
        : { snackRate, nightRate };
    const resolved = resolveOvertimeEntryBreakdown({
      entry,
      hourlyOtRate: entryComp?.hourlyOtRate ?? hourlyOtRate,
      snackRate: entryComp?.snackRate ?? entryRates.snackRate,
      nightRate: entryComp?.nightRate ?? entryRates.nightRate,
      mode: otCalculationMode,
      hasGrade: Boolean(effectiveGrade),
    });
    if (
      entryComp?.policyRequired &&
      resolved.rateProvenance !== 'snapshot_verified' &&
      !warnings.includes('historical_compensation_incomplete')
    ) {
      warnings.push('historical_compensation_incomplete');
    }
    otBreakdownsByDate[entry.date] = resolved;

    rawOtHours += resolved.rawHours;
    otHours += resolved.payableHours;
    otAmount += resolved.pureOtPay;
    snackAllowance += resolved.snackAllowance;
    nightAllowance += resolved.nightAllowance;

    // Only count snack/night bills when provenance does NOT hide an unknown legacy composite amount
    if (resolved.storedAmountProvenance !== 'unknown_legacy') {
      if (entry.snack_bill) snackBillCount += 1;
      if (entry.night_bill) nightBillCount += 1;
    } else {
      uncertainOtDateSet.add(entry.date);
      if (!warnings.includes('unknown_ot_amount_provenance')) {
        warnings.push('unknown_ot_amount_provenance');
      }
    }

    if (
      (resolved.warnings.includes('negative_hours_clamped') ||
        resolved.warnings.includes('negative_stored_amount_clamped')) &&
      !warnings.includes('negative_input_clamped')
    ) {
      warnings.push('negative_input_clamped');
    }
    if (
      resolved.warnings.includes('exceeds_daily_limit_clamped') &&
      !warnings.includes('ot_hours_exceeded_daily_limit')
    ) {
      warnings.push('ot_hours_exceeded_daily_limit');
    }

    const entryWeeklyOffDay = resolveWeeklyOffDayForDate({
      versions: scopedVersions,
      referenceDate: entry.date,
      defaultWeeklyOffDay: weeklyOffDay,
    });
    const dayInfo = classifyDayDuty({
      date: entry.date,
      attendance: attForDate ?? null,
      overtime: entry,
      holidayEvents: scopedHolidayEvents,
      weeklyOffDay: entryWeeklyOffDay,
    });
    if (dayInfo.needsReview) {
      needsReviewDateSet.add(entry.date);
    }

    if (isOvertimeOnlyDutyRecord(entry, attForDate, entryWeeklyOffDay)) {
      fridayOvertimeDays += 1;
      fridayOvertimeHours += resolved.payableHours;
    } else if (dayInfo.isOrdinaryWeekdayOtOnly) {
      weekdayOtOnlyDays += 1;
      weekdayOtOnlyHours += resolved.payableHours;
    } else if (isGeneralDutyRecord(attForDate)) {
      generalDutyOtHours += resolved.payableHours;
    }
  }

  rawOtHours = roundCurrency(rawOtHours);
  otHours = roundCurrency(otHours);
  fridayOvertimeHours = roundCurrency(fridayOvertimeHours);
  weekdayOtOnlyHours = roundCurrency(weekdayOtOnlyHours);
  generalDutyOtHours = roundCurrency(generalDutyOtHours);
  otAmount = roundCurrency(otAmount);

  snackAllowance = roundCurrency(snackAllowance);
  nightAllowance = roundCurrency(nightAllowance);
  const snackAndNightAllowances = roundCurrency(snackAllowance + nightAllowance);

  const distinctOtRates = new Set<number>();
  const distinctSnackRates = new Set<number>();
  const distinctNightRates = new Set<number>();
  for (const entry of uniqueOvertime) {
    const b = otBreakdownsByDate[entry.date];
    if (!b || b.storedAmountProvenance === 'unknown_legacy') continue;
    if (b.payableHours > 0) {
      distinctOtRates.add(roundCurrency(b.appliedHourlyOtRate ?? b.hourlyOtRate));
    }
    if (entry.snack_bill) {
      distinctSnackRates.add(roundCurrency(b.snackAllowance));
    }
    if (entry.night_bill) {
      distinctNightRates.add(roundCurrency(b.nightAllowance));
    }
  }
  const hasMixedOtRates = distinctOtRates.size > 1;
  const hasMixedSnackRates = distinctSnackRates.size > 1;
  const hasMixedNightRates = distinctNightRates.size > 1;

  const generalDutyDays = uniqueAttendance.filter(
    (a) => !a.is_holiday_adjustment && isGeneralDutyRecord(a)
  ).length;
  const normalPresentDays = uniqueAttendance.filter(
    (a) => !a.is_holiday_adjustment && a.status === 'present' && !isGeneralDutyRecord(a)
  ).length;
  const fridayDutyDays = uniqueAttendance.filter(
    (a) => !a.is_holiday_adjustment && a.status === 'friday_duty' && !isGeneralDutyRecord(a)
  ).length;
  const holidayDutyDays = uniqueAttendance.filter(
    (a) => !a.is_holiday_adjustment && a.status === 'holiday_duty'
  ).length;
  const presentDays = normalPresentDays + generalDutyDays + fridayDutyDays + holidayDutyDays;
  const absentDays = uniqueAttendance.filter((a) => a.status === 'absent').length;

  const festivalCompensationEvaluation = evaluateFestivalHolidayDutyMonth({
    userId,
    monthYear,
    attendance: rawMonthAttendance,
    overtime: rawMonthOvertime,
    holidayEvents: scopedHolidayEvents,
    paySlips,
    precedingMonthInputsByDate: festivalCompensationInputsByDate,
    todayIso,
  });
  const suppressedFestivalDates = new Set(
    festivalCompensationEvaluation.suppressedLegacyHolidayDutyDates
  );
  if (
    festivalCompensationEvaluation.warnings.includes('festival_ot_only_needs_review') &&
    !warnings.includes('festival_ot_only_needs_review')
  ) {
    warnings.push('festival_ot_only_needs_review');
  }
  if (
    festivalCompensationEvaluation.warnings.includes('conflicting_attendance_on_festival_date') &&
    !warnings.includes('festival_attendance_conflict_needs_review')
  ) {
    warnings.push('festival_attendance_conflict_needs_review');
  }
  if (
    festivalCompensationEvaluation.substituteHolidaysPendingCount > 0 &&
    !warnings.includes('festival_substitute_holiday_pending')
  ) {
    warnings.push('festival_substitute_holiday_pending');
  }
  if (
    festivalCompensationEvaluation.festivalCompensationPendingDays > 0 &&
    !warnings.includes('festival_compensation_unverified')
  ) {
    warnings.push('festival_compensation_unverified');
  }

  // Legacy unlinked Friday Duty or Govt Holiday Duty (without adjustment) earns (Basic + DA)/30
  // Suppress legacy 1-day bonus on dates where confirmed Sec. 118(3) / manual festival compensation applies (zero double-counting).
  const unadjustedHolidayDutyDays = uniqueAttendance.filter(
    (a) => isExtraWageHolidayDutyRecord(a) && !suppressedFestivalDates.has(a.date)
  ).length;
  const holidayDutyBonus = calculateHolidayDutyBonus(
    basicWage,
    dearnessAllowance,
    unadjustedHolidayDutyDays
  );

  const festivalCompensationStatutoryConfirmed =
    festivalCompensationEvaluation.festivalCompensationStatutoryConfirmed;
  const festivalCompensationManualConfirmed =
    festivalCompensationEvaluation.festivalCompensationManualConfirmed;
  const festivalCompensationConfirmed =
    festivalCompensationEvaluation.festivalCompensationConfirmed;

  const allowances = roundCurrency(
    snackAndNightAllowances + holidayDutyBonus + festivalCompensationConfirmed
  );

  const attendanceBonusEval = evaluateAttendanceBonus({
    configuredAmount:
      hasCompleteMonthVersion && monthRefComp.attendanceBonus !== null
        ? monthRefComp.attendanceBonus
        : profile.attendance_bonus,
    qualifyingPresentDays: presentDays,
    absentDays,
    minPresentDays: attendanceBonusMinPresentDays,
  });
  const safeMinPresent = attendanceBonusEval.minPresentDays;
  const attendanceBonusEligible = attendanceBonusEval.eligible;
  const attendanceBonus = attendanceBonusEval.amount;

  const targetBonusEval = evaluateTargetBonus({
    configuredAmount:
      hasCompleteMonthVersion && monthRefComp.targetBonus !== null
        ? monthRefComp.targetBonus
        : manualTargetBonus,
    explicitEligible: targetBonusEligible,
  });
  const targetBonus = targetBonusEval.amount;
  const festivalBonus = includeFestivalBonus
    ? roundCurrency(
        toNonNegativeFinite(
          hasCompleteMonthVersion && monthRefComp.festivalBonus !== null
            ? monthRefComp.festivalBonus
            : profile.festival_bonus
        )
      )
    : 0;

  const absentDateSet = new Set(
    uniqueAttendance.filter((a) => a.status === 'absent').map((a) => a.date)
  );
  const { paidLeaveDays, unpaidLeaveDays } = reconcileMonthLeaveDays({
    monthYear,
    userId,
    leaves,
    leaveRules,
    absentDateSet,
  });

  const absenceDeduction = calculateAbsenceDeduction(basicWage, absentDays);
  const unpaidLeaveDeduction = calculateAbsenceDeduction(basicWage, unpaidLeaveDays);
  const festivalHolidayDutyDays = countFestivalHolidayDutiesInMonth(
    uniqueAttendance,
    scopedHolidayEvents,
    monthYear
  );

  const cleanAdvance = roundCurrency(toNonNegativeFinite(advanceDeduction));
  const cleanOther = roundCurrency(toNonNegativeFinite(otherDeduction));
  const deductions = roundCurrency(
    cleanAdvance + cleanOther + absenceDeduction + unpaidLeaveDeduction
  );

  const grossEarnings = roundCurrency(
    baseSalary + otAmount + allowances + attendanceBonus + targetBonus + festivalBonus
  );
  const netPay = roundCurrency(Math.max(0, grossEarnings - deductions));

  const midMonthAnalysis = midMonthAnalysisEarly;
  const hasMidMonthSalaryChange = midMonthAnalysis.salaryChanged;
  const hasMidMonthBonusChange =
    midMonthAnalysis.attendanceBonusChanged ||
    midMonthAnalysis.targetBonusChanged ||
    midMonthAnalysis.festivalBonusChanged;
  if (hasMidMonthSalaryChange && !warnings.includes('mid_month_salary_change_policy_required')) {
    warnings.push('mid_month_salary_change_policy_required');
  }
  if (hasMidMonthBonusChange && !warnings.includes('mid_month_bonus_change_policy_required')) {
    warnings.push('mid_month_bonus_change_policy_required');
  }

  return {
    userId,
    month: safeMonth,
    year: safeYear,
    monthYear,
    calendarDaysInMonth,
    baseSalary,
    basicWage,
    houseRent,
    medical,
    conveyance,
    food,
    dearnessAllowance,
    ...(adhocInterimAllowance > 0 ? { adhocInterimAllowance } : {}),
    rawOtHours,
    otHours,
    hourlyOtRate,
    otAmount,
    snackBillCount,
    nightBillCount,
    snackAllowance,
    nightAllowance,
    snackAndNightAllowances,
    allowances,
    holidayDutyBonus,
    presentDays,
    normalPresentDays,
    generalDutyDays,
    fridayDutyDays,
    holidayDutyDays,
    unadjustedHolidayDutyDays,
    fridayOvertimeDays,
    fridayOvertimeHours,
    weekdayOtOnlyDays,
    weekdayOtOnlyHours,
    generalDutyOtHours,
    needsReviewDates: Array.from(needsReviewDateSet).sort(),
    uncertainOtDates: Array.from(uncertainOtDateSet).sort(),
    otBreakdownsByDate,
    absentDays,
    attendanceBonusMinPresentDays: safeMinPresent,
    attendanceBonusConfigured: attendanceBonusEval.configuredAmount,
    attendanceBonusEligible,
    attendanceBonusStatus: attendanceBonusEval.status,
    attendanceBonus,
    hasMixedOtRates,
    hasMixedSnackRates,
    hasMixedNightRates,
    targetBonus,
    targetBonusConfigured: targetBonusEval.configuredAmount,
    targetBonusUnverifiedAmount: targetBonusEval.unverifiedAmount,
    targetBonusStatus: targetBonusEval.status,
    targetBonusPolicyVerified: targetBonusEval.policyVerified,
    festivalBonus,
    absenceDeduction,
    paidLeaveDays,
    unpaidLeaveDays,
    unpaidLeaveDeduction,
    advanceDeduction: cleanAdvance,
    otherDeduction: cleanOther,
    festivalHolidayDutyDays,
    festivalCompensationStatutoryConfirmed,
    festivalCompensationManualConfirmed,
    festivalCompensationConfirmed,
    festivalCompensationPendingDays:
      festivalCompensationEvaluation.festivalCompensationPendingDays,
    festivalSubstituteHolidaysPending:
      festivalCompensationEvaluation.substituteHolidaysPendingCount,
    festivalCompensationEvaluation,
    deductions,
    grossEarnings,
    netPay,
    ...(midMonthAnalysis.hasMidMonthChange
      ? {
          hasMidMonthSalaryChange,
          hasMidMonthBonusChange,
          compensationPeriods: midMonthAnalysis.periods,
        }
      : {}),
    validationWarnings: warnings,
  };
}

export interface PaySlipMonthSummary {
  monthYear: string;
  monthNumber: number;
  yearNumber: number;
  isCurrent: boolean;
  isPast: boolean;
  isFuture: boolean;
  hasLogs: boolean;
  hasData: boolean;
  isLocked: boolean;
  savedSlip?: PaySlip;
  estimatedNet: number | null;
  otHours: number;
  targetBonusUnverifiedAmount?: number;
  festivalCompensationConfirmed?: number;
  festivalCompensationPendingDays?: number;
  festivalSubstituteHolidaysPending?: number;
  hasConflict?: boolean;
  conflictDetail?: MonthlyPaySlipConflictDetail;
}

export function buildPaySlipMonthSummaries(params: {
  userId: string;
  selectedYear: number;
  currentMonthYear: string;
  profile: WorkerProfile;
  grade?: Pick<
    WageGrade,
    'basic_wage' | 'house_rent' | 'medical' | 'conveyance' | 'food' | 'unallocated_gross' | 'is_contractual_unverified'
  >;
  wageScheduleId?: WageScheduleId;
  attendance: AttendanceRecord[];
  overtime: OvertimeRecord[];
  leaves?: LeaveRequest[];
  leaveRules?: LeaveCategoryRule[];
  holidayEvents?: HolidayEvent[];
  weeklyOffDay?: number;
  paySlips: PaySlip[];
  attendanceBonusMinPresentDays?: number;
  workplaceSettingsVersions?: WorkplaceSettingsVersion[];
  festivalCompensationInputsByDate?: Record<string, FestivalSec119WageBasisInput>;
  todayIso?: string;
}): PaySlipMonthSummary[] {
  const {
    userId,
    selectedYear,
    currentMonthYear,
    profile,
    grade,
    wageScheduleId,
    attendance,
    overtime,
    leaves = [],
    leaveRules,
    holidayEvents = [],
    weeklyOffDay,
    paySlips,
    attendanceBonusMinPresentDays,
    workplaceSettingsVersions,
    festivalCompensationInputsByDate,
    todayIso,
  } = params;

  const [currentYearNum, currentMonthNum] = currentMonthYear.split('-').map(Number);

  const slipRecon = reconcileMonthlyPaySlips(paySlips, userId, {
    yearPrefix: `${selectedYear}-`,
  });
  const slipByMonth = slipRecon.resolvedByMonth;
  const conflictByMonth = new Map(slipRecon.conflictDetails.map((d) => [d.monthYear, d]));

  const months: PaySlipMonthSummary[] = [];

  for (let m = 12; m >= 1; m--) {
    const monthYear = `${selectedYear}-${String(m).padStart(2, '0')}`;
    const isCurrent = monthYear === currentMonthYear;
    const isPast =
      selectedYear < currentYearNum || (selectedYear === currentYearNum && m < currentMonthNum);
    const isFuture =
      selectedYear > currentYearNum || (selectedYear === currentYearNum && m > currentMonthNum);

    const conflictDetail = conflictByMonth.get(monthYear);
    if (conflictDetail) {
      months.push({
        monthYear,
        monthNumber: m,
        yearNumber: selectedYear,
        isCurrent,
        isPast,
        isFuture,
        hasLogs:
          attendance.some(
            (a) => matchesScopedUser(a.user_id, userId) && a.date.startsWith(monthYear)
          ) ||
          overtime.some(
            (o) => matchesScopedUser(o.user_id, userId) && o.date.startsWith(monthYear)
          ),
        hasData: true,
        isLocked: false,
        savedSlip: undefined,
        estimatedNet: null,
        otHours: 0,
        hasConflict: true,
        conflictDetail,
      });
      continue;
    }

    const savedSlip = slipByMonth.get(monthYear);
    const hasLogs =
      attendance.some(
        (a) => matchesScopedUser(a.user_id, userId) && a.date.startsWith(monthYear)
      ) ||
      overtime.some(
        (o) => matchesScopedUser(o.user_id, userId) && o.date.startsWith(monthYear)
      );
    const hasData = Boolean(savedSlip) || hasLogs;
    const isLocked = Boolean(savedSlip && savedSlip.locked !== false);

    if (!hasData) {
      months.push({
        monthYear,
        monthNumber: m,
        yearNumber: selectedYear,
        isCurrent,
        isPast,
        isFuture,
        hasLogs: false,
        hasData: false,
        isLocked: false,
        savedSlip: undefined,
        estimatedNet: null,
        otHours: 0,
      });
      continue;
    }

    // Never silently recalculate locked historical pay slips
    if (savedSlip) {
      months.push({
        monthYear,
        monthNumber: m,
        yearNumber: selectedYear,
        isCurrent,
        isPast,
        isFuture,
        hasLogs,
        hasData: true,
        isLocked,
        savedSlip,
        estimatedNet: roundCurrency(toNonNegativeFinite(savedSlip.net_salary)),
        otHours: roundCurrency(toNonNegativeFinite(savedSlip.ot_hours)),
      });
      continue;
    }

    const liveCalc = calculateMonthSalary(userId, m, selectedYear, {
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
      attendanceBonusMinPresentDays,
      workplaceSettingsVersions,
      paySlips,
      festivalCompensationInputsByDate,
      todayIso,
    });

    months.push({
      monthYear,
      monthNumber: m,
      yearNumber: selectedYear,
      isCurrent,
      isPast,
      isFuture,
      hasLogs,
      hasData: true,
      isLocked: false,
      savedSlip: undefined,
      estimatedNet: liveCalc.netPay,
      otHours: liveCalc.otHours,
      targetBonusUnverifiedAmount: liveCalc.targetBonusUnverifiedAmount ?? 0,
      festivalCompensationConfirmed: liveCalc.festivalCompensationConfirmed,
      festivalCompensationPendingDays: liveCalc.festivalCompensationPendingDays,
      festivalSubstituteHolidaysPending: liveCalc.festivalSubstituteHolidaysPending,
    });
  }

  return months;
}
