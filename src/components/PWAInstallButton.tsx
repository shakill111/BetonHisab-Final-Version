import React, { useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { t } = useTranslation();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-2xl bg-[#00C853] px-4 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[#00b248] active:scale-95 transition-transform"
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
          className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-[#1E293B] hover:bg-slate-50 active:scale-95 transition-transform"
        >
          <Smartphone className="w-4 h-4 shrink-0 text-[#00C853]" aria-hidden="true" />
          <span className="whitespace-nowrap">{t('profile.installIos')}</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-label={t('common.installIosTitle')}
          >
            <div className="w-full max-w-sm rounded-3xl border border-slate-100 bg-white p-6 shadow-[0_8px_30px_rgb(0,0,0,0.08)]">
              <h3 className="text-lg font-semibold text-[#1E293B]">{t('common.installIosTitle')}</h3>
              <p className="mt-3 text-sm text-slate-600 leading-relaxed">
                {t('common.installIosStep1')}
                <br />
                {t('common.installIosStep2')}
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full min-h-[44px] rounded-2xl bg-[#1E293B] py-2.5 text-sm font-semibold text-white active:scale-95 transition-transform"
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
