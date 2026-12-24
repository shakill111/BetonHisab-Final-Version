import type { LanguagePref } from '../types/rmg';
import { isCustomGradeId } from '../data/rmgReference';
import type { ModernSelectOptionAccent } from '../components/ModernSelect';

export type WageGradeRankKey = 'gold' | 'silver' | 'bronze' | 'emerald' | 'custom';

export interface WageGradeRankTheme extends ModernSelectOptionAccent {
  key: WageGradeRankKey;
  label_en: string;
  label_bn: string;
}

export function resolveWageGradeRankKey(gradeId: string | null | undefined): WageGradeRankKey {
  if (!gradeId) return 'custom';
  if (isCustomGradeId(gradeId)) return 'custom';
  if (gradeId === 'grade-1' || gradeId === 'staff-grade-1') return 'gold';
  if (gradeId === 'grade-2' || gradeId === 'staff-grade-2') return 'silver';
  if (gradeId === 'grade-3' || gradeId === 'staff-grade-3') return 'bronze';
  if (gradeId === 'grade-4' || gradeId === 'staff-grade-4') return 'emerald';
  return 'emerald';
}

const RANK_THEMES: Record<
  WageGradeRankKey,
  Omit<WageGradeRankTheme, 'chipText'> & { chip_en: string; chip_bn: string }
> = {
  gold: {
    key: 'gold',
    label_en: 'Gold',
    label_bn: 'গোল্ড',
    chip_en: 'G1',
    chip_bn: 'গ১',
    chipClass: 'grade-metal-gold text-[#3B2100]',
    selectedRowClass:
      'border-[#D99B00]/75 dark:border-[#FFD54F]/60 bg-[#F5B800]/12 dark:bg-[#F5B800]/12',
    idleRowClass:
      'border-[#D99B00]/22 dark:border-[#FFD54F]/18 bg-[var(--bg-surface)] hover:border-[#D99B00]/50 dark:hover:border-[#FFD54F]/45 hover:bg-[#F5B800]/6',
    badgeClass:
      'grade-metal-gold text-[#3B2100] border border-[#D99B00]/50',
    checkClass: 'grade-metal-gold text-[#3B2100]',
    triggerClass:
      'border-[#D99B00]/45 dark:border-[#FFD54F]/35 bg-[var(--bg-surface-2)]',
    openTriggerClass:
      'border-[#D99B00] dark:border-[#FFD54F] bg-[var(--bg-surface)]',
    textClass: 'text-[#8A5A00] dark:text-[#FFD84D]',
  },
  silver: {
    key: 'silver',
    label_en: 'Silver',
    label_bn: 'সিলভার',
    chip_en: 'G2',
    chip_bn: 'গ২',
    chipClass: 'grade-metal-silver text-[#1E293B]',
    selectedRowClass:
      'border-[#64748B]/70 dark:border-[#CBD5E1]/55 bg-[#94A3B8]/14 dark:bg-[#CBD5E1]/10',
    idleRowClass:
      'border-[#94A3B8]/28 dark:border-[#CBD5E1]/18 bg-[var(--bg-surface)] hover:border-[#64748B]/55 dark:hover:border-[#E2E8F0]/40 hover:bg-[#94A3B8]/8',
    badgeClass:
      'grade-metal-silver text-[#0F172A] border border-[#94A3B8]/60',
    checkClass: 'grade-metal-silver text-[#0F172A]',
    triggerClass:
      'border-[#94A3B8]/50 dark:border-[#CBD5E1]/35 bg-[var(--bg-surface-2)]',
    openTriggerClass:
      'border-[#64748B] dark:border-[#E2E8F0] bg-[var(--bg-surface)]',
    textClass: 'text-[#334155] dark:text-[#E2E8F0]',
  },
  bronze: {
    key: 'bronze',
    label_en: 'Bronze',
    label_bn: 'ব্রোঞ্জ',
    chip_en: 'G3',
    chip_bn: 'গ৩',
    chipClass: 'grade-metal-bronze text-[#FFF7ED]',
    selectedRowClass:
      'border-[#CD7F32]/75 dark:border-[#F4A261]/60 bg-[#CD7F32]/12 dark:bg-[#CD7F32]/14',
    idleRowClass:
      'border-[#CD7F32]/24 dark:border-[#F4A261]/18 bg-[var(--bg-surface)] hover:border-[#CD7F32]/50 dark:hover:border-[#F4A261]/45 hover:bg-[#CD7F32]/6',
    badgeClass:
      'grade-metal-bronze text-[#FFF7ED] border border-[#A65E1E]/60',
    checkClass: 'grade-metal-bronze text-[#FFF7ED]',
    triggerClass:
      'border-[#CD7F32]/45 dark:border-[#F4A261]/35 bg-[var(--bg-surface-2)]',
    openTriggerClass:
      'border-[#B45309] dark:border-[#F4A261] bg-[var(--bg-surface)]',
    textClass: 'text-[#8C3D0E] dark:text-[#F4A261]',
  },
  emerald: {
    key: 'emerald',
    label_en: 'Base Floor',
    label_bn: 'বেস গ্রেড',
    chip_en: 'G4',
    chip_bn: 'গ৪',
    chipClass: 'grade-metal-emerald text-[#090D0A]',
    selectedRowClass:
      'border-[#67C500]/75 dark:border-[#B8FF35]/55 bg-[#7CE600]/12 dark:bg-[#B8FF35]/10',
    idleRowClass:
      'border-[#67C500]/24 dark:border-[#B8FF35]/16 bg-[var(--bg-surface)] hover:border-[#67C500]/55 dark:hover:border-[#B8FF35]/40 hover:bg-[#7CE600]/6',
    badgeClass:
      'grade-metal-emerald text-[#090D0A] border border-[#67C500]/55',
    checkClass: 'grade-metal-emerald text-[#090D0A]',
    triggerClass:
      'border-[#67C500]/45 dark:border-[#B8FF35]/30 bg-[var(--bg-surface-2)]',
    openTriggerClass:
      'border-[#67C500] dark:border-[#B8FF35] bg-[var(--bg-surface)]',
    textClass: 'text-[#3F6B00] dark:text-[#B8FF35]',
  },
  custom: {
    key: 'custom',
    label_en: 'Custom',
    label_bn: 'কাস্টম',
    chip_en: '★',
    chip_bn: '★',
    chipClass: 'grade-metal-custom text-[#04141D]',
    selectedRowClass:
      'border-[#0EA5E9]/70 dark:border-[#38BDF8]/55 bg-[#0EA5E9]/10 dark:bg-[#38BDF8]/10',
    idleRowClass:
      'border-[#0EA5E9]/22 dark:border-[#38BDF8]/16 bg-[var(--bg-surface)] hover:border-[#0EA5E9]/50 dark:hover:border-[#38BDF8]/40 hover:bg-[#0EA5E9]/6',
    badgeClass:
      'grade-metal-custom text-[#04141D] border border-[#0284C7]/50',
    checkClass: 'grade-metal-custom text-[#04141D]',
    triggerClass:
      'border-[#0EA5E9]/45 dark:border-[#38BDF8]/35 bg-[var(--bg-surface-2)]',
    openTriggerClass:
      'border-[#0EA5E9] dark:border-[#38BDF8] bg-[var(--bg-surface)]',
    textClass: 'text-[#0369A1] dark:text-[#38BDF8]',
  },
};

export function getWageGradeRankTheme(
  gradeId: string | null | undefined,
  language: LanguagePref
): WageGradeRankTheme {
  const key = resolveWageGradeRankKey(gradeId);
  const spec = RANK_THEMES[key];
  const isStaffGrade = typeof gradeId === 'string' && gradeId.startsWith('staff-grade-');
  const staffNum = isStaffGrade ? gradeId.slice('staff-grade-'.length) : '';
  const chipText =
    isStaffGrade && /^[1-4]$/.test(staffNum)
      ? language === 'bn'
        ? `খ${['০', '১', '২', '৩', '৪'][Number(staffNum)]}`
        : `E${staffNum}`
      : language === 'bn'
        ? spec.chip_bn
        : spec.chip_en;
  return {
    key: spec.key,
    label_en: spec.label_en,
    label_bn: spec.label_bn,
    chipText,
    chipClass: spec.chipClass,
    selectedRowClass: spec.selectedRowClass,
    idleRowClass: spec.idleRowClass,
    badgeClass: spec.badgeClass,
    checkClass: spec.checkClass,
    triggerClass: spec.triggerClass,
    openTriggerClass: spec.openTriggerClass,
    textClass: spec.textClass,
  };
}
