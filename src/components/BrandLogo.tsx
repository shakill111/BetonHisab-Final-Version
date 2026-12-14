import React, { useId } from 'react';

export const BETONHISAB_ICON_SRC = '/brand-logo.png';
export const BETONHISAB_LOCKUP_SRC =
  '/assets/aistudio/64b22390-f687-11f1-b7b1-9d7aa7cbd28f__1__58d953ef.png';

interface BrandLogoProps {
  size?: number;
  className?: string;
  glow?: boolean;
}

/**
 * BetonHisab — Official 3D Folded Ribbon 'B' PNG Emblem
 * Uses transparent background PNG with Graphite Black (#0B0D0E) / Neon Lime (#39FF14) adaptive shadows.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 36,
  className = '',
  glow = false,
}) => {
  return (
    <img
      src={BETONHISAB_ICON_SRC}
      alt="BetonHisab logo"
      width={size}
      height={size}
      style={{ width: size, height: size }}
      draggable={false}
      decoding="async"
      className={`inline-block shrink-0 object-contain select-none pointer-events-none ${
        glow
          ? 'drop-shadow-[0_2px_6px_rgba(11,13,14,0.38)] dark:drop-shadow-[0_0_14px_rgba(57,255,20,0.45)]'
          : 'drop-shadow-[0_1px_2.5px_rgba(11,13,14,0.42)] dark:drop-shadow-[0_2px_6px_rgba(0,0,0,0.55)]'
      } ${className}`}
    />
  );
};

interface BrandWordmarkProps {
  className?: string;
  accentClassName?: string;
}

/**
 * BetonHisab — Two-tone Official Wordmark matching the primary lockup
 */
export const BrandWordmark: React.FC<BrandWordmarkProps> = ({
  className = 'text-base font-extrabold tracking-tight text-[var(--text-primary)]',
  accentClassName = 'text-[#1B8A00] dark:text-[#39FF14]',
}) => {
  return (
    <span className={`inline-flex items-baseline whitespace-nowrap ${className}`}>
      <span>Beton</span>
      <span className={accentClassName}>Hisab</span>
    </span>
  );
};

interface BrandRibbonLoaderProps {
  size?: number;
  className?: string;
  src?: string;
}

const RIBBON_FRONT_PATH = 'M 28 307 L 288 156 Q 318 138 302 106 L 292 94';
const RIBBON_BACK_PATH =
  'M 296 102 L 164 24 Q 138 12 116 44 L 116 332 Q 120 370 175 370 Q 205 370 232 352 L 336 286 Q 360 264 336 232 L 174 148';
const FRONT_BAR_CUTOUT_POINTS = '32,277 288,128 304,158 294,188 32,334';

/**
 * Pure logo-only 120fps continuous start-to-end 3D glossy ribbon loop on pure black background.
 */
export const BrandRibbonLoader: React.FC<BrandRibbonLoaderProps> = ({
  size = 136,
  className = '',
  src = BETONHISAB_ICON_SRC,
}) => {
  const uid = useId().replace(/:/g, '');
  const stemId = `${uid}-stem`;
  const greenId = `${uid}-green`;
  const glossId = `${uid}-gloss`;
  const alphaFilterId = `${uid}-alpha-filter`;
  const alphaMaskId = `${uid}-alpha-mask`;
  const underClipId = `${uid}-under-clip`;
  const maskFrontId = `${uid}-mask-front`;
  const maskBackRawId = `${uid}-mask-back-raw`;
  const maskBackCleanId = `${uid}-mask-back-clean`;
  const maskShineId = `${uid}-mask-shine`;

  return (
    <svg
      viewBox="0 0 400 400"
      width={size}
      height={size}
      style={{
        width: size,
        height: size,
        filter:
          'contrast(1.07) saturate(1.14) brightness(1.0) drop-shadow(0 0 20px rgba(57, 255, 20, 0.26))',
      }}
      className={`block select-none pointer-events-none ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={stemId} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#EBEAEB" />
          <stop offset="50%" stopColor="#EAE9EB" />
          <stop offset="100%" stopColor="#E9E9EA" />
        </linearGradient>
        <linearGradient id={greenId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#72E638" />
          <stop offset="65%" stopColor="#66DA2C" />
          <stop offset="100%" stopColor="#4BB818" />
        </linearGradient>
        <linearGradient id={glossId} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="rgba(255,255,255,0)" />
          <stop offset="30%" stopColor="rgba(255,255,255,0)" />
          <stop offset="44%" stopColor="rgba(195,255,170,0.45)" />
          <stop offset="50%" stopColor="rgba(255,255,255,0.95)" />
          <stop offset="56%" stopColor="rgba(57,255,20,0.52)" />
          <stop offset="70%" stopColor="rgba(255,255,255,0)" />
          <stop offset="100%" stopColor="rgba(255,255,255,0)" />
        </linearGradient>

        <filter id={alphaFilterId}>
          <feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1 0" />
        </filter>

        <mask id={alphaMaskId} maskUnits="userSpaceOnUse" x="0" y="0" width="400" height="400">
          <image
            href={src}
            x="0"
            y="0"
            width="400"
            height="400"
            preserveAspectRatio="xMidYMid meet"
            filter={`url(#${alphaFilterId})`}
          />
        </mask>

        <clipPath id={underClipId}>
          <polygon points="28,272 292,122 310,158 298,192 28,340" />
        </clipPath>

        <mask id={maskFrontId} maskUnits="userSpaceOnUse" x="0" y="0" width="400" height="400">
          <rect width="400" height="400" fill="black" />
          <path
            className="bh-ribbon-stroke-front"
            d={RIBBON_FRONT_PATH}
            pathLength={100}
            fill="none"
            stroke="white"
            strokeWidth={50}
            strokeLinecap="butt"
            strokeLinejoin="round"
          />
        </mask>

        <mask id={maskBackRawId} maskUnits="userSpaceOnUse" x="0" y="0" width="400" height="400">
          <rect width="400" height="400" fill="black" />
          <path
            className="bh-ribbon-stroke-back"
            d={RIBBON_BACK_PATH}
            pathLength={100}
            fill="none"
            stroke="white"
            strokeWidth={54}
            strokeLinecap="butt"
            strokeLinejoin="round"
          />
        </mask>

        <mask id={maskBackCleanId} maskUnits="userSpaceOnUse" x="0" y="0" width="400" height="400">
          <rect width="400" height="400" fill="black" />
          <path
            className="bh-ribbon-stroke-back"
            d={RIBBON_BACK_PATH}
            pathLength={100}
            fill="none"
            stroke="white"
            strokeWidth={54}
            strokeLinecap="butt"
            strokeLinejoin="round"
          />
          <polygon points={FRONT_BAR_CUTOUT_POINTS} fill="black" />
        </mask>

        <mask id={maskShineId} maskUnits="userSpaceOnUse" x="0" y="0" width="400" height="400">
          <rect width="400" height="400" fill="black" />
          <path
            className="bh-ribbon-stroke-back"
            d={RIBBON_BACK_PATH}
            pathLength={100}
            fill="none"
            stroke="white"
            strokeWidth={54}
            strokeLinecap="butt"
            strokeLinejoin="round"
          />
          <path
            className="bh-ribbon-stroke-front"
            d={RIBBON_FRONT_PATH}
            pathLength={100}
            fill="none"
            stroke="white"
            strokeWidth={50}
            strokeLinecap="butt"
            strokeLinejoin="round"
          />
        </mask>
      </defs>

      <g mask={`url(#${alphaMaskId})`}>
        <g mask={`url(#${maskBackRawId})`} clipPath={`url(#${underClipId})`}>
          <rect x="89" y="210" width="53" height="102" fill={`url(#${stemId})`} />
          <polygon points="214,170 318,226 290,245 204,196" fill={`url(#${greenId})`} />
        </g>
      </g>

      <g mask={`url(#${maskBackCleanId})`}>
        <image href={src} x="0" y="0" width="400" height="400" preserveAspectRatio="xMidYMid meet" />
      </g>

      <g mask={`url(#${maskFrontId})`}>
        <image href={src} x="0" y="0" width="400" height="400" preserveAspectRatio="xMidYMid meet" />
      </g>

      <g mask={`url(#${alphaMaskId})`} style={{ mixBlendMode: 'screen' }}>
        <g mask={`url(#${maskShineId})`}>
          <rect
            className="bh-ribbon-gloss-rect"
            x="0"
            y="-120"
            width="230"
            height="640"
            fill={`url(#${glossId})`}
          />
        </g>
      </g>
    </svg>
  );
};

interface BrandMiniLoaderProps {
  size?: number;
  variant?: 'on-neon' | 'default';
  className?: string;
}

/**
 * Compact animated BetonHisab PNG loader for save/update/export buttons and inline action feedback.
 */
export const BrandMiniLoader: React.FC<BrandMiniLoaderProps> = ({
  size = 20,
  variant = 'default',
  className = '',
}) => {
  const logoSize = Math.max(12, Math.round(size * 0.65));
  return (
    <span
      style={{ width: size, height: size }}
      aria-hidden="true"
      className={`relative inline-flex shrink-0 items-center justify-center ${className}`}
    >
      <span
        className={`bh-orbit-ring absolute inset-0 rounded-full border-[1.75px] border-transparent ${
          variant === 'on-neon'
            ? 'border-t-[#090D0A] border-r-[#090D0A]/55'
            : 'border-t-[#1B8A00] border-r-[#39FF14]/75 dark:border-t-[#39FF14] dark:border-r-[#39FF14]/65'
        }`}
      />
      <img
        src={BETONHISAB_ICON_SRC}
        alt=""
        width={logoSize}
        height={logoSize}
        style={{ width: logoSize, height: logoSize }}
        draggable={false}
        decoding="async"
        className={`bh-mini-breathe relative z-10 object-contain select-none pointer-events-none ${
          variant === 'on-neon'
            ? 'drop-shadow-[0_1px_1.5px_rgba(9,13,10,0.6)]'
            : 'drop-shadow-[0_1px_2px_rgba(11,13,14,0.38)] dark:drop-shadow-[0_0_6px_rgba(57,255,20,0.4)]'
        }`}
      />
    </span>
  );
};
