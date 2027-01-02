import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Award,
  Calculator,
  CalendarCheck2,
  CalendarOff,
  Check,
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
  /** WCAG AA–verified solid fill + high-contrast ink matching BetonHisab's flat obsidian design system */
  solid: string;
  /** Solid darkened bottom bevel for sculpted 3D icon keycap extrusion (zero borders) */
  solidDepth: string;
  solidInk: string;
  /** Crisp high-contrast foreground color when rendered on dark #0C0E12 / #151820 surfaces */
  onDarkAccent: string;
}

const SETTLE_EASE = [0.16, 1, 0.3, 1] as const;
const AUTO_STEP_INTERVAL_MS = 3200; // Comfortable pace so users can read Bengali/English copy & see full scene animation
const MANUAL_HOLD_MS = 5000;
const SWIPE_THRESHOLD_PX = 36;
const DRAG_CLICK_GUARD_PX = 8;

const positiveMod = (n: number, m: number) => ((n % m) + m) % m;
const shortestSignedDelta = (from: number, to: number, total: number) =>
  positiveMod(to - from + total / 2, total) - total / 2;

/**
 * Crisp solid-flat miniature UI scenes aligned with BetonHisab's obsidian system.
 * Uses only official statutory formulas, real reference values from rmgReference.ts,
 * and neutral visual proportions — zero gradients, zero alpha-mush, zero fake claims.
 */
const FeatureLiveScene: React.FC<{
  featureKey: HeroFeatureKey;
  isBn: boolean;
  reduced: boolean;
  solid: string;
  solidInk: string;
  onDarkAccent: string;
  t: (k: string) => string;
}> = ({ featureKey, isBn, reduced, solid, solidInk, onDarkAccent, t }) => {
  const n = (v: number | string) => (isBn ? toBengaliDigits(v) : String(v));
  const numFont = isBn ? 'font-sans' : 'font-mono';

  switch (featureKey) {
    case 'ledger': {
      const bars = [
        { label: isBn ? 'মূল মজুরি' : 'Basic', pct: 0.56, color: '#B8FF35' },
        { label: isBn ? 'বাড়িভাড়া' : 'House Rent', pct: 0.28, color: '#75E900' },
        { label: isBn ? 'চিকিৎসা ও ভাতা' : 'Allowances', pct: 0.16, color: '#4A6150' },
      ];
      return (
        <div className="space-y-3">
          <div className="flex items-end justify-between gap-2 pb-1.5">
            <div>
              <p className="text-[11px] font-medium text-[#949EB0]">
                {isBn ? 'সরকারি ওভারটাইম সূত্র · ধারা ১০৮' : 'Statutory OT Formula · Sec. 108'}
              </p>
              <p
                className={`mt-1 ${numFont} tabular-nums text-[22px] sm:text-[25px] font-bold tracking-tight leading-none text-white`}
              >
                {t('auth.heroLedgerMetric')}
              </p>
            </div>
            <span
              className="px-2 py-0.5 rounded-[5px] text-[11px] font-bold tabular-nums shrink-0"
              style={{ backgroundColor: solid, color: solidInk }}
            >
              {n('2')}×
            </span>
          </div>
          <div className="space-y-2">
            {bars.map((bar, i) => (
              <div key={bar.label} className="grid grid-cols-[92px_1fr_36px] items-center gap-2.5">
                <span className="text-[11px] font-medium text-[#CBD2DE] truncate">{bar.label}</span>
                <div className="h-2 rounded-full bg-[#1D222B] overflow-hidden">
                  <motion.div
                    initial={reduced ? false : { scaleX: 0 }}
                    animate={{ scaleX: bar.pct }}
                    transition={{ duration: 0.42, delay: i * 0.05, ease: SETTLE_EASE }}
                    className="h-full w-full origin-left rounded-full"
                    style={{ backgroundColor: bar.color }}
                  />
                </div>
                <span className={`${numFont} tabular-nums text-[11px] font-semibold text-[#949EB0] text-right`}>
                  {n(Math.round(bar.pct * 100))}%
                </span>
              </div>
            ))}
          </div>
        </div>
      );
    }

    case 'attendance': {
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
        if (kind === 'p') return 'bg-[#0369A1] text-white';
        if (kind === 'ot') return 'bg-[#FF8A24] text-[#0C0E12]';
        if (kind === 'lv') return 'bg-[#0F766E] text-white';
        if (kind === 'ab') return 'bg-[#C83237] text-white';
        return 'bg-[#1B1F28] text-[#98A2B4]';
      };
      return (
        <div className="space-y-2.5">
          <div className="grid grid-cols-7 gap-1 text-center">
            {dayNames.map((dn, idx) => (
              <span key={idx} className="text-[10.5px] font-semibold text-[#8892A4]">
                {dn}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {cells.map((cell, i) => (
              <motion.div
                key={cell.d}
                initial={reduced ? false : { opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.22, delay: i * 0.015, ease: SETTLE_EASE }}
                className={`h-8 sm:h-9 rounded-[7px] flex items-center justify-center ${numFont} tabular-nums text-[12px] font-bold ${cellStyle(cell.kind)}`}
              >
                {n(cell.d)}
              </motion.div>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10.5px] font-medium text-[#A2ACB9]">
            <div className="flex items-center gap-2.5 min-w-0">
              {[
                { label: isBn ? 'উপস্থিত' : 'Present', color: '#0369A1' },
                { label: isBn ? 'ছুটি' : 'Leave', color: '#0F766E' },
                { label: isBn ? 'অনুপস্থিত' : 'Absent', color: '#C83237' },
                { label: isBn ? 'ওটি' : 'OT', color: '#FF8A24' },
              ].map((dot) => (
                <span key={dot.label} className="inline-flex items-center gap-1 shrink-0">
                  <span
                    className="h-2 w-2 rounded-[2px] shrink-0"
                    style={{ backgroundColor: dot.color }}
                    aria-hidden="true"
                  />
                  <span>{dot.label}</span>
                </span>
              ))}
            </div>
            <span className="font-bold shrink-0" style={{ color: onDarkAccent }}>
              {t('auth.heroAttMetric')}
            </span>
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
              <p className="text-[11px] font-medium text-[#98A2B4]">
                {isBn ? 'সাপ্তাহিক ওভারটাইম চিত্র' : 'Weekly Overtime Rhythm'}
              </p>
              <p className="text-[13.5px] font-bold text-white leading-snug mt-0.5">
                {t('auth.heroOtMetric')}
              </p>
            </div>
            <div className="flex items-center gap-2 text-[11px] font-bold text-[#FF8A24]">
              <span>{t('auth.heroPayOt')}</span>
              <span aria-hidden="true" className="text-[#495264]">·</span>
              <span>{t('auth.heroPayBills')}</span>
            </div>
          </div>
          <div className="grid grid-cols-7 items-end gap-2 h-[86px] pt-2 pb-1">
            {bars.map((bar, i) => {
              const isFriday = i === 6;
              return (
                <div key={i} className="flex flex-col items-center gap-1.5 h-full justify-end">
                  <motion.div
                    initial={reduced ? false : { scaleY: 0 }}
                    animate={{ scaleY: bar.h }}
                    transition={{ duration: 0.4, delay: i * 0.04, ease: SETTLE_EASE }}
                    className="w-full max-w-[28px] h-[54px] origin-bottom rounded-t-[5px] relative overflow-hidden"
                    style={{
                      backgroundColor: isFriday ? '#FF8A24' : '#B85A0D',
                    }}
                  >
                    {isFriday && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-0 top-0 h-[3px] bg-[#FFCE9E]"
                      />
                    )}
                  </motion.div>
                  <span
                    className={`text-[10.5px] font-semibold leading-none ${
                      isFriday ? 'text-[#FF8A24]' : 'text-[#98A2B4]'
                    }`}
                  >
                    {bar.day}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    case 'slip': {
      // Exact 100% component share proportions — zero fake Taka figures
      const rows = [
        { label: t('auth.heroPayBasic'), pct: 56, color: '#0C0E12' },
        { label: t('auth.heroPayOt'), pct: 22, color: '#15803D' },
        { label: t('auth.heroPayBills'), pct: 10, color: '#0F766E' },
        { label: t('auth.heroPayBonus'), pct: 12, color: '#475569' },
      ];
      return (
        <motion.div
          initial={reduced ? false : { opacity: 0, y: 12, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.34, ease: SETTLE_EASE }}
          className="rounded-[10px] bg-white text-[#0C0E12] overflow-hidden"
        >
          {/* Solid Emerald Top Header Strip inside A4 Paper */}
          <div className="flex items-center justify-between gap-2 px-3.5 py-1.5 bg-[#15803D] text-white">
            <div className="flex items-center gap-2 min-w-0">
              <span className="h-[18px] w-[18px] rounded-[5px] bg-white text-[#15803D] flex items-center justify-center shrink-0">
                <FileText className="w-3 h-3" strokeWidth={2.5} aria-hidden="true" />
              </span>
              <span className="text-[11px] font-bold tracking-tight truncate">
                {isBn ? 'মাসিক পে-স্লিপ' : 'Monthly Pay Slip'}
              </span>
            </div>
            <motion.span
              initial={reduced ? false : { opacity: 0, x: 6 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.28, delay: 0.08, ease: SETTLE_EASE }}
              className="text-[9.5px] font-bold tracking-wide uppercase px-1.5 py-0.5 rounded-[4px] bg-[#0C0E12] text-white shrink-0 leading-none"
            >
              {t('auth.heroSlipMetric')}
            </motion.span>
          </div>

          {/* Animated Itemized Earnings Bars */}
          <div className="px-3.5 py-2 space-y-1">
            {rows.map((row, i) => (
              <div key={row.label} className="grid grid-cols-[54px_1fr_34px] items-center gap-2">
                <span className="text-[10.5px] font-semibold text-[#252A35] truncate leading-tight">
                  {row.label}
                </span>
                <div className="h-1.5 rounded-full bg-[#E6E9EF] overflow-hidden">
                  <motion.div
                    initial={reduced ? false : { scaleX: 0 }}
                    animate={{ scaleX: row.pct / 100 }}
                    transition={{ duration: 0.44, delay: 0.08 + i * 0.06, ease: SETTLE_EASE }}
                    className="h-full w-full origin-left rounded-full"
                    style={{ backgroundColor: row.color }}
                  />
                </div>
                <motion.span
                  initial={reduced ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.24, delay: 0.16 + i * 0.06 }}
                  className={`${numFont} tabular-nums text-[10px] font-bold text-[#3E4756] text-right leading-tight`}
                >
                  {n(row.pct)}%
                </motion.span>
              </div>
            ))}
          </div>

          {/* Receipt Perforation & Animated Net Total Row */}
          <div className="px-3.5 py-1.5 bg-[#ECEFF4] flex items-center justify-between gap-3">
            <span className="text-[10.5px] font-bold text-[#0C0E12] shrink-0">
              {isBn ? 'নিট প্রাপ্য বেতন' : 'Net Payable'}
            </span>
            <div className="flex items-center gap-2">
              <div className="w-[74px] sm:w-[92px] h-1.5 rounded-full bg-[#E2E6ED] overflow-hidden">
                <motion.div
                  initial={reduced ? false : { scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.46, delay: 0.34, ease: SETTLE_EASE }}
                  className="h-full w-full origin-left rounded-full bg-[#0C0E12]"
                />
              </div>
              <motion.span
                initial={reduced ? false : { opacity: 0, scale: 0.55 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.28, delay: 0.42, ease: SETTLE_EASE }}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] bg-[#15803D] text-white text-[9.5px] font-bold leading-none shrink-0"
              >
                <Check className="w-2.5 h-2.5" strokeWidth={3} aria-hidden="true" />
                PDF
              </motion.span>
            </div>
          </div>
        </motion.div>
      );
    }

    case 'leave': {
      const rings = [
        { label: isBn ? 'নৈমিত্তিক' : 'Casual', value: n(10), sub: isBn ? 'দিন/বছর' : 'days/yr', pct: 0.72, color: '#0F766E' },
        { label: isBn ? 'অসুস্থতা' : 'Sick', value: n(14), sub: isBn ? 'দিন/বছর' : 'days/yr', pct: 0.88, color: '#15803D' },
        { label: isBn ? 'অর্জিত' : 'Earned', value: `${n(1)}/${n(18)}`, sub: isBn ? 'কাজের দিন' : 'workdays', pct: 0.6, color: '#0369A1' },
      ];
      const r = 24;
      const c = 2 * Math.PI * r;
      return (
        <div className="grid grid-cols-3 gap-2 py-1">
          {rings.map((ring, i) => (
            <div key={ring.label} className="flex flex-col items-center text-center">
              <div className="relative h-[64px] w-[64px] flex items-center justify-center">
                <svg viewBox="0 0 60 60" className="h-full w-full -rotate-90" aria-hidden="true">
                  <circle cx="30" cy="30" r={r} fill="none" stroke="#1E2821" strokeWidth="5.5" />
                  <motion.circle
                    cx="30"
                    cy="30"
                    r={r}
                    fill="none"
                    stroke={ring.color}
                    strokeWidth="5.5"
                    strokeLinecap="round"
                    strokeDasharray={c}
                    initial={reduced ? false : { strokeDashoffset: c }}
                    animate={{ strokeDashoffset: c * (1 - ring.pct) }}
                    transition={{ duration: 0.5, delay: i * 0.07, ease: SETTLE_EASE }}
                  />
                </svg>
                <motion.span
                  initial={reduced ? false : { opacity: 0, scale: 0.78 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.28, delay: 0.1 + i * 0.07, ease: SETTLE_EASE }}
                  className={`absolute ${numFont} tabular-nums text-[12px] font-bold text-white`}
                >
                  {ring.value}
                </motion.span>
              </div>
              <p className="mt-1.5 text-[11.5px] font-semibold text-[#F4F6FA] leading-tight">{ring.label}</p>
              <p className="text-[10px] text-[#8B95A7] leading-tight mt-0.5">{ring.sub}</p>
            </div>
          ))}
        </div>
      );
    }

    case 'grades': {
      // Official 2026 Draft Schedule "Kha" basic wages from src/data/rmgReference.ts
      const tiers = [
        { code: isBn ? 'গ্রেড ১' : 'Grade 1', basic: 12180, pct: 1.0, color: '#F5B82E' },
        { code: isBn ? 'গ্রেড ২' : 'Grade 2', basic: 11180, pct: 0.918, color: '#D99B16' },
        { code: isBn ? 'গ্রেড ৩' : 'Grade 3', basic: 10648, pct: 0.874, color: '#B88212' },
        { code: isBn ? 'গ্রেড ৪' : 'Grade 4', basic: 9180, pct: 0.754, color: '#96690E' },
      ];
      return (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium text-[#98A2B4]">
              {isBn ? 'তফসিল-খ (২০২৬ খসড়া মূল মজুরি)' : 'Schedule "Kha" (2026 Draft Basic)'}
            </span>
            <span className="font-bold text-[#F5B82E]">{t('auth.heroGradesMetric')}</span>
          </div>
          <div className="space-y-2">
            {tiers.map((tier, i) => (
              <div key={tier.code} className="grid grid-cols-[54px_1fr_56px] items-center gap-2.5">
                <span className="text-[11px] font-semibold text-[#E6EAF2]">{tier.code}</span>
                <div className="h-2.5 rounded-full bg-[#1D222B] overflow-hidden">
                  <motion.div
                    initial={reduced ? false : { scaleX: 0 }}
                    animate={{ scaleX: tier.pct }}
                    transition={{ duration: 0.42, delay: i * 0.05, ease: SETTLE_EASE }}
                    className="h-full w-full origin-left rounded-full"
                    style={{ backgroundColor: tier.color }}
                  />
                </div>
                <span className={`${numFont} tabular-nums text-[11px] font-bold text-[#F5B82E] text-right`}>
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
        { label: isBn ? 'গ্র্যাচুইটি' : 'Gratuity', flex: 38, color: '#6D28D9' },
        { label: isBn ? 'নোটিশ পে' : 'Notice', flex: 26, color: '#7C3AED' },
        { label: isBn ? 'অর্জিত ছুটি' : 'Earned Leave', flex: 20, color: '#8B5CF6' },
        { label: isBn ? 'অন্যান্য' : 'Other', flex: 16, color: '#4C1D95' },
      ];
      return (
        <div className="space-y-3.5">
          <div>
            <p className="text-[11px] font-medium text-[#98A2B4]">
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
                transition={{ duration: 0.38, delay: i * 0.05, ease: SETTLE_EASE }}
                className="h-full origin-left rounded-[3px]"
                style={{ flex: seg.flex, backgroundColor: seg.color }}
              />
            ))}
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
            {segments.map((seg) => (
              <div key={seg.label} className="flex items-center gap-2 text-[11.5px] font-medium text-[#D6DEF0]">
                <span className="h-2.5 w-2.5 rounded-[3px] shrink-0" style={{ backgroundColor: seg.color }} aria-hidden="true" />
                <span className="truncate">{seg.label}</span>
              </div>
            ))}
          </div>
        </div>
      );
    }

    case 'helpline': {
      // Verified official Bangladesh helplines from supabase migration 007 & rmgReference.ts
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
              initial={reduced ? false : { opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: i * 0.035, ease: SETTLE_EASE }}
              className="rounded-[10px] bg-[#171B24] px-3 py-1.5 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-1">
                <span className={`${numFont} tabular-nums text-[14px] font-bold text-white leading-none`}>
                  {n(line.num)}
                </span>
                <span className="h-5 w-5 rounded-[5px] bg-[#C83237] flex items-center justify-center shrink-0">
                  <PhoneCall className="w-3 h-3 text-white" strokeWidth={2.2} aria-hidden="true" />
                </span>
              </div>
              <p className="mt-1 text-[10.5px] font-semibold text-white truncate leading-tight">{line.title}</p>
              <p className="text-[9.5px] text-[#949EB0] truncate leading-tight">{line.sub}</p>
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
        solid: '#B8FF35',
        solidDepth: '#669900',
        solidInk: '#0C0E12',
        onDarkAccent: '#B8FF35',
      },
      {
        key: 'attendance',
        icon: CalendarCheck2,
        shortTitle: t('auth.heroAttShort'),
        title: t('auth.heroAttTitle'),
        desc: t('auth.heroAttDesc'),
        solid: '#0369A1',
        solidDepth: '#024064',
        solidInk: '#FFFFFF',
        onDarkAccent: '#38BDF8',
      },
      {
        key: 'ot',
        icon: Clock,
        shortTitle: t('auth.heroOtShort'),
        title: t('auth.heroOtTitle'),
        desc: t('auth.heroOtDesc'),
        solid: '#FF8A24',
        solidDepth: '#B35306',
        solidInk: '#0C0E12',
        onDarkAccent: '#FF8A24',
      },
      {
        key: 'slip',
        icon: FileText,
        shortTitle: t('auth.heroSlipShort'),
        title: t('auth.heroSlipTitle'),
        desc: t('auth.heroSlipDesc'),
        solid: '#15803D',
        solidDepth: '#0B5226',
        solidInk: '#FFFFFF',
        onDarkAccent: '#4ADE80',
      },
      {
        key: 'leave',
        icon: CalendarOff,
        shortTitle: t('auth.heroLeaveShort'),
        title: t('auth.heroLeaveTitle'),
        desc: t('auth.heroLeaveDesc'),
        solid: '#0F766E',
        solidDepth: '#094B46',
        solidInk: '#FFFFFF',
        onDarkAccent: '#2DD4BF',
      },
      {
        key: 'grades',
        icon: Award,
        shortTitle: t('auth.heroGradesShort'),
        title: t('auth.heroGradesTitle'),
        desc: t('auth.heroGradesDesc'),
        solid: '#F5B82E',
        solidDepth: '#A87405',
        solidInk: '#0C0E12',
        onDarkAccent: '#F5B82E',
      },
      {
        key: 'settlement',
        icon: Scale,
        shortTitle: t('auth.heroSettleShort'),
        title: t('auth.heroSettleTitle'),
        desc: t('auth.heroSettleDesc'),
        solid: '#6D28D9',
        solidDepth: '#461790',
        solidInk: '#FFFFFF',
        onDarkAccent: '#C4B5FD',
      },
      {
        key: 'helpline',
        icon: PhoneCall,
        shortTitle: t('auth.heroHelpShort'),
        title: t('auth.heroHelpTitle'),
        desc: t('auth.heroHelpDesc'),
        solid: '#C83237',
        solidDepth: '#821C20',
        solidInk: '#FFFFFF',
        onDarkAccent: '#F87171',
      },
    ],
    [t]
  );

  const total = features.length;
  const [activeIndex, setActiveIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);

  const activeIndexRef = useRef(0);
  const offsetRef = useRef(0);
  const targetOffsetRef = useRef<number | null>(null);
  const isHoveredRef = useRef(false);
  const isFocusedRef = useRef(false);
  const stageDraggingRef = useRef(false);
  const isManualHoldRef = useRef(false);
  const holdTimerRef = useRef<number | null>(null);

  // Live Preview Stage swipe refs
  const stageStartXRef = useRef<number | null>(null);
  const stagePointerIdRef = useRef<number | null>(null);
  const stageDeltaXRef = useRef(0);

  // 120fps GPU 3D Icon Dock refs (zero React re-renders during drag/loop)
  const dockTrackRef = useRef<HTMLDivElement | null>(null);
  const dockItemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const dockWidthRef = useRef(320);
  const dockBaseSizeRef = useRef(48);
  const dockItemStepRef = useRef(60);
  const autoStepElapsedRef = useRef(0);
  const dockDraggingRef = useRef(false);
  const dockPointerIdRef = useRef<number | null>(null);
  const dockStartXRef = useRef(0);
  const dockStartOffsetRef = useRef(0);
  const dockLastXRef = useRef(0);
  const dockLastTimeRef = useRef(0);
  const dockVelocityRef = useRef(0); // items per sec
  const dockMovedPxRef = useRef(0);
  const dockCapturedRef = useRef(false);
  const rafIdRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef(0);
  const wakeLoopRef = useRef<() => void>(() => {});
  const autoStepTimerRef = useRef<number | null>(null);

  const clearAutoStepTimer = useCallback(() => {
    if (autoStepTimerRef.current !== null) {
      window.clearTimeout(autoStepTimerRef.current);
      autoStepTimerRef.current = null;
    }
  }, []);

  const clearHoldTimer = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  const triggerManualHold = useCallback(() => {
    clearHoldTimer();
    clearAutoStepTimer();
    autoStepElapsedRef.current = 0;
    isManualHoldRef.current = true;
    holdTimerRef.current = window.setTimeout(() => {
      autoStepElapsedRef.current = 0;
      isManualHoldRef.current = false;
      wakeLoopRef.current();
    }, MANUAL_HOLD_MS);
  }, [clearHoldTimer, clearAutoStepTimer]);

  const applyDockTransforms = useCallback(
    (offset: number) => {
      const PERSPECTIVE_PX = 820;
      const w = dockWidthRef.current;
      const baseSize = dockBaseSizeRef.current;
      const isCompact = w < 420;

      // Slot ratios, depth, yaw, and opacity for |raw| = [0, 1, 2, 3, 4]
      const ratios = isCompact
        ? [1.0, 0.82, 0.68, 0.56, 0.45]
        : [1.0, 0.86, 0.75, 0.64, 0.52];
      const zSlots = [0, -12, -24, -36, -48];
      const ryDegs = [0, 6, 12, 18, 22];
      const opacities = [1.0, 0.92, 0.78, 0.58, 0];

      // Preserve the crisp inter-icon gap and expand icons flush to the Live Preview Card width
      const targetGap = isCompact
        ? Math.max(7, Math.min(11, w * 0.032))
        : Math.max(12, Math.min(16, w * 0.028));
      const edgeMargin = isCompact ? 8 : 4;

      // Account for CSS perspective + rotateY foreshortening so outer icons reach the card edge
      const projFactors = ratios.map((r, idx) => {
        const persp = PERSPECTIVE_PX / (PERSPECTIVE_PX - zSlots[idx]);
        const cosRy = Math.cos((ryDegs[idx] * Math.PI) / 180);
        return r * persp * cosRy;
      });
      const unitSum = projFactors[0] + 2 * (projFactors[1] + projFactors[2] + projFactors[3]);
      const rawCenterPx = (w - edgeMargin * 2 - 6 * targetGap) / unitSum;
      const maxCenterPx = isCompact ? 60 : 72;
      const centerPx = Math.max(44, Math.min(maxCenterPx, rawCenterPx));
      const actualGap = Math.max(4, (w - edgeMargin * 2 - centerPx * unitSum) / 6);
      const scaleMult = centerPx / baseSize;

      const scales = ratios.map((r) => r * scaleMult);
      const projWidths = projFactors.map((f) => f * centerPx);

      const screenXAnchors = [0, 0, 0, 0, 0];
      screenXAnchors[1] = (projWidths[0] + projWidths[1]) / 2 + actualGap;
      screenXAnchors[2] = screenXAnchors[1] + (projWidths[1] + projWidths[2]) / 2 + actualGap;
      screenXAnchors[3] = screenXAnchors[2] + (projWidths[2] + projWidths[3]) / 2 + actualGap;
      screenXAnchors[4] = screenXAnchors[3] + (projWidths[3] + projWidths[4]) / 2 + actualGap + 8;
      dockItemStepRef.current = screenXAnchors[1];

      for (let i = 0; i < total; i += 1) {
        const el = dockItemRefs.current[i];
        if (!el) continue;

        const raw = shortestSignedDelta(offset, i, total);
        const abs = Math.min(4, Math.abs(raw));
        const lo = Math.min(3, Math.floor(abs));
        const frac = abs - lo;

        const screenXMag =
          screenXAnchors[lo] + (screenXAnchors[lo + 1] - screenXAnchors[lo]) * frac;
        const z = zSlots[lo] + (zSlots[lo + 1] - zSlots[lo]) * frac;
        const ryMag = ryDegs[lo] + (ryDegs[lo + 1] - ryDegs[lo]) * frac;
        const rotateY = -Math.sign(raw) * ryMag;
        const scale = scales[lo] + (scales[lo + 1] - scales[lo]) * frac;
        const rawOpacity = opacities[lo] + (opacities[lo + 1] - opacities[lo]) * frac;
        const opacity = abs > 3 ? rawOpacity * Math.max(0, 1 - (abs - 3) * 1.15) : rawOpacity;

        // Compensate translateX so projected screen edge matches Live Preview Card exactly
        const perspComp = (PERSPECTIVE_PX - z) / PERSPECTIVE_PX;
        const x = Math.sign(raw) * screenXMag * perspComp;
        const zIndex = Math.round(100 - abs * 20);

        el.style.transform = `translate3d(-50%, -50%, 0) translate3d(${x.toFixed(2)}px, 0px, ${z.toFixed(2)}px) rotateY(${rotateY.toFixed(2)}deg) scale(${scale.toFixed(3)})`;
        el.style.opacity = opacity.toFixed(3);
        el.style.zIndex = String(zIndex);
        el.style.pointerEvents = abs > 3.15 ? 'none' : 'auto';
      }
    },
    [total]
  );

  const commitActiveIndex = useCallback(
    (nextIdx: number) => {
      const normalized = positiveMod(nextIdx, total);
      if (normalized === activeIndexRef.current) return;
      const delta = shortestSignedDelta(activeIndexRef.current, normalized, total);
      setDirection(delta >= 0 ? 1 : -1);
      activeIndexRef.current = normalized;
      setActiveIndex(normalized);
    },
    [total]
  );

  const selectFeature = useCallback(
    (nextIdx: number, manual = true) => {
      const normalized = positiveMod(nextIdx, total);
      const delta = shortestSignedDelta(offsetRef.current, normalized, total);
      targetOffsetRef.current = offsetRef.current + delta;
      commitActiveIndex(normalized);

      if (manual) {
        triggerManualHold();
      } else {
        clearHoldTimer();
        isManualHoldRef.current = false;
      }
      wakeLoopRef.current();
    },
    [total, commitActiveIndex, triggerManualHold, clearHoldTimer]
  );

  useEffect(
    () => () => {
      clearHoldTimer();
      clearAutoStepTimer();
    },
    [clearHoldTimer, clearAutoStepTimer]
  );

  // Measure dock width cleanly so 3D icons span the exact width of the card above
  useEffect(() => {
    const node = dockTrackRef.current;
    if (!node) return;
    const measure = () => {
      const w = node.clientWidth || 320;
      const firstSquare = dockItemRefs.current[0]?.firstElementChild as HTMLElement | null;
      const measuredBase = firstSquare?.offsetWidth || (w < 420 ? 48 : 54);
      dockWidthRef.current = w;
      dockBaseSizeRef.current = measuredBase;
      applyDockTransforms(offsetRef.current);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    return () => ro.disconnect();
  }, [applyDockTransforms]);

  // Demand-driven 120fps requestAnimationFrame loop: runs only while dragging or settling,
  // and schedules auto-step via a lightweight timer (zero idle CPU/battery drain on mobile).
  useEffect(() => {
    let unmounted = false;

    const scheduleAutoStep = () => {
      clearAutoStepTimer();
      if (unmounted || reduced) return;
      if (
        typeof document !== 'undefined' &&
        document.hidden
      ) {
        return;
      }
      if (
        isHoveredRef.current ||
        isFocusedRef.current ||
        stageDraggingRef.current ||
        dockDraggingRef.current ||
        isManualHoldRef.current
      ) {
        return;
      }
      autoStepTimerRef.current = window.setTimeout(() => {
        autoStepTimerRef.current = null;
        if (unmounted || reduced) return;
        if (typeof document !== 'undefined' && document.hidden) return;
        if (
          isHoveredRef.current ||
          isFocusedRef.current ||
          stageDraggingRef.current ||
          dockDraggingRef.current ||
          isManualHoldRef.current
        ) {
          return;
        }
        const nextIdx = positiveMod(activeIndexRef.current + 1, total);
        const delta = shortestSignedDelta(offsetRef.current, nextIdx, total);
        targetOffsetRef.current = offsetRef.current + delta;
        commitActiveIndex(nextIdx);
        wakeLoop();
      }, AUTO_STEP_INTERVAL_MS);
    };

    const tick = (now: number) => {
      rafIdRef.current = null;
      if (unmounted) return;

      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTimeRef.current) / 1000));
      lastFrameTimeRef.current = now;

      let keepRunning = false;

      if (dockDraggingRef.current) {
        keepRunning = true;
      } else if (targetOffsetRef.current !== null) {
        const diff = targetOffsetRef.current - offsetRef.current;
        if (Math.abs(diff) < 0.0025) {
          offsetRef.current = positiveMod(Math.round(targetOffsetRef.current), total);
          targetOffsetRef.current = null;
        } else {
          const ease = 1 - Math.exp(-12.5 * dt);
          offsetRef.current += diff * ease;
          keepRunning = true;
        }

        const nearest = positiveMod(Math.round(offsetRef.current), total);
        if (nearest !== activeIndexRef.current) {
          commitActiveIndex(nearest);
        }
      }

      applyDockTransforms(offsetRef.current);

      if (keepRunning) {
        rafIdRef.current = window.requestAnimationFrame(tick);
      } else {
        scheduleAutoStep();
      }
    };

    const wakeLoop = () => {
      if (unmounted) return;
      if (rafIdRef.current !== null) return;
      lastFrameTimeRef.current = performance.now();
      rafIdRef.current = window.requestAnimationFrame(tick);
    };

    wakeLoopRef.current = wakeLoop;

    const handleVisibilityChange = () => {
      if (document.hidden) {
        clearAutoStepTimer();
      } else if (rafIdRef.current === null && targetOffsetRef.current === null && !dockDraggingRef.current) {
        scheduleAutoStep();
      } else {
        wakeLoop();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    applyDockTransforms(offsetRef.current);
    scheduleAutoStep();

    return () => {
      unmounted = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      clearAutoStepTimer();
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [applyDockTransforms, commitActiveIndex, clearAutoStepTimer, reduced, total]);

  // Live Preview Stage swipe handlers
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    stageStartXRef.current = e.clientX;
    stagePointerIdRef.current = e.pointerId;
    stageDeltaXRef.current = 0;
    stageDraggingRef.current = true;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stageStartXRef.current === null) return;
    if (stagePointerIdRef.current !== null && e.pointerId !== stagePointerIdRef.current) return;
    stageDeltaXRef.current = e.clientX - stageStartXRef.current;
  };

  const handlePointerEnd = () => {
    if (stageStartXRef.current === null) return;
    const dx = stageDeltaXRef.current;
    stageStartXRef.current = null;
    stagePointerIdRef.current = null;
    stageDeltaXRef.current = 0;
    stageDraggingRef.current = false;

    if (Math.abs(dx) >= SWIPE_THRESHOLD_PX) {
      selectFeature(activeIndexRef.current + (dx < 0 ? 1 : -1), true);
    } else {
      wakeLoopRef.current();
    }
  };

  // 3D Icon Dock pointer drag handlers (1:1 GPU tracking + inertial snap)
  const handleDockPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    dockDraggingRef.current = true;
    dockPointerIdRef.current = e.pointerId;
    dockStartXRef.current = e.clientX;
    dockLastXRef.current = e.clientX;
    dockLastTimeRef.current = performance.now();
    dockStartOffsetRef.current = offsetRef.current;
    dockVelocityRef.current = 0;
    dockMovedPxRef.current = 0;
    dockCapturedRef.current = false;
    targetOffsetRef.current = null;
    triggerManualHold();
    wakeLoopRef.current();
  };

  const handleDockPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dockDraggingRef.current) return;
    if (dockPointerIdRef.current !== null && e.pointerId !== dockPointerIdRef.current) return;

    const now = performance.now();
    const dxTotal = e.clientX - dockStartXRef.current;
    const dxStep = e.clientX - dockLastXRef.current;
    const dtMs = Math.max(1, now - dockLastTimeRef.current);

    dockMovedPxRef.current = Math.max(dockMovedPxRef.current, Math.abs(dxTotal));
    if (!dockCapturedRef.current && dockMovedPxRef.current >= DRAG_CLICK_GUARD_PX) {
      dockCapturedRef.current = true;
      try {
        dockTrackRef.current?.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable
      }
    }

    const pxPerItem = Math.max(42, dockItemStepRef.current);
    const nextOffset = dockStartOffsetRef.current - dxTotal / pxPerItem;
    offsetRef.current = nextOffset;

    const instVel = -(dxStep / pxPerItem) / (dtMs / 1000);
    dockVelocityRef.current = dockVelocityRef.current * 0.6 + instVel * 0.4;

    dockLastXRef.current = e.clientX;
    dockLastTimeRef.current = now;

    const nearest = positiveMod(Math.round(nextOffset), total);
    if (nearest !== activeIndexRef.current) {
      commitActiveIndex(nearest);
    }
  };

  const handleDockPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dockDraggingRef.current) return;
    if (dockCapturedRef.current) {
      try {
        dockTrackRef.current?.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if already released
      }
      dockCapturedRef.current = false;
    }
    dockDraggingRef.current = false;
    dockPointerIdRef.current = null;

    if (dockMovedPxRef.current >= DRAG_CLICK_GUARD_PX) {
      const momentumItems = Math.max(-2.2, Math.min(2.2, dockVelocityRef.current * 0.2));
      const landing = Math.round(offsetRef.current + momentumItems);
      targetOffsetRef.current = landing;
      commitActiveIndex(landing);
    }
    triggerManualHold();
    wakeLoopRef.current();
  };

  const handleStageKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      selectFeature(activeIndexRef.current - 1, true);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      selectFeature(activeIndexRef.current + 1, true);
    }
  };

  const active = features[activeIndex];
  const ActiveIcon = active.icon;
  const counterText = `${String(activeIndex + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;

  const facts = [
    { value: t('auth.heroFact1Value'), label: t('auth.heroFact1Label'), color: '#B8FF35' },
    { value: t('auth.heroFact2Value'), label: t('auth.heroFact2Label'), color: '#38BDF8' },
    { value: t('auth.heroFact3Value'), label: t('auth.heroFact3Label'), color: '#F5B82E' },
  ];

  return (
    <section
      aria-label={t('auth.welcomeTitle')}
      onMouseEnter={() => {
        isHoveredRef.current = true;
        clearAutoStepTimer();
      }}
      onMouseLeave={() => {
        isHoveredRef.current = false;
        wakeLoopRef.current();
      }}
      className="rounded-card glossy-hero p-5 sm:p-6 lg:p-7 flex flex-col justify-between gap-4 sm:gap-5 mb-4 lg:mb-0"
    >
      {/* Zone 1: Clean Editorial Header */}
      <div>
        <p
          className={`inline-flex items-center gap-2 text-[#B8FF35] ${
            isBn
              ? 'text-[12.5px] font-semibold tracking-normal leading-snug'
              : 'text-[11px] font-bold uppercase tracking-[0.09em] leading-none'
          }`}
        >
          <span className="h-1.5 w-1.5 rounded-[1px] bg-[#B8FF35] shrink-0" aria-hidden="true" />
          <span>{t('appTagline')}</span>
        </p>
        <h1
          className={`mt-2 text-white text-balance ${
            isBn
              ? 'text-[25px] sm:text-[29px] lg:text-[32px] font-bold tracking-[-0.01em] leading-[1.24]'
              : 'text-[26px] sm:text-[30px] lg:text-[33px] font-extrabold tracking-[-0.032em] leading-[1.08]'
          }`}
        >
          {t('auth.welcomeTitle')}
        </h1>
        <p
          className={`mt-2 text-[#ABB4C4] max-w-[44ch] ${
            isBn
              ? 'text-[13.5px] sm:text-[14px] font-normal leading-[1.65]'
              : 'text-[13px] sm:text-[13.5px] font-normal leading-[1.58]'
          }`}
        >
          {t('auth.welcomeSubtitle')}
        </p>
      </div>

      {/* Zone 2: Flat Architectural Live Mini-App Stage (no progress bar, no radial glow, no arrows) */}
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
          onFocus={() => {
            isFocusedRef.current = true;
            clearAutoStepTimer();
          }}
          onBlur={() => {
            isFocusedRef.current = false;
            wakeLoopRef.current();
          }}
          style={{ touchAction: 'pan-y' }}
          className="relative rounded-[14px] bg-[#0C0E12] border border-white/[0.08] overflow-hidden select-none cursor-grab active:cursor-grabbing focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF35]"
        >
          {/* Solid Header Bar inside Preview Stage */}
          <div className="flex items-center justify-between gap-3 px-4 h-[48px] bg-[#141820] border-b border-white/[0.07]">
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <motion.span
                key={`icon-${active.key}`}
                initial={reduced ? false : { scale: 0.82, opacity: 0.6 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.18, ease: SETTLE_EASE }}
                className="h-7 w-7 rounded-[7px] flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: active.solid,
                  color: active.solidInk,
                }}
              >
                <ActiveIcon
                  className="w-4 h-4"
                  strokeWidth={2.25}
                  aria-hidden="true"
                />
              </motion.span>
              <motion.span
                key={`title-${active.key}`}
                initial={reduced ? false : { opacity: 0, y: 3 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16, ease: SETTLE_EASE }}
                className="text-[12.5px] font-bold text-white truncate"
              >
                {active.title}
              </motion.span>
            </span>
            <span className="px-2 py-0.5 rounded-[5px] bg-[#212630] font-mono tabular-nums text-[10.5px] font-semibold text-[#CBD2DE] shrink-0">
              {counterText}
            </span>
          </div>

          {/* Crisp Mini-UI Canvas — fixed locked height matches attendance & ot on every slide */}
          <div className="px-4 py-3 sm:px-5 sm:py-3 h-[178px] sm:h-[186px] overflow-hidden flex flex-col justify-center">
            <AnimatePresence mode="wait" initial={false} custom={direction}>
              <motion.div
                key={active.key}
                custom={direction}
                initial={reduced ? false : { opacity: 0, x: direction > 0 ? 16 : -16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={reduced ? undefined : { opacity: 0, x: direction > 0 ? -16 : 16 }}
                transition={{ duration: 0.18, ease: SETTLE_EASE }}
                className="w-full"
              >
                <FeatureLiveScene
                  featureKey={active.key}
                  isBn={isBn}
                  reduced={reduced}
                  solid={active.solid}
                  solidInk={active.solidInk}
                  onDarkAccent={active.onDarkAccent}
                  t={t}
                />
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Clean Footer Description Row with Solid Left Key Bar */}
          <div className="px-4 h-[38px] bg-[#141820] border-t border-white/[0.07] flex items-center gap-2.5 overflow-hidden">
            <span
              className="h-3.5 w-[3px] rounded-full shrink-0 transition-colors duration-150"
              style={{ backgroundColor: active.solid }}
              aria-hidden="true"
            />
            <p className="text-[11.5px] text-[#CBD2DE] font-medium leading-snug truncate flex-1 min-w-0">
              {active.desc}
            </p>
          </div>
        </div>

        {/* Zone 3: Full-Width 120fps 3D Icon Carousel (steps 1-by-1 every 1s, borderless sculpted keycaps) */}
        <div
          ref={dockTrackRef}
          role="tablist"
          aria-label={t('auth.heroSlideLabel')}
          onPointerDown={handleDockPointerDown}
          onPointerMove={handleDockPointerMove}
          onPointerUp={handleDockPointerEnd}
          onPointerCancel={handleDockPointerEnd}
          onKeyDown={handleStageKeyDown}
          onFocus={() => {
            isFocusedRef.current = true;
            clearAutoStepTimer();
          }}
          onBlur={() => {
            isFocusedRef.current = false;
            wakeLoopRef.current();
          }}
          style={{
            perspective: '820px',
            transformStyle: 'preserve-3d',
            touchAction: 'pan-y',
            maskImage: 'linear-gradient(to right, transparent 0%, black 5%, black 95%, transparent 100%)',
            WebkitMaskImage: 'linear-gradient(to right, transparent 0%, black 5%, black 95%, transparent 100%)',
          }}
          className="relative h-[108px] sm:h-[124px] w-full overflow-hidden select-none cursor-grab active:cursor-grabbing"
        >
          {features.map((item, idx) => {
            const TileIcon = item.icon;
            const isSelected = idx === activeIndex;
            return (
              <button
                key={item.key}
                ref={(el) => {
                  dockItemRefs.current[idx] = el;
                }}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-label={item.title}
                onClick={() => {
                  if (dockMovedPxRef.current >= DRAG_CLICK_GUARD_PX) return;
                  selectFeature(idx, true);
                }}
                style={{
                  transform: 'translate3d(-50%, -50%, 0)',
                  transformStyle: 'preserve-3d',
                  willChange: 'transform, opacity',
                }}
                className="absolute left-1/2 top-[48%] flex flex-col items-center gap-2 focus:outline-none group"
              >
                <span
                  style={{
                    backgroundColor: item.solid,
                    color: item.solidInk,
                    boxShadow: `0 5px 0 0 ${item.solidDepth}, 0 12px 22px -10px rgba(0, 0, 0, 0.72)`,
                  }}
                  className="h-12 w-12 sm:h-[54px] sm:w-[54px] rounded-[15px] flex items-center justify-center transition-transform duration-75 group-active:translate-y-[2px]"
                >
                  <TileIcon
                    className="w-[22px] h-[22px] sm:w-6 sm:h-6"
                    strokeWidth={2.25}
                    aria-hidden="true"
                  />
                </span>
                <span
                  aria-hidden={!isSelected}
                  className={`text-[9.5px] sm:text-[10px] leading-tight whitespace-nowrap text-white font-semibold transition-[opacity,transform] duration-150 pointer-events-none ${
                    isSelected
                      ? 'opacity-100 translate-y-0'
                      : 'opacity-0 translate-y-0.5'
                  }`}
                >
                  {item.shortTitle}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Zone 4: Bottom Factual Highlights Strip */}
      <div className="grid grid-cols-3 divide-x divide-white/[0.08] pt-3.5 border-t border-white/[0.08]">
        {facts.map((fact) => (
          <div key={fact.value} className="min-w-0 px-2 first:pl-0 last:pr-0 text-center sm:text-left">
            <p
              className={`${
                isBn
                  ? 'font-sans text-[13.5px] sm:text-[14.5px] font-bold tracking-normal'
                  : 'font-mono text-[13px] sm:text-[14px] font-semibold tracking-[-0.02em]'
              } tabular-nums leading-tight truncate`}
              style={{ color: fact.color }}
            >
              {fact.value}
            </p>
            <p
              className={`mt-1 text-[11px] font-medium text-[#96A0B2] leading-snug truncate ${
                isBn ? 'tracking-normal' : 'tracking-[0.01em]'
              }`}
            >
              {fact.label}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
};
