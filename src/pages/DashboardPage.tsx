import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import { APP_BADGE_COMPACT_BASE, APP_BADGE_TONES } from '../utils/badgeStyles';
import {
  Bell,
  Calculator,
  CalendarCheck,
  CalendarHeart,
  CheckCircle2,
  ChevronRight,
  Clock,
  Flame,
  Moon,
  Plus,
  Scale,
  Timer,
  UserCheck,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { DailyLogBottomSheet } from '../components/DailyLogBottomSheet';
import { DemoAccountBanner } from '../components/DemoAccountBanner';
import { HolidayAdjustmentsModal } from '../components/HolidayAdjustmentsModal';
import { InfoHintButton } from '../components/InfoHintButton';
import { LeaveSummaryHeroCard } from '../components/LeaveSummaryHeroCard';
import { NativeAdBanner } from '../components/NativeAdBanner';
import { NotificationsSheet } from '../components/NotificationsSheet';
import { SkeletonLoader } from '../components/SkeletonLoader';
import { useApp } from '../context/AppContext';
import { fetchMySupportUnreadSummary } from '../services/supportService';
import { SUPPORT_COUNTS_UPDATED_EVENT } from '../utils/supportHelpers';
import {
  DEFAULT_NIGHT_BILL_BDT,
  DEFAULT_SNACK_BILL_BDT,
  calculateLifetimeOtSummary,
  calculateMonthlyPayroll,
  resolveAttendanceBonusBannerState,
  resolveOvertimeEntryBreakdown,
  roundCurrency,
} from '../utils/calculations';
import {
  resolveAllowanceRatesForDate,
  resolveCompensationForDate,
  resolveWeeklyOffDayForDate,
} from '../utils/workplaceSettingsResolver';
import {
  reconcileMonthlyPaySlips,
  scopeRecordsByOwner,
  toFiniteNumberOrNull,
} from '../utils/salaryCore';
import {
  formatCurrencyBDT,
  formatDateLocalized,
  formatNumberLocalized,
  getCurrentMonthYear,
  getRelativeDayLabel,
  getTodayIsoDate,
} from '../utils/dateHelpers';
import {
  classifyDayDuty,
  isGeneralDutyRecord,
  isOvertimeOnlyDutyRecord,
} from '../utils/fridayDutyEngine';
import {
  type AttendanceStripDayStatus,
  buildMonthlyAttendanceStrip,
} from '../utils/calendarLegend';

interface RecentFeedItem {
  id: string;
  type: 'ot' | 'attendance';
  date: string;
  title: string;
  subtitle: string;
  valueLabel: string;
}

export const DashboardPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const {
    isDemoAccount,
    authLoading,
    user,
    language,
    profile,
    activeGrade,
    attendance,
    overtime,
    leaves,
    holidayEvents,
    festivalCompensationInputsByDate,
    leaveRules,
    leaveAdjustments,
    leavePolicy,
    paySlips,
    workplaceSettingsVersions,
    unreadCount,
    holidayCompensationTarget,
    completedHolidayAdjustments,
  } = useApp();

  const today = getTodayIsoDate();
  const currentMonth = getCurrentMonthYear();

  const [dailyLogOpen, setDailyLogOpen] = useState(false);
  const [dailyLogStep, setDailyLogStep] = useState<1 | 2>(1);
  const [dailyLogHasOt, setDailyLogHasOt] = useState<boolean | undefined>(undefined);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [holidayModalOpen, setHolidayModalOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState(today);
  const [profilePromptDismissed, setProfilePromptDismissed] = useState(false);
  const [supportUnreadCount, setSupportUnreadCount] = useState(0);

  useEffect(() => {
    if (isDemoAccount || !user?.id) {
      setSupportUnreadCount(0);
      return;
    }

    let cancelled = false;
    const refreshSupportCount = async () => {
      const summary = await fetchMySupportUnreadSummary({
        userId: user.id,
        isDemo: isDemoAccount,
      });
      if (!cancelled) {
        setSupportUnreadCount(summary.totalUnread);
      }
    };

    void refreshSupportCount();

    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') {
        void refreshSupportCount();
      }
    };
    const intervalId = window.setInterval(refreshIfVisible, 60_000);
    window.addEventListener('focus', refreshIfVisible);
    document.addEventListener('visibilitychange', refreshIfVisible);
    window.addEventListener(SUPPORT_COUNTS_UPDATED_EVENT, refreshSupportCount);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refreshIfVisible);
      document.removeEventListener('visibilitychange', refreshIfVisible);
      window.removeEventListener(SUPPORT_COUNTS_UPDATED_EVENT, refreshSupportCount);
    };
  }, [isDemoAccount, user?.id]);

  const totalNotificationBadgeCount = unreadCount + supportUnreadCount;

  const openDailyLog = (opts: { date?: string; step?: 1 | 2; hasOt?: boolean }) => {
    setSelectedDate(opts.date ?? today);
    setDailyLogStep(opts.step ?? 1);
    setDailyLogHasOt(opts.hasOt);
    setDailyLogOpen(true);
  };

  const activeUserId = user?.id ?? profile.id;

  const payroll = useMemo(() => {
    return calculateMonthlyPayroll({
      monthYear: currentMonth,
      userId: activeUserId,
      profile,
      grade: activeGrade,
      attendance,
      overtime,
      leaves,
      leaveRules,
      holidayEvents,
      paySlips,
      festivalCompensationInputsByDate,
      weeklyOffDay: leavePolicy.weekly_off_day,
      workplaceSettingsVersions,
    });
  }, [activeUserId, currentMonth, profile, activeGrade, attendance, overtime, leaves, leaveRules, holidayEvents, paySlips, festivalCompensationInputsByDate, leavePolicy.weekly_off_day, workplaceSettingsVersions]);

  const presentDays = payroll.presentDays;

  const monthlyAttendanceStrip = useMemo(() => {
    return buildMonthlyAttendanceStrip({
      monthYear: currentMonth,
      todayIso: today,
      userId: activeUserId,
      attendance,
      overtime,
      leaves,
      holidayEvents,
      weeklyOffDay: leavePolicy.weekly_off_day,
      workplaceSettingsVersions,
    });
  }, [
    activeUserId,
    attendance,
    currentMonth,
    holidayEvents,
    leavePolicy.weekly_off_day,
    leaves,
    overtime,
    today,
    workplaceSettingsVersions,
  ]);

  const getStripStatusLabel = (status: AttendanceStripDayStatus): string => {
    if (language === 'bn') {
      switch (status) {
        case 'present':
          return 'উপস্থিত';
        case 'absent':
          return 'অনুপস্থিত';
        case 'leave':
          return 'ছুটি';
        case 'holiday':
          return 'সরকারি/উৎসব ছুটি';
        case 'off':
          return 'সাপ্তাহিক ছুটি';
        case 'future':
          return 'আসন্ন দিন';
        case 'unmarked':
        default:
          return 'অচিহ্নিত';
      }
    }
    switch (status) {
      case 'present':
        return 'Present';
      case 'absent':
        return 'Absent';
      case 'leave':
        return 'Leave';
      case 'holiday':
        return 'Holiday';
      case 'off':
        return 'Weekly off';
      case 'future':
        return 'Upcoming';
      case 'unmarked':
      default:
        return 'Unmarked';
    }
  };

  const rawSnackRate = toFiniteNumberOrNull(profile.snack_bill_rate);
  const snackRate =
    rawSnackRate !== null && rawSnackRate >= 0
      ? rawSnackRate
      : DEFAULT_SNACK_BILL_BDT;

  const rawNightRate = toFiniteNumberOrNull(profile.night_bill_rate);
  const nightRate =
    rawNightRate !== null && rawNightRate >= 0
      ? rawNightRate
      : DEFAULT_NIGHT_BILL_BDT;

  const lifetimeOtSummary = useMemo(() => {
    return calculateLifetimeOtSummary({
      overtime,
      userId: activeUserId,
      hourlyOtRate: payroll.hourlyOtRate,
      snackRate,
      nightRate,
      workplaceSettingsVersions,
      hasGrade: !activeGrade.is_contractual_unverified,
      profile,
      grade: activeGrade,
    });
  }, [activeGrade, activeUserId, nightRate, overtime, payroll.hourlyOtRate, profile, snackRate, workplaceSettingsVersions]);

  const firstName = useMemo(() => {
    const raw = (profile.full_name || '').trim();
    if (!raw) return language === 'bn' ? 'শ্রমিক' : 'Worker';
    const parts = raw.split('/').map((s) => s.trim());
    const chosen = language === 'en' && parts.length > 1 ? parts[1] : parts[0];
    return chosen.split(' ')[0] || chosen;
  }, [language, profile.full_name]);

  const avatarInitial = firstName.charAt(0).toUpperCase();

  // Merge attendance & overtime logs, sort newest-first, keep last 3 entries
  const recentLogs = useMemo<RecentFeedItem[]>(() => {
    const items: RecentFeedItem[] = [];
    const scopedAttendance = scopeRecordsByOwner(attendance, activeUserId);
    const scopedOvertime = scopeRecordsByOwner(overtime, activeUserId);
    const scopedHolidayEvents = scopeRecordsByOwner(holidayEvents, activeUserId);

    for (const ot of scopedOvertime) {
      const matchingAtt = scopedAttendance.find((a) => a.date === ot.date);
      const entryWeeklyOffDay = resolveWeeklyOffDayForDate({
        versions: workplaceSettingsVersions,
        referenceDate: ot.date,
        defaultWeeklyOffDay: leavePolicy.weekly_off_day,
      });
      const entryRates =
        workplaceSettingsVersions.length > 0
          ? resolveAllowanceRatesForDate({
              versions: workplaceSettingsVersions,
              referenceDate: ot.date,
              profileSnackRate: snackRate,
              profileNightRate: nightRate,
              defaultSnackRate: DEFAULT_SNACK_BILL_BDT,
              defaultNightRate: DEFAULT_NIGHT_BILL_BDT,
            })
          : { snackRate, nightRate };
      const isOtOnly = isOvertimeOnlyDutyRecord(ot, matchingAtt, entryWeeklyOffDay);
      const dayInfo = classifyDayDuty({
        date: ot.date,
        attendance: matchingAtt ?? null,
        overtime: ot,
        holidayEvents: scopedHolidayEvents,
        weeklyOffDay: entryWeeklyOffDay,
      });
      const entryComp =
        workplaceSettingsVersions.length > 0
          ? resolveCompensationForDate({
              versions: workplaceSettingsVersions,
              referenceDate: ot.date,
              userId: activeUserId,
              profileFallback: profile,
              gradeFallback: activeGrade,
              defaultSnackRate: DEFAULT_SNACK_BILL_BDT,
              defaultNightRate: DEFAULT_NIGHT_BILL_BDT,
            })
          : null;
      const otResolved = resolveOvertimeEntryBreakdown({
        entry: ot,
        hourlyOtRate: entryComp?.hourlyOtRate ?? payroll.hourlyOtRate,
        snackRate: entryComp?.snackRate ?? entryRates.snackRate,
        nightRate: entryComp?.nightRate ?? entryRates.nightRate,
        mode: 'auto',
        hasGrade: !activeGrade.is_contractual_unverified,
      });
      const dayLabel = getRelativeDayLabel(ot.date, language, today);
      const hrsText = `${formatNumberLocalized(otResolved.payableHours, language, 1)} ${t('attendance.hoursSuffix')}`;
      items.push({
        id: `log-ot-${ot.id}`,
        type: 'ot',
        date: ot.date,
        title: isOtOnly
          ? `${dayLabel}: ${t('fridayDuty.overtimeDutyShort')} · ${hrsText}`
          : dayInfo.isOrdinaryWeekdayOtOnly
            ? `${dayLabel}: ${t('fridayDuty.weekdayOtOnlyShort')} · ${hrsText}`
            : dayInfo.needsReview
              ? `${dayLabel}: ${t('fridayDuty.needsReviewBadge')} · ${hrsText}`
              : `${dayLabel}: ${hrsText} ${t('dashboard.otShort')}`,
        subtitle: isOtOnly
          ? t('fridayDuty.otOnlyZeroBaseNote')
          : t('dashboard.thisMonthOt'),
        valueLabel:
          otResolved.storedAmountProvenance === 'unknown_legacy'
            ? t('dashboard.unverifiedOtBadge')
            : formatCurrencyBDT(otResolved.finalRecognizedOtAmount, language),
      });
    }

    for (const att of scopedAttendance) {
      const dayLabel = getRelativeDayLabel(att.date, language, today);
      const isGen = isGeneralDutyRecord(att);
      items.push({
        id: `log-att-${att.id}`,
        type: 'attendance',
        date: att.date,
        title: isGen
          ? `${dayLabel}: ${t('fridayDuty.generalDutyShort')}`
          : `${dayLabel}: ${t(`attendance.${att.status}`)}`,
        subtitle:
          isGen && att.alternative_holiday_date
            ? t('fridayDuty.linkedPairBadge', {
                workDate: formatDateLocalized(att.date, language),
                holidayDate: formatDateLocalized(att.alternative_holiday_date, language),
              })
            : att.note || t('dashboard.attendanceCard'),
        valueLabel: att.is_holiday_adjustment ? t('dashboard.holidayAdjust') : '',
      });
    }

    return items
      .sort((a, b) => {
        const cmp = b.date.localeCompare(a.date);
        if (cmp !== 0) return cmp;
        return a.type === 'ot' ? -1 : 1;
      })
      .slice(0, 3);
  }, [
    activeGrade,
    activeUserId,
    attendance,
    holidayEvents,
    language,
    leavePolicy.weekly_off_day,
    nightRate,
    overtime,
    payroll.hourlyOtRate,
    profile,
    snackRate,
    t,
    today,
    workplaceSettingsVersions,
  ]);

  const monthSnackPay = payroll.snackAllowance;
  const monthNightPay = payroll.nightAllowance;
  const monthOtTotalTaka = roundCurrency(payroll.otAmount + payroll.snackAndNightAllowances);
  const monthHasUncertainAllowanceFlags = useMemo(() => {
    if (payroll.uncertainOtDates.length === 0) return false;
    const uncertainSet = new Set(payroll.uncertainOtDates);
    return scopeRecordsByOwner(overtime, activeUserId).some(
      (entry) =>
        entry.date.startsWith(currentMonth) &&
        uncertainSet.has(entry.date) &&
        Boolean(entry.snack_bill || entry.night_bill)
    );
  }, [activeUserId, currentMonth, overtime, payroll.uncertainOtDates]);
  const monthOtRateMatches =
    !payroll.hasMixedOtRates &&
    payroll.totalOtHours > 0 &&
    Math.abs(roundCurrency(payroll.hourlyOtRate * payroll.totalOtHours) - payroll.otAmount) <= 0.1;
  const monthEffectiveSnackRate =
    payroll.snackBillCount > 0 ? roundCurrency(monthSnackPay / payroll.snackBillCount) : snackRate;
  const monthSnackRateMatches =
    !payroll.hasMixedSnackRates &&
    payroll.snackBillCount > 0 &&
    Math.abs(roundCurrency(monthEffectiveSnackRate * payroll.snackBillCount) - monthSnackPay) <= 0.01;
  const monthEffectiveNightRate =
    payroll.nightBillCount > 0 ? roundCurrency(monthNightPay / payroll.nightBillCount) : nightRate;
  const monthNightRateMatches =
    !payroll.hasMixedNightRates &&
    payroll.nightBillCount > 0 &&
    Math.abs(roundCurrency(monthEffectiveNightRate * payroll.nightBillCount) - monthNightPay) <= 0.01;
  const effectiveAttendanceBonusConfigured =
    payroll.attendanceBonusConfigured ?? profile.attendance_bonus;
  const lifetimeOtRateMatches =
    !lifetimeOtSummary.hasMixedOtRates &&
    lifetimeOtSummary.totalHours > 0 &&
    Math.abs(
      roundCurrency(lifetimeOtSummary.hourlyOtRate * lifetimeOtSummary.totalHours) -
        lifetimeOtSummary.otPayOnly
    ) <= 0.1;
  const lifetimeEffectiveSnackRate =
    lifetimeOtSummary.snackCount > 0
      ? roundCurrency(lifetimeOtSummary.snackPay / lifetimeOtSummary.snackCount)
      : lifetimeOtSummary.snackRate;
  const lifetimeSnackRateMatches =
    !lifetimeOtSummary.hasMixedSnackRates &&
    lifetimeOtSummary.snackCount > 0 &&
    Math.abs(
      roundCurrency(lifetimeEffectiveSnackRate * lifetimeOtSummary.snackCount) -
        lifetimeOtSummary.snackPay
    ) <= 0.01;
  const lifetimeEffectiveNightRate =
    lifetimeOtSummary.nightCount > 0
      ? roundCurrency(lifetimeOtSummary.nightPay / lifetimeOtSummary.nightCount)
      : lifetimeOtSummary.nightRate;
  const lifetimeNightRateMatches =
    !lifetimeOtSummary.hasMixedNightRates &&
    lifetimeOtSummary.nightCount > 0 &&
    Math.abs(
      roundCurrency(lifetimeEffectiveNightRate * lifetimeOtSummary.nightCount) -
        lifetimeOtSummary.nightPay
    ) <= 0.01;
  const salaryNetAdjustments = roundCurrency(
    payroll.holidayDutyBonus +
      payroll.festivalCompensationConfirmed +
      payroll.attendanceBonusEarned +
      payroll.targetBonus +
      payroll.festivalBonus -
      payroll.absenceDeduction -
      payroll.unpaidLeaveDeduction
  );

  const formatCompactMetric = (value: number, maxDecimals = 2) => {
    const decimals = Number.isInteger(value) ? 0 : maxDecimals === 2 && Number.isInteger(value * 10) ? 1 : maxDecimals;
    return formatNumberLocalized(value, language, decimals);
  };

  const currentMonthSlipState = useMemo(() => {
    const recon = reconcileMonthlyPaySlips(paySlips, activeUserId, {
      yearPrefix: `${currentMonth.slice(0, 4)}-`,
    });
    const isConflict = recon.conflictingMonths.includes(currentMonth);
    const saved = !isConflict ? recon.resolvedByMonth.get(currentMonth) ?? null : null;
    const lockedSlip = saved && saved.locked !== false ? saved : null;
    return { isConflict, lockedSlip };
  }, [activeUserId, currentMonth, paySlips]);

  const lockedCardMetrics = useMemo(() => {
    const slip = currentMonthSlipState.lockedSlip;
    if (!slip) return null;
    const otCombined = roundCurrency((Number(slip.ot_amount) || 0) + (Number(slip.allowances) || 0));
    const adjustments = roundCurrency(
      (Number(slip.attendance_bonus) || 0) +
        (Number(slip.target_bonus) || 0) +
        (Number(slip.festival_bonus) || 0) -
        (Number(slip.deductions) || 0)
    );
    return {
      netSalary: roundCurrency(Number(slip.net_salary) || 0),
      baseSalary: roundCurrency(Number(slip.basic_salary) || 0),
      otCombined,
      adjustments,
    };
  }, [currentMonthSlipState.lockedSlip]);

  const todayAttendance = useMemo(
    () =>
      scopeRecordsByOwner(attendance, activeUserId).find((a) => a.date === today) ?? null,
    [activeUserId, attendance, today]
  );
  const todayOvertime = useMemo(
    () =>
      scopeRecordsByOwner(overtime, activeUserId).find((o) => o.date === today) ?? null,
    [activeUserId, overtime, today]
  );

  const paydayInfo = useMemo(() => {
    const now = new Date();
    const dayOfMonth = now.getDate();
    if (dayOfMonth <= 7) {
      return { isWindow: true, daysLeft: 0 };
    }
    const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const nextSeventh = new Date(now.getFullYear(), now.getMonth() + 1, 7);
    const diffDays = Math.max(
      1,
      Math.ceil((nextSeventh.getTime() - todayMidnight.getTime()) / 86400000)
    );
    return { isWindow: false, daysLeft: diffDays };
  }, []);

  if (authLoading) {
    return <SkeletonLoader variant="dashboard" />;
  }

  return (
    <div className="space-y-4">
      {/* 1. Top Header */}
      <header className="flex items-center justify-between gap-3 safe-pt lg:pt-1 px-0.5">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to="/profile"
            className="app-press h-11 w-11 rounded-chip bg-[#0C0E12] dark:bg-[#B8FF35] text-[#B8FF35] dark:text-[#0C0E12] font-bold text-base flex items-center justify-center shrink-0"
            aria-label={t('nav.profile')}
          >
            {avatarInitial}
          </Link>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)] truncate leading-tight">
              {t('dashboard.hiName', { name: firstName })}
            </h1>
            <p
              className={`text-xs sm:text-[13px] truncate ${
                isDemoAccount
                  ? 'font-bold text-[#B84E00] dark:text-[#FFA754]'
                  : 'font-medium text-[var(--text-muted)]'
              }`}
            >
              {isDemoAccount ? t('demo.dashboardSubtitle') : t('dashboard.welcomeBack')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setNotificationsOpen(true)}
            aria-label={t('dashboard.notificationsTitle')}
            className="app-press relative min-h-[44px] min-w-[44px] rounded-control border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] shadow-[inset_0_1px_0_var(--specular-top),inset_0_-1px_0_rgba(10,12,18,0.06)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),inset_0_-1px_0_rgba(0,0,0,0.3)] flex items-center justify-center text-[var(--text-primary)]"
          >
            <Bell className="w-5 h-5 text-accent-neon" aria-hidden="true" />
            {totalNotificationBadgeCount > 0 && (
              <span
                className="absolute -top-1 -right-1 inline-flex min-w-[20px] h-[20px] items-center justify-center rounded-full bg-[#FF4545] px-1 text-[10px] font-bold text-white tabular-nums ring-2 ring-[var(--bg-surface)]"
                aria-label={
                  language === 'bn'
                    ? `${formatNumberLocalized(totalNotificationBadgeCount, language)}টি নতুন বিজ্ঞপ্তি`
                    : `${totalNotificationBadgeCount} unread notifications`
                }
              >
                {totalNotificationBadgeCount > 9
                  ? '9+'
                  : formatNumberLocalized(totalNotificationBadgeCount, language)}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Hero Card: 7-Category Color-Coded Leave Indicators, Today Status & Payday Countdown */}
      <LeaveSummaryHeroCard
        userId={activeUserId}
        today={today}
        language={language}
        profile={profile}
        attendance={attendance}
        overtime={overtime}
        leaves={leaves}
        holidayEvents={holidayEvents}
        leaveRules={leaveRules}
        leaveAdjustments={leaveAdjustments}
        leavePolicy={leavePolicy}
        paySlips={paySlips}
        workplaceSettingsVersions={workplaceSettingsVersions}
        todayAttendance={todayAttendance}
        todayOvertime={todayOvertime}
        paydayInfo={paydayInfo}
        onOpenDailyLog={() => openDailyLog({ date: today, step: 1 })}
      />

      {isDemoAccount && <DemoAccountBanner variant="card" />}

      {!profile.worker_id?.trim() && !profilePromptDismissed && (
        <section
          aria-label={t('profile.incompleteBannerTitle')}
          className="rounded-card border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--card-shadow)] px-4 py-3 flex items-center justify-between gap-2.5"
        >
          <Link to="/profile" className="flex items-center gap-2.5 min-w-0 flex-1">
            <span className="h-9 w-9 rounded-chip bg-[#7CE600] dark:bg-[#B8FF35] text-[#0C0E12] flex items-center justify-center shrink-0">
              <UserCheck className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold text-[var(--text-primary)] truncate">
                {t('profile.incompleteBannerTitle')}
              </p>
              <p className="text-[11px] text-[var(--text-secondary)] truncate">
                {t('profile.incompleteBannerDesc')}
              </p>
            </div>
          </Link>
          <div className="flex items-center gap-1 shrink-0">
            <Link
              to="/profile"
              className="btn-sm inline-flex items-center gap-1 liquid-neon-btn px-3 py-1.5 whitespace-nowrap"
            >
              <span>{t('profile.completeProfileBtn')}</span>
              <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={() => setProfilePromptDismissed(true)}
              aria-label={t('common.close')}
              className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-control text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </section>
      )}

      {/* 2. Live Summary Cards (Compact 2x2 Grid on Mobile matching original height) */}
      <section
        className="grid grid-cols-2 lg:grid-cols-4 gap-3 items-stretch"
        aria-label="Live summary"
      >
        {/* Card 1: Neon Highlight — This Month OT */}
        <motion.button
          type="button"
          onClick={() => navigate('/history')}
          className="app-kpi-card h-full flex flex-col justify-between rounded-card border border-[var(--border-subtle)] p-3 sm:p-3.5 text-left hover:border-[var(--border-strong)]"
        >
          <div className="w-full min-w-0">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] sm:text-xs font-medium text-[var(--text-secondary)] leading-tight">
                {t('dashboard.thisMonthOt')}
              </span>
              <span className="app-icon-gloss h-7 w-7 rounded-chip bg-gradient-to-b from-[#9CF229] to-[#6EDB00] dark:from-[#C7FF59] dark:to-[#A8F21D] text-[#0C0E12] flex items-center justify-center shrink-0">
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
            </div>

            <div className="mt-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-1.5">
              <div className="shrink-0 leading-none flex items-baseline gap-1 sm:block">
                <p className="text-[21px] sm:text-[24px] font-bold text-[var(--text-primary)] tabular-nums tracking-tight">
                  {formatCompactMetric(payroll.totalOtHours, 1)}
                </p>
                <p className="sm:mt-0.5 text-[11px] sm:text-xs font-medium text-[var(--text-secondary)]">
                  {t('attendance.hoursSuffix')}
                </p>
              </div>

              {/* Clean breakdown rows with full width on narrow mobile and right-aligned on sm+ */}
              <div className="w-full sm:w-auto min-w-0 flex flex-col items-stretch sm:items-end gap-1.5 sm:gap-1 text-[9px] sm:text-[10px] leading-none tabular-nums">
                <div className="flex items-center justify-between sm:justify-end gap-1.5 whitespace-nowrap">
                  <span className={`${APP_BADGE_COMPACT_BASE} text-[8px] sm:text-[8.5px] ${APP_BADGE_TONES.verified}`}>
                    {t('dashboard.otTag')}
                  </span>
                  <span className="font-medium text-[var(--text-secondary)]">
                    {monthOtRateMatches && (
                      <>
                        {formatCompactMetric(payroll.hourlyOtRate, 2)}×
                        {formatCompactMetric(payroll.totalOtHours, 1)}=
                      </>
                    )}
                    <span className="font-bold text-[var(--text-primary)]">
                      {formatCurrencyBDT(payroll.otAmount, language)}
                    </span>
                  </span>
                </div>

                {payroll.snackBillCount > 0 && (
                  <div className="flex items-center justify-between sm:justify-end gap-1.5 whitespace-nowrap">
                    <span className={`${APP_BADGE_COMPACT_BASE} text-[8px] sm:text-[8.5px] ${APP_BADGE_TONES.neutral}`}>
                      {t('dashboard.snackTag')}
                    </span>
                    <span className="font-medium text-[var(--text-secondary)]">
                      {monthSnackRateMatches ? (
                        <>
                          {formatCompactMetric(monthEffectiveSnackRate, 2)}×
                          {formatNumberLocalized(payroll.snackBillCount, language)}=
                        </>
                      ) : (
                        <>×{formatNumberLocalized(payroll.snackBillCount, language)}=</>
                      )}
                      <span className="font-bold text-[var(--text-primary)]">
                        {formatCurrencyBDT(monthSnackPay, language)}
                      </span>
                    </span>
                  </div>
                )}

                {payroll.nightBillCount > 0 && (
                  <div className="flex items-center justify-between sm:justify-end gap-1.5 whitespace-nowrap">
                    <span className={`${APP_BADGE_COMPACT_BASE} text-[8px] sm:text-[8.5px] ${APP_BADGE_TONES.caution}`}>
                      {t('dashboard.nightTag')}
                    </span>
                    <span className="font-medium text-[var(--text-secondary)]">
                      {monthNightRateMatches ? (
                        <>
                          {formatCompactMetric(monthEffectiveNightRate, 2)}×
                          {formatNumberLocalized(payroll.nightBillCount, language)}=
                        </>
                      ) : (
                        <>×{formatNumberLocalized(payroll.nightBillCount, language)}=</>
                      )}
                      <span className="font-bold text-[#B84E00] dark:text-[#FFB703]">
                        {formatCurrencyBDT(monthNightPay, language)}
                      </span>
                    </span>
                  </div>
                )}

                {payroll.snackBillCount === 0 &&
                  payroll.nightBillCount === 0 &&
                  !monthHasUncertainAllowanceFlags && (
                    <p className="text-[8.5px] sm:text-[9.5px] font-medium text-[var(--text-muted)]">
                      {t('dashboard.noSnackNightYet')}
                    </p>
                  )}
              </div>
            </div>
          </div>

          <div className="mt-2 pt-1.5 border-t border-[var(--border-subtle)] w-full space-y-0.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[8.5px] sm:text-[10px] font-bold tracking-tight text-[var(--text-secondary)] leading-tight">
                {t('dashboard.totalOtCombinedLabel')}
              </span>
              <span className="text-[11px] sm:text-xs font-bold text-accent-neon tabular-nums shrink-0">
                {formatCurrencyBDT(monthOtTotalTaka, language)}
              </span>
            </div>
            {payroll.uncertainOtDates.length > 0 && (
              <p className="text-[8px] sm:text-[9px] font-semibold text-[#C85A00] dark:text-[#FDBA74] tabular-nums leading-tight">
                {t('dashboard.uncertainOtHint', {
                  count: formatNumberLocalized(payroll.uncertainOtDates.length, language),
                })}
              </p>
            )}
          </div>
        </motion.button>

        {/* Card 2: Attendance & Bonus Eligibility / Missed Indicator */}
        <motion.button
          type="button"
          onClick={() => navigate('/history')}
          className="app-kpi-card h-full flex flex-col justify-between rounded-card p-3.5 text-left border border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
        >
          <div className="w-full min-w-0">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] sm:text-xs font-medium text-[var(--text-secondary)] leading-tight">
                {t('dashboard.attendanceCard')}
              </span>
              <span
                className={`app-icon-gloss h-7 w-7 rounded-chip flex items-center justify-center shrink-0 ${
                  payroll.absentDays > 0
                    ? 'bg-gradient-to-b from-[#FF6166] to-[#DC2626] text-white'
                    : 'bg-gradient-to-b from-[#22C55E] to-[#15803D] text-white'
                }`}
              >
                <CalendarCheck className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
            </div>

            <p className="mt-2 text-[20px] sm:text-[24px] font-bold text-[var(--text-primary)] tabular-nums leading-none tracking-tight">
              {t('dashboard.daysOutOf26', {
                present: formatNumberLocalized(presentDays, language),
              })}
            </p>

            {/* Day-by-day attendance indicator strip matching the current month's exact day count */}
            <div className="mt-2.5 w-full pb-1.5">
              <div className="mb-1 flex items-center justify-between gap-1 text-[9px] sm:text-[9.5px] font-semibold text-[var(--text-secondary)] tabular-nums leading-none">
                <span>
                  {language === 'bn'
                    ? `${formatNumberLocalized(monthlyAttendanceStrip.length, language)} দিনের চিত্র`
                    : `${monthlyAttendanceStrip.length}-day log`}
                </span>
                {payroll.absentDays > 0 ? (
                  <span className="font-bold text-[#DC2626] dark:text-[#F87171]">
                    {language === 'bn'
                      ? `${formatNumberLocalized(payroll.absentDays, language)} অনু.`
                      : `${payroll.absentDays} abs`}
                  </span>
                ) : (
                  <span className="font-bold text-[#15803D] dark:text-[#4ADE80]">
                    {language === 'bn' ? '০ অনু.' : '0 abs'}
                  </span>
                )}
              </div>

              <div
                role="img"
                data-testid="attendance-month-strip"
                aria-label={
                  language === 'bn'
                    ? `চলতি মাসের ${formatNumberLocalized(monthlyAttendanceStrip.length, language)} দিনের হাজিরা সূচক: ${formatNumberLocalized(presentDays, language)} দিন উপস্থিত, ${formatNumberLocalized(payroll.absentDays, language)} দিন অনুপস্থিত`
                    : `Current month ${monthlyAttendanceStrip.length}-day attendance indicator: ${presentDays} present, ${payroll.absentDays} absent`
                }
                className="flex w-full items-center gap-[1px] min-[400px]:gap-[1.5px] sm:gap-[2px]"
              >
                {monthlyAttendanceStrip.map((item) => {
                  const barClass =
                    item.status === 'present'
                      ? 'bg-[#16A34A] dark:bg-[#22C55E]'
                      : item.status === 'absent'
                        ? 'bg-[#DC2626] dark:bg-[#E5484D]'
                        : item.status === 'leave'
                          ? 'bg-[#0EA5E9] dark:bg-[#38BDF8]'
                          : item.status === 'holiday'
                            ? 'bg-[#F59E0B] dark:bg-[#FBBF24]'
                            : item.status === 'off'
                              ? 'bg-[#94A3B8]/50 dark:bg-[#64748B]/50'
                              : item.status === 'unmarked'
                                ? 'bg-[var(--text-muted)]/30'
                                : 'bg-[var(--border-subtle)] dark:bg-white/10';
                  return (
                    <span
                      key={item.date}
                      data-day-status={item.status}
                      data-today={item.isToday ? 'true' : undefined}
                      title={`${formatDateLocalized(item.date, language)} · ${getStripStatusLabel(item.status)}`}
                      className="relative flex min-w-0 flex-1 flex-col items-center"
                    >
                      <span
                        className={`h-3 sm:h-3.5 w-full rounded-[1.5px] transition-colors ${barClass}`}
                      />
                      {item.isToday && (
                        <span
                          aria-hidden="true"
                          className="absolute -bottom-[5px] h-[3px] w-[3px] rounded-full bg-[#0C0E12] dark:bg-[#B8FF35]"
                        />
                      )}
                    </span>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="mt-2 w-full">
            {(() => {
              const bannerState = resolveAttendanceBonusBannerState({
                absentDays: payroll.absentDays,
                attendanceBonusEligible: payroll.attendanceBonusEligible,
              });
              if (bannerState === 'missed') {
                return (
                  <div
                    data-testid="attendance-bonus-banner"
                    data-banner-state="missed"
                    className="rounded-chip bg-[#DC2626] text-white dark:bg-[#E5484D] dark:text-white px-2 py-1.5 flex items-center gap-1.5"
                  >
                    <XCircle className="w-3.5 h-3.5 shrink-0 text-white" aria-hidden="true" />
                    <div className="min-w-0 leading-tight">
                      <p className="text-[9.5px] sm:text-[10.5px] font-bold">
                        {t('dashboard.bonusMissedTitle')}
                      </p>
                      <p className="text-[8.5px] sm:text-[9.5px] font-semibold text-white/90 tabular-nums">
                        {effectiveAttendanceBonusConfigured > 0
                          ? t('dashboard.bonusMissedDesc', {
                              days: formatNumberLocalized(payroll.absentDays, language),
                              amount: formatCurrencyBDT(effectiveAttendanceBonusConfigured, language),
                            })
                          : t('dashboard.absentDaysCountLabel', {
                              days: formatNumberLocalized(payroll.absentDays, language),
                            })}
                      </p>
                    </div>
                  </div>
                );
              }
              if (bannerState === 'eligible') {
                return (
                  <div
                    data-testid="attendance-bonus-banner"
                    data-banner-state="eligible"
                    className="rounded-chip bg-[#15803D] text-white dark:bg-[#B8FF35] dark:text-[#0C0E12] px-2 py-1.5 flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-white dark:text-[#0C0E12]" aria-hidden="true" />
                    <div className="min-w-0 leading-tight">
                      <p className="text-[9.5px] sm:text-[10.5px] font-bold">
                        {t('dashboard.bonusWillGetTitle')}
                      </p>
                      <p className="text-[8.5px] sm:text-[9.5px] font-semibold opacity-90 tabular-nums">
                        {effectiveAttendanceBonusConfigured > 0
                          ? t('dashboard.bonusWillGetDesc', {
                              amount: formatCurrencyBDT(payroll.attendanceBonusEarned, language),
                            })
                          : t('dashboard.zeroAbsentContinuous')}
                      </p>
                    </div>
                  </div>
                );
              }
              return (
                <div
                  data-testid="attendance-bonus-banner"
                  data-banner-state="in_progress"
                  className="rounded-chip bg-[#F59E0B] text-[#0C0E12] px-2 py-1.5 flex items-center gap-1.5"
                >
                  <Timer className="w-3.5 h-3.5 shrink-0 text-[#0C0E12]" aria-hidden="true" />
                  <div className="min-w-0 leading-tight">
                    <p className="text-[9.5px] sm:text-[10.5px] font-bold">
                      {effectiveAttendanceBonusConfigured > 0
                        ? t('dashboard.bonusProgressTitle')
                        : t('dashboard.zeroAbsentContinuous')}
                    </p>
                    <p className="text-[8.5px] sm:text-[9.5px] font-semibold text-[#0C0E12]/85 tabular-nums">
                      {effectiveAttendanceBonusConfigured > 0
                        ? t('dashboard.bonusProgressDesc', {
                            present: formatNumberLocalized(presentDays, language),
                            target: formatNumberLocalized(
                              payroll.attendanceBonusMinPresentDays,
                              language
                            ),
                          })
                        : t('dashboard.zeroAbsentContinuous')}
                    </p>
                  </div>
                </div>
              );
            })()}
          </div>
        </motion.button>

        {/* Card 3: Vibrant Orange Accent — Est. Salary */}
        <motion.button
          type="button"
          onClick={() => navigate('/payslip')}
          className="app-kpi-card h-full flex flex-col justify-between rounded-card border border-[var(--border-subtle)] p-3.5 text-left hover:border-[var(--border-strong)]"
        >
          <div className="w-full min-w-0">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] sm:text-xs font-medium text-[var(--text-secondary)] leading-tight">
                {currentMonthSlipState.isConflict
                  ? t('dashboard.conflictSlipCard')
                  : lockedCardMetrics
                    ? t('dashboard.lockedSlipCard')
                    : t('dashboard.estSalaryCard')}
              </span>
              <span className="app-icon-gloss h-7 w-7 rounded-chip bg-gradient-to-b from-[#FFA44E] to-[#EE6F0E] text-[#0C0E12] flex items-center justify-center shrink-0">
                <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
            </div>

            {currentMonthSlipState.isConflict ? (
              <div className="mt-2">
                <p className="text-[20px] sm:text-[24px] font-bold text-[#C81E1E] dark:text-[#FF7B7B] tabular-nums leading-none tracking-tight">
                  —
                </p>
              </div>
            ) : (
              <div className="mt-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
                <p className="text-[20px] sm:text-[24px] font-bold text-[var(--text-primary)] tabular-nums leading-none tracking-tight shrink-0">
                  {formatCurrencyBDT(
                    lockedCardMetrics ? lockedCardMetrics.netSalary : payroll.netSalary,
                    language
                  )}
                </p>

                <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-1 sm:flex-col sm:items-end sm:gap-1 text-[8.5px] sm:text-[10px] leading-none tabular-nums">
                  <div className="flex items-center gap-1 whitespace-nowrap">
                    <span className={`${APP_BADGE_COMPACT_BASE} text-[7.5px] sm:text-[8.5px] ${APP_BADGE_TONES.caution}`}>
                      {t('dashboard.salaryBasePart')}
                    </span>
                    <span className="font-bold text-[var(--text-primary)]">
                      {formatCurrencyBDT(
                        lockedCardMetrics ? lockedCardMetrics.baseSalary : payroll.grossBaseSalary,
                        language
                      )}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 whitespace-nowrap">
                    <span className={`${APP_BADGE_COMPACT_BASE} text-[7.5px] sm:text-[8.5px] ${APP_BADGE_TONES.verified}`}>
                      {t('dashboard.salaryOtBillsPart')}
                    </span>
                    <span className="font-bold text-[var(--text-primary)]">
                      +{formatCurrencyBDT(
                        lockedCardMetrics ? lockedCardMetrics.otCombined : monthOtTotalTaka,
                        language
                      )}
                    </span>
                  </div>

                  {(() => {
                    const adj = lockedCardMetrics
                      ? lockedCardMetrics.adjustments
                      : salaryNetAdjustments;
                    return (
                      <div className="flex items-center gap-1 whitespace-nowrap">
                        <span
                          className={`${APP_BADGE_COMPACT_BASE} text-[7.5px] sm:text-[8.5px] ${
                            adj < 0 ? APP_BADGE_TONES.danger : APP_BADGE_TONES.neutral
                          }`}
                        >
                          {t('dashboard.salaryBonusPart')}
                        </span>
                        <span
                          className={`font-bold ${
                            adj < 0
                              ? 'text-[#D91E18] dark:text-[#FF7B7B]'
                              : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {adj < 0
                            ? `-${formatCurrencyBDT(Math.abs(adj), language)}`
                            : `+${formatCurrencyBDT(adj, language)}`}
                        </span>
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}
          </div>

          <p className="mt-2 pt-1.5 border-t border-[var(--border-subtle)] w-full text-[8.5px] sm:text-[10px] font-bold text-[#C85A00] dark:text-[#FF8A24] leading-tight">
            {currentMonthSlipState.isConflict
              ? t('dashboard.conflictSlipHint')
              : lockedCardMetrics
                ? t('dashboard.lockedSlipHint')
                : t('dashboard.salaryNetHint')}
            {!currentMonthSlipState.isConflict && !lockedCardMetrics && (payroll.targetBonusUnverifiedAmount ?? 0) > 0 && (
              <span className="block mt-0.5 text-[8px] sm:text-[9px] font-semibold text-[var(--text-muted)] tabular-nums">
                {t('dashboard.targetBonusUnverifiedHint', {
                  amount: formatCurrencyBDT(payroll.targetBonusUnverifiedAmount ?? 0, language, 0),
                })}
              </span>
            )}
            {!currentMonthSlipState.isConflict && !lockedCardMetrics && payroll.uncertainOtDates.length > 0 && (
              <span className="block mt-0.5 text-[8px] sm:text-[9px] font-semibold text-[#C85A00] dark:text-[#FDBA74] tabular-nums">
                {t('dashboard.uncertainOtHint', {
                  count: formatNumberLocalized(payroll.uncertainOtDates.length, language),
                })}
              </span>
            )}
            {!currentMonthSlipState.isConflict && !lockedCardMetrics && payroll.festivalCompensationPendingDays > 0 && (
              <span className="block mt-0.5 text-[8px] sm:text-[9px] font-semibold text-[#C85A00] dark:text-[#FDBA74] tabular-nums">
                {t('dashboard.festivalCompPendingHint', {
                  days: formatNumberLocalized(payroll.festivalCompensationPendingDays, language),
                })}
              </span>
            )}
          </p>
        </motion.button>

        {/* Card 4: Lifetime OT */}
        <motion.button
          type="button"
          onClick={() => navigate('/history')}
          className="app-kpi-card h-full flex flex-col justify-between rounded-card border border-[var(--border-subtle)] p-3 sm:p-3.5 text-left hover:border-[var(--border-strong)]"
        >
          <div className="w-full min-w-0">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] sm:text-xs font-medium text-[var(--text-secondary)] leading-tight">
                {t('dashboard.lifetimeOt')}
              </span>
              <span className="app-icon-gloss h-7 w-7 rounded-chip ot-fire-badge text-white flex items-center justify-center shrink-0">
                <Flame
                  className="w-3.5 h-3.5"
                  aria-hidden="true"
                />
              </span>
            </div>

            <div className="mt-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-1.5">
              <div className="shrink-0 leading-none flex items-baseline gap-1 sm:block">
                <p className="text-[21px] sm:text-[24px] font-bold text-[var(--text-primary)] tabular-nums tracking-tight">
                  {formatCompactMetric(lifetimeOtSummary.totalHours, 1)}
                </p>
                <p className="sm:mt-0.5 text-[11px] sm:text-xs font-medium text-[var(--text-secondary)]">
                  {t('attendance.hoursSuffix')}
                </p>
              </div>

              {/* Clean breakdown rows with full width on narrow mobile and right-aligned on sm+ */}
              <div className="w-full sm:w-auto min-w-0 flex flex-col items-stretch sm:items-end gap-1.5 sm:gap-1 text-[9px] sm:text-[10px] leading-none tabular-nums">
                <div className="flex items-center justify-between sm:justify-end gap-1.5 whitespace-nowrap">
                  <span className={`${APP_BADGE_COMPACT_BASE} text-[8px] sm:text-[8.5px] ${APP_BADGE_TONES.verified}`}>
                    {t('dashboard.otTag')}
                  </span>
                  <span className="font-medium text-[var(--text-secondary)]">
                    {lifetimeOtRateMatches && (
                      <>
                        {formatCompactMetric(lifetimeOtSummary.hourlyOtRate, 2)}×
                        {formatCompactMetric(lifetimeOtSummary.totalHours, 1)}=
                      </>
                    )}
                    <span className="font-bold text-[var(--text-primary)]">
                      {formatCurrencyBDT(lifetimeOtSummary.otPayOnly, language)}
                    </span>
                  </span>
                </div>

                {lifetimeOtSummary.snackCount > 0 && (
                  <div className="flex items-center justify-between sm:justify-end gap-1.5 whitespace-nowrap">
                    <span className={`${APP_BADGE_COMPACT_BASE} text-[8px] sm:text-[8.5px] ${APP_BADGE_TONES.neutral}`}>
                      {t('dashboard.snackTag')}
                    </span>
                    <span className="font-medium text-[var(--text-secondary)]">
                      {lifetimeSnackRateMatches ? (
                        <>
                          {formatCompactMetric(lifetimeEffectiveSnackRate, 2)}×
                          {formatNumberLocalized(lifetimeOtSummary.snackCount, language)}=
                        </>
                      ) : (
                        <>×{formatNumberLocalized(lifetimeOtSummary.snackCount, language)}=</>
                      )}
                      <span className="font-bold text-[var(--text-primary)]">
                        {formatCurrencyBDT(lifetimeOtSummary.snackPay, language)}
                      </span>
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between sm:justify-end gap-1.5 whitespace-nowrap">
                  <span
                    className={`gap-0.5 ${APP_BADGE_COMPACT_BASE} text-[8px] sm:text-[8.5px] ${
                      lifetimeOtSummary.nightCount > 0
                        ? APP_BADGE_TONES.caution
                        : APP_BADGE_TONES.neutral
                    }`}
                  >
                    <Moon className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                    <span>
                      {t('dashboard.nightCountTag', {
                        count: formatNumberLocalized(lifetimeOtSummary.nightCount, language),
                      })}
                    </span>
                  </span>
                  <span className="font-medium text-[var(--text-secondary)]">
                    {lifetimeOtSummary.nightCount > 0 ? (
                      <>
                        {lifetimeNightRateMatches ? (
                          <>
                            {formatCompactMetric(lifetimeEffectiveNightRate, 2)}×
                            {formatNumberLocalized(lifetimeOtSummary.nightCount, language)}=
                          </>
                        ) : (
                          <>×{formatNumberLocalized(lifetimeOtSummary.nightCount, language)}=</>
                        )}
                        <span className="font-bold text-[#B84E00] dark:text-[#FFB703]">
                          {formatCurrencyBDT(lifetimeOtSummary.nightPay, language)}
                        </span>
                      </>
                    ) : (
                      <span className="font-bold text-[var(--text-muted)]">
                        {formatCurrencyBDT(0, language)}
                      </span>
                    )}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-2 pt-1.5 border-t border-[var(--border-subtle)] w-full space-y-0.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[8.5px] sm:text-[10px] font-semibold tracking-tight text-[var(--text-secondary)] leading-tight">
                {t('dashboard.totalOtCombinedLabel')}
              </span>
              <span className="text-[11px] sm:text-xs font-bold text-[var(--text-primary)] tabular-nums shrink-0">
                {formatCurrencyBDT(lifetimeOtSummary.totalCombinedPay, language)}
              </span>
            </div>
            {lifetimeOtSummary.uncertainOtDates.length > 0 && (
              <p className="text-[8px] sm:text-[9px] font-semibold text-[#C85A00] dark:text-[#FDBA74] tabular-nums leading-tight">
                {t('dashboard.uncertainOtHint', {
                  count: formatNumberLocalized(lifetimeOtSummary.uncertainOtDates.length, language),
                })}
              </p>
            )}
          </div>
        </motion.button>
      </section>

      {/* 3. Quick Actions — Unified Daily Log Entry + Calculator Shortcut */}
      <section className="space-y-2.5">
        <div className="flex items-center gap-1.5 px-1">
          <h2 className="text-sm sm:text-base font-bold tracking-tight text-[var(--text-primary)]">
            {t('dashboard.quickActions')}
          </h2>
          <InfoHintButton
            title={t('dashboard.quickActionsInfoTitle')}
            body={t('dashboard.quickActionsInfoBody')}
            ariaLabel={t('dashboard.quickActionsInfoTitle')}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => openDailyLog({ date: today, step: 1 })}
            className="btn-lg liquid-neon-btn px-3.5 py-2.5 flex items-center justify-center gap-2"
          >
            <CalendarCheck className="shrink-0" aria-hidden="true" />
            <span className="truncate">{t('dailyLog.quickDailyLogBtn')}</span>
          </button>

          <button
            type="button"
            onClick={() => openDailyLog({ date: today, step: 2, hasOt: true })}
            className="btn-lg app-btn-dark px-3.5 py-2.5 flex items-center justify-center gap-2"
          >
            <Plus className="text-[#B8FF35] shrink-0" aria-hidden="true" />
            <span className="truncate">{t('dashboard.addOvertime')}</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
          <Link
            to="/calculator"
            className="min-h-[var(--btn-h-lg)] rounded-control app-kpi-card app-press px-3 sm:px-3.5 py-2.5 flex items-center justify-between gap-2 hover:border-[var(--border-strong)]"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <span className="app-icon-gloss h-9 w-9 rounded-chip bg-gradient-to-b from-[#1C2029] to-[#0C0E12] text-[#B8FF35] flex items-center justify-center shrink-0 border border-white/10">
                <Calculator className="w-[18px] h-[18px]" strokeWidth={2.1} aria-hidden="true" />
              </span>
              <span className="text-[13px] sm:text-[13.5px] font-bold leading-[1.25] text-[var(--text-primary)] line-clamp-2 break-words">
                {t('dashboard.openCalculator')}
              </span>
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
          </Link>

          <Link
            to="/settlement"
            className="min-h-[var(--btn-h-lg)] rounded-control app-kpi-card app-press px-3 sm:px-3.5 py-2.5 flex items-center justify-between gap-2 hover:border-[var(--border-strong)]"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <span className="app-icon-gloss h-9 w-9 rounded-chip bg-gradient-to-b from-[#1C2029] to-[#0C0E12] text-[#B8FF35] flex items-center justify-center shrink-0 border border-white/10">
                <Scale className="w-[18px] h-[18px]" strokeWidth={2.1} aria-hidden="true" />
              </span>
              <span className="text-[13px] sm:text-[13.5px] font-bold leading-[1.25] text-[var(--text-primary)] line-clamp-2 break-words">
                {t('dashboard.openSettlement')}
              </span>
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
          </Link>
        </div>
      </section>

      {/* Holiday Compensation Progress Bar (shown when target > 0) */}
      {holidayCompensationTarget > 0 && (
        <section>
          <button
            type="button"
            onClick={() => setHolidayModalOpen(true)}
            className="w-full rounded-card app-kpi-card app-press p-4 text-left hover:border-[var(--border-strong)] space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-xs font-bold text-[var(--text-primary)] min-w-0">
                <span className="app-icon-gloss h-7 w-7 rounded-chip bg-gradient-to-b from-[#1C2029] to-[#0C0E12] text-[#B8FF35] flex items-center justify-center shrink-0 border border-white/10">
                  <CalendarHeart className="w-4 h-4" aria-hidden="true" />
                </span>
                <span className="truncate">{t('holidayComp.progressTitle')}</span>
              </span>
              <span className="text-xs font-bold text-accent-neon tabular-nums shrink-0">
                {t('holidayComp.progressStatus', {
                  completed: formatNumberLocalized(completedHolidayAdjustments, language),
                  target: formatNumberLocalized(holidayCompensationTarget, language),
                })}
              </span>
            </div>
            <div
              className="h-2.5 w-full rounded-full bg-[var(--bg-surface-2)] overflow-hidden"
              role="progressbar"
              aria-label={t('holidayComp.progressTitle')}
              aria-valuenow={completedHolidayAdjustments}
              aria-valuemin={0}
              aria-valuemax={holidayCompensationTarget}
            >
              <motion.div
                className="h-full rounded-full bg-[#67C500] dark:bg-[#B8FF35]"
                initial={false}
                animate={{
                  width: `${Math.min(
                    100,
                    Math.round((completedHolidayAdjustments / holidayCompensationTarget) * 100)
                  )}%`,
                }}
                transition={{ type: 'spring', stiffness: 260, damping: 28 }}
              />
            </div>
          </button>
        </section>
      )}

      {/* 4. Recent Activity Feed (Last 3 Logs) */}
      <section className="rounded-card glossy-card p-5">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-1.5">
            <h2 className="text-sm sm:text-base font-bold tracking-tight text-[var(--text-primary)] flex items-center gap-2">
              <Timer className="w-4 h-4 text-accent-neon" aria-hidden="true" />
              <span>{t('dashboard.recentLogs')}</span>
            </h2>
            <InfoHintButton
              title={t('dashboard.recentLogsInfoTitle')}
              body={t('dashboard.recentLogsInfoBody')}
              ariaLabel={t('dashboard.recentLogsInfoTitle')}
            />
          </div>
          <Link
            to="/history"
            className="text-[13px] font-bold text-accent-neon hover:underline whitespace-nowrap"
          >
            {t('dailyLog.viewHistory')}
          </Link>
        </div>

        {recentLogs.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)] py-3">{t('attendance.noEntries')}</p>
        ) : (
          <motion.ul
            initial="hidden"
            animate="visible"
            variants={{ visible: { transition: { staggerChildren: 0.05 } } }}
            className="divide-y divide-[var(--border-subtle)]"
          >
            {recentLogs.map((item) => (
              <motion.li
                key={item.id}
                variants={{ hidden: { opacity: 0, y: 6 }, visible: { opacity: 1, y: 0 } }}
              >
                <button
                  type="button"
                  onClick={() =>
                    openDailyLog({
                      date: item.date,
                      step: item.type === 'ot' ? 2 : 1,
                      hasOt: item.type === 'ot' ? true : undefined,
                    })
                  }
                  className="w-full min-h-[52px] py-2.5 px-1.5 flex items-center justify-between gap-3 text-left hover:bg-[var(--bg-surface-2)] rounded-control transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                        item.type === 'ot' ? 'bg-[#75E900] dark:bg-[#B8FF35]' : 'bg-[#FF8A24]'
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--text-primary)] truncate">{item.title}</p>
                      <p className="text-xs text-[var(--text-muted)] truncate">{item.subtitle}</p>
                    </div>
                  </div>
                  {item.valueLabel && (
                    <span className="text-xs font-bold text-[var(--text-primary)] tabular-nums shrink-0">
                      {item.valueLabel}
                    </span>
                  )}
                </button>
              </motion.li>
            ))}
          </motion.ul>
        )}
      </section>

      {/* 5. Native Ad Banner */}
      <NativeAdBanner placement="dashboard" />

      <DailyLogBottomSheet
        isOpen={dailyLogOpen}
        onClose={() => setDailyLogOpen(false)}
        targetDate={selectedDate}
        initialStep={dailyLogStep}
        initialHasOt={dailyLogHasOt}
        entrySource="daily_log"
        historyId="dashboard-daily-log"
        onRestore={(meta) => {
          openDailyLog({
            date: typeof meta?.date === 'string' ? meta.date : today,
            step: meta?.initialStep === 2 ? 2 : 1,
            hasOt: typeof meta?.initialHasOt === 'boolean' ? meta.initialHasOt : undefined,
          });
        }}
      />
      <NotificationsSheet
        isOpen={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        historyId="dashboard-notifications"
        onRestore={() => setNotificationsOpen(true)}
      />
      <HolidayAdjustmentsModal
        isOpen={holidayModalOpen}
        onClose={() => setHolidayModalOpen(false)}
        onLogAdjustment={() => openDailyLog({ date: today, step: 1 })}
        historyId="dashboard-holiday-adjustments"
        onRestore={() => setHolidayModalOpen(true)}
      />
    </div>
  );
};
