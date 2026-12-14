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
      <div className="flex flex-col items-center gap-3.5 text-center">
        <div className="relative flex h-36 w-36 items-center justify-center">
          {/* Calm circular soft halo */}
          <span
            className="bh-halo-breath absolute inset-7 rounded-full bg-[#39FF14]/22 blur-xl dark:bg-[#39FF14]/28"
            aria-hidden="true"
          />
          {/* Expanding circular neon ripple wave 1 */}
          <span
            className="bh-ripple-wave-1 absolute inset-5 rounded-full border-[1.5px] border-[#1B8A00]/45 bg-[radial-gradient(circle,rgba(57,255,20,0.16)_0%,rgba(57,255,20,0)_70%)] dark:border-[#39FF14]/55 dark:bg-[radial-gradient(circle,rgba(57,255,20,0.2)_0%,rgba(57,255,20,0)_70%)]"
            aria-hidden="true"
          />
          {/* Expanding circular neon ripple wave 2 (staggered) */}
          <span
            className="bh-ripple-wave-2 absolute inset-5 rounded-full border-[1.25px] border-[#39FF14]/50 bg-[radial-gradient(circle,rgba(57,255,20,0.12)_0%,rgba(57,255,20,0)_72%)] dark:border-[#39FF14]/45 dark:bg-[radial-gradient(circle,rgba(57,255,20,0.16)_0%,rgba(57,255,20,0)_72%)]"
            aria-hidden="true"
          />
          {/* Spring pop-in + gentle calm float logo */}
          <div className="bh-spring-pop relative z-10 flex items-center justify-center">
            <div className="bh-gentle-float">
              <BrandLogo size={68} glow />
            </div>
          </div>
        </div>

        <div className="bh-wordmark-rise flex flex-col items-center">
          <BrandWordmark className="text-xl font-extrabold tracking-tight text-[var(--text-primary)]" />
          {showStatus && (
            <p className="mt-2 text-xs font-medium text-[var(--text-muted)]">
              {t('common.checkingSession')}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
