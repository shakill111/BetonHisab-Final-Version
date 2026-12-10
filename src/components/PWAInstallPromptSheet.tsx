import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Download, Share, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallPromptSheet: React.FC = () => {
  const { t } = useTranslation();
  const { isInstallable, isIOS, shouldPromptA2HS, install, dismissA2HS } = usePWAInstall();
  const [delayedVisible, setDelayedVisible] = useState(false);
  const [showIOSSteps, setShowIOSSteps] = useState(false);

  useEffect(() => {
    if (!shouldPromptA2HS) {
      setDelayedVisible(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setDelayedVisible(true);
    }, 1200);
    return () => {
      window.clearTimeout(timer);
    };
  }, [shouldPromptA2HS]);

  const handleInstallClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        dismissA2HS();
      }
      setDelayedVisible(false);
      return;
    }
    if (isIOS) {
      setShowIOSSteps(true);
    }
  };

  const handleDismiss = () => {
    dismissA2HS();
    setDelayedVisible(false);
  };

  return (
    <AnimatePresence>
      {delayedVisible && shouldPromptA2HS && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-end pointer-events-none">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={handleDismiss}
            className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px] pointer-events-auto"
            aria-hidden="true"
          />

          <motion.section
            role="dialog"
            aria-modal="true"
            aria-label={t('pwa.installPromptTitle')}
            initial={{ y: '100%', opacity: 0.9 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0.9 }}
            transition={{ type: 'spring', damping: 30, stiffness: 340 }}
            className="pointer-events-auto relative z-10 w-full max-w-md rounded-t-3xl sm:mb-4 sm:rounded-3xl border border-slate-100 bg-white px-5 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[0_12px_40px_rgba(15,23,42,0.18)]"
          >
            <div
              className="mx-auto mb-3.5 h-1.5 w-10 rounded-full bg-slate-200 sm:hidden"
              aria-hidden="true"
            />

            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <img
                  src="/icon.svg"
                  alt=""
                  className="h-12 w-12 rounded-2xl shadow-sm shrink-0"
                />
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-[#1E293B] leading-snug">
                    {t('pwa.installPromptTitle')}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">
                    {t('pwa.installPromptDesc')}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleDismiss}
                aria-label={t('pwa.notNowBtn')}
                className="flex h-9 w-9 -mr-1 -mt-1 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-[#1E293B]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {showIOSSteps ? (
              <div className="mt-4 space-y-3 rounded-2xl border border-emerald-100 bg-emerald-50/50 p-3.5">
                <p className="flex items-center gap-2 text-xs font-semibold text-[#1E293B]">
                  <Share className="h-4 w-4 text-[#008f3b] shrink-0" aria-hidden="true" />
                  <span>{t('common.installIosStep1')}</span>
                </p>
                <p className="text-xs font-medium text-slate-600 pl-6">
                  {t('common.installIosStep2')}
                </p>
                <button
                  type="button"
                  onClick={handleDismiss}
                  className="w-full min-h-[44px] rounded-2xl bg-[#1E293B] text-xs font-bold text-white active:scale-95 transition-transform"
                >
                  {t('common.close')}
                </button>
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleDismiss}
                  className="min-h-[46px] rounded-2xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-600 hover:bg-slate-50 active:scale-95 transition-transform"
                >
                  {t('pwa.notNowBtn')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void handleInstallClick();
                  }}
                  className="min-h-[46px] rounded-2xl bg-[#00C853] px-4 text-sm font-bold text-white shadow-[0_6px_18px_rgba(0,200,83,0.28)] hover:bg-[#00b248] active:scale-95 transition-transform inline-flex items-center justify-center gap-2"
                >
                  <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{t('pwa.installBtn')}</span>
                </button>
              </div>
            )}
          </motion.section>
        </div>
      )}
    </AnimatePresence>
  );
};
