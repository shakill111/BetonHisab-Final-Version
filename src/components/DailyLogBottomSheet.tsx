import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { AnimatePresence, motion, useDragControls, type PanInfo } from 'motion/react';
import {
  ArrowLeft,
  BadgeCheck,
  Calendar,
  CalendarClock,
  CalendarOff,
  CalendarSync,
  Check,
  Clock,
  Coffee,
  Flame,
  Moon,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { InfoHintButton } from './InfoHintButton';
import { useApp } from '../context/AppContext';
import { useOverlayHistory, useOverlayLayer } from '../context/OverlayHistoryContext';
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
  historyId?: string;
  onRestore?: (meta?: Record<string, unknown>) => void;
}

interface AttendanceChoice {
  id: string;
  status: AttendanceStatus;
  isHolidayAdjustment: boolean;
  labelKey: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number; 'aria-hidden'?: boolean }>;
  idleIconClass: string;
  selectedCardClass: string;
  selectedIconClass: string;
  selectedLabelClass: string;
  checkBadgeClass: string;
}

const ATTENDANCE_CHOICES: AttendanceChoice[] = [
  {
    id: 'present',
    status: 'present',
    isHolidayAdjustment: false,
    labelKey: 'dashboard.presentGeneral',
    icon: BadgeCheck,
    idleIconClass:
      'bg-[#75E900]/14 dark:bg-[#B8FF35]/14 text-[#2A6400] dark:text-[#B8FF35] border-[#75E900]/22 dark:border-[#B8FF35]/20',
    selectedCardClass:
      'border-[#75E900] dark:border-[#B8FF35] bg-gradient-to-r from-[#CCFF66]/36 via-[#B8FF35]/16 to-[var(--bg-surface)] dark:from-[#B8FF35]/20 dark:via-[#172613] dark:to-[#101812] shadow-[0_10px_24px_-10px_rgba(117,233,0,0.42)]',
    selectedIconClass:
      'bg-gradient-to-br from-[#CCFF66] to-[#75E900] text-[#090D0A] border-white/50 shadow-[0_6px_14px_-4px_rgba(117,233,0,0.55)]',
    selectedLabelClass: 'text-[var(--text-primary)]',
    checkBadgeClass:
      'bg-[#75E900] dark:bg-[#B8FF35] text-[#090D0A] shadow-[0_2px_8px_rgba(117,233,0,0.45)]',
  },
  {
    id: 'friday',
    status: 'friday_duty',
    isHolidayAdjustment: false,
    labelKey: 'dashboard.fridayDuty',
    icon: CalendarClock,
    idleIconClass:
      'bg-[#FF8A24]/14 text-[#C85A00] dark:text-[#FFA754] border-[#FF8A24]/22',
    selectedCardClass:
      'border-[#FF8A24] bg-gradient-to-r from-[#FFA754]/28 via-[#FF8A24]/12 to-[var(--bg-surface)] dark:from-[#FF8A24]/22 dark:via-[#22160C] dark:to-[#141A16] shadow-[0_10px_24px_-10px_rgba(255,138,36,0.38)]',
    selectedIconClass:
      'bg-gradient-to-br from-[#FFA754] to-[#FF7A14] text-[#090D0A] border-white/45 shadow-[0_6px_14px_-4px_rgba(255,138,36,0.5)]',
    selectedLabelClass: 'text-[var(--text-primary)]',
    checkBadgeClass:
      'bg-[#FF8A24] text-[#090D0A] shadow-[0_2px_8px_rgba(255,138,36,0.42)]',
  },
  {
    id: 'holiday',
    status: 'holiday_duty',
    isHolidayAdjustment: true,
    labelKey: 'dashboard.holidayAdjust',
    icon: CalendarSync,
    idleIconClass:
      'bg-[var(--bg-surface-2)] text-[var(--text-primary)] border-[var(--border-subtle)]',
    selectedCardClass:
      'border-[#090D0A] dark:border-[#B8FF35] bg-gradient-to-r from-[#141E16] via-[#0E1410] to-[#090D0A] text-white shadow-[0_12px_26px_-10px_rgba(9,13,10,0.55)]',
    selectedIconClass:
      'bg-[#B8FF35] text-[#090D0A] border-white/35 shadow-[0_6px_14px_-4px_rgba(184,255,53,0.45)]',
    selectedLabelClass: 'text-white',
    checkBadgeClass:
      'bg-[#B8FF35] text-[#090D0A] shadow-[0_2px_8px_rgba(184,255,53,0.4)]',
  },
  {
    id: 'absent',
    status: 'absent',
    isHolidayAdjustment: false,
    labelKey: 'dashboard.absentOption',
    icon: CalendarOff,
    idleIconClass:
      'bg-[#FF4545]/12 text-[#C92A2A] dark:text-[#FF7B7B] border-[#FF4545]/20',
    selectedCardClass:
      'border-[#FF4545] bg-gradient-to-r from-[#FF6060]/24 via-[#FF4545]/12 to-[var(--bg-surface)] dark:from-[#FF4545]/22 dark:via-[#241012] dark:to-[#141A16] shadow-[0_10px_24px_-10px_rgba(255,69,69,0.38)]',
    selectedIconClass:
      'bg-gradient-to-br from-[#FF6B6B] to-[#FF3B3B] text-white border-white/30 shadow-[0_6px_14px_-4px_rgba(255,69,69,0.5)]',
    selectedLabelClass: 'text-[#B91C1C] dark:text-[#FF8585]',
    checkBadgeClass:
      'bg-[#FF4545] text-white shadow-[0_2px_8px_rgba(255,69,69,0.42)]',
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
  historyId,
  onRestore,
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

  const overlayHistory = useOverlayHistory();
  const fallbackId = useId();
  const baseLayerId = historyId ?? `daily-log:${fallbackId}`;
  const step2LayerId = `${baseLayerId}:step2`;

  const dragControls = useDragControls();
  const [date, setDate] = useState(targetDate);
  const [step, setStep] = useState<1 | 2>(initialStep);
  const [status, setStatus] = useState<AttendanceStatus>('present');
  const [isHolidayAdjustment, setIsHolidayAdjustment] = useState(false);
  const [hasPickedAttendance, setHasPickedAttendance] = useState(false);
  const [note, setNote] = useState('');

  const [hasOt, setHasOt] = useState(false);
  const [inputMethod, setInputMethod] = useState<'hours' | 'endTime'>('hours');
  const [hoursInput, setHoursInput] = useState('2');
  const [endTimeInput, setEndTimeInput] = useState('20:30');
  const [snackBill, setSnackBill] = useState(false);
  const [nightBill, setNightBill] = useState(false);

  const wasOpenRef = useRef(false);
  const prevTargetDateRef = useRef(targetDate);
  const allowStep2PushRef = useRef(initialStep === 1);

  // Sync modal state only on open transition or targetDate change while open
  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      allowStep2PushRef.current = false;
      setStep(1);
      return;
    }

    const justOpened = !wasOpenRef.current;
    const dateChanged = prevTargetDateRef.current !== targetDate;
    if (!justOpened && !dateChanged) return;

    wasOpenRef.current = true;
    prevTargetDateRef.current = targetDate;

    const restoredToStep2 = Boolean(overlayHistory?.hasCommittedLayer(step2LayerId));
    allowStep2PushRef.current = initialStep === 1 || restoredToStep2;

    setDate(targetDate);
    setStep(restoredToStep2 ? 2 : initialStep);

    const existingAtt = attendance.find((a) => a.date === targetDate);
    const existingOt = overtime.find((o) => o.date === targetDate);

    if (existingAtt) {
      setStatus(existingAtt.status);
      setIsHolidayAdjustment(existingAtt.is_holiday_adjustment);
      setHasPickedAttendance(true);
      setNote(existingAtt.note ?? '');
    } else {
      setStatus('present');
      setIsHolidayAdjustment(false);
      setHasPickedAttendance(initialStep === 2);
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
  }, [
    isOpen,
    targetDate,
    initialStep,
    initialHasOt,
    attendance,
    overtime,
    overlayHistory,
    step2LayerId,
  ]);

  useOverlayLayer({
    id: baseLayerId,
    isOpen,
    meta: { date: targetDate, initialStep, initialHasOt },
    onDismiss: onClose,
    onRestore,
  });

  useOverlayLayer({
    id: step2LayerId,
    isOpen: isOpen && step === 2 && allowStep2PushRef.current,
    meta: { date, step: 2 },
    onDismiss: () => setStep(1),
    onRestore: () => {
      allowStep2PushRef.current = true;
      setStep(2);
    },
  });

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
    setHasPickedAttendance(true);
    if (choice.status === 'absent') {
      setHasOt(false);
      setSnackBill(false);
      setNightBill(false);
    }
    allowStep2PushRef.current = true;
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
    if (info.offset.y > 70 || info.velocity.y > 300) {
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
            exit={{ opacity: 0, pointerEvents: 'none' }}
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
            transition={{ type: 'spring', damping: 38, stiffness: 560, mass: 0.72 }}
            drag="y"
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0 }}
            dragElastic={{ top: 0, bottom: 0.18 }}
            dragSnapToOrigin
            dragMomentum={false}
            onDragEnd={handleDragEnd}
            className="relative z-10 w-full max-w-md max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[0_24px_60px_-14px_rgba(0,0,0,0.68)] pb-[env(safe-area-inset-bottom)] overflow-hidden"
          >
            {/* Top Drag Handle + Header */}
            <div
              onPointerDown={(e) => dragControls.start(e)}
              className="shrink-0 px-5 pt-3 pb-3 border-b border-[var(--border-subtle)] glass-bar touch-none select-none cursor-grab active:cursor-grabbing"
            >
              <div
                className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-[var(--border-strong)]"
                aria-hidden="true"
              />
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-accent-neon">
                      {step === 1 ? t('dailyLog.step1Badge') : t('dailyLog.step2Badge')}
                    </span>
                    {step === 1 && (
                      <span onPointerDown={(e) => e.stopPropagation()} className="inline-flex">
                        <InfoHintButton
                          title={t('dailyLog.attendanceInfoTitle')}
                          body={t('dailyLog.attendanceInfoBody')}
                          ariaLabel={t('dailyLog.attendanceInfoTitle')}
                        />
                      </span>
                    )}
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
                  onPointerDown={(e) => e.stopPropagation()}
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

                    {/* 4 Premium Selection Cards */}
                    <div className="space-y-2.5">
                      {ATTENDANCE_CHOICES.map((choice) => {
                        const Icon = choice.icon;
                        const isSelected =
                          hasPickedAttendance &&
                          status === choice.status &&
                          isHolidayAdjustment === choice.isHolidayAdjustment;
                        return (
                          <button
                            key={choice.id}
                            type="button"
                            onClick={() => handleSelectAttendance(choice)}
                            aria-pressed={isSelected}
                            className={`w-full min-h-[64px] rounded-2xl border px-3.5 py-3 flex items-center justify-between gap-3 text-left active:scale-[0.98] transition-all ${
                              isSelected
                                ? `border-[1.5px] ${choice.selectedCardClass}`
                                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[0_2px_10px_-4px_rgba(9,13,10,0.06)] dark:shadow-[0_4px_14px_-6px_rgba(0,0,0,0.45)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-2)]/65'
                            }`}
                          >
                            <div className="flex items-center gap-3.5 min-w-0">
                              <span
                                className={`h-11 w-11 rounded-2xl border flex items-center justify-center shrink-0 transition-all ${
                                  isSelected ? choice.selectedIconClass : choice.idleIconClass
                                }`}
                              >
                                <Icon className="w-[21px] h-[21px]" strokeWidth={2.1} aria-hidden />
                              </span>
                              <span
                                className={`text-[15px] sm:text-base font-extrabold truncate ${
                                  isSelected ? choice.selectedLabelClass : 'text-[var(--text-primary)]'
                                }`}
                              >
                                {t(choice.labelKey)}
                              </span>
                            </div>

                            {isSelected ? (
                              <span
                                className={`h-6 w-6 rounded-full flex items-center justify-center shrink-0 ${choice.checkBadgeClass}`}
                                aria-hidden="true"
                              >
                                <Check className="w-3.5 h-3.5" strokeWidth={2.8} />
                              </span>
                            ) : (
                              <span
                                className="h-5 w-5 rounded-full border-[1.5px] border-[var(--border-strong)] bg-[var(--bg-surface-2)]/50 shrink-0"
                                aria-hidden="true"
                              />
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
                        onClick={() => {
                          allowStep2PushRef.current = true;
                          setStep(1);
                        }}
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
