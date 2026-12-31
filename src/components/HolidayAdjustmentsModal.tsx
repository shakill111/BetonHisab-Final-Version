import React, { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { motion } from 'motion/react';
import { CalendarHeart, Check, Minus, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BottomSheet } from './BottomSheet';
import { InfoHintButton } from './InfoHintButton';
import { useApp } from '../context/AppContext';
import { formatDateLocalized, formatNumberLocalized } from '../utils/dateHelpers';

interface HolidayAdjustmentsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLogAdjustment?: () => void;
  historyId?: string;
  onRestore?: () => void;
}

export const HolidayAdjustmentsModal: React.FC<HolidayAdjustmentsModalProps> = ({
  isOpen,
  onClose,
  onLogAdjustment,
  historyId = 'holiday-adjustments-sheet',
  onRestore,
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
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={t('holidayComp.title')}
      historyId={historyId}
      onRestore={onRestore}
    >
      <div className="space-y-4">
        <p className="text-xs font-medium text-[var(--text-muted)] leading-relaxed">{t('holidayComp.subtitle')}</p>

        {/* Live Progress Card */}
        <div className="rounded-card glossy-hero p-4 space-y-3">
          <div className="relative z-10 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-xs font-bold text-white">
              <CalendarHeart className="w-4 h-4 text-[#B8FF35] shrink-0" aria-hidden="true" />
              <span>{t('holidayComp.progressTitle')}</span>
            </span>
            <span className="text-xs font-bold text-[#B8FF35] tabular-nums">
              {t('holidayComp.progressStatus', {
                completed: formatNumberLocalized(completedHolidayAdjustments, language),
                target: formatNumberLocalized(targetInput, language),
              })}
            </span>
          </div>

          <div
            className="relative z-10 h-2.5 w-full rounded-full bg-white/15 overflow-hidden"
            role="progressbar"
            aria-valuenow={completedHolidayAdjustments}
            aria-valuemin={0}
            aria-valuemax={Math.max(1, targetInput)}
          >
            <motion.div
              className="h-full rounded-full bg-[#B8FF35]"
              initial={{ width: 0 }}
              animate={{ width: `${pct}%` }}
              transition={{ type: 'spring', stiffness: 260, damping: 28 }}
            />
          </div>
        </div>

        {/* Target Compensation Days Form */}
        <form onSubmit={handleSaveTarget} className="space-y-3">
          <div className="flex items-center gap-1.5">
            <label
              htmlFor="holiday-comp-target"
              className="text-xs font-bold text-[var(--text-secondary)]"
            >
              {t('holidayComp.targetLabel')}
            </label>
            <InfoHintButton
              title={t('holidayComp.ruleInfoTitle')}
              body={t('holidayComp.ruleInfoBody')}
              ariaLabel={t('holidayComp.ruleInfoTitle')}
            />
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setTargetInput((prev) => Math.max(0, prev - 1))}
              aria-label="Decrease target"
              className="min-h-[48px] min-w-[48px] rounded-control glossy-subcard flex items-center justify-center text-[var(--text-primary)] hover:border-[var(--border-strong)] active:scale-[0.98] transition-[transform,opacity,background-color,color,border-color]"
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
              className="app-input flex-1 text-center text-lg font-bold tabular-nums"
            />
            <button
              type="button"
              onClick={() => setTargetInput((prev) => Math.min(30, prev + 1))}
              aria-label="Increase target"
              className="min-h-[48px] min-w-[48px] rounded-control glossy-subcard flex items-center justify-center text-[var(--text-primary)] hover:border-[var(--border-strong)] active:scale-[0.98] transition-[transform,opacity,background-color,color,border-color]"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          <button
            type="submit"
            className="btn-md w-full liquid-neon-btn px-4 py-3"
          >
            {t('holidayComp.saveTargetBtn')}
          </button>
        </form>

        {/* Logged Adjustment Dates */}
        <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
          <h3 className="text-xs font-bold text-[var(--text-secondary)]">{t('holidayComp.loggedDatesTitle')}</h3>
          {adjustmentDates.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">{t('holidayComp.noDatesLogged')}</p>
          ) : (
            <ul className="space-y-1.5 max-h-36 overflow-y-auto">
              {adjustmentDates.map((item) => (
                <li
                  key={item.id}
                  className="rounded-control glossy-subcard px-3 py-2 flex items-center justify-between text-xs"
                >
                  <span className="inline-flex items-center gap-2 font-semibold text-[var(--text-primary)] tabular-nums">
                    <span
                      className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#7CE600] dark:bg-[#B8FF35] text-[#0C0E12] border border-[#67C500] dark:border-[#9BE01C]"
                      aria-hidden="true"
                    >
                      <Check className="h-2.5 w-2.5 stroke-[3]" />
                    </span>
                    {formatDateLocalized(item.date, language)}
                  </span>
                  <span className="text-[var(--text-muted)]">{t('dashboard.holidayAdjust')}</span>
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
            className="btn-md w-full rounded-control border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-primary)] hover:border-[var(--border-strong)] active:scale-[0.98] transition-[transform,opacity,background-color,color,border-color]"
          >
            {t('holidayComp.logAdjustmentBtn')}
          </button>
        )}
      </div>
    </BottomSheet>
  );
};
