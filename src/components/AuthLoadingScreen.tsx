import React from 'react';
import { useTranslation } from 'react-i18next';
import { BrandLogo, BrandWordmark } from './BrandLogo';

interface AuthLoadingScreenProps {
  showStatus?: boolean;
}

export const AuthLoadingScreen: React.FC<AuthLoadingScreenProps> = ({ showStatus = true }) => {
  const { t } = useTranslation();

  return (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      className="min-h-screen bg-[var(--bg-canvas)] flex flex-col items-center justify-center px-6"
    >
      <div className="flex flex-col items-center gap-4 text-center">
        <div className="relative flex h-24 w-24 items-center justify-center">
          <span
            className="bh-orbit-ring absolute inset-1 rounded-full border-2 border-[var(--border-subtle)] border-t-[#67C500] dark:border-t-[#B8FF35]"
            aria-hidden="true"
          />
          <div className="relative z-10 flex items-center justify-center">
            <BrandLogo size={54} />
          </div>
        </div>

        <div className="flex flex-col items-center">
          <BrandWordmark className="text-xl font-bold tracking-tight text-[var(--text-primary)]" />
          <div
            className="mt-3 h-[2px] w-28 overflow-hidden rounded-full bg-[var(--border-subtle)]"
            aria-hidden="true"
          >
            <div className="bh-shimmer-beam h-full w-12 rounded-full bg-[#67C500] dark:bg-[#B8FF35]" />
          </div>
          {showStatus && (
            <p className="mt-2.5 text-xs font-medium text-[var(--text-muted)]">
              {t('common.checkingSession')}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
