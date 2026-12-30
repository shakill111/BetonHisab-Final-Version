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
  'inline-flex items-center gap-1 rounded-badge border px-2 py-[3px] text-[10px] font-bold tracking-[0.01em] leading-[1.25] shadow-[0_1px_2px_rgba(9,13,10,0.12)]';

/** Compact variant for dense inline tags (e.g. Dashboard metric breakdowns, AUTO tags). */
export const APP_BADGE_COMPACT_BASE =
  'inline-flex items-center rounded-badge-sm border px-1.5 py-[2px] font-bold tracking-tight leading-[1.15]';

export const APP_BADGE_TONES: Record<AppBadgeTone, string> = {
  /** Official gazette, legally effective, primary verified brand badge (Obsidian + Neon Lime). */
  verified:
    'border-transparent bg-[#090D0A] text-[#B8FF35] dark:bg-[#B8FF35] dark:text-[#090D0A]',
  /** Confirmed, paid, resolved, verified source, adult 18+. */
  success:
    'border-transparent bg-[#059669] text-white dark:bg-[#10B981] dark:text-[#090D0A]',
  /** Draft proposal, in progress, scheduled/pending, estimated split. */
  warning:
    'border-transparent bg-[#F59E0B] text-[#090D0A] dark:bg-[#F59E0B] dark:text-[#090D0A]',
  /** Unverified PDF, demo mode, open ticket, night bill / peak highlight. */
  caution:
    'border-transparent bg-[#C2410C] text-white dark:bg-[#FF8A24] dark:text-[#090D0A]',
  /** Locked, urgent, overdue, blood group, error/rejected. */
  danger:
    'border-transparent bg-[#DC2626] text-white dark:bg-[#E5484D] dark:text-white',
  /** User entered, new ticket, weekly off, adolescent, informational. */
  info:
    'border-transparent bg-[#0284C7] text-white dark:bg-[#38BDF8] dark:text-[#090D0A]',
  /** Waiting status, alternative holiday link. */
  accent:
    'border-transparent bg-[#7C3AED] text-white dark:bg-[#A78BFA] dark:text-[#090D0A]',
  /** System default, closed, inactive, muted metadata. */
  neutral:
    'border-[var(--border-strong)] bg-[var(--bg-surface-2)] text-[var(--text-secondary)] shadow-none',
};

/**
 * High-contrast solid badge tones designed specifically for permanently dark
 * hero surfaces (e.g. DigitalIdCard, SettlementResultCard).
 */
export const APP_BADGE_ON_DARK_TONES = {
  verified: 'border-transparent bg-[#B8FF35] text-[#090D0A]',
  warning: 'border-transparent bg-[#F59E0B] text-[#090D0A]',
  caution: 'border-transparent bg-[#FF8A24] text-[#090D0A]',
  danger: 'border-transparent bg-[#E5484D] text-white',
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
