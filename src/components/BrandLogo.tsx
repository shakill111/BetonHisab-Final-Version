import React, { useId } from 'react';

interface BrandLogoProps {
  size?: number;
  className?: string;
  glow?: boolean;
}

/**
 * ShromikMate — Unified Chrono-Shift Brand Emblem
 * Combines an open swept attendance/time ring with a verified duty mark
 * in Neon Light Green (#B8FF35 / #75E900) on Deep Obsidian (#090D0A).
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 36,
  className = '',
  glow = false,
}) => {
  const uid = useId().replace(/:/g, '');
  const bgId = `sm-bg-${uid}`;
  const neonId = `sm-neon-${uid}`;
  const rimId = `sm-rim-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 1024 1024"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${glow ? 'drop-shadow-[0_0_14px_rgba(184,255,53,0.42)]' : ''} ${className}`}
    >
      <defs>
        <linearGradient id={bgId} x1="120" y1="80" x2="904" y2="944" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#18211B" />
          <stop offset="100%" stopColor="#090D0A" />
        </linearGradient>
        <linearGradient id={neonId} x1="250" y1="240" x2="770" y2="790" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#D4FF7A" />
          <stop offset="50%" stopColor="#B8FF35" />
          <stop offset="100%" stopColor="#75E900" />
        </linearGradient>
        <linearGradient id={rimId} x1="160" y1="100" x2="860" y2="920" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#B8FF35" stopOpacity="0.55" />
          <stop offset="55%" stopColor="#FFFFFF" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#75E900" stopOpacity="0.4" />
        </linearGradient>
      </defs>

      <rect width="1024" height="1024" rx="240" fill={`url(#${bgId})`} />
      <rect
        x="26"
        y="26"
        width="972"
        height="972"
        rx="216"
        stroke={`url(#${rimId})`}
        strokeWidth="12"
      />
      <path
        d="M 512 246 A 266 266 0 1 1 281.6 645"
        stroke={`url(#${neonId})`}
        strokeWidth="72"
        strokeLinecap="round"
      />
      <path
        d="M 272 418 A 256 256 0 0 1 398 272"
        stroke="#FFFFFF"
        strokeOpacity="0.9"
        strokeWidth="36"
        strokeLinecap="round"
      />
      <path
        d="M 382 524 L 478 620 L 678 402"
        stroke="#FFFFFF"
        strokeWidth="66"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="678" cy="402" r="36" fill="#B8FF35" />
    </svg>
  );
};
