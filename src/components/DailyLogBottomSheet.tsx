import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { AnimatePresence, motion, useDragControls, type PanInfo } from 'motion/react';
import {
  APP_BADGE_COMPACT_BASE,
  APP_BADGE_TONES,
  getAppBadgeClass,
} from '../utils/badgeStyles';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  BadgeCheck,
  Calendar,
  CalendarClock,
  CalendarOff,
  CalendarSync,
  Check,
  ChevronRight,
  Clock,
  Coffee,
  Flame,
  Link2,
  Lock,
  Moon,
  Trash2,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ActionLoadingContent } from './ActionLoadingContent';
import {
  FilledCheckBadge,
  hasFilledValue,
  NO_SPINNER_INPUT_CLASS,
} from './FilledCheckBadge';
import { InfoHintButton } from './InfoHintButton';
import { useApp } from '../context/AppContext';
import { useOverlayHistory, useOverlayLayer } from '../context/OverlayHistoryContext';
import { useIsDesktopViewport } from '../hooks/useIsDesktopViewport';
import { closeAllFloatingOverlays } from '../utils/floatingOverlayBus';
import { setUnsavedWorkFlag } from '../utils/pwaLifecycle';
import type { AttendanceStatus, OvertimeEntryMethod } from '../types/rmg';
import {
  DEFAULT_NIGHT_BILL_BDT,
  DEFAULT_SNACK_BILL_BDT,
  STANDARD_SHIFT_END_MINUTES,
  calculateDailyOtAmount,
  calculateOtFromEndTime,
  getSmartAllowancesForOt,
} from '../utils/calculations';
import {
  formatClockTimeDisplay,
  formatCurrencyBDT,
  formatDateLocalized,
  formatNumberLocalized,
  formatShiftTimeLabel,
  getTodayIsoDate,
} from '../utils/dateHelpers';
import {
  DEFAULT_GENERAL_DUTY_BREAK_MINUTES,
  STANDARD_NORMAL_SHIFT_HOURS,
  buildAlternativeHolidayLinks,
  calculateGeneralDutyOtFromTimeRange,
  calculateTimeRangeDuration,
  checkOvertimeDutyConflict,
  isGeneralDutyRecord,
  isOvertimeOnlyDutyRecord,
  isWeeklyOffDate,
  parseHHMMToMinutes,
  resolveAlternativeHolidayStatus,
  resolveInitialFridayMenuExpanded,
  validateGeneralDutyInput,
} from '../utils/fridayDutyEngine';
import { resolveEffectiveHourlyOtRate, scopeRecordsByOwner } from '../utils/salaryCore';
import {
  resolveAllowanceRatesForDate,
  resolveCompensationForDate,
  resolveWeeklyOffDayForDate,
  resolveWorkplaceSettingsForDate,
} from '../utils/workplaceSettingsResolver';
import type { AttendanceSaveResult } from '../utils/attendancePersistenceCoordinator';

interface DailyLogBottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  targetDate: string;
  initialStep?: 1 | 2;
  initialHasOt?: boolean;
  entrySource?: 'calendar' | 'daily_log';
  historyId?: string;
  onRestore?: (meta?: Record<string, unknown>) => void;
}

type DutyChoiceId =
  | 'present'
  | 'general_duty'
  | 'overtime_duty'
  | 'legacy_friday'
  | 'holiday_adjust'
  | 'govt_holiday'
  | 'absent';

interface DutyChoiceMeta {
  id: DutyChoiceId;
  status: AttendanceStatus;
  isHolidayAdjustment: boolean;
  labelKey: string;
  descKey?: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number; 'aria-hidden'?: boolean }>;
  idleIconClass: string;
  selectedCardClass: string;
  selectedIconClass: string;
  selectedLabelClass: string;
  checkBadgeClass: string;
}

const DUTY_CHOICE_META: Record<DutyChoiceId, DutyChoiceMeta> = {
  present: {
    id: 'present',
    status: 'present',
    isHolidayAdjustment: false,
    labelKey: 'dashboard.presentGeneral',
    icon: BadgeCheck,
    idleIconClass:
      'bg-[var(--bg-surface-2)] text-[var(--text-secondary)]',
    selectedCardClass:
      'bg-[var(--bg-surface-2)]/80 text-[var(--text-primary)]',
    selectedIconClass:
      'bg-[#0C0E12] text-[#B8FF35] dark:bg-[#B8FF35] dark:text-[#0C0E12]',
    selectedLabelClass: 'text-[var(--text-primary)]',
    checkBadgeClass:
      'bg-[#7CE600] dark:bg-[#B8FF35] text-[#0C0E12]',
  },
  general_duty: {
    id: 'general_duty',
    status: 'present',
    isHolidayAdjustment: false,
    labelKey: 'fridayDuty.generalDutyTitle',
    descKey: 'fridayDuty.generalDutyDesc',
    icon: ArrowLeftRight,
    idleIconClass:
      'bg-[var(--bg-surface-2)] text-[#0284C7] dark:text-[#38BDF8]',
    selectedCardClass:
      'bg-[var(--bg-surface-2)]/80 text-[var(--text-primary)]',
    selectedIconClass:
      'bg-[#0EA5E9] dark:bg-[#38BDF8] text-white dark:text-[#04141D]',
    selectedLabelClass: 'text-[var(--text-primary)]',
    checkBadgeClass:
      'bg-[#0EA5E9] dark:bg-[#38BDF8] text-white dark:text-[#04141D]',
  },
  overtime_duty: {
    id: 'overtime_duty',
    status: 'present',
    isHolidayAdjustment: false,
    labelKey: 'fridayDuty.overtimeDutyTitle',
    descKey: 'fridayDuty.overtimeDutyDesc',
    icon: Flame,
    idleIconClass:
      'bg-[var(--bg-surface-2)] text-[#D95D00] dark:text-[#FF9E44]',
    selectedCardClass:
      'bg-[var(--bg-surface-2)]/80 text-[var(--text-primary)]',
    selectedIconClass:
      'bg-[#FF8A24] text-[#0C0E12]',
    selectedLabelClass: 'text-[var(--text-primary)]',
    checkBadgeClass:
      'bg-[#FF8A24] text-[#0C0E12]',
  },
  legacy_friday: {
    id: 'legacy_friday',
    status: 'friday_duty',
    isHolidayAdjustment: false,
    labelKey: 'dashboard.fridayDuty',
    descKey: 'fridayDuty.legacyFridayRuleNote',
    icon: CalendarClock,
    idleIconClass:
      'bg-[var(--bg-surface-2)] text-[#D95D00] dark:text-[#FF9E44]',
    selectedCardClass:
      'bg-[var(--bg-surface-2)]/80 text-[var(--text-primary)]',
    selectedIconClass:
      'bg-[#FF8A24] text-[#0C0E12]',
    selectedLabelClass: 'text-[var(--text-primary)]',
    checkBadgeClass:
      'bg-[#FF8A24] text-[#0C0E12]',
  },
  holiday_adjust: {
    id: 'holiday_adjust',
    status: 'holiday_duty',
    isHolidayAdjustment: true,
    labelKey: 'dashboard.holidayAdjust',
    icon: CalendarSync,
    idleIconClass:
      'bg-[var(--bg-surface-2)] text-[var(--text-secondary)]',
    selectedCardClass:
      'bg-[var(--bg-surface-2)]/80 text-[var(--text-primary)]',
    selectedIconClass:
      'bg-[#0C0E12] text-[#B8FF35] dark:bg-[#B8FF35] dark:text-[#0C0E12]',
    selectedLabelClass: 'text-[var(--text-primary)]',
    checkBadgeClass:
      'bg-[#7CE600] dark:bg-[#B8FF35] text-[#0C0E12]',
  },
  govt_holiday: {
    id: 'govt_holiday',
    status: 'holiday_duty',
    isHolidayAdjustment: false,
    labelKey: 'fridayDuty.govtHolidayDutyTitle',
    icon: CalendarClock,
    idleIconClass:
      'bg-[var(--bg-surface-2)] text-[#3E8E00] dark:text-[#B8FF35]',
    selectedCardClass:
      'bg-[var(--bg-surface-2)]/80 text-[var(--text-primary)]',
    selectedIconClass:
      'bg-[#0C0E12] text-[#B8FF35] dark:bg-[#B8FF35] dark:text-[#0C0E12]',
    selectedLabelClass: 'text-[var(--text-primary)]',
    checkBadgeClass:
      'bg-[#7CE600] dark:bg-[#B8FF35] text-[#0C0E12]',
  },
  absent: {
    id: 'absent',
    status: 'absent',
    isHolidayAdjustment: false,
    labelKey: 'dashboard.absentOption',
    icon: CalendarOff,
    idleIconClass:
      'bg-[var(--bg-surface-2)] text-[#D91632] dark:text-[#FF5A6E]',
    selectedCardClass:
      'bg-[var(--bg-surface-2)]/80 text-[var(--text-primary)]',
    selectedIconClass:
      'bg-[#E5484D] text-white',
    selectedLabelClass: 'text-[var(--text-primary)]',
    checkBadgeClass:
      'bg-[#E5484D] text-white',
  },
};

const HOURS_PRESETS = [1, 2, 3, 4, 5, 6, 7, 8];

function hoursToDefaultEndTime(
  hours: number,
  shiftEndMinutes = STANDARD_SHIFT_END_MINUTES
): string {
  const safeShiftEnd =
    typeof shiftEndMinutes === 'number' &&
    Number.isFinite(shiftEndMinutes) &&
    shiftEndMinutes >= 0 &&
    shiftEndMinutes < 24 * 60
      ? shiftEndMinutes
      : STANDARD_SHIFT_END_MINUTES;
  const totalMinutes = safeShiftEnd + Math.round(Math.max(0, hours) * 60);
  const wrapped = ((totalMinutes % (24 * 60)) + 24 * 60) % (24 * 60);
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
  entrySource = 'daily_log',
  historyId,
  onRestore,
}) => {
  const { t } = useTranslation();
  const {
    user,
    language,
    activeGrade,
    profile,
    attendance,
    overtime,
    leavePolicy,
    workplaceSettingsVersions,
    upsertAttendanceAndOt,
    upsertOvertimeOnly,
    deleteDayLog,
  } = useApp();

  const overlayHistory = useOverlayHistory();
  const fallbackId = useId();
  const baseLayerId = historyId ?? `daily-log:${fallbackId}`;
  const step2LayerId = `${baseLayerId}:step2`;

  const dragControls = useDragControls();
  const isDesktop = useIsDesktopViewport();
  const [date, setDate] = useState(targetDate);
  const [step, setStep] = useState<1 | 2>(initialStep);
  const [selectedChoice, setSelectedChoice] = useState<DutyChoiceId>('present');
  const [hasPickedAttendance, setHasPickedAttendance] = useState(false);
  const [fridayMenuExpanded, setFridayMenuExpanded] = useState(false);
  const [note, setNote] = useState('');

  // General Duty specific fields
  const [altHolidayDate, setAltHolidayDate] = useState('');
  const [holidayReason, setHolidayReason] = useState('');
  const [confirmReplaceHolidayLink, setConfirmReplaceHolidayLink] = useState(false);
  const [confirmRemoveAttendance, setConfirmRemoveAttendance] = useState(false);
  const [showValidationErrors, setShowValidationErrors] = useState(false);
  const [confirmClearArmed, setConfirmClearArmed] = useState(false);

  // Overtime inputs (shared for both Attendance+OT and Friday Overtime-Only)
  const [hasOt, setHasOt] = useState(false);
  const [inputMethod, setInputMethod] = useState<'hours' | 'endTime' | 'timeRange'>('hours');
  const [hoursInput, setHoursInput] = useState('2');
  const [endTimeInput, setEndTimeInput] = useState('20:30');
  const [startTimeInput, setStartTimeInput] = useState('08:00');
  const [rangeEndTimeInput, setRangeEndTimeInput] = useState('14:00');
  const [breakMinutesInput, setBreakMinutesInput] = useState('0');
  const [snackBill, setSnackBill] = useState(false);
  const [nightBill, setNightBill] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setUnsavedWorkFlag('daily-log-sheet', isOpen || saving);
    return () => {
      setUnsavedWorkFlag('daily-log-sheet', false);
    };
  }, [isOpen, saving]);

  const wasOpenRef = useRef(false);
  const prevTargetDateRef = useRef(targetDate);
  const allowStep2PushRef = useRef(initialStep === 1);

  const todayIso = getTodayIsoDate();

  const hydrateForDate = useCallback(
    (nextDate: string, modeStep: 1 | 2, wantInitialOt?: boolean) => {
      const existingAtt = attendance.find((a) => a.date === nextDate);
      const existingOt = overtime.find((o) => o.date === nextDate);
      const nextResolvedSettings = resolveWorkplaceSettingsForDate({
        versions: workplaceSettingsVersions,
        referenceDate: nextDate,
        defaultWeeklyOffDay: leavePolicy.weekly_off_day,
      });
      const nextShiftEndParsed = parseHHMMToMinutes(nextResolvedSettings.shiftEnd);
      const nextEffectiveShiftEndMinutes =
        nextShiftEndParsed !== null ? nextShiftEndParsed : STANDARD_SHIFT_END_MINUTES;
      const nextEffectiveBreakMinutes =
        typeof nextResolvedSettings.breakDurationMinutes === 'number' &&
        Number.isFinite(nextResolvedSettings.breakDurationMinutes) &&
        nextResolvedSettings.breakDurationMinutes >= 0
          ? Math.round(nextResolvedSettings.breakDurationMinutes)
          : DEFAULT_GENERAL_DUTY_BREAK_MINUTES;
      const nextWeeklyOffDay = resolveWeeklyOffDayForDate({
        versions: workplaceSettingsVersions,
        referenceDate: nextDate,
        defaultWeeklyOffDay: leavePolicy.weekly_off_day,
      });
      const weeklyOff = isWeeklyOffDate(nextDate, nextWeeklyOffDay);
      const shouldExpandFriday = resolveInitialFridayMenuExpanded({
        isoDate: nextDate,
        entrySource,
        existingAttendance: existingAtt ?? null,
        existingOvertime: existingOt ?? null,
        weeklyOffWeekday: nextWeeklyOffDay,
      });

      setFridayMenuExpanded(shouldExpandFriday);
      setConfirmReplaceHolidayLink(false);
      setConfirmRemoveAttendance(false);
      setShowValidationErrors(false);
      setConfirmClearArmed(false);

      if (existingAtt) {
        if (isGeneralDutyRecord(existingAtt)) {
          setSelectedChoice('general_duty');
        } else if (existingAtt.status === 'absent') {
          setSelectedChoice('absent');
        } else if (existingAtt.status === 'holiday_duty') {
          setSelectedChoice(existingAtt.is_holiday_adjustment ? 'holiday_adjust' : 'govt_holiday');
        } else if (existingAtt.status === 'friday_duty') {
          setSelectedChoice('legacy_friday');
        } else {
          setSelectedChoice('present');
        }
        setHasPickedAttendance(true);
        const attReason = (existingAtt.holiday_reason ?? '').trim();
        const attNote = (existingAtt.note ?? '').trim();
        setNote(attReason && attNote === attReason ? '' : (existingAtt.note ?? ''));
        setAltHolidayDate(existingAtt.alternative_holiday_date ?? '');
        setHolidayReason(existingAtt.holiday_reason ?? '');
      } else if (
        isOvertimeOnlyDutyRecord(existingOt, existingAtt, nextWeeklyOffDay) ||
        (weeklyOff && modeStep === 2)
      ) {
        setSelectedChoice('overtime_duty');
        setHasPickedAttendance(true);
        setNote('');
        setAltHolidayDate('');
        setHolidayReason('');
      } else {
        setSelectedChoice(weeklyOff && shouldExpandFriday ? 'general_duty' : 'present');
        setHasPickedAttendance(modeStep === 2);
        setNote('');
        setAltHolidayDate('');
        setHolidayReason('');
      }

      if (existingOt && (existingOt.hours > 0 || existingOt.snack_bill || existingOt.night_bill)) {
        setHasOt(true);
        setHoursInput(String(existingOt.hours));
        setEndTimeInput(hoursToDefaultEndTime(existingOt.hours, nextEffectiveShiftEndMinutes));
        setSnackBill(existingOt.snack_bill);
        setNightBill(existingOt.night_bill);

        if (
          existingOt.overtime_entry_method === 'time_range' &&
          existingOt.overtime_start_time &&
          existingOt.overtime_end_time
        ) {
          setInputMethod('timeRange');
          setStartTimeInput(existingOt.overtime_start_time);
          setRangeEndTimeInput(existingOt.overtime_end_time);
          setBreakMinutesInput(String(existingOt.overtime_break_duration ?? 0));
        } else if (
          existingOt.overtime_entry_method === 'end_time' &&
          existingOt.overtime_end_time
        ) {
          setInputMethod('endTime');
          setEndTimeInput(existingOt.overtime_end_time);
          setStartTimeInput('08:00');
          setRangeEndTimeInput('14:00');
          setBreakMinutesInput('0');
        } else {
          setInputMethod('hours');
          setStartTimeInput('08:00');
          setRangeEndTimeInput(
            existingOt.duty_type === 'overtime_duty' || (weeklyOff && !existingAtt)
              ? '14:00'
              : '22:00'
          );
          setBreakMinutesInput(
            existingOt.duty_type === 'overtime_duty' || (weeklyOff && !existingAtt)
              ? '0'
              : String(nextEffectiveBreakMinutes)
          );
        }
      } else if (
        wantInitialOt ||
        isOvertimeOnlyDutyRecord(existingOt, existingAtt, nextWeeklyOffDay)
      ) {
        setHasOt(true);
        setInputMethod('hours');
        const defaultHrs = weeklyOff ? 4 : 2;
        setHoursInput(String(defaultHrs));
        setEndTimeInput(hoursToDefaultEndTime(defaultHrs, nextEffectiveShiftEndMinutes));
        setStartTimeInput('08:00');
        setRangeEndTimeInput(weeklyOff ? '14:00' : '22:00');
        setBreakMinutesInput(weeklyOff ? '0' : String(nextEffectiveBreakMinutes));
        const smart = getSmartAllowancesForOt({ mode: 'hours', hours: defaultHrs });
        setSnackBill(smart.snackBill);
        setNightBill(smart.nightBill);
      } else {
        setHasOt(false);
        setInputMethod('hours');
        setHoursInput('2');
        setEndTimeInput(hoursToDefaultEndTime(2, nextEffectiveShiftEndMinutes));
        setStartTimeInput('08:00');
        setRangeEndTimeInput(weeklyOff ? '14:00' : '22:00');
        setBreakMinutesInput(
          weeklyOff && !existingAtt ? '0' : String(nextEffectiveBreakMinutes)
        );
        setSnackBill(false);
        setNightBill(false);
      }
    },
    [attendance, entrySource, leavePolicy.weekly_off_day, overtime, workplaceSettingsVersions]
  );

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
    const effectiveStep: 1 | 2 = restoredToStep2 ? 2 : initialStep;

    setDate(targetDate);
    setStep(effectiveStep);
    hydrateForDate(targetDate, effectiveStep, initialHasOt);
  }, [
    isOpen,
    targetDate,
    initialStep,
    initialHasOt,
    overlayHistory,
    step2LayerId,
    hydrateForDate,
  ]);

  useOverlayLayer({
    id: baseLayerId,
    isOpen,
    meta: { date: targetDate, initialStep, initialHasOt, source: entrySource },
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

  const onCloseRef = useRef(onClose);
  const prevIsOpenRef = useRef(isOpen);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Escape key closes sheet (unless an InfoHintButton popover is open)
  useEffect(() => {
    const wasOpen = prevIsOpenRef.current;
    prevIsOpenRef.current = isOpen;
    if (!isOpen) {
      if (wasOpen) {
        closeAllFloatingOverlays();
      }
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.querySelector('[data-floating-overlay="true"]')) return;
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen]);

  const dateWeeklyOffDay = useMemo(
    () =>
      resolveWeeklyOffDayForDate({
        versions: workplaceSettingsVersions,
        referenceDate: date,
        defaultWeeklyOffDay: leavePolicy.weekly_off_day,
      }),
    [date, leavePolicy.weekly_off_day, workplaceSettingsVersions]
  );
  const isWeeklyOff = useMemo(
    () => isWeeklyOffDate(date, dateWeeklyOffDay),
    [date, dateWeeklyOffDay]
  );
  const activeUserId = user?.id ?? profile.id;
  const scopedAttendance = useMemo(
    () => scopeRecordsByOwner(attendance, activeUserId),
    [attendance, activeUserId]
  );
  const scopedOvertime = useMemo(
    () => scopeRecordsByOwner(overtime, activeUserId),
    [overtime, activeUserId]
  );

  const existingAttForDate = useMemo(
    () => scopedAttendance.find((a) => a.date === date) ?? null,
    [scopedAttendance, date]
  );
  const existingOtForDate = useMemo(
    () => scopedOvertime.find((o) => o.date === date) ?? null,
    [scopedOvertime, date]
  );
  const hasAnyExistingLog = Boolean(existingAttForDate || existingOtForDate);

  const altHolidayLinks = useMemo(
    () => buildAlternativeHolidayLinks(scopedAttendance, todayIso),
    [scopedAttendance, todayIso]
  );
  const linkedFromGeneralDuty = altHolidayLinks.byHolidayDate.get(date);

  const showFridayClassificationMenu = isWeeklyOff && fridayMenuExpanded;

  const availableChoices = useMemo<DutyChoiceMeta[]>(() => {
    if (showFridayClassificationMenu) {
      const list: DutyChoiceMeta[] = [
        DUTY_CHOICE_META.general_duty,
        DUTY_CHOICE_META.overtime_duty,
      ];
      if (
        existingAttForDate &&
        existingAttForDate.status === 'friday_duty' &&
        !isGeneralDutyRecord(existingAttForDate)
      ) {
        list.push(DUTY_CHOICE_META.legacy_friday);
      }
      list.push(
        DUTY_CHOICE_META.holiday_adjust,
        DUTY_CHOICE_META.govt_holiday,
        DUTY_CHOICE_META.absent
      );
      return list;
    }

    const list: DutyChoiceMeta[] = [DUTY_CHOICE_META.present];
    if (isGeneralDutyRecord(existingAttForDate) || selectedChoice === 'general_duty') {
      list.push(DUTY_CHOICE_META.general_duty);
    }
    if (
      isOvertimeOnlyDutyRecord(
        existingOtForDate,
        existingAttForDate,
        dateWeeklyOffDay
      ) ||
      selectedChoice === 'overtime_duty'
    ) {
      list.push(DUTY_CHOICE_META.overtime_duty);
    }
    list.push(
      DUTY_CHOICE_META.holiday_adjust,
      DUTY_CHOICE_META.govt_holiday,
      DUTY_CHOICE_META.absent
    );
    return list;
  }, [
    dateWeeklyOffDay,
    existingAttForDate,
    existingOtForDate,
    selectedChoice,
    showFridayClassificationMenu,
  ]);

  const activeChoiceMeta = DUTY_CHOICE_META[selectedChoice] ?? DUTY_CHOICE_META.present;
  const isGeneralDutyMode = selectedChoice === 'general_duty';
  const isOvertimeOnlyMode = selectedChoice === 'overtime_duty';
  const isAbsentMode = selectedChoice === 'absent';

  const generalDutyValidation = useMemo(
    () =>
      validateGeneralDutyInput({
        workDate: date,
        alternativeHolidayDate: altHolidayDate,
        attendance: scopedAttendance,
        overtime: scopedOvertime,
      }),
    [altHolidayDate, date, scopedAttendance, scopedOvertime]
  );

  const overtimeDutyConflict = useMemo(
    () =>
      checkOvertimeDutyConflict({
        workDate: date,
        attendance: scopedAttendance,
        overtime: scopedOvertime,
      }),
    [date, scopedAttendance, scopedOvertime]
  );

  const dateResolvedComp = useMemo(
    () =>
      resolveCompensationForDate({
        versions: workplaceSettingsVersions,
        referenceDate: date,
        userId: activeUserId,
        profileFallback: profile,
        gradeFallback: activeGrade,
        defaultSnackRate: DEFAULT_SNACK_BILL_BDT,
        defaultNightRate: DEFAULT_NIGHT_BILL_BDT,
      }),
    [activeGrade, activeUserId, date, profile, workplaceSettingsVersions]
  );
  const hourlyRate =
    dateResolvedComp.hourlyOtRate ??
    resolveEffectiveHourlyOtRate({
      basicWage: activeGrade.basic_wage,
      customOtRate: profile.custom_ot_rate,
      dearnessAllowance: profile.dearness_allowance ?? 0,
      isContractualUnverified: activeGrade.is_contractual_unverified,
    });
  const dateAllowanceRates = useMemo(
    () =>
      resolveAllowanceRatesForDate({
        versions: workplaceSettingsVersions,
        referenceDate: date,
        profileSnackRate: profile.snack_bill_rate,
        profileNightRate: profile.night_bill_rate,
        defaultSnackRate: DEFAULT_SNACK_BILL_BDT,
        defaultNightRate: DEFAULT_NIGHT_BILL_BDT,
      }),
    [workplaceSettingsVersions, date, profile.snack_bill_rate, profile.night_bill_rate]
  );
  const snackAmount = dateAllowanceRates.snackRate;
  const nightAmount = dateAllowanceRates.nightRate;

  const dateResolvedSettings = useMemo(
    () =>
      resolveWorkplaceSettingsForDate({
        versions: workplaceSettingsVersions,
        referenceDate: date,
        defaultWeeklyOffDay: leavePolicy.weekly_off_day,
      }),
    [date, leavePolicy.weekly_off_day, workplaceSettingsVersions]
  );
  const configuredShiftStartMinutes = useMemo(
    () => parseHHMMToMinutes(dateResolvedSettings.shiftStart),
    [dateResolvedSettings.shiftStart]
  );
  const configuredShiftEndMinutes = useMemo(
    () => parseHHMMToMinutes(dateResolvedSettings.shiftEnd),
    [dateResolvedSettings.shiftEnd]
  );
  const hasConfiguredShiftEnd = configuredShiftEndMinutes !== null;
  const effectiveShiftEndMinutes = hasConfiguredShiftEnd
    ? configuredShiftEndMinutes
    : STANDARD_SHIFT_END_MINUTES;
  const hasConfiguredRegularHours =
    typeof dateResolvedSettings.normalDailyWorkingHours === 'number' &&
    Number.isFinite(dateResolvedSettings.normalDailyWorkingHours) &&
    dateResolvedSettings.normalDailyWorkingHours > 0;
  const effectiveRegularShiftHours = hasConfiguredRegularHours
    ? (dateResolvedSettings.normalDailyWorkingHours as number)
    : STANDARD_NORMAL_SHIFT_HOURS;
  const hasConfiguredBreakMinutes =
    typeof dateResolvedSettings.breakDurationMinutes === 'number' &&
    Number.isFinite(dateResolvedSettings.breakDurationMinutes) &&
    dateResolvedSettings.breakDurationMinutes >= 0;
  const effectiveBreakMinutes = hasConfiguredBreakMinutes
    ? Math.round(dateResolvedSettings.breakDurationMinutes as number)
    : DEFAULT_GENERAL_DUTY_BREAK_MINUTES;

  const generalDutyRangeCalc = useMemo(
    () =>
      calculateGeneralDutyOtFromTimeRange({
        startTime: startTimeInput,
        endTime: rangeEndTimeInput,
        breakMinutes: Number(breakMinutesInput) || 0,
        regularShiftHours: effectiveRegularShiftHours,
      }),
    [breakMinutesInput, effectiveRegularShiftHours, rangeEndTimeInput, startTimeInput]
  );

  const overtimeOnlyRangeCalc = useMemo(
    () =>
      calculateTimeRangeDuration({
        startTime: startTimeInput,
        endTime: rangeEndTimeInput,
        breakMinutes: Number(breakMinutesInput) || 0,
      }),
    [breakMinutesInput, rangeEndTimeInput, startTimeInput]
  );

  const computedOtHours = useMemo(() => {
    if (isAbsentMode) return 0;
    if (!isOvertimeOnlyMode && !hasOt) return 0;

    if (isOvertimeOnlyMode) {
      if (inputMethod === 'timeRange') {
        return overtimeOnlyRangeCalc.isValid ? overtimeOnlyRangeCalc.hours : 0;
      }
      return Math.min(16, Math.max(0, Number(hoursInput) || 0));
    }

    if (inputMethod === 'endTime') {
      return calculateOtFromEndTime(endTimeInput, effectiveShiftEndMinutes).hours;
    }
    if (inputMethod === 'timeRange') {
      return generalDutyRangeCalc.isValid ? generalDutyRangeCalc.otHours : 0;
    }
    return Math.min(16, Math.max(0, Number(hoursInput) || 0));
  }, [
    effectiveShiftEndMinutes,
    endTimeInput,
    generalDutyRangeCalc,
    hasOt,
    hoursInput,
    inputMethod,
    isAbsentMode,
    isOvertimeOnlyMode,
    overtimeOnlyRangeCalc,
  ]);

  const otCalc = useMemo(() => {
    const activeOt = !isAbsentMode && (isOvertimeOnlyMode || hasOt);
    return calculateDailyOtAmount({
      hours: computedOtHours,
      hourlyOtRate: hourlyRate,
      snackBill: activeOt ? snackBill : false,
      nightBill: activeOt ? nightBill : false,
      snackAmount,
      nightAmount,
    });
  }, [
    computedOtHours,
    hasOt,
    hourlyRate,
    isAbsentMode,
    isOvertimeOnlyMode,
    nightAmount,
    nightBill,
    snackAmount,
    snackBill,
  ]);

  const shiftEndTimeLabel = useMemo(() => {
    if (inputMethod === 'endTime') {
      return formatClockTimeDisplay(endTimeInput, language, effectiveShiftEndMinutes);
    }
    if (inputMethod === 'timeRange') {
      return formatClockTimeDisplay(rangeEndTimeInput, language, effectiveShiftEndMinutes);
    }
    return formatShiftTimeLabel(effectiveShiftEndMinutes + computedOtHours * 60, language);
  }, [computedOtHours, effectiveShiftEndMinutes, endTimeInput, inputMethod, language, rangeEndTimeInput]);

  const isAutoSnackActive =
    !isAbsentMode && (isOvertimeOnlyMode || hasOt) && computedOtHours >= 3 && snackBill;
  const isAutoNightActive =
    !isAbsentMode && (isOvertimeOnlyMode || hasOt) && computedOtHours >= 7 && nightBill;

  const applySmartAllowancesForComputed = (hrs: number, endTimeStr?: string) => {
    const smart = endTimeStr
      ? getSmartAllowancesForOt({
          mode: 'endTime',
          hours: hrs,
          endTime: endTimeStr,
          shiftEndMinutes: effectiveShiftEndMinutes,
        })
      : getSmartAllowancesForOt({ mode: 'hours', hours: hrs });
    setSnackBill(smart.snackBill);
    setNightBill(smart.nightBill);
  };

  const handleSelectChoice = (choice: DutyChoiceMeta) => {
    setSelectedChoice(choice.id);
    setHasPickedAttendance(true);
    setShowValidationErrors(false);
    setConfirmReplaceHolidayLink(false);
    setConfirmRemoveAttendance(false);

    if (choice.id === 'absent') {
      setHasOt(false);
      setSnackBill(false);
      setNightBill(false);
    } else if (choice.id === 'overtime_duty') {
      setHasOt(true);
      if (inputMethod === 'endTime') {
        setInputMethod('hours');
      }
      if (!existingOtForDate || existingOtForDate.hours <= 0) {
        setHoursInput('4');
        setStartTimeInput('08:00');
        setRangeEndTimeInput('14:00');
        setBreakMinutesInput('0');
        applySmartAllowancesForComputed(4);
      }
    } else if (choice.id === 'general_duty') {
      if (!existingOtForDate && !hasOt) {
        setBreakMinutesInput(String(effectiveBreakMinutes));
        setStartTimeInput('08:00');
        setRangeEndTimeInput('22:00');
      }
    }

    allowStep2PushRef.current = true;
    setStep(2);
  };

  const handleToggleHasOt = (nextHasOt: boolean) => {
    setHasOt(nextHasOt);
    if (nextHasOt) {
      if (inputMethod === 'endTime') {
        const parsed = calculateOtFromEndTime(endTimeInput, effectiveShiftEndMinutes);
        applySmartAllowancesForComputed(parsed.hours, endTimeInput);
      } else if (inputMethod === 'timeRange') {
        const parsed = calculateGeneralDutyOtFromTimeRange({
          startTime: startTimeInput,
          endTime: rangeEndTimeInput,
          breakMinutes: Number(breakMinutesInput) || 0,
          regularShiftHours: effectiveRegularShiftHours,
        });
        applySmartAllowancesForComputed(parsed.otHours, rangeEndTimeInput);
      } else {
        applySmartAllowancesForComputed(Math.min(16, Math.max(0, Number(hoursInput) || 0)));
      }
    } else {
      setSnackBill(false);
      setNightBill(false);
    }
  };

  const handleSwitchInputMethod = (nextMode: 'hours' | 'endTime' | 'timeRange') => {
    setInputMethod(nextMode);
    if (nextMode === 'endTime') {
      const parsed = calculateOtFromEndTime(endTimeInput, effectiveShiftEndMinutes);
      applySmartAllowancesForComputed(parsed.hours, endTimeInput);
    } else if (nextMode === 'timeRange') {
      if (isOvertimeOnlyMode) {
        const parsed = calculateTimeRangeDuration({
          startTime: startTimeInput,
          endTime: rangeEndTimeInput,
          breakMinutes: Number(breakMinutesInput) || 0,
        });
        applySmartAllowancesForComputed(parsed.hours);
      } else {
        if (
          breakMinutesInput === '0' &&
          rangeEndTimeInput === '14:00' &&
          (!existingOtForDate || existingOtForDate.overtime_entry_method !== 'time_range')
        ) {
          setBreakMinutesInput(String(effectiveBreakMinutes));
          setRangeEndTimeInput('22:00');
          const parsed = calculateGeneralDutyOtFromTimeRange({
            startTime: startTimeInput,
            endTime: '22:00',
            breakMinutes: effectiveBreakMinutes,
            regularShiftHours: effectiveRegularShiftHours,
          });
          applySmartAllowancesForComputed(parsed.otHours, '22:00');
        } else {
          const parsed = calculateGeneralDutyOtFromTimeRange({
            startTime: startTimeInput,
            endTime: rangeEndTimeInput,
            breakMinutes: Number(breakMinutesInput) || 0,
            regularShiftHours: effectiveRegularShiftHours,
          });
          applySmartAllowancesForComputed(parsed.otHours, rangeEndTimeInput);
        }
      }
    } else {
      applySmartAllowancesForComputed(Math.min(16, Math.max(0, Number(hoursInput) || 0)));
    }
  };

  const handleHoursChange = (val: string) => {
    setHoursInput(val);
    const num = Math.min(16, Math.max(0, Number(val) || 0));
    applySmartAllowancesForComputed(num);
  };

  const handleEndTimeChange = (val: string) => {
    setEndTimeInput(val);
    const parsed = calculateOtFromEndTime(val, effectiveShiftEndMinutes);
    applySmartAllowancesForComputed(parsed.hours, val);
  };

  const handleTimeRangeChange = (nextStart: string, nextEnd: string, nextBreak: string) => {
    setStartTimeInput(nextStart);
    setRangeEndTimeInput(nextEnd);
    setBreakMinutesInput(nextBreak);
    const brk = Number(nextBreak) || 0;
    if (isOvertimeOnlyMode) {
      const res = calculateTimeRangeDuration({
        startTime: nextStart,
        endTime: nextEnd,
        breakMinutes: brk,
      });
      applySmartAllowancesForComputed(res.hours);
    } else {
      const res = calculateGeneralDutyOtFromTimeRange({
        startTime: nextStart,
        endTime: nextEnd,
        breakMinutes: brk,
        regularShiftHours: effectiveRegularShiftHours,
      });
      applySmartAllowancesForComputed(res.otHours, nextEnd);
    }
  };

  const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (isDesktop) return;
    if (info.offset.y > 70 || info.velocity.y > 300) {
      onClose();
    }
  };

  const handleDeleteDayLog = async () => {
    if (!confirmClearArmed) {
      setConfirmClearArmed(true);
      return;
    }
    await deleteDayLog(date);
    toast.success(t('fridayDuty.clearedToast'));
    onClose();
  };

  const handleAttendanceSaveResult = (result: AttendanceSaveResult) => {
    if (result.status === 'saved' && result.ok) {
      toast.success(t('dailyLog.savedToast'));
      onClose();
      return;
    }
    if (result.status === 'cancelled_account_changed') {
      toast.error(t('attendanceSave.cancelledAccountChanged'));
      return;
    }
    if (result.status === 'partial_saved_reconcile_required') {
      toast.error(t('attendanceSave.partialSavedWarning'));
      return;
    }
    toast.error(t('attendanceSave.saveFailed'));
  };

  const handleSave = async () => {
    if (saving) return;

    if (isGeneralDutyMode) {
      setShowValidationErrors(true);
      if (!generalDutyValidation.valid) {
        const firstErr = generalDutyValidation.errors[0];
        if (firstErr === 'same_date_not_allowed') {
          toast.error(t('fridayDuty.altHolidaySameDate'));
        } else {
          toast.error(t('fridayDuty.altHolidayRequired'));
        }
        return;
      }
      if (generalDutyValidation.holidayConflictWith && !confirmReplaceHolidayLink) {
        toast.error(
          t('fridayDuty.altHolidayConflict', {
            date: formatDateLocalized(altHolidayDate, language),
            existingWorkDate: formatDateLocalized(
              generalDutyValidation.holidayConflictWith.date,
              language
            ),
          })
        );
        return;
      }

      const methodToken: OvertimeEntryMethod =
        inputMethod === 'timeRange'
          ? 'time_range'
          : inputMethod === 'endTime'
            ? 'end_time'
            : 'hours';

      setSaving(true);
      try {
        const result = await upsertAttendanceAndOt({
          date,
          status: 'present',
          dutyType: 'general_duty',
          alternativeHolidayDate: altHolidayDate.trim(),
          holidayReason: holidayReason.trim(),
          note: note.trim(),
          isHolidayAdjustment: false,
          otHours: hasOt ? computedOtHours : 0,
          snackBill: hasOt ? snackBill : false,
          nightBill: hasOt ? nightBill : false,
          overtimeDutyType: hasOt ? 'general_duty_ot' : undefined,
          overtimeEntryMethod: hasOt ? methodToken : undefined,
          overtimeStartTime: hasOt && inputMethod === 'timeRange' ? startTimeInput : null,
          overtimeEndTime:
            hasOt && inputMethod === 'timeRange'
              ? rangeEndTimeInput
              : hasOt && inputMethod === 'endTime'
                ? endTimeInput
                : null,
          overtimeBreakDuration:
            hasOt && inputMethod === 'timeRange'
              ? Math.min(360, Math.max(0, Math.round(Number(breakMinutesInput) || 0)))
              : 0,
          replaceHolidayConflictWorkDate: generalDutyValidation.holidayConflictWith?.date ?? null,
        });
        handleAttendanceSaveResult(result);
      } catch {
        toast.error(t('attendanceSave.saveFailed'));
      } finally {
        setSaving(false);
      }
      return;
    }

    if (isOvertimeOnlyMode) {
      if (overtimeDutyConflict.hasExistingGeneralOrAttendance && !confirmRemoveAttendance) {
        toast.error(t('fridayDuty.typeSwitchToOtConfirm'));
        return;
      }
      if (computedOtHours <= 0 && !snackBill && !nightBill) {
        toast.error(t('fridayDuty.otRequiredError'));
        return;
      }

      const methodToken: OvertimeEntryMethod = inputMethod === 'timeRange' ? 'time_range' : 'hours';

      setSaving(true);
      try {
        const result = await upsertOvertimeOnly({
          date,
          hours: computedOtHours,
          snackBill,
          nightBill,
          dutyType: 'overtime_duty',
          overtimeEntryMethod: methodToken,
          overtimeStartTime: inputMethod === 'timeRange' ? startTimeInput : null,
          overtimeEndTime: inputMethod === 'timeRange' ? rangeEndTimeInput : null,
          overtimeBreakDuration:
            inputMethod === 'timeRange'
              ? Math.min(360, Math.max(0, Math.round(Number(breakMinutesInput) || 0)))
              : 0,
          removeExistingAttendance: true,
        });
        handleAttendanceSaveResult(result);
      } catch {
        toast.error(t('attendanceSave.saveFailed'));
      } finally {
        setSaving(false);
      }
      return;
    }

    const methodToken: OvertimeEntryMethod =
      inputMethod === 'timeRange'
        ? 'time_range'
        : inputMethod === 'endTime'
          ? 'end_time'
          : 'hours';

    setSaving(true);
    try {
      const result = await upsertAttendanceAndOt({
        date,
        status: activeChoiceMeta.status,
        note: note.trim(),
        isHolidayAdjustment: activeChoiceMeta.isHolidayAdjustment,
        dutyType: 'normal',
        alternativeHolidayDate: null,
        holidayReason: '',
        otHours: isAbsentMode || !hasOt ? 0 : computedOtHours,
        snackBill: isAbsentMode || !hasOt ? false : snackBill,
        nightBill: isAbsentMode || !hasOt ? false : nightBill,
        overtimeDutyType: !isAbsentMode && hasOt ? 'regular_ot' : undefined,
        overtimeEntryMethod: !isAbsentMode && hasOt ? methodToken : undefined,
        overtimeStartTime: !isAbsentMode && hasOt && inputMethod === 'timeRange' ? startTimeInput : null,
        overtimeEndTime:
          !isAbsentMode && hasOt && inputMethod === 'timeRange'
            ? rangeEndTimeInput
            : !isAbsentMode && hasOt && inputMethod === 'endTime'
              ? endTimeInput
              : null,
        overtimeBreakDuration:
          !isAbsentMode && hasOt && inputMethod === 'timeRange'
            ? Math.min(360, Math.max(0, Math.round(Number(breakMinutesInput) || 0)))
            : 0,
      });
      handleAttendanceSaveResult(result);
    } catch {
      toast.error(t('attendanceSave.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const altHolidayStatusPreview = altHolidayDate
    ? resolveAlternativeHolidayStatus(altHolidayDate, todayIso)
    : null;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="daily-log-sheet-layer"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 1, pointerEvents: 'none' }}
          transition={{ duration: 0.14 }}
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4 overscroll-contain"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, pointerEvents: 'none' }}
            transition={{ duration: 0.13, ease: [0.22, 1, 0.36, 1] }}
            onClick={onClose}
            style={{ willChange: 'opacity' }}
            className="fixed inset-0 bg-[#0C0E12]/68 overscroll-contain"
            aria-hidden="true"
          />

          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={t('dailyLog.title')}
            initial={
              isDesktop
                ? { opacity: 0, scale: 0.97, y: 10 }
                : { y: '100%', opacity: 0.96 }
            }
            animate={
              isDesktop
                ? { opacity: 1, scale: 1, y: 0 }
                : { y: 0, opacity: 1 }
            }
            exit={
              isDesktop
                ? { opacity: 0, scale: 0.97, y: 8, pointerEvents: 'none' }
                : { y: '100%', opacity: 0.96, pointerEvents: 'none' }
            }
            transition={{
              duration: isDesktop ? 0.14 : 0.2,
              ease: [0.22, 1, 0.36, 1],
            }}
            style={{ willChange: 'transform, opacity' }}
            drag={isDesktop ? false : 'y'}
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0 }}
            dragElastic={{ top: 0, bottom: 0.18 }}
            dragSnapToOrigin
            dragMomentum={false}
            onDragEnd={handleDragEnd}
            className="relative z-10 w-full max-w-md max-h-[92dvh] flex flex-col rounded-t-sheet sm:rounded-sheet border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl pb-[env(safe-area-inset-bottom)] overflow-hidden"
          >
            {/* Top Drag Handle + Header */}
            <div
              onPointerDown={isDesktop ? undefined : (e) => dragControls.start(e)}
              className={`shrink-0 px-5 pt-3 sm:pt-4 pb-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] select-none ${
                isDesktop ? '' : 'touch-none cursor-grab active:cursor-grabbing'
              }`}
            >
              <div
                className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-[var(--border-strong)] sm:hidden"
                aria-hidden="true"
              />
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-semibold text-accent-neon">
                      {step === 1 ? t('dailyLog.step1Badge') : t('dailyLog.step2Badge')}
                    </span>
                    {isWeeklyOff && (
                      <span className={getAppBadgeClass('info')}>
                        {t('fridayDuty.weeklyOffBadge')}
                      </span>
                    )}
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
                  <h2 className="text-lg font-bold text-[var(--text-primary)] truncate">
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
                  className="app-press min-h-[44px] min-w-[44px] -mr-2 -mt-1 flex items-center justify-center rounded-control text-[var(--text-muted)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto overscroll-contain px-5 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
              <AnimatePresence initial={false}>
                {step === 1 ? (
                  <motion.div
                    key="step-1"
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.08, ease: [0.2, 0, 0, 1] }}
                    className="space-y-4"
                  >
                    {/* Date selector — flat V2 hairline row matching Final Settlement */}
                    <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-[var(--border-subtle)]">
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
                          if (e.target.value) {
                            setDate(e.target.value);
                            hydrateForDate(e.target.value, 1);
                          }
                        }}
                        className="bg-transparent text-sm font-bold text-[var(--text-primary)] focus:outline-none text-right tabular-nums [color-scheme:light] dark:[color-scheme:dark]"
                      />
                    </div>

                    {/* Linked Alternative Holiday Info if this date is an off day for a General Duty */}
                    {linkedFromGeneralDuty && (
                      <div className="rounded-control bg-[var(--bg-surface-2)] border-l-2 border-l-[#A855F7] px-3.5 py-2.5 flex items-start gap-2.5">
                        <Link2 className="w-4 h-4 text-[#9333EA] dark:text-[#C084FC] shrink-0 mt-0.5" />
                        <div className="min-w-0 text-xs">
                          <p className="font-bold text-[var(--text-primary)]">
                            {t('fridayDuty.altHolidayCardTitle')} ·{' '}
                            <span className="text-[#9333EA] dark:text-[#C084FC]">
                              {linkedFromGeneralDuty.status === 'scheduled'
                                ? t('fridayDuty.statusScheduled')
                                : linkedFromGeneralDuty.status === 'taken'
                                  ? t('fridayDuty.statusTaken')
                                  : t('fridayDuty.statusPendingConfirmation')}
                            </span>
                          </p>
                          <p className="text-[var(--text-secondary)] mt-0.5">
                            {t('fridayDuty.altHolidayLinkedFrom', {
                              workDate: formatDateLocalized(linkedFromGeneralDuty.workDate, language),
                            })}
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Friday duty classification guide */}
                    {showFridayClassificationMenu && (
                      <div className="rounded-control bg-[var(--bg-surface-2)] border-l-2 border-l-[#0284C7] dark:border-l-[#38BDF8] px-3.5 py-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-bold text-[var(--text-primary)]">
                            {t('fridayDuty.classificationTitle')}
                          </p>
                          {entrySource !== 'calendar' && (
                            <button
                              type="button"
                              onClick={() => setFridayMenuExpanded(false)}
                              className="inline-flex items-center gap-1 rounded-control bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-bold text-[#0369A1] dark:text-[#38BDF8] hover:opacity-90 active:scale-[0.98] transition-transform shrink-0"
                            >
                              <ArrowLeft className="w-3 h-3" aria-hidden="true" />
                              <span>{t('fridayDuty.backToAllDutyOptions')}</span>
                            </button>
                          )}
                        </div>
                        <p className="text-[11px] text-[var(--text-secondary)] mt-1 leading-relaxed">
                          {t('fridayDuty.classificationHint')}
                        </p>
                      </div>
                    )}

                    {/* Selection Rows — Flat borderless V2 list with inset hairline dividers matching Final Settlement */}
                    <div>
                      {availableChoices.map((choice, idx) => {
                        const Icon = choice.icon;
                        const isSelected = hasPickedAttendance && selectedChoice === choice.id;
                        const nextChoice = availableChoices[idx + 1];
                        const nextSelected =
                          nextChoice && hasPickedAttendance && selectedChoice === nextChoice.id;
                        const showFridayAfter = !showFridayClassificationMenu && choice.id === 'present';
                        const showDivider =
                          idx < availableChoices.length - 1 &&
                          !isSelected &&
                          !nextSelected &&
                          !showFridayAfter;
                        return (
                          <React.Fragment key={choice.id}>
                            <button
                              type="button"
                              onClick={() => handleSelectChoice(choice)}
                              aria-pressed={isSelected}
                              className={`app-press w-full min-h-[58px] rounded-control px-2.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors ${
                                isSelected
                                  ? choice.selectedCardClass
                                  : 'bg-transparent text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]/45'
                              }`}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <span
                                  className={`h-9 w-9 rounded-chip flex items-center justify-center shrink-0 transition-colors ${
                                    isSelected ? choice.selectedIconClass : choice.idleIconClass
                                  }`}
                                >
                                  <Icon className="w-[18px] h-[18px]" strokeWidth={2.1} aria-hidden />
                                </span>
                                <div className="min-w-0">
                                  <span
                                    className={`block text-[14px] leading-snug truncate ${
                                      isSelected
                                        ? `font-bold ${choice.selectedLabelClass}`
                                        : 'font-semibold text-[var(--text-primary)]'
                                    }`}
                                  >
                                    {t(choice.labelKey)}
                                  </span>
                                  {choice.descKey && (
                                    <span className="block text-[11px] leading-snug mt-0.5 text-[var(--text-muted)]">
                                      {t(choice.descKey)}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <span
                                className={`h-5 w-5 rounded-full flex items-center justify-center shrink-0 mr-0.5 ${
                                  isSelected
                                    ? choice.checkBadgeClass
                                    : 'bg-[var(--bg-surface-2)]'
                                }`}
                                aria-hidden="true"
                              >
                                {isSelected && <Check className="w-3 h-3" strokeWidth={3} />}
                              </span>
                            </button>

                            {isSelected && choice.id === 'govt_holiday' && (
                              <div
                                role="note"
                                className="mt-2 mb-1 ml-2.5 pl-3 border-l-2 border-[#FF8A24] flex items-start gap-2"
                              >
                                <AlertTriangle
                                  className="w-3.5 h-3.5 text-[#B45309] dark:text-[#FBBF24] shrink-0 mt-0.5"
                                  aria-hidden="true"
                                />
                                <div className="min-w-0 text-[11px] leading-relaxed">
                                  <p className="font-bold text-[var(--text-primary)]">
                                    {t('festivalDuty.unverifiedPayoutTitle')}
                                  </p>
                                  <p className="text-[var(--text-secondary)] mt-0.5">
                                    {t('festivalDuty.unverifiedPayoutNotice')}
                                  </p>
                                </div>
                              </div>
                            )}

                            {showDivider && (
                              <div
                                className="ml-[58px] mr-2.5 h-px bg-[var(--border-subtle)]"
                                aria-hidden="true"
                              />
                            )}

                            {/* Always show Friday / Weekly Off Duty right below Present */}
                            {showFridayAfter && (
                              <>
                                {!isSelected && (
                                  <div
                                    className="ml-[58px] mr-2.5 h-px bg-[var(--border-subtle)]"
                                    aria-hidden="true"
                                  />
                                )}
                                <button
                                  type="button"
                                  disabled={!isWeeklyOff}
                                  aria-disabled={!isWeeklyOff}
                                  data-testid="friday-weekly-off-entry-btn"
                                  onClick={() => {
                                    if (isWeeklyOff) {
                                      setFridayMenuExpanded(true);
                                    }
                                  }}
                                  className={
                                    isWeeklyOff
                                      ? 'app-press w-full min-h-[58px] rounded-control bg-transparent hover:bg-[var(--bg-surface-2)]/45 px-2.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors'
                                      : 'w-full min-h-[58px] rounded-control bg-transparent px-2.5 py-2.5 flex items-center justify-between gap-3 text-left cursor-not-allowed select-none'
                                  }
                                >
                                  <div className="flex items-center gap-3 min-w-0">
                                    <span
                                      className={
                                        isWeeklyOff
                                          ? 'h-9 w-9 rounded-chip bg-[#0EA5E9] dark:bg-[#38BDF8] text-white dark:text-[#04141D] flex items-center justify-center shrink-0'
                                          : 'h-9 w-9 rounded-chip bg-[var(--bg-surface-2)] text-[var(--text-muted)] flex items-center justify-center shrink-0'
                                      }
                                    >
                                      <CalendarClock
                                        className="w-[18px] h-[18px]"
                                        strokeWidth={2.1}
                                        aria-hidden
                                      />
                                    </span>
                                    <div className="min-w-0 space-y-0.5">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span
                                          className={`text-[14px] leading-snug font-semibold truncate ${
                                            isWeeklyOff
                                              ? 'text-[var(--text-primary)]'
                                              : 'text-[var(--text-muted)]'
                                          }`}
                                        >
                                          {t('fridayDuty.weeklyOffEntryTitle')}
                                        </span>
                                        {isWeeklyOff && (
                                          <span className={getAppBadgeClass('verified')}>
                                            {t('fridayDuty.weeklyOffEntryActiveBadge')}
                                          </span>
                                        )}
                                      </div>
                                      {isWeeklyOff ? (
                                        <span className="block text-[11px] leading-snug text-[var(--text-muted)]">
                                          {t('fridayDuty.weeklyOffEntryDescActive')}
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#C85A00] dark:text-[#FF9E44]">
                                          <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
                                          <span>{t('fridayDuty.weeklyOffEntryDisabledHint')}</span>
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  <span
                                    className={
                                      isWeeklyOff
                                        ? 'h-6 w-6 rounded-full bg-[#0284C7] dark:bg-[#38BDF8] text-white dark:text-[#04141D] flex items-center justify-center shrink-0 mr-0.5'
                                        : 'h-6 w-6 rounded-full bg-[var(--bg-surface-2)] text-[var(--text-muted)] flex items-center justify-center shrink-0 mr-0.5'
                                    }
                                    aria-hidden="true"
                                  >
                                    {isWeeklyOff ? (
                                      <ChevronRight className="w-3.5 h-3.5" strokeWidth={2.5} />
                                    ) : (
                                      <Lock className="w-3 h-3" />
                                    )}
                                  </span>
                                </button>
                                {!nextSelected && idx < availableChoices.length - 1 && (
                                  <div
                                    className="ml-[58px] mr-2.5 h-px bg-[var(--border-subtle)]"
                                    aria-hidden="true"
                                  />
                                )}
                              </>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </div>

                    {hasAnyExistingLog && (
                      <div className="pt-4 border-t border-[var(--border-subtle)]">
                        <button
                          type="button"
                          onClick={handleDeleteDayLog}
                          className={`btn-md w-full px-3.5 py-2.5 flex items-center justify-center gap-2 ${
                            confirmClearArmed
                              ? 'liquid-red-btn'
                              : 'app-btn-secondary text-[var(--text-muted)] hover:text-[#DC2626] dark:hover:text-[#FF7B7B]'
                          }`}
                        >
                          <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>
                            {confirmClearArmed
                              ? t('fridayDuty.clearDayLogConfirm')
                              : t('fridayDuty.clearDayLogBtn')}
                          </span>
                        </button>
                      </div>
                    )}
                  </motion.div>
                ) : (
                  <motion.div
                    key="step-2"
                    initial={{ opacity: 0, x: 8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.08, ease: [0.2, 0, 0, 1] }}
                    className="space-y-3"
                  >
                    {/* Step 1 Summary + Back — Flat V2 hairline header matching Final Settlement */}
                    <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
                      <span className="text-[13.5px] font-bold text-[var(--text-primary)] truncate">
                        {t(activeChoiceMeta.labelKey)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          allowStep2PushRef.current = true;
                          setStep(1);
                        }}
                        className="btn-sm px-2.5 rounded-control text-accent-neon hover:bg-[var(--bg-surface-2)] active:scale-[0.98] transition-colors inline-flex items-center gap-1 shrink-0"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t('dailyLog.backToAttendance')}</span>
                      </button>
                    </div>

                    {/* General Duty Mode: Alternative Holiday Date + Optional Reason */}
                    {isGeneralDutyMode && (
                      <div className="space-y-3 pt-1 pb-4 border-b border-[var(--border-subtle)]">
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor="alt-holiday-date"
                            className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5"
                          >
                            <Link2 className="w-3.5 h-3.5 text-[#0284C7] dark:text-[#38BDF8]" />
                            <span>{t('fridayDuty.altHolidayLabel')}</span>
                          </label>
                          {altHolidayStatusPreview && altHolidayDate !== date && (
                            <span
                              className={`${APP_BADGE_COMPACT_BASE} text-[10px] ${
                                altHolidayStatusPreview === 'scheduled'
                                  ? APP_BADGE_TONES.accent
                                  : APP_BADGE_TONES.verified
                              }`}
                            >
                              {altHolidayStatusPreview === 'scheduled'
                                ? t('fridayDuty.statusScheduled')
                                : altHolidayStatusPreview === 'taken'
                                  ? t('fridayDuty.statusTaken')
                                  : t('fridayDuty.statusPendingConfirmation')}
                            </span>
                          )}
                        </div>

                        <input
                          id="alt-holiday-date"
                          type="date"
                          value={altHolidayDate}
                          onChange={(e) => {
                            setAltHolidayDate(e.target.value);
                            setConfirmReplaceHolidayLink(false);
                          }}
                          className="app-input text-sm font-bold tabular-nums [color-scheme:light] dark:[color-scheme:dark]"
                        />

                        <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                          {t('fridayDuty.altHolidayHelp')}
                        </p>

                        {altHolidayDate && altHolidayDate !== date && (
                          <div className="flex items-center gap-2 text-[11px] font-bold text-[#0369A1] dark:text-[#7DD3FC] tabular-nums">
                            <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">
                              {t('fridayDuty.linkedPairBadge', {
                                workDate: formatDateLocalized(date, language),
                                holidayDate: formatDateLocalized(altHolidayDate, language),
                              })}
                            </span>
                          </div>
                        )}

                        {showValidationErrors && !generalDutyValidation.valid && (
                          <div className="pt-2 border-t border-[var(--border-subtle)] text-xs font-bold text-[#DC2626] dark:text-[#FF8585]">
                            {generalDutyValidation.errors.includes('same_date_not_allowed')
                              ? t('fridayDuty.altHolidaySameDate')
                              : t('fridayDuty.altHolidayRequired')}
                          </div>
                        )}

                        {generalDutyValidation.holidayConflictWith && (
                          <div className="pt-2.5 border-t border-[var(--border-subtle)] space-y-2">
                            <div className="flex items-start gap-2 text-xs font-bold text-[#C85A00] dark:text-[#FF9E44]">
                              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                              <span>
                                {t('fridayDuty.altHolidayConflict', {
                                  date: formatDateLocalized(altHolidayDate, language),
                                  existingWorkDate: formatDateLocalized(
                                    generalDutyValidation.holidayConflictWith.date,
                                    language
                                  ),
                                })}
                              </span>
                            </div>
                            <label className="flex items-start gap-2 text-xs font-semibold text-[var(--text-primary)] cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={confirmReplaceHolidayLink}
                                onChange={(e) => setConfirmReplaceHolidayLink(e.target.checked)}
                                className="mt-0.5 h-4 w-4 rounded border-[var(--border-strong)] accent-[#0EA5E9]"
                              />
                              <span>
                                {t('fridayDuty.replaceAltHolidayLink', {
                                  date: formatDateLocalized(altHolidayDate, language),
                                  existingWorkDate: formatDateLocalized(
                                    generalDutyValidation.holidayConflictWith.date,
                                    language
                                  ),
                                })}
                              </span>
                            </label>
                          </div>
                        )}

                        {generalDutyValidation.requiresTypeSwitchConfirmation && (
                          <div className="pt-2 border-t border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--text-secondary)]">
                            {t('fridayDuty.typeSwitchToGeneralConfirm', {
                              hours: formatNumberLocalized(
                                generalDutyValidation.existingWorkOvertime?.hours ?? 0,
                                language,
                                1
                              ),
                            })}
                          </div>
                        )}

                        <div>
                          <label
                            htmlFor="holiday-reason-input"
                            className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
                          >
                            {t('fridayDuty.holidayReasonLabel')}
                          </label>
                          <div className="relative">
                            <input
                              id="holiday-reason-input"
                              type="text"
                              value={holidayReason}
                              onChange={(e) => setHolidayReason(e.target.value)}
                              placeholder={t('fridayDuty.holidayReasonPlaceholder')}
                              className="app-input pr-9"
                            />
                            {hasFilledValue(holidayReason) && <FilledCheckBadge />}
                          </div>
                        </div>

                        <p className="text-[11px] font-semibold text-[#0369A1] dark:text-[#7DD3FC]">
                          {t('fridayDuty.generalNormalRuleNote')}
                        </p>
                      </div>
                    )}

                    {/* Overtime-Only Mode: Strict Separation Notice + Conflict Confirm */}
                    {isOvertimeOnlyMode && (
                      <div className="space-y-3 pb-4 border-b border-[var(--border-subtle)]">
                        <div className="pl-3 border-l-2 border-[#FF8A24] flex items-start gap-2">
                          <Flame className="w-4 h-4 text-[#C85A00] dark:text-[#FF9E44] shrink-0 mt-0.5" />
                          <p className="text-xs font-semibold text-[var(--text-primary)] leading-relaxed">
                            {t('fridayDuty.overtimeOnlyBanner')}
                          </p>
                        </div>

                        {overtimeDutyConflict.hasExistingGeneralOrAttendance && (
                          <div className="pl-3 border-l-2 border-[#E5484D] space-y-2">
                            <div className="flex items-start gap-2 text-xs font-bold text-[#DC2626] dark:text-[#FF8585]">
                              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                              <span>{t('fridayDuty.typeSwitchToOtConfirm')}</span>
                            </div>
                            <label className="flex items-start gap-2 text-xs font-semibold text-[var(--text-primary)] cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={confirmRemoveAttendance}
                                onChange={(e) => setConfirmRemoveAttendance(e.target.checked)}
                                className="mt-0.5 h-4 w-4 rounded border-[var(--border-strong)] accent-[#FF8A24]"
                              />
                              <span>{t('fridayDuty.confirmRemoveAttendance')}</span>
                            </label>
                          </div>
                        )}
                      </div>
                    )}

                    {isAbsentMode ? (
                      /* Absent Path: Optional Reason Textarea */
                      <div>
                        <label
                          htmlFor="absent-reason"
                          className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5"
                        >
                          {t('dailyLog.absentReasonLabel')}
                        </label>
                        <div className="relative">
                          <textarea
                            id="absent-reason"
                            rows={3}
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            placeholder={t('dailyLog.absentReasonPlaceholder')}
                            className="app-input min-h-[96px] py-3 pr-9"
                          />
                          {hasFilledValue(note) && (
                            <FilledCheckBadge positionClass="top-3 right-2.5" />
                          )}
                        </div>
                      </div>
                    ) : (
                      /* Overtime Section (Always expanded for Overtime Duty; toggleable for Attendance/General Duty) */
                      <div className="space-y-4">
                        {!isOvertimeOnlyMode && (
                          <div className="pt-1 space-y-2.5">
                            <div className="flex items-center gap-1.5">
                              <p className="text-xs font-bold text-[var(--text-primary)]">
                                {isGeneralDutyMode
                                  ? t('fridayDuty.additionalOtQuestion')
                                  : t('dailyLog.didWorkOtQuestion')}
                              </p>
                              <InfoHintButton
                                title={t('dailyLog.otInfoTitle')}
                                body={t('dailyLog.otInfoBody')}
                                ariaLabel={t('dailyLog.otInfoTitle')}
                              />
                            </div>
                            <div className="app-tab-rail grid grid-cols-2 gap-1">
                              <button
                                type="button"
                                onClick={() => handleToggleHasOt(true)}
                                aria-pressed={hasOt}
                                className={`app-tab-btn min-h-[38px] px-3 text-xs font-bold ${
                                  hasOt
                                    ? 'app-btn-selected text-[#0C0E12]'
                                    : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]/50'
                                }`}
                              >
                                {t('dailyLog.yes')}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleHasOt(false)}
                                aria-pressed={!hasOt}
                                className={`app-tab-btn min-h-[38px] px-3 text-xs font-bold ${
                                  !hasOt
                                    ? 'border-[#0C0E12] dark:border-[#B8FF35]/60 bg-[#0C0E12] dark:bg-[#1A1E27] text-[#B8FF35]'
                                    : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]/50'
                                }`}
                              >
                                {t('dailyLog.no')}
                              </button>
                            </div>
                          </div>
                        )}

                        <AnimatePresence initial={false}>
                          {(isOvertimeOnlyMode || hasOt) && (
                            <motion.div
                              initial={{ opacity: 0, height: 0 }}
                              animate={{ opacity: 1, height: 'auto' }}
                              exit={{ opacity: 0, height: 0 }}
                              transition={{ duration: 0.2 }}
                              className="overflow-hidden pt-4 border-t border-[var(--border-subtle)] space-y-4"
                            >
                              {/* Input Method Toggle — matching Final Settlement app-tab-rail with original neon-lime selected color */}
                              {isOvertimeOnlyMode ? (
                                <div className="app-tab-rail grid grid-cols-2 gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleSwitchInputMethod('hours')}
                                    aria-pressed={inputMethod === 'hours'}
                                    className={`app-tab-btn min-h-[34px] px-2 text-xs font-bold ${
                                      inputMethod === 'hours'
                                        ? 'app-btn-selected text-[#0C0E12]'
                                        : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]/50'
                                    }`}
                                  >
                                    {t('fridayDuty.entryMethodHours')}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleSwitchInputMethod('timeRange')}
                                    aria-pressed={inputMethod === 'timeRange'}
                                    className={`app-tab-btn min-h-[34px] px-2 text-xs font-bold ${
                                      inputMethod === 'timeRange'
                                        ? 'app-btn-selected text-[#0C0E12]'
                                        : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]/50'
                                    }`}
                                  >
                                    {t('fridayDuty.entryMethodTimeRange')}
                                  </button>
                                </div>
                              ) : (
                                <div className="app-tab-rail grid grid-cols-3 gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleSwitchInputMethod('hours')}
                                    aria-pressed={inputMethod === 'hours'}
                                    className={`app-tab-btn min-h-[34px] px-2 text-xs font-bold ${
                                      inputMethod === 'hours'
                                        ? 'app-btn-selected text-[#0C0E12]'
                                        : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]/50'
                                    }`}
                                  >
                                    {t('dailyLog.byHours')}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleSwitchInputMethod('endTime')}
                                    aria-pressed={inputMethod === 'endTime'}
                                    className={`app-tab-btn min-h-[34px] px-2 text-xs font-bold ${
                                      inputMethod === 'endTime'
                                        ? 'app-btn-selected text-[#0C0E12]'
                                        : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]/50'
                                    }`}
                                  >
                                    {t('dailyLog.byEndTime')}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleSwitchInputMethod('timeRange')}
                                    aria-pressed={inputMethod === 'timeRange'}
                                    className={`app-tab-btn min-h-[34px] px-2 text-xs font-bold ${
                                      inputMethod === 'timeRange'
                                        ? 'app-btn-selected text-[#0C0E12]'
                                        : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]/50'
                                    }`}
                                  >
                                    {t('fridayDuty.entryMethodTimeRange')}
                                  </button>
                                </div>
                              )}

                              {inputMethod === 'hours' ? (
                                <div className="space-y-2.5">
                                  <div
                                    onPointerDown={(e) => e.stopPropagation()}
                                    className="flex items-center gap-1.5 overflow-x-auto pb-1 snap-x snap-mandatory touch-pan-x"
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
                                          aria-pressed={active}
                                          className={`btn-sm w-[calc((100%-1.125rem)/4)] shrink-0 snap-start rounded-control border tabular-nums active:scale-[0.98] transition-colors inline-flex items-center justify-center gap-1 ${
                                            active
                                              ? isHighOt
                                                ? 'border-[#C2410C] bg-[#EA580C] text-white font-bold'
                                                : 'liquid-neon-btn font-bold'
                                              : isHighOt
                                                ? 'border-transparent bg-[var(--bg-surface-2)] text-[#B85000] dark:text-[#FF9E44] hover:bg-[var(--bg-surface-2)]/75'
                                                : 'border-transparent bg-[var(--bg-surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]/75'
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
                                      className="w-4 h-4 text-accent-neon absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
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
                                      className={`app-input pl-10 pr-9 text-base font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                                    />
                                    {hasFilledValue(hoursInput) && <FilledCheckBadge />}
                                  </div>
                                </div>
                              ) : inputMethod === 'endTime' && !isOvertimeOnlyMode ? (
                                <div className="space-y-1.5">
                                  <label
                                    htmlFor="daily-log-end-time"
                                    className="block text-xs font-bold text-[var(--text-secondary)]"
                                  >
                                    {hasConfiguredShiftEnd
                                      ? t('dailyLog.endTimeLabelConfigured', {
                                          shiftEnd: formatShiftTimeLabel(
                                            effectiveShiftEndMinutes,
                                            language
                                          ),
                                        })
                                      : t('dailyLog.endTimeLabel')}
                                  </label>
                                  <input
                                    id="daily-log-end-time"
                                    type="time"
                                    value={endTimeInput}
                                    onChange={(e) => handleEndTimeChange(e.target.value)}
                                    className="app-input text-base font-bold tabular-nums [color-scheme:light] dark:[color-scheme:dark]"
                                  />
                                  <p className="text-xs font-semibold text-accent-neon tabular-nums">
                                    {hasConfiguredShiftEnd
                                      ? t('dailyLog.endTimeHintConfigured', {
                                          shiftEnd: formatShiftTimeLabel(
                                            effectiveShiftEndMinutes,
                                            language
                                          ),
                                          hours: formatNumberLocalized(computedOtHours, language, 1),
                                        })
                                      : t('dailyLog.endTimeHintFallback', {
                                          hours: formatNumberLocalized(computedOtHours, language, 1),
                                        })}
                                  </p>
                                </div>
                              ) : (
                                <div className="space-y-2.5">
                                  <div className="grid grid-cols-3 gap-2">
                                    <div className="flex flex-col justify-end">
                                      <label
                                        htmlFor="ot-range-start"
                                        className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                                      >
                                        {t('fridayDuty.startTimeLabel')}
                                      </label>
                                      <input
                                        id="ot-range-start"
                                        type="time"
                                        value={startTimeInput}
                                        onChange={(e) =>
                                          handleTimeRangeChange(
                                            e.target.value,
                                            rangeEndTimeInput,
                                            breakMinutesInput
                                          )
                                        }
                                        className="app-input px-2.5 font-bold tabular-nums [color-scheme:light] dark:[color-scheme:dark]"
                                      />
                                    </div>
                                    <div className="flex flex-col justify-end">
                                      <label
                                        htmlFor="ot-range-end"
                                        className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                                      >
                                        {t('fridayDuty.endTimeLabel')}
                                      </label>
                                      <input
                                        id="ot-range-end"
                                        type="time"
                                        value={rangeEndTimeInput}
                                        onChange={(e) =>
                                          handleTimeRangeChange(
                                            startTimeInput,
                                            e.target.value,
                                            breakMinutesInput
                                          )
                                        }
                                        className="app-input px-2.5 font-bold tabular-nums [color-scheme:light] dark:[color-scheme:dark]"
                                      />
                                    </div>
                                    <div className="flex flex-col justify-end">
                                      <label
                                        htmlFor="ot-range-break"
                                        className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                                      >
                                        {t('fridayDuty.breakMinutesLabel')}
                                      </label>
                                      <div className="relative">
                                        <input
                                          id="ot-range-break"
                                          type="number"
                                          min="0"
                                          max="360"
                                          step="15"
                                          value={breakMinutesInput}
                                          onChange={(e) =>
                                            handleTimeRangeChange(
                                              startTimeInput,
                                              rangeEndTimeInput,
                                              e.target.value
                                            )
                                          }
                                          className={`app-input px-2.5 pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                                        />
                                        {hasFilledValue(breakMinutesInput) && <FilledCheckBadge />}
                                      </div>
                                    </div>
                                  </div>

                                  <div className="pt-1 text-xs space-y-0.5 tabular-nums">
                                    {isOvertimeOnlyMode ? (
                                      <p className="font-bold text-[#C85A00] dark:text-[#FFA754]">
                                        {t('fridayDuty.otOnlyRangeSummary', {
                                          start: formatClockTimeDisplay(startTimeInput, language),
                                          end: formatClockTimeDisplay(rangeEndTimeInput, language),
                                          break: formatNumberLocalized(
                                            Math.min(
                                              360,
                                              Math.max(0, Math.round(Number(breakMinutesInput) || 0))
                                            ),
                                            language
                                          ),
                                          ot: formatNumberLocalized(computedOtHours, language, 1),
                                        })}
                                      </p>
                                    ) : (
                                      <>
                                        <p className="text-[11px] text-[var(--text-muted)]">
                                          {t('fridayDuty.totalTimeRangeResult', {
                                            total: formatNumberLocalized(
                                              generalDutyRangeCalc.totalSpanHours,
                                              language,
                                              1
                                            ),
                                            break: formatNumberLocalized(
                                              Math.min(
                                                360,
                                                Math.max(0, Math.round(Number(breakMinutesInput) || 0))
                                              ),
                                              language
                                            ),
                                          })}
                                        </p>
                                        <p className="font-bold text-accent-neon">
                                          {t('fridayDuty.generalOtRangeSummaryDynamic', {
                                            net: formatNumberLocalized(
                                              Math.max(
                                                0,
                                                generalDutyRangeCalc.totalSpanHours -
                                                  generalDutyRangeCalc.breakHours
                                              ),
                                              language,
                                              1
                                            ),
                                            regular: formatNumberLocalized(
                                              effectiveRegularShiftHours,
                                              language,
                                              Number.isInteger(effectiveRegularShiftHours) ? 0 : 1
                                            ),
                                            ot: formatNumberLocalized(computedOtHours, language, 1),
                                          })}
                                        </p>
                                        {(!hasConfiguredRegularHours || !hasConfiguredBreakMinutes) && (
                                          <p className="text-[10px] font-medium text-[var(--text-muted)]">
                                            {t('dailyLog.fallbackShiftNote')}
                                          </p>
                                        )}
                                      </>
                                    )}
                                  </div>
                                </div>
                              )}

                              {/* Live Duty Window Readout — flat borderless inline line matching Final Settlement */}
                              {!isOvertimeOnlyMode && (
                                <div className="flex items-center gap-2 text-[11.5px] font-semibold text-[var(--text-secondary)] tabular-nums">
                                  <Clock className="w-3.5 h-3.5 text-accent-neon shrink-0" aria-hidden="true" />
                                  <span className="truncate">
                                    {configuredShiftStartMinutes !== null || hasConfiguredShiftEnd
                                      ? t('dailyLog.shiftScheduleLineConfigured', {
                                          startTime: formatShiftTimeLabel(
                                            configuredShiftStartMinutes ?? 8 * 60,
                                            language
                                          ),
                                          shiftEnd: formatShiftTimeLabel(
                                            effectiveShiftEndMinutes,
                                            language
                                          ),
                                          endTime: shiftEndTimeLabel,
                                        })
                                      : t('dailyLog.shiftScheduleLine', { endTime: shiftEndTimeLabel })}
                                  </span>
                                </div>
                              )}

                              {/* Smart Allowance Toggles — flat borderless V2 rows with inset hairline divider */}
                              <div className="pt-3 border-t border-[var(--border-subtle)]">
                                <div className="py-2.5 flex items-center justify-between gap-3">
                                  <div className="flex items-center gap-3 min-w-0">
                                    <span className="h-9 w-9 rounded-chip bg-[var(--bg-surface-2)] text-[#3E8E00] dark:text-[#B8FF35] flex items-center justify-center shrink-0">
                                      <Coffee className="w-[18px] h-[18px]" aria-hidden="true" />
                                    </span>
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5">
                                        <p className="text-[13px] font-bold text-[var(--text-primary)] truncate">
                                          {t('dailyLog.snacksLabel', {
                                            amount: formatCurrencyBDT(snackAmount, language),
                                          })}
                                        </p>
                                        {isAutoSnackActive && (
                                          <span className={`${APP_BADGE_COMPACT_BASE} text-[10px] shrink-0 ${APP_BADGE_TONES.verified}`}>
                                            {t('dailyLog.autoBadge')}
                                          </span>
                                        )}
                                      </div>
                                      <p className="text-[11px] font-medium text-[var(--text-muted)] truncate">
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
                                    className={`relative inline-flex h-[24px] w-[44px] shrink-0 cursor-pointer select-none touch-manipulation [-webkit-tap-highlight-color:transparent] items-center rounded-full border transition-[background-color,border-color,transform] duration-[100ms] ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.94] shadow-[inset_0_1px_2px_rgba(0,0,0,0.16)] focus:outline-none ${
                                      snackBill
                                        ? 'bg-gradient-to-b from-[#8EF21A] to-[#6ED400] dark:from-[#C7FF59] dark:to-[#A9F51C] border-black/10 dark:border-white/30'
                                        : 'bg-[var(--bg-surface-2)] border-[var(--border-strong)]'
                                    }`}
                                  >
                                    <span
                                      className={`pointer-events-none inline-block h-[18px] w-[18px] rounded-full shadow-[0_1px_3px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.95)] transition-transform duration-[110ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
                                        snackBill
                                          ? '[transform:translate3d(22px,0,0)] bg-white dark:bg-[#0C0E12]'
                                          : '[transform:translate3d(2px,0,0)] bg-gradient-to-b from-white to-[#EDF0F5]'
                                      }`}
                                    />
                                  </button>
                                </div>

                                <div className="ml-[48px] h-px bg-[var(--border-subtle)]" aria-hidden="true" />

                                <div className="py-2.5 flex items-center justify-between gap-3">
                                  <div className="flex items-center gap-3 min-w-0">
                                    <span className="h-9 w-9 rounded-chip bg-[var(--bg-surface-2)] text-[#D95D00] dark:text-[#FF9E44] flex items-center justify-center shrink-0">
                                      <Moon className="w-[18px] h-[18px]" aria-hidden="true" />
                                    </span>
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5">
                                        <p className="text-[13px] font-bold text-[var(--text-primary)] truncate">
                                          {t('dailyLog.nightLabel', {
                                            amount: formatCurrencyBDT(nightAmount, language),
                                          })}
                                        </p>
                                        {isAutoNightActive && (
                                          <span className={`${APP_BADGE_COMPACT_BASE} text-[10px] shrink-0 ${APP_BADGE_TONES.caution}`}>
                                            {t('dailyLog.autoBadge')}
                                          </span>
                                        )}
                                      </div>
                                      <p className="text-[11px] font-medium text-[var(--text-muted)] truncate">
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
                                    className={`relative inline-flex h-[24px] w-[44px] shrink-0 cursor-pointer select-none touch-manipulation [-webkit-tap-highlight-color:transparent] items-center rounded-full border transition-[background-color,border-color,transform] duration-[100ms] ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.94] shadow-[inset_0_1px_2px_rgba(0,0,0,0.16)] focus:outline-none ${
                                      nightBill
                                        ? 'bg-gradient-to-b from-[#8EF21A] to-[#6ED400] dark:from-[#C7FF59] dark:to-[#A9F51C] border-black/10 dark:border-white/30'
                                        : 'bg-[var(--bg-surface-2)] border-[var(--border-strong)]'
                                    }`}
                                  >
                                    <span
                                      className={`pointer-events-none inline-block h-[18px] w-[18px] rounded-full shadow-[0_1px_3px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.95)] transition-transform duration-[110ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
                                        nightBill
                                          ? '[transform:translate3d(22px,0,0)] bg-white dark:bg-[#0C0E12]'
                                          : '[transform:translate3d(2px,0,0)] bg-gradient-to-b from-white to-[#EDF0F5]'
                                      }`}
                                    />
                                  </button>
                                </div>
                              </div>

                              {/* Live Calculation Summary — flat hairline ledger matching Final Settlement */}
                              <div className="pt-4 border-t border-[var(--border-subtle)] space-y-2">
                                <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] tabular-nums">
                                  <span>
                                    {formatNumberLocalized(computedOtHours, language, 1)}{' '}
                                    {t('attendance.hoursSuffix')} ×{' '}
                                    {formatCurrencyBDT(hourlyRate, language, 2)}
                                  </span>
                                  <span className="font-bold text-[var(--text-primary)]">
                                    {formatCurrencyBDT(otCalc.otPay, language, 2)}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] tabular-nums">
                                  <span>{t('dailyLog.allowancesLine')}</span>
                                  <span className="font-bold text-[var(--text-primary)]">
                                    {formatCurrencyBDT(otCalc.allowancePay, language)}
                                  </span>
                                </div>
                                {isOvertimeOnlyMode && (
                                  <p className="text-[11px] font-semibold text-[#C85A00] dark:text-[#FF9E44]">
                                    {t('fridayDuty.otOnlyZeroBaseNote')}
                                  </p>
                                )}
                                <div className="pt-2.5 border-t border-[var(--border-subtle)] flex items-center justify-between">
                                  <span className="text-xs font-bold text-[var(--text-primary)]">
                                    {t('dailyLog.dailyTotalOt')}
                                  </span>
                                  <span className="text-[15px] font-bold text-accent-neon tabular-nums">
                                    {formatCurrencyBDT(otCalc.total, language, 2)}
                                  </span>
                                </div>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>

                        {/* Optional Line / Shift Note (for attendance-backed entries) */}
                        {!isOvertimeOnlyMode && (
                          <div className="pt-4 border-t border-[var(--border-subtle)]">
                            <label
                              htmlFor="daily-log-shift-note"
                              className="block text-xs font-bold text-[var(--text-primary)] mb-1.5"
                            >
                              {t('dailyLog.shiftNoteLabel')}
                            </label>
                            <div className="relative">
                              <input
                                id="daily-log-shift-note"
                                type="text"
                                value={note}
                                onChange={(e) => setNote(e.target.value)}
                                placeholder={t('dailyLog.shiftNotePlaceholder')}
                                className="app-input pr-9"
                              />
                              {hasFilledValue(note) && <FilledCheckBadge />}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Sticky Final Action Footer */}
            {step === 2 && (
              <div className="shrink-0 px-5 py-3.5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] space-y-2">
                <button
                  type="button"
                  disabled={saving}
                  aria-busy={saving}
                  onClick={handleSave}
                  className={`btn-lg w-full liquid-neon-btn flex items-center justify-center disabled:opacity-50 ${
                    saving ? 'btn-loading-active' : ''
                  }`}
                >
                  <ActionLoadingContent
                    loading={saving}
                    loadingText={t('common.saving')}
                  >
                    {t('dailyLog.saveDailyLog')}
                  </ActionLoadingContent>
                </button>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
