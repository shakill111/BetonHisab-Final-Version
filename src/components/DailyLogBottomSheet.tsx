import React, { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { AnimatePresence, motion, type PanInfo } from 'motion/react';
import {
  ArrowLeft,
  Calendar,
  CalendarHeart,
  CheckCircle2,
  Clock,
  Coffee,
  Moon,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext';
import type { AttendanceStatus } from '../types/rmg';
import {
  calculateDailyOtAmount,
  calculateHourlyOtRate,
  calculateOtFromEndTime,
  getSmartAllowancesForOt,
} from '../utils/calculations';
import {
  formatCurrencyBDT,
  formatDateLocalized,
  formatNumberLocalized,
} from '../utils/dateHelpers';

interface DailyLogBottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  targetDate: string;
  initialStep?: 1 | 2;
  initialHasOt?: boolean;
}

interface AttendanceChoice {
  id: string;
  status: AttendanceStatus;
  isHolidayAdjustment: boolean;
  labelKey: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  cardClass: string;
  iconClass: string;
}

const ATTENDANCE_CHOICES: AttendanceChoice[] = [
  {
    id: 'present',
    status: 'present',
    isHolidayAdjustment: false,
    labelKey: 'dashboard.presentGeneral',
    icon: CheckCircle2,
    cardClass:
      'border-emerald-200 bg-gradient-to-r from-emerald-50 to-green-50/70 text-emerald-950 hover:border-[#00C853]',
    iconClass: 'bg-[#00C853] text-white',
  },
  {
    id: 'friday',
    status: 'friday_duty',
    isHolidayAdjustment: false,
    labelKey: 'dashboard.fridayDuty',
    icon: Sparkles,
    cardClass:
      'border-blue-200 bg-gradient-to-r from-blue-50 to-sky-50/70 text-blue-950 hover:border-blue-500',
    iconClass: 'bg-blue-600 text-white',
  },
  {
    id: 'holiday',
    status: 'holiday_duty',
    isHolidayAdjustment: true,
    labelKey: 'dashboard.holidayAdjust',
    icon: CalendarHeart,
    cardClass:
      'border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50/70 text-amber-950 hover:border-amber-500',
    iconClass: 'bg-amber-500 text-white',
  },
  {
    id: 'absent',
    status: 'absent',
    isHolidayAdjustment: false,
    labelKey: 'dashboard.absentOption',
    icon: XCircle,
    cardClass:
      'border-red-200 bg-gradient-to-r from-red-50 to-rose-50/70 text-red-950 hover:border-[#EF4444]',
    iconClass: 'bg-[#EF4444] text-white',
  },
];

const HOURS_PRESETS = [1, 2, 3, 4];

function hoursToDefaultEndTime(hours: number): string {
  const totalMinutes = 17 * 60 + Math.round(Math.max(0, hours) * 60);
  const wrapped = totalMinutes % (24 * 60);
  const hh = String(Math.floor(wrapped / 60)).padStart(2, '0');
  const mm = String(wrapped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export const DailyLogBottomSheet: React.FC<DailyLogBottomSheetProps> = ({
  isOpen,
  onClose,
  targetDate,
  initialStep = 1,
  initialHasOt,
}) => {
  const { t } = useTranslation();
  const {
    language,
    activeGrade,
    profile,
    attendance,
    overtime,
    upsertAttendanceAndOt,
  } = useApp();

  const [date, setDate] = useState(targetDate);
  const [step, setStep] = useState<1 | 2>(initialStep);
  const [status, setStatus] = useState<AttendanceStatus>('present');
  const [isHolidayAdjustment, setIsHolidayAdjustment] = useState(false);
  const [note, setNote] = useState('');

  const [hasOt, setHasOt] = useState(false);
  const [inputMethod, setInputMethod] = useState<'hours' | 'endTime'>('hours');
  const [hoursInput, setHoursInput] = useState('2');
  const [endTimeInput, setEndTimeInput] = useState('20:30');
  const [snackBill, setSnackBill] = useState(false);
  const [nightBill, setNightBill] = useState(false);

  // Sync modal state on open
  useEffect(() => {
    if (!isOpen) return;
    setDate(targetDate);
    setStep(initialStep);

    const existingAtt = attendance.find((a) => a.date === targetDate);
    const existingOt = overtime.find((o) => o.date === targetDate);

    if (existingAtt) {
      setStatus(existingAtt.status);
      setIsHolidayAdjustment(existingAtt.is_holiday_adjustment);
      setNote(existingAtt.note ?? '');
    } else {
      setStatus('present');
      setIsHolidayAdjustment(false);
      setNote('');
    }

    if (existingOt && existingOt.hours > 0) {
      setHasOt(true);
      setHoursInput(String(existingOt.hours));
      setEndTimeInput(hoursToDefaultEndTime(existingOt.hours));
      setSnackBill(existingOt.snack_bill);
      setNightBill(existingOt.night_bill);
      setInputMethod('hours');
    } else if (initialHasOt) {
      setHasOt(true);
      setInputMethod('hours');
      setHoursInput('2');
      setEndTimeInput('20:30');
      const smart = getSmartAllowancesForOt({ mode: 'hours', hours: 2 });
      setSnackBill(smart.snackBill);
      setNightBill(smart.nightBill);
    } else {
      setHasOt(false);
      setInputMethod('hours');
      setHoursInput('2');
      setEndTimeInput('20:30');
      setSnackBill(false);
      setNightBill(false);
    }
  }, [isOpen, targetDate, initialStep, initialHasOt, attendance, overtime]);

  // Escape key closes sheet
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const hourlyRate = calculateHourlyOtRate(activeGrade.basic_wage, profile.custom_ot_rate);

  const computedOtHours = useMemo(() => {
    if (status === 'absent' || !hasOt) return 0;
    if (inputMethod === 'endTime') {
      return calculateOtFromEndTime(endTimeInput).hours;
    }
    return Math.max(0, Number(hoursInput) || 0);
  }, [endTimeInput, hasOt, hoursInput, inputMethod, status]);

  const otCalc = useMemo(() => {
    return calculateDailyOtAmount({
      hours: computedOtHours,
      hourlyOtRate: hourlyRate,
      snackBill: hasOt && status !== 'absent' ? snackBill : false,
      nightBill: hasOt && status !== 'absent' ? nightBill : false,
    });
  }, [computedOtHours, hasOt, hourlyRate, nightBill, snackBill, status]);

  const handleSelectAttendance = (choice: AttendanceChoice) => {
    setStatus(choice.status);
    setIsHolidayAdjustment(choice.isHolidayAdjustment);
    if (choice.status === 'absent') {
      setHasOt(false);
      setSnackBill(false);
      setNightBill(false);
    }
    setStep(2);
  };

  const applySmartAllowances = (mode: 'hours' | 'endTime', hrs: number, endTime?: string) => {
    const smart = getSmartAllowancesForOt({ mode, hours: hrs, endTime });
    setSnackBill(smart.snackBill);
    setNightBill(smart.nightBill);
  };

  const handleToggleHasOt = (nextHasOt: boolean) => {
    setHasOt(nextHasOt);
    if (nextHasOt) {
      if (inputMethod === 'endTime') {
        const parsed = calculateOtFromEndTime(endTimeInput);
        applySmartAllowances('endTime', parsed.hours, endTimeInput);
      } else {
        applySmartAllowances('hours', Number(hoursInput) || 0);
      }
    } else {
      setSnackBill(false);
      setNightBill(false);
    }
  };

  const handleSwitchInputMethod = (nextMode: 'hours' | 'endTime') => {
    setInputMethod(nextMode);
    if (nextMode === 'endTime') {
      const parsed = calculateOtFromEndTime(endTimeInput);
      applySmartAllowances('endTime', parsed.hours, endTimeInput);
    } else {
      applySmartAllowances('hours', Number(hoursInput) || 0);
    }
  };

  const handleHoursChange = (val: string) => {
    setHoursInput(val);
    const num = Math.max(0, Number(val) || 0);
    applySmartAllowances('hours', num);
  };

  const handleEndTimeChange = (val: string) => {
    setEndTimeInput(val);
    const parsed = calculateOtFromEndTime(val);
    applySmartAllowances('endTime', parsed.hours, val);
  };

  const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > 90 || info.velocity.y > 500) {
      onClose();
    }
  };

  const handleSave = async () => {
    await upsertAttendanceAndOt({
      date,
      status,
      note,
      isHolidayAdjustment,
      otHours: status === 'absent' || !hasOt ? 0 : computedOtHours,
      snackBill: status === 'absent' || !hasOt ? false : snackBill,
      nightBill: status === 'absent' || !hasOt ? false : nightBill,
    });
    toast.success(t('dailyLog.savedToast'));
    onClose();
  };

  const activeChoice = ATTENDANCE_CHOICES.find(
    (c) => c.status === status && c.isHolidayAdjustment === isHolidayAdjustment
  ) ?? ATTENDANCE_CHOICES[0];

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            aria-hidden="true"
          />

          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={t('dailyLog.title')}
            initial={{ y: '100%', opacity: 0.9 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0.9 }}
            transition={{ type: 'spring', damping: 32, stiffness: 360 }}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.45 }}
            onDragEnd={handleDragEnd}
            className="relative z-10 w-full max-w-md max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-3xl border border-slate-100 bg-white shadow-[0_12px_40px_rgb(0,0,0,0.16)] pb-[env(safe-area-inset-bottom)] overflow-hidden"
          >
            {/* Top Drag Handle + Header */}
            <div className="shrink-0 px-5 pt-3 pb-3 border-b border-slate-100 bg-white">
              <div
                className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-slate-300 cursor-grab active:cursor-grabbing"
                aria-hidden="true"
              />
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#008f3b]">
                    {step === 1 ? t('dailyLog.step1Badge') : t('dailyLog.step2Badge')}
                  </span>
                  <h2 className="text-lg font-bold text-[#1E293B] truncate">
                    {t('dailyLog.title')}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {formatDateLocalized(date, language)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={t('common.close')}
                  className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 flex items-center justify-center rounded-2xl text-slate-500 hover:bg-slate-100 hover:text-[#1E293B] active:scale-95 transition-transform"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-5 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
              <AnimatePresence mode="wait">
                {step === 1 ? (
                  <motion.div
                    key="step-1"
                    initial={{ opacity: 0, x: -16 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -16 }}
                    transition={{ duration: 0.18 }}
                    className="space-y-4"
                  >
                    {/* Date selector */}
                    <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
                      <label
                        htmlFor="daily-log-date"
                        className="flex items-center gap-2 text-xs font-semibold text-slate-600 shrink-0"
                      >
                        <Calendar className="w-4 h-4 text-[#00C853]" aria-hidden="true" />
                        <span>{t('dailyLog.changeDate')}</span>
                      </label>
                      <input
                        id="daily-log-date"
                        type="date"
                        value={date}
                        onChange={(e) => {
                          if (e.target.value) setDate(e.target.value);
                        }}
                        className="bg-transparent text-sm font-bold text-[#1E293B] focus:outline-none text-right"
                      />
                    </div>

                    {/* 4 Large Selection Cards */}
                    <div className="space-y-2.5">
                      {ATTENDANCE_CHOICES.map((choice) => {
                        const Icon = choice.icon;
                        const isSelected =
                          status === choice.status &&
                          isHolidayAdjustment === choice.isHolidayAdjustment;
                        return (
                          <button
                            key={choice.id}
                            type="button"
                            onClick={() => handleSelectAttendance(choice)}
                            className={`w-full min-h-[60px] rounded-2xl border-2 px-4 py-3 flex items-center justify-between gap-3 text-left active:scale-95 transition-transform ${choice.cardClass} ${
                              isSelected ? 'ring-2 ring-[#1E293B]/20' : ''
                            }`}
                          >
                            <div className="flex items-center gap-3.5 min-w-0">
                              <span
                                className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 shadow-xs ${choice.iconClass}`}
                              >
                                <Icon className="w-5 h-5" aria-hidden />
                              </span>
                              <span className="text-base font-bold truncate">
                                {t(choice.labelKey)}
                              </span>
                            </div>
                            {isSelected && (
                              <span className="text-xs font-bold text-[#1E293B] shrink-0">✓</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="step-2"
                    initial={{ opacity: 0, x: 16 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 16 }}
                    transition={{ duration: 0.18 }}
                    className="space-y-3"
                  >
                    {/* Step 1 Summary + Back */}
                    <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2">
                      <span className="text-xs font-bold text-[#1E293B] truncate">
                        {t(activeChoice.labelKey)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setStep(1)}
                        className="min-h-[34px] px-2.5 rounded-xl text-xs font-semibold text-[#008f3b] hover:bg-emerald-50 active:scale-95 transition-transform inline-flex items-center gap-1 shrink-0"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t('dailyLog.backToAttendance')}</span>
                      </button>
                    </div>

                    {status === 'absent' ? (
                      /* Absent Path: Optional Reason Textarea + Save */
                      <div>
                        <label
                          htmlFor="absent-reason"
                          className="block text-xs font-semibold text-slate-600 mb-1.5"
                        >
                          {t('dailyLog.absentReasonLabel')}
                        </label>
                        <textarea
                          id="absent-reason"
                          rows={3}
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                          placeholder={t('dailyLog.absentReasonPlaceholder')}
                          className="w-full rounded-2xl border border-slate-200 p-3.5 text-sm text-[#1E293B] placeholder:text-slate-500 focus:border-[#00C853] focus:outline-none"
                        />
                      </div>
                    ) : (
                      /* Present/Friday/Holiday Path: Overtime Toggle + Smart Expandable Section */
                      <div className="space-y-3">
                        <div>
                          <p className="text-xs font-bold text-[#1E293B] mb-2">
                            {t('dailyLog.didWorkOtQuestion')}
                          </p>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => handleToggleHasOt(true)}
                              className={`min-h-[42px] rounded-2xl border-2 text-sm font-bold active:scale-95 transition-all ${
                                hasOt
                                  ? 'border-[#00C853] bg-[#00C853]/12 text-[#008f3b]'
                                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              {t('dailyLog.yes')}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleHasOt(false)}
                              className={`min-h-[42px] rounded-2xl border-2 text-sm font-bold active:scale-95 transition-all ${
                                !hasOt
                                  ? 'border-[#1E293B] bg-[#1E293B] text-white'
                                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              {t('dailyLog.no')}
                            </button>
                          </div>
                        </div>

                        <AnimatePresence initial={false}>
                          {hasOt && (
                            <motion.div
                              initial={{ opacity: 0, height: 0 }}
                              animate={{ opacity: 1, height: 'auto' }}
                              exit={{ opacity: 0, height: 0 }}
                              transition={{ duration: 0.2 }}
                              className="overflow-hidden space-y-3"
                            >
                              {/* Input Method Toggle: By Hours vs By End Time */}
                              <div className="grid grid-cols-2 gap-1 rounded-2xl bg-slate-100 p-1">
                                <button
                                  type="button"
                                  onClick={() => handleSwitchInputMethod('hours')}
                                  className={`min-h-[36px] rounded-xl text-xs font-bold transition-colors ${
                                    inputMethod === 'hours'
                                      ? 'bg-white text-[#1E293B] shadow-xs'
                                      : 'text-slate-500 hover:text-[#1E293B]'
                                  }`}
                                >
                                  {t('dailyLog.byHours')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSwitchInputMethod('endTime')}
                                  className={`min-h-[36px] rounded-xl text-xs font-bold transition-colors ${
                                    inputMethod === 'endTime'
                                      ? 'bg-white text-[#1E293B] shadow-xs'
                                      : 'text-slate-500 hover:text-[#1E293B]'
                                  }`}
                                >
                                  {t('dailyLog.byEndTime')}
                                </button>
                              </div>

                              {inputMethod === 'hours' ? (
                                <div className="space-y-2">
                                  <div className="grid grid-cols-4 gap-2">
                                    {HOURS_PRESETS.map((preset) => {
                                      const active = Number(hoursInput) === preset;
                                      return (
                                        <button
                                          key={preset}
                                          type="button"
                                          onClick={() => handleHoursChange(String(preset))}
                                          className={`min-h-[40px] rounded-2xl border text-xs font-bold tabular-nums active:scale-95 transition-transform ${
                                            active
                                              ? 'border-[#00C853] bg-[#00C853]/12 text-[#008f3b]'
                                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                                          }`}
                                        >
                                          {formatNumberLocalized(preset, language)}{' '}
                                          {t('attendance.hoursSuffix')}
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
                                      type="number"
                                      step="0.5"
                                      min="0"
                                      max="16"
                                      aria-label={t('attendance.otHours')}
                                      value={hoursInput}
                                      onChange={(e) => handleHoursChange(e.target.value)}
                                      className="w-full min-h-[44px] rounded-2xl border border-slate-200 pl-10 pr-4 text-base font-bold text-[#1E293B] tabular-nums focus:border-[#00C853] focus:outline-none"
                                    />
                                  </div>
                                </div>
                              ) : (
                                <div className="space-y-1.5">
                                  <label
                                    htmlFor="daily-log-end-time"
                                    className="block text-xs font-semibold text-slate-600"
                                  >
                                    {t('dailyLog.endTimeLabel')}
                                  </label>
                                  <input
                                    id="daily-log-end-time"
                                    type="time"
                                    value={endTimeInput}
                                    onChange={(e) => handleEndTimeChange(e.target.value)}
                                    className="w-full min-h-[44px] rounded-2xl border border-slate-200 px-4 text-base font-bold text-[#1E293B] tabular-nums focus:border-[#00C853] focus:outline-none"
                                  />
                                  <p className="text-xs font-medium text-[#008f3b] tabular-nums">
                                    {t('dailyLog.endTimeHint', {
                                      hours: formatNumberLocalized(computedOtHours, language, 1),
                                    })}
                                  </p>
                                </div>
                              )}

                              {/* Smart iOS-style Allowance Toggles */}
                              <div className="space-y-2">
                                <div className="rounded-2xl border border-slate-200 px-3 py-2 flex items-center justify-between gap-3">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <span className="h-8 w-8 rounded-xl bg-emerald-50 text-[#008f3b] flex items-center justify-center shrink-0">
                                      <Coffee className="w-4 h-4" aria-hidden="true" />
                                    </span>
                                    <div className="min-w-0">
                                      <p className="text-xs font-bold text-[#1E293B] truncate">
                                        {t('dailyLog.snacksLabel')}
                                      </p>
                                      <p className="text-[11px] text-slate-500 truncate">
                                        {t('dailyLog.smartSnacksHint')}
                                      </p>
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    role="switch"
                                    aria-checked={snackBill}
                                    aria-label={t('dailyLog.snacksLabel')}
                                    onClick={() => setSnackBill((prev) => !prev)}
                                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none ${
                                      snackBill ? 'bg-[#00C853]' : 'bg-slate-300'
                                    }`}
                                  >
                                    <span
                                      className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
                                        snackBill ? 'translate-x-5.5' : 'translate-x-1'
                                      }`}
                                    />
                                  </button>
                                </div>

                                <div className="rounded-2xl border border-slate-200 px-3 py-2 flex items-center justify-between gap-3">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <span className="h-8 w-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                                      <Moon className="w-4 h-4" aria-hidden="true" />
                                    </span>
                                    <div className="min-w-0">
                                      <p className="text-xs font-bold text-[#1E293B] truncate">
                                        {t('dailyLog.nightLabel')}
                                      </p>
                                      <p className="text-[11px] text-slate-500 truncate">
                                        {t('dailyLog.smartNightHint')}
                                      </p>
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    role="switch"
                                    aria-checked={nightBill}
                                    aria-label={t('dailyLog.nightLabel')}
                                    onClick={() => setNightBill((prev) => !prev)}
                                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none ${
                                      nightBill ? 'bg-[#00C853]' : 'bg-slate-300'
                                    }`}
                                  >
                                    <span
                                      className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
                                        nightBill ? 'translate-x-5.5' : 'translate-x-1'
                                      }`}
                                    />
                                  </button>
                                </div>
                              </div>

                              {/* Live Calculation Box */}
                              <div className="rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50/80 via-white to-green-50/50 p-3 space-y-1">
                                <div className="flex items-center justify-between text-xs text-slate-600 tabular-nums">
                                  <span>
                                    {formatNumberLocalized(computedOtHours, language, 1)}{' '}
                                    {t('attendance.hoursSuffix')} ×{' '}
                                    {formatCurrencyBDT(hourlyRate, language, 2)}
                                  </span>
                                  <span className="font-bold text-[#1E293B]">
                                    {formatCurrencyBDT(otCalc.otPay, language, 2)}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between text-xs text-slate-600 tabular-nums">
                                  <span>{t('dailyLog.allowancesLine')}</span>
                                  <span className="font-bold text-[#1E293B]">
                                    {formatCurrencyBDT(otCalc.allowancePay, language)}
                                  </span>
                                </div>
                                <div className="pt-1 border-t border-emerald-100 flex items-center justify-between">
                                  <span className="text-xs font-bold text-emerald-900">
                                    {t('dailyLog.dailyTotalOt')}
                                  </span>
                                  <span className="text-sm font-bold text-[#008f3b] tabular-nums">
                                    {formatCurrencyBDT(otCalc.total, language, 2)}
                                  </span>
                                </div>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Sticky Final Action Footer */}
            {step === 2 && (
              <div className="shrink-0 px-5 py-3.5 border-t border-slate-100 bg-white/95 backdrop-blur-md">
                <button
                  type="button"
                  onClick={handleSave}
                  className="w-full min-h-[54px] rounded-2xl bg-[#00C853] text-white text-sm font-bold shadow-[0_8px_20px_rgba(0,200,83,0.22)] hover:bg-[#00b248] active:scale-95 transition-transform"
                >
                  {t('dailyLog.saveDailyLog')}
                </button>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
