import React from 'react';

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
