import type {
  AttendanceRecord,
  HolidayEvent,
  OvertimeRecord,
  WageGrade,
  WorkerProfile,
  WorkplaceSettingsVersion,
} from '../types/rmg';
import {
  calculateDailyEarningBreakdown,
  type DailyEarningBreakdown,
} from './calculations';
import {
  classifyDayDuty,
  type DayDutyClassificationResult,
  isGeneralDutyRecord,
  isOvertimeOnlyDutyRecord,
} from './fridayDutyEngine';
import {
  DEFAULT_NIGHT_BILL_BDT,
  DEFAULT_SNACK_BILL_BDT,
  type AuthoritativeOvertimeBreakdown,
  type OtCalculationMode,
  deduplicateAttendanceByDate,
  deduplicateOvertimeByDate,
  resolveEffectiveHourlyOtRate,
  resolveOvertimeEntryBreakdown,
  roundCurrency,
} from './salaryCore';
import {
  type ResolvedDateCompensation,
  resolveAllowanceRatesForDate,
  resolveCompensationForDate,
  resolveWeeklyOffDayForDate,
} from './workplaceSettingsResolver';

export function resolveHistoricalGradeForDate<
  T extends Pick<WageGrade, 'basic_wage' | 'house_rent' | 'medical' | 'conveyance' | 'food'> &
    Partial<Pick<WageGrade, 'unallocated_gross'>>,
>(fallbackGrade: T, entryComp: ResolvedDateCompensation | null): T {
  if (
    !entryComp ||
    !entryComp.hasVersionedCompensation ||
    entryComp.basicWage === null
  ) {
    return fallbackGrade;
  }
  const basic = entryComp.basicWage;
  const houseRent = entryComp.houseRent ?? 0;
  const medical = entryComp.medical ?? 0;
  const conveyance = entryComp.conveyance ?? 0;
  const food = entryComp.food ?? 0;
  const componentSum = roundCurrency(basic + houseRent + medical + conveyance + food);
  const isContractual =
    entryComp.activeVersion?.compensation.wage_basis === 'contractual';
  const nextUnallocated =
    isContractual && entryComp.baseSalary !== null
      ? roundCurrency(Math.max(0, entryComp.baseSalary - componentSum))
      : fallbackGrade.unallocated_gross;
  return {
    ...fallbackGrade,
    basic_wage: basic,
    house_rent: houseRent,
    medical,
    conveyance,
    food,
    ...(nextUnallocated !== undefined ? { unallocated_gross: nextUnallocated } : {}),
  };
}

export interface UnifiedDayLog {
  date: string;
  att?: AttendanceRecord;
  ot?: OvertimeRecord;
  otBreakdown?: AuthoritativeOvertimeBreakdown;
  breakdown: DailyEarningBreakdown;
  classification: DayDutyClassificationResult;
}

export interface MonthLogGroup {
  monthYear: string;
  logs: UnifiedDayLog[];
  rawTotalOtHours: number;
  totalOtHours: number;
  totalEarned: number;
  presentCount: number;
  generalDutyCount: number;
  fridayOvertimeOnlyCount: number;
  weekdayOtOnlyCount: number;
  needsReviewCount: number;
  uncertainOtCount: number;
}

export function buildMonthlyGroupedHistory(params: {
  attendance: AttendanceRecord[];
  overtime: OvertimeRecord[];
  grade: WageGrade;
  holidayEvents?: HolidayEvent[];
  weeklyOffDay?: number;
  workplaceSettingsVersions?: WorkplaceSettingsVersion[];
  dearnessAllowance?: number | null;
  hourlyOtRate?: number;
  snackRate?: number;
  nightRate?: number;
  otCalculationMode?: OtCalculationMode;
  profile?: Partial<WorkerProfile>;
  userId?: string;
}): MonthLogGroup[] {
  const {
    attendance,
    overtime,
    grade,
    holidayEvents = [],
    weeklyOffDay = 5,
    workplaceSettingsVersions = [],
    dearnessAllowance = 0,
    snackRate = DEFAULT_SNACK_BILL_BDT,
    nightRate = DEFAULT_NIGHT_BILL_BDT,
    otCalculationMode = 'auto',
    profile,
    userId,
  } = params;

  const effectiveHourlyOtRate =
    typeof params.hourlyOtRate === 'number' && Number.isFinite(params.hourlyOtRate) && params.hourlyOtRate >= 0
      ? params.hourlyOtRate
      : resolveEffectiveHourlyOtRate({
          basicWage: grade.basic_wage,
          isContractualUnverified: grade.is_contractual_unverified,
        });

  const attMap = deduplicateAttendanceByDate(attendance);
  const otMap = deduplicateOvertimeByDate(overtime);

  const allDates = Array.from(new Set([...attMap.keys(), ...otMap.keys()])).sort((a, b) =>
    b.localeCompare(a)
  );

  const groupMap = new Map<string, MonthLogGroup>();

  for (const date of allDates) {
    const monthYear = date.slice(0, 7);
    const att = attMap.get(date);
    const ot = otMap.get(date);
    const dateWeeklyOffDay = resolveWeeklyOffDayForDate({
      versions: workplaceSettingsVersions,
      referenceDate: date,
      defaultWeeklyOffDay: weeklyOffDay,
    });
    const entryComp =
      workplaceSettingsVersions.length > 0
        ? resolveCompensationForDate({
            versions: workplaceSettingsVersions,
            referenceDate: date,
            userId,
            profileFallback: profile ?? {
              snack_bill_rate: snackRate,
              night_bill_rate: nightRate,
              dearness_allowance: dearnessAllowance ?? undefined,
            },
            gradeFallback: grade,
            defaultSnackRate: DEFAULT_SNACK_BILL_BDT,
            defaultNightRate: DEFAULT_NIGHT_BILL_BDT,
          })
        : null;
    const entryRates =
      workplaceSettingsVersions.length > 0
        ? resolveAllowanceRatesForDate({
            versions: workplaceSettingsVersions,
            referenceDate: date,
            profileSnackRate: snackRate,
            profileNightRate: nightRate,
            defaultSnackRate: DEFAULT_SNACK_BILL_BDT,
            defaultNightRate: DEFAULT_NIGHT_BILL_BDT,
          })
        : { snackRate, nightRate };
    const otBreakdown = ot
      ? resolveOvertimeEntryBreakdown({
          entry: ot,
          hourlyOtRate: entryComp?.hourlyOtRate ?? effectiveHourlyOtRate,
          snackRate: entryComp?.snackRate ?? entryRates.snackRate,
          nightRate: entryComp?.nightRate ?? entryRates.nightRate,
          mode: otCalculationMode,
          hasGrade: !grade.is_contractual_unverified,
        })
      : undefined;
    const classification = classifyDayDuty({
      date,
      attendance: att ?? null,
      overtime: ot ?? null,
      holidayEvents,
      weeklyOffDay: dateWeeklyOffDay,
    });
    const effectiveDayGrade = resolveHistoricalGradeForDate(grade, entryComp);
    const effectiveDayDa =
      entryComp && entryComp.hasVersionedCompensation
        ? entryComp.dearnessAllowance
        : dearnessAllowance;
    const breakdown = calculateDailyEarningBreakdown({
      status: att?.status,
      date,
      isHolidayAdjustment: att?.is_holiday_adjustment ?? false,
      dutyType: att?.duty_type,
      alternativeHolidayDate: att?.alternative_holiday_date,
      overtimeDutyType: ot?.duty_type,
      weeklyOffDay: dateWeeklyOffDay,
      grade: effectiveDayGrade,
      dearnessAllowance: effectiveDayDa,
      otEarned: otBreakdown?.finalRecognizedOtAmount ?? 0,
    });

    let group = groupMap.get(monthYear);
    if (!group) {
      group = {
        monthYear,
        logs: [],
        rawTotalOtHours: 0,
        totalOtHours: 0,
        totalEarned: 0,
        presentCount: 0,
        generalDutyCount: 0,
        fridayOvertimeOnlyCount: 0,
        weekdayOtOnlyCount: 0,
        needsReviewCount: 0,
        uncertainOtCount: 0,
      };
      groupMap.set(monthYear, group);
    }

    group.logs.push({ date, att, ot, otBreakdown, breakdown, classification });
    group.rawTotalOtHours = roundCurrency(group.rawTotalOtHours + (otBreakdown?.rawHours ?? 0));
    group.totalOtHours = roundCurrency(group.totalOtHours + (otBreakdown?.payableHours ?? 0));
    group.totalEarned = roundCurrency(group.totalEarned + breakdown.total);
    if (
      att &&
      !att.is_holiday_adjustment &&
      (att.status === 'present' ||
        att.status === 'friday_duty' ||
        att.status === 'holiday_duty' ||
        isGeneralDutyRecord(att))
    ) {
      group.presentCount += 1;
    }
    if (isGeneralDutyRecord(att)) {
      group.generalDutyCount += 1;
    }
    if (isOvertimeOnlyDutyRecord(ot, att, dateWeeklyOffDay)) {
      group.fridayOvertimeOnlyCount += 1;
    } else if (classification.isOrdinaryWeekdayOtOnly) {
      group.weekdayOtOnlyCount += 1;
    }
    if (classification.needsReview) {
      group.needsReviewCount += 1;
    }
    if (otBreakdown?.storedAmountProvenance === 'unknown_legacy') {
      group.uncertainOtCount += 1;
    }
  }

  return Array.from(groupMap.values()).sort((a, b) => b.monthYear.localeCompare(a.monthYear));
}
