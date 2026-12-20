import type { AttendanceRecord, HolidayEvent, OvertimeRecord, WageGrade } from '../types/rmg';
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
import { deduplicateAttendanceByDate, deduplicateOvertimeByDate } from './salaryCore';

export interface UnifiedDayLog {
  date: string;
  att?: AttendanceRecord;
  ot?: OvertimeRecord;
  breakdown: DailyEarningBreakdown;
  classification: DayDutyClassificationResult;
}

export interface MonthLogGroup {
  monthYear: string;
  logs: UnifiedDayLog[];
  totalOtHours: number;
  totalEarned: number;
  presentCount: number;
  generalDutyCount: number;
  fridayOvertimeOnlyCount: number;
  weekdayOtOnlyCount: number;
  needsReviewCount: number;
}

export function buildMonthlyGroupedHistory(params: {
  attendance: AttendanceRecord[];
  overtime: OvertimeRecord[];
  grade: WageGrade;
  holidayEvents?: HolidayEvent[];
  weeklyOffDay?: number;
}): MonthLogGroup[] {
  const { attendance, overtime, grade, holidayEvents = [], weeklyOffDay = 5 } = params;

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
    const classification = classifyDayDuty({
      date,
      attendance: att ?? null,
      overtime: ot ?? null,
      holidayEvents,
      weeklyOffDay,
    });
    const breakdown = calculateDailyEarningBreakdown({
      status: att?.status,
      date,
      isHolidayAdjustment: att?.is_holiday_adjustment ?? false,
      dutyType: att?.duty_type,
      alternativeHolidayDate: att?.alternative_holiday_date,
      overtimeDutyType: ot?.duty_type,
      weeklyOffDay,
      grade,
      otEarned: ot?.calculated_amount ?? 0,
    });

    let group = groupMap.get(monthYear);
    if (!group) {
      group = {
        monthYear,
        logs: [],
        totalOtHours: 0,
        totalEarned: 0,
        presentCount: 0,
        generalDutyCount: 0,
        fridayOvertimeOnlyCount: 0,
        weekdayOtOnlyCount: 0,
        needsReviewCount: 0,
      };
      groupMap.set(monthYear, group);
    }

    group.logs.push({ date, att, ot, breakdown, classification });
    group.totalOtHours = Number((group.totalOtHours + (ot?.hours ?? 0)).toFixed(2));
    group.totalEarned = Number((group.totalEarned + breakdown.total).toFixed(2));
    if (
      att &&
      !att.is_holiday_adjustment &&
      (att.status === 'present' ||
        att.status === 'friday_duty' ||
        att.status === 'holiday_duty')
    ) {
      group.presentCount += 1;
    }
    if (isGeneralDutyRecord(att)) {
      group.generalDutyCount += 1;
    }
    if (isOvertimeOnlyDutyRecord(ot, att, weeklyOffDay)) {
      group.fridayOvertimeOnlyCount += 1;
    } else if (classification.isOrdinaryWeekdayOtOnly) {
      group.weekdayOtOnlyCount += 1;
    }
    if (classification.needsReview) {
      group.needsReviewCount += 1;
    }
  }

  return Array.from(groupMap.values()).sort((a, b) => b.monthYear.localeCompare(a.monthYear));
}
