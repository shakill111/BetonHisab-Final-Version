import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import toast from 'react-hot-toast';
import {
  Award,
  BarChart3,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  PieChart as PieChartIcon,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useTranslation } from 'react-i18next';
import { SkeletonLoader } from '../components/SkeletonLoader';
import { useApp } from '../context/AppContext';
import { useTheme } from '../context/ThemeContext';
import type { LanguagePref } from '../types/rmg';
import {
  formatCurrencyBDT,
  formatNumberLocalized,
  getCurrentMonthYear,
  toBengaliDigits,
} from '../utils/dateHelpers';
import {
  buildYearlyReportData,
  formatYearLocalized,
  generateYearlyReportCsv,
  type IncomeBreakdownSlice,
  type YearlyMonthReportRow,
} from '../utils/yearlyReportEngine';

function formatCompactTaka(value: number, language: LanguagePref): string {
  if (value <= 0) {
    return language === 'bn' ? '৳০' : '৳0';
  }
  if (value >= 1000) {
    const k = Math.round((value / 1000) * 10) / 10;
    const str = Number.isInteger(k) ? String(k) : k.toFixed(1);
    return language === 'bn' ? `৳${toBengaliDigits(str)}k` : `৳${str}k`;
  }
  return formatCurrencyBDT(value, language, 0);
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: YearlyMonthReportRow }>;
  language: LanguagePref;
  mode: 'earnings' | 'ot';
  labels: {
    netSalary: string;
    otHours: string;
    presentDays: string;
    otPay: string;
    hoursSuffix: string;
    noLog: string;
    locked: string;
    estimated: string;
  };
}

const MonthChartTooltip: React.FC<CustomTooltipProps> = ({
  active,
  payload,
  language,
  mode,
  labels,
}) => {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0].payload;
  const statusText = !row.hasData
    ? labels.noLog
    : row.isLocked
    ? labels.locked
    : labels.estimated;

  return (
    <div className="rounded-2xl glossy-card px-3.5 py-2.5 shadow-xl text-xs min-w-[164px]">
      <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-[var(--border-subtle)]">
        <span className="font-bold text-[var(--text-primary)]">{row.monthFull}</span>
        <span className="text-[11px] font-medium text-[var(--text-muted)]">{statusText}</span>
      </div>
      {mode === 'earnings' ? (
        <div className="space-y-1 tabular-nums">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[var(--text-muted)]">{labels.netSalary}</span>
            <span className="font-bold text-accent-neon">
              {formatCurrencyBDT(row.netSalary, language, 0)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[var(--text-muted)]">{labels.otHours}</span>
            <span className="font-semibold text-[var(--text-primary)]">
              {formatNumberLocalized(row.otHours, language, 1)} {labels.hoursSuffix}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[var(--text-muted)]">{labels.presentDays}</span>
            <span className="font-semibold text-[var(--text-primary)]">
              {formatNumberLocalized(row.presentDays, language)}
            </span>
          </div>
        </div>
      ) : (
        <div className="space-y-1 tabular-nums">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[var(--text-muted)]">{labels.otHours}</span>
            <span className="font-bold text-accent-neon">
              {formatNumberLocalized(row.otHours, language, 1)} {labels.hoursSuffix}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[var(--text-muted)]">{labels.otPay}</span>
            <span className="font-semibold text-[var(--text-primary)]">
              {formatCurrencyBDT(row.otAndAllowances, language, 0)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};

interface BreakdownTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: IncomeBreakdownSlice }>;
  language: LanguagePref;
}

const BreakdownTooltip: React.FC<BreakdownTooltipProps> = ({ active, payload, language }) => {
  if (!active || !payload || !payload.length) return null;
  const item = payload[0].payload;
  return (
    <div className="rounded-2xl glossy-card px-3.5 py-2.5 shadow-xl text-xs">
      <p className="font-bold text-[var(--text-primary)]">{item.name}</p>
      <p className="mt-1 font-bold text-accent-neon tabular-nums">
        {formatCurrencyBDT(item.value, language, 0)} (
        {formatNumberLocalized(item.percentage, language, 1)}%)
      </p>
    </div>
  );
};

export const ReportsPage: React.FC = () => {
  const { t } = useTranslation();
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';
  const {
    authLoading,
    user,
    language,
    profile,
    activeGrade,
    companies,
    attendance,
    overtime,
    paySlips,
  } = useApp();

  const currentYear = Number(getCurrentMonthYear().split('-')[0]) || new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);

  const activeUserId = user?.id ?? profile.id;

  const companyName = useMemo(
    () => companies.find((c) => c.id === profile.company_id)?.name ?? 'Desh Knitwear & Apparels Ltd.',
    [companies, profile.company_id]
  );

  const report = useMemo(
    () =>
      buildYearlyReportData({
        userId: activeUserId,
        year: selectedYear,
        profile,
        grade: activeGrade,
        attendance,
        overtime,
        paySlips,
        language,
        labels: {
          basic: t('reports.basicSlice'),
          overtime: t('reports.overtimeSlice'),
          bonuses: t('reports.bonusesSlice'),
        },
      }),
    [activeGrade, activeUserId, attendance, language, overtime, paySlips, profile, selectedYear, t]
  );

  const pieSlices = useMemo(
    () => report.breakdown.filter((s) => s.value > 0),
    [report.breakdown]
  );

  const handleExportCsv = () => {
    const csvContent = generateYearlyReportCsv(report, {
      workerName: profile.full_name,
      workerId: profile.worker_id,
      companyName,
      branch: profile.branch,
    });

    const blob = new Blob(['\uFEFF' + csvContent], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const filename = `ShromikMate_Report_${selectedYear}.csv`;

    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    toast.success(t('reports.exportSuccessToast', { filename }));
  };

  if (authLoading) {
    return <SkeletonLoader variant="reports" />;
  }

  const localizedYear = formatYearLocalized(selectedYear, language);

  const tooltipLabels = {
    netSalary: t('reports.netSalaryLabel'),
    otHours: t('reports.otHoursLabel'),
    presentDays: t('reports.presentDaysLabel'),
    otPay: t('reports.overtimeSlice'),
    hoursSuffix: t('attendance.hoursSuffix'),
    noLog: t('reports.noLogLabel'),
    locked: t('reports.lockedLabel'),
    estimated: t('reports.estimatedLabel'),
  };

  const gridStroke = isDark ? '#28312A' : '#E1E8D9';
  const axisTickColor = isDark ? '#879188' : '#5C675E';
  const getSliceColor = (key: IncomeBreakdownSlice['key']) => {
    if (key === 'basic') return isDark ? '#FFFFFF' : '#090D0A';
    if (key === 'overtime') return isDark ? '#B8FF35' : '#75E900';
    return '#FF8A24';
  };

  return (
    <div className="space-y-4 pb-4">
      {/* Top Header with Year Selector & CSV Export */}
      <header className="flex flex-col gap-3 px-1 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl font-extrabold text-[var(--text-primary)] leading-tight">{t('reports.title')}</h1>
          <p className="mt-0.5 text-xs text-[var(--text-muted)] leading-relaxed">{t('reports.subtitle')}</p>
        </div>

        <div className="flex items-center justify-between gap-2 sm:justify-end shrink-0">
          <div className="flex items-center gap-0.5 rounded-2xl glossy-card p-1">
            <button
              type="button"
              onClick={() => setSelectedYear((y) => y - 1)}
              aria-label="Previous year"
              className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] active:scale-95 transition-transform"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <span className="px-2 text-xs font-extrabold text-[var(--text-primary)] tabular-nums whitespace-nowrap">
              {localizedYear}
            </span>
            <button
              type="button"
              onClick={() => setSelectedYear((y) => y + 1)}
              aria-label="Next year"
              className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] active:scale-95 transition-transform"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[46px] rounded-2xl liquid-neon-btn px-4 text-[13px] sm:text-sm font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{t('reports.exportBtn')}</span>
          </button>
        </div>
      </header>

      {/* 3 Horizontally Scrollable Yearly Summary Cards */}
      <section
        aria-label="Yearly financial summary"
        className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar gap-3 -mx-4 px-4 pb-1 sm:mx-0 sm:px-0 sm:grid sm:grid-cols-3"
      >
        {/* Total Earned (Yearly) */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="min-w-[215px] snap-start shrink-0 sm:min-w-0 rounded-3xl border border-[#75E900]/45 dark:border-[#B8FF35]/40 bg-gradient-to-br from-[#B8FF35]/20 via-[var(--bg-surface)] to-[#75E900]/8 p-4 shadow-[var(--card-shadow)]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[var(--text-secondary)] truncate">
              {t('reports.totalEarnedLabel')}
            </span>
            <span className="h-8 w-8 rounded-2xl bg-[#090D0A] text-[#B8FF35] flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2.5 text-xl sm:text-2xl font-extrabold text-[var(--text-primary)] tabular-nums truncate">
            {formatCurrencyBDT(report.totalEarned, language, 0)}
          </p>
          <p className="mt-1 text-xs font-bold text-accent-neon tabular-nums truncate">
            {t('reports.totalEarnedSub', {
              months: formatNumberLocalized(report.activeMonthsCount, language),
            })}
          </p>
        </motion.div>

        {/* Total OT Hours */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, delay: 0.05 }}
          className="min-w-[215px] snap-start shrink-0 sm:min-w-0 rounded-3xl glossy-card p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[var(--text-secondary)] truncate">
              {t('reports.totalOtLabel')}
            </span>
            <span className="h-8 w-8 rounded-2xl glossy-subcard text-accent-neon flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2.5 text-xl sm:text-2xl font-extrabold text-[var(--text-primary)] tabular-nums">
            {formatNumberLocalized(report.totalOtHours, language, 1)}{' '}
            <span className="text-xs font-semibold text-[var(--text-muted)]">
              {t('attendance.hoursSuffix')}
            </span>
          </p>
          <p className="mt-1 text-xs font-medium text-[var(--text-muted)] truncate">
            {t('reports.totalOtSub')}
          </p>
        </motion.div>

        {/* Total Bonuses */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, delay: 0.1 }}
          className="min-w-[215px] snap-start shrink-0 sm:min-w-0 rounded-3xl border border-[#FF8A24]/40 bg-gradient-to-br from-[#FF8A24]/16 via-[var(--bg-surface)] to-[#FF8A24]/4 p-4 shadow-[var(--card-shadow)]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[var(--text-secondary)] truncate">
              {t('reports.totalBonusesLabel')}
            </span>
            <span className="h-8 w-8 rounded-2xl bg-[#FF8A24] text-[#090D0A] flex items-center justify-center shrink-0">
              <Award className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2.5 text-xl sm:text-2xl font-extrabold text-[var(--text-primary)] tabular-nums truncate">
            {formatCurrencyBDT(report.totalBonuses, language, 0)}
          </p>
          <p className="mt-1 text-xs font-bold text-[#C85A00] dark:text-[#FF8A24] truncate">
            {t('reports.totalBonusesSub')}
          </p>
        </motion.div>
      </section>

      {/* Staggered Recharts Grid */}
      <motion.div
        initial="hidden"
        animate="visible"
        variants={{ visible: { transition: { staggerChildren: 0.08 } } }}
        className="grid grid-cols-1 gap-4 lg:grid-cols-2"
      >
        {/* 1. Bar Chart: Monthly Earnings (Jan–Dec) */}
        <motion.section
          variants={{ hidden: { opacity: 0, y: 12 }, visible: { opacity: 1, y: 0 } }}
          className="lg:col-span-2 rounded-3xl glossy-card p-4 sm:p-5 min-w-0"
        >
          <div className="flex items-start justify-between gap-2 mb-4">
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-[var(--text-primary)] flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-accent-neon shrink-0" aria-hidden="true" />
                <span className="truncate">{t('reports.monthlyEarningsTitle')}</span>
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">{t('reports.monthlyEarningsSub')}</p>
            </div>
            <span className="text-xs font-bold text-[var(--text-muted)] tabular-nums shrink-0">
              {localizedYear}
            </span>
          </div>

          {!report.hasAnyData ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface-2)] px-4 py-8 text-center">
              <CalendarDays className="w-8 h-8 text-[var(--text-muted)] mx-auto mb-2" aria-hidden="true" />
              <p className="text-sm font-bold text-[var(--text-primary)]">
                {t('reports.emptyYearTitle', { year: localizedYear })}
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)] max-w-sm mx-auto leading-relaxed">
                {t('reports.emptyYearDesc')}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <Link
                  to="/history"
                  className="min-h-[40px] px-4 rounded-2xl liquid-neon-btn text-xs font-extrabold inline-flex items-center justify-center"
                >
                  {t('reports.logFirstEntryBtn')}
                </Link>
                <Link
                  to="/payslip"
                  className="min-h-[40px] px-4 rounded-2xl glossy-subcard text-[var(--text-primary)] text-xs font-semibold inline-flex items-center justify-center hover:border-[#75E900]/50 active:scale-95 transition-all"
                >
                  {t('reports.openPaySlipBtn')}
                </Link>
              </div>
            </div>
          ) : (
            <div className="h-60 sm:h-64 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={report.months}
                  margin={{ top: 8, right: 6, left: -10, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="monthlyEarningsGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={isDark ? '#B8FF35' : '#75E900'} stopOpacity={1} />
                      <stop offset="100%" stopColor={isDark ? '#75E900' : '#4EA500'} stopOpacity={0.86} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="monthShort"
                    interval={0}
                    tick={{ fill: axisTickColor, fontSize: 10 }}
                    tickLine={false}
                    axisLine={{ stroke: gridStroke }}
                  />
                  <YAxis
                    width={46}
                    tick={{ fill: axisTickColor, fontSize: 10 }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(val: number) => formatCompactTaka(val, language)}
                  />
                  <Tooltip
                    cursor={{ fill: isDark ? 'rgba(184, 255, 53, 0.08)' : 'rgba(117, 233, 0, 0.1)' }}
                    content={
                      <MonthChartTooltip
                        language={language}
                        mode="earnings"
                        labels={tooltipLabels}
                      />
                    }
                  />
                  <Bar
                    dataKey="netSalary"
                    name={t('reports.netSalaryLabel')}
                    fill="url(#monthlyEarningsGradient)"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={32}
                    animationDuration={350}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </motion.section>

        {/* 2. Line Chart: Monthly OT Trends */}
        <motion.section
          variants={{ hidden: { opacity: 0, y: 12 }, visible: { opacity: 1, y: 0 } }}
          className="rounded-3xl glossy-card p-4 sm:p-5 min-w-0"
        >
          <div className="mb-4">
            <h2 className="text-sm sm:text-base font-extrabold text-[var(--text-primary)] flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-accent-neon shrink-0" aria-hidden="true" />
              <span className="truncate">{t('reports.otTrendsTitle')}</span>
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">{t('reports.otTrendsSub')}</p>
          </div>

          {!report.hasOtData ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface-2)] px-4 py-8 text-center">
              <Clock className="w-8 h-8 text-[var(--text-muted)] mx-auto mb-2" aria-hidden="true" />
              <p className="text-sm font-bold text-[var(--text-primary)]">
                {t('reports.emptyOtTitle', { year: localizedYear })}
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)] max-w-xs mx-auto leading-relaxed">
                {t('reports.emptyOtDesc')}
              </p>
              <Link
                to="/history"
                className="mt-4 min-h-[40px] px-4 rounded-2xl liquid-neon-btn text-xs font-extrabold inline-flex items-center justify-center"
              >
                {t('reports.logFirstEntryBtn')}
              </Link>
            </div>
          ) : (
            <div className="h-56 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={report.months}
                  margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                >
                  <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="monthShort"
                    interval={0}
                    tick={{ fill: axisTickColor, fontSize: 10 }}
                    tickLine={false}
                    axisLine={{ stroke: gridStroke }}
                  />
                  <YAxis
                    width={38}
                    allowDecimals={false}
                    tick={{ fill: axisTickColor, fontSize: 10 }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v: number) => formatNumberLocalized(v, language)}
                  />
                  <Tooltip
                    content={
                      <MonthChartTooltip
                        language={language}
                        mode="ot"
                        labels={tooltipLabels}
                      />
                    }
                  />
                  <Line
                    type="monotone"
                    dataKey="otHours"
                    name={t('reports.otHoursLabel')}
                    stroke={isDark ? '#B8FF35' : '#5BB800'}
                    strokeWidth={2.5}
                    dot={{ r: 3.5, fill: isDark ? '#B8FF35' : '#5BB800', strokeWidth: 0 }}
                    activeDot={{ r: 6, fill: '#FF8A24', stroke: isDark ? '#090D0A' : '#ffffff', strokeWidth: 2 }}
                    animationDuration={350}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </motion.section>

        {/* 3. Pie / Donut Chart: Income Breakdown */}
        <motion.section
          variants={{ hidden: { opacity: 0, y: 12 }, visible: { opacity: 1, y: 0 } }}
          className="rounded-3xl glossy-card p-4 sm:p-5 min-w-0"
        >
          <div className="mb-4">
            <h2 className="text-sm sm:text-base font-extrabold text-[var(--text-primary)] flex items-center gap-2">
              <PieChartIcon className="w-4 h-4 text-[#FF8A24] shrink-0" aria-hidden="true" />
              <span className="truncate">{t('reports.breakdownTitle')}</span>
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">{t('reports.breakdownSub')}</p>
          </div>

          {!report.hasAnyData || pieSlices.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface-2)] px-4 py-8 text-center">
              <PieChartIcon className="w-8 h-8 text-[var(--text-muted)] mx-auto mb-2" aria-hidden="true" />
              <p className="text-sm font-bold text-[var(--text-primary)]">
                {t('reports.emptyYearTitle', { year: localizedYear })}
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)] max-w-xs mx-auto leading-relaxed">
                {t('reports.emptyYearDesc')}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="h-48 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieSlices}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      startAngle={90}
                      endAngle={-270}
                      innerRadius={48}
                      outerRadius={76}
                      paddingAngle={3}
                      isAnimationActive={false}
                    >
                      {pieSlices.map((entry) => (
                        <Cell key={entry.key} fill={getSliceColor(entry.key)} stroke="none" />
                      ))}
                    </Pie>
                    <Tooltip content={<BreakdownTooltip language={language} />} />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              {/* Clean Percentage & Amount Legend */}
              <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] pt-1">
                {report.breakdown.map((slice) => (
                  <div
                    key={slice.key}
                    className="flex items-center justify-between gap-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: getSliceColor(slice.key) }}
                        aria-hidden="true"
                      />
                      <span className="font-semibold text-[var(--text-primary)] truncate">{slice.name}</span>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
                      <span className="font-medium text-[var(--text-muted)]">
                        {formatNumberLocalized(slice.percentage, language, 1)}%
                      </span>
                      <span className="font-extrabold text-[var(--text-primary)]">
                        {formatCurrencyBDT(slice.value, language, 0)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </motion.section>
      </motion.div>
    </div>
  );
};
