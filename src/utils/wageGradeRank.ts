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
    selectedRowClass: 'bg-[var(--bg-surface-2)]',
    idleRowClass: 'bg-transparent hover:bg-[var(--bg-surface-2)]/55',
    badgeClass: 'bg-transparent text-[var(--text-primary)]',
    checkClass: 'grade-metal-gold text-[#3B2100]',
    triggerClass: '',
    openTriggerClass: 'border-[#3E8E00] dark:border-[#B8FF35] shadow-[0_1px_0_0_#3E8E00] dark:shadow-[0_1px_0_0_#B8FF35]',
    textClass: 'text-[var(--text-primary)]',
  },
  silver: {
    key: 'silver',
    label_en: 'Silver',
    label_bn: 'সিলভার',
    chip_en: 'G2',
    chip_bn: 'গ২',
    chipClass: 'grade-metal-silver text-[#1E293B]',
    selectedRowClass: 'bg-[var(--bg-surface-2)]',
    idleRowClass: 'bg-transparent hover:bg-[var(--bg-surface-2)]/55',
    badgeClass: 'bg-transparent text-[var(--text-primary)]',
    checkClass: 'grade-metal-silver text-[#0F172A]',
    triggerClass: '',
    openTriggerClass: 'border-[#3E8E00] dark:border-[#B8FF35] shadow-[0_1px_0_0_#3E8E00] dark:shadow-[0_1px_0_0_#B8FF35]',
    textClass: 'text-[var(--text-primary)]',
  },
  bronze: {
    key: 'bronze',
    label_en: 'Bronze',
    label_bn: 'ব্রোঞ্জ',
    chip_en: 'G3',
    chip_bn: 'গ৩',
    chipClass: 'grade-metal-bronze text-[#FFF7ED]',
    selectedRowClass: 'bg-[var(--bg-surface-2)]',
    idleRowClass: 'bg-transparent hover:bg-[var(--bg-surface-2)]/55',
    badgeClass: 'bg-transparent text-[var(--text-primary)]',
    checkClass: 'grade-metal-bronze text-[#FFF7ED]',
    triggerClass: '',
    openTriggerClass: 'border-[#3E8E00] dark:border-[#B8FF35] shadow-[0_1px_0_0_#3E8E00] dark:shadow-[0_1px_0_0_#B8FF35]',
    textClass: 'text-[var(--text-primary)]',
  },
  emerald: {
    key: 'emerald',
    label_en: 'Base Floor',
    label_bn: 'বেস গ্রেড',
    chip_en: 'G4',
    chip_bn: 'গ৪',
    chipClass: 'grade-metal-emerald text-[#090D0A]',
    selectedRowClass: 'bg-[var(--bg-surface-2)]',
    idleRowClass: 'bg-transparent hover:bg-[var(--bg-surface-2)]/55',
    badgeClass: 'bg-transparent text-[var(--text-primary)]',
    checkClass: 'grade-metal-emerald text-[#090D0A]',
    triggerClass: '',
    openTriggerClass: 'border-[#3E8E00] dark:border-[#B8FF35] shadow-[0_1px_0_0_#3E8E00] dark:shadow-[0_1px_0_0_#B8FF35]',
    textClass: 'text-[var(--text-primary)]',
  },
  custom: {
    key: 'custom',
    label_en: 'Custom',
    label_bn: 'কাস্টম',
    chip_en: '★',
    chip_bn: '★',
    chipClass: 'grade-metal-custom text-[#04141D]',
    selectedRowClass: 'bg-[var(--bg-surface-2)]',
    idleRowClass: 'bg-transparent hover:bg-[var(--bg-surface-2)]/55',
    badgeClass: 'bg-transparent text-[var(--text-primary)]',
    checkClass: 'grade-metal-custom text-[#04141D]',
    triggerClass: '',
    openTriggerClass: 'border-[#3E8E00] dark:border-[#B8FF35] shadow-[0_1px_0_0_#3E8E00] dark:shadow-[0_1px_0_0_#B8FF35]',
    textClass: 'text-[var(--text-primary)]',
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
