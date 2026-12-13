import React from 'react';
import { useTranslation } from 'react-i18next';
import { BrandLogo, BrandWordmark } from './BrandLogo';

export const AuthLoadingScreen: React.FC = () => {
  const { t } = useTranslation();

  return (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      className="min-h-screen bg-[var(--bg-canvas)] flex flex-col items-center justify-center px-6"
    >
      <div className="flex flex-col items-center gap-4 text-center">
        <div className="relative flex h-20 w-20 items-center justify-center">
          <span
            className="absolute inset-0 rounded-3xl border-2 border-[#39FF14]/45 animate-ping"
            style={{ animationDuration: '1.8s' }}
            aria-hidden="true"
          />
          <BrandLogo size={64} glow />
        </div>
        <div>
          <p className="text-base font-extrabold tracking-tight text-[var(--text-primary)]">
            <BrandWordmark className="text-lg font-extrabold tracking-tight text-[var(--text-primary)]" />
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">{t('common.checkingSession')}</p>
        </div>
      </div>
    </div>
  );
};
