import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  BadgePercent,
  Calculator,
  CalendarHeart,
  ChevronLeft,
  ChevronRight,
  Clock,
  ShieldCheck,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

type HeroFeatureKey = 'ledger' | 'ot' | 'lock' | 'leave' | 'grades';

interface HeroFeatureItem {
  key: HeroFeatureKey;
  icon: React.ComponentType<{
    className?: string;
    strokeWidth?: number;
    'aria-hidden'?: boolean;
  }>;
  shortTitle: string;
  title: string;
  desc: string;
  metric: string;
  caption: string;
  /** Solid in-app BetonHisab colors matching DailyLogBottomSheet & index.css */
  solidBg: string;
  solidBorder: string;
  solidText: string;
  solidHex: string;
  barWeights: [number, number, number, number];
}

const SETTLE_EASE = [0.16, 1, 0.3, 1] as const;
const AUTO_INTERVAL_MS = 3400;
const CARD_GAP_PX = 8;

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
        metric: t('auth.heroLedgerMetric'),
        caption: t('auth.heroLedgerCaption'),
        solidBg: '#B8FF35',
        solidBorder: '#9BE01C',
        solidText: '#090D0A',
        solidHex: '#B8FF35',
        barWeights: [1, 0.78, 0.78, 0.78],
      },
      {
        key: 'ot',
        icon: Clock,
        shortTitle: t('auth.heroOtShort'),
        title: t('auth.heroOtTitle'),
        desc: t('auth.heroOtDesc'),
        metric: t('auth.heroOtMetric'),
        caption: t('auth.heroOtCaption'),
        solidBg: '#FF8A24',
        solidBorder: '#E37412',
        solidText: '#090D0A',
        solidHex: '#FF8A24',
        barWeights: [0.78, 1, 1, 0.78],
      },
      {
        key: 'lock',
        icon: ShieldCheck,
        shortTitle: t('auth.heroLockShort'),
        title: t('auth.heroLockTitle'),
        desc: t('auth.heroLockDesc'),
        metric: t('auth.heroLockMetric'),
        caption: t('auth.heroLockCaption'),
        solidBg: '#38BDF8',
        solidBorder: '#0284C7',
        solidText: '#04141D',
        solidHex: '#38BDF8',
        barWeights: [1, 1, 1, 1],
      },
      {
        key: 'leave',
        icon: CalendarHeart,
        shortTitle: t('auth.heroLeaveShort'),
        title: t('auth.heroLeaveTitle'),
        desc: t('auth.heroLeaveDesc'),
        metric: t('auth.heroLeaveMetric'),
        caption: t('auth.heroLeaveCaption'),
        solidBg: '#2DD4BF',
        solidBorder: '#0D9488',
        solidText: '#042F2E',
        solidHex: '#2DD4BF',
        barWeights: [0.78, 0.78, 0.78, 1],
      },
      {
        key: 'grades',
        icon: BadgePercent,
        shortTitle: t('auth.heroGradesShort'),
        title: t('auth.heroGradesTitle'),
        desc: t('auth.heroGradesDesc'),
        metric: t('auth.heroGradesMetric'),
        caption: t('auth.heroGradesCaption'),
        solidBg: '#F5B82E',
        solidBorder: '#D99B16',
        solidText: '#090D0A',
        solidHex: '#F5B82E',
        barWeights: [1, 1, 0.78, 1],
      },
    ],
    [t]
  );

  const total = features.length;
  const [trackIndex, setTrackIndex] = useState(0);
  const [enableTransition, setEnableTransition] = useState(true);
  const [isPaused, setIsPaused] = useState(false);
  const [direction, setDirection] = useState<1 | -1>(1);
  const snapTimerRef = useRef<number | null>(null);

  // Duplicate first 3 cards at the end so the 3-up horizontal rail glides continuously from right to left
  const trackItems = useMemo(
    () => [
      ...features.map((item, idx) => ({ item, originIndex: idx, copyKey: `a-${item.key}` })),
      ...features
        .slice(0, 3)
        .map((item, idx) => ({ item, originIndex: idx, copyKey: `b-${item.key}` })),
    ],
    [features]
  );

  const activeIndex = ((trackIndex % total) + total) % total;
  const active = features[activeIndex];

  const clearSnapTimer = useCallback(() => {
    if (snapTimerRef.current !== null) {
      window.clearTimeout(snapTimerRef.current);
      snapTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearSnapTimer(), [clearSnapTimer]);

  const scheduleWrapReset = useCallback(
    (nextIndex: number) => {
      if (nextIndex === total) {
        clearSnapTimer();
        snapTimerRef.current = window.setTimeout(() => {
          setEnableTransition(false);
          setTrackIndex(0);
        }, reduced ? 0 : 540);
      }
    },
    [total, reduced, clearSnapTimer]
  );

  useEffect(() => {
    if (!enableTransition) {
      const raf = window.requestAnimationFrame(() => {
        setEnableTransition(true);
      });
      return () => window.cancelAnimationFrame(raf);
    }
  }, [enableTransition]);

  const stepNext = useCallback(() => {
    setDirection(1);
    setEnableTransition(true);
    setTrackIndex((prev) => {
      if (prev >= total) {
        return 1;
      }
      const next = prev + 1;
      scheduleWrapReset(next);
      return next;
    });
  }, [total, scheduleWrapReset]);

  const stepPrev = useCallback(() => {
    setDirection(-1);
    clearSnapTimer();
    if (trackIndex <= 0) {
      setEnableTransition(false);
      setTrackIndex(total);
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          setEnableTransition(true);
          setTrackIndex(total - 1);
        });
      });
      return;
    }
    setEnableTransition(true);
    setTrackIndex((prev) => Math.max(0, prev - 1));
  }, [trackIndex, total, clearSnapTimer]);

  const jumpToFeature = useCallback(
    (targetIdx: number) => {
      clearSnapTimer();
      setIsPaused(true);
      const current = ((trackIndex % total) + total) % total;
      setDirection(targetIdx >= current ? 1 : -1);
      setEnableTransition(true);
      setTrackIndex(targetIdx);
    },
    [trackIndex, total, clearSnapTimer]
  );

  useEffect(() => {
    if (reduced || isPaused) return;
    const id = window.setInterval(() => {
      stepNext();
    }, AUTO_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [reduced, isPaused, stepNext]);

  const segments = [
    { key: 'basic', label: t('auth.heroPayBasic'), color: '#B8FF35', flex: 'flex-[46]', opacity: active.barWeights[0] },
    { key: 'ot', label: t('auth.heroPayOt'), color: '#FF8A24', flex: 'flex-[24]', opacity: active.barWeights[1] },
    { key: 'bills', label: t('auth.heroPayBills'), color: '#38BDF8', flex: 'flex-[16]', opacity: active.barWeights[2] },
    { key: 'bonus', label: t('auth.heroPayBonus'), color: '#2DD4BF', flex: 'flex-[14]', opacity: active.barWeights[3] },
  ];

  const facts = [
    { value: t('auth.heroFact1Value'), label: t('auth.heroFact1Label'), color: '#B8FF35' },
    { value: t('auth.heroFact2Value'), label: t('auth.heroFact2Label'), color: '#38BDF8' },
    { value: t('auth.heroFact3Value'), label: t('auth.heroFact3Label'), color: '#F5B82E' },
  ];

  const ActiveIcon = active.icon;

  return (
    <section
      aria-label={t('auth.welcomeTitle')}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocusCapture={() => setIsPaused(true)}
      onBlurCapture={() => setIsPaused(false)}
      className="rounded-card glossy-hero p-5 sm:p-6 flex flex-col justify-between gap-5 mb-5 lg:mb-0"
    >
      {/* Top Editorial Header + Active Solid-Color Spotlight */}
      <div>
        <p className="text-xs font-semibold text-[#B8FF35] leading-snug">
          {t('appTagline')}
        </p>

        <h1 className="mt-2 text-[23px] sm:text-[26px] font-bold tracking-tight leading-[1.22] text-white">
          {t('auth.welcomeTitle')}
        </h1>

        <p className="mt-2 text-[12.5px] sm:text-[13.5px] text-[#A8B4AA] leading-relaxed max-w-[44ch]">
          {t('auth.welcomeSubtitle')}
        </p>

        {/* Active Feature Spotlight Band — single cohesive surface keyed to active solid color */}
        <div
          className="mt-5 rounded-card bg-[#141C16] p-4 border-[1.5px] transition-colors duration-300 relative overflow-hidden"
          style={{ borderColor: active.solidHex }}
        >
          <div className="min-h-[80px] flex flex-col justify-center">
            <AnimatePresence mode="wait" initial={false} custom={direction}>
              <motion.div
                key={active.key}
                custom={direction}
                initial={reduced ? false : { opacity: 0, x: direction > 0 ? 28 : -28 }}
                animate={{ opacity: 1, x: 0 }}
                exit={reduced ? undefined : { opacity: 0, x: direction > 0 ? -28 : 28 }}
                transition={{ duration: 0.28, ease: SETTLE_EASE }}
                className="flex items-start gap-3.5"
              >
                {/* Solid Color Icon Tile matching in-app BetonHisab style */}
                <span
                  className="shrink-0 mt-0.5 h-11 w-11 rounded-control border flex items-center justify-center shadow-sm"
                  style={{
                    backgroundColor: active.solidBg,
                    borderColor: active.solidBorder,
                    color: active.solidText,
                  }}
                >
                  <ActiveIcon className="h-5 w-5" strokeWidth={2.25} aria-hidden={true} />
                </span>

                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-bold text-white leading-snug">
                    {active.title}
                  </p>
                  <p
                    className={`mt-0.5 ${
                      isBn ? 'font-sans' : 'font-mono'
                    } tabular-nums text-[20px] sm:text-[22px] font-bold tracking-tight leading-tight transition-colors`}
                    style={{ color: active.solidHex }}
                  >
                    {active.metric}
                  </p>
                  <p className="mt-1 text-[11.5px] text-[#B0BCB2] leading-snug">
                    {active.caption}
                  </p>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Solid 4-Color Wage Composition Bar */}
          <div className="mt-3.5 flex h-2 w-full items-center gap-1" aria-hidden="true">
            {segments.map((seg, i) => {
              const isFocus = seg.opacity >= 0.99;
              return (
                <motion.span
                  key={seg.key}
                  className={`${seg.flex} h-full rounded-full`}
                  style={{
                    backgroundColor: seg.color,
                    transformOrigin: 'left center',
                  }}
                  initial={reduced ? false : { scaleX: 0, scaleY: isFocus ? 1.25 : 0.78 }}
                  animate={{ scaleX: 1, scaleY: isFocus ? 1.25 : 0.78 }}
                  transition={{
                    scaleX: { duration: reduced ? 0 : 0.4, delay: i * 0.05, ease: SETTLE_EASE },
                    scaleY: { duration: reduced ? 0 : 0.22, ease: SETTLE_EASE },
                  }}
                />
              );
            })}
          </div>

          {/* Unboxed solid-swatch legend synced with bar */}
          <div
            className="mt-2.5 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[11px] font-semibold text-[#E2EAE3]"
            aria-hidden="true"
          >
            {segments.map((seg) => (
              <span key={seg.key} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span
                  className="h-2.5 w-2.5 rounded-[3px] shrink-0"
                  style={{ backgroundColor: seg.color }}
                />
                <span>{seg.label}</span>
              </span>
            ))}
          </div>
        </div>

        {/* Clean Unboxed Factual Product Highlights Row (no pills, no fake stats) */}
        <div className="mt-4 grid grid-cols-3 divide-x divide-[#243027] border-b border-[#222E25] pb-4">
          {facts.map((fact) => (
            <div key={fact.value} className="px-2 first:pl-0 last:pr-0 text-center sm:text-left">
              <p
                className={`${
                  isBn ? 'font-sans' : 'font-mono'
                } tabular-nums text-[12.5px] sm:text-[13px] font-bold leading-tight`}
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
      </div>

      {/* Horizontal 3-Up Auto-Sliding Feature Rail with Solid Icon Tiles */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11.5px] font-semibold text-[#C8D3CA]">
            {t('auth.heroSlideLabel')}
          </span>

          <div className="flex items-center gap-1.5">
            {/* Solid segmented progress dots */}
            <div className="flex items-center gap-1 mr-1" role="tablist" aria-label={t('auth.heroSlideLabel')}>
              {features.map((item, idx) => {
                const isSelected = idx === activeIndex;
                return (
                  <button
                    key={item.key}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    aria-label={item.title}
                    onClick={() => jumpToFeature(idx)}
                    className="h-1.5 rounded-full transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF35]"
                    style={{
                      width: isSelected ? 18 : 6,
                      backgroundColor: isSelected ? item.solidHex : '#324136',
                    }}
                  />
                );
              })}
            </div>

            <button
              type="button"
              aria-label={t('auth.heroPrevFeature')}
              onClick={() => {
                setIsPaused(true);
                stepPrev();
              }}
              className="h-7 w-7 rounded-control bg-[#18211B] border border-[#2B392F] text-[#D7E0D8] hover:text-white hover:border-[#B8FF35] flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF35]"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden={true} />
            </button>
            <button
              type="button"
              aria-label={t('auth.heroNextFeature')}
              onClick={() => {
                setIsPaused(true);
                stepNext();
              }}
              className="h-7 w-7 rounded-control bg-[#18211B] border border-[#2B392F] text-[#D7E0D8] hover:text-white hover:border-[#B8FF35] flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF35]"
            >
              <ChevronRight className="h-3.5 w-3.5" aria-hidden={true} />
            </button>
          </div>
        </div>

        {/* Overflow-clipped horizontal track showing 3 cards side-by-side at a time */}
        <div
          className="overflow-hidden w-full -mx-1 px-1 py-0.5"
          role="group"
          aria-label={t('auth.heroSlideLabel')}
        >
          <div
            className="flex"
            style={{
              gap: `${CARD_GAP_PX}px`,
              transform: `translate3d(calc(-${trackIndex} * ((100% + ${CARD_GAP_PX}px) / 3)), 0, 0)`,
              transition:
                enableTransition && !reduced
                  ? 'transform 520ms cubic-bezier(0.22, 1, 0.36, 1)'
                  : 'none',
              willChange: 'transform',
            }}
          >
            {trackItems.map(({ item, originIndex, copyKey }, railIdx) => {
              const Icon = item.icon;
              const isCurrent = railIdx === trackIndex || (trackIndex === total && railIdx === total);
              const isVisibleClone = originIndex === activeIndex && railIdx >= total;
              const highlighted = isCurrent || isVisibleClone;
              return (
                <button
                  key={copyKey}
                  type="button"
                  aria-pressed={originIndex === activeIndex}
                  onClick={() => jumpToFeature(originIndex)}
                  style={{
                    flex: `0 0 calc((100% - ${CARD_GAP_PX * 2}px) / 3)`,
                    borderColor: highlighted ? item.solidHex : '#263329',
                  }}
                  className={`relative rounded-control border-[1.5px] px-2 py-3 flex flex-col items-center justify-center text-center gap-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF35] ${
                    highlighted
                      ? 'bg-[#19231C]'
                      : 'bg-[#131B15] hover:bg-[#172019]'
                  }`}
                >
                  {/* Solid colored icon tile matching the interior BetonHisab components */}
                  <span
                    className="h-9 w-9 rounded-control border flex items-center justify-center shrink-0 shadow-sm"
                    style={{
                      backgroundColor: item.solidBg,
                      borderColor: item.solidBorder,
                      color: item.solidText,
                    }}
                  >
                    <Icon className="h-[18px] w-[18px]" strokeWidth={2.25} aria-hidden={true} />
                  </span>

                  <span
                    className={`block text-[11px] sm:text-[11.5px] font-bold leading-tight line-clamp-2 transition-colors ${
                      highlighted ? 'text-white' : 'text-[#C2CCC3]'
                    }`}
                  >
                    {item.shortTitle}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
