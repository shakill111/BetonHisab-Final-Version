/**
 * Centralized BetonHisab badge style tokens (Worker App + Admin Panel).
 * Enforces crisp, solid, high-contrast semantic categories across Light and Dark
 * themes — eliminating washed-out pastel translucent badge tints.
 */

export type AppBadgeTone =
  | 'verified'
  | 'success'
  | 'warning'
  | 'caution'
  | 'danger'
  | 'info'
  | 'accent'
  | 'neutral';

export const APP_BADGE_BASE =
  'app-shimmer-badge inline-flex items-center gap-1 rounded-badge border px-2 py-[3px] text-[10px] font-bold tracking-[0.01em] leading-[1.25]';

/** Compact variant for dense inline tags (e.g. Dashboard metric breakdowns, AUTO tags). */
export const APP_BADGE_COMPACT_BASE =
  'inline-flex items-center rounded-badge-sm border px-1.5 py-[2px] font-bold tracking-tight leading-[1.15] shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]';

export const APP_BADGE_TONES: Record<AppBadgeTone, string> = {
  /** Official gazette, legally effective, primary verified brand badge (Carbon + Neon Lime). */
  verified:
    'border-white/14 bg-gradient-to-b from-[#1C2029] to-[#0C0E12] text-[#B8FF35] dark:border-white/30 dark:from-[#C7FF59] dark:to-[#A8F21D] dark:text-[#0C0E12]',
  /** Confirmed, paid, resolved, verified source, adult 18+. */
  success:
    'border-white/20 bg-gradient-to-b from-[#059669] to-[#047857] text-white dark:from-[#34D399] dark:to-[#10B981] dark:text-[#0C0E12]',
  /** Draft proposal, in progress, scheduled/pending, estimated split. */
  warning:
    'border-white/25 bg-gradient-to-b from-[#FBBF24] to-[#F59E0B] text-[#0C0E12]',
  /** Unverified PDF, demo mode, open ticket, night bill / peak highlight. */
  caution:
    'border-white/20 bg-gradient-to-b from-[#EA580C] to-[#C2410C] text-white dark:from-[#FFA048] dark:to-[#F97316] dark:text-[#0C0E12]',
  /** Locked, urgent, overdue, blood group, error/rejected. */
  danger:
    'border-white/20 bg-gradient-to-b from-[#EF4444] to-[#DC2626] text-white dark:from-[#F05257] dark:to-[#DC2626] dark:text-white',
  /** User entered, new ticket, weekly off, adolescent, informational. */
  info:
    'border-white/20 bg-gradient-to-b from-[#0284C7] to-[#0369A1] text-white dark:from-[#7DD3FC] dark:to-[#38BDF8] dark:text-[#0C0E12]',
  /** Waiting status, alternative holiday link. */
  accent:
    'border-white/20 bg-gradient-to-b from-[#8B5CF6] to-[#6D28D9] text-white dark:from-[#C4B5FD] dark:to-[#A78BFA] dark:text-[#0C0E12]',
  /** System default, closed, inactive, muted metadata. */
  neutral:
    'border-black/10 bg-[#ECEFF4] text-[#1A1F28] dark:border-white/12 dark:bg-[#191D25] dark:text-[#B1BAC9] shadow-none',
};

/**
 * High-contrast solid badge tones designed specifically for permanently dark
 * hero surfaces (e.g. DigitalIdCard, SettlementResultCard).
 */
export const APP_BADGE_ON_DARK_TONES = {
  verified: 'border-white/30 bg-gradient-to-b from-[#C7FF59] to-[#A8F21D] text-[#0C0E12]',
  warning: 'border-white/25 bg-gradient-to-b from-[#FBBF24] to-[#F59E0B] text-[#0C0E12]',
  caution: 'border-white/25 bg-gradient-to-b from-[#FFA048] to-[#F97316] text-[#0C0E12]',
  danger: 'border-white/20 bg-gradient-to-b from-[#F05257] to-[#DC2626] text-white',
} as const;

export function getAppBadgeClass(tone: AppBadgeTone, extraClass = ''): string {
  return extraClass
    ? `${APP_BADGE_BASE} ${APP_BADGE_TONES[tone]} ${extraClass}`
    : `${APP_BADGE_BASE} ${APP_BADGE_TONES[tone]}`;
}

export function getScheduleBadgeTone(meta: {
  isLegallyEffective: boolean;
  isUnverified: boolean;
}): AppBadgeTone {
  if (meta.isLegallyEffective) return 'verified';
  if (meta.isUnverified) return 'caution';
  return 'warning';
}

/**
 * Admin Panel semantic badge tokens (Architectural Glass & Carbon Console).
 * Crisp neutral slate base + saturated jewel accents with machined specular bevel.
 */
export const ADMIN_BADGE_TONES = {
  success:
    'admin-shimmer-badge border border-white/20 bg-gradient-to-b from-[#059669] to-[#047857] text-white dark:from-[#34D399] dark:to-[#10B981] dark:text-[#07080A]',
  warning:
    'admin-shimmer-badge border border-white/25 bg-gradient-to-b from-[#FBBF24] to-[#F59E0B] text-[#07080A]',
  danger:
    'admin-shimmer-badge border border-white/20 bg-gradient-to-b from-[#F43F5E] to-[#E11D38] text-white dark:from-[#FF4762] dark:to-[#E11D38] dark:text-white',
  info:
    'admin-shimmer-badge border border-white/20 bg-gradient-to-b from-[#0284C7] to-[#0369A1] text-white dark:from-[#7DD3FC] dark:to-[#38BDF8] dark:text-[#07080A]',
  neutral:
    'border border-white/12 bg-gradient-to-b from-[#1E232D] to-[#11141B] text-white dark:from-[#2A313E] dark:to-[#1D222C] dark:text-[#F4F6FA] shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]',
  muted:
    'border border-black/10 bg-[#ECEEF2] text-[#1A1F28] dark:border-white/12 dark:bg-[#191D26] dark:text-[#A9B2C1]',
} as const;
