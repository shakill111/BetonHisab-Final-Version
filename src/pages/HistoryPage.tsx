import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import toast from 'react-hot-toast';
import {
  CalendarCheck,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  Flame,
  Moon,
  Plus,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BottomSheet } from '../components/BottomSheet';
import { DailyLogBottomSheet } from '../components/DailyLogBottomSheet';
import { EmbossedLockIcon } from '../components/EmbossedLockIcon';
import { InfoHintButton } from '../components/InfoHintButton';
import { NativeAdBanner } from '../components/NativeAdBanner';
import { SkeletonLoader } from '../components/SkeletonLoader';
import { useApp } from '../context/AppContext';
import type { AttendanceRecord } from '../types/rmg';
import {
  calculateDailyEarningBreakdown,
  calculateMonthlyPayroll,
} from '../utils/calculations';
import {
  formatCurrencyBDT,
  formatDateLocalized,
  formatMonthYearLocalized,
  formatNumberLocalized,
  getCurrentMonthYear,
  getMonthCalendarDays,
  getTodayIsoDate,
  getWeekdayShort,
  toBengaliDigits,
} from '../utils/dateHelpers';
import { buildMonthlyGroupedHistory } from '../utils/historyGrouping';
import {
  AUTO_RELOCK_SECONDS,
  HOLD_TO_UNLOCK_MS,
  canInteractWithHistoryDate,
  computeExactHoldFraction,
  hasAnyPastUnlock,
  isPreviousHistoryDate,
  shouldAutoLockTick,
} from '../utils/historyLockHelpers';

function shiftMonth(monthYear: string, delta: number): string {
  const [y, m] = monthYear.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

const HoldProgressRing: React.FC<{ progress: number; size?: number; className?: string }> = ({
  progress,
  size = 20,
  className = 'text-[#B8FF35]',
}) => {
  const strokeWidth = size <= 16 ? 2.2 : 2.6;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, progress));
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className={`-rotate-90 shrink-0 ${className}`}
      aria-hidden="true"
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeOpacity={0.24}
        strokeWidth={strokeWidth}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        style={{ willChange: 'stroke-dashoffset' }}
      />
    </svg>
  );
};

export const HistoryPage: React.FC = () => {
  const { t } = useTranslation();
  const { authLoading, language, profile, activeGrade, attendance, overtime } = useApp();

  const today = getTodayIsoDate();
  const initialMonth = getCurrentMonthYear();
  const [monthYear, setMonthYear] = useState(initialMonth);
  const [expandedMonths, setExpandedMonths] = useState<Record<string, boolean>>({
    [initialMonth]: true,
  });
  const [inspectedDate, setInspectedDate] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetTargetDate, setSheetTargetDate] = useState(today);
  const [isAllPastUnlocked, setIsAllPastUnlocked] = useState(false);
  const [unlockedDates, setUnlockedDates] = useState<Set<string>>(() => new Set());
  const [autoLockSeconds, setAutoLockSeconds] = useState(AUTO_RELOCK_SECONDS);
  const [holdingTarget, setHoldingTarget] = useState<string | null>(null);
  const [holdingDate, setHoldingDate] = useState<string | null>(null);
  const [holdFraction, setHoldFraction] = useState(0);
  const [lockHintPulse, setLockHintPulse] = useState(false);
  const [bannerPromptIndex, setBannerPromptIndex] = useState<0 | 1>(0);

  const holdProgress = Math.round(holdFraction * 100);

  const holdRafRef = useRef<number | null>(null);
  const holdStartAtRef = useRef<number>(0);
  const holdStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const suppressNextClickRef = useRef<boolean>(false);
  const suppressClearTimerRef = useRef<number | null>(null);
  const pulseTimerRef = useRef<number | null>(null);

  const hasAnyUnlock = useMemo(
    () => hasAnyPastUnlock({ isAllPastUnlocked, unlockedDates }),
    [isAllPastUnlocked, unlockedDates]
  );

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

  const payroll = useMemo(() => {
    return calculateMonthlyPayroll({
      monthYear,
      profile,
      grade: activeGrade,
      attendance,
      overtime,
    });
  }, [activeGrade, attendance, monthYear, overtime, profile]);

  const leadingEmptyCells = useMemo(() => {
    if (!days.length) return 0;
    const [y, m, d] = days[0].split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  }, [days]);

  const weekdayHeaders =
    language === 'bn'
      ? ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি']
      : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  // Monthly grouped chronological daily logs (newest month first)
  const monthlyGroups = useMemo(
    () => buildMonthlyGroupedHistory({ attendance, overtime, grade: activeGrade }),
    [activeGrade, attendance, overtime]
  );

  const totalLoggedDaysCount = useMemo(
    () => monthlyGroups.reduce((sum, g) => sum + g.logs.length, 0),
    [monthlyGroups]
  );

  const inspectedSummary = useMemo(() => {
    if (!inspectedDate) return null;
    const att = attendance.find((a) => a.date === inspectedDate);
    const ot = overtime.find((o) => o.date === inspectedDate);
    const breakdown = calculateDailyEarningBreakdown({
      status: att?.status ?? (ot ? 'present' : undefined),
      isHolidayAdjustment: att?.is_holiday_adjustment ?? false,
      grade: activeGrade,
      otEarned: ot?.calculated_amount ?? 0,
    });
    return { date: inspectedDate, att, ot, breakdown };
  }, [activeGrade, attendance, inspectedDate, overtime]);

  const cancelHold = useCallback(() => {
    if (holdRafRef.current !== null) {
      window.cancelAnimationFrame(holdRafRef.current);
      holdRafRef.current = null;
    }
    holdStartPosRef.current = null;
    setHoldingTarget(null);
    setHoldingDate(null);
    setHoldFraction(0);
  }, []);

  const startHold = useCallback(
    (
      params: { targetId: string; mode: 'all' | 'single'; isoDate?: string },
      e: React.PointerEvent
    ) => {
      if (isAllPastUnlocked) return;
      if (params.mode === 'single' && params.isoDate && unlockedDates.has(params.isoDate)) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      cancelHold();
      suppressNextClickRef.current = false;
      if (suppressClearTimerRef.current !== null) {
        window.clearTimeout(suppressClearTimerRef.current);
        suppressClearTimerRef.current = null;
      }
      try {
        window.getSelection()?.removeAllRanges();
      } catch {
        // Ignore selection clear failures
      }

      holdStartAtRef.current = performance.now();
      holdStartPosRef.current = { x: e.clientX, y: e.clientY };
      setHoldingTarget(params.targetId);
      setHoldingDate(params.mode === 'single' && params.isoDate ? params.isoDate : null);
      setHoldFraction(0.02);

      const tick = (now: number) => {
        const elapsed = now - holdStartAtRef.current;
        const fraction = computeExactHoldFraction(elapsed, HOLD_TO_UNLOCK_MS);
        setHoldFraction(fraction);

        if (elapsed >= HOLD_TO_UNLOCK_MS) {
          cancelHold();
          suppressNextClickRef.current = true;
          const scheduleReleaseClear = () => {
            if (suppressClearTimerRef.current !== null) {
              window.clearTimeout(suppressClearTimerRef.current);
            }
            suppressClearTimerRef.current = window.setTimeout(() => {
              suppressNextClickRef.current = false;
              suppressClearTimerRef.current = null;
            }, 220);
          };
          window.addEventListener('pointerup', scheduleReleaseClear, { once: true, capture: true });
          window.addEventListener('pointercancel', scheduleReleaseClear, {
            once: true,
            capture: true,
          });
          setAutoLockSeconds(AUTO_RELOCK_SECONDS);

          if (params.mode === 'all') {
            setIsAllPastUnlocked(true);
            toast.success(t('history.unlockedToast'), { id: 'history-lock-toast', icon: '🔓' });
          } else if (params.isoDate) {
            const targetDate = params.isoDate;
            setUnlockedDates((prev) => {
              const next = new Set(prev);
              next.add(targetDate);
              return next;
            });
            // Immediately open Day Summary confirmation so the unlocked day is unmistakably highlighted and ready to edit
            setInspectedDate(targetDate);
            toast.success(
              t('history.unlockedSingleToast', {
                date: formatDateLocalized(targetDate, language),
              }),
              { id: 'history-lock-toast', icon: '🔓' }
            );
          }

          try {
            if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
              navigator.vibrate(40);
            }
          } catch {
            // Ignore environments blocking vibration API
          }
          return;
        }

        holdRafRef.current = window.requestAnimationFrame(tick);
      };

      holdRafRef.current = window.requestAnimationFrame(tick);
    },
    [cancelHold, isAllPastUnlocked, language, t, unlockedDates]
  );

  const handleHoldPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!holdingTarget || !holdStartPosRef.current) return;
      const dist = Math.hypot(
        e.clientX - holdStartPosRef.current.x,
        e.clientY - holdStartPosRef.current.y
      );
      if (dist > 16) {
        cancelHold();
      }
    },
    [cancelHold, holdingTarget]
  );

  // Prevent mobile browser copy / context popup while holding any lock target
  useEffect(() => {
    if (holdingTarget === null) return;
    const blockPopup = (ev: Event) => {
      ev.preventDefault();
      ev.stopPropagation();
    };
    window.addEventListener('contextmenu', blockPopup, { capture: true, passive: false });
    window.addEventListener('selectstart', blockPopup, { capture: true, passive: false });
    try {
      window.getSelection()?.removeAllRanges();
    } catch {
      // Ignore selection clear failures
    }
    return () => {
      window.removeEventListener('contextmenu', blockPopup, true);
      window.removeEventListener('selectstart', blockPopup, true);
    };
  }, [holdingTarget]);

  // Smoothly cycle the Banner Unlock button's instructional label when idle
  useEffect(() => {
    if (isAllPastUnlocked || holdingTarget !== null) return;
    const intervalId = window.setInterval(() => {
      setBannerPromptIndex((prev) => (prev === 0 ? 1 : 0));
    }, 2600);
    return () => window.clearInterval(intervalId);
  }, [holdingTarget, isAllPastUnlocked]);

  useEffect(() => {
    return () => {
      if (holdRafRef.current !== null) {
        window.cancelAnimationFrame(holdRafRef.current);
      }
      if (pulseTimerRef.current !== null) {
        window.clearTimeout(pulseTimerRef.current);
      }
      if (suppressClearTimerRef.current !== null) {
        window.clearTimeout(suppressClearTimerRef.current);
      }
    };
  }, []);

  // Auto-lock unlocked previous days 10 seconds after exiting inspect/edit views
  useEffect(() => {
    if (!hasAnyUnlock) return;
    if (inspectedDate !== null || sheetOpen) {
      setAutoLockSeconds(AUTO_RELOCK_SECONDS);
      return;
    }

    let secondsLeft = AUTO_RELOCK_SECONDS;
    setAutoLockSeconds(AUTO_RELOCK_SECONDS);

    const timerId = window.setInterval(() => {
      const tick = shouldAutoLockTick({
        hasAnyUnlock: true,
        isEditingOrInspecting: false,
        remainingSeconds: secondsLeft,
      });
      secondsLeft = tick.nextRemainingSeconds;
      setAutoLockSeconds(tick.nextRemainingSeconds);

      if (tick.shouldLockNow) {
        window.clearInterval(timerId);
        setIsAllPastUnlocked(false);
        setUnlockedDates(new Set());
        toast(t('history.autoLockedToast'), { id: 'history-lock-toast', icon: '🔒' });
      }
    }, 1000);

    return () => window.clearInterval(timerId);
  }, [hasAnyUnlock, inspectedDate, sheetOpen, t]);

  const openEditorForDate = (isoDate: string) => {
    setSheetTargetDate(isoDate);
    setSheetOpen(true);
  };

  const handleDayAction = (isoDate: string) => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    if (
      !canInteractWithHistoryDate({
        isoDate,
        todayIsoDate: today,
        isAllPastUnlocked,
        unlockedDates,
      })
    ) {
      setLockHintPulse(true);
      if (pulseTimerRef.current !== null) {
        window.clearTimeout(pulseTimerRef.current);
      }
      pulseTimerRef.current = window.setTimeout(() => setLockHintPulse(false), 750);
      toast(t('history.lockedTapToast'), { id: 'history-lock-toast', icon: '🔒' });
      return;
    }
    setInspectedDate(isoDate);
  };

  const toggleMonthGroup = (targetMonth: string) => {
    setExpandedMonths((prev) => ({
      ...prev,
      [targetMonth]: !prev[targetMonth],
    }));
  };

  const handleShiftMonth = (delta: number) => {
    const nextMonth = shiftMonth(monthYear, delta);
    setMonthYear(nextMonth);
    setInspectedDate(null);
    setExpandedMonths((prev) => ({ ...prev, [nextMonth]: true }));
  };

  const getStatusDotClass = (status?: AttendanceRecord['status']) => {
    if (status === 'present') return 'bg-[#75E900] dark:bg-[#B8FF35]';
    if (status === 'friday_duty') return 'bg-[#FF8A24]';
    if (status === 'holiday_duty') return 'bg-[#090D0A] dark:bg-white';
    if (status === 'absent') return 'bg-[#FF4545]';
    return 'bg-[var(--text-muted)]';
  };

  if (authLoading) {
    return <SkeletonLoader variant="history" />;
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--text-primary)] truncate leading-tight">
              {t('history.title')}
            </h1>
            <InfoHintButton
              title={t('history.guideInfoTitle')}
              body={t('history.guideInfoBody')}
              ariaLabel={t('history.guideInfoTitle')}
            />
          </div>
          <p className="text-xs sm:text-[13px] font-medium text-[var(--text-muted)] mt-0.5 leading-relaxed">
            {t('history.subtitle')}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Link
            to="/leaves"
            className="min-h-[44px] px-3.5 rounded-2xl glossy-subcard text-[var(--text-primary)] text-[13px] sm:text-sm font-extrabold flex items-center gap-1.5 hover:border-[#75E900]/50 active:scale-95 transition-all"
          >
            <CalendarCheck className="w-4 h-4 text-accent-neon shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">{t('history.leaveAppLink')}</span>
          </Link>
          <button
            type="button"
            onClick={() => openEditorForDate(today)}
            className="min-h-[44px] px-4 rounded-2xl liquid-neon-btn text-[13px] sm:text-sm font-extrabold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">{t('history.addLogBtn')}</span>
          </button>
        </div>
      </div>

      {/* Previous Days Lock / Unlock Disclaimer Notice */}
      <section
        className={`relative overflow-hidden rounded-3xl glossy-card p-3.5 sm:p-4 transition-all ${
          hasAnyUnlock
            ? 'border-[#75E900]/55 ring-1 ring-[#75E900]/30'
            : holdingTarget !== null
              ? 'border-[#B8FF35]/70 ring-2 ring-[#B8FF35]/35'
              : lockHintPulse
                ? 'border-[#FF8A24] ring-2 ring-[#FF8A24]/45'
                : 'border-[var(--border-subtle)]'
        }`}
      >
        {holdingTarget !== null && !isAllPastUnlocked && (
          <>
            <div
              className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#75E900]/10 via-[#B8FF35]/18 to-[#CCFF66]/24"
              style={{
                transform: `scaleX(${holdFraction})`,
                transformOrigin: 'left center',
                willChange: 'transform',
              }}
              aria-hidden="true"
            />
            <div
              className="pointer-events-none absolute bottom-0 inset-x-0 h-1.5 rounded-r-full bg-gradient-to-r from-[#75E900] via-[#B8FF35] to-[#CCFF66] shadow-[0_0_16px_rgba(184,255,53,0.85)]"
              style={{
                transform: `scaleX(${holdFraction})`,
                transformOrigin: 'left center',
                willChange: 'transform',
              }}
              aria-hidden="true"
            />
          </>
        )}

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <span
              className={`relative h-10 w-10 rounded-2xl flex items-center justify-center shrink-0 border transition-colors ${
                holdingTarget !== null && !isAllPastUnlocked
                  ? 'bg-[#B8FF35]/15 text-[#75E900] dark:text-[#B8FF35] border-[#B8FF35]/55 shadow-[0_0_14px_rgba(184,255,53,0.3)]'
                  : hasAnyUnlock
                    ? 'bg-[#75E900]/18 dark:bg-[#B8FF35]/18 border-[#75E900]/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.4)]'
                    : 'bg-[#FF8A24]/14 border-[#FF8A24]/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.45)]'
              }`}
            >
              {holdingTarget !== null && !isAllPastUnlocked ? (
                <>
                  <HoldProgressRing
                    progress={holdFraction * 100}
                    size={32}
                    className="text-[#75E900] dark:text-[#B8FF35]"
                  />
                  <EmbossedLockIcon variant="locked" size={14} className="absolute" />
                </>
              ) : hasAnyUnlock ? (
                <EmbossedLockIcon variant="unlocked" size={21} />
              ) : (
                <EmbossedLockIcon variant="locked" size={21} />
              )}
            </span>

            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <p
                  className={`text-xs sm:text-[13px] font-extrabold ${
                    holdingTarget !== null && !isAllPastUnlocked
                      ? 'text-accent-neon'
                      : hasAnyUnlock
                        ? 'text-accent-neon'
                        : 'text-[var(--text-primary)]'
                  }`}
                >
                  {holdingTarget === 'banner'
                    ? t('history.holdingUnlockAll', {
                        pct: formatNumberLocalized(holdProgress, language),
                      })
                    : holdingTarget !== null
                      ? t('history.holdingUnlockSingle', {
                          pct: formatNumberLocalized(holdProgress, language),
                        })
                      : hasAnyUnlock
                        ? inspectedDate !== null || sheetOpen
                          ? t('history.pastUnlockedEditing')
                          : isAllPastUnlocked
                            ? t('history.pastUnlockedAllBadge', {
                                seconds: formatNumberLocalized(autoLockSeconds, language),
                              })
                            : t('history.pastUnlockedSingleBadge', {
                                count: formatNumberLocalized(unlockedDates.size, language),
                                seconds: formatNumberLocalized(autoLockSeconds, language),
                              })
                        : t('history.pastLockedBadge')}
                </p>
              </div>
              <p className="text-[11px] sm:text-xs font-medium text-[var(--text-muted)] leading-relaxed">
                {t('history.lockDisclaimer')}
              </p>
            </div>
          </div>

          <div className="shrink-0 flex flex-wrap sm:flex-nowrap items-center gap-2">
            {hasAnyUnlock && (
              <button
                type="button"
                onClick={() => {
                  cancelHold();
                  setIsAllPastUnlocked(false);
                  setUnlockedDates(new Set());
                }}
                className="hold-unlock-target w-full sm:w-auto min-h-[42px] px-3.5 rounded-2xl glossy-subcard border border-[#75E900]/40 text-xs font-extrabold text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 hover:border-[#75E900] active:scale-95 transition-all"
              >
                <EmbossedLockIcon variant="locked" size={15} />
                <span>{t('history.lockNowBtn')}</span>
              </button>
            )}

            {!isAllPastUnlocked && (
              <button
                type="button"
                draggable={false}
                onDragStart={(e) => e.preventDefault()}
                onPointerDown={(e) => startHold({ targetId: 'banner', mode: 'all' }, e)}
                onPointerMove={handleHoldPointerMove}
                onPointerUp={cancelHold}
                onPointerCancel={cancelHold}
                onPointerLeave={cancelHold}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onClick={(e) => {
                  if (suppressNextClickRef.current) {
                    suppressNextClickRef.current = false;
                    e.preventDefault();
                    return;
                  }
                  toast(t('history.lockedTapToast'), { id: 'history-lock-toast', icon: '🔒' });
                }}
                className={`hold-unlock-target relative overflow-hidden select-none touch-none w-full sm:w-auto sm:min-w-[248px] min-h-[42px] px-4 rounded-2xl bg-[#090D0A] dark:bg-[var(--bg-surface)] border text-xs font-extrabold text-white inline-flex items-center justify-center gap-2 ${
                  holdingTarget === 'banner'
                    ? 'border-[#B8FF35] ring-2 ring-[#B8FF35]/45 scale-[0.985] shadow-[0_0_20px_rgba(184,255,53,0.3)]'
                    : 'border-[#FF8A24]/45 hover:border-[#FF8A24]'
                }`}
              >
                {holdingTarget === 'banner' && (
                  <>
                    <span
                      className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#75E900]/25 via-[#B8FF35]/35 to-[#CCFF66]/45"
                      style={{
                        transform: `scaleX(${holdFraction})`,
                        transformOrigin: 'left center',
                        willChange: 'transform',
                      }}
                      aria-hidden="true"
                    />
                    <span
                      className="pointer-events-none absolute bottom-0 inset-x-0 h-1 rounded-r-full bg-gradient-to-r from-[#75E900] via-[#B8FF35] to-[#CCFF66] shadow-[0_0_12px_rgba(184,255,53,0.9)]"
                      style={{
                        transform: `scaleX(${holdFraction})`,
                        transformOrigin: 'left center',
                        willChange: 'transform',
                      }}
                      aria-hidden="true"
                    />
                  </>
                )}
                {holdingTarget === 'banner' ? (
                  <span className="relative z-10 inline-flex items-center justify-center">
                    <HoldProgressRing
                      progress={holdFraction * 100}
                      size={18}
                      className="text-[#B8FF35]"
                    />
                  </span>
                ) : (
                  <EmbossedLockIcon variant="locked" size={16} className="relative z-10" />
                )}
                <span className="relative z-10 min-w-0 flex items-center justify-center">
                  {holdingTarget === 'banner' ? (
                    <span className="whitespace-nowrap text-[#CCFF66] tabular-nums">
                      {t('history.holdingUnlockAll', {
                        pct: formatNumberLocalized(holdProgress, language),
                      })}
                    </span>
                  ) : holdingTarget !== null ? (
                    <span className="whitespace-nowrap text-[#CCFF66] tabular-nums">
                      {t('history.holdingUnlockSingle', {
                        pct: formatNumberLocalized(holdProgress, language),
                      })}
                    </span>
                  ) : (
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.span
                        key={bannerPromptIndex}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                        className="inline-block whitespace-nowrap"
                      >
                        {bannerPromptIndex === 0
                          ? t('history.holdToUnlockBtn')
                          : t('history.holdToUnlockSingleHint')}
                      </motion.span>
                    </AnimatePresence>
                  )}
                </span>
              </button>
            )}
          </div>
        </div>
      </section>

      <div className="space-y-4 xl:grid xl:grid-cols-12 xl:gap-5 xl:items-start xl:space-y-0">
        <div className="space-y-4 xl:col-span-5">
          {/* Month Navigator & Summary */}
          <section className="rounded-3xl glossy-card p-4">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => handleShiftMonth(-1)}
            aria-label="Previous month"
            className="min-h-[44px] min-w-[44px] rounded-2xl flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] active:scale-95 transition-transform"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <h2 className="text-sm sm:text-base font-extrabold tracking-tight text-[var(--text-primary)]">
            {formatMonthYearLocalized(monthYear, language)}
          </h2>
          <button
            type="button"
            onClick={() => handleShiftMonth(1)}
            aria-label="Next month"
            className="min-h-[44px] min-w-[44px] rounded-2xl flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] active:scale-95 transition-transform"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2 pt-3 border-t border-[var(--border-subtle)] text-center">
          <div>
            <p className="text-xs font-bold text-[var(--text-muted)]">{t('attendance.summaryPresent')}</p>
            <p className="text-lg font-extrabold text-accent-neon tabular-nums">
              {formatNumberLocalized(
                payroll.presentDays + payroll.fridayDutyDays + payroll.holidayDutyDays,
                language
              )}
            </p>
          </div>
          <div>
            <p className="text-xs font-bold text-[var(--text-muted)]">{t('history.monthOtHours')}</p>
            <p className="text-lg font-extrabold text-[#C85A00] dark:text-[#FF8A24] tabular-nums">
              {formatNumberLocalized(payroll.totalOtHours, language, 1)}{' '}
              <span className="text-[11px] font-medium text-[var(--text-muted)]">
                {t('attendance.hoursSuffix')}
              </span>
            </p>
          </div>
          <div>
            <p className="text-xs font-bold text-[var(--text-muted)]">{t('history.monthEarned')}</p>
            <p className="text-lg font-extrabold text-[var(--text-primary)] tabular-nums">
              {formatCurrencyBDT(payroll.netSalary, language)}
            </p>
          </div>
        </div>
      </section>

          {/* Interactive Calendar Grid */}
          <section className="rounded-3xl glossy-card p-4 max-w-xl mx-auto xl:max-w-none w-full">
        <div className="grid grid-cols-7 gap-1.5 mb-2">
          {weekdayHeaders.map((w) => (
            <div key={w} className="text-center text-[11px] font-bold text-[var(--text-muted)] py-1">
              {w}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {Array.from({ length: leadingEmptyCells }).map((_, idx) => (
            <div key={`empty-${idx}`} className="aspect-square w-full" aria-hidden="true" />
          ))}

          {days.map((isoDate) => {
            const dayNum = Number(isoDate.slice(-2));
            const att = monthRecords.attMap.get(isoDate);
            const ot = monthRecords.otMap.get(isoDate);
            const otHours = ot?.hours ?? 0;
            const isIntenseFireOt = otHours > 5;
            const isFireOt = otHours === 5;
            const hasFireOt = isIntenseFireOt || isFireOt;
            const isToday = isoDate === today;
            const isPastDate = isPreviousHistoryDate(isoDate, today);
            const isLockedDay = !canInteractWithHistoryDate({
              isoDate,
              todayIsoDate: today,
              isAllPastUnlocked,
              unlockedDates,
            });
            const isSelected = isoDate === inspectedDate;
            const isHoldingCell = holdingDate === isoDate;

            let cellStyle =
              'bg-[var(--bg-surface-2)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[#75E900]/50';
            let otSubClass = 'text-[var(--text-muted)]';

            if (isIntenseFireOt) {
              cellStyle = 'ot-fire-intense border-[1.5px] ring-1 ring-[#FF4545]/75';
              otSubClass = 'text-[#FFE082] font-black';
            } else if (isFireOt) {
              cellStyle = 'ot-fire-5 border-[1.5px]';
              otSubClass = 'text-[#FFF8DC] font-black';
            } else if (att?.status === 'present') {
              cellStyle =
                'bg-gradient-to-br from-[#CCFF66] via-[#B8FF35] to-[#75E900] border-[#75E900]/50 text-[#090D0A] shadow-[0_6px_14px_rgba(117,233,0,0.3)]';
              otSubClass = 'text-[#090D0A]/85';
            } else if (att?.status === 'absent') {
              cellStyle =
                'bg-gradient-to-br from-[#FF6060] to-[#FF4545] border-[#FF4545]/50 text-white shadow-[0_6px_14px_rgba(255,69,69,0.28)]';
              otSubClass = 'text-white/95';
            } else if (att?.status === 'friday_duty') {
              cellStyle =
                'bg-gradient-to-br from-[#FFA754] to-[#FF8A24] border-[#FF8A24]/50 text-[#090D0A] shadow-[0_6px_14px_rgba(255,138,36,0.28)]';
              otSubClass = 'text-[#090D0A]/85';
            } else if (att?.status === 'holiday_duty') {
              cellStyle =
                'bg-[#090D0A] dark:bg-[#222B24] border-[#B8FF35]/45 text-[#B8FF35] shadow-[0_6px_14px_rgba(0,0,0,0.28)]';
              otSubClass = 'text-white/85';
            } else if (isSelected) {
              cellStyle =
                'bg-[#090D0A] dark:bg-white border-[#090D0A] dark:border-white text-white dark:text-[#090D0A] shadow-md';
              otSubClass = 'opacity-80';
            }

            return (
              <button
                key={isoDate}
                type="button"
                draggable={false}
                onDragStart={(e) => e.preventDefault()}
                onClick={() => handleDayAction(isoDate)}
                onPointerDown={
                  isLockedDay
                    ? (e) => startHold({ targetId: `cal-${isoDate}`, mode: 'single', isoDate }, e)
                    : undefined
                }
                onPointerMove={isLockedDay ? handleHoldPointerMove : undefined}
                onPointerUp={isLockedDay ? cancelHold : undefined}
                onPointerCancel={isLockedDay ? cancelHold : undefined}
                onPointerLeave={isLockedDay ? cancelHold : undefined}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                aria-label={
                  isLockedDay
                    ? `Locked previous day ${isoDate}. Press and hold 2 seconds to unlock`
                    : `Inspect daily log for ${isoDate}`
                }
                className={`hold-unlock-target relative overflow-hidden select-none touch-pan-y aspect-square w-full rounded-xl sm:rounded-2xl border flex flex-col items-center justify-center p-0.5 sm:p-1 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF35] ${cellStyle} ${
                  isHoldingCell
                    ? 'ring-2 ring-[#B8FF35] scale-[1.06] shadow-[0_0_18px_rgba(184,255,53,0.6)]'
                    : isSelected
                      ? 'ring-2 ring-[#090D0A] dark:ring-[#B8FF35] ring-offset-2 ring-offset-[var(--bg-surface)] scale-[1.03]'
                      : isToday
                        ? 'ring-2 ring-[#75E900] dark:ring-[#B8FF35] ring-offset-1 ring-offset-[var(--bg-surface)]'
                        : ''
                }`}
              >
                {isHoldingCell && (
                  <span
                    className="pointer-events-none absolute inset-0 bg-[#090D0A]/25 dark:bg-[#B8FF35]/30"
                    style={{
                      transform: `scaleX(${holdFraction})`,
                      transformOrigin: 'left center',
                      willChange: 'transform',
                    }}
                    aria-hidden="true"
                  />
                )}

                {isPastDate && (
                  <span
                    className="pointer-events-none absolute top-0.5 right-0.5 sm:top-1 sm:right-1 leading-none"
                    aria-hidden="true"
                  >
                    {isHoldingCell ? (
                      <span className="inline-flex items-center justify-center rounded-full bg-[#090D0A]/85 p-0.5 shadow-[0_0_8px_rgba(184,255,53,0.55)]">
                        <HoldProgressRing
                          progress={holdFraction * 100}
                          size={13}
                          className="text-[#B8FF35]"
                        />
                      </span>
                    ) : (
                      <EmbossedLockIcon
                        variant={isLockedDay ? 'locked' : 'unlocked'}
                        size={13}
                        className="w-[11px] h-[11px] sm:w-[13px] sm:h-[13px]"
                      />
                    )}
                  </span>
                )}

                <span className="relative z-10 text-[13px] sm:text-base font-extrabold tracking-tight tabular-nums leading-none">
                  {language === 'bn' ? toBengaliDigits(dayNum) : dayNum}
                </span>

                {isHoldingCell ? (
                  <span className="relative z-10 mt-0.5 inline-flex items-center justify-center rounded-full bg-[#090D0A]/88 px-1 py-0.5 text-[8px] sm:text-[9px] font-black text-[#B8FF35] tabular-nums leading-none shadow-sm">
                    {formatNumberLocalized(holdProgress, language)}%
                  </span>
                ) : (
                  ot &&
                  ot.hours > 0 && (
                    <span
                      className={`relative z-10 mt-0.5 inline-flex items-center justify-center gap-0.5 text-[9px] sm:text-[10px] font-bold tabular-nums leading-none ${otSubClass}`}
                    >
                      {hasFireOt && (
                        <Flame
                          className={`w-2.5 h-2.5 shrink-0 animate-flame-flicker ${
                            isIntenseFireOt ? 'text-[#FFD166]' : 'text-[#FFF3B0]'
                          }`}
                          aria-hidden="true"
                        />
                      )}
                      <span>{language === 'bn' ? toBengaliDigits(ot.hours) : ot.hours}h</span>
                    </span>
                  )
                )}

                {isHoldingCell && (
                  <span
                    className="pointer-events-none absolute bottom-0 inset-x-0 h-1.5 rounded-r-full bg-gradient-to-r from-[#75E900] via-[#B8FF35] to-[#CCFF66] shadow-[0_0_10px_rgba(184,255,53,0.95)]"
                    style={{
                      transform: `scaleX(${holdFraction})`,
                      transformOrigin: 'left center',
                      willChange: 'transform',
                    }}
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
          </section>
        </div>

        {/* Collapsible Month-Grouped Daily Feed */}
        <section className="space-y-3 xl:col-span-7">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-1.5">
            <h2 className="text-sm sm:text-base font-extrabold tracking-tight text-[var(--text-primary)] flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-accent-neon" aria-hidden="true" />
              <span>{t('history.recentFeedTitle')}</span>
            </h2>
            <InfoHintButton
              title={t('history.legendInfoTitle')}
              body={t('history.legendInfoBody')}
              ariaLabel={t('history.legendInfoTitle')}
            />
          </div>
          <span className="text-xs font-semibold text-[var(--text-muted)] tabular-nums">
            {formatNumberLocalized(totalLoggedDaysCount, language)}
          </span>
        </div>

        {monthlyGroups.length === 0 ? (
          <div className="rounded-3xl glossy-card p-5 text-xs text-[var(--text-muted)] text-center">
            {t('attendance.noEntries')}
          </div>
        ) : (
          <div className="space-y-3">
            {monthlyGroups.map((group) => {
              const isCurrentMonth = group.monthYear === initialMonth;
              const isExpanded = Boolean(expandedMonths[group.monthYear]);
              const peakOtHours = group.logs.reduce(
                (max, entry) => Math.max(max, entry.ot?.hours ?? 0),
                0
              );
              const specialDutyDays = group.logs.filter(
                (entry) =>
                  entry.att?.status === 'friday_duty' || entry.att?.status === 'holiday_duty'
              ).length;

              return (
                <div key={group.monthYear} className="space-y-2.5">
                  {/* Collapsible Month Header Card — Current Month Green, Other Months Red */}
                  <button
                    type="button"
                    onClick={() => toggleMonthGroup(group.monthYear)}
                    aria-expanded={isExpanded}
                    className={`w-full rounded-3xl px-4 py-4 active:scale-[0.99] transition-all flex items-center justify-between gap-3 text-left ${
                      isCurrentMonth ? 'glossy-hero' : 'glossy-hero-red'
                    } ${
                      isExpanded
                        ? isCurrentMonth
                          ? 'ring-1 ring-[#B8FF35]/55'
                          : 'ring-1 ring-[#FF4545]/60'
                        : isCurrentMonth
                          ? 'border-[#B8FF35]/28 opacity-95 hover:opacity-100'
                          : 'border-[#FF4545]/30 opacity-95 hover:opacity-100'
                    }`}
                  >
                    <div className="relative z-10 min-w-0 flex-1 space-y-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                            isCurrentMonth
                              ? isExpanded
                                ? 'bg-[#B8FF35] shadow-[0_0_8px_#B8FF35]'
                                : 'bg-[#75E900]'
                              : isExpanded
                                ? 'bg-[#FF4545] shadow-[0_0_8px_#FF4545]'
                                : 'bg-[#FF4545]/85'
                          }`}
                          aria-hidden="true"
                        />
                        <p className="text-sm sm:text-base font-extrabold text-white truncate">
                          {formatMonthYearLocalized(group.monthYear, language)}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold tabular-nums">
                        <span
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 ${
                            isCurrentMonth
                              ? 'border-[#B8FF35]/35 bg-[#B8FF35]/15 text-[#B8FF35]'
                              : 'border-[#FF4545]/45 bg-[#FF4545]/18 text-[#FF7B7B]'
                          }`}
                        >
                          {t('history.daysLogged', {
                            count: formatNumberLocalized(group.logs.length, language),
                          })}
                        </span>

                        <span
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 ${
                            peakOtHours > 5
                              ? 'ot-fire-intense'
                              : peakOtHours === 5
                                ? 'ot-fire-5'
                                : 'border-[#FF8A24]/40 bg-[#FF8A24]/18 text-[#FFA754]'
                          }`}
                        >
                          {peakOtHours >= 5 ? (
                            <Flame
                              className="w-3 h-3 shrink-0 animate-flame-flicker"
                              aria-hidden="true"
                            />
                          ) : (
                            <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                          )}
                          <span>
                            {formatNumberLocalized(group.totalOtHours, language, 1)}{' '}
                            {t('attendance.hoursSuffix')} {t('dashboard.otShort')}
                          </span>
                        </span>

                        {specialDutyDays > 0 && (
                          <span className="inline-flex items-center rounded-lg border border-white/15 bg-white/10 px-2 py-0.5 text-white/90">
                            +{formatNumberLocalized(specialDutyDays, language)} ★
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="relative z-10 flex items-center gap-2.5 shrink-0">
                      <div className="text-right">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-white/65">
                          {t('history.earnedLabel')}
                        </p>
                        <p
                          className={`text-base sm:text-lg font-extrabold tabular-nums ${
                            isCurrentMonth ? 'text-[#B8FF35]' : 'text-[#FF6B6B]'
                          }`}
                        >
                          {formatCurrencyBDT(group.totalEarned, language, 0)}
                        </p>
                      </div>
                      <span
                        className={`flex h-9 w-9 items-center justify-center rounded-2xl transition-all duration-200 ${
                          isCurrentMonth
                            ? isExpanded
                              ? 'bg-[#B8FF35] text-[#090D0A] rotate-180 shadow-[0_0_14px_rgba(184,255,53,0.4)]'
                              : 'bg-white/10 text-[#B8FF35] border border-white/15'
                            : isExpanded
                              ? 'bg-[#FF4545] text-white rotate-180 shadow-[0_0_14px_rgba(255,69,69,0.45)]'
                              : 'bg-white/10 text-[#FF6B6B] border border-[#FF4545]/35'
                        }`}
                      >
                        <ChevronDown className="w-4 h-4" aria-hidden="true" />
                      </span>
                    </div>
                  </button>

                  {/* Collapsible Month Day Cards */}
                  <AnimatePresence initial={false}>
                    {isExpanded && (
                      <motion.div
                        key={`group-body-${group.monthYear}`}
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                        className="overflow-hidden"
                      >
                        <div className="space-y-2.5">
                          {group.logs.map((item) => {
                            const weekday = getWeekdayShort(item.date, language);
                            const dateText = formatDateLocalized(item.date, language);
                            const attStatus = item.att?.status ?? 'present';
                            const logOtHours = item.ot?.hours ?? 0;
                            const logIntenseFire = logOtHours > 5;
                            const logFire = logOtHours === 5;
                            const isPastLog = isPreviousHistoryDate(item.date, today);
                            const isLockedLog = !canInteractWithHistoryDate({
                              isoDate: item.date,
                              todayIsoDate: today,
                              isAllPastUnlocked,
                              unlockedDates,
                            });
                            const isHoldingLog = holdingDate === item.date;

                            return (
                              <button
                                key={item.date}
                                type="button"
                                draggable={false}
                                onDragStart={(e) => e.preventDefault()}
                                onClick={() => handleDayAction(item.date)}
                                onPointerDown={
                                  isLockedLog
                                    ? (e) =>
                                        startHold(
                                          { targetId: `log-${item.date}`, mode: 'single', isoDate: item.date },
                                          e
                                        )
                                    : undefined
                                }
                                onPointerMove={isLockedLog ? handleHoldPointerMove : undefined}
                                onPointerUp={isLockedLog ? cancelHold : undefined}
                                onPointerCancel={isLockedLog ? cancelHold : undefined}
                                onPointerLeave={isLockedLog ? cancelHold : undefined}
                                onContextMenu={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                }}
                                className={`hold-unlock-target relative overflow-hidden select-none touch-pan-y w-full rounded-3xl glossy-card p-4 flex items-center justify-between gap-3 text-left ${
                                  isHoldingLog
                                    ? 'border-[#B8FF35] ring-2 ring-[#B8FF35]/50 shadow-[0_0_20px_rgba(184,255,53,0.22)]'
                                    : isLockedLog
                                      ? 'hover:border-[#FF8A24]/45'
                                      : 'hover:border-[#75E900]/45 active:scale-[0.99]'
                                }`}
                              >
                                {isHoldingLog && (
                                  <span
                                    className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#75E900]/12 via-[#B8FF35]/20 to-[#CCFF66]/28"
                                    style={{
                                      transform: `scaleX(${holdFraction})`,
                                      transformOrigin: 'left center',
                                      willChange: 'transform',
                                    }}
                                    aria-hidden="true"
                                  />
                                )}
                                <div className="relative z-10 min-w-0 space-y-1.5">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <p className="text-sm font-bold text-[var(--text-primary)] truncate">
                                      {weekday} · {dateText}
                                    </p>
                                    {isPastLog && (
                                      <span
                                        className={`inline-flex items-center gap-1 rounded-lg border px-1.5 py-0.5 text-[10px] font-bold shrink-0 ${
                                          isHoldingLog
                                            ? 'border-[#B8FF35]/60 bg-[#B8FF35]/18 text-accent-neon'
                                            : isLockedLog
                                              ? 'border-[#FF8A24]/30 bg-[#FF8A24]/12 text-[#C85A00] dark:text-[#FFA754] shadow-[inset_0_1px_0_rgba(255,255,255,0.4)]'
                                              : 'border-[#75E900]/45 bg-[#75E900]/15 dark:bg-[#B8FF35]/15 text-accent-neon shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]'
                                        }`}
                                        aria-label={isLockedLog ? 'Locked' : 'Unlocked'}
                                      >
                                        {isHoldingLog ? (
                                          <>
                                            <HoldProgressRing
                                              progress={holdFraction * 100}
                                              size={13}
                                              className="text-accent-neon"
                                            />
                                            <span className="tabular-nums">
                                              {formatNumberLocalized(holdProgress, language)}%
                                            </span>
                                          </>
                                        ) : (
                                          <EmbossedLockIcon
                                            variant={isLockedLog ? 'locked' : 'unlocked'}
                                            size={14}
                                          />
                                        )}
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                                    <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-secondary)]">
                                      <span
                                        className={`h-2.5 w-2.5 rounded-full shrink-0 ${getStatusDotClass(attStatus)}`}
                                        aria-hidden="true"
                                      />
                                      <span>{t(`attendance.${attStatus}`)}</span>
                                    </span>

                                    {item.ot && item.ot.hours > 0 && (
                                      <span
                                        className={`inline-flex items-center gap-1 font-bold tabular-nums ${
                                          logIntenseFire
                                            ? 'ot-fire-intense rounded-lg border px-2 py-0.5 text-[11px] font-extrabold'
                                            : logFire
                                              ? 'ot-fire-5 rounded-lg border px-2 py-0.5 text-[11px] font-extrabold'
                                              : 'text-accent-neon'
                                        }`}
                                      >
                                        {logIntenseFire || logFire ? (
                                          <Flame
                                            className="w-3 h-3 shrink-0 animate-flame-flicker"
                                            aria-hidden="true"
                                          />
                                        ) : (
                                          <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                                        )}
                                        <span>
                                          {t('history.otBadge', {
                                            hours: formatNumberLocalized(item.ot.hours, language, 1),
                                          })}
                                        </span>
                                      </span>
                                    )}

                                    {item.att?.note && (
                                      <span className="text-[var(--text-muted)] truncate max-w-[160px]">
                                        · {item.att.note}
                                      </span>
                                    )}
                                  </div>

                                  {item.breakdown.formulaType === 'friday_or_holiday' && (
                                    <p className="text-[11px] font-semibold text-accent-neon tabular-nums">
                                      {t('history.fridayBreakdown', {
                                        base: formatCurrencyBDT(
                                          item.breakdown.baseWageComponent,
                                          language,
                                          2
                                        ),
                                        ot: formatCurrencyBDT(
                                          item.breakdown.otComponent,
                                          language,
                                          2
                                        ),
                                      })}
                                    </p>
                                  )}

                                  {item.breakdown.formulaType === 'holiday_adjustment' && (
                                    <p className="text-[11px] font-semibold text-[#C85A00] dark:text-[#FF8A24] tabular-nums">
                                      {t('history.holidayAdjNote', {
                                        ot: formatCurrencyBDT(
                                          item.breakdown.otComponent,
                                          language,
                                          2
                                        ),
                                      })}
                                    </p>
                                  )}
                                </div>

                                <div className="relative z-10 text-right shrink-0">
                                  <p className="text-[11px] font-medium text-[var(--text-muted)]">
                                    {t('history.earnedLabel')}
                                  </p>
                                  <p className="text-base font-extrabold text-[var(--text-primary)] tabular-nums">
                                    {formatCurrencyBDT(item.breakdown.total, language, 2)}
                                  </p>
                                </div>

                                {isHoldingLog && (
                                  <span
                                    className="pointer-events-none absolute bottom-0 inset-x-0 h-1.5 rounded-r-full bg-gradient-to-r from-[#75E900] via-[#B8FF35] to-[#CCFF66] shadow-[0_0_12px_rgba(184,255,53,0.9)]"
                                    style={{
                                      transform: `scaleX(${holdFraction})`,
                                      transformOrigin: 'left center',
                                      willChange: 'transform',
                                    }}
                                    aria-hidden="true"
                                  />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        )}
        </section>
      </div>

      <NativeAdBanner placement="history" />

      <BottomSheet
        isOpen={Boolean(inspectedSummary)}
        onClose={() => setInspectedDate(null)}
        title={t('history.selectedDaySummary')}
        historyId="history-day-summary"
        historyMeta={inspectedDate ? { date: inspectedDate } : undefined}
        onRestore={(meta) => {
          if (typeof meta?.date === 'string') {
            setInspectedDate(meta.date);
          }
        }}
        subtitle={
          inspectedSummary
            ? `${getWeekdayShort(inspectedSummary.date, language)} · ${formatDateLocalized(
                inspectedSummary.date,
                language
              )}`
            : undefined
        }
      >
        {inspectedSummary && (
          <div className="space-y-4">
            {!inspectedSummary.att && !inspectedSummary.ot ? (
              <p className="text-sm text-[var(--text-muted)]">{t('history.noLogForDay')}</p>
            ) : (
              <div className="rounded-2xl glossy-subcard p-4 space-y-3">
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  {inspectedSummary.att && (
                    <span className="inline-flex items-center gap-2 font-bold text-[var(--text-primary)]">
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${getStatusDotClass(
                          inspectedSummary.att.status
                        )}`}
                        aria-hidden="true"
                      />
                      {t(`attendance.${inspectedSummary.att.status}`)}
                    </span>
                  )}
                  {inspectedSummary.ot && inspectedSummary.ot.hours > 0 && (
                    <span className="inline-flex items-center gap-1 font-bold text-accent-neon tabular-nums">
                      <Clock className="w-4 h-4" aria-hidden="true" />
                      {t('history.otBadge', {
                        hours: formatNumberLocalized(inspectedSummary.ot.hours, language, 1),
                      })}
                    </span>
                  )}
                </div>

                {(inspectedSummary.ot?.snack_bill || inspectedSummary.ot?.night_bill) && (
                  <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)]">
                    {inspectedSummary.ot.snack_bill && (
                      <span className="inline-flex items-center gap-1">
                        <Coffee className="w-3.5 h-3.5 text-accent-neon" aria-hidden="true" />
                        {t('overtimePage.snackBadge')}
                      </span>
                    )}
                    {inspectedSummary.ot.night_bill && (
                      <span className="inline-flex items-center gap-1">
                        <Moon className="w-3.5 h-3.5 text-[#FF8A24]" aria-hidden="true" />
                        {t('overtimePage.nightBadge')}
                      </span>
                    )}
                  </div>
                )}

                {inspectedSummary.att?.note && (
                  <p className="text-xs text-[var(--text-muted)]">{inspectedSummary.att.note}</p>
                )}

                <div className="pt-2.5 border-t border-[var(--border-subtle)] space-y-1.5 text-xs">
                  {inspectedSummary.breakdown.formulaType !== 'absent' && (
                    <>
                      <div className="flex items-center justify-between text-[var(--text-secondary)] tabular-nums">
                        <span>
                          {t('history.baseShareLabel')}
                          {inspectedSummary.breakdown.formulaType === 'friday_or_holiday'
                            ? ' (Basic ÷ 30)'
                            : ''}
                        </span>
                        <span className="font-semibold text-[var(--text-primary)]">
                          {formatCurrencyBDT(
                            inspectedSummary.breakdown.baseWageComponent,
                            language,
                            2
                          )}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[var(--text-secondary)] tabular-nums">
                        <span>{t('history.otShareLabel')}</span>
                        <span className="font-bold text-accent-neon">
                          {formatCurrencyBDT(inspectedSummary.breakdown.otComponent, language, 2)}
                        </span>
                      </div>
                    </>
                  )}
                  <div className="pt-1.5 border-t border-[var(--border-subtle)] flex items-center justify-between">
                    <span className="text-xs font-semibold text-[var(--text-muted)]">
                      {t('history.earnedLabel')}
                    </span>
                    <span className="text-lg font-extrabold text-[var(--text-primary)] tabular-nums">
                      {formatCurrencyBDT(inspectedSummary.breakdown.total, language, 2)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                const target = inspectedSummary.date;
                setInspectedDate(null);
                openEditorForDate(target);
              }}
              className="w-full min-h-[50px] rounded-2xl liquid-neon-btn text-sm font-extrabold"
            >
              {inspectedSummary.att || inspectedSummary.ot
                ? t('history.editDayLog')
                : t('history.tapToLogDay')}
            </button>
          </div>
        )}
      </BottomSheet>

      <DailyLogBottomSheet
        isOpen={sheetOpen}
        onClose={() => setSheetOpen(false)}
        targetDate={sheetTargetDate}
        historyId="history-daily-log"
        onRestore={(meta) => {
          openEditorForDate(typeof meta?.date === 'string' ? meta.date : today);
        }}
      />
    </div>
  );
};
