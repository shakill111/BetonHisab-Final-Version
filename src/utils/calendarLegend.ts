import type {
  AttendanceRecord,
  HolidayEvent,
  LeaveRequest,
  OvertimeRecord,
  WorkplaceSettingsVersion,
} from '../types/rmg';
import {
  type CalendarDayClassification,
  classifyCalendarDay,
  getHolidayEventsByDateMap,
  getLeavesByDateMap,
} from './leaveHolidayEngine';
import { getMonthCalendarDays, parseIsoDateParts } from './dateHelpers';
import {
  deduplicateAttendanceByDate,
  deduplicateOvertimeByDate,
  scopeRecordsByOwner,
} from './salaryCore';
import { resolveWeeklyOffDayForDate } from './workplaceSettingsResolver';

export type CalendarLegendKey =
  | 'present'
  | 'general_duty'
  | 'friday_ot'
  | 'absent'
  | 'weekly_off'
  | 'alt_holiday'
  | 'govt_holiday'
  | 'festival_holiday'
  | 'factory_holiday'
  | 'comp_weekly_holiday'
  | 'leave'
  | 'unpaid_leave';

export type CalendarLegendGroupKey = 'duty' | 'holidays' | 'leaves';

export interface CalendarLegendItemMeta {
  key: CalendarLegendKey;
  group: CalendarLegendGroupKey;
  labelKey: string;
  swatchClass: string;
  iconTileClass: string;
  activeIconTileClass: string;
  activeCellClass: string;
  activeAccentBarClass: string;
  countTextClass: string;
  activeButtonClass: string;
  activeBadgeClass: string;
}

export interface CalendarLegendGroupMeta {
  key: CalendarLegendGroupKey;
  titleKey: string;
  items: readonly CalendarLegendItemMeta[];
}

export const CALENDAR_LEGEND_ITEMS: readonly CalendarLegendItemMeta[] = [
  // Duty & Attendance (2x2)
  {
    key: 'present',
    group: 'duty',
    labelKey: 'fridayDuty.legendNormalPresent',
    swatchClass: 'bg-[#75E900] dark:bg-[#B8FF35] border-[#52A800]/50 dark:border-[#B8FF35]',
    iconTileClass: 'bg-[#75E900]/15 dark:bg-[#B8FF35]/12 text-[#4D8F00] dark:text-[#B8FF35]',
    activeIconTileClass: 'bg-[#75E900] dark:bg-[#B8FF35] text-[#090D0A]',
    activeCellClass: 'bg-[#75E900]/12 dark:bg-[#B8FF35]/10',
    activeAccentBarClass: 'bg-[#67C500] dark:bg-[#B8FF35]',
    countTextClass: 'text-[#4D8F00] dark:text-[#B8FF35]',
    activeButtonClass:
      'border-[#5DA800] dark:border-[#B8FF35] bg-[#75E900]/14 dark:bg-[#B8FF35]/12 text-[var(--text-primary)]',
    activeBadgeClass: 'bg-[#67C500] dark:bg-[#B8FF35] text-[#090D0A]',
  },
  {
    key: 'general_duty',
    group: 'duty',
    labelKey: 'fridayDuty.legendGeneralDuty',
    swatchClass: 'bg-[#0EA5E9] dark:bg-[#38BDF8] border-[#0284C7]/50 dark:border-[#38BDF8]',
    iconTileClass: 'bg-[#0EA5E9]/14 dark:bg-[#38BDF8]/12 text-[#0284C7] dark:text-[#38BDF8]',
    activeIconTileClass: 'bg-[#0EA5E9] dark:bg-[#38BDF8] text-white dark:text-[#04141D]',
    activeCellClass: 'bg-[#0EA5E9]/12 dark:bg-[#38BDF8]/12',
    activeAccentBarClass: 'bg-[#0284C7] dark:bg-[#38BDF8]',
    countTextClass: 'text-[#0284C7] dark:text-[#38BDF8]',
    activeButtonClass:
      'border-[#0284C7] dark:border-[#38BDF8] bg-[#0EA5E9]/14 dark:bg-[#38BDF8]/14 text-[var(--text-primary)]',
    activeBadgeClass: 'bg-[#0284C7] dark:bg-[#38BDF8] text-white dark:text-[#04141D]',
  },
  {
    key: 'friday_ot',
    group: 'duty',
    labelKey: 'fridayDuty.legendFridayOtOnly',
    swatchClass: 'bg-[#FF8A24] border-[#C2410C]/45 dark:border-[#FFA754]',
    iconTileClass: 'bg-[#FF8A24]/15 dark:bg-[#FF8A24]/14 text-[#C2410C] dark:text-[#FFA754]',
    activeIconTileClass: 'bg-[#EA580C] dark:bg-[#FF8A24] text-white dark:text-[#090D0A]',
    activeCellClass: 'bg-[#FF8A24]/12 dark:bg-[#FF8A24]/12',
    activeAccentBarClass: 'bg-[#EA580C] dark:bg-[#FF8A24]',
    countTextClass: 'text-[#C2410C] dark:text-[#FFA754]',
    activeButtonClass:
      'border-[#EA580C] dark:border-[#FF8A24] bg-[#FF8A24]/15 dark:bg-[#FF8A24]/16 text-[var(--text-primary)]',
    activeBadgeClass: 'bg-[#EA580C] dark:bg-[#FF8A24] text-white dark:text-[#090D0A]',
  },
  {
    key: 'absent',
    group: 'duty',
    labelKey: 'fridayDuty.legendAbsent',
    swatchClass: 'bg-[#E5484D] border-[#B91C1C]/45 dark:border-[#F27E82]',
    iconTileClass: 'bg-[#E5484D]/14 dark:bg-[#E5484D]/14 text-[#C92A2F] dark:text-[#F27E82]',
    activeIconTileClass: 'bg-[#E5484D] text-white',
    activeCellClass: 'bg-[#E5484D]/12 dark:bg-[#E5484D]/12',
    activeAccentBarClass: 'bg-[#E5484D]',
    countTextClass: 'text-[#C92A2F] dark:text-[#F27E82]',
    activeButtonClass:
      'border-[#E5484D] bg-[#E5484D]/14 dark:bg-[#E5484D]/16 text-[var(--text-primary)]',
    activeBadgeClass: 'bg-[#E5484D] text-white',
  },

  // Weekly Off & Holidays (3x2)
  {
    key: 'weekly_off',
    group: 'holidays',
    labelKey: 'fridayDuty.legendWeeklyOff',
    swatchClass:
      'bg-[#CBD5E1] dark:bg-[#334155] border-[#64748B]/60 dark:border-[#64748B]',
    iconTileClass: 'bg-[#64748B]/14 dark:bg-[#64748B]/20 text-[#475569] dark:text-[#CBD5E1]',
    activeIconTileClass: 'bg-[#475569] dark:bg-[#94A3B8] text-white dark:text-[#090D0A]',
    activeCellClass: 'bg-[#64748B]/12 dark:bg-[#64748B]/16',
    activeAccentBarClass: 'bg-[#475569] dark:bg-[#94A3B8]',
    countTextClass: 'text-[#475569] dark:text-[#CBD5E1]',
    activeButtonClass:
      'border-[#64748B] dark:border-[#94A3B8] bg-[#64748B]/14 dark:bg-[#64748B]/22 text-[var(--text-primary)]',
    activeBadgeClass: 'bg-[#475569] dark:bg-[#94A3B8] text-white dark:text-[#090D0A]',
  },
  {
    key: 'alt_holiday',
    group: 'holidays',
    labelKey: 'fridayDuty.legendAltHoliday',
    swatchClass: 'bg-[#A855F7] border-[#7E22CE]/50 dark:border-[#C084FC]',
    iconTileClass: 'bg-[#A855F7]/14 dark:bg-[#A855F7]/16 text-[#7E22CE] dark:text-[#D8B4FE]',
    activeIconTileClass: 'bg-[#9333EA] dark:bg-[#C084FC] text-white dark:text-[#1E0A33]',
    activeCellClass: 'bg-[#A855F7]/12 dark:bg-[#A855F7]/14',
    activeAccentBarClass: 'bg-[#9333EA] dark:bg-[#C084FC]',
    countTextClass: 'text-[#7E22CE] dark:text-[#D8B4FE]',
    activeButtonClass:
      'border-[#9333EA] dark:border-[#C084FC] bg-[#A855F7]/14 dark:bg-[#A855F7]/18 text-[var(--text-primary)]',
    activeBadgeClass: 'bg-[#9333EA] dark:bg-[#C084FC] text-white dark:text-[#1E0A33]',
  },
  {
    key: 'govt_holiday',
    group: 'holidays',
    labelKey: 'fridayDuty.legendGovtHoliday',
    swatchClass:
      'bg-[#090D0A] dark:bg-[#1E2921] border-[#090D0A] dark:border-[#B8FF35]',
    iconTileClass: 'bg-[#090D0A]/10 dark:bg-[#222E25] text-[#090D0A] dark:text-[#C9F47A]',
    activeIconTileClass: 'bg-[#090D0A] dark:bg-[#B8FF35] text-[#B8FF35] dark:text-[#090D0A]',
    activeCellClass: 'bg-[#090D0A]/8 dark:bg-[#222E25]/85',
    activeAccentBarClass: 'bg-[#090D0A] dark:bg-[#B8FF35]',
    countTextClass: 'text-[#090D0A] dark:text-[#C9F47A]',
    activeButtonClass:
      'border-[#090D0A] dark:border-[#B8FF35] bg-[#090D0A]/10 dark:bg-[#222B24] text-[var(--text-primary)]',
    activeBadgeClass: 'bg-[#090D0A] dark:bg-[#B8FF35] text-[#B8FF35] dark:text-[#090D0A]',
  },
  {
    key: 'festival_holiday',
    group: 'holidays',
    labelKey: 'leaves.legendFestivalHoliday',
    swatchClass: 'bg-[#D97706] dark:bg-[#F59E0B] border-[#92400E]/45 dark:border-[#FCD34D]',
    iconTileClass: 'bg-[#D97706]/14 dark:bg-[#F59E0B]/14 text-[#B45309] dark:text-[#FCD34D]',
    activeIconTileClass: 'bg-[#D97706] dark:bg-[#FBBF24] text-white dark:text-[#1C1202]',
    activeCellClass: 'bg-[#D97706]/12 dark:bg-[#F59E0B]/12',
    activeAccentBarClass: 'bg-[#D97706] dark:bg-[#FBBF24]',
    countTextClass: 'text-[#B45309] dark:text-[#FCD34D]',
    activeButtonClass:
      'border-[#D97706] dark:border-[#FBBF24] bg-[#D97706]/14 dark:bg-[#D97706]/18 text-[var(--text-primary)]',
    activeBadgeClass: 'bg-[#D97706] dark:bg-[#FBBF24] text-white dark:text-[#1C1202]',
  },
  {
    key: 'factory_holiday',
    group: 'holidays',
    labelKey: 'leaves.legendFactoryHoliday',
    swatchClass: 'bg-[#4F46E5] dark:bg-[#6366F1] border-[#3730A3]/45 dark:border-[#A5B4FC]',
    iconTileClass: 'bg-[#4F46E5]/14 dark:bg-[#6366F1]/16 text-[#4338CA] dark:text-[#A5B4FC]',
    activeIconTileClass: 'bg-[#4F46E5] dark:bg-[#818CF8] text-white dark:text-[#0F1033]',
    activeCellClass: 'bg-[#4F46E5]/12 dark:bg-[#6366F1]/14',
    activeAccentBarClass: 'bg-[#4F46E5] dark:bg-[#818CF8]',
    countTextClass: 'text-[#4338CA] dark:text-[#A5B4FC]',
    activeButtonClass:
      'border-[#4F46E5] dark:border-[#818CF8] bg-[#4F46E5]/14 dark:bg-[#4F46E5]/18 text-[var(--text-primary)]',
    activeBadgeClass: 'bg-[#4F46E5] dark:bg-[#818CF8] text-white dark:text-[#0F1033]',
  },
  {
    key: 'comp_weekly_holiday',
    group: 'holidays',
    labelKey: 'leaves.legendCompWeeklyHoliday',
    swatchClass: 'bg-[#0891B2] dark:bg-[#06B6D4] border-[#155E75]/45 dark:border-[#67E8F9]',
    iconTileClass: 'bg-[#0891B2]/14 dark:bg-[#06B6D4]/14 text-[#0E7490] dark:text-[#67E8F9]',
    activeIconTileClass: 'bg-[#0891B2] dark:bg-[#22D3EE] text-white dark:text-[#062027]',
    activeCellClass: 'bg-[#0891B2]/12 dark:bg-[#06B6D4]/12',
    activeAccentBarClass: 'bg-[#0891B2] dark:bg-[#22D3EE]',
    countTextClass: 'text-[#0E7490] dark:text-[#67E8F9]',
    activeButtonClass:
      'border-[#0891B2] dark:border-[#22D3EE] bg-[#0891B2]/14 dark:bg-[#0891B2]/18 text-[var(--text-primary)]',
    activeBadgeClass: 'bg-[#0891B2] dark:bg-[#22D3EE] text-white dark:text-[#062027]',
  },

  // Leaves (1x2)
  {
    key: 'leave',
    group: 'leaves',
    labelKey: 'fridayDuty.legendLeave',
    swatchClass: 'bg-[#14B8A6] border-[#0F766E]/45 dark:border-[#5EEAD4]',
    iconTileClass: 'bg-[#14B8A6]/14 dark:bg-[#14B8A6]/14 text-[#0F766E] dark:text-[#5EEAD4]',
    activeIconTileClass: 'bg-[#0D9488] dark:bg-[#2DD4BF] text-white dark:text-[#04211E]',
    activeCellClass: 'bg-[#14B8A6]/12 dark:bg-[#14B8A6]/12',
    activeAccentBarClass: 'bg-[#0D9488] dark:bg-[#2DD4BF]',
    countTextClass: 'text-[#0F766E] dark:text-[#5EEAD4]',
    activeButtonClass:
      'border-[#0D9488] dark:border-[#2DD4BF] bg-[#14B8A6]/14 dark:bg-[#14B8A6]/18 text-[var(--text-primary)]',
    activeBadgeClass: 'bg-[#0D9488] dark:bg-[#2DD4BF] text-white dark:text-[#04211E]',
  },
  {
    key: 'unpaid_leave',
    group: 'leaves',
    labelKey: 'leaves.legendUnpaidLeave',
    swatchClass: 'bg-[#E11D48] border-[#9F1239]/45 dark:border-[#FDA4AF]',
    iconTileClass: 'bg-[#E11D48]/14 dark:bg-[#E11D48]/14 text-[#BE123C] dark:text-[#FDA4AF]',
    activeIconTileClass: 'bg-[#E11D48] dark:bg-[#FB7185] text-white dark:text-[#2D040E]',
    activeCellClass: 'bg-[#E11D48]/12 dark:bg-[#E11D48]/12',
    activeAccentBarClass: 'bg-[#E11D48] dark:bg-[#FB7185]',
    countTextClass: 'text-[#BE123C] dark:text-[#FDA4AF]',
    activeButtonClass:
      'border-[#E11D48] dark:border-[#FB7185] bg-[#E11D48]/14 dark:bg-[#E11D48]/18 text-[var(--text-primary)]',
    activeBadgeClass: 'bg-[#E11D48] dark:bg-[#FB7185] text-white dark:text-[#2D040E]',
  },
] as const;

export const CALENDAR_LEGEND_GROUPS: readonly CalendarLegendGroupMeta[] = [
  {
    key: 'duty',
    titleKey: 'history.legendGroupDuty',
    items: CALENDAR_LEGEND_ITEMS.filter((item) => item.group === 'duty'),
  },
  {
    key: 'holidays',
    titleKey: 'history.legendGroupHolidays',
    items: CALENDAR_LEGEND_ITEMS.filter((item) => item.group === 'holidays'),
  },
  {
    key: 'leaves',
    titleKey: 'history.legendGroupLeaves',
    items: CALENDAR_LEGEND_ITEMS.filter((item) => item.group === 'leaves'),
  },
] as const;

export const CALENDAR_LEGEND_META_BY_KEY: Record<CalendarLegendKey, CalendarLegendItemMeta> =
  CALENDAR_LEGEND_ITEMS.reduce(
    (acc, item) => {
      acc[item.key] = item;
      return acc;
    },
    {} as Record<CalendarLegendKey, CalendarLegendItemMeta>
  );

export interface ResolveCalendarLegendKeyInput {
  dayClass: CalendarDayClassification;
  hasLinkedAltHoliday: boolean;
  isApprovedLeave: boolean;
  isWeeklyOff: boolean;
}

/**
 * Resolves a calendar day's primary legend filter key using the exact same
 * precedence order as HistoryPage calendar cell rendering.
 * Note: 5h+ OT flame styling is an overlay on top of the day's status,
 * so days with heavy OT still match their underlying duty category.
 */
export function resolveCalendarLegendKey({
  dayClass,
  hasLinkedAltHoliday,
  isApprovedLeave,
  isWeeklyOff,
}: ResolveCalendarLegendKeyInput): CalendarLegendKey | null {
  if (dayClass === 'general_duty') return 'general_duty';
  if (dayClass === 'overtime_only_duty' || dayClass === 'friday_duty_legacy') return 'friday_ot';
  if (dayClass === 'present') return 'present';
  if (dayClass === 'absent') return 'absent';
  if (dayClass === 'holiday_duty_legacy' || dayClass === 'government_holiday') return 'govt_holiday';
  if (dayClass === 'festival_holiday') return 'festival_holiday';
  if (dayClass === 'factory_declared_holiday') return 'factory_holiday';
  if (dayClass === 'compensatory_weekly_holiday') return 'comp_weekly_holiday';
  if (dayClass === 'alternative_holiday' || hasLinkedAltHoliday) return 'alt_holiday';
  if (dayClass === 'unpaid_leave') return 'unpaid_leave';
  if (
    dayClass === 'casual_leave' ||
    dayClass === 'sick_leave' ||
    dayClass === 'earned_leave' ||
    dayClass === 'maternity_leave' ||
    dayClass === 'custom_leave' ||
    isApprovedLeave
  ) {
    return 'leave';
  }
  if (dayClass === 'weekly_off' || isWeeklyOff) return 'weekly_off';
  return null;
}

export function createEmptyLegendCounts(): Record<CalendarLegendKey, number> {
  return {
    present: 0,
    general_duty: 0,
    friday_ot: 0,
    absent: 0,
    weekly_off: 0,
    alt_holiday: 0,
    govt_holiday: 0,
    festival_holiday: 0,
    factory_holiday: 0,
    comp_weekly_holiday: 0,
    leave: 0,
    unpaid_leave: 0,
  };
}

export function countCalendarLegendMatches(
  legendKeys: Iterable<CalendarLegendKey | null>
): Record<CalendarLegendKey, number> {
  const counts = createEmptyLegendCounts();
  for (const key of legendKeys) {
    if (key !== null) {
      counts[key] += 1;
    }
  }
  return counts;
}

export function toggleCalendarLegendFilter(
  current: CalendarLegendKey | null,
  clicked: CalendarLegendKey
): CalendarLegendKey | null {
  return current === clicked ? null : clicked;
}

export type AttendanceStripDayStatus =
  | 'present'
  | 'absent'
  | 'leave'
  | 'holiday'
  | 'off'
  | 'unmarked'
  | 'future';

export interface AttendanceStripDay {
  day: number;
  date: string;
  status: AttendanceStripDayStatus;
  isToday: boolean;
}

export interface BuildMonthlyAttendanceStripInput {
  monthYear: string;
  todayIso: string;
  userId?: string | null;
  attendance: AttendanceRecord[];
  overtime?: OvertimeRecord[];
  leaves?: LeaveRequest[];
  holidayEvents?: HolidayEvent[];
  weeklyOffDay?: number;
  workplaceSettingsVersions?: WorkplaceSettingsVersion[];
}

/**
 * Builds an ordered day-by-day status strip covering every calendar day of `monthYear`
 * (28 / 29 / 30 / 31 days) using the same ownership scoping, deduplication, and day
 * classification rules as the monthly payroll engine and History calendar.
 */
export function buildMonthlyAttendanceStrip({
  monthYear,
  todayIso,
  userId,
  attendance,
  overtime = [],
  leaves = [],
  holidayEvents = [],
  weeklyOffDay = 5,
  workplaceSettingsVersions = [],
}: BuildMonthlyAttendanceStripInput): AttendanceStripDay[] {
  const dates = getMonthCalendarDays(monthYear);
  if (dates.length === 0) return [];

  const scopedAttendance = userId
    ? scopeRecordsByOwner(attendance, userId)
    : attendance;
  const scopedOvertime = userId
    ? scopeRecordsByOwner(overtime, userId)
    : overtime;
  const scopedLeaves = userId
    ? scopeRecordsByOwner(leaves, userId)
    : leaves;
  const scopedHolidays = userId
    ? scopeRecordsByOwner(holidayEvents, userId)
    : holidayEvents;
  const scopedVersions = userId
    ? scopeRecordsByOwner(workplaceSettingsVersions, userId)
    : workplaceSettingsVersions;

  const attByDate = deduplicateAttendanceByDate(
    scopedAttendance.filter((a) => a.date.startsWith(monthYear))
  );
  const otByDate = deduplicateOvertimeByDate(
    scopedOvertime.filter((o) => o.date.startsWith(monthYear))
  );
  const holidaysByDate = getHolidayEventsByDateMap(scopedHolidays);
  const leavesByDate = getLeavesByDateMap(scopedLeaves);

  return dates.map((date) => {
    const parts = parseIsoDateParts(date);
    const day = parts ? parts.day : Number(date.slice(-2));
    const att = attByDate.get(date);
    const ot = otByDate.get(date);
    const dayWeeklyOff =
      scopedVersions.length > 0
        ? resolveWeeklyOffDayForDate({
            versions: scopedVersions,
            referenceDate: date,
            defaultWeeklyOffDay: weeklyOffDay,
          })
        : weeklyOffDay;

    let status: AttendanceStripDayStatus;

    if (att?.status === 'absent') {
      status = 'absent';
    } else if (
      att &&
      !att.is_holiday_adjustment &&
      (att.status === 'present' ||
        att.status === 'friday_duty' ||
        att.status === 'holiday_duty')
    ) {
      status = 'present';
    } else if (att?.is_holiday_adjustment) {
      status = 'holiday';
    } else {
      const dayClass = classifyCalendarDay({
        isoDate: date,
        att: att ?? null,
        ot: ot ?? null,
        leavesForDate: leavesByDate.get(date) ?? [],
        holidayEventsForDate: holidaysByDate.get(date) ?? [],
        weeklyOffDay: dayWeeklyOff,
      });

      if (
        dayClass === 'government_holiday' ||
        dayClass === 'festival_holiday' ||
        dayClass === 'factory_declared_holiday' ||
        dayClass === 'compensatory_weekly_holiday' ||
        dayClass === 'alternative_holiday'
      ) {
        status = 'holiday';
      } else if (
        dayClass === 'casual_leave' ||
        dayClass === 'sick_leave' ||
        dayClass === 'earned_leave' ||
        dayClass === 'maternity_leave' ||
        dayClass === 'unpaid_leave' ||
        dayClass === 'custom_leave'
      ) {
        status = 'leave';
      } else if (dayClass === 'weekly_off') {
        status = 'off';
      } else if (date > todayIso) {
        status = 'future';
      } else {
        status = 'unmarked';
      }
    }

    return {
      day,
      date,
      status,
      isToday: date === todayIso,
    };
  });
}
