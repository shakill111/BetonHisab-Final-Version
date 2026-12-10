import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Clock, Coffee, Moon, Plus, Wallet } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { OvertimeEntrySheet } from '../components/OvertimeEntrySheet';
import { useApp } from '../context/AppContext';
import {
  DEFAULT_NIGHT_BILL_BDT,
  DEFAULT_SNACK_BILL_BDT,
  calculateLifetimeOtHours,
  calculateMonthlyPayroll,
} from '../utils/calculations';
import {
  formatCurrencyBDT,
  formatDateLocalized,
  formatMonthYearLocalized,
  formatNumberLocalized,
  getCurrentMonthYear,
  getTodayIsoDate,
} from '../utils/dateHelpers';

export const OvertimePage: React.FC = () => {
  const { t } = useTranslation();
  const { language, profile, activeGrade, attendance, overtime } = useApp();

  const today = getTodayIsoDate();
  const currentMonth = getCurrentMonthYear();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState(today);

  const payroll = useMemo(() => {
    return calculateMonthlyPayroll({
      monthYear: currentMonth,
      profile,
      grade: activeGrade,
      attendance,
      overtime,
    });
  }, [activeGrade, attendance, currentMonth, overtime, profile]);

  const lifetimeHours = useMemo(() => calculateLifetimeOtHours(overtime), [overtime]);

  const sortedLogs = useMemo(() => {
    return [...overtime].sort((a, b) => b.date.localeCompare(a.date));
  }, [overtime]);

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3 px-1">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-[#1E293B] truncate">{t('overtimePage.title')}</h1>
          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
            {t('overtimePage.subtitle')} · {formatMonthYearLocalized(currentMonth, language)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setSelectedDate(today);
            setSheetOpen(true);
          }}
          className="min-h-[44px] px-4 rounded-2xl bg-[#00C853] text-white text-xs font-bold hover:bg-[#00b248] active:scale-95 transition-transform inline-flex items-center gap-1.5 shrink-0"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>{t('overtimePage.addOtBtn')}</span>
        </button>
      </div>

      {/* 3-Card OT Summary (2+1 layout prevents label truncation on 390px mobile) */}
      <section className="grid grid-cols-2 gap-3">
        <div className="rounded-3xl border border-slate-100 bg-gradient-to-br from-emerald-50 via-white to-white p-4 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
            <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{t('overtimePage.totalMonthHours')}</span>
          </div>
          <p className="mt-2 text-xl font-bold text-[#1E293B] tabular-nums">
            {formatNumberLocalized(payroll.totalOtHours, language, 1)}{' '}
            <span className="text-xs font-medium text-slate-500">
              {t('attendance.hoursSuffix')}
            </span>
          </p>
        </div>

        <div className="rounded-3xl border border-slate-100 bg-gradient-to-br from-orange-50 via-white to-white p-4 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-orange-700">
            <Wallet className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{t('overtimePage.totalMonthPay')}</span>
          </div>
          <p className="mt-2 text-xl font-bold text-[#1E293B] tabular-nums">
            {formatCurrencyBDT(
              payroll.otAmount +
                payroll.snackBillCount * DEFAULT_SNACK_BILL_BDT +
                payroll.nightBillCount * DEFAULT_NIGHT_BILL_BDT,
              language
            )}
          </p>
        </div>

        <div className="col-span-2 rounded-3xl border border-slate-100 bg-gradient-to-br from-purple-50 via-white to-white p-4 shadow-[0_8px_30px_rgb(0,0,0,0.04)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-purple-700">
            <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{t('overtimePage.lifetimeHours')}</span>
          </div>
          <p className="text-xl font-bold text-[#1E293B] tabular-nums">
            {formatNumberLocalized(lifetimeHours, language, 1)}{' '}
            <span className="text-xs font-medium text-slate-500">
              {t('attendance.hoursSuffix')}
            </span>
          </p>
        </div>
      </section>

      {/* Overtime History Feed */}
      <section className="rounded-3xl border border-slate-100 bg-white p-5 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold text-[#1E293B]">{t('dashboard.recentLogs')}</h2>
          <span className="text-xs text-slate-500 tabular-nums">
            {formatCurrencyBDT(payroll.hourlyOtRate, language, 2)}/{t('attendance.hoursSuffix')}
          </span>
        </div>

        {sortedLogs.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">{t('overtimePage.emptyLogs')}</p>
        ) : (
          <motion.ul
            initial="hidden"
            animate="visible"
            variants={{ visible: { transition: { staggerChildren: 0.04 } } }}
            className="divide-y divide-slate-100"
          >
            {sortedLogs.map((item) => (
              <motion.li
                key={item.id}
                variants={{ hidden: { opacity: 0, y: 6 }, visible: { opacity: 1, y: 0 } }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDate(item.date);
                    setSheetOpen(true);
                  }}
                  className="w-full min-h-[58px] py-3 px-1 flex items-center justify-between gap-3 text-left hover:bg-slate-50 rounded-2xl transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#00C853] shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#1E293B] truncate">
                        {formatDateLocalized(item.date, language)}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-semibold text-[#008f3b] tabular-nums">
                          {formatNumberLocalized(item.hours, language, 1)} {t('attendance.hoursSuffix')}
                        </span>
                        {item.snack_bill && (
                          <span className="inline-flex items-center gap-1 text-slate-600">
                            <Coffee className="w-3 h-3 text-[#00C853]" aria-hidden="true" />
                            {t('overtimePage.snackBadge')}
                          </span>
                        )}
                        {item.night_bill && (
                          <span className="inline-flex items-center gap-1 text-slate-600">
                            <Moon className="w-3 h-3 text-indigo-600" aria-hidden="true" />
                            {t('overtimePage.nightBadge')}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <span className="text-sm font-bold text-[#1E293B] tabular-nums shrink-0">
                    {formatCurrencyBDT(item.calculated_amount, language)}
                  </span>
                </button>
              </motion.li>
            ))}
          </motion.ul>
        )}
      </section>

      <OvertimeEntrySheet
        isOpen={sheetOpen}
        onClose={() => setSheetOpen(false)}
        targetDate={selectedDate}
        allowDateChange
      />
    </div>
  );
};
