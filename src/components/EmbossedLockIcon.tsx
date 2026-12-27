import React from 'react';
import { Lock, Unlock } from 'lucide-react';

interface EmbossedLockIconProps {
  variant: 'locked' | 'unlocked';
  size?: number;
  className?: string;
}

/**
 * Unified Lucide padlock icon matching BetonHisab's icon system and high-contrast
 * semantic colors (amber-orange when locked, lime when unlocked).
 */
export const EmbossedLockIcon: React.FC<EmbossedLockIconProps> = ({
  variant,
  size = 14,
  className = '',
}) => {
  const isLocked = variant === 'locked';
  const Icon = isLocked ? Lock : Unlock;

  const hasCustomColor = /\btext-/.test(className);
  const colorClass = hasCustomColor
    ? ''
    : isLocked
      ? 'text-[#EA580C] dark:text-[#FF9E44]'
      : 'text-[#5BA800] dark:text-[#B8FF35]';

  return (
    <Icon
      width={size}
      height={size}
      strokeWidth={2.4}
      className={`shrink-0 ${colorClass} ${className}`}
      aria-hidden="true"
    />
  );
};
