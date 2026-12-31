import React from 'react';
import { motion } from 'motion/react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useTheme, type ThemeMode } from '../context/ThemeContext';

interface ThemeToggleProps {
  variant?: 'compact' | 'segmented';
}

const STAR_POINTS =
  'M0 -1 L0.28 -0.28 L1 0 L0.28 0.28 L0 1 L-0.28 0.28 L-1 0 L-0.28 -0.28 Z';

const SUN_RAY_ANGLES = Array.from({ length: 12 }, (_, idx) => idx * 30);

export const ThemeToggle: React.FC<ThemeToggleProps> = ({ variant = 'compact' }) => {
  const { t } = useTranslation();
  const { themeMode, resolvedTheme, setThemeMode, toggleTheme } = useTheme();

  if (variant === 'segmented') {
    const options: { id: ThemeMode; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
      { id: 'light', label: t('profile.themeLight'), icon: Sun },
      { id: 'dark', label: t('profile.themeDark'), icon: Moon },
      { id: 'system', label: t('profile.themeSystem'), icon: Monitor },
    ];

    return (
      <div
        role="group"
        aria-label={t('profile.themeHeading')}
        className="grid grid-cols-3 gap-1.5 rounded-card p-1 bg-[var(--bg-surface-2)]"
      >
        {options.map((opt) => {
          const Icon = opt.icon;
          const active = themeMode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setThemeMode(opt.id)}
              aria-pressed={active}
              className={`btn-xs app-press rounded-[8px] px-2.5 flex items-center justify-center gap-1.5 whitespace-nowrap ${
                active
                  ? 'liquid-neon-btn'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon
                className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#0C0E12]' : 'text-accent-neon'}`}
                aria-hidden="true"
              />
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>
    );
  }

  const isDark = resolvedTheme === 'dark';
  const nextActionLabel = isDark ? t('profile.themeLight') : t('profile.themeDark');

  return (
    <motion.button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={nextActionLabel}
      title={nextActionLabel}
      onClick={toggleTheme}
      whileTap={{ scale: 0.95 }}
      transition={{ duration: 0.12, ease: 'easeOut' }}
      className={`relative inline-flex h-[36px] w-[68px] shrink-0 cursor-pointer items-center overflow-hidden rounded-full border select-none transition-[border-color,box-shadow] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#67C500] dark:focus-visible:ring-[#B8FF35] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-surface)] ${
        isDark
          ? 'border-white/15 shadow-[inset_0_1.5px_3px_rgba(0,0,0,0.65),0_1px_2px_rgba(0,0,0,0.28)]'
          : 'border-[#D85600]/35 shadow-[inset_0_1.5px_3px_rgba(146,52,0,0.24),0_2px_8px_-2px_rgba(234,88,12,0.42)]'
      }`}
    >
      {/* Night Track (Graphite Black) */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-b from-[#0B0D0E] via-[#0F1216] to-[#171C24]"
      />

      {/* Day Track (BetonHisab Vivid Solar Orange crossfade layer) */}
      <motion.span
        aria-hidden="true"
        initial={false}
        animate={{ opacity: isDark ? 0 : 1 }}
        transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
        className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-b from-[#FF8A24] via-[#F46B15] to-[#EA580C]"
      />

      {/* Subtle Machined Inner Rim Specular Highlight */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-full shadow-[inset_0_1px_0_rgba(255,255,255,0.24),inset_0_-1px_2px_rgba(0,0,0,0.16)]"
      />

      {/* Crescent Moon + Twinkling Stars (Left slot — visible in Dark mode) */}
      <motion.span
        aria-hidden="true"
        initial={false}
        animate={{
          opacity: isDark ? 1 : 0,
          scale: isDark ? 1 : 0.45,
          rotate: isDark ? 0 : -45,
          x: isDark ? 0 : -6,
        }}
        transition={{ type: 'spring', stiffness: 420, damping: 28, mass: 0.75 }}
        className="pointer-events-none absolute left-[6px] top-[5px] flex h-[24px] w-[24px] items-center justify-center"
      >
        <svg viewBox="0 0 24 24" className="h-[22px] w-[22px] overflow-visible" fill="none">
          <path
            d="M15.1 3.8a8.4 8.4 0 1 1-9.9 12.1 7.1 7.1 0 0 0 9.9-12.1Z"
            fill="#FFFFFF"
          />
          <motion.g
            transform="translate(8.4 6.6) scale(2.05)"
            initial={false}
            animate={isDark ? { opacity: [0.85, 1, 0.78, 1] } : { opacity: 0 }}
            transition={{ duration: 2.8, repeat: isDark ? Infinity : 0, ease: 'easeInOut' }}
          >
            <path d={STAR_POINTS} fill="#FFFFFF" />
          </motion.g>
          <motion.g
            transform="translate(12.2 4.8) scale(1.45)"
            initial={false}
            animate={isDark ? { opacity: [0.7, 1, 0.65, 1] } : { opacity: 0 }}
            transition={{ duration: 2.3, delay: 0.6, repeat: isDark ? Infinity : 0, ease: 'easeInOut' }}
          >
            <path d={STAR_POINTS} fill="#FFFFFF" />
          </motion.g>
          <motion.g
            transform="translate(6.6 10.6) scale(1.35)"
            initial={false}
            animate={isDark ? { opacity: [0.65, 1, 0.6, 1] } : { opacity: 0 }}
            transition={{ duration: 3.1, delay: 1.1, repeat: isDark ? Infinity : 0, ease: 'easeInOut' }}
          >
            <path d={STAR_POINTS} fill="#E9FBD0" />
          </motion.g>
        </svg>
      </motion.span>

      {/* Sunburst (Right slot — visible in Light mode) */}
      <motion.span
        aria-hidden="true"
        initial={false}
        animate={{
          opacity: isDark ? 0 : 1,
          scale: isDark ? 0.4 : 1,
          rotate: isDark ? 65 : 0,
          x: isDark ? 6 : 0,
        }}
        transition={{ type: 'spring', stiffness: 420, damping: 26, mass: 0.75 }}
        className="pointer-events-none absolute right-[6px] top-[5px] flex h-[24px] w-[24px] items-center justify-center"
      >
        <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none">
          <circle cx="12" cy="12" r="4.6" fill="#FFFFFF" />
          {SUN_RAY_ANGLES.map((deg) => (
            <line
              key={deg}
              x1="12"
              y1="2.2"
              x2="12"
              y2="5.1"
              stroke="#FFFFFF"
              strokeWidth="1.65"
              strokeLinecap="round"
              transform={`rotate(${deg} 12 12)`}
            />
          ))}
        </svg>
      </motion.span>

      {/* Sliding Pure White Thumb */}
      <motion.span
        aria-hidden="true"
        initial={false}
        animate={{ x: isDark ? 32 : 0 }}
        transition={{ type: 'spring', stiffness: 470, damping: 31, mass: 0.82 }}
        className={`pointer-events-none absolute left-[3px] top-[3px] h-[28px] w-[28px] rounded-full bg-white will-change-transform ${
          isDark
            ? 'shadow-[0_2px_6px_rgba(0,0,0,0.55),inset_0_-1.5px_2px_rgba(12,14,18,0.12)]'
            : 'shadow-[0_2px_6px_rgba(146,52,0,0.34),inset_0_-1.5px_2px_rgba(234,88,12,0.1)]'
        }`}
      />
    </motion.button>
  );
};

