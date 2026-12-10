import React, { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Clock, Coffee, Moon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext';
import { calculateDailyOtAmount, calculateHourlyOtRate } from '../utils/calculations';
import {
  formatCurrencyBDT,
  formatDateLocalized,
  formatNumberLocalized,
} from '../utils/dateHelpers';
import { BottomSheet } from './BottomSheet';

interface OvertimeEntrySheetProps {
  isOpen: boolean;
  onClose: () => void;
  targetDate: string;
  allowDateChange?: boolean;
}

const PRESET_HOURS = [1, 2, 3, 4];

export const OvertimeEntrySheet: React.FC<OvertimeEntrySheetProps> = ({
  isOpen,
  onClose,
  targetDate,
  allowDateChange = false,
}) => {
  const { t } = useTranslation();
  const { language, activeGrade, profile, overtime, upsertOvertimeOnly } = useApp();

  const [date, setDate] = useState(targetDate);
  const [hours, setHours] = useState('2');
  const [snackBill, setSnackBill] = useState(true);
  const [nightBill, setNightBill] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setDate(targetDate);
  }, [isOpen, targetDate]);

  useEffect(() => {
    if (!isOpen) return;
    const existing = overtime.find((o) => o.date === date);
    if (existing) {
      setHours(String(existing.hours));
      setSnackBill(existing.snack_bill);
      setNightBill(existing.night_bill);
    } else {
      setHours('2');
      setSnackBill(true);
      setNightBill(false);
    }
  }, [date, isOpen, overtime]);

  const hourlyRate = calculateHourlyOtRate(activeGrade.basic_wage, profile.custom_ot_rate);
  const numericHours = Math.max(0, Number(hours) || 0);

  const preview = useMemo(() => {
    return calculateDailyOtAmount({
      hours: numericHours,
      hourlyOtRate: hourlyRate,
      snackBill,
      nightBill,
    });
  }, [hourlyRate, nightBill, numericHours, snackBill]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await upsertOvertimeOnly({
      date,
      hours: numericHours,
      snackBill,
      nightBill,
    });
    toast.success(t('dashboard.overtimeSaved'));
    onClose();
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={t('dashboard.addOvertime')}
      subtitle={formatDateLocalized(date, language)}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {allowDateChange && (
          <div>
            <label
              htmlFor="ot-entry-date"
              className="block text-xs font-semibold text-slate-600 mb-1.5"
            >
              {t('leaves.startDate')}
            </label>
            <input
              id="ot-entry-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full min-h-[46px] rounded-2xl border border-slate-200 px-3.5 text-sm font-medium text-[#1E293B] focus:border-[#00C853] focus:outline-none"
            />
          </div>
        )}

        <div>
          <label
            htmlFor="quick-ot-hours"
            className="block text-xs font-semibold text-slate-600 mb-2"
          >
            {t('attendance.otHours')}
          </label>
          <div className="grid grid-cols-4 gap-2 mb-2.5">
            {PRESET_HOURS.map((preset) => {
              const active = numericHours === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setHours(String(preset))}
                  className={`min-h-[44px] rounded-2xl border text-sm font-bold tabular-nums active:scale-95 transition-transform ${
                    active
                      ? 'border-[#00C853] bg-[#00C853]/12 text-[#008f3b]'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {formatNumberLocalized(preset, language)} {t('attendance.hoursSuffix')}
                </button>
              );
            })}
          </div>

          <div className="relative">
            <Clock
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              id="quick-ot-hours"
              type="number"
              step="0.5"
              min="0"
              max="12"
              value={hours}
              onChange={(e) => setHours(e.target.value)}
              className="w-full min-h-[48px] rounded-2xl border border-slate-200 pl-10 pr-4 text-base font-bold text-[#1E293B] tabular-nums focus:border-[#00C853] focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <label
            className={`min-h-[52px] rounded-2xl border px-3 py-2 flex items-center gap-2.5 cursor-pointer transition-colors ${
              snackBill
                ? 'border-[#00C853] bg-[#00C853]/8 text-[#1E293B]'
                : 'border-slate-200 bg-white text-slate-600'
            }`}
          >
            <input
              type="checkbox"
              checked={snackBill}
              onChange={(e) => setSnackBill(e.target.checked)}
              className="h-4 w-4 accent-[#00C853]"
            />
            <Coffee className="w-4 h-4 text-[#00C853] shrink-0" aria-hidden="true" />
            <span className="text-xs font-semibold leading-tight">{t('attendance.snackBill')}</span>
          </label>

          <label
            className={`min-h-[52px] rounded-2xl border px-3 py-2 flex items-center gap-2.5 cursor-pointer transition-colors ${
              nightBill
                ? 'border-indigo-500 bg-indigo-50/70 text-[#1E293B]'
                : 'border-slate-200 bg-white text-slate-600'
            }`}
          >
            <input
              type="checkbox"
              checked={nightBill}
              onChange={(e) => setNightBill(e.target.checked)}
              className="h-4 w-4 accent-indigo-600"
            />
            <Moon className="w-4 h-4 text-indigo-600 shrink-0" aria-hidden="true" />
            <span className="text-xs font-semibold leading-tight">{t('attendance.nightBill')}</span>
          </label>
        </div>

        <div className="sticky bottom-0 -mx-5 px-5 pt-3 pb-1 bg-white/95 backdrop-blur-md border-t border-slate-100 space-y-3">
          <div className="rounded-2xl bg-slate-50 border border-slate-100 px-4 py-3 flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-500">{t('attendance.projectedPay')}</p>
              <p className="text-[11px] text-slate-500 tabular-nums">
                {formatCurrencyBDT(hourlyRate, language, 2)} / {t('attendance.hoursSuffix')}
              </p>
            </div>
            <p className="text-xl font-bold text-[#1E293B] tabular-nums">
              {formatCurrencyBDT(preview.total, language)}
            </p>
          </div>

          <button
            type="submit"
            className="w-full min-h-[52px] rounded-2xl bg-[#00C853] text-white text-sm font-bold hover:bg-[#00b248] active:scale-95 transition-transform"
          >
            {t('dashboard.saveOvertime')}
          </button>
        </div>
      </form>
    </BottomSheet>
  );
};
