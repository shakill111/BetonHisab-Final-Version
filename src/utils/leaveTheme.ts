import type { LeaveType } from '../types/rmg';

export interface LeaveCategoryTheme {
  // Dark Hero (Home Watch-Dial Card)
  gradFrom: string;
  gradTo: string;
  tipHex: string;
  track: string;
  barClass: string;
  dotClass: string;
  textClass: string;
  accentBarClass: string;
  glowFilter: string;
  spotlightClass: string;
  // Adaptive Light / Dark Surfaces (Leaves Page Cards & History List)
  cardClass: string;
  cardBarTrackClass: string;
  cardValueClass: string;
  cardCodeClass: string;
  cardDotClass: string;
}

export const LEAVE_CATEGORY_THEMES: Record<LeaveType, LeaveCategoryTheme> = {
  casual: {
    gradFrom: '#84CC16',
    gradTo: '#B8FF35',
    tipHex: '#B8FF35',
    track: 'rgba(255, 255, 255, 0.14)',
    barClass: 'bg-[#B8FF35]',
    dotClass: 'bg-[#B8FF35]',
    textClass: 'text-[#B8FF35]',
    accentBarClass: 'bg-[#B8FF35]',
    glowFilter: '',
    spotlightClass: 'bg-white/[0.07] border border-white/12',
    cardClass:
      'border border-[var(--border-subtle)] dark:border-[#B8FF35]/30 bg-[var(--bg-surface)] shadow-[var(--card-shadow)] dark:shadow-none',
    cardBarTrackClass: 'bg-[#84CC16]/16 dark:bg-[#B8FF35]/14',
    cardValueClass: 'text-[#3F6212] dark:text-[#B8FF35]',
    cardCodeClass: 'text-[#4D7C0F] dark:text-[#B8FF35]',
    cardDotClass: 'bg-[#65A30D] dark:bg-[#B8FF35]',
  },
  sick: {
    gradFrom: '#0EA5E9',
    gradTo: '#38BDF8',
    tipHex: '#38BDF8',
    track: 'rgba(255, 255, 255, 0.14)',
    barClass: 'bg-[#38BDF8]',
    dotClass: 'bg-[#38BDF8]',
    textClass: 'text-[#7DD3FC]',
    accentBarClass: 'bg-[#38BDF8]',
    glowFilter: '',
    spotlightClass: 'bg-white/[0.07] border border-white/12',
    cardClass:
      'border border-[var(--border-subtle)] dark:border-[#38BDF8]/30 bg-[var(--bg-surface)] shadow-[var(--card-shadow)] dark:shadow-none',
    cardBarTrackClass: 'bg-[#0EA5E9]/16 dark:bg-[#38BDF8]/14',
    cardValueClass: 'text-[#0369A1] dark:text-[#7DD3FC]',
    cardCodeClass: 'text-[#0284C7] dark:text-[#7DD3FC]',
    cardDotClass: 'bg-[#0EA5E9] dark:bg-[#38BDF8]',
  },
  annual: {
    gradFrom: '#10B981',
    gradTo: '#34D399',
    tipHex: '#34D399',
    track: 'rgba(255, 255, 255, 0.14)',
    barClass: 'bg-[#34D399]',
    dotClass: 'bg-[#34D399]',
    textClass: 'text-[#6EE7B7]',
    accentBarClass: 'bg-[#34D399]',
    glowFilter: '',
    spotlightClass: 'bg-white/[0.07] border border-white/12',
    cardClass:
      'border border-[var(--border-subtle)] dark:border-[#34D399]/30 bg-[var(--bg-surface)] shadow-[var(--card-shadow)] dark:shadow-none',
    cardBarTrackClass: 'bg-[#10B981]/16 dark:bg-[#34D399]/14',
    cardValueClass: 'text-[#047857] dark:text-[#6EE7B7]',
    cardCodeClass: 'text-[#059669] dark:text-[#6EE7B7]',
    cardDotClass: 'bg-[#10B981] dark:bg-[#34D399]',
  },
  maternity: {
    gradFrom: '#F43F5E',
    gradTo: '#FB7185',
    tipHex: '#FB7185',
    track: 'rgba(255, 255, 255, 0.14)',
    barClass: 'bg-[#FB7185]',
    dotClass: 'bg-[#FB7185]',
    textClass: 'text-[#FDA4AF]',
    accentBarClass: 'bg-[#FB7185]',
    glowFilter: '',
    spotlightClass: 'bg-white/[0.07] border border-white/12',
    cardClass:
      'border border-[var(--border-subtle)] dark:border-[#FB7185]/30 bg-[var(--bg-surface)] shadow-[var(--card-shadow)] dark:shadow-none',
    cardBarTrackClass: 'bg-[#F43F5E]/15 dark:bg-[#FB7185]/14',
    cardValueClass: 'text-[#BE123C] dark:text-[#FDA4AF]',
    cardCodeClass: 'text-[#E11D48] dark:text-[#FDA4AF]',
    cardDotClass: 'bg-[#F43F5E] dark:bg-[#FB7185]',
  },
  festival_holiday: {
    gradFrom: '#F59E0B',
    gradTo: '#FBBF24',
    tipHex: '#FBBF24',
    track: 'rgba(255, 255, 255, 0.14)',
    barClass: 'bg-[#FBBF24]',
    dotClass: 'bg-[#FBBF24]',
    textClass: 'text-[#FCD34D]',
    accentBarClass: 'bg-[#FBBF24]',
    glowFilter: '',
    spotlightClass: 'bg-white/[0.07] border border-white/12',
    cardClass:
      'border border-[var(--border-subtle)] dark:border-[#FBBF24]/30 bg-[var(--bg-surface)] shadow-[var(--card-shadow)] dark:shadow-none',
    cardBarTrackClass: 'bg-[#F59E0B]/16 dark:bg-[#FBBF24]/14',
    cardValueClass: 'text-[#B45309] dark:text-[#FCD34D]',
    cardCodeClass: 'text-[#D97706] dark:text-[#FCD34D]',
    cardDotClass: 'bg-[#F59E0B] dark:bg-[#FBBF24]',
  },
  compensatory_weekly_holiday: {
    gradFrom: '#8B5CF6',
    gradTo: '#A78BFA',
    tipHex: '#A78BFA',
    track: 'rgba(255, 255, 255, 0.14)',
    barClass: 'bg-[#A78BFA]',
    dotClass: 'bg-[#A78BFA]',
    textClass: 'text-[#C4B5FD]',
    accentBarClass: 'bg-[#A78BFA]',
    glowFilter: '',
    spotlightClass: 'bg-white/[0.07] border border-white/12',
    cardClass:
      'border border-[var(--border-subtle)] dark:border-[#A78BFA]/30 bg-[var(--bg-surface)] shadow-[var(--card-shadow)] dark:shadow-none',
    cardBarTrackClass: 'bg-[#8B5CF6]/16 dark:bg-[#A78BFA]/14',
    cardValueClass: 'text-[#6D28D9] dark:text-[#C4B5FD]',
    cardCodeClass: 'text-[#7C3AED] dark:text-[#C4B5FD]',
    cardDotClass: 'bg-[#8B5CF6] dark:bg-[#A78BFA]',
  },
  unpaid: {
    gradFrom: '#F97316',
    gradTo: '#FB923C',
    tipHex: '#FB923C',
    track: 'rgba(255, 255, 255, 0.14)',
    barClass: 'bg-[#FB923C]',
    dotClass: 'bg-[#FB923C]',
    textClass: 'text-[#FDBA74]',
    accentBarClass: 'bg-[#FB923C]',
    glowFilter: '',
    spotlightClass: 'bg-white/[0.07] border border-white/12',
    cardClass:
      'border border-[var(--border-subtle)] dark:border-[#FB923C]/30 bg-[var(--bg-surface)] shadow-[var(--card-shadow)] dark:shadow-none',
    cardBarTrackClass: 'bg-[#F97316]/16 dark:bg-[#FB923C]/14',
    cardValueClass: 'text-[#C2410C] dark:text-[#FDBA74]',
    cardCodeClass: 'text-[#EA580C] dark:text-[#FDBA74]',
    cardDotClass: 'bg-[#F97316] dark:bg-[#FB923C]',
  },
  custom: {
    gradFrom: '#14B8A6',
    gradTo: '#2DD4BF',
    tipHex: '#2DD4BF',
    track: 'rgba(255, 255, 255, 0.14)',
    barClass: 'bg-[#2DD4BF]',
    dotClass: 'bg-[#2DD4BF]',
    textClass: 'text-[#5EEAD4]',
    accentBarClass: 'bg-[#2DD4BF]',
    glowFilter: '',
    spotlightClass: 'bg-white/[0.07] border border-white/12',
    cardClass:
      'border border-[var(--border-subtle)] dark:border-[#2DD4BF]/30 bg-[var(--bg-surface)] shadow-[var(--card-shadow)] dark:shadow-none',
    cardBarTrackClass: 'bg-[#14B8A6]/16 dark:bg-[#2DD4BF]/14',
    cardValueClass: 'text-[#0F766E] dark:text-[#5EEAD4]',
    cardCodeClass: 'text-[#0D9488] dark:text-[#5EEAD4]',
    cardDotClass: 'bg-[#14B8A6] dark:bg-[#2DD4BF]',
  },
};

export function getLeaveCategoryTheme(type: LeaveType): LeaveCategoryTheme {
  return LEAVE_CATEGORY_THEMES[type] ?? LEAVE_CATEGORY_THEMES.custom;
}
