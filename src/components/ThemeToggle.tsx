import React from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useTheme, type ThemeMode } from '../context/ThemeContext';

interface ThemeToggleProps {
  variant?: 'compact' | 'segmented';
}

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
        className="grid grid-cols-3 gap-1.5 rounded-card p-1 border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] shadow-[inset_0_1px_2px_rgba(10,12,18,0.06)] dark:shadow-[inset_0_1px_2px_rgba(0,0,0,0.3)]"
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

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={resolvedTheme === 'dark' ? t('profile.themeLight') : t('profile.themeDark')}
      title={resolvedTheme === 'dark' ? t('profile.themeLight') : t('profile.themeDark')}
      className="app-press min-h-[38px] min-w-[38px] rounded-control border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[#75E900]/60 dark:hover:border-[#B8FF35]/50 flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_var(--specular-top),0_1px_2px_rgba(10,12,18,0.05)]"
    >
      {resolvedTheme === 'dark' ? (
        <Sun className="w-4 h-4 text-[#B8FF35]" aria-hidden="true" />
      ) : (
        <Moon className="w-4 h-4 text-accent-neon" aria-hidden="true" />
      )}
    </button>
  );
};
