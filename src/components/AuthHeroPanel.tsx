import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Award,
  Calculator,
  CalendarCheck2,
  CalendarOff,
  Clock,
  FileText,
  PhoneCall,
  Scale,
  type LucideIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toBengaliDigits } from '../utils/dateHelpers';

type HeroFeatureKey =
  | 'ledger'
  | 'attendance'
  | 'ot'
  | 'slip'
  | 'leave'
  | 'grades'
  | 'settlement'
  | 'helpline';

interface HeroFeatureItem {
  key: HeroFeatureKey;
  icon: LucideIcon;
  shortTitle: string;
  title: string;
  desc: string;
  caption: string;
  accent: string;
  tileBg: string;
  tileBorder: string;
  stageTint: string;
}

const SETTLE_EASE = [0.16, 1, 0.3, 1] as const;
const AUTO_ADVANCE_MS = 4600;
const MANUAL_HOLD_MS = 6500;
const SWIPE_THRESHOLD_PX = 36;

const positiveMod = (n: number, m: number) => ((n % m) + m) % m;

/**
 * Bespoke miniature UI preview rendered inside the Live Showcase Viewport.
 * Uses only official statutory formulas, real reference values from rmgReference.ts,
 * and neutral visual proportions — zero fake personal payroll claims.
 */
const FeatureLiveScene: React.FC<{
  featureKey: HeroFeatureKey;
  isBn: boolean;
  reduced: boolean;
  accent: string;
  t: (k: string) => string;
}> = ({ featureKey, isBn, reduced, accent, t }) => {
  const n = (v: number | string) => (isBn ? toBengaliDigits(v) : String(v));
  const numFont = isBn ? 'font-sans' : 'font-mono';

  switch (featureKey) {
    case 'ledger': {
      const bars = [
        { label: isBn ? 'মূল মজুরি' : 'Basic', pct: 0.56, color: '#B8FF35' },
        { label: isBn ? 'বাড়িভাড়া' : 'House Rent', pct: 0.28, color: '#75E900' },
        { label: isBn ? 'চিকিৎসা ও ভাতা' : 'Allowances', pct: 0.16, color: '#526A58' },
      ];
      return (
        <div className="space-y-3">
          <div className="flex items-end justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
            <div>
              <p className="text-[11px] font-medium text-[#95A498]">
                {isBn ? 'সরকারি ওভারটাইম সূত্র · ধারা ১০৮' : 'Statutory OT Formula · Sec. 108'}
              </p>
              <p className={`mt-1 ${numFont} tabular-nums text-[22px] sm:text-[25px] font-bold tracking-tight leading-none text-white`}>
                {t('auth.heroLedgerMetric')}
              </p>
            </div>
            <span
              className="text-[11px] font-bold tabular-nums shrink-0"
              style={{ color: accent }}
            >
              {n('2')}×
            </span>
          </div>
          <div className="space-y-2">
            {bars.map((bar, i) => (
              <div key={bar.label} className="grid grid-cols-[92px_1fr_36px] items-center gap-2.5">
                <span className="text-[11px] font-medium text-[#C2CEC4] truncate">{bar.label}</span>
                <div className="h-2 rounded-full bg-white/[0.07] overflow-hidden">
                  <motion.div
                    initial={reduced ? false : { scaleX: 0 }}
                    animate={{ scaleX: bar.pct }}
                    transition={{ duration: 0.45, delay: i * 0.06, ease: SETTLE_EASE }}
                    className="h-full w-full origin-left rounded-full"
                    style={{ backgroundColor: bar.color }}
                  />
                </div>
                <span className={`${numFont} tabular-nums text-[11px] text-[#95A498] text-right`}>
                  {n(Math.round(bar.pct * 100))}%
                </span>
              </div>
            ))}
          </div>
        </div>
      );
    }

    case 'attendance': {
      // 14-day compact calendar matrix (2 weeks, Sat–Fri)
      const dayNames = isBn
        ? ['শনি', 'রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র']
        : ['S', 'S', 'M', 'T', 'W', 'T', 'F'];
      const cells: Array<{ d: number; kind: 'p' | 'ot' | 'off' | 'lv' | 'ab' }> = [
        { d: 1, kind: 'p' },
        { d: 2, kind: 'p' },
        { d: 3, kind: 'p' },
        { d: 4, kind: 'p' },
        { d: 5, kind: 'lv' },
        { d: 6, kind: 'p' },
        { d: 7, kind: 'off' },
        { d: 8, kind: 'p' },
        { d: 9, kind: 'p' },
        { d: 10, kind: 'p' },
        { d: 11, kind: 'p' },
        { d: 12, kind: 'p' },
        { d: 13, kind: 'ab' },
        { d: 14, kind: 'ot' },
      ];
      const cellStyle = (kind: string) => {
        if (kind === 'p') return 'bg-[#38BDF8]/20 text-[#9ADFFF] border-[#38BDF8]/35';
        if (kind === 'ot') return 'bg-[#FF8A24]/25 text-[#FFC085] border-[#FF8A24]/45';
        if (kind === 'lv') return 'bg-[#2DD4BF]/20 text-[#86ECE0] border-[#2DD4BF]/35';
        if (kind === 'ab') return 'bg-[#FB7185]/18 text-[#FDA4AF] border-[#FB7185]/35';
        return 'bg-white/[0.04] text-[#8B988E] border-white/[0.08]';
      };
      return (
        <div className="space-y-2.5">
          <div className="grid grid-cols-7 gap-1 text-center">
            {dayNames.map((dn, idx) => (
              <span key={idx} className="text-[10.5px] font-semibold text-[#8C9B8F]">
                {dn}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {cells.map((cell, i) => (
              <motion.div
                key={cell.d}
                initial={reduced ? false : { opacity: 0, scale: 0.88 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.24, delay: i * 0.018, ease: SETTLE_EASE }}
                className={`h-8 sm:h-9 rounded-[8px] border flex items-center justify-center ${numFont} tabular-nums text-[12px] font-bold ${cellStyle(cell.kind)}`}
              >
                {n(cell.d)}
              </motion.div>
            ))}
          </div>
          <div className="flex items-center justify-between gap-2 pt-1 text-[10.5px] font-medium text-[#A2B0A5]">
            <span className="truncate">{isBn ? 'উপস্থিত · ছুটি · শুক্রবার ওটি' : 'Present · Leave · Friday OT'}</span>
            <span className="text-[#38BDF8] font-semibold shrink-0">{t('auth.heroAttMetric')}</span>
          </div>
        </div>
      );
    }

    case 'ot': {
      const bars = [
        { day: isBn ? 'শ' : 'S', h: 0.55 },
        { day: isBn ? 'র' : 'S', h: 0.8 },
        { day: isBn ? 'সো' : 'M', h: 0.6 },
        { day: isBn ? 'ম' : 'T', h: 0.95 },
        { day: isBn ? 'বু' : 'W', h: 0.72 },
        { day: isBn ? 'বৃ' : 'T', h: 0.5 },
        { day: isBn ? 'শু' : 'F', h: 1.0 },
      ];
      return (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-medium text-[#9BA99E]">
                {isBn ? 'সাপ্তাহিক ওভারটাইম চিত্র' : 'Weekly Overtime Rhythm'}
              </p>
              <p className="text-[13.5px] font-bold text-white leading-snug mt-0.5">
                {t('auth.heroOtMetric')}
              </p>
            </div>
            <div className="flex items-center gap-2 text-[11px] font-semibold text-[#FFB36B]">
              <span>{t('auth.heroPayOt')}</span>
              <span aria-hidden="true" className="text-[#56635A]">·</span>
              <span>{t('auth.heroPayBills')}</span>
            </div>
          </div>
          <div className="grid grid-cols-7 items-end gap-2 h-[74px] pt-2">
            {bars.map((bar, i) => (
              <div key={i} className="flex flex-col items-center gap-1.5 h-full justify-end">
                <motion.div
                  initial={reduced ? false : { scaleY: 0 }}
                  animate={{ scaleY: bar.h }}
                  transition={{ duration: 0.42, delay: i * 0.04, ease: SETTLE_EASE }}
                  className="w-full max-w-[26px] h-[52px] origin-bottom rounded-t-[6px]"
                  style={{
                    background:
                      i === 6
                        ? 'linear-gradient(180deg, #FF8A24 0%, #B85200 100%)'
                        : 'linear-gradient(180deg, #FFB36B 0%, rgba(255,138,36,0.35) 100%)',
                  }}
                />
                <span className="text-[10.5px] font-semibold text-[#94A397] leading-none">{bar.day}</span>
              </div>
            ))}
          </div>
        </div>
      );
    }

    case 'slip': {
      const rows = [
        { label: t('auth.heroPayBasic'), w: '68%', color: '#0F1711' },
        { label: t('auth.heroPayOt'), w: '46%', color: '#059669' },
        { label: t('auth.heroPayBills'), w: '32%', color: '#0F766E' },
        { label: t('auth.heroPayBonus'), w: '38%', color: '#334136' },
      ];
      return (
        <motion.div
          initial={reduced ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: SETTLE_EASE }}
          className="rounded-[12px] bg-[#F7F9F4] text-[#090D0A] p-3.5 shadow-[0_14px_30px_-14px_rgba(0,0,0,0.85)]"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#DCE4D5]">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-[3px] bg-[#059669]" aria-hidden="true" />
              <span className="text-[12px] font-bold tracking-tight">
                {isBn ? 'মাসিক পে-স্লিপ · A4 PDF' : 'Monthly Pay Slip · A4 PDF'}
              </span>
            </div>
            <span className="text-[10.5px] font-bold text-[#059669]">BetonHisab</span>
          </div>
          <div className="mt-2.5 space-y-1.5">
            {rows.map((row) => (
              <div key={row.label} className="grid grid-cols-[62px_1fr] items-center gap-2">
                <span className="text-[11px] font-semibold text-[#37433A]">{row.label}</span>
                <div className="h-2 rounded-full bg-[#E5ECE0] overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{ width: row.w, backgroundColor: row.color }}
                  />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-2.5 pt-2 border-t border-[#DCE4D5] flex items-center justify-between">
            <span className="text-[11px] font-bold text-[#090D0A]">
              {isBn ? 'নিট প্রাপ্য বেতন' : 'Net Payable'}
            </span>
            <span className="h-2.5 w-20 rounded-full bg-[#090D0A]" aria-hidden="true" />
          </div>
        </motion.div>
      );
    }

    case 'leave': {
      const rings = [
        { label: isBn ? 'নৈমিত্তিক' : 'Casual', value: n(10), sub: isBn ? 'দিন/বছর' : 'days/yr', pct: 0.72, color: '#2DD4BF' },
        { label: isBn ? 'অসুস্থতা' : 'Sick', value: n(14), sub: isBn ? 'দিন/বছর' : 'days/yr', pct: 0.88, color: '#34D399' },
        { label: isBn ? 'অর্জিত' : 'Earned', value: `${n(1)}/${n(18)}`, sub: isBn ? 'কাজের দিন' : 'workdays', pct: 0.6, color: '#38BDF8' },
      ];
      const r = 24;
      const c = 2 * Math.PI * r;
      return (
        <div className="grid grid-cols-3 gap-2 py-1">
          {rings.map((ring, i) => (
            <div key={ring.label} className="flex flex-col items-center text-center">
              <div className="relative h-[64px] w-[64px] flex items-center justify-center">
                <svg viewBox="0 0 60 60" className="h-full w-full -rotate-90" aria-hidden="true">
                  <circle cx="30" cy="30" r={r} fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth="5" />
                  <motion.circle
                    cx="30"
                    cy="30"
                    r={r}
                    fill="none"
                    stroke={ring.color}
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray={c}
                    initial={reduced ? false : { strokeDashoffset: c }}
                    animate={{ strokeDashoffset: c * (1 - ring.pct) }}
                    transition={{ duration: 0.55, delay: i * 0.08, ease: SETTLE_EASE }}
                  />
                </svg>
                <span className={`absolute ${numFont} tabular-nums text-[12px] font-bold text-white`}>
                  {ring.value}
                </span>
              </div>
              <p className="mt-1.5 text-[11.5px] font-semibold text-[#E8EFE9] leading-tight">{ring.label}</p>
              <p className="text-[10px] text-[#8E9D92] leading-tight mt-0.5">{ring.sub}</p>
            </div>
          ))}
        </div>
      );
    }

    case 'grades': {
      // Exact official 2026 Draft Schedule "Kha" basic wages from src/data/rmgReference.ts
      const tiers = [
        { code: isBn ? 'গ্রেড ১' : 'Grade 1', basic: 12180, pct: 1.0 },
        { code: isBn ? 'গ্রেড ২' : 'Grade 2', basic: 11180, pct: 0.918 },
        { code: isBn ? 'গ্রেড ৩' : 'Grade 3', basic: 10648, pct: 0.874 },
        { code: isBn ? 'গ্রেড ৪' : 'Grade 4', basic: 9180, pct: 0.754 },
      ];
      return (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium text-[#9BA99E]">
              {isBn ? 'তফসিল-খ (২০২৬ খসড়া মূল মজুরি)' : 'Schedule "Kha" (2026 Draft Basic)'}
            </span>
            <span className="font-semibold text-[#F5B82E]">{t('auth.heroGradesMetric')}</span>
          </div>
          <div className="space-y-1.5">
            {tiers.map((tier, i) => (
              <div key={tier.code} className="grid grid-cols-[54px_1fr_56px] items-center gap-2.5">
                <span className="text-[11px] font-semibold text-[#E5ECE6]">{tier.code}</span>
                <div className="h-2.5 rounded-full bg-white/[0.07] overflow-hidden">
                  <motion.div
                    initial={reduced ? false : { scaleX: 0 }}
                    animate={{ scaleX: tier.pct }}
                    transition={{ duration: 0.44, delay: i * 0.05, ease: SETTLE_EASE }}
                    className="h-full w-full origin-left rounded-full"
                    style={{
                      backgroundColor: i === 0 ? '#F5B82E' : i === 1 ? '#E0A422' : i === 2 ? '#C28A18' : '#9B6F14',
                    }}
                  />
                </div>
                <span className={`${numFont} tabular-nums text-[11px] font-bold text-[#FAD473] text-right`}>
                  ৳{n(tier.basic.toLocaleString('en-US'))}
                </span>
              </div>
            ))}
          </div>
        </div>
      );
    }

    case 'settlement': {
      const segments = [
        { label: isBn ? 'গ্র্যাচুইটি' : 'Gratuity', flex: 38, color: '#A78BFA' },
        { label: isBn ? 'নোটিশ পে' : 'Notice', flex: 26, color: '#8B5CF6' },
        { label: isBn ? 'অর্জিত ছুটি' : 'Earned Leave', flex: 20, color: '#C4B5FD' },
        { label: isBn ? 'অন্যান্য' : 'Other', flex: 16, color: '#6D28D9' },
      ];
      return (
        <div className="space-y-3.5">
          <div>
            <p className="text-[11px] font-medium text-[#9BA99E]">
              {isBn ? 'চাকরি অবসানে প্রাপ্য পাওনা কাঠামো' : 'Exit Settlement Component Stack'}
            </p>
            <p className="mt-0.5 text-[15px] font-bold text-white leading-snug">
              {t('auth.heroSettleMetric')}
            </p>
          </div>
          <div className="flex h-3.5 w-full rounded-full overflow-hidden gap-[3px]">
            {segments.map((seg, i) => (
              <motion.div
                key={seg.label}
                initial={reduced ? false : { scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.4, delay: i * 0.06, ease: SETTLE_EASE }}
                className="h-full origin-left rounded-[3px]"
                style={{ flex: seg.flex, backgroundColor: seg.color }}
              />
            ))}
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
            {segments.map((seg) => (
              <div key={seg.label} className="flex items-center gap-2 text-[11.5px] font-medium text-[#D6DEF0]">
                <span className="h-2 w-2 rounded-[2px] shrink-0" style={{ backgroundColor: seg.color }} aria-hidden="true" />
                <span className="truncate">{seg.label}</span>
              </div>
            ))}
          </div>
        </div>
      );
    }

    case 'helpline': {
      // Real verified Bangladesh helpline numbers from supabase migration 007 & rmgReference.ts
      const lines = [
        { num: '16357', title: isBn ? 'DIFE মজুরি হেল্পলাইন' : 'DIFE Wage Helpline', sub: isBn ? 'কলকারখানা পরিদর্শন অধিদপ্তর' : 'Toll-free labor inspection' },
        { num: '16430', title: isBn ? 'আইনগত সহায়তা' : 'National Legal Aid', sub: isBn ? 'সরকারি আইনি পরামর্শ' : 'Government legal support' },
        { num: '109', title: isBn ? 'নারী ও নিরাপত্তা' : 'Women & Safety', sub: isBn ? 'নির্যাতন প্রতিরোধ সেবা' : 'Protection helpline' },
        { num: '999', title: isBn ? 'জাতীয় জরুরি সেবা' : 'National Emergency', sub: isBn ? '২৪ ঘণ্টা জরুরি সহায়তা' : '24/7 emergency response' },
      ];
      return (
        <div className="grid grid-cols-2 gap-2">
          {lines.map((line, i) => (
            <motion.div
              key={line.num}
              initial={reduced ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: i * 0.04, ease: SETTLE_EASE }}
              className="rounded-[10px] bg-white/[0.04] border border-white/[0.08] px-3 py-2 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-1">
                <span className={`${numFont} tabular-nums text-[15px] font-bold text-[#FDA4AF] leading-none`}>
                  {n(line.num)}
                </span>
                <PhoneCall className="w-3.5 h-3.5 text-[#FB7185] shrink-0" aria-hidden="true" />
              </div>
              <p className="mt-1.5 text-[11px] font-semibold text-white truncate">{line.title}</p>
              <p className="text-[10px] text-[#95A498] truncate">{line.sub}</p>
            </motion.div>
          ))}
        </div>
      );
    }
  }
};

export const AuthHeroPanel: React.FC = () => {
  const { t, i18n } = useTranslation();
  const isBn = i18n.language === 'bn';
  const reduced = Boolean(useReducedMotion());

  const features = useMemo<HeroFeatureItem[]>(
    () => [
      {
        key: 'ledger',
        icon: Calculator,
        shortTitle: t('auth.heroLedgerShort'),
        title: t('auth.heroLedgerTitle'),
        desc: t('auth.heroLedgerDesc'),
        caption: t('auth.heroLedgerCaption'),
        accent: '#B8FF35',
        tileBg: 'rgba(184, 255, 53, 0.12)',
        tileBorder: 'rgba(184, 255, 53, 0.42)',
        stageTint: 'radial-gradient(120% 90% at 100% 0%, rgba(184, 255, 53, 0.13) 0%, rgba(8, 12, 9, 0) 62%)',
      },
      {
        key: 'attendance',
        icon: CalendarCheck2,
        shortTitle: t('auth.heroAttShort'),
        title: t('auth.heroAttTitle'),
        desc: t('auth.heroAttDesc'),
        caption: t('auth.heroAttCaption'),
        accent: '#38BDF8',
        tileBg: 'rgba(56, 189, 248, 0.12)',
        tileBorder: 'rgba(56, 189, 248, 0.42)',
        stageTint: 'radial-gradient(120% 90% at 100% 0%, rgba(56, 189, 248, 0.14) 0%, rgba(8, 12, 9, 0) 62%)',
      },
      {
        key: 'ot',
        icon: Clock,
        shortTitle: t('auth.heroOtShort'),
        title: t('auth.heroOtTitle'),
        desc: t('auth.heroOtDesc'),
        caption: t('auth.heroOtCaption'),
        accent: '#FF8A24',
        tileBg: 'rgba(255, 138, 36, 0.13)',
        tileBorder: 'rgba(255, 138, 36, 0.44)',
        stageTint: 'radial-gradient(120% 90% at 100% 0%, rgba(255, 138, 36, 0.14) 0%, rgba(8, 12, 9, 0) 62%)',
      },
      {
        key: 'slip',
        icon: FileText,
        shortTitle: t('auth.heroSlipShort'),
        title: t('auth.heroSlipTitle'),
        desc: t('auth.heroSlipDesc'),
        caption: t('auth.heroSlipCaption'),
        accent: '#34D399',
        tileBg: 'rgba(52, 211, 153, 0.12)',
        tileBorder: 'rgba(52, 211, 153, 0.42)',
        stageTint: 'radial-gradient(120% 90% at 100% 0%, rgba(52, 211, 153, 0.14) 0%, rgba(8, 12, 9, 0) 62%)',
      },
      {
        key: 'leave',
        icon: CalendarOff,
        shortTitle: t('auth.heroLeaveShort'),
        title: t('auth.heroLeaveTitle'),
        desc: t('auth.heroLeaveDesc'),
        caption: t('auth.heroLeaveCaption'),
        accent: '#2DD4BF',
        tileBg: 'rgba(45, 212, 191, 0.12)',
        tileBorder: 'rgba(45, 212, 191, 0.42)',
        stageTint: 'radial-gradient(120% 90% at 100% 0%, rgba(45, 212, 191, 0.14) 0%, rgba(8, 12, 9, 0) 62%)',
      },
      {
        key: 'grades',
        icon: Award,
        shortTitle: t('auth.heroGradesShort'),
        title: t('auth.heroGradesTitle'),
        desc: t('auth.heroGradesDesc'),
        caption: t('auth.heroGradesCaption'),
        accent: '#F5B82E',
        tileBg: 'rgba(245, 184, 46, 0.13)',
        tileBorder: 'rgba(245, 184, 46, 0.44)',
        stageTint: 'radial-gradient(120% 90% at 100% 0%, rgba(245, 184, 46, 0.14) 0%, rgba(8, 12, 9, 0) 62%)',
      },
      {
        key: 'settlement',
        icon: Scale,
        shortTitle: t('auth.heroSettleShort'),
        title: t('auth.heroSettleTitle'),
        desc: t('auth.heroSettleDesc'),
        caption: t('auth.heroSettleCaption'),
        accent: '#A78BFA',
        tileBg: 'rgba(167, 139, 250, 0.13)',
        tileBorder: 'rgba(167, 139, 250, 0.44)',
        stageTint: 'radial-gradient(120% 90% at 100% 0%, rgba(167, 139, 250, 0.15) 0%, rgba(8, 12, 9, 0) 62%)',
      },
      {
        key: 'helpline',
        icon: PhoneCall,
        shortTitle: t('auth.heroHelpShort'),
        title: t('auth.heroHelpTitle'),
        desc: t('auth.heroHelpDesc'),
        caption: t('auth.heroHelpCaption'),
        accent: '#FB7185',
        tileBg: 'rgba(251, 113, 133, 0.13)',
        tileBorder: 'rgba(251, 113, 133, 0.44)',
        stageTint: 'radial-gradient(120% 90% at 100% 0%, rgba(251, 113, 133, 0.14) 0%, rgba(8, 12, 9, 0) 62%)',
      },
    ],
    [t]
  );

  const total = features.length;
  const [activeIndex, setActiveIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [progressSeq, setProgressSeq] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isManualHold, setIsManualHold] = useState(false);

  const holdTimerRef = useRef<number | null>(null);
  const dragStartXRef = useRef<number | null>(null);
  const dragPointerIdRef = useRef<number | null>(null);
  const dragDeltaXRef = useRef(0);

  const clearHoldTimer = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  const selectFeature = useCallback(
    (nextIdx: number, manual = true) => {
      const normalized = positiveMod(nextIdx, total);
      setActiveIndex((prev) => {
        if (prev === normalized) return prev;
        const forward = positiveMod(normalized - prev, total);
        const backward = positiveMod(prev - normalized, total);
        setDirection(forward <= backward ? 1 : -1);
        return normalized;
      });
      setProgressSeq((s) => s + 1);

      clearHoldTimer();
      if (manual) {
        setIsManualHold(true);
        holdTimerRef.current = window.setTimeout(() => {
          setIsManualHold(false);
          setProgressSeq((s) => s + 1);
        }, MANUAL_HOLD_MS);
      } else {
        setIsManualHold(false);
      }
    },
    [total, clearHoldTimer]
  );

  useEffect(() => () => clearHoldTimer(), [clearHoldTimer]);

  useEffect(() => {
    if (reduced || isPaused || isManualHold) return;
    const timer = window.setTimeout(() => {
      setDirection(1);
      setActiveIndex((prev) => positiveMod(prev + 1, total));
      setProgressSeq((s) => s + 1);
    }, AUTO_ADVANCE_MS);
    return () => window.clearTimeout(timer);
  }, [activeIndex, isPaused, isManualHold, progressSeq, reduced, total]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    dragStartXRef.current = e.clientX;
    dragPointerIdRef.current = e.pointerId;
    dragDeltaXRef.current = 0;
    setIsPaused(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartXRef.current === null) return;
    if (dragPointerIdRef.current !== null && e.pointerId !== dragPointerIdRef.current) return;
    dragDeltaXRef.current = e.clientX - dragStartXRef.current;
  };

  const handlePointerEnd = () => {
    if (dragStartXRef.current === null) return;
    const dx = dragDeltaXRef.current;
    dragStartXRef.current = null;
    dragPointerIdRef.current = null;
    dragDeltaXRef.current = 0;
    setIsPaused(false);

    if (Math.abs(dx) >= SWIPE_THRESHOLD_PX) {
      selectFeature(activeIndex + (dx < 0 ? 1 : -1), true);
    }
  };

  const handleStageKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      selectFeature(activeIndex - 1, true);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      selectFeature(activeIndex + 1, true);
    }
  };

  const active = features[activeIndex];
  const ActiveIcon = active.icon;
  const counterText = `${String(activeIndex + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
  const showLiveProgress = !reduced && !isPaused && !isManualHold;

  const facts = [
    { value: t('auth.heroFact1Value'), label: t('auth.heroFact1Label'), color: '#B8FF35' },
    { value: t('auth.heroFact2Value'), label: t('auth.heroFact2Label'), color: '#38BDF8' },
    { value: t('auth.heroFact3Value'), label: t('auth.heroFact3Label'), color: '#F5B82E' },
  ];

  return (
    <section
      aria-label={t('auth.welcomeTitle')}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      className="rounded-card glossy-hero p-5 sm:p-6 lg:p-7 flex flex-col justify-between gap-4 sm:gap-5 mb-5 lg:mb-0"
    >
      {/* Zone 1: Crisp Editorial Title */}
      <div>
        <p className="text-[12px] font-semibold text-[#B8FF35] leading-snug">
          {t('appTagline')}
        </p>
        <h1 className="mt-1.5 text-[22px] sm:text-[26px] lg:text-[28px] font-bold tracking-tight leading-[1.18] text-white text-balance">
          {t('auth.welcomeTitle')}
        </h1>
        <p className="mt-1.5 text-[12.5px] sm:text-[13.5px] text-[#A2AFA5] leading-relaxed max-w-[46ch]">
          {t('auth.welcomeSubtitle')}
        </p>
      </div>

      {/* Zone 2: Live Interactive Mini-App Showcase Stage (swipeable, zero Prev/Next buttons) */}
      <div className="space-y-3">
        <div
          role="region"
          tabIndex={0}
          aria-roledescription="carousel"
          aria-label={t('auth.heroSlideLabel')}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          onKeyDown={handleStageKeyDown}
          onFocus={() => setIsPaused(true)}
          onBlur={() => setIsPaused(false)}
          style={{
            backgroundColor: '#080C09',
            backgroundImage: active.stageTint,
            touchAction: 'pan-y',
          }}
          className="relative rounded-[16px] border border-[#1E2A21] overflow-hidden select-none cursor-grab active:cursor-grabbing focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF35]"
        >
          {/* Subtle top header strip inside preview stage */}
          <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-white/[0.06]">
            <span className="inline-flex items-center gap-2 min-w-0">
              <ActiveIcon
                className="w-4 h-4 shrink-0"
                style={{ color: active.accent }}
                strokeWidth={2.2}
                aria-hidden="true"
              />
              <span className="text-[12px] font-bold text-white truncate">
                {active.title}
              </span>
            </span>
            <span className="font-mono tabular-nums text-[11px] font-semibold text-[#8E9D92] shrink-0">
              {counterText}
            </span>
          </div>

          {/* Morphing Live Mini-UI Canvas */}
          <div className="p-4 sm:px-5 sm:py-4 min-h-[156px] sm:min-h-[164px] flex flex-col justify-center">
            <AnimatePresence mode="wait" initial={false} custom={direction}>
              <motion.div
                key={active.key}
                custom={direction}
                initial={reduced ? false : { opacity: 0, x: direction > 0 ? 18 : -18 }}
                animate={{ opacity: 1, x: 0 }}
                exit={reduced ? undefined : { opacity: 0, x: direction > 0 ? -18 : 18 }}
                transition={{ duration: 0.2, ease: SETTLE_EASE }}
                className="w-full"
              >
                <FeatureLiveScene
                  featureKey={active.key}
                  isBn={isBn}
                  reduced={reduced}
                  accent={active.accent}
                  t={t}
                />
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Clean bottom description footer inside showcase window */}
          <div className="px-4 py-2 border-t border-white/[0.06] flex items-center justify-between gap-2 text-[11.5px]">
            <span className="text-[#B6C2B9] font-medium truncate">{active.desc}</span>
          </div>

          {/* Whisper-thin auto-cycle progress line */}
          <div className="h-[2.5px] w-full bg-white/[0.05] overflow-hidden">
            <motion.span
              key={`stage-rail-${active.key}-${progressSeq}-${showLiveProgress ? 'play' : 'hold'}`}
              aria-hidden="true"
              className="block h-full w-full origin-left"
              style={{ backgroundColor: active.accent }}
              initial={showLiveProgress ? { scaleX: 0 } : { scaleX: 1 }}
              animate={{ scaleX: 1 }}
              transition={
                showLiveProgress
                  ? { duration: AUTO_ADVANCE_MS / 1000, ease: 'linear' }
                  : { duration: 0.16, ease: SETTLE_EASE }
              }
            />
          </div>
        </div>

        {/* Zone 3: Crisp Bento Feature Selector Grid (2×4 mobile, 4×2 desktop — zero wrapping, zero arrows) */}
        <div
          role="tablist"
          aria-label={t('auth.heroSlideLabel')}
          className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2"
        >
          {features.map((item, idx) => {
            const TileIcon = item.icon;
            const isSelected = idx === activeIndex;
            return (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => selectFeature(idx, true)}
                style={
                  isSelected
                    ? {
                        backgroundColor: item.tileBg,
                        borderColor: item.tileBorder,
                      }
                    : undefined
                }
                className={`relative min-h-[40px] sm:min-h-[54px] px-2.5 py-2 rounded-[11px] border flex sm:flex-col items-center sm:items-start justify-start sm:justify-between gap-2 sm:gap-1.5 text-left transition-colors overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF35] ${
                  isSelected
                    ? 'text-white'
                    : 'bg-white/[0.025] border-[#1D2820] text-[#9BA99E] hover:bg-white/[0.055] hover:text-white'
                }`}
              >
                <TileIcon
                  className="w-4 h-4 shrink-0"
                  style={{ color: isSelected ? item.accent : '#7A897E' }}
                  strokeWidth={isSelected ? 2.2 : 1.85}
                  aria-hidden="true"
                />
                <span className="text-[11.5px] font-semibold leading-tight truncate w-full">
                  {item.shortTitle}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Zone 4: Bottom Factual Highlights Strip */}
      <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[#1F2B22]">
        {facts.map((fact) => (
          <div key={fact.value} className="min-w-0 text-center sm:text-left">
            <p
              className={`${
                isBn ? 'font-sans' : 'font-mono'
              } tabular-nums text-[12.5px] sm:text-[13px] font-bold leading-tight truncate`}
              style={{ color: fact.color }}
            >
              {fact.value}
            </p>
            <p className="mt-0.5 text-[10.5px] font-medium text-[#95A398] leading-snug truncate">
              {fact.label}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
};
