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
  Flame,
  Moon,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { InfoHintButton } from './InfoHintButton';
import { useApp } from '../context/AppContext';
import type { AttendanceStatus } from '../types/rmg';
import {
  DEFAULT_NIGHT_BILL_BDT,
  DEFAULT_SNACK_BILL_BDT,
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
  selectedCardClass: string;
  iconClass: string;
  checkBadgeClass: string;
}

const ATTENDANCE_CHOICES: AttendanceChoice[] = [
  {
    id: 'present',
    status: 'present',
    isHolidayAdjustment: false,
    labelKey: 'dashboard.presentGeneral',
    icon: CheckCircle2,
    cardClass:
      'border-[#75E900]/60 dark:border-[#B8FF35]/50 bg-gradient-to-r from-[#CCFF66]/42 via-[#B8FF35]/22 to-[#75E900]/10 dark:from-[#B8FF35]/22 dark:via-[#162413] dark:to-[#0C140B] text-[var(--text-primary)] shadow-[0_8px_22px_-10px_rgba(117,233,0,0.42)] hover:border-[#75E900] dark:hover:border-[#B8FF35]',
    selectedCardClass:
      'ring-2 ring-[#75E900] dark:ring-[#B8FF35] bg-gradient-to-r from-[#CCFF66]/62 via-[#B8FF35]/34 to-[#75E900]/20 dark:from-[#B8FF35]/30 dark:via-[#1B2D17] dark:to-[#101C0E]',
    iconClass:
      'liquid-neon-btn text-[#090D0A]',
    checkBadgeClass:
      'bg-[#75E900] dark:bg-[#B8FF35] text-[#090D0A]',
  },
  {
    id: 'friday',
    status: 'friday_duty',
    isHolidayAdjustment: false,
    labelKey: 'dashboard.fridayDuty',
    icon: Sparkles,
    cardClass:
      'border-[#FF8A24]/60 bg-gradient-to-r from-[#FFA754]/30 via-[#FF8A24]/16 to-[#FF8A24]/6 dark:from-[#FF8A24]/24 dark:via-[#23160B] dark:to-[#150E07] text-[var(--text-primary)] shadow-[0_8px_22px_-10px_rgba(255,138,36,0.34)] hover:border-[#FF8A24]',
    selectedCardClass:
      'ring-2 ring-[#FF8A24]',
    iconClass: 'liquid-orange-btn text-[#090D0A]',
    checkBadgeClass: 'bg-[#FF8A24] text-[#090D0A]',
  },
  {
    id: 'holiday',
    status: 'holiday_duty',
    isHolidayAdjustment: true,
    labelKey: 'dashboard.holidayAdjust',
    icon: CalendarHeart,
    cardClass:
      'border-[#28312A] dark:border-[#B8FF35]/35 bg-gradient-to-r from-[#1A241C] via-[#101612] to-[#090D0A] text-white shadow-[0_10px_24px_-10px_rgba(9,13,10,0.52)] hover:border-[#B8FF35]',
    selectedCardClass:
      'ring-2 ring-[#B8FF35]',
    iconClass: 'bg-[#B8FF35] text-[#090D0A] shadow-[0_4px_14px_rgba(184,255,53,0.42)]',
    checkBadgeClass: 'bg-[#B8FF35] text-[#090D0A]',
  },
  {
    id: 'absent',
    status: 'absent',
    isHolidayAdjustment: false,
    labelKey: 'dashboard.absentOption',
    icon: XCircle,
    cardClass:
      'border-[#FF4545]/60 bg-gradient-to-r from-[#FF6060]/28 via-[#FF4545]/15 to-[#FF4545]/5 dark:from-[#FF4545]/24 dark:via-[#281012] dark:to-[#180A0B] text-[#B91C1C] dark:text-[#FF8585] shadow-[0_8px_22px_-10px_rgba(255,69,69,0.34)] hover:border-[#FF4545]',
    selectedCardClass:
      'ring-2 ring-[#FF4545]',
    iconClass: 'liquid-red-btn text-white',
    checkBadgeClass: 'bg-[#FF4545] text-white',
  },
];

const HOURS_PRESETS = [1, 2, 3, 4, 5, 6, 7, 8];

function hoursToDefaultEndTime(hours: number): string {
  const totalMinutes = 17 * 60 + Math.round(Math.max(0, hours) * 60);
  const wrapped = totalMinutes % (24 * 60);
  const hh = String(Math.floor(wrapped / 60)).padStart(2, '0');
  const mm = String(wrapped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function formatShiftTimeLabel(totalMinutes24: number, language: 'bn' | 'en'): string {
  const wrapped = ((Math.round(totalMinutes24) % (24 * 60)) + 24 * 60) % (24 * 60);
  const hour24 = Math.floor(wrapped / 60);
  const minute = wrapped % 60;
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;

  if (language === 'bn') {
    let period = 'রাত';
    if (hour24 >= 5 && hour24 < 12) period = 'সকাল';
    else if (hour24 >= 12 && hour24 < 16) period = 'দুপুর';
    else if (hour24 >= 16 && hour24 < 18) period = 'বিকেল';
    else if (hour24 >= 18 && hour24 < 20) period = 'সন্ধ্যা';
    const hhBn = formatNumberLocalized(hour12, 'bn');
    const mmBn = formatNumberLocalized(minute, 'bn').padStart(2, '০');
    return `${period} ${hhBn}:${mmBn}`;
  }

  const suffix = hour24 >= 12 ? 'PM' : 'AM';
  return `${hour12}:${String(minute).padStart(2, '0')} ${suffix}`;
}

function formatEndTimeInputDisplay(endTime: string, language: 'bn' | 'en'): string {
  const [hhRaw, mmRaw] = endTime.split(':').map(Number);
  if (!Number.isFinite(hhRaw) || !Number.isFinite(mmRaw)) {
    return formatShiftTimeLabel(17 * 60, language);
  }
  return formatShiftTimeLabel(hhRaw * 60 + mmRaw, language);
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

  // Escape key closes sheet (unless an InfoHintButton popover is open)
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.querySelector('[data-floating-overlay="true"]')) return;
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const hourlyRate = calculateHourlyOtRate(
    activeGrade.basic_wage,
    profile.custom_ot_rate,
    profile.dearness_allowance ?? 0
  );
  const snackAmount = profile.snack_bill_rate ?? DEFAULT_SNACK_BILL_BDT;
  const nightAmount = profile.night_bill_rate ?? DEFAULT_NIGHT_BILL_BDT;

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
      snackAmount,
      nightAmount,
    });
  }, [computedOtHours, hasOt, hourlyRate, nightAmount, nightBill, snackAmount, snackBill, status]);

  const shiftEndTimeLabel = useMemo(() => {
    if (inputMethod === 'endTime') {
      return formatEndTimeInputDisplay(endTimeInput, language);
    }
    return formatShiftTimeLabel(17 * 60 + computedOtHours * 60, language);
  }, [computedOtHours, endTimeInput, inputMethod, language]);

  const isAutoSnackActive = hasOt && status !== 'absent' && computedOtHours >= 3 && snackBill;
  const isAutoNightActive = hasOt && status !== 'absent' && computedOtHours >= 7 && nightBill;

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
            transition={{ duration: 0.08 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#090D0A]/65 backdrop-blur-xs"
            aria-hidden="true"
          />

          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={t('dailyLog.title')}
            initial={{ y: '100%', opacity: 0.94 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0.94 }}
            transition={{ type: 'spring', damping: 38, stiffness: 580, mass: 0.7 }}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.45 }}
            onDragEnd={handleDragEnd}
            className="relative z-10 w-full max-w-md max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[0_24px_60px_-14px_rgba(0,0,0,0.68)] pb-[env(safe-area-inset-bottom)] overflow-hidden"
          >
            {/* Top Drag Handle + Header */}
            <div className="shrink-0 px-5 pt-3 pb-3 border-b border-[var(--border-subtle)] glass-bar">
              <div
                className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-[var(--border-strong)] cursor-grab active:cursor-grabbing"
                aria-hidden="true"
              />
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-accent-neon">
                      {step === 1 ? t('dailyLog.step1Badge') : t('dailyLog.step2Badge')}
                    </span>
                    <InfoHintButton
                      title={step === 1 ? t('dailyLog.attendanceInfoTitle') : t('dailyLog.otInfoTitle')}
                      body={step === 1 ? t('dailyLog.attendanceInfoBody') : t('dailyLog.otInfoBody')}
                      ariaLabel={step === 1 ? t('dailyLog.attendanceInfoTitle') : t('dailyLog.otInfoTitle')}
                    />
                  </div>
                  <h2 className="text-lg font-extrabold text-[var(--text-primary)] truncate">
                    {t('dailyLog.title')}
                  </h2>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5 tabular-nums">
                    {formatDateLocalized(date, language)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={t('common.close')}
                  className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 flex items-center justify-center rounded-2xl text-[var(--text-muted)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)] active:scale-95 transition-all"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-5 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
              <AnimatePresence initial={false}>
                {step === 1 ? (
                  <motion.div
                    key="step-1"
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.08, ease: [0.2, 0, 0, 1] }}
                    className="space-y-4"
                  >
                    {/* Date selector */}
                    <div className="flex items-center justify-between gap-3 rounded-2xl glossy-subcard px-3.5 py-2.5">
                      <label
                        htmlFor="daily-log-date"
                        className="flex items-center gap-2 text-xs font-bold text-[var(--text-secondary)] shrink-0"
                      >
                        <Calendar className="w-4 h-4 text-accent-neon" aria-hidden="true" />
                        <span>{t('dailyLog.changeDate')}</span>
                      </label>
                      <input
                        id="daily-log-date"
                        type="date"
                        value={date}
                        onChange={(e) => {
                          if (e.target.value) setDate(e.target.value);
                        }}
                        className="bg-transparent text-sm font-bold text-[var(--text-primary)] focus:outline-none text-right tabular-nums dark:[color-scheme:dark]"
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
                            className={`w-full min-h-[62px] rounded-2xl border-2 px-4 py-3 flex items-center justify-between gap-3 text-left active:scale-95 transition-all ${choice.cardClass} ${
                              isSelected ? choice.selectedCardClass : ''
                            }`}
                          >
                            <div className="flex items-center gap-3.5 min-w-0">
                              <span
                                className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${choice.iconClass}`}
                              >
                                <Icon className="w-5 h-5" aria-hidden />
                              </span>
                              <span className="text-[15px] sm:text-base font-extrabold truncate">
                                {t(choice.labelKey)}
                              </span>
                            </div>
                            {isSelected && (
                              <span
                                className={`h-6 w-6 rounded-full flex items-center justify-center shrink-0 shadow-xs ${choice.checkBadgeClass}`}
                                aria-hidden="true"
                              >
                                <CheckCircle2 className="w-4 h-4" />
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="step-2"
                    initial={{ opacity: 0, x: 8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.08, ease: [0.2, 0, 0, 1] }}
                    className="space-y-3"
                  >
                    {/* Step 1 Summary + Back */}
                    <div className="flex items-center justify-between gap-2 rounded-2xl glossy-subcard px-3.5 py-2">
                      <span className="text-xs font-bold text-[var(--text-primary)] truncate">
                        {t(activeChoice.labelKey)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setStep(1)}
                        className="min-h-[36px] px-3 rounded-xl text-[13px] font-extrabold text-accent-neon hover:bg-[#B8FF35]/15 active:scale-95 transition-transform inline-flex items-center gap-1 shrink-0"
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
                          className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5"
                        >
                          {t('dailyLog.absentReasonLabel')}
                        </label>
                        <textarea
                          id="absent-reason"
                          rows={3}
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                          placeholder={t('dailyLog.absentReasonPlaceholder')}
                          className="app-input min-h-[96px] py-3"
                        />
                      </div>
                    ) : (
                      /* Present/Friday/Holiday Path: Overtime Toggle + Smart Expandable Section */
                      <div className="space-y-3">
                        <div>
                          <div className="flex items-center gap-1.5 mb-2">
                            <p className="text-xs font-bold text-[var(--text-primary)]">
                              {t('dailyLog.didWorkOtQuestion')}
                            </p>
                            <InfoHintButton
                              title={t('dailyLog.otInfoTitle')}
                              body={t('dailyLog.otInfoBody')}
                              ariaLabel={t('dailyLog.otInfoTitle')}
                            />
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => handleToggleHasOt(true)}
                              className={`min-h-[46px] rounded-2xl border text-[15px] font-extrabold active:scale-95 transition-all ${
                                hasOt
                                  ? 'liquid-neon-btn'
                                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              {t('dailyLog.yes')}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleHasOt(false)}
                              className={`min-h-[46px] rounded-2xl border text-[15px] font-extrabold active:scale-95 transition-all ${
                                !hasOt
                                  ? 'border-[#090D0A] dark:border-white bg-[#090D0A] dark:bg-white text-white dark:text-[#090D0A]'
                                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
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
                              <div className="grid grid-cols-2 gap-1 rounded-2xl glossy-subcard p-1">
                                <button
                                  type="button"
                                  onClick={() => handleSwitchInputMethod('hours')}
                                  className={`min-h-[40px] rounded-xl text-[13px] font-extrabold transition-all ${
                                    inputMethod === 'hours'
                                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs border border-[var(--border-subtle)]'
                                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                  }`}
                                >
                                  {t('dailyLog.byHours')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSwitchInputMethod('endTime')}
                                  className={`min-h-[40px] rounded-xl text-[13px] font-extrabold transition-all ${
                                    inputMethod === 'endTime'
                                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs border border-[var(--border-subtle)]'
                                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                  }`}
                                >
                                  {t('dailyLog.byEndTime')}
                                </button>
                              </div>

                              {inputMethod === 'hours' ? (
                                <div className="space-y-2">
                                  <div
                                    onPointerDown={(e) => e.stopPropagation()}
                                    className="flex items-center gap-2 overflow-x-auto pb-1 snap-x snap-mandatory touch-pan-x"
                                    aria-label={t('attendance.otHours')}
                                  >
                                    {HOURS_PRESETS.map((preset) => {
                                      const active = Number(hoursInput) === preset;
                                      const isHighOt = preset >= 5;
                                      return (
                                        <button
                                          key={preset}
                                          type="button"
                                          onClick={() => handleHoursChange(String(preset))}
                                          className={`w-[calc((100%-1.5rem)/4)] shrink-0 snap-start min-h-[42px] rounded-2xl border text-[13px] font-extrabold tabular-nums active:scale-95 transition-all inline-flex items-center justify-center gap-1 ${
                                            active
                                              ? isHighOt
                                                ? 'border-[#FF6A1A] bg-gradient-to-b from-[#FF9F38] via-[#FF7A1C] to-[#FF4D1A] text-white shadow-[0_6px_18px_rgba(255,106,26,0.38)]'
                                                : 'liquid-neon-btn'
                                              : isHighOt
                                                ? 'border-[#FF8A24]/40 bg-[#FF8A24]/10 text-[#C85A00] dark:text-[#FF9E44] hover:border-[#FF8A24]'
                                                : 'border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                                          }`}
                                        >
                                          {isHighOt && <Flame className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
                                          <span>
                                            {formatNumberLocalized(preset, language)}{' '}
                                            {t('attendance.hoursSuffix')}
                                          </span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                  <div className="relative">
                                    <Clock
                                      className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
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
                                      className="app-input pl-10 pr-4 text-base font-bold tabular-nums"
                                    />
                                  </div>
                                </div>
                              ) : (
                                <div className="space-y-1.5">
                                  <label
                                    htmlFor="daily-log-end-time"
                                    className="block text-xs font-bold text-[var(--text-secondary)]"
                                  >
                                    {t('dailyLog.endTimeLabel')}
                                  </label>
                                  <input
                                    id="daily-log-end-time"
                                    type="time"
                                    value={endTimeInput}
                                    onChange={(e) => handleEndTimeChange(e.target.value)}
                                    className="app-input text-base font-bold tabular-nums dark:[color-scheme:dark]"
                                  />
                                  <p className="text-xs font-semibold text-accent-neon tabular-nums">
                                    {t('dailyLog.endTimeHint', {
                                      hours: formatNumberLocalized(computedOtHours, language, 1),
                                    })}
                                  </p>
                                </div>
                              )}

                              {/* Live RMG Duty Window Readout (8 AM – 5 PM + OT) */}
                              <div className="rounded-xl border border-[#75E900]/30 dark:border-[#B8FF35]/25 bg-[#75E900]/8 dark:bg-[#B8FF35]/8 px-3 py-2 flex items-center gap-2 text-[11px] font-semibold text-[var(--text-primary)] tabular-nums">
                                <Clock className="w-3.5 h-3.5 text-accent-neon shrink-0" aria-hidden="true" />
                                <span className="truncate">
                                  {t('dailyLog.shiftScheduleLine', { endTime: shiftEndTimeLabel })}
                                </span>
                              </div>

                              {/* Smart Allowance Toggles */}
                              <div className="space-y-2">
                                <div className="rounded-2xl glossy-subcard px-3 py-2 flex items-center justify-between gap-3">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <span className="h-8 w-8 rounded-xl bg-[#B8FF35]/20 text-accent-neon flex items-center justify-center shrink-0">
                                      <Coffee className="w-4 h-4" aria-hidden="true" />
                                    </span>
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5">
                                        <p className="text-xs font-bold text-[var(--text-primary)] truncate">
                                          {t('dailyLog.snacksLabel', {
                                            amount: formatCurrencyBDT(snackAmount, language),
                                          })}
                                        </p>
                                        {isAutoSnackActive && (
                                          <span className="px-1.5 py-0.5 rounded-md bg-[#75E900]/20 dark:bg-[#B8FF35]/20 text-accent-neon text-[10px] font-extrabold leading-none shrink-0">
                                            {t('dailyLog.autoBadge')}
                                          </span>
                                        )}
                                      </div>
                                      <p className="text-[11px] text-[var(--text-muted)] truncate">
                                        {t('dailyLog.smartSnacksHint')}
                                      </p>
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    role="switch"
                                    aria-checked={snackBill}
                                    aria-label={t('dailyLog.snacksLabel', {
                                      amount: formatCurrencyBDT(snackAmount, language),
                                    })}
                                    onClick={() => setSnackBill((prev) => !prev)}
                                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none ${
                                      snackBill
                                        ? 'bg-[#75E900] dark:bg-[#B8FF35]'
                                        : 'bg-[var(--border-strong)]'
                                    }`}
                                  >
                                    <span
                                      className={`inline-block h-4.5 w-4.5 transform rounded-full shadow-sm transition-transform duration-200 ${
                                        snackBill
                                          ? 'translate-x-5.5 bg-white dark:bg-[#090D0A]'
                                          : 'translate-x-1 bg-white'
                                      }`}
                                    />
                                  </button>
                                </div>

                                <div className="rounded-2xl glossy-subcard px-3 py-2 flex items-center justify-between gap-3">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <span className="h-8 w-8 rounded-xl bg-[#FF8A24]/18 text-[#C85A00] dark:text-[#FF8A24] flex items-center justify-center shrink-0">
                                      <Moon className="w-4 h-4" aria-hidden="true" />
                                    </span>
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5">
                                        <p className="text-xs font-bold text-[var(--text-primary)] truncate">
                                          {t('dailyLog.nightLabel', {
                                            amount: formatCurrencyBDT(nightAmount, language),
                                          })}
                                        </p>
                                        {isAutoNightActive && (
                                          <span className="px-1.5 py-0.5 rounded-md bg-[#FF8A24]/20 text-[#C85A00] dark:text-[#FF9E44] text-[10px] font-extrabold leading-none shrink-0">
                                            {t('dailyLog.autoBadge')}
                                          </span>
                                        )}
                                      </div>
                                      <p className="text-[11px] text-[var(--text-muted)] truncate">
                                        {t('dailyLog.smartNightHint')}
                                      </p>
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    role="switch"
                                    aria-checked={nightBill}
                                    aria-label={t('dailyLog.nightLabel', {
                                      amount: formatCurrencyBDT(nightAmount, language),
                                    })}
                                    onClick={() => setNightBill((prev) => !prev)}
                                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none ${
                                      nightBill
                                        ? 'bg-[#75E900] dark:bg-[#B8FF35]'
                                        : 'bg-[var(--border-strong)]'
                                    }`}
                                  >
                                    <span
                                      className={`inline-block h-4.5 w-4.5 transform rounded-full shadow-sm transition-transform duration-200 ${
                                        nightBill
                                          ? 'translate-x-5.5 bg-white dark:bg-[#090D0A]'
                                          : 'translate-x-1 bg-white'
                                      }`}
                                    />
                                  </button>
                                </div>
                              </div>

                              {/* Live Calculation Box */}
                              <div className="rounded-2xl glossy-hero p-3.5 space-y-1.5">
                                <div className="relative z-10 flex items-center justify-between text-xs text-white/75 tabular-nums">
                                  <span>
                                    {formatNumberLocalized(computedOtHours, language, 1)}{' '}
                                    {t('attendance.hoursSuffix')} ×{' '}
                                    {formatCurrencyBDT(hourlyRate, language, 2)}
                                  </span>
                                  <span className="font-bold text-white">
                                    {formatCurrencyBDT(otCalc.otPay, language, 2)}
                                  </span>
                                </div>
                                <div className="relative z-10 flex items-center justify-between text-xs text-white/75 tabular-nums">
                                  <span>{t('dailyLog.allowancesLine')}</span>
                                  <span className="font-bold text-white">
                                    {formatCurrencyBDT(otCalc.allowancePay, language)}
                                  </span>
                                </div>
                                <div className="relative z-10 pt-1.5 border-t border-white/15 flex items-center justify-between">
                                  <span className="text-xs font-bold text-white/90">
                                    {t('dailyLog.dailyTotalOt')}
                                  </span>
                                  <span className="text-sm font-extrabold text-[#B8FF35] tabular-nums">
                                    {formatCurrencyBDT(otCalc.total, language, 2)}
                                  </span>
                                </div>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>

                        {/* Optional Line / Shift Note */}
                        <div>
                          <label
                            htmlFor="daily-log-shift-note"
                            className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
                          >
                            {t('dailyLog.shiftNoteLabel')}
                          </label>
                          <input
                            id="daily-log-shift-note"
                            type="text"
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            placeholder={t('dailyLog.shiftNotePlaceholder')}
                            className="app-input min-h-[42px] py-2 text-xs"
                          />
                        </div>
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Sticky Final Action Footer */}
            {step === 2 && (
              <div className="shrink-0 px-5 py-3.5 border-t border-[var(--border-subtle)] glass-bar">
                <button
                  type="button"
                  onClick={handleSave}
                  className="w-full min-h-[54px] rounded-2xl liquid-neon-btn text-[15px] font-extrabold"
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
