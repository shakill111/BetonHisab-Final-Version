import React, { useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useOverlayLayer } from '../context/OverlayHistoryContext';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { t } = useTranslation();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useOverlayLayer({
    id: 'pwa-ios-guide',
    isOpen: showIOSGuide,
    onDismiss: () => setShowIOSGuide(false),
    onRestore: () => setShowIOSGuide(true),
  });

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="btn-md w-full flex items-center justify-center gap-2 liquid-neon-btn px-4 py-2.5"
      >
        <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="whitespace-nowrap">{t('profile.installApp')}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="btn-md w-full flex items-center justify-center gap-2 app-btn-secondary px-4 py-2.5"
        >
          <Smartphone className="w-4 h-4 shrink-0 text-accent-neon" aria-hidden="true" />
          <span className="whitespace-nowrap">{t('profile.installIos')}</span>
        </button>

        {showIOSGuide && (
          <div
            onClick={() => setShowIOSGuide(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#0C0E12]/68 overscroll-contain p-4"
            role="dialog"
            aria-modal="true"
            aria-label={t('common.installIosTitle')}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-sheet border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl p-6"
            >
              <h3 className="text-lg font-bold text-[var(--text-primary)]">{t('common.installIosTitle')}</h3>
              <p className="mt-3 text-sm text-[var(--text-secondary)] leading-relaxed">
                {t('common.installIosStep1')}
                <br />
                {t('common.installIosStep2')}
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="btn-md mt-5 w-full app-btn-dark py-2.5"
              >
                {t('common.close')}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
