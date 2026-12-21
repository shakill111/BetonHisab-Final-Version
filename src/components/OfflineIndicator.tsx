import React from 'react';
import { CloudOff, WifiOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useConnectionStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const { t } = useTranslation();
  const { state } = useConnectionStatus();

  if (state === 'online') return null;

  const isOffline = state === 'offline';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed top-[max(4rem,calc(env(safe-area-inset-top)+3.5rem))] left-1/2 -translate-x-1/2 z-50 flex max-w-[calc(100%-1.5rem)] items-center gap-2 rounded-2xl border bg-[#090D0A]/95 px-4 py-2 text-xs font-semibold text-white shadow-[0_12px_30px_rgba(0,0,0,0.35)] backdrop-blur-md ${
        isOffline ? 'border-[#FF8A24]/40' : 'border-[#FACC15]/40'
      }`}
    >
      {isOffline ? (
        <WifiOff className="w-3.5 h-3.5 text-[#FF8A24] shrink-0" aria-hidden="true" />
      ) : (
        <CloudOff className="w-3.5 h-3.5 text-[#FACC15] shrink-0" aria-hidden="true" />
      )}
      <span className="leading-snug">
        {isOffline ? t('common.offlineBanner') : t('common.cloudUnreachableBanner')}
      </span>
    </div>
  );
};
