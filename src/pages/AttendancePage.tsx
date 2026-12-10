import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { DutyLoggerSheet } from '../components/DutyLoggerSheet';
import { useApp } from '../context/AppContext';
import {
  formatCurrencyBDT,
  formatDateLocalized,
  formatMonthYearLocalized,
  formatNumberLocalized,
  getCurrentMonthYear,
  getMonthCalendarDays,
  getTodayIsoDate,
  toBengaliDigits,
} from '../utils/dateHelpers';

function shiftMonth(monthYear: string, delta: number): string {
  const [y, m] = monthYear.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

export const AttendancePage: React.FC = () => {
  const { t } = useTranslation();
  const { language, attendance, overtime } = useApp();

  const [monthYear, setMonthYear] = useState(getCurrentMonthYear());
  const [loggerOpen, setLoggerOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState(getTodayIsoDate());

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

  const summary = useMemo(() => {
    let present = 0;
    let absent = 0;
    let special = 0;
    for (const rec of monthRecords.attMap.values()) {
      if (rec.status === 'present') present += 1;
      else if (rec.status === 'absent') absent += 1;
      else special += 1;
    }
    return { present, absent, special };
  }, [monthRecords]);

  const leadingEmptyCells = useMemo(() => {
    if (!days.length) return 0;
    const [y, m, d] = days[0].split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  }, [days]);

  const weekdayHeaders =
    language === 'bn'
      ? ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি']
      : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const sortedMonthEntries = useMemo(() => {
    return Array.from(monthRecords.attMap.values()).sort((a, b) => b.date.localeCompare(a.date));
  }, [monthRecords]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 px-1">
        <div>
          <h1 className="text-xl font-bold text-[#1E293B]">{t('attendance.title')}</h1>
          <p className="text-xs text-slate-500 mt-0.5">{t('attendance.subtitle')}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setSelectedDate(getTodayIsoDate());
            setLoggerOpen(true);
          }}
          className="min-h-[44px] px-3.5 rounded-2xl bg-[#00C853] text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 active:scale-95 transition-transform"
        >
          <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap">{t('nav.attendance')}</span>
        </button>
      </div>

      {/* Month Navigator & Summary */}
      <section className="rounded-3xl border border-slate-100 bg-white p-4 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setMonthYear((m) => shiftMonth(m, -1))}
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
            onClick={() => setMonthYear((m) => shiftMonth(m, 1))}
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
              {formatNumberLocalized(summary.present, language)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">{t('attendance.summaryAbsent')}</p>
            <p className="text-lg font-bold text-[#EF4444] tabular-nums">
              {formatNumberLocalized(summary.absent, language)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">{t('attendance.summarySpecial')}</p>
            <p className="text-lg font-bold text-[#1E293B] tabular-nums">
              {formatNumberLocalized(summary.special, language)}
            </p>
          </div>
        </div>
      </section>

      {/* Interactive Calendar Grid */}
      <section className="rounded-3xl border border-slate-100 bg-white p-4 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
        <div className="grid grid-cols-7 gap-1 mb-2">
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
            const isToday = isoDate === getTodayIsoDate();

            let cellStyle = 'bg-slate-50/70 border-slate-100 text-[#1E293B] hover:bg-slate-100';
            if (att?.status === 'present') {
              cellStyle = 'bg-[#00C853]/12 border-[#00C853]/30 text-[#008f3b]';
            } else if (att?.status === 'absent') {
              cellStyle = 'bg-[#EF4444]/10 border-[#EF4444]/30 text-[#EF4444]';
            } else if (att?.status === 'friday_duty' || att?.status === 'holiday_duty') {
              cellStyle = 'bg-[#1E293B] border-[#1E293B] text-white';
            }

            return (
              <button
                key={isoDate}
                type="button"
                onClick={() => {
                  setSelectedDate(isoDate);
                  setLoggerOpen(true);
                }}
                aria-label={`Log attendance for ${isoDate}`}
                className={`min-h-[46px] rounded-2xl border flex flex-col items-center justify-center p-1 active:scale-95 transition-transform ${cellStyle} ${
                  isToday ? 'ring-2 ring-[#00C853] ring-offset-1' : ''
                }`}
              >
                <span className="text-xs font-bold tabular-nums leading-none">
                  {language === 'bn' ? toBengaliDigits(dayNum) : dayNum}
                </span>
                {ot && ot.hours > 0 && (
                  <span className="mt-1 text-[10px] font-semibold tabular-nums leading-none opacity-90">
                    {language === 'bn' ? toBengaliDigits(ot.hours) : ot.hours}h
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Monthly Log List */}
      <section className="rounded-3xl border border-slate-100 bg-white p-5 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
        <h2 className="text-sm font-bold text-[#1E293B] mb-3">
          {formatMonthYearLocalized(monthYear, language)}
        </h2>
        {sortedMonthEntries.length === 0 ? (
          <p className="text-xs text-slate-500 py-2">{t('attendance.noEntries')}</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {sortedMonthEntries.map((att) => {
              const ot = monthRecords.otMap.get(att.date);
              return (
                <li key={att.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDate(att.date);
                      setLoggerOpen(true);
                    }}
                    className="w-full min-h-[54px] py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 rounded-xl px-1"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#1E293B]">
                        {formatDateLocalized(att.date, language)}
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        {t(`attendance.${att.status}`)}
                        {att.note ? ` · ${att.note}` : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-bold text-[#1E293B] tabular-nums">
                        {ot ? formatCurrencyBDT(ot.calculated_amount, language) : '—'}
                      </p>
                      {ot && ot.hours > 0 && (
                        <p className="text-xs text-[#008f3b] tabular-nums">
                          {formatNumberLocalized(ot.hours, language, 1)} {t('attendance.hoursSuffix')}
                        </p>
                      )}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <DutyLoggerSheet
        isOpen={loggerOpen}
        onClose={() => setLoggerOpen(false)}
        targetDate={selectedDate}
      />
    </div>
  );
};
