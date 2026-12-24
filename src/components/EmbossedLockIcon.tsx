import React from 'react';

interface EmbossedLockIconProps {
  variant: 'locked' | 'unlocked';
  size?: number;
  className?: string;
}

/**
 * Crisp flat padlock icon with high-contrast shackle, solid fill,
 * and clean keyhole for sharp legibility on light, dark, and colored badges.
 */
export const EmbossedLockIcon: React.FC<EmbossedLockIconProps> = ({
  variant,
  size = 14,
  className = '',
}) => {
  const isLocked = variant === 'locked';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      {/* Clean Shackle */}
      {isLocked ? (
        <path
          d="M7.5 10.5V7.5C7.5 5 9.5 3.2 12 3.2C14.5 3.2 16.5 5 16.5 7.5V10.5"
          stroke="#9CA3AF"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      ) : (
        <path
          d="M7.5 10.5V6.8C7.5 4.3 9.55 2.6 12.1 2.6C14.15 2.6 15.85 3.75 16.45 5.4"
          stroke="#9CA3AF"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      )}

      {/* Solid Crisp Padlock Body */}
      <rect
        x="4.5"
        y="10"
        width="15"
        height="11"
        rx="3"
        fill={isLocked ? '#EA580C' : '#7CE600'}
        stroke={isLocked ? '#C2410C' : '#4D7C0F'}
        strokeWidth="1"
      />

      {/* Crisp Keyhole */}
      <circle
        cx="12"
        cy="14.7"
        r="1.45"
        fill={isLocked ? '#FFFFFF' : '#090D0A'}
      />
      <path
        d="M11.35 15.5L11.1 18.15C11.08 18.4 11.27 18.6 11.52 18.6H12.48C12.73 18.6 12.92 18.4 12.9 18.15L12.65 15.5H11.35Z"
        fill={isLocked ? '#FFFFFF' : '#090D0A'}
      />
    </svg>
  );
};
