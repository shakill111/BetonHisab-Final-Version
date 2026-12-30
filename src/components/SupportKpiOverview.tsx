import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Bug,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Inbox,
  LifeBuoy,
  MessageSquarePlus,
  Reply,
} from 'lucide-react';
import type { LanguagePref } from '../types/rmg';
import { formatNumberLocalized } from '../utils/dateHelpers';
import {
  formatTicketAge,
  type WorkerSupportKpis,
  type WorkerUnreadSummary,
} from '../utils/supportHelpers';

export type SupportQuickFilterKey = 'all' | 'active' | 'replied' | 'resolved';
export type SupportCategoryGroupFilter = 'all' | 'group_support' | 'group_feedback' | 'bug_report';

interface SupportKpiOverviewProps {
  variant: 'full' | 'compact';
  kpis: WorkerSupportKpis;
  unread: WorkerUnreadSummary;
  language: LanguagePref;
  activeQuickFilter?: SupportQuickFilterKey;
  activeCategoryFilter?: string;
  onSelectQuickFilter: (next: SupportQuickFilterKey) => void;
  onSelectCategoryGroup?: (group: SupportCategoryGroupFilter) => void;
  onOpenMyTickets?: () => void;
}

const ResolutionRing: React.FC<{
  percent: number;
  size: number;
  strokeWidth: number;
  language: LanguagePref;
  compact?: boolean;
}> = ({ percent, size, strokeWidth, language, compact = false }) => {
  const prefersReducedMotion = useReducedMotion();
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);

  return (
    <div
      className="relative shrink-0 inline-flex items-center justify-center"
      style={{ width: size, height: size }}
      role="img"
      aria-label={
        language === 'bn'
          ? `সমাধান হার ${formatNumberLocalized(clamped, language)} শতাংশ`
          : `Resolution rate ${clamped}%`
      }
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.12)"
          strokeWidth={strokeWidth}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#B8FF35"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={prefersReducedMotion ? { strokeDashoffset: dashOffset } : { strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: dashOffset }}
          transition={
            prefersReducedMotion
              ? { duration: 0 }
              : { type: 'spring', stiffness: 180, damping: 26, mass: 0.9 }
          }
        />
      </svg>
      <span
        className={`absolute inset-0 flex items-center justify-center font-bold tabular-nums text-white ${
          compact ? 'text-[10.5px]' : 'text-[15px]'
        }`}
      >
        {formatNumberLocalized(clamped, language)}%
      </span>
    </div>
  );
};

export const SupportKpiOverview: React.FC<SupportKpiOverviewProps> = ({
  variant,
  kpis,
  unread,
  language,
  activeQuickFilter = 'all',
  activeCategoryFilter = 'all',
  onSelectQuickFilter,
  onSelectCategoryGroup,
  onOpenMyTickets,
}) => {
  const isBn = language === 'bn';
  const lastUpdatedText = kpis.lastUpdatedAt ? formatTicketAge(kpis.lastUpdatedAt, isBn) : '';

  if (variant === 'compact') {
    return (
      <div className="rounded-card bg-[#0C0E12] border border-[#B8FF35]/20 px-3.5 py-3 text-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onOpenMyTickets?.()}
            className="flex items-center gap-3 min-w-0 text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF35] rounded-control"
          >
            <ResolutionRing
              percent={kpis.resolutionRate}
              size={42}
              strokeWidth={4}
              language={language}
              compact
            />
            <div className="min-w-0">
              <p className="text-[12.5px] font-bold text-white leading-tight truncate">
                {isBn ? 'আপনার টিকেট ও সমাধান হার' : 'Your Ticket Overview'}
              </p>
              <p className="mt-0.5 text-[11px] text-white/70 tabular-nums truncate">
                {isBn
                  ? `${formatNumberLocalized(kpis.resolvedCount, language)}/${formatNumberLocalized(kpis.total, language)} সমাধান · উত্তর হার ${formatNumberLocalized(kpis.responseRate, language)}%`
                  : `${kpis.resolvedCount}/${kpis.total} resolved · ${kpis.responseRate}% replied`}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2 ml-auto">
            {(
              [
                {
                  key: 'active' as const,
                  label: isBn ? 'সক্রিয়' : 'Active',
                  value: kpis.activeCount,
                  tone: 'text-[#FFA754]',
                },
                {
                  key: 'replied' as const,
                  label: isBn ? 'উত্তর' : 'Replied',
                  value: kpis.repliedCount,
                  tone: 'text-[#B8FF35]',
                },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => onSelectQuickFilter(item.key)}
                className="min-h-[40px] rounded-control bg-white/[0.06] hover:bg-white/[0.11] px-2.5 py-1.5 flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <span className={`text-[13px] font-bold tabular-nums leading-none ${item.tone}`}>
                  {formatNumberLocalized(item.value, language)}
                </span>
                <span className="text-[11px] font-semibold text-white/75">{item.label}</span>
              </button>
            ))}

            <button
              type="button"
              onClick={() => onOpenMyTickets?.()}
              aria-label={isBn ? 'সব টিকেট দেখুন' : 'View all tickets'}
              className="min-h-[40px] rounded-control bg-[#B8FF35]/12 hover:bg-[#B8FF35]/20 border border-[#B8FF35]/30 px-2.5 py-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-[#B8FF35] transition-colors whitespace-nowrap"
            >
              {unread.totalUnread > 0 ? (
                <span className="tabular-nums">
                  {isBn
                    ? `${formatNumberLocalized(unread.totalUnread, language)} নতুন`
                    : `${unread.totalUnread} new`}
                </span>
              ) : (
                <span>{isBn ? 'দেখুন' : 'View'}</span>
              )}
              <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  const totalSafe = Math.max(1, kpis.total);
  const supportPct = Math.round((kpis.supportCount / totalSafe) * 100);
  const feedbackPct = Math.round((kpis.feedbackCount / totalSafe) * 100);
  const bugPct = Math.max(0, 100 - supportPct - feedbackPct);

  const kpiCards: Array<{
    key: SupportQuickFilterKey;
    label: string;
    value: number;
    hint: string;
    icon: React.ComponentType<{ className?: string }>;
    valueTone: string;
    iconBoxTone: string;
  }> = [
    {
      key: 'all',
      label: isBn ? 'মোট টিকেট' : 'Total Tickets',
      value: kpis.total,
      hint: isBn
        ? `বাগ ${formatNumberLocalized(kpis.bugCount, language)} · ফিডব্যাক ${formatNumberLocalized(kpis.feedbackCount, language)}`
        : `${kpis.bugCount} bugs · ${kpis.feedbackCount} feedback`,
      icon: Inbox,
      valueTone: 'text-[var(--text-primary)]',
      iconBoxTone: 'bg-[var(--bg-surface-2)] text-[var(--text-primary)]',
    },
    {
      key: 'active',
      label: isBn ? 'চলমান / সক্রিয়' : 'Active',
      value: kpis.activeCount,
      hint:
        kpis.urgentOpenCount > 0
          ? isBn
            ? `${formatNumberLocalized(kpis.urgentOpenCount, language)}টি জরুরি / বেশি গুরুত্ব`
            : `${kpis.urgentOpenCount} high / urgent`
          : isBn
            ? 'পর্যালোচনায় আছে'
            : 'Under review',
      icon: Clock3,
      valueTone: 'text-[#A64700] dark:text-[#FF9E44]',
      iconBoxTone: 'bg-[#FF8A24]/14 text-[#A64700] dark:text-[#FF9E44]',
    },
    {
      key: 'replied',
      label: isBn ? 'উত্তর এসেছে' : 'Replied',
      value: kpis.repliedCount,
      hint:
        unread.unreadReplies > 0
          ? isBn
            ? `${formatNumberLocalized(unread.unreadReplies, language)}টি নতুন উত্তর`
            : `${unread.unreadReplies} unread ${unread.unreadReplies === 1 ? 'reply' : 'replies'}`
          : isBn
            ? `উত্তর হার ${formatNumberLocalized(kpis.responseRate, language)}%`
            : `${kpis.responseRate}% response rate`,
      icon: Reply,
      valueTone: 'text-[#2E7D00] dark:text-[#B8FF35]',
      iconBoxTone: 'bg-[#75E900]/16 text-[#2E7D00] dark:text-[#B8FF35]',
    },
    {
      key: 'resolved',
      label: isBn ? 'সমাধান হয়েছে' : 'Resolved',
      value: kpis.resolvedCount,
      hint: isBn
        ? `সমাধান হার ${formatNumberLocalized(kpis.resolutionRate, language)}%`
        : `${kpis.resolutionRate}% resolved`,
      icon: CheckCircle2,
      valueTone: 'text-[#1D4ED8] dark:text-[#60A5FA]',
      iconBoxTone: 'bg-[#3B82F6]/14 text-[#1D4ED8] dark:text-[#60A5FA]',
    },
  ];

  const categories: Array<{
    group: SupportCategoryGroupFilter;
    label: string;
    count: number;
    pct: number;
    barClass: string;
    swatchClass: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      group: 'group_support',
      label: isBn ? 'সাপোর্ট' : 'Support',
      count: kpis.supportCount,
      pct: kpis.supportCount > 0 ? Math.max(4, supportPct) : 0,
      barClass: 'bg-[#B8FF35]',
      swatchClass: 'bg-[#B8FF35]',
      icon: LifeBuoy,
    },
    {
      group: 'group_feedback',
      label: isBn ? 'ফিডব্যাক' : 'Feedback',
      count: kpis.feedbackCount,
      pct: kpis.feedbackCount > 0 ? Math.max(4, feedbackPct) : 0,
      barClass: 'bg-[#60A5FA]',
      swatchClass: 'bg-[#60A5FA]',
      icon: MessageSquarePlus,
    },
    {
      group: 'bug_report',
      label: isBn ? 'বাগ রিপোর্ট' : 'Bugs',
      count: kpis.bugCount,
      pct: kpis.bugCount > 0 ? Math.max(4, bugPct) : 0,
      barClass: 'bg-[#FF8A24]',
      swatchClass: 'bg-[#FF8A24]',
      icon: Bug,
    },
  ];

  return (
    <section
      aria-label={isBn ? 'আপনার সাপোর্ট KPI সারসংক্ষেপ' : 'Your support KPI overview'}
      className="space-y-3"
    >
      {/* Hero Resolution & Category Distribution Card */}
      <div className="relative overflow-hidden rounded-card bg-[#0C0E12] border border-[#B8FF35]/20 p-4 sm:p-5 text-white shadow-sm">
        <div className="relative flex flex-col lg:flex-row lg:items-center gap-4 lg:gap-6">
          {/* Left: Ring + Overview Text */}
          <div className="flex items-center gap-3.5 min-w-0 lg:flex-1">
            <ResolutionRing
              percent={kpis.resolutionRate}
              size={68}
              strokeWidth={6}
              language={language}
            />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold text-[#B8FF35]/90 leading-none">
                {isBn ? 'সমাধানের অগ্রগতি' : 'Resolution Progress'}
              </p>
              <h2 className="mt-1.5 text-base sm:text-[17px] font-bold tracking-tight text-white leading-snug">
                {isBn
                  ? `${formatNumberLocalized(kpis.total, language)}টির মধ্যে ${formatNumberLocalized(kpis.resolvedCount, language)}টি টিকেট সমাধান হয়েছে`
                  : `${kpis.resolvedCount} of ${kpis.total} tickets resolved`}
              </h2>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-white/65 tabular-nums">
                <span>
                  {isBn
                    ? `উত্তর হার ${formatNumberLocalized(kpis.responseRate, language)}%`
                    : `${kpis.responseRate}% response rate`}
                </span>
                {lastUpdatedText && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      {isBn ? `সর্বশেষ আপডেট ${lastUpdatedText}` : `Updated ${lastUpdatedText}`}
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>

          {/* Right: Interactive Category Breakdown Bar */}
          <div className="lg:w-[300px] xl:w-[330px] shrink-0 space-y-2.5 pt-3 lg:pt-0 border-t border-white/10 lg:border-t-0 lg:border-l lg:pl-6">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-white/75">
                {isBn ? 'বিভাগ অনুযায়ী বিভাজন' : 'Breakdown by Category'}
              </span>
              {activeCategoryFilter !== 'all' && onSelectCategoryGroup && (
                <button
                  type="button"
                  onClick={() => onSelectCategoryGroup('all')}
                  className="font-bold text-[#B8FF35] hover:underline whitespace-nowrap"
                >
                  {isBn ? 'সব দেখান' : 'Show all'}
                </button>
              )}
            </div>

            <div
              className="flex h-2 w-full overflow-hidden rounded-full bg-white/10 gap-0.5"
              role="img"
              aria-label={
                isBn
                  ? `সাপোর্ট ${kpis.supportCount}, ফিডব্যাক ${kpis.feedbackCount}, বাগ ${kpis.bugCount}`
                  : `Support ${kpis.supportCount}, Feedback ${kpis.feedbackCount}, Bugs ${kpis.bugCount}`
              }
            >
              {categories.map((cat) =>
                cat.count > 0 ? (
                  <div
                    key={cat.group}
                    className={`h-full transition-[transform,opacity,background-color,color,border-color] duration-300 ${cat.barClass} ${
                      activeCategoryFilter !== 'all' && activeCategoryFilter !== cat.group
                        ? 'opacity-35'
                        : 'opacity-100'
                    }`}
                    style={{ width: `${cat.pct}%` }}
                  />
                ) : null
              )}
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {categories.map((cat) => {
                const isSelected = activeCategoryFilter === cat.group;
                const CatIcon = cat.icon;
                return (
                  <button
                    key={cat.group}
                    type="button"
                    onClick={() => onSelectCategoryGroup?.(isSelected ? 'all' : cat.group)}
                    className={`min-h-[40px] rounded-control px-2 py-1.5 text-left transition-colors ${
                      isSelected
                        ? 'bg-white/15 text-white ring-1 ring-[#B8FF35]/60'
                        : 'bg-white/[0.05] text-white/80 hover:bg-white/[0.10]'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 text-[10.5px] font-medium text-white/70">
                      <span className={`h-2 w-2 rounded-full shrink-0 ${cat.swatchClass}`} aria-hidden="true" />
                      <CatIcon className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />
                      <span className="truncate">{cat.label}</span>
                    </span>
                    <span className="mt-0.5 block text-[13px] font-bold tabular-nums leading-tight text-white">
                      {formatNumberLocalized(cat.count, language)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* 4-Column Interactive KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {kpiCards.map((item) => {
          const isActive = activeQuickFilter === item.key;
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              aria-pressed={isActive}
              onClick={() => onSelectQuickFilter(item.key)}
              className={`min-h-[96px] rounded-card p-3.5 text-left app-press border flex flex-col justify-between gap-2 ${
                isActive
                  ? 'glossy-hero border-[#B8FF35]/55 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_10px_24px_-12px_rgba(0,0,0,0.45)]'
                  : 'app-kpi-card border-[var(--border-subtle)] hover:border-[#75E900]/45'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-[11.5px] font-bold truncate ${
                    isActive ? 'text-white/85' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {item.label}
                </span>
                <span
                  className={`app-icon-gloss flex h-7 w-7 shrink-0 items-center justify-center rounded-chip ${
                    isActive ? 'bg-gradient-to-b from-[#C7FF59] to-[#A8F21D] text-[#0C0E12]' : item.iconBoxTone
                  }`}
                  aria-hidden="true"
                >
                  <Icon className="h-3.5 w-3.5" />
                </span>
              </div>

              <div>
                <span
                  className={`block text-2xl font-bold tabular-nums leading-none tracking-tight ${
                    isActive ? 'text-[#B8FF35]' : item.valueTone
                  }`}
                >
                  {formatNumberLocalized(item.value, language)}
                </span>
                <span
                  className={`mt-1.5 block text-[11px] font-medium leading-tight truncate ${
                    isActive ? 'text-white/70' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {item.hint}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
