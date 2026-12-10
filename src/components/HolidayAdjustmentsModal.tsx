import React, { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { motion } from 'motion/react';
import { CalendarHeart, CheckCircle2, Minus, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BottomSheet } from './BottomSheet';
import { useApp } from '../context/AppContext';
import { formatDateLocalized, formatNumberLocalized } from '../utils/dateHelpers';

interface HolidayAdjustmentsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLogAdjustment?: () => void;
}

export const HolidayAdjustmentsModal: React.FC<HolidayAdjustmentsModalProps> = ({
  isOpen,
  onClose,
  onLogAdjustment,
}) => {
  const { t } = useTranslation();
  const {
    language,
    attendance,
    holidayCompensationTarget,
    completedHolidayAdjustments,
    setHolidayCompensationTarget,
  } = useApp();

  const [targetInput, setTargetInput] = useState(holidayCompensationTarget);

  useEffect(() => {
    if (isOpen) {
      setTargetInput(holidayCompensationTarget);
    }
  }, [isOpen, holidayCompensationTarget]);

  const adjustmentDates = useMemo(() => {
    return attendance
      .filter((a) => a.is_holiday_adjustment)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [attendance]);

  const pct =
    targetInput > 0 ? Math.min(100, Math.round((completedHolidayAdjustments / targetInput) * 100)) : 0;

  const handleSaveTarget = (e: React.FormEvent) => {
    e.preventDefault();
    setHolidayCompensationTarget(targetInput);
    toast.success(t('holidayComp.targetSavedToast'));
    onClose();
  };

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title={t('holidayComp.title')}>
      <div className="space-y-4">
        <p className="text-xs text-slate-500 leading-relaxed">{t('holidayComp.subtitle')}</p>

        {/* Live Progress Card */}
        <div className="rounded-2xl border border-amber-100 bg-gradient-to-br from-amber-50/80 via-white to-orange-50/40 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-xs font-bold text-amber-950">
              <CalendarHeart className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
              <span>{t('holidayComp.progressTitle')}</span>
            </span>
            <span className="text-xs font-bold text-[#008f3b] tabular-nums">
              {t('holidayComp.progressStatus', {
                completed: formatNumberLocalized(completedHolidayAdjustments, language),
                target: formatNumberLocalized(targetInput, language),
              })}
            </span>
          </div>

          <div
            className="h-2.5 w-full rounded-full bg-amber-100 overflow-hidden"
            role="progressbar"
            aria-valuenow={completedHolidayAdjustments}
            aria-valuemin={0}
            aria-valuemax={Math.max(1, targetInput)}
          >
            <motion.div
              className="h-full rounded-full bg-[#00C853]"
              initial={{ width: 0 }}
              animate={{ width: `${pct}%` }}
              transition={{ type: 'spring', stiffness: 260, damping: 28 }}
            />
          </div>
        </div>

        {/* Target Compensation Days Form */}
        <form onSubmit={handleSaveTarget} className="space-y-3">
          <label
            htmlFor="holiday-comp-target"
            className="block text-xs font-semibold text-slate-600"
          >
            {t('holidayComp.targetLabel')}
          </label>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setTargetInput((prev) => Math.max(0, prev - 1))}
              aria-label="Decrease target"
              className="min-h-[48px] min-w-[48px] rounded-2xl border border-slate-200 bg-white flex items-center justify-center text-[#1E293B] hover:bg-slate-50 active:scale-95 transition-transform"
            >
              <Minus className="w-4 h-4" />
            </button>
            <input
              id="holiday-comp-target"
              type="number"
              min={0}
              max={30}
              value={targetInput}
              onChange={(e) =>
                setTargetInput(Math.max(0, Math.min(30, Math.round(Number(e.target.value) || 0))))
              }
              className="flex-1 min-h-[48px] rounded-2xl border border-slate-200 px-4 text-center text-lg font-bold text-[#1E293B] tabular-nums focus:border-[#00C853] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setTargetInput((prev) => Math.min(30, prev + 1))}
              aria-label="Increase target"
              className="min-h-[48px] min-w-[48px] rounded-2xl border border-slate-200 bg-white flex items-center justify-center text-[#1E293B] hover:bg-slate-50 active:scale-95 transition-transform"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          <button
            type="submit"
            className="w-full min-h-[48px] rounded-2xl bg-[#00C853] px-4 py-3 text-sm font-bold text-white shadow-[0_8px_20px_rgba(0,200,83,0.18)] hover:bg-[#00b248] active:scale-95 transition-transform"
          >
            {t('holidayComp.saveTargetBtn')}
          </button>
        </form>

        {/* Logged Adjustment Dates */}
        <div className="pt-2 border-t border-slate-100 space-y-2">
          <h3 className="text-xs font-bold text-slate-600">{t('holidayComp.loggedDatesTitle')}</h3>
          {adjustmentDates.length === 0 ? (
            <p className="text-xs text-slate-500">{t('holidayComp.noDatesLogged')}</p>
          ) : (
            <ul className="space-y-1.5 max-h-36 overflow-y-auto">
              {adjustmentDates.map((item) => (
                <li
                  key={item.id}
                  className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 flex items-center justify-between text-xs"
                >
                  <span className="inline-flex items-center gap-2 font-semibold text-[#1E293B]">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#00C853]" aria-hidden="true" />
                    {formatDateLocalized(item.date, language)}
                  </span>
                  <span className="text-slate-500">{t('dashboard.holidayAdjust')}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {onLogAdjustment && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onLogAdjustment();
            }}
            className="w-full min-h-[44px] rounded-2xl border border-slate-200 bg-slate-50 text-xs font-bold text-[#1E293B] hover:bg-slate-100 active:scale-95 transition-transform"
          >
            {t('holidayComp.logAdjustmentBtn')}
          </button>
        )}
      </div>
    </BottomSheet>
  );
};
