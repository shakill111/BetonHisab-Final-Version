import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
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
  solidHex: string;
  solidBorder: string;
  /** High-contrast foreground text colors on the full solid card */
  inkPrimary: string;
  inkSecondary: string;
  inkLine: string;
  plateBg: string;
}

const SETTLE_EASE = [0.16, 1, 0.3, 1] as const;
const CLICK_LOCK_MS = 4000;
const SWIPE_LOCK_MS = 3000;
const AUTO_SPEED_ITEMS_PER_SEC = 0.42;
const DRAG_THRESHOLD_PX = 10;

const positiveMod = (n: number, m: number) => ((n % m) + m) % m;

/** Returns shortest signed circular offset in [-total/2, total/2) */
const circularOffset = (index: number, pos: number, total: number) => {
  const half = total / 2;
  return positiveMod(index - pos + half, total) - half;
};

/**
 * Borderless solid PNG-style SVG emblems matching BetonHisab's exact in-app palette.
 * They float directly in 3D space on the hero stage with no enclosing card box.
 */
const FeatureEmblem: React.FC<{ featureKey: HeroFeatureKey; className?: string }> = ({
  featureKey,
  className = 'w-20 h-20',
}) => {
  switch (featureKey) {
    case 'ledger':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <rect x="12" y="8" width="40" height="48" rx="10" fill="#88D900" />
          <rect x="12" y="6" width="40" height="46" rx="10" fill="#B8FF35" />
          <rect x="18" y="12" width="28" height="12" rx="4" fill="#090D0A" />
          <rect x="22" y="16.5" width="12" height="3" rx="1.5" fill="#B8FF35" />
          <circle cx="40.5" cy="18" r="2" fill="#FFFFFF" />
          <rect x="18" y="29" width="7.5" height="6.5" rx="2.5" fill="#090D0A" />
          <rect x="28.25" y="29" width="7.5" height="6.5" rx="2.5" fill="#090D0A" />
          <rect x="38.5" y="29" width="7.5" height="6.5" rx="2.5" fill="#090D0A" />
          <rect x="18" y="38.5" width="7.5" height="6.5" rx="2.5" fill="#090D0A" />
          <rect x="28.25" y="38.5" width="7.5" height="6.5" rx="2.5" fill="#090D0A" />
          <rect x="38.5" y="38.5" width="7.5" height="6.5" rx="2.5" fill="#FFFFFF" />
        </svg>
      );

    case 'attendance':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <rect x="9" y="15" width="46" height="41" rx="10" fill="#0284C7" />
          <rect x="9" y="12" width="46" height="40" rx="10" fill="#38BDF8" />
          <path d="M9 22C9 16.477 13.477 12 19 12H45C50.523 12 55 16.477 55 22V24H9V22Z" fill="#0369A1" />
          <rect x="20" y="6" width="6" height="11" rx="3" fill="#FFFFFF" />
          <rect x="38" y="6" width="6" height="11" rx="3" fill="#FFFFFF" />
          <path
            d="M22.5 37.5L29 44L42 30.5"
            stroke="#04141D"
            strokeWidth="5.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'ot':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <rect x="27" y="6" width="10" height="6" rx="3" fill="#E37412" />
          <path d="M46 13L51 18" stroke="#E37412" strokeWidth="5" strokeLinecap="round" />
          <circle cx="32" cy="35" r="22" fill="#D96808" />
          <circle cx="32" cy="33" r="21" fill="#FF8A24" />
          <circle cx="32" cy="33" r="14.5" fill="#090D0A" />
          <path
            d="M32 23.5V33.5L38.5 37.5"
            stroke="#FF8A24"
            strokeWidth="4.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="32" cy="33" r="2.8" fill="#FFFFFF" />
        </svg>
      );

    case 'slip':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <path
            d="M14 12C14 8.686 16.686 6 20 6H39L50 17V54L44 49.8L38 54L32 49.8L26 54L20 49.8L14 54V12Z"
            fill="#16A34A"
            transform="translate(0 3)"
          />
          <path
            d="M14 12C14 8.686 16.686 6 20 6H39L50 17V53L44 48.8L38 53L32 48.8L26 53L20 48.8L14 53V12Z"
            fill="#4ADE80"
          />
          <path d="M39 6L50 17H42C40.343 17 39 15.657 39 14V6Z" fill="#15803D" />
          <rect x="21" y="21" width="16" height="4" rx="2" fill="#052E16" />
          <rect x="21" y="29" width="22" height="3.5" rx="1.75" fill="#052E16" />
          <rect x="21" y="36.5" width="14" height="3.5" rx="1.75" fill="#FFFFFF" />
          <circle cx="40.5" cy="38.25" r="3" fill="#052E16" />
        </svg>
      );

    case 'leave':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <path
            d="M32 54C32 54 11 41.4 11 25.4C11 17.6 17.2 11.5 24.4 11.5C27.8 11.5 30.5 13 32 15.4C33.5 13 36.2 11.5 39.6 11.5C46.8 11.5 53 17.6 53 25.4C53 41.4 32 54 32 54Z"
            fill="#0D9488"
            transform="translate(0 3)"
          />
          <path
            d="M32 54C32 54 11 41.4 11 25.4C11 17.6 17.2 11.5 24.4 11.5C27.8 11.5 30.5 13 32 15.4C33.5 13 36.2 11.5 39.6 11.5C46.8 11.5 53 17.6 53 25.4C53 41.4 32 54 32 54Z"
            fill="#2DD4BF"
          />
          <circle cx="32" cy="31" r="7.5" fill="#042F2E" />
          <path
            d="M28.5 31L31.2 33.7L36 28.5"
            stroke="#FFFFFF"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'grades':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <path d="M23 41L19 57L32 51L45 57L41 41H23Z" fill="#C27D07" />
          <circle cx="32" cy="28" r="20" fill="#D99B16" transform="translate(0 2)" />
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
          <rect x="19" y="50" width="26" height="6" rx="3" fill="#9333EA" />
          <rect x="29.5" y="13" width="5" height="39" rx="2.5" fill="#C084FC" />
          <rect x="11" y="15" width="42" height="5" rx="2.5" fill="#C084FC" />
          <circle cx="32" cy="12" r="4.5" fill="#FFFFFF" />
          <path d="M16 19L9 34H23L16 19Z" stroke="#E9D5FF" strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M8 34C8 39 11.6 42.5 16 42.5C20.4 42.5 24 39 24 34H8Z" fill="#A855F7" />
          <path d="M48 19L41 34H55L48 19Z" stroke="#E9D5FF" strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M40 34C40 39 43.6 42.5 48 42.5C52.4 42.5 56 39 56 34H40Z" fill="#C084FC" />
        </svg>
      );

    case 'helpline':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <circle cx="32" cy="34" r="22" fill="#B92D32" />
          <circle cx="32" cy="31" r="22" fill="#E5484D" />
          <path d="M27 10H37V52H27V10Z" fill="#FFFFFF" fillOpacity="0.92" />
          <path d="M11 26H53V36H11V26Z" fill="#FFFFFF" fillOpacity="0.92" />
          <circle cx="32" cy="31" r="10.5" fill="#101612" />
          <circle cx="32" cy="31" r="6" fill="#E5484D" />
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
        solidHex: '#B8FF35',
        solidBorder: '#8ED600',
        inkPrimary: '#090D0A',
        inkSecondary: '#1B290E',
        inkLine: 'rgba(9,13,10,0.42)',
        plateBg: '#090D0A',
      },
      {
        key: 'attendance',
        shortTitle: t('auth.heroAttShort'),
        title: t('auth.heroAttTitle'),
        desc: t('auth.heroAttDesc'),
        metric: t('auth.heroAttMetric'),
        caption: t('auth.heroAttCaption'),
        solidHex: '#38BDF8',
        solidBorder: '#0284C7',
        inkPrimary: '#04141D',
        inkSecondary: '#0A293B',
        inkLine: 'rgba(4,20,29,0.42)',
        plateBg: '#071B26',
      },
      {
        key: 'ot',
        shortTitle: t('auth.heroOtShort'),
        title: t('auth.heroOtTitle'),
        desc: t('auth.heroOtDesc'),
        metric: t('auth.heroOtMetric'),
        caption: t('auth.heroOtCaption'),
        solidHex: '#FF8A24',
        solidBorder: '#D96808',
        inkPrimary: '#090D0A',
        inkSecondary: '#2C1402',
        inkLine: 'rgba(9,13,10,0.4)',
        plateBg: '#1C1108',
      },
      {
        key: 'slip',
        shortTitle: t('auth.heroSlipShort'),
        title: t('auth.heroSlipTitle'),
        desc: t('auth.heroSlipDesc'),
        metric: t('auth.heroSlipMetric'),
        caption: t('auth.heroSlipCaption'),
        solidHex: '#4ADE80',
        solidBorder: '#16A34A',
        inkPrimary: '#052E16',
        inkSecondary: '#0B3F21',
        inkLine: 'rgba(5,46,22,0.42)',
        plateBg: '#072413',
      },
      {
        key: 'leave',
        shortTitle: t('auth.heroLeaveShort'),
        title: t('auth.heroLeaveTitle'),
        desc: t('auth.heroLeaveDesc'),
        metric: t('auth.heroLeaveMetric'),
        caption: t('auth.heroLeaveCaption'),
        solidHex: '#2DD4BF',
        solidBorder: '#0D9488',
        inkPrimary: '#042F2E',
        inkSecondary: '#083F3D',
        inkLine: 'rgba(4,47,46,0.42)',
        plateBg: '#062423',
      },
      {
        key: 'grades',
        shortTitle: t('auth.heroGradesShort'),
        title: t('auth.heroGradesTitle'),
        desc: t('auth.heroGradesDesc'),
        metric: t('auth.heroGradesMetric'),
        caption: t('auth.heroGradesCaption'),
        solidHex: '#F5B82E',
        solidBorder: '#C78806',
        inkPrimary: '#090D0A',
        inkSecondary: '#2E1E00',
        inkLine: 'rgba(9,13,10,0.4)',
        plateBg: '#1A1305',
      },
      {
        key: 'settlement',
        shortTitle: t('auth.heroSettleShort'),
        title: t('auth.heroSettleTitle'),
        desc: t('auth.heroSettleDesc'),
        metric: t('auth.heroSettleMetric'),
        caption: t('auth.heroSettleCaption'),
        solidHex: '#C084FC',
        solidBorder: '#9333EA',
        inkPrimary: '#1A062B',
        inkSecondary: '#2F0E4C',
        inkLine: 'rgba(26,6,43,0.42)',
        plateBg: '#180A26',
      },
      {
        key: 'helpline',
        shortTitle: t('auth.heroHelpShort'),
        title: t('auth.heroHelpTitle'),
        desc: t('auth.heroHelpDesc'),
        metric: t('auth.heroHelpMetric'),
        caption: t('auth.heroHelpCaption'),
        solidHex: '#E5484D',
        solidBorder: '#B92D32',
        inkPrimary: '#FFFFFF',
        inkSecondary: '#FEE2E2',
        inkLine: 'rgba(255,255,255,0.68)',
        plateBg: '#23090B',
      },
    ],
    [t]
  );

  const total = features.length;
  const [activeIndex, setActiveIndex] = useState(0);
  const [lockedState, setLockedState] = useState<{
    index: number;
    durationMs: number;
    seq: number;
  } | null>(null);
  const [direction, setDirection] = useState<1 | -1>(1);

  // Refs for 60fps zero-rerender 3D CoverFlow animation & reliable tap/swipe handling
  const controlsWrapRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const segmentBarRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const iconWrapRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const shadowRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const labelRefs = useRef<Array<HTMLSpanElement | null>>([]);

  const posRef = useRef(0);
  const snapTargetRef = useRef<number | null>(null);
  const lockedRef = useRef<number | null>(null);
  const lockTimerRef = useRef<number | null>(null);
  const activeIdxRef = useRef(0);
  const stageWidthRef = useRef(360);
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;

  const dragRef = useRef<{
    active: boolean;
    pointerId: number | null;
    pressedIdx: number | null;
    startX: number;
    startPos: number;
    lastX: number;
    lastTime: number;
    velocity: number;
    moved: boolean;
  }>({
    active: false,
    pointerId: null,
    pressedIdx: null,
    startX: 0,
    startPos: 0,
    lastX: 0,
    lastTime: 0,
    velocity: 0,
    moved: false,
  });

  const clearLockTimer = useCallback(() => {
    if (lockTimerRef.current !== null) {
      window.clearTimeout(lockTimerRef.current);
      lockTimerRef.current = null;
    }
  }, []);

  const releaseLock = useCallback(() => {
    clearLockTimer();
    lockedRef.current = null;
    setLockedState(null);
  }, [clearLockTimer]);

  const lockOnFeature = useCallback(
    (idx: number, durationMs = CLICK_LOCK_MS) => {
      const normalized = positiveMod(idx, total);
      const delta = circularOffset(normalized, posRef.current, total);
      setDirection(delta >= 0 ? 1 : -1);
      snapTargetRef.current = posRef.current + delta;
      lockedRef.current = normalized;
      setLockedState((prev) => ({
        index: normalized,
        durationMs,
        seq: (prev?.seq ?? 0) + 1,
      }));
      if (activeIdxRef.current !== normalized) {
        activeIdxRef.current = normalized;
        setActiveIndex(normalized);
      }
      clearLockTimer();
      lockTimerRef.current = window.setTimeout(() => {
        lockedRef.current = null;
        setLockedState(null);
        snapTargetRef.current = null;
      }, durationMs);
    },
    [total, clearLockTimer]
  );

  // Clicking outside the carousel, arrows, tabs, or 8-line category bar immediately resumes the loop
  useEffect(() => {
    const handleOutside = (e: PointerEvent) => {
      if (lockedRef.current === null) return;
      const target = e.target as Node;
      if (controlsWrapRef.current?.contains(target)) return;
      if (segmentBarRef.current?.contains(target)) return;
      releaseLock();
      snapTargetRef.current = null;
    };
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, [releaseLock]);

  useEffect(() => () => clearLockTimer(), [clearLockTimer]);

  // Observe stage width so 3 enlarged 3D icons always fit crisply on mobile & desktop
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      if (el.clientWidth > 0) stageWidthRef.current = el.clientWidth;
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Native-refresh-rate (60/90/120/144fps) GPU-composited 3D CoverFlow rAF engine
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    const parked = new Array<boolean>(total).fill(false);
    const lastZ = new Array<number>(total).fill(-1);
    const lastPe = new Array<string>(total).fill('');
    const lastFocus = new Array<number>(total).fill(-1);

    const applyTransforms = (pos: number) => {
      const width = stageWidthRef.current || 360;
      const stepPx = Math.min(138, Math.max(102, width * 0.355));

      for (let i = 0; i < total; i++) {
        const el = itemRefs.current[i];
        if (!el) continue;
        const d = circularOffset(i, pos, total);
        const absD = Math.abs(d);

        if (absD > 1.74) {
          if (!parked[i]) {
            el.style.opacity = '0';
            el.style.pointerEvents = 'none';
            el.style.zIndex = '1';
            el.style.transform = 'translate3d(-50%, -50%, -180px) translateX(260px)';
            parked[i] = true;
            lastZ[i] = 1;
            lastPe[i] = 'none';
          }
          continue;
        }
        parked[i] = false;

        const x = d * stepPx;
        const y = Math.min(12, absD * 8);
        const z = (1 - absD) * 42;
        const rotY = Math.max(-34, Math.min(34, -d * 24));
        const iconScale = Math.max(0.54, 1.12 - absD * 0.44);
        const labelScale = Math.max(0.84, 1.0 - absD * 0.14);

        let opacity = 1;
        if (absD <= 1.0) {
          opacity = 1 - absD * 0.12;
        } else {
          opacity = Math.max(0, 0.88 * (1 - (absD - 1.0) / 0.7));
        }

        el.style.transform = `translate3d(-50%, -50%, ${z.toFixed(2)}px) translateX(${x.toFixed(2)}px) translateY(${y.toFixed(2)}px) rotateY(${rotY.toFixed(2)}deg)`;
        el.style.opacity = opacity.toFixed(3);

        const nextZ = Math.round(40 - absD * 14);
        if (lastZ[i] !== nextZ) {
          el.style.zIndex = String(nextZ);
          lastZ[i] = nextZ;
        }
        const nextPe = absD < 1.38 ? 'auto' : 'none';
        if (lastPe[i] !== nextPe) {
          el.style.pointerEvents = nextPe;
          lastPe[i] = nextPe;
        }

        const iconWrap = iconWrapRefs.current[i];
        if (iconWrap) {
          iconWrap.style.transform = `translateZ(0) scale(${iconScale.toFixed(3)})`;
        }

        const shadow = shadowRefs.current[i];
        if (shadow) {
          const shadowScale = Math.max(0.46, 1.04 - absD * 0.4);
          shadow.style.transform = `translateZ(0) scaleX(${shadowScale.toFixed(3)})`;
          shadow.style.opacity = Math.max(0.16, 0.56 - absD * 0.28).toFixed(2);
        }

        const label = labelRefs.current[i];
        if (label) {
          const focused = absD < 0.42 ? 1 : 0;
          if (lastFocus[i] !== focused) {
            label.style.color = focused ? '#FFFFFF' : '#C2CEC4';
            lastFocus[i] = focused;
          }
          label.style.transform = `translateZ(0) scale(${labelScale.toFixed(3)})`;
        }
      }
    };

    const tick = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;

      if (!dragRef.current.active) {
        if (snapTargetRef.current !== null) {
          const diff = snapTargetRef.current - posRef.current;
          const step = diff * (1 - Math.exp(-11 * dt));
          posRef.current += step;
          if (Math.abs(diff) < 0.004) {
            posRef.current = positiveMod(snapTargetRef.current, total);
            snapTargetRef.current = null;
          }
        } else if (lockedRef.current === null && !reducedRef.current) {
          posRef.current = positiveMod(posRef.current + AUTO_SPEED_ITEMS_PER_SEC * dt, total);
        }
      }

      const nearest = positiveMod(Math.round(posRef.current), total);
      if (nearest !== activeIdxRef.current) {
        const prev = activeIdxRef.current;
        const delta = circularOffset(nearest, prev, total);
        setDirection(delta >= 0 ? 1 : -1);
        activeIdxRef.current = nearest;
        setActiveIndex(nearest);
      }

      applyTransforms(posRef.current);
      rafId = window.requestAnimationFrame(tick);
    };

    applyTransforms(posRef.current);
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [total]);

  // Unified pointer move/up handler: reliable tap (4s lock) AND swipe (3s hold then loop resumes)
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d.active || (d.pointerId !== null && e.pointerId !== d.pointerId)) return;
      const dx = e.clientX - d.startX;
      if (!d.moved && Math.abs(dx) > DRAG_THRESHOLD_PX) {
        d.moved = true;
      }
      if (!d.moved) return;

      const width = stageWidthRef.current || 360;
      const stepPx = Math.min(138, Math.max(102, width * 0.355));
      const now = performance.now();
      const dt = Math.max(0.008, (now - d.lastTime) / 1000);
      const instDelta = -(e.clientX - d.lastX) / stepPx;
      d.velocity = d.velocity * 0.45 + (instDelta / dt) * 0.55;
      d.lastX = e.clientX;
      d.lastTime = now;

      posRef.current = positiveMod(d.startPos - dx / stepPx, total);
    };

    const onUp = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d.active || (d.pointerId !== null && e.pointerId !== d.pointerId)) return;
      const wasDrag = d.moved;
      const pressedIdx = d.pressedIdx;
      const vel = d.velocity;
      d.active = false;
      d.pointerId = null;
      d.pressedIdx = null;
      d.moved = false;

      if (wasDrag) {
        // Swipe centers nearest item and holds for 3 seconds, then automatically resumes looping
        const projected = posRef.current + Math.max(-1.6, Math.min(1.6, vel * 0.16));
        const targetIdx = positiveMod(Math.round(projected), total);
        lockOnFeature(targetIdx, SWIPE_LOCK_MS);
      } else if (pressedIdx !== null) {
        // Reliable tap on moving 3D item: locks immediately for 4 seconds without browser click-drop
        lockOnFeature(pressedIdx, CLICK_LOCK_MS);
      }
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [total, lockOnFeature]);

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const btn = (e.target as HTMLElement | null)?.closest('button[data-feature-idx]') as
      | HTMLElement
      | null;
    const rawIdx = btn?.dataset.featureIdx;
    const pressedIdx = rawIdx !== undefined ? Number(rawIdx) : null;

    // Immediately hold current position under pointer so moving items never dodge a click
    snapTargetRef.current = null;
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      pressedIdx: pressedIdx !== null && Number.isFinite(pressedIdx) ? pressedIdx : null,
      startX: e.clientX,
      startPos: posRef.current,
      lastX: e.clientX,
      lastTime: performance.now(),
      velocity: 0,
      moved: false,
    };
  };

  const stepBy = useCallback(
    (delta: 1 | -1) => {
      lockOnFeature(activeIdxRef.current + delta, CLICK_LOCK_MS);
    },
    [lockOnFeature]
  );

  const active = features[activeIndex];
  const counterText = `${String(activeIndex + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;

  const facts = [
    { value: t('auth.heroFact1Value'), label: t('auth.heroFact1Label'), color: '#B8FF35' },
    { value: t('auth.heroFact2Value'), label: t('auth.heroFact2Label'), color: '#38BDF8' },
    { value: t('auth.heroFact3Value'), label: t('auth.heroFact3Label'), color: '#F5B82E' },
  ];

  return (
    <section
      aria-label={t('auth.welcomeTitle')}
      className="rounded-card glossy-hero p-5 sm:p-6 flex flex-col justify-between gap-4 mb-5 lg:mb-0"
    >
      {/* Editorial Header + Full Solid-Color Category Spotlight */}
      <div>
        <p className="text-xs font-semibold text-[#B8FF35] leading-snug">
          {t('appTagline')}
        </p>

        <h1 className="mt-2 text-[23px] sm:text-[26px] font-bold tracking-tight leading-[1.22] text-white">
          {t('auth.welcomeTitle')}
        </h1>

        <p className="mt-1.5 text-[12.5px] sm:text-[13.5px] text-[#A8B4AA] leading-relaxed max-w-[44ch]">
          {t('auth.welcomeSubtitle')}
        </p>

        {/* Full Solid Category-Colored Spotlight Card */}
        <div
          className="mt-4 rounded-card p-4 border-[1.5px] transition-colors duration-300 relative overflow-hidden"
          style={{
            backgroundColor: active.solidHex,
            borderColor: active.solidBorder,
          }}
        >
          <div className="relative min-h-[88px] overflow-hidden flex items-center">
            <AnimatePresence initial={false} custom={direction}>
              <motion.div
                key={active.key}
                custom={direction}
                initial={reduced ? false : { opacity: 0, x: direction > 0 ? 24 : -24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={reduced ? undefined : { opacity: 0, x: direction > 0 ? -24 : 24 }}
                transition={{ duration: 0.22, ease: SETTLE_EASE }}
                className="w-full flex items-start gap-3.5 absolute inset-x-0"
              >
                {/* High-contrast dark emblem plate so the solid colorful icon pops against the solid card */}
                <span
                  className="shrink-0 mt-0.5 h-12 w-12 rounded-control flex items-center justify-center shadow-sm"
                  style={{ backgroundColor: active.plateBg }}
                >
                  <FeatureEmblem featureKey={active.key} className="h-9 w-9" />
                </span>

                <div className="min-w-0 flex-1">
                  <p
                    className="text-[13px] font-bold leading-snug transition-colors"
                    style={{ color: active.inkPrimary }}
                  >
                    {active.title}
                  </p>
                  <p
                    className={`mt-0.5 ${
                      isBn ? 'font-sans' : 'font-mono'
                    } tabular-nums text-[19px] sm:text-[21px] font-bold tracking-tight leading-tight transition-colors`}
                    style={{ color: active.inkPrimary }}
                  >
                    {active.metric}
                  </p>
                  <p
                    className="mt-1 text-[11.5px] font-medium leading-snug transition-colors"
                    style={{ color: active.inkSecondary }}
                  >
                    {active.desc}
                  </p>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Subtle countdown line shown only during click-hold (4s) or swipe-hold (3s) */}
          {lockedState !== null && !reduced && (
            <motion.span
              key={`lock-${lockedState.index}-${lockedState.seq}`}
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] origin-left"
              style={{ backgroundColor: active.inkLine }}
              initial={{ scaleX: 1 }}
              animate={{ scaleX: 0 }}
              transition={{ duration: lockedState.durationMs / 1000, ease: 'linear' }}
            />
          )}
        </div>

        {/* 8-Category Solid Colored Lines placed OUTSIDE & BELOW the spotlight card (1 line per icon) */}
        <div
          ref={segmentBarRef}
          className="mt-2.5 flex items-center gap-1"
          role="tablist"
          aria-label={t('auth.heroSlideLabel')}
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
                onClick={() => lockOnFeature(idx, CLICK_LOCK_MS)}
                className="flex-1 py-2 flex items-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF35] rounded-[4px]"
              >
                <span
                  className="block w-full h-[6px] rounded-full transition-transform duration-200 origin-center"
                  style={{
                    backgroundColor: item.solidHex,
                    opacity: isSelected ? 1 : 0.62,
                    transform: isSelected ? 'scaleY(1.45)' : 'scaleY(0.85)',
                  }}
                />
              </button>
            );
          })}
        </div>

        {/* Compact unboxed active category caption + counter synced with the 8 lines */}
        <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] font-semibold">
          <span className="inline-flex items-center gap-1.5 text-[#D8E2DA] truncate">
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 rounded-[3px] shrink-0"
              style={{ backgroundColor: active.solidHex }}
            />
            <span className="truncate">{active.shortTitle}</span>
          </span>
          <span className="font-mono tabular-nums text-[#9AA89D] shrink-0">
            {counterText}
          </span>
        </div>

        {/* Clean Factual Highlights Strip */}
        <div className="mt-3.5 grid grid-cols-3 divide-x divide-[#243027] border-y border-[#222E25] py-3">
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

      {/* Endless 3D CoverFlow Icon Carousel — larger floating borderless PNG-style icons */}
      <div ref={controlsWrapRef} className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11.5px] font-semibold text-[#C8D3CA]">
            {t('auth.heroSlideLabel')}
          </span>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label={t('auth.heroPrevFeature')}
              onClick={() => stepBy(-1)}
              className="h-7 w-7 rounded-control bg-[#18211B] border border-[#2B392F] text-[#D7E0D8] hover:text-white hover:border-[#B8FF35] flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF35]"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden={true} />
            </button>
            <button
              type="button"
              aria-label={t('auth.heroNextFeature')}
              onClick={() => stepBy(1)}
              className="h-7 w-7 rounded-control bg-[#18211B] border border-[#2B392F] text-[#D7E0D8] hover:text-white hover:border-[#B8FF35] flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF35]"
            >
              <ChevronRight className="h-3.5 w-3.5" aria-hidden={true} />
            </button>
          </div>
        </div>

        {/* 3D Perspective CoverFlow Stage — swipe holds 3s, tap holds 4s, outside click resumes immediately */}
        <div
          ref={stageRef}
          onPointerDown={handleStagePointerDown}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') {
              e.preventDefault();
              stepBy(-1);
            } else if (e.key === 'ArrowRight') {
              e.preventDefault();
              stepBy(1);
            }
          }}
          role="group"
          aria-label={t('auth.heroSlideLabel')}
          style={{
            perspective: '760px',
            perspectiveOrigin: '50% 48%',
            touchAction: 'pan-y',
            contain: 'layout style paint',
            maskImage: 'linear-gradient(to right, transparent 0%, #000 10%, #000 90%, transparent 100%)',
            WebkitMaskImage:
              'linear-gradient(to right, transparent 0%, #000 10%, #000 90%, transparent 100%)',
          }}
          className="relative h-[144px] w-full overflow-hidden select-none cursor-grab active:cursor-grabbing"
        >
          <div
            className="absolute inset-0 pointer-events-none"
            style={{ transformStyle: 'preserve-3d' }}
          >
            {features.map((item, idx) => {
              const isSelected = idx === activeIndex;
              return (
                <button
                  key={item.key}
                  ref={(el) => {
                    itemRefs.current[idx] = el;
                  }}
                  type="button"
                  data-feature-idx={idx}
                  aria-pressed={isSelected}
                  onPointerDown={() => {
                    dragRef.current.pressedIdx = idx;
                  }}
                  onClick={(e) => {
                    // Pointer taps are handled deterministically in pointerup so moving icons never drop clicks
                    if (e.detail === 0) {
                      lockOnFeature(idx, CLICK_LOCK_MS);
                    }
                  }}
                  style={{
                    left: '50%',
                    top: '50%',
                    willChange: 'transform, opacity',
                    transformOrigin: 'center center',
                    backfaceVisibility: 'hidden',
                    WebkitBackfaceVisibility: 'hidden',
                  }}
                  className="absolute w-[114px] bg-transparent border-0 p-0 flex flex-col items-center justify-center text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF35] rounded-control"
                >
                  {/* Enlarged floating borderless solid PNG-style icon (filter-free for 120Hz compositing) */}
                  <span
                    ref={(el) => {
                      iconWrapRefs.current[idx] = el;
                    }}
                    style={{ transformOrigin: 'center bottom', willChange: 'transform' }}
                    className="pointer-events-none relative flex items-center justify-center w-[82px] h-[82px] shrink-0"
                  >
                    <FeatureEmblem featureKey={item.key} className="w-[80px] h-[80px]" />
                  </span>

                  {/* Pre-softened radial-gradient floor shadow (zero per-frame CSS blur filter cost) */}
                  <span
                    ref={(el) => {
                      shadowRefs.current[idx] = el;
                    }}
                    aria-hidden="true"
                    style={{
                      background:
                        'radial-gradient(ellipse at center, rgba(0,0,0,0.68) 0%, rgba(0,0,0,0) 72%)',
                      willChange: 'transform, opacity',
                    }}
                    className="pointer-events-none block w-16 h-2.5 rounded-full -mt-1 mb-1"
                  />

                  <span
                    ref={(el) => {
                      labelRefs.current[idx] = el;
                    }}
                    style={{ transformOrigin: 'center top', willChange: 'transform' }}
                    className="pointer-events-none block text-[12px] sm:text-[12.5px] font-bold leading-tight whitespace-nowrap"
                  >
                    {item.shortTitle}
                  </span>

                  {/* Compositor-only solid color underline bar when centered */}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none mt-1 h-[2.5px] w-[22px] rounded-full origin-center transition-transform duration-200"
                    style={{
                      backgroundColor: item.solidHex,
                      transform: isSelected ? 'scaleX(1)' : 'scaleX(0)',
                      opacity: isSelected ? 1 : 0,
                    }}
                  />
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
