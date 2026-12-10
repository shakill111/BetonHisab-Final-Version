import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  CalendarCheck,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  Moon,
  Plus,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BottomSheet } from '../components/BottomSheet';
import { DailyLogBottomSheet } from '../components/DailyLogBottomSheet';
import { NativeAdBanner } from '../components/NativeAdBanner';
import { SkeletonLoader } from '../components/SkeletonLoader';
import { useApp } from '../context/AppContext';
import type { AttendanceRecord } from '../types/rmg';
import {
  calculateDailyEarningBreakdown,
  calculateMonthlyPayroll,
} from '../utils/calculations';
import {
  formatCurrencyBDT,
  formatDateLocalized,
  formatMonthYearLocalized,
  formatNumberLocalized,
  getCurrentMonthYear,
  getMonthCalendarDays,
  getTodayIsoDate,
  getWeekdayShort,
  toBengaliDigits,
} from '../utils/dateHelpers';
import { buildMonthlyGroupedHistory } from '../utils/historyGrouping';

function shiftMonth(monthYear: string, delta: number): string {
  const [y, m] = monthYear.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

export const HistoryPage: React.FC = () => {
  const { t } = useTranslation();
  const { authLoading, language, profile, activeGrade, attendance, overtime } = useApp();

  const today = getTodayIsoDate();
  const initialMonth = getCurrentMonthYear();
  const [monthYear, setMonthYear] = useState(initialMonth);
  const [expandedMonths, setExpandedMonths] = useState<Record<string, boolean>>({
    [initialMonth]: true,
  });
  const [inspectedDate, setInspectedDate] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetTargetDate, setSheetTargetDate] = useState(today);

  const days = useMemo(() => getMonthCalendarDays(monthYear), [monthYear]);

  const monthRecords = useMemo(() => {
    const attMap = new Map(
      attendance.filter((a) => a.date.startsWith(monthYear)).map((a) => [a.date, a])
    );
    const otMap = new Map(
      overtime.filter((o) => o.date.startsWith(monthYear)).map((o) => [o.date, o])
    );
    return { attMap, otMap };
  }, [attendance, overtime, monthYear]);

  const payroll = useMemo(() => {
    return calculateMonthlyPayroll({
      monthYear,
      profile,
      grade: activeGrade,
      attendance,
      overtime,
    });
  }, [activeGrade, attendance, monthYear, overtime, profile]);

  const leadingEmptyCells = useMemo(() => {
    if (!days.length) return 0;
    const [y, m, d] = days[0].split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  }, [days]);

  const weekdayHeaders =
    language === 'bn'
      ? ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি']
      : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  // Monthly grouped chronological daily logs (newest month first)
  const monthlyGroups = useMemo(
    () => buildMonthlyGroupedHistory({ attendance, overtime, grade: activeGrade }),
    [activeGrade, attendance, overtime]
  );

  const totalLoggedDaysCount = useMemo(
    () => monthlyGroups.reduce((sum, g) => sum + g.logs.length, 0),
    [monthlyGroups]
  );

  const inspectedSummary = useMemo(() => {
    if (!inspectedDate) return null;
    const att = attendance.find((a) => a.date === inspectedDate);
    const ot = overtime.find((o) => o.date === inspectedDate);
    const breakdown = calculateDailyEarningBreakdown({
      status: att?.status ?? (ot ? 'present' : undefined),
      isHolidayAdjustment: att?.is_holiday_adjustment ?? false,
      grade: activeGrade,
      otEarned: ot?.calculated_amount ?? 0,
    });
    return { date: inspectedDate, att, ot, breakdown };
  }, [activeGrade, attendance, inspectedDate, overtime]);

  const openEditorForDate = (isoDate: string) => {
    setSheetTargetDate(isoDate);
    setSheetOpen(true);
  };

  const toggleMonthGroup = (targetMonth: string) => {
    setExpandedMonths((prev) => ({
      ...prev,
      [targetMonth]: !prev[targetMonth],
    }));
  };

  const handleShiftMonth = (delta: number) => {
    const nextMonth = shiftMonth(monthYear, delta);
    setMonthYear(nextMonth);
    setInspectedDate(null);
    setExpandedMonths((prev) => ({ ...prev, [nextMonth]: true }));
  };

  const getStatusDotClass = (status?: AttendanceRecord['status']) => {
    if (status === 'present') return 'bg-[#00C853]';
    if (status === 'friday_duty') return 'bg-blue-600';
    if (status === 'holiday_duty') return 'bg-amber-500';
    if (status === 'absent') return 'bg-[#EF4444]';
    return 'bg-slate-400';
  };

  if (authLoading) {
    return <SkeletonLoader variant="history" />;
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-[#1E293B] truncate">{t('history.title')}</h1>
          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{t('history.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Link
            to="/leaves"
            className="min-h-[44px] px-3 rounded-2xl border border-slate-200 bg-white text-[#1E293B] text-xs font-bold flex items-center gap-1.5 hover:bg-slate-50 active:scale-95 transition-transform"
          >
            <CalendarCheck className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">{t('history.leaveAppLink')}</span>
          </Link>
          <button
            type="button"
            onClick={() => openEditorForDate(today)}
            className="min-h-[44px] px-3.5 rounded-2xl bg-[#00C853] text-white text-xs font-bold flex items-center gap-1.5 hover:bg-[#00b248] active:scale-95 transition-transform"
          >
            <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">{t('history.addLogBtn')}</span>
          </button>
        </div>
      </div>

      {/* Month Navigator & Summary */}
      <section className="rounded-3xl border border-slate-100 bg-white p-4 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => handleShiftMonth(-1)}
            aria-label="Previous month"
            className="min-h-[44px] min-w-[44px] rounded-2xl flex items-center justify-center text-[#1E293B] hover:bg-slate-100 active:scale-95 transition-transform"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <h2 className="text-base font-bold text-[#1E293B]">
            {formatMonthYearLocalized(monthYear, language)}
          </h2>
          <button
            type="button"
            onClick={() => handleShiftMonth(1)}
            aria-label="Next month"
            className="min-h-[44px] min-w-[44px] rounded-2xl flex items-center justify-center text-[#1E293B] hover:bg-slate-100 active:scale-95 transition-transform"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 text-center">
          <div>
            <p className="text-xs text-slate-500">{t('attendance.summaryPresent')}</p>
            <p className="text-lg font-bold text-[#008f3b] tabular-nums">
              {formatNumberLocalized(
                payroll.presentDays + payroll.fridayDutyDays + payroll.holidayDutyDays,
                language
              )}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">{t('history.monthOtHours')}</p>
            <p className="text-lg font-bold text-blue-600 tabular-nums">
              {formatNumberLocalized(payroll.totalOtHours, language, 1)}{' '}
              <span className="text-[11px] font-medium text-slate-500">
                {t('attendance.hoursSuffix')}
              </span>
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">{t('history.monthEarned')}</p>
            <p className="text-lg font-bold text-[#1E293B] tabular-nums">
              {formatCurrencyBDT(payroll.netSalary, language)}
            </p>
          </div>
        </div>
      </section>

      {/* Interactive Calendar Grid */}
      <section className="rounded-3xl border border-slate-100 bg-white p-4 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
        <div className="grid grid-cols-7 gap-1.5 mb-2">
          {weekdayHeaders.map((w) => (
            <div key={w} className="text-center text-[11px] font-semibold text-slate-500 py-1">
              {w}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {Array.from({ length: leadingEmptyCells }).map((_, idx) => (
            <div key={`empty-${idx}`} />
          ))}

          {days.map((isoDate) => {
            const dayNum = Number(isoDate.slice(-2));
            const att = monthRecords.attMap.get(isoDate);
            const ot = monthRecords.otMap.get(isoDate);
            const isToday = isoDate === today;
            const isSelected = isoDate === inspectedDate;

            let cellStyle =
              'bg-slate-50/90 border-slate-200/70 text-[#1E293B] hover:bg-slate-100';
            let otSubClass = 'text-slate-600';

            if (att?.status === 'present') {
              cellStyle =
                'bg-gradient-to-br from-[#00D65B] via-[#00B84B] to-[#007D32] border-emerald-700/30 text-white shadow-[0_6px_14px_rgba(0,184,75,0.3)]';
              otSubClass = 'text-white/95';
            } else if (att?.status === 'absent') {
              cellStyle =
                'bg-gradient-to-br from-[#FB7185] via-[#EF4444] to-[#B91C1C] border-red-800/30 text-white shadow-[0_6px_14px_rgba(220,38,38,0.3)]';
              otSubClass = 'text-white/95';
            } else if (att?.status === 'friday_duty') {
              cellStyle =
                'bg-gradient-to-br from-[#3B82F6] via-[#2563EB] to-[#1D4ED8] border-blue-800/30 text-white shadow-[0_6px_14px_rgba(37,99,235,0.28)]';
              otSubClass = 'text-white/95';
            } else if (att?.status === 'holiday_duty') {
              cellStyle =
                'bg-gradient-to-br from-[#FBBF24] via-[#F59E0B] to-[#B45309] border-amber-800/30 text-white shadow-[0_6px_14px_rgba(217,119,6,0.28)]';
              otSubClass = 'text-white/95';
            } else if (isSelected) {
              cellStyle =
                'bg-gradient-to-br from-[#1E293B] to-[#0F172A] border-slate-900 text-white shadow-[0_6px_14px_rgba(15,23,42,0.25)]';
              otSubClass = 'text-slate-200';
            }

            return (
              <button
                key={isoDate}
                type="button"
                onClick={() => setInspectedDate(isoDate)}
                aria-label={`Inspect daily log for ${isoDate}`}
                className={`min-h-[54px] rounded-2xl border flex flex-col items-center justify-center p-1 active:scale-95 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] ${cellStyle} ${
                  isSelected
                    ? 'ring-2 ring-[#1E293B] ring-offset-2 scale-[1.03]'
                    : isToday
                      ? 'ring-2 ring-[#00C853] ring-offset-1'
                      : ''
                }`}
              >
                <span className="text-[15px] sm:text-base font-extrabold tracking-tight tabular-nums leading-none">
                  {language === 'bn' ? toBengaliDigits(dayNum) : dayNum}
                </span>
                {ot && ot.hours > 0 && (
                  <span className={`mt-1 text-[10px] font-bold tabular-nums leading-none ${otSubClass}`}>
                    {language === 'bn' ? toBengaliDigits(ot.hours) : ot.hours}h
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Collapsible Month-Grouped Daily Feed */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-sm font-bold text-[#1E293B] flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-[#00C853]" aria-hidden="true" />
            <span>{t('history.recentFeedTitle')}</span>
          </h2>
          <span className="text-xs font-medium text-slate-500 tabular-nums">
            {formatNumberLocalized(totalLoggedDaysCount, language)}
          </span>
        </div>

        {monthlyGroups.length === 0 ? (
          <div className="rounded-3xl border border-slate-100 bg-white p-5 shadow-[0_8px_30px_rgb(0,0,0,0.04)] text-xs text-slate-500 text-center">
            {t('attendance.noEntries')}
          </div>
        ) : (
          <div className="space-y-3">
            {monthlyGroups.map((group) => {
              const isExpanded = Boolean(expandedMonths[group.monthYear]);

              return (
                <div key={group.monthYear} className="space-y-2.5">
                  {/* Collapsible Month Header Card */}
                  <button
                    type="button"
                    onClick={() => toggleMonthGroup(group.monthYear)}
                    aria-expanded={isExpanded}
                    className="w-full rounded-3xl border border-slate-100 bg-white px-4 py-3.5 shadow-[0_8px_30px_rgb(0,0,0,0.04)] hover:border-slate-200 active:scale-[0.99] transition-all flex items-center justify-between gap-3 text-left"
                  >
                    <div className="min-w-0">
                      <p className="text-sm sm:text-base font-bold text-[#1E293B] truncate">
                        {formatMonthYearLocalized(group.monthYear, language)}
                      </p>
                      <p className="mt-0.5 text-xs font-medium text-slate-500 tabular-nums">
                        {t('history.daysLogged', {
                          count: formatNumberLocalized(group.logs.length, language),
                        })}{' '}
                        · {formatNumberLocalized(group.totalOtHours, language, 1)}{' '}
                        {t('attendance.hoursSuffix')} {t('dashboard.otShort')}
                      </p>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <div className="text-right">
                        <p className="text-[11px] font-medium text-slate-500">
                          {t('history.earnedLabel')}
                        </p>
                        <p className="text-sm sm:text-base font-bold text-[#008f3b] tabular-nums">
                          {formatCurrencyBDT(group.totalEarned, language, 0)}
                        </p>
                      </div>
                      <span
                        className={`flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-600 transition-transform duration-200 ${
                          isExpanded ? 'rotate-180' : ''
                        }`}
                      >
                        <ChevronDown className="w-4 h-4" aria-hidden="true" />
                      </span>
                    </div>
                  </button>

                  {/* Collapsible Month Day Cards (Same existing daily card style) */}
                  <AnimatePresence initial={false}>
                    {isExpanded && (
                      <motion.div
                        key={`group-body-${group.monthYear}`}
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                        className="overflow-hidden"
                      >
                        <div className="space-y-2.5">
                          {group.logs.map((item) => {
                            const weekday = getWeekdayShort(item.date, language);
                            const dateText = formatDateLocalized(item.date, language);
                            const attStatus = item.att?.status ?? 'present';

                            return (
                              <button
                                key={item.date}
                                type="button"
                                onClick={() => openEditorForDate(item.date)}
                                className="w-full rounded-3xl border border-slate-100 bg-white p-4 shadow-[0_8px_30px_rgb(0,0,0,0.04)] hover:border-slate-200 active:scale-[0.99] transition-all flex items-center justify-between gap-3 text-left"
                              >
                                <div className="min-w-0 space-y-1.5">
                                  <p className="text-sm font-bold text-[#1E293B] truncate">
                                    {weekday} · {dateText}
                                  </p>

                                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                                      <span
                                        className={`h-2.5 w-2.5 rounded-full shrink-0 ${getStatusDotClass(attStatus)}`}
                                        aria-hidden="true"
                                      />
                                      <span>{t(`attendance.${attStatus}`)}</span>
                                    </span>

                                    {item.ot && item.ot.hours > 0 && (
                                      <span className="inline-flex items-center gap-1 font-bold text-[#008f3b] tabular-nums">
                                        <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                                        <span>
                                          {t('history.otBadge', {
                                            hours: formatNumberLocalized(item.ot.hours, language, 1),
                                          })}
                                        </span>
                                      </span>
                                    )}

                                    {item.att?.note && (
                                      <span className="text-slate-500 truncate max-w-[160px]">
                                        · {item.att.note}
                                      </span>
                                    )}
                                  </div>

                                  {item.breakdown.formulaType === 'friday_or_holiday' && (
                                    <p className="text-[11px] font-medium text-blue-700 tabular-nums">
                                      {t('history.fridayBreakdown', {
                                        base: formatCurrencyBDT(
                                          item.breakdown.baseWageComponent,
                                          language,
                                          2
                                        ),
                                        ot: formatCurrencyBDT(
                                          item.breakdown.otComponent,
                                          language,
                                          2
                                        ),
                                      })}
                                    </p>
                                  )}

                                  {item.breakdown.formulaType === 'holiday_adjustment' && (
                                    <p className="text-[11px] font-medium text-amber-700 tabular-nums">
                                      {t('history.holidayAdjNote', {
                                        ot: formatCurrencyBDT(
                                          item.breakdown.otComponent,
                                          language,
                                          2
                                        ),
                                      })}
                                    </p>
                                  )}
                                </div>

                                <div className="text-right shrink-0">
                                  <p className="text-[11px] font-medium text-slate-500">
                                    {t('history.earnedLabel')}
                                  </p>
                                  <p className="text-base font-bold text-[#1E293B] tabular-nums">
                                    {formatCurrencyBDT(item.breakdown.total, language, 2)}
                                  </p>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <NativeAdBanner placement="history" />

      <BottomSheet
        isOpen={Boolean(inspectedSummary)}
        onClose={() => setInspectedDate(null)}
        title={t('history.selectedDaySummary')}
        subtitle={
          inspectedSummary
            ? `${getWeekdayShort(inspectedSummary.date, language)} · ${formatDateLocalized(
                inspectedSummary.date,
                language
              )}`
            : undefined
        }
      >
        {inspectedSummary && (
          <div className="space-y-4">
            {!inspectedSummary.att && !inspectedSummary.ot ? (
              <p className="text-sm text-slate-500">{t('history.noLogForDay')}</p>
            ) : (
              <div className="rounded-2xl border border-slate-100 bg-slate-50/80 p-4 space-y-3">
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  {inspectedSummary.att && (
                    <span className="inline-flex items-center gap-2 font-bold text-[#1E293B]">
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${getStatusDotClass(
                          inspectedSummary.att.status
                        )}`}
                        aria-hidden="true"
                      />
                      {t(`attendance.${inspectedSummary.att.status}`)}
                    </span>
                  )}
                  {inspectedSummary.ot && inspectedSummary.ot.hours > 0 && (
                    <span className="inline-flex items-center gap-1 font-bold text-[#008f3b] tabular-nums">
                      <Clock className="w-4 h-4" aria-hidden="true" />
                      {t('history.otBadge', {
                        hours: formatNumberLocalized(inspectedSummary.ot.hours, language, 1),
                      })}
                    </span>
                  )}
                </div>

                {(inspectedSummary.ot?.snack_bill || inspectedSummary.ot?.night_bill) && (
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                    {inspectedSummary.ot.snack_bill && (
                      <span className="inline-flex items-center gap-1">
                        <Coffee className="w-3.5 h-3.5 text-[#00C853]" aria-hidden="true" />
                        {t('overtimePage.snackBadge')}
                      </span>
                    )}
                    {inspectedSummary.ot.night_bill && (
                      <span className="inline-flex items-center gap-1">
                        <Moon className="w-3.5 h-3.5 text-indigo-600" aria-hidden="true" />
                        {t('overtimePage.nightBadge')}
                      </span>
                    )}
                  </div>
                )}

                {inspectedSummary.att?.note && (
                  <p className="text-xs text-slate-500">{inspectedSummary.att.note}</p>
                )}

                <div className="pt-2.5 border-t border-slate-200 space-y-1.5 text-xs">
                  {inspectedSummary.breakdown.formulaType !== 'absent' && (
                    <>
                      <div className="flex items-center justify-between text-slate-600 tabular-nums">
                        <span>
                          {t('history.baseShareLabel')}
                          {inspectedSummary.breakdown.formulaType === 'friday_or_holiday'
                            ? ' (Basic ÷ 30)'
                            : ''}
                        </span>
                        <span className="font-semibold text-[#1E293B]">
                          {formatCurrencyBDT(
                            inspectedSummary.breakdown.baseWageComponent,
                            language,
                            2
                          )}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-slate-600 tabular-nums">
                        <span>{t('history.otShareLabel')}</span>
                        <span className="font-semibold text-[#008f3b]">
                          {formatCurrencyBDT(inspectedSummary.breakdown.otComponent, language, 2)}
                        </span>
                      </div>
                    </>
                  )}
                  <div className="pt-1.5 border-t border-slate-200 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-500">
                      {t('history.earnedLabel')}
                    </span>
                    <span className="text-lg font-bold text-[#1E293B] tabular-nums">
                      {formatCurrencyBDT(inspectedSummary.breakdown.total, language, 2)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                const target = inspectedSummary.date;
                setInspectedDate(null);
                openEditorForDate(target);
              }}
              className="w-full min-h-[50px] rounded-2xl bg-[#00C853] text-white text-sm font-bold hover:bg-[#00b248] active:scale-95 transition-transform"
            >
              {inspectedSummary.att || inspectedSummary.ot
                ? t('history.editDayLog')
                : t('history.tapToLogDay')}
            </button>
          </div>
        )}
      </BottomSheet>

      <DailyLogBottomSheet
        isOpen={sheetOpen}
        onClose={() => setSheetOpen(false)}
        targetDate={sheetTargetDate}
      />
    </div>
  );
};
