import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, RefreshCw, ShieldAlert, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { usePWAUpdate } from '../hooks/usePWAUpdate';
import { resolveActivePWANotice } from '../utils/pwaLifecycle';

export const PWAUpdateBanner: React.FC = () => {
  const { t } = useTranslation();
  const {
    registrationStatus,
    registrationFailed,
    isRegistering,
    registrationFailureDismissed,
    needRefresh,
    offlineReady,
    updateFailed,
    updating,
    hasUnsavedWork,
    applyUpdate,
    retryRegistration,
    dismissUpdate,
    dismissOfflineReady,
    dismissRegistrationFailure,
    recoverStaleShell,
  } = usePWAUpdate();
  const [confirmUnsaved, setConfirmUnsaved] = useState(false);

  useEffect(() => {
    if (!needRefresh || !hasUnsavedWork) {
      setConfirmUnsaved(false);
    }
  }, [needRefresh, hasUnsavedWork]);

  const activeNotice = resolveActivePWANotice({
    registrationStatus,
    registrationFailed,
    isRegistering,
    registrationFailureDismissed,
    needRefresh,
    offlineReady,
    updating,
    updateFailed,
  });

  if (!activeNotice) return null;

  const handleUpdateClick = async () => {
    if (hasUnsavedWork && !confirmUnsaved) {
      setConfirmUnsaved(true);
      return;
    }
    setConfirmUnsaved(false);
    await applyUpdate(confirmUnsaved);
  };

  if (activeNotice === 'offline_ready') {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-1.5rem)] max-w-md rounded-2xl border border-[#B8FF35]/30 bg-[#090D0A]/96 px-4 py-3 text-white shadow-[0_14px_34px_rgba(0,0,0,0.45)] backdrop-blur-md"
      >
        <div className="flex items-start gap-3">
          <span
            className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#B8FF35]/15 text-[#B8FF35]"
            aria-hidden="true"
          >
            <CheckCircle2 className="h-4 w-4" />
          </span>

          <div className="min-w-0 flex-1">
            <p className="text-xs sm:text-[13px] font-extrabold leading-snug">
              {t('pwa.offlineReadyTitle')}
            </p>
            <p className="mt-0.5 text-[11px] font-medium text-white/75 leading-relaxed">
              {t('pwa.offlineReadyDesc')}
            </p>
          </div>

          <button
            type="button"
            onClick={dismissOfflineReady}
            aria-label={t('pwa.dismissBtn')}
            className="flex h-8 w-8 -mr-1 -mt-1 shrink-0 items-center justify-center rounded-lg text-white/60 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  }

  if (activeNotice === 'registration_failed') {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-1.5rem)] max-w-md rounded-2xl border border-[#F59E0B]/40 bg-[#090D0A]/96 px-4 py-3 text-white shadow-[0_14px_34px_rgba(0,0,0,0.45)] backdrop-blur-md"
      >
        <div className="flex items-start gap-3">
          <span
            className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F59E0B]/15 text-[#FBBF24]"
            aria-hidden="true"
          >
            <AlertTriangle className="h-4 w-4" />
          </span>

          <div className="min-w-0 flex-1">
            <p className="text-xs sm:text-[13px] font-extrabold leading-snug">
              {t('pwa.registrationFailedTitle')}
            </p>
            <p className="mt-0.5 text-[11px] font-medium text-white/75 leading-relaxed">
              {t('pwa.registrationFailedDesc')}
            </p>

            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isRegistering}
                onClick={() => {
                  retryRegistration();
                }}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#B8FF35] px-3.5 text-xs font-extrabold text-[#090D0A] hover:brightness-105 active:scale-95 transition-transform disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isRegistering ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                {isRegistering
                  ? t('pwa.retryingRegistrationBtn')
                  : t('pwa.retryRegistrationBtn')}
              </button>

              <button
                type="button"
                onClick={dismissRegistrationFailure}
                className="min-h-[36px] rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-white/85 hover:bg-white/10 active:scale-95 transition-colors"
              >
                {t('pwa.dismissBtn')}
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={dismissRegistrationFailure}
            aria-label={t('pwa.dismissBtn')}
            className="flex h-8 w-8 -mr-1 -mt-1 shrink-0 items-center justify-center rounded-lg text-white/60 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  }

  const isUpdateFailed = activeNotice === 'update_failed';

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-1.5rem)] max-w-md rounded-2xl border border-[#B8FF35]/35 bg-[#090D0A]/96 px-4 py-3 text-white shadow-[0_14px_34px_rgba(0,0,0,0.45)] backdrop-blur-md"
    >
      <div className="flex items-start gap-3">
        <span
          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
            isUpdateFailed
              ? 'bg-[#FF4545]/15 text-[#FF4545]'
              : 'bg-[#B8FF35]/15 text-[#B8FF35]'
          }`}
          aria-hidden="true"
        >
          {isUpdateFailed ? (
            <ShieldAlert className="h-4 w-4" />
          ) : (
            <RefreshCw className={`h-4 w-4 ${updating ? 'animate-spin' : ''}`} />
          )}
        </span>

        <div className="min-w-0 flex-1">
          <p className="text-xs sm:text-[13px] font-extrabold leading-snug">
            {isUpdateFailed ? t('pwa.updateFailed') : t('pwa.updateAvailableTitle')}
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-white/75 leading-relaxed">
            {isUpdateFailed
              ? t('pwa.chunkErrorDesc')
              : confirmUnsaved || hasUnsavedWork
                ? t('pwa.updateUnsavedWarning')
                : t('pwa.updateAvailableDesc')}
          </p>

          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {isUpdateFailed ? (
              <button
                type="button"
                onClick={() => {
                  void recoverStaleShell();
                }}
                className="min-h-[36px] rounded-xl bg-[#B8FF35] px-3.5 text-xs font-extrabold text-[#090D0A] hover:brightness-105 active:scale-95 transition-transform"
              >
                {t('pwa.recoverShellBtn')}
              </button>
            ) : (
              <button
                type="button"
                disabled={updating}
                onClick={() => {
                  void handleUpdateClick();
                }}
                className="min-h-[36px] rounded-xl bg-[#B8FF35] px-3.5 text-xs font-extrabold text-[#090D0A] hover:brightness-105 active:scale-95 transition-transform disabled:opacity-60"
              >
                {confirmUnsaved ? t('pwa.updateNowConfirmBtn') : t('pwa.updateNowBtn')}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setConfirmUnsaved(false);
                dismissUpdate();
              }}
              className="min-h-[36px] rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-white/85 hover:bg-white/10 active:scale-95 transition-colors"
            >
              {t('pwa.updateLaterBtn')}
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setConfirmUnsaved(false);
            dismissUpdate();
          }}
          aria-label={t('pwa.updateLaterBtn')}
          className="flex h-8 w-8 -mr-1 -mt-1 shrink-0 items-center justify-center rounded-lg text-white/60 hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};
