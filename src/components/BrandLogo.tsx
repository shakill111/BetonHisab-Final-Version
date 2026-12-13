import React from 'react';

export const BETONHISAB_ICON_SRC =
  '/assets/aistudio/3f4ad510-f688-11f1-b7b1-9d7aa7cbd28f_95df40a5.png';
export const BETONHISAB_LOCKUP_SRC =
  '/assets/aistudio/64b22390-f687-11f1-b7b1-9d7aa7cbd28f__1__58d953ef.png';

interface BrandLogoProps {
  size?: number;
  className?: string;
  glow?: boolean;
}

/**
 * BetonHisab — Official 3D Folded Ribbon 'B' Emblem
 * Uses Graphite Black (#0B0D0E), Pure White (#FFFFFF), and Neon Lime Green (#39FF14).
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 36,
  className = '',
  glow = false,
}) => {
  return (
    <span
      style={{ width: size, height: size }}
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[24%] bg-[#0B0D0E] border border-[#39FF14]/35 ${
        glow ? 'shadow-[0_0_16px_rgba(57,255,20,0.34)]' : 'shadow-[0_2px_8px_rgba(11,13,14,0.28)]'
      } ${className}`}
    >
      <img
        src={BETONHISAB_ICON_SRC}
        alt="BetonHisab logo"
        draggable={false}
        className="h-full w-full object-cover scale-[1.24] select-none pointer-events-none"
      />
    </span>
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
