import React from 'react';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export const AuthLoadingScreen: React.FC = () => {
  const { t } = useTranslation();

  return (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center px-6"
    >
      <div className="flex flex-col items-center gap-4 text-center">
        <div className="relative flex h-16 w-16 items-center justify-center rounded-3xl bg-[#00C853]/12 text-[#00C853] shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
          <Loader2 className="h-8 w-8 animate-spin" aria-hidden="true" />
        </div>
        <div>
          <p className="text-base font-bold text-[#1E293B]">{t('appName')}</p>
          <p className="mt-1 text-xs text-slate-500">{t('common.checkingSession')}</p>
        </div>
      </div>
    </div>
  );
};
