import React, { useEffect, useState } from 'react';
import { CloudOff, RefreshCw, WifiOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { useApp } from '../context/AppContext';
import { useConnectionStatus } from '../hooks/useOnlineStatus';
import {
  replayOfflineSyncQueue,
  subscribeOfflineSyncRunning,
} from '../services/offlineSyncService';
import { formatNumberLocalized } from '../utils/dateHelpers';
import {
  OFFLINE_SYNC_UPDATED_EVENT,
  readOfflineSyncQueue,
} from '../utils/offlineSyncQueue';

export const OfflineIndicator: React.FC = () => {
  const { t } = useTranslation();
  const { state } = useConnectionStatus();
  const { user, isDemoAccount, language } = useApp();
  const isBn = language === 'bn';

  const activeUserId = !isDemoAccount ? user?.id : null;
  const [pendingCount, setPendingCount] = useState(0);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    const refresh = () => {
      setPendingCount(activeUserId ? readOfflineSyncQueue(activeUserId).length : 0);
    };
    refresh();
    window.addEventListener(OFFLINE_SYNC_UPDATED_EVENT, refresh);
    const unsubSync = subscribeOfflineSyncRunning(setSyncing);
    return () => {
      window.removeEventListener(OFFLINE_SYNC_UPDATED_EVENT, refresh);
      unsubSync();
    };
  }, [activeUserId]);

  const handleManualSync = async () => {
    if (!activeUserId || syncing) return;
    const res = await replayOfflineSyncQueue(activeUserId);
    if (res.synced > 0 && res.remaining === 0) {
      toast.success(
        isBn
          ? `${formatNumberLocalized(res.synced, language)}টি অফলাইন এন্ট্রি সফলভাবে সিঙ্ক হয়েছে।`
          : `${res.synced} offline changes synced.`
      );
    } else if (res.stoppedOffline) {
      toast(
        isBn
          ? 'ইন্টারনেট পাওয়া যায়নি। নেট এলে স্বয়ংক্রিয়ভাবে সিঙ্ক হবে।'
          : 'Still offline. Changes remain saved locally.'
      );
    } else if (res.failed > 0) {
      toast.error(
        isBn
          ? 'কিছু এন্ট্রি সিঙ্ক করা যায়নি। পরে আবার চেষ্টা করুন।'
          : 'Some changes could not sync yet.'
      );
    }
  };

  if (state === 'online' && pendingCount === 0 && !syncing) return null;

  const isOffline = state === 'offline';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed top-[max(4rem,calc(env(safe-area-inset-top)+3.5rem))] left-1/2 -translate-x-1/2 z-50 flex max-w-[calc(100%-1.5rem)] items-center gap-2.5 rounded-card border bg-[#0C0E12]/95 px-3.5 py-2 text-xs font-semibold text-white shadow-md backdrop-blur-md ${
        isOffline
          ? 'border-[#FF8A24]/45'
          : pendingCount > 0 || syncing
            ? 'border-[#B8FF35]/45'
            : 'border-[#FACC15]/40'
      }`}
    >
      {isOffline ? (
        <WifiOff className="w-3.5 h-3.5 text-[#FF8A24] shrink-0" aria-hidden="true" />
      ) : pendingCount > 0 || syncing ? (
        <RefreshCw
          className={`w-3.5 h-3.5 text-[#B8FF35] shrink-0 ${syncing ? 'animate-spin' : ''}`}
          aria-hidden="true"
        />
      ) : (
        <CloudOff className="w-3.5 h-3.5 text-[#FACC15] shrink-0" aria-hidden="true" />
      )}
      <span className="leading-snug">
        {isOffline
          ? pendingCount > 0
            ? isBn
              ? `অফলাইন মোড · ${formatNumberLocalized(pendingCount, language)}টি পরিবর্তন লোকালি সেভ আছে`
              : `Offline · ${pendingCount} saved locally`
            : t('common.offlineBanner')
          : syncing
            ? isBn
              ? 'অফলাইন পরিবর্তন সিঙ্ক হচ্ছে...'
              : 'Syncing offline changes...'
            : pendingCount > 0
              ? isBn
                ? `${formatNumberLocalized(pendingCount, language)}টি পরিবর্তন সিঙ্কের অপেক্ষায়`
                : `${pendingCount} pending cloud sync`
              : t('common.cloudUnreachableBanner')}
      </span>
      {!isOffline && pendingCount > 0 && !syncing && activeUserId && (
        <button
          type="button"
          onClick={() => void handleManualSync()}
          className="shrink-0 rounded-control bg-[#B8FF35] px-2.5 py-1 text-[11px] font-bold text-[#0C0E12] active:scale-[0.98]"
        >
          {isBn ? 'সিঙ্ক' : 'Sync'}
        </button>
      )}
    </div>
  );
};
