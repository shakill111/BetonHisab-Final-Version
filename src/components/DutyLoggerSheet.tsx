import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Coffee, Moon } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { AttendanceStatus } from '../types/rmg';
import { calculateDailyOtAmount, calculateHourlyOtRate } from '../utils/calculations';
import { formatCurrencyBDT, formatDateLocalized, isFridayIsoDate } from '../utils/dateHelpers';
import { BottomSheet } from './BottomSheet';

interface DutyLoggerSheetProps {
  isOpen: boolean;
  onClose: () => void;
  targetDate: string;
}

export const DutyLoggerSheet: React.FC<DutyLoggerSheetProps> = ({ isOpen, onClose, targetDate }) => {
  const { t } = useTranslation();
  const { language, activeGrade, profile, attendance, overtime, upsertAttendanceAndOt } = useApp();

  const [status, setStatus] = useState<AttendanceStatus>('present');
  const [otHours, setOtHours] = useState<string>('2');
  const [snackBill, setSnackBill] = useState<boolean>(true);
  const [nightBill, setNightBill] = useState<boolean>(false);
  const [isHolidayAdjustment, setIsHolidayAdjustment] = useState<boolean>(false);
  const [note, setNote] = useState<string>('');
  const [isSaving, setIsSaving] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) return;
    const existingAtt = attendance.find((a) => a.date === targetDate);
    const existingOt = overtime.find((o) => o.date === targetDate);

    if (existingAtt) {
      setStatus(existingAtt.status);
      setNote(existingAtt.note);
      setIsHolidayAdjustment(existingAtt.is_holiday_adjustment);
    } else {
      setStatus(isFridayIsoDate(targetDate) ? 'friday_duty' : 'present');
      setNote('');
      setIsHolidayAdjustment(false);
    }

    if (existingOt) {
      setOtHours(String(existingOt.hours));
      setSnackBill(existingOt.snack_bill);
      setNightBill(existingOt.night_bill);
    } else {
      setOtHours('2');
      setSnackBill(true);
      setNightBill(false);
    }
  }, [isOpen, targetDate, attendance, overtime]);

  const hourlyRate = calculateHourlyOtRate(activeGrade.basic_wage, profile.custom_ot_rate);
  const parsedHours = status === 'absent' ? 0 : Math.max(0, Math.min(16, Number(otHours) || 0));
  const dailyPreview = calculateDailyOtAmount({
    hours: parsedHours,
    hourlyOtRate: hourlyRate,
    snackBill: status === 'absent' ? false : snackBill,
    nightBill: status === 'absent' ? false : nightBill,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      await upsertAttendanceAndOt({
        date: targetDate,
        status,
        note,
        isHolidayAdjustment:
          status === 'friday_duty' || status === 'holiday_duty' ? isHolidayAdjustment : false,
        otHours: parsedHours,
        snackBill: status === 'absent' ? false : snackBill,
        nightBill: status === 'absent' ? false : nightBill,
      });
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const statuses: { key: AttendanceStatus; label: string }[] = [
    { key: 'present', label: t('attendance.present') },
    { key: 'absent', label: t('attendance.absent') },
    { key: 'friday_duty', label: t('attendance.friday_duty') },
    { key: 'holiday_duty', label: t('attendance.holiday_duty') },
  ];

  const quickHours = [0, 1, 2, 3, 4];

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={t('dashboard.logTodayBtn')}
      subtitle={formatDateLocalized(targetDate, language)}
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <span className="block text-xs font-semibold text-slate-500 mb-1.5">
            {t('dashboard.todayStatus')}
          </span>
          <div className="grid grid-cols-2 gap-2">
            {statuses.map((item) => {
              const active = status === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setStatus(item.key)}
                  className={`min-h-[44px] px-3 py-2 rounded-2xl text-sm font-semibold border text-left flex items-center justify-between active:scale-95 transition-transform ${
                    active
                      ? item.key === 'absent'
                        ? 'bg-[#EF4444]/10 border-[#EF4444] text-[#EF4444]'
                        : 'bg-[#00C853]/10 border-[#00C853] text-[#008f3b]'
                      : 'bg-white border-slate-200 text-[#1E293B] hover:bg-slate-50'
                  }`}
                >
                  <span className="truncate">{item.label}</span>
                  {active && <Check className="w-4 h-4 shrink-0" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </div>

        {(status === 'friday_duty' || status === 'holiday_duty') && (
          <label className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={isHolidayAdjustment}
              onChange={(e) => setIsHolidayAdjustment(e.target.checked)}
              className="mt-0.5 h-5 w-5 rounded accent-[#00C853]"
            />
            <span className="text-xs sm:text-sm text-[#1E293B] leading-snug">
              {t('attendance.holidayAdjust')}
            </span>
          </label>
        )}

        {status !== 'absent' && (
          <>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="ot-hours-input" className="text-xs font-semibold text-slate-500">
                  {t('attendance.otHours')}
                </label>
                <span className="text-xs font-medium text-slate-500 tabular-nums">
                  {formatCurrencyBDT(hourlyRate, language, 2)} / {t('attendance.hoursSuffix')}
                </span>
              </div>
              <div className="flex items-center gap-2 mb-2">
                {quickHours.map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => {
                      setOtHours(String(h));
                      if (h >= 2) setSnackBill(true);
                    }}
                    className={`flex-1 min-h-[42px] rounded-2xl text-sm font-semibold border tabular-nums active:scale-95 transition-transform ${
                      Number(otHours) === h
                        ? 'bg-[#1E293B] border-[#1E293B] text-white'
                        : 'bg-white border-slate-200 text-[#1E293B] hover:bg-slate-50'
                    }`}
                  >
                    {h}h
                  </button>
                ))}
              </div>
              <input
                id="ot-hours-input"
                type="number"
                step="0.5"
                min="0"
                max="16"
                value={otHours}
                onChange={(e) => setOtHours(e.target.value)}
                className="w-full min-h-[44px] rounded-2xl border border-slate-200 bg-white px-4 py-2 text-base font-semibold text-[#1E293B] tabular-nums focus:border-[#00C853] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={() => setSnackBill((prev) => !prev)}
                className={`min-h-[44px] flex items-center justify-between rounded-2xl border px-4 py-2 text-sm font-medium active:scale-95 transition-transform ${
                  snackBill
                    ? 'border-[#00C853] bg-[#00C853]/10 text-[#008f3b]'
                    : 'border-slate-200 bg-white text-[#1E293B]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Coffee className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{t('attendance.snackBill')}</span>
                </span>
                {snackBill && <Check className="w-4 h-4 shrink-0" aria-hidden="true" />}
              </button>

              <button
                type="button"
                onClick={() => setNightBill((prev) => !prev)}
                className={`min-h-[44px] flex items-center justify-between rounded-2xl border px-4 py-2 text-sm font-medium active:scale-95 transition-transform ${
                  nightBill
                    ? 'border-[#1E293B] bg-[#1E293B]/10 text-[#1E293B]'
                    : 'border-slate-200 bg-white text-[#1E293B]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Moon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{t('attendance.nightBill')}</span>
                </span>
                {nightBill && <Check className="w-4 h-4 shrink-0" aria-hidden="true" />}
              </button>
            </div>
          </>
        )}

        <div>
          <label htmlFor="duty-note-input" className="block text-xs font-semibold text-slate-500 mb-1">
            {t('attendance.noteLabel')}
          </label>
          <input
            id="duty-note-input"
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t('attendance.notePlaceholder')}
            className="w-full min-h-[44px] rounded-2xl border border-slate-200 bg-white px-4 py-2 text-sm text-[#1E293B] placeholder:text-slate-400 focus:border-[#00C853] focus:outline-none"
          />
        </div>

        <div className="sticky bottom-0 bg-white pt-2 pb-1 space-y-2.5 border-t border-slate-100">
          <div className="rounded-2xl bg-slate-50 border border-slate-100 px-4 py-2.5 flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600">{t('attendance.projectedPay')}</span>
            <span className="text-base font-bold text-[#1E293B] tabular-nums">
              {formatCurrencyBDT(dailyPreview.total, language, 2)}
            </span>
          </div>

          <button
            type="submit"
            disabled={isSaving}
            className="w-full min-h-[48px] rounded-2xl bg-[#00C853] px-5 py-3 text-base font-semibold text-white shadow-sm hover:bg-[#00b248] disabled:opacity-60 active:scale-95 transition-transform"
          >
            {t('attendance.saveEntry')}
          </button>
        </div>
      </form>
    </BottomSheet>
  );
};
