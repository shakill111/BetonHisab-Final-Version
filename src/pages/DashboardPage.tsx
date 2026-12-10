import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  Bell,
  CalendarCheck,
  CalendarHeart,
  Clock,
  Flame,
  Plus,
  Sparkles,
  Timer,
  Wallet,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { DailyLogBottomSheet } from '../components/DailyLogBottomSheet';
import { HolidayAdjustmentsModal } from '../components/HolidayAdjustmentsModal';
import { LanguageToggle } from '../components/LanguageToggle';
import { NativeAdBanner } from '../components/NativeAdBanner';
import { NotificationsSheet } from '../components/NotificationsSheet';
import { SkeletonLoader } from '../components/SkeletonLoader';
import { useApp } from '../context/AppContext';
import {
  DEFAULT_NIGHT_BILL_BDT,
  DEFAULT_SNACK_BILL_BDT,
  calculateLifetimeOtHours,
  calculateMonthlyPayroll,
  calculatePresentDaysForMonth,
} from '../utils/calculations';
import {
  formatCurrencyBDT,
  formatDateLocalized,
  formatNumberLocalized,
  getCurrentMonthYear,
  getRelativeDayLabel,
  getTimeOfDayGreetingKey,
  getTodayIsoDate,
} from '../utils/dateHelpers';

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
    authLoading,
    language,
    profile,
    activeGrade,
    companies,
    attendance,
    overtime,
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

  const openDailyLog = (opts: { date?: string; step?: 1 | 2; hasOt?: boolean }) => {
    setSelectedDate(opts.date ?? today);
    setDailyLogStep(opts.step ?? 1);
    setDailyLogHasOt(opts.hasOt);
    setDailyLogOpen(true);
  };

  const factoryName = useMemo(() => {
    return companies.find((c) => c.id === profile.company_id)?.name ?? '';
  }, [companies, profile.company_id]);

  const payroll = useMemo(() => {
    return calculateMonthlyPayroll({
      monthYear: currentMonth,
      profile,
      grade: activeGrade,
      attendance,
      overtime,
    });
  }, [currentMonth, profile, activeGrade, attendance, overtime]);

  const presentDays = useMemo(() => {
    return calculatePresentDaysForMonth(attendance, currentMonth);
  }, [attendance, currentMonth]);

  const lifetimeOtHours = useMemo(() => {
    return calculateLifetimeOtHours(overtime);
  }, [overtime]);

  const greetingKey = getTimeOfDayGreetingKey();
  const firstName = useMemo(() => {
    const raw = (profile.full_name || '').trim();
    if (!raw) return language === 'bn' ? 'শ্রমিক' : 'Worker';
    const parts = raw.split('/').map((s) => s.trim());
    const chosen = language === 'en' && parts.length > 1 ? parts[1] : parts[0];
    return chosen.split(' ')[0] || chosen;
  }, [language, profile.full_name]);

  const avatarInitial = firstName.charAt(0).toUpperCase();

  const gradeTitle =
    language === 'bn' && activeGrade.grade_name_bn
      ? activeGrade.grade_name_bn
      : activeGrade.grade_name;

  // Merge attendance & overtime logs, sort newest-first, keep last 3 entries
  const recentLogs = useMemo<RecentFeedItem[]>(() => {
    const items: RecentFeedItem[] = [];

    for (const ot of overtime) {
      const dayLabel = getRelativeDayLabel(ot.date, language, today);
      const hrsText = `${formatNumberLocalized(ot.hours, language, 1)} ${t('attendance.hoursSuffix')}`;
      items.push({
        id: `log-ot-${ot.id}`,
        type: 'ot',
        date: ot.date,
        title: `${dayLabel}: ${hrsText} ${t('dashboard.otShort')}`,
        subtitle: t('dashboard.thisMonthOt'),
        valueLabel: formatCurrencyBDT(ot.calculated_amount, language),
      });
    }

    for (const att of attendance) {
      const dayLabel = getRelativeDayLabel(att.date, language, today);
      items.push({
        id: `log-att-${att.id}`,
        type: 'attendance',
        date: att.date,
        title: `${dayLabel}: ${t(`attendance.${att.status}`)}`,
        subtitle: att.note || t('dashboard.attendanceCard'),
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
  }, [attendance, language, overtime, t, today]);

  const monthOtTotalTaka =
    payroll.otAmount +
    payroll.snackBillCount * DEFAULT_SNACK_BILL_BDT +
    payroll.nightBillCount * DEFAULT_NIGHT_BILL_BDT;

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
            className="h-11 w-11 rounded-full bg-gradient-to-br from-[#00C853] to-emerald-600 text-white font-bold text-base flex items-center justify-center shrink-0 shadow-sm active:scale-95 transition-transform"
            aria-label={t('nav.profile')}
          >
            {avatarInitial}
          </Link>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold text-[#1E293B] truncate leading-tight">
              {t('dashboard.hiName', { name: firstName })}
            </h1>
            <p className="text-xs text-slate-500 truncate">{t('dashboard.welcomeBack')}</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="lg:hidden">
            <LanguageToggle />
          </div>
          <button
            type="button"
            onClick={() => setNotificationsOpen(true)}
            aria-label={t('dashboard.notificationsTitle')}
            className="relative min-h-[44px] min-w-[44px] rounded-2xl border border-slate-100 bg-white flex items-center justify-center text-[#1E293B] shadow-[0_8px_30px_rgb(0,0,0,0.04)] hover:bg-slate-50 active:scale-95 transition-transform"
          >
            <Bell className="w-5 h-5" aria-hidden="true" />
            {unreadCount > 0 && (
              <span
                className="absolute top-2.5 right-2.5 h-2.5 w-2.5 rounded-full bg-[#EF4444] ring-2 ring-white"
                aria-label={`${unreadCount} unread`}
              />
            )}
          </button>
        </div>
      </header>

      {/* Hero Card with Today's Date & Time-of-Day Dynamic Greeting */}
      <section className="rounded-3xl border border-slate-100 bg-gradient-to-br from-[#1E293B] via-slate-800 to-slate-900 text-white p-5 shadow-[0_8px_30px_rgb(0,0,0,0.08)]">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-emerald-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{formatDateLocalized(today, language)}</span>
            </p>
            <h2 className="mt-1.5 text-xl sm:text-2xl font-bold tracking-tight">
              {t(`dashboard.good_${greetingKey}`)}
            </h2>
            <p className="mt-1 text-xs text-slate-300 truncate">
              {factoryName} · {gradeTitle}
            </p>
          </div>

          <Link
            to="/payslip"
            className="min-h-[40px] px-3 rounded-2xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5 shrink-0 active:scale-95 transition-transform"
          >
            <Wallet className="w-3.5 h-3.5 text-[#00C853]" aria-hidden="true" />
            <span>{t('nav.payslip')}</span>
          </Link>
        </div>
      </section>

      {/* 2. Live Summary Cards (2x2 Grid) */}
      <section className="grid grid-cols-2 gap-3" aria-label="Live summary">
        {/* Card 1: Emerald Green — This Month OT */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.95 }}
          onClick={() => navigate('/history')}
          className="rounded-3xl border border-emerald-100 bg-gradient-to-br from-emerald-50 via-white to-green-50/60 p-4 text-left shadow-[0_8px_30px_rgb(0,0,0,0.04)] transition-colors hover:border-emerald-200"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-emerald-800 truncate">
              {t('dashboard.thisMonthOt')}
            </span>
            <span className="h-8 w-8 rounded-2xl bg-[#00C853]/15 text-[#008f3b] flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2.5 text-xl sm:text-2xl font-bold text-[#1E293B] tabular-nums">
            {formatNumberLocalized(payroll.totalOtHours, language, 1)}{' '}
            <span className="text-xs font-semibold text-slate-500">
              {t('attendance.hoursSuffix')}
            </span>
          </p>
          <p className="mt-1 text-xs font-semibold text-[#008f3b] tabular-nums">
            {formatCurrencyBDT(monthOtTotalTaka, language)}
          </p>
        </motion.button>

        {/* Card 2: Blue — Attendance */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.95 }}
          onClick={() => navigate('/history')}
          className="rounded-3xl border border-blue-100 bg-gradient-to-br from-blue-50 via-white to-sky-50/60 p-4 text-left shadow-[0_8px_30px_rgb(0,0,0,0.04)] transition-colors hover:border-blue-200"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-blue-800 truncate">
              {t('dashboard.attendanceCard')}
            </span>
            <span className="h-8 w-8 rounded-2xl bg-blue-500/15 text-blue-600 flex items-center justify-center shrink-0">
              <CalendarCheck className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2.5 text-xl sm:text-2xl font-bold text-[#1E293B] tabular-nums">
            {t('dashboard.daysOutOf26', {
              present: formatNumberLocalized(presentDays, language),
            })}
          </p>
          <p className="mt-1 text-xs font-medium text-blue-700 truncate">
            {payroll.absentDays === 0 ? t('dashboard.bonusEligible') : t('dashboard.bonusLost')}
          </p>
        </motion.button>

        {/* Card 3: Orange — Est. Salary */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.95 }}
          onClick={() => navigate('/payslip')}
          className="rounded-3xl border border-orange-100 bg-gradient-to-br from-orange-50 via-white to-amber-50/60 p-4 text-left shadow-[0_8px_30px_rgb(0,0,0,0.04)] transition-colors hover:border-orange-200"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-orange-800 truncate">
              {t('dashboard.estSalaryCard')}
            </span>
            <span className="h-8 w-8 rounded-2xl bg-orange-500/15 text-orange-600 flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2.5 text-xl sm:text-2xl font-bold text-[#1E293B] tabular-nums truncate">
            {formatCurrencyBDT(payroll.netSalary, language)}
          </p>
          <p className="mt-1 text-xs font-medium text-orange-700 truncate">
            {t('dashboard.basePlusOt')}
          </p>
        </motion.button>

        {/* Card 4: Purple — Lifetime OT */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.95 }}
          onClick={() => navigate('/history')}
          className="rounded-3xl border border-purple-100 bg-gradient-to-br from-purple-50 via-white to-fuchsia-50/50 p-4 text-left shadow-[0_8px_30px_rgb(0,0,0,0.04)] transition-colors hover:border-purple-200"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-purple-800 truncate">
              {t('dashboard.lifetimeOt')}
            </span>
            <span className="h-8 w-8 rounded-2xl bg-purple-500/15 text-purple-600 flex items-center justify-center shrink-0">
              <Flame className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2.5 text-xl sm:text-2xl font-bold text-[#1E293B] tabular-nums">
            {formatNumberLocalized(lifetimeOtHours, language, 1)}{' '}
            <span className="text-xs font-semibold text-slate-500">
              {t('attendance.hoursSuffix')}
            </span>
          </p>
          <p className="mt-1 text-xs font-medium text-purple-700 truncate tabular-nums">
            {formatCurrencyBDT(payroll.hourlyOtRate, language, 2)}/{t('attendance.hoursSuffix')}
          </p>
        </motion.button>
      </section>

      {/* 3. Quick Actions — Unified Daily Log Entry */}
      <section className="space-y-2.5">
        <h2 className="text-sm font-bold text-[#1E293B] px-1">{t('dashboard.quickActions')}</h2>
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => openDailyLog({ date: today, step: 1 })}
            className="min-h-[58px] rounded-2xl bg-[#00C853] px-3.5 py-3 text-sm font-bold text-white shadow-[0_8px_20px_rgba(0,200,83,0.22)] hover:bg-[#00b248] active:scale-95 transition-transform flex items-center justify-center gap-2"
          >
            <CalendarCheck className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span className="truncate">{t('dailyLog.quickDailyLogBtn')}</span>
          </button>

          <button
            type="button"
            onClick={() => openDailyLog({ date: today, step: 2, hasOt: true })}
            className="min-h-[58px] rounded-2xl bg-[#1E293B] px-3.5 py-3 text-sm font-bold text-white shadow-[0_8px_20px_rgba(30,41,59,0.16)] hover:bg-slate-800 active:scale-95 transition-transform flex items-center justify-center gap-2"
          >
            <Plus className="w-5 h-5 text-[#00C853] shrink-0" aria-hidden="true" />
            <span className="truncate">{t('dashboard.addOvertime')}</span>
          </button>
        </div>
      </section>

      {/* Holiday Compensation Progress Bar (shown when target > 0) */}
      {holidayCompensationTarget > 0 && (
        <section>
          <button
            type="button"
            onClick={() => setHolidayModalOpen(true)}
            className="w-full rounded-3xl border border-amber-100 bg-white p-4 text-left shadow-[0_8px_30px_rgb(0,0,0,0.04)] hover:border-amber-200 active:scale-[0.99] transition-all space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-xs font-bold text-[#1E293B] min-w-0">
                <span className="h-7 w-7 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                  <CalendarHeart className="w-4 h-4" aria-hidden="true" />
                </span>
                <span className="truncate">{t('holidayComp.progressTitle')}</span>
              </span>
              <span className="text-xs font-bold text-[#008f3b] tabular-nums shrink-0">
                {t('holidayComp.progressStatus', {
                  completed: formatNumberLocalized(completedHolidayAdjustments, language),
                  target: formatNumberLocalized(holidayCompensationTarget, language),
                })}
              </span>
            </div>
            <div
              className="h-2 w-full rounded-full bg-amber-100 overflow-hidden"
              role="progressbar"
              aria-label={t('holidayComp.progressTitle')}
              aria-valuenow={completedHolidayAdjustments}
              aria-valuemin={0}
              aria-valuemax={holidayCompensationTarget}
            >
              <motion.div
                className="h-full rounded-full bg-[#00C853]"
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
      <section className="rounded-3xl border border-slate-100 bg-white p-5 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold text-[#1E293B] flex items-center gap-2">
            <Timer className="w-4 h-4 text-[#00C853]" aria-hidden="true" />
            <span>{t('dashboard.recentLogs')}</span>
          </h2>
          <Link
            to="/history"
            className="text-xs font-semibold text-[#00C853] hover:underline whitespace-nowrap"
          >
            {t('dailyLog.viewHistory')}
          </Link>
        </div>

        {recentLogs.length === 0 ? (
          <p className="text-xs text-slate-500 py-3">{t('attendance.noEntries')}</p>
        ) : (
          <motion.ul
            initial="hidden"
            animate="visible"
            variants={{ visible: { transition: { staggerChildren: 0.05 } } }}
            className="divide-y divide-slate-100"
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
                  className="w-full min-h-[52px] py-2.5 px-1 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 rounded-xl transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                        item.type === 'ot' ? 'bg-[#00C853]' : 'bg-blue-500'
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#1E293B] truncate">{item.title}</p>
                      <p className="text-xs text-slate-500 truncate">{item.subtitle}</p>
                    </div>
                  </div>
                  {item.valueLabel && (
                    <span className="text-xs font-bold text-[#1E293B] tabular-nums shrink-0">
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
      />
      <NotificationsSheet
        isOpen={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
      />
      <HolidayAdjustmentsModal
        isOpen={holidayModalOpen}
        onClose={() => setHolidayModalOpen(false)}
        onLogAdjustment={() => openDailyLog({ date: today, step: 1 })}
      />
    </div>
  );
};
