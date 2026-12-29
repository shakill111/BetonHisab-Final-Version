import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useTranslation } from 'react-i18next';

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
  shortTitle: string;
  title: string;
  desc: string;
  metric: string;
  caption: string;
  accent: string;
  accentDeep: string;
  surfaceTint: string;
  edgeColor: string;
  glowRgba: string;
}

const AUTO_ADVANCE_MS = 4200;
const HOLD_AFTER_INTERACT_MS = 6500;
const SWIPE_THRESHOLD_PX = 34;
const SPRING_DECK = { type: 'spring', stiffness: 360, damping: 30, mass: 0.85 } as const;

const positiveMod = (n: number, m: number) => ((n % m) + m) % m;

/**
 * Rich, layered modern 3D-feel SVG emblems matching BetonHisab's vibrant feature palette.
 * Rendered crisply inside both the stacked Wallet card deck and the sleek bottom dock.
 */
const FeatureEmblem: React.FC<{ featureKey: HeroFeatureKey; className?: string }> = ({
  featureKey,
  className = 'w-14 h-14',
}) => {
  switch (featureKey) {
    case 'ledger':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <rect x="12" y="9" width="40" height="48" rx="11" fill="#77C200" />
          <rect x="12" y="6" width="40" height="47" rx="11" fill="#B8FF35" />
          <rect x="17.5" y="12" width="29" height="12.5" rx="4.5" fill="#090D0A" />
          <rect x="21.5" y="16.5" width="12.5" height="3.2" rx="1.6" fill="#B8FF35" />
          <circle cx="40.5" cy="18.1" r="2.2" fill="#FFFFFF" />
          <rect x="17.5" y="29" width="7.8" height="6.8" rx="2.4" fill="#090D0A" />
          <rect x="28.1" y="29" width="7.8" height="6.8" rx="2.4" fill="#090D0A" />
          <rect x="38.7" y="29" width="7.8" height="6.8" rx="2.4" fill="#090D0A" />
          <rect x="17.5" y="39" width="7.8" height="6.8" rx="2.4" fill="#090D0A" />
          <rect x="28.1" y="39" width="7.8" height="6.8" rx="2.4" fill="#090D0A" />
          <rect x="38.7" y="39" width="7.8" height="6.8" rx="2.4" fill="#FFFFFF" />
        </svg>
      );

    case 'attendance':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <rect x="9" y="15" width="46" height="42" rx="11" fill="#0284C7" />
          <rect x="9" y="12" width="46" height="40" rx="11" fill="#38BDF8" />
          <path
            d="M9 23C9 16.925 13.925 12 20 12H44C50.075 12 55 16.925 55 23V24.5H9V23Z"
            fill="#0369A1"
          />
          <rect x="19.5" y="6" width="6.2" height="11" rx="3.1" fill="#FFFFFF" />
          <rect x="38.3" y="6" width="6.2" height="11" rx="3.1" fill="#FFFFFF" />
          <path
            d="M22.5 38L29.2 44.5L42.5 30.8"
            stroke="#04141D"
            strokeWidth="5.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'ot':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <rect x="26.5" y="6" width="11" height="6.2" rx="3.1" fill="#C25906" />
          <path d="M46.5 13.5L51.5 18.5" stroke="#EA7A16" strokeWidth="5" strokeLinecap="round" />
          <circle cx="32" cy="36" r="21.5" fill="#C25906" />
          <circle cx="32" cy="33.5" r="21" fill="#FF8A24" />
          <circle cx="32" cy="33.5" r="14.5" fill="#090D0A" />
          <path
            d="M32 23.8V33.8L38.8 37.8"
            stroke="#FF8A24"
            strokeWidth="4.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="32" cy="33.5" r="2.8" fill="#FFFFFF" />
        </svg>
      );

    case 'slip':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <path
            d="M14 12C14 8.686 16.686 6 20 6H39L50 17V54L44 49.8L38 54L32 49.8L26 54L20 49.8L14 54V12Z"
            fill="#15803D"
            transform="translate(0 3)"
          />
          <path
            d="M14 12C14 8.686 16.686 6 20 6H39L50 17V53L44 48.8L38 53L32 48.8L26 53L20 48.8L14 53V12Z"
            fill="#4ADE80"
          />
          <path d="M39 6L50 17H42C40.343 17 39 15.657 39 14V6Z" fill="#166534" />
          <rect x="21" y="21" width="16" height="4.2" rx="2.1" fill="#052E16" />
          <rect x="21" y="29" width="22" height="3.6" rx="1.8" fill="#052E16" />
          <rect x="21" y="36.5" width="14" height="3.6" rx="1.8" fill="#FFFFFF" />
          <circle cx="40.5" cy="38.3" r="3" fill="#052E16" />
        </svg>
      );

    case 'leave':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <path
            d="M32 54C32 54 11 41.4 11 25.4C11 17.6 17.2 11.5 24.4 11.5C27.8 11.5 30.5 13 32 15.4C33.5 13 36.2 11.5 39.6 11.5C46.8 11.5 53 17.6 53 25.4C53 41.4 32 54 32 54Z"
            fill="#0F766E"
            transform="translate(0 3)"
          />
          <path
            d="M32 54C32 54 11 41.4 11 25.4C11 17.6 17.2 11.5 24.4 11.5C27.8 11.5 30.5 13 32 15.4C33.5 13 36.2 11.5 39.6 11.5C46.8 11.5 53 17.6 53 25.4C53 41.4 32 54 32 54Z"
            fill="#2DD4BF"
          />
          <circle cx="32" cy="31" r="8" fill="#042F2E" />
          <path
            d="M28.2 31L31 33.8L36.2 28.4"
            stroke="#FFFFFF"
            strokeWidth="3.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'grades':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <path d="M22.5 40.5L18.5 57L32 50.8L45.5 57L41.5 40.5H22.5Z" fill="#B47206" />
          <circle cx="32" cy="28.5" r="20" fill="#CC8B0D" transform="translate(0 2.5)" />
          <path
            d="M32 6L37.4 10.6L44.5 10.2L46.7 17L52.6 20.9L51 27.9L54 34.4L48.4 38.8L46.7 45.7L39.6 46.6L35 52L28.9 48.9L22.2 51.3L18.4 45.3L11.5 43.3L11.8 36.2L6.8 31L10.3 24.8L8.4 17.9L14.8 14.8L16.8 7.9L23.9 8.7L29.1 4L32 6Z"
            fill="#F5B82E"
            transform="scale(0.84) translate(6.2 4)"
          />
          <path
            d="M32 18L34.7 23.6L40.9 24.4L36.4 28.7L37.5 34.9L32 31.9L26.5 34.9L27.6 28.7L23.1 24.4L29.3 23.6L32 18Z"
            fill="#090D0A"
          />
        </svg>
      );

    case 'settlement':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <rect x="19" y="50" width="26" height="6" rx="3" fill="#7E22CE" />
          <rect x="29.5" y="13" width="5" height="39" rx="2.5" fill="#C084FC" />
          <rect x="11" y="15" width="42" height="5" rx="2.5" fill="#C084FC" />
          <circle cx="32" cy="12" r="4.5" fill="#FFFFFF" />
          <path d="M16 19L9 34H23L16 19Z" stroke="#E9D5FF" strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M8 34C8 39 11.6 42.5 16 42.5C20.4 42.5 24 39 24 34H8Z" fill="#9333EA" />
          <path d="M48 19L41 34H55L48 19Z" stroke="#E9D5FF" strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M40 34C40 39 43.6 42.5 48 42.5C52.4 42.5 56 39 56 34H40Z" fill="#C084FC" />
        </svg>
      );

    case 'helpline':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <circle cx="32" cy="34.5" r="21.5" fill="#A62429" />
          <circle cx="32" cy="31.5" r="21.5" fill="#E5484D" />
          <path d="M27 10.5H37V52.5H27V10.5Z" fill="#FFFFFF" fillOpacity="0.94" />
          <path d="M11 26.5H53V36.5H11V26.5Z" fill="#FFFFFF" fillOpacity="0.94" />
          <circle cx="32" cy="31.5" r="10.2" fill="#101612" />
          <circle cx="32" cy="31.5" r="5.8" fill="#E5484D" />
        </svg>
      );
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
        shortTitle: t('auth.heroLedgerShort'),
        title: t('auth.heroLedgerTitle'),
        desc: t('auth.heroLedgerDesc'),
        metric: t('auth.heroLedgerMetric'),
        caption: t('auth.heroLedgerCaption'),
        accent: '#B8FF35',
        accentDeep: '#77C200',
        surfaceTint: '#111A0E',
        edgeColor: 'rgba(184, 255, 53, 0.34)',
        glowRgba: 'rgba(184, 255, 53, 0.22)',
      },
      {
        key: 'attendance',
        shortTitle: t('auth.heroAttShort'),
        title: t('auth.heroAttTitle'),
        desc: t('auth.heroAttDesc'),
        metric: t('auth.heroAttMetric'),
        caption: t('auth.heroAttCaption'),
        accent: '#38BDF8',
        accentDeep: '#0284C7',
        surfaceTint: '#0D1821',
        edgeColor: 'rgba(56, 189, 248, 0.34)',
        glowRgba: 'rgba(56, 189, 248, 0.22)',
      },
      {
        key: 'ot',
        shortTitle: t('auth.heroOtShort'),
        title: t('auth.heroOtTitle'),
        desc: t('auth.heroOtDesc'),
        metric: t('auth.heroOtMetric'),
        caption: t('auth.heroOtCaption'),
        accent: '#FF8A24',
        accentDeep: '#C25906',
        surfaceTint: '#1E140C',
        edgeColor: 'rgba(255, 138, 36, 0.36)',
        glowRgba: 'rgba(255, 138, 36, 0.24)',
      },
      {
        key: 'slip',
        shortTitle: t('auth.heroSlipShort'),
        title: t('auth.heroSlipTitle'),
        desc: t('auth.heroSlipDesc'),
        metric: t('auth.heroSlipMetric'),
        caption: t('auth.heroSlipCaption'),
        accent: '#4ADE80',
        accentDeep: '#15803D',
        surfaceTint: '#0E1B13',
        edgeColor: 'rgba(74, 222, 128, 0.34)',
        glowRgba: 'rgba(74, 222, 128, 0.22)',
      },
      {
        key: 'leave',
        shortTitle: t('auth.heroLeaveShort'),
        title: t('auth.heroLeaveTitle'),
        desc: t('auth.heroLeaveDesc'),
        metric: t('auth.heroLeaveMetric'),
        caption: t('auth.heroLeaveCaption'),
        accent: '#2DD4BF',
        accentDeep: '#0F766E',
        surfaceTint: '#0C1A19',
        edgeColor: 'rgba(45, 212, 191, 0.34)',
        glowRgba: 'rgba(45, 212, 191, 0.22)',
      },
      {
        key: 'grades',
        shortTitle: t('auth.heroGradesShort'),
        title: t('auth.heroGradesTitle'),
        desc: t('auth.heroGradesDesc'),
        metric: t('auth.heroGradesMetric'),
        caption: t('auth.heroGradesCaption'),
        accent: '#F5B82E',
        accentDeep: '#B47206',
        surfaceTint: '#1C170B',
        edgeColor: 'rgba(245, 184, 46, 0.36)',
        glowRgba: 'rgba(245, 184, 46, 0.22)',
      },
      {
        key: 'settlement',
        shortTitle: t('auth.heroSettleShort'),
        title: t('auth.heroSettleTitle'),
        desc: t('auth.heroSettleDesc'),
        metric: t('auth.heroSettleMetric'),
        caption: t('auth.heroSettleCaption'),
        accent: '#C084FC',
        accentDeep: '#7E22CE',
        surfaceTint: '#171022',
        edgeColor: 'rgba(192, 132, 252, 0.36)',
        glowRgba: 'rgba(192, 132, 252, 0.24)',
      },
      {
        key: 'helpline',
        shortTitle: t('auth.heroHelpShort'),
        title: t('auth.heroHelpTitle'),
        desc: t('auth.heroHelpDesc'),
        metric: t('auth.heroHelpMetric'),
        caption: t('auth.heroHelpCaption'),
        accent: '#F87171',
        accentDeep: '#B91C1C',
        surfaceTint: '#201012',
        edgeColor: 'rgba(248, 113, 113, 0.36)',
        glowRgba: 'rgba(248, 113, 113, 0.22)',
      },
    ],
    [t]
  );

  const total = features.length;
  const [activeIndex, setActiveIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [isPaused, setIsPaused] = useState(false);
  const [cycleSeq, setCycleSeq] = useState(0);

  const holdTimerRef = useRef<number | null>(null);
  const swipeStartXRef = useRef<number | null>(null);

  const clearHoldTimer = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  const holdBriefly = useCallback(
    (ms = HOLD_AFTER_INTERACT_MS) => {
      clearHoldTimer();
      setIsPaused(true);
      holdTimerRef.current = window.setTimeout(() => {
        setIsPaused(false);
        setCycleSeq((s) => s + 1);
      }, ms);
    },
    [clearHoldTimer]
  );

  const selectFeature = useCallback(
    (idx: number) => {
      const normalized = positiveMod(idx, total);
      const forwardDist = positiveMod(normalized - activeIndex, total);
      setDirection(forwardDist <= total / 2 ? 1 : -1);
      setActiveIndex(normalized);
      setCycleSeq((s) => s + 1);
      holdBriefly();
    },
    [activeIndex, holdBriefly, total]
  );

  const stepBy = useCallback(
    (delta: 1 | -1) => {
      setDirection(delta);
      setActiveIndex((prev) => positiveMod(prev + delta, total));
      setCycleSeq((s) => s + 1);
      holdBriefly();
    },
    [holdBriefly, total]
  );

  useEffect(() => {
    if (reduced || isPaused) return;
    const timer = window.setTimeout(() => {
      setDirection(1);
      setActiveIndex((prev) => (prev + 1) % total);
      setCycleSeq((s) => s + 1);
    }, AUTO_ADVANCE_MS);
    return () => window.clearTimeout(timer);
  }, [activeIndex, cycleSeq, isPaused, reduced, total]);

  useEffect(() => () => clearHoldTimer(), [clearHoldTimer]);

  const handleDeckPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    swipeStartXRef.current = e.clientX;
  };

  const handleDeckPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (swipeStartXRef.current === null) return;
    const dx = e.clientX - swipeStartXRef.current;
    swipeStartXRef.current = null;
    if (Math.abs(dx) >= SWIPE_THRESHOLD_PX) {
      stepBy(dx < 0 ? 1 : -1);
    } else {
      // Quick tap anywhere on the deck advances smoothly to the next card
      stepBy(1);
    }
  };

  const handleDeckPointerCancel = () => {
    swipeStartXRef.current = null;
  };

  const active = features[activeIndex];
  const nextOne = features[positiveMod(activeIndex + 1, total)];
  const nextTwo = features[positiveMod(activeIndex + 2, total)];
  const counterText = `${String(activeIndex + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;

  const facts = [
    { value: t('auth.heroFact1Value'), label: t('auth.heroFact1Label'), color: '#B8FF35' },
    { value: t('auth.heroFact2Value'), label: t('auth.heroFact2Label'), color: '#38BDF8' },
    { value: t('auth.heroFact3Value'), label: t('auth.heroFact3Label'), color: '#F5B82E' },
  ];

  return (
    <section
      aria-label={t('auth.welcomeTitle')}
      className="relative overflow-hidden rounded-card glossy-hero p-5 sm:p-7 flex flex-col justify-between gap-5 sm:gap-6 mb-5 lg:mb-0"
    >
      {/* Subtle dynamic ambient glow synced to the active feature emblem */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full blur-3xl opacity-70 transition-colors duration-500"
        style={{ background: active.glowRgba }}
      />

      {/* Brand Editorial Header */}
      <div className="relative z-10">
        <p className="text-[12px] font-semibold text-[#B8FF35] leading-snug">
          {t('appTagline')}
        </p>

        <h1 className="mt-2 text-[24px] sm:text-[28px] lg:text-[30px] font-bold tracking-tight leading-[1.18] text-white [text-wrap:balance]">
          {t('auth.welcomeTitle')}
        </h1>

        <p className="mt-2 text-[13px] sm:text-[13.5px] text-[#A2AEA4] leading-[1.58] max-w-[44ch]">
          {t('auth.welcomeSubtitle')}
        </p>
      </div>

      {/* Layered Interactive Wallet Card Deck (zero prev/next arrows, tap or swipe to flip) */}
      <div
        className="relative z-10 flex flex-col gap-4"
        onMouseEnter={() => {
          clearHoldTimer();
          setIsPaused(true);
        }}
        onMouseLeave={() => {
          setIsPaused(false);
          setCycleSeq((s) => s + 1);
        }}
      >
        <div
          onPointerDown={handleDeckPointerDown}
          onPointerUp={handleDeckPointerUp}
          onPointerCancel={handleDeckPointerCancel}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') {
              e.preventDefault();
              stepBy(1);
            } else if (e.key === 'ArrowLeft') {
              e.preventDefault();
              stepBy(-1);
            }
          }}
          tabIndex={0}
          role="region"
          aria-label={`${active.title} — ${active.shortTitle}`}
          style={{ touchAction: 'pan-y' }}
          className="relative pb-6 select-none cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF35] rounded-card"
        >
          {/* Back Deck Layer 2 (deepest peeking edge) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-6 bottom-0 top-6 rounded-card border transition-all duration-300"
            style={{
              backgroundColor: nextTwo.surfaceTint,
              borderColor: nextTwo.edgeColor,
              opacity: 0.48,
            }}
          />

          {/* Back Deck Layer 1 (mid peeking edge) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-3 bottom-3 top-3 rounded-card border transition-all duration-300"
            style={{
              backgroundColor: nextOne.surfaceTint,
              borderColor: nextOne.edgeColor,
              opacity: 0.78,
            }}
          />

          {/* Front Active Card */}
          <div
            className="relative overflow-hidden rounded-card border-[1.5px] p-4 sm:p-5 min-h-[172px] sm:min-h-[182px] flex flex-col justify-between transition-colors duration-300"
            style={{
              backgroundColor: active.surfaceTint,
              borderColor: active.edgeColor,
              boxShadow: `0 18px 36px -18px ${active.glowRgba}, 0 8px 20px -10px rgba(0,0,0,0.65)`,
            }}
          >
            {/* Corner soft radial luminance highlight */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-16 -right-14 h-44 w-44 rounded-full blur-2xl opacity-75 transition-colors duration-500"
              style={{ background: active.glowRgba }}
            />

            <AnimatePresence mode="wait" initial={false} custom={direction}>
              <motion.div
                key={active.key}
                custom={direction}
                initial={
                  reduced
                    ? false
                    : { opacity: 0, x: direction > 0 ? 28 : -28, scale: 0.96 }
                }
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={
                  reduced
                    ? undefined
                    : { opacity: 0, x: direction > 0 ? -28 : 28, scale: 0.96 }
                }
                transition={SPRING_DECK}
                className="relative z-10 flex flex-col justify-between gap-4 h-full"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className="text-[11px] font-bold tabular-nums"
                        style={{ color: active.accent }}
                      >
                        {counterText}
                      </span>
                      <span aria-hidden="true" className="text-[#5F6C61] text-[10px]">
                        ·
                      </span>
                      <span className="text-[11px] font-semibold text-[#C5D1C7] truncate">
                        {active.shortTitle}
                      </span>
                    </div>

                    <p className="mt-1.5 text-[15px] sm:text-[16px] font-bold text-white leading-snug">
                      {active.title}
                    </p>

                    <p
                      className={`${
                        isBn ? 'font-sans' : 'font-mono'
                      } mt-1 tabular-nums text-[22px] sm:text-[25px] font-bold tracking-tight leading-tight`}
                      style={{ color: active.accent }}
                    >
                      {active.metric}
                    </p>
                  </div>

                  {/* Large expressive custom 3D-style SVG emblem */}
                  <motion.span
                    initial={reduced ? false : { rotate: direction > 0 ? 8 : -8, scale: 0.88 }}
                    animate={{ rotate: 0, scale: 1 }}
                    transition={SPRING_DECK}
                    className="shrink-0 flex items-center justify-center h-[68px] w-[68px] sm:h-[76px] sm:w-[76px]"
                  >
                    <FeatureEmblem
                      featureKey={active.key}
                      className="h-[64px] w-[64px] sm:h-[72px] sm:w-[72px]"
                    />
                  </motion.span>
                </div>

                <div>
                  <p className="text-[12.5px] sm:text-[13px] font-medium text-[#D6E0D8] leading-snug">
                    {active.desc}
                  </p>
                  <p className="mt-1 text-[11px] font-medium text-[#8E9C90] leading-snug">
                    {active.caption}
                  </p>
                </div>
              </motion.div>
            </AnimatePresence>

            {/* Smooth bottom accent progress bar */}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-white/[0.06]">
              {!reduced && !isPaused ? (
                <motion.span
                  key={`deck-prog-${active.key}-${cycleSeq}`}
                  aria-hidden="true"
                  className="block h-full w-full origin-left"
                  style={{ backgroundColor: active.accent }}
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: AUTO_ADVANCE_MS / 1000, ease: 'linear' }}
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="block h-full w-full opacity-45"
                  style={{ backgroundColor: active.accent }}
                />
              )}
            </div>
          </div>
        </div>

        {/* Sleek macOS / iOS-style Interactive Emblem Dock (all 8 custom icons in 1 clean row) */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between px-0.5 text-[11px]">
            <span className="font-semibold text-[#C8D3CA]">
              {t('auth.heroSlideLabel')}
            </span>
            <span
              className="font-semibold transition-colors duration-200"
              style={{ color: active.accent }}
            >
              {active.shortTitle}
            </span>
          </div>

          <div
            role="tablist"
            aria-label={t('auth.heroSlideLabel')}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') {
                e.preventDefault();
                stepBy(1);
              } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                stepBy(-1);
              }
            }}
            className="grid grid-cols-8 gap-1 sm:gap-1.5 rounded-card bg-white/[0.035] p-1.5"
          >
            {features.map((item, idx) => {
              const isSelected = idx === activeIndex;
              return (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-label={item.title}
                  onClick={() => selectFeature(idx)}
                  className="relative min-h-[42px] sm:min-h-[46px] rounded-chip flex items-center justify-center transition-transform duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF35]"
                  style={{
                    backgroundColor: isSelected ? item.surfaceTint : 'transparent',
                    boxShadow: isSelected
                      ? `inset 0 0 0 1.5px ${item.accent}, 0 6px 14px -6px ${item.glowRgba}`
                      : 'none',
                    transform: isSelected ? 'translateY(-2px) scale(1.06)' : 'translateY(0) scale(1)',
                  }}
                >
                  <FeatureEmblem
                    featureKey={item.key}
                    className={`h-6 w-6 sm:h-7 sm:w-7 transition-opacity duration-200 ${
                      isSelected ? 'opacity-100' : 'opacity-55 hover:opacity-90'
                    }`}
                  />
                  {isSelected && (
                    <motion.span
                      layoutId="auth-dock-active-bar"
                      transition={SPRING_DECK}
                      aria-hidden="true"
                      className="pointer-events-none absolute -bottom-[3px] h-[2.5px] w-4 rounded-full"
                      style={{ backgroundColor: item.accent }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Vibrant Unboxed Factual Highlights Strip */}
      <div className="relative z-10 grid grid-cols-3 divide-x divide-white/[0.08] border-t border-white/[0.08] pt-3.5">
        {facts.map((fact) => (
          <div key={fact.value} className="px-2.5 first:pl-0 last:pr-0 text-center sm:text-left">
            <p
              className={`${
                isBn ? 'font-sans' : 'font-mono'
              } tabular-nums text-[12.5px] sm:text-[13.5px] font-bold leading-tight whitespace-nowrap`}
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
