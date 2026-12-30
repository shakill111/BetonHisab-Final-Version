import { useCallback, useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import {
  type SWLifecycleState,
  SW_UPDATE_CHECK_INTERVAL_MS,
  SW_UPDATE_CHECK_MIN_GAP_MS,
  createSWLifecycleController,
  hasAnyUnsavedWork,
  subscribeUnsavedWork,
} from '../utils/pwaLifecycle';

export type PWAUpdateState = SWLifecycleState;

let stopUpdateChecks: (() => void) | null = null;

function startActiveUpdateChecks(registration: unknown): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const reg = registration as { update?: () => Promise<void> } | null | undefined;
  if (!reg || typeof reg.update !== 'function') return;

  stopUpdateChecks?.();

  let lastCheckAt = 0;
  const checkNow = (force = false) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (!force && document.hidden) return;
    const now = Date.now();
    if (!force && now - lastCheckAt < SW_UPDATE_CHECK_MIN_GAP_MS) return;
    lastCheckAt = now;
    try {
      void reg.update?.().catch(() => {
        // Ignore transient offline/network errors during background update check
      });
    } catch {
      // Ignore sync errors from restricted environments
    }
  };

  // Immediate check on registration so returning users see new deployments right away
  checkNow(true);

  const intervalId = window.setInterval(() => {
    checkNow(false);
  }, SW_UPDATE_CHECK_INTERVAL_MS);

  const handleVisibilityChange = () => {
    if (!document.hidden) checkNow(false);
  };
  const handleFocus = () => {
    checkNow(false);
  };
  const handleOnline = () => {
    checkNow(true);
  };

  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('focus', handleFocus);
  window.addEventListener('online', handleOnline);

  stopUpdateChecks = () => {
    window.clearInterval(intervalId);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    window.removeEventListener('focus', handleFocus);
    window.removeEventListener('online', handleOnline);
    stopUpdateChecks = null;
  };
}

const swController = createSWLifecycleController({
  registerSW: (options) => registerSW(options),
  isProd: () => Boolean(import.meta.env.PROD),
  isSupported: () =>
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator,
  getSessionStorage: () =>
    typeof window !== 'undefined' ? window.sessionStorage : null,
  getCaches: () =>
    typeof window !== 'undefined' && 'caches' in window ? window.caches : null,
  reloadPage: () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  },
  hasUnsavedWork: hasAnyUnsavedWork,
  onRegistered: (registration) => {
    startActiveUpdateChecks(registration);
  },
});

/**
 * Production-only service-worker registration with controlled prompt-based updates.
 * Never forces immediate reloads during active data entry, distinguishes unsupported
 * browsers from registration failures, and supports safe retry after failure.
 */
export function initPWAServiceWorker(): void {
  swController.init();
}

export function usePWAUpdate() {
  const [state, setState] = useState<PWAUpdateState>(() => swController.getState());
  const [hasUnsavedWork, setHasUnsavedWork] = useState<boolean>(() => hasAnyUnsavedWork());

  useEffect(() => {
    const syncSW = () => setState(swController.getState());
    const syncDirty = () => setHasUnsavedWork(hasAnyUnsavedWork());

    const unsubSW = swController.subscribe(syncSW);
    const unsubDirty = subscribeUnsavedWork(syncDirty);
    syncSW();
    syncDirty();

    return () => {
      unsubSW();
      unsubDirty();
    };
  }, []);

  const applyUpdate = useCallback(
    async (force = false): Promise<boolean> => swController.applyUpdate(force),
    []
  );

  const retryRegistration = useCallback(
    () => swController.retryRegistration(),
    []
  );

  const dismissUpdate = useCallback(() => {
    swController.dismissUpdate();
  }, []);

  const reopenUpdatePrompt = useCallback(() => {
    swController.reopenUpdatePrompt();
  }, []);

  const dismissOfflineReady = useCallback(() => {
    swController.dismissOfflineReady();
  }, []);

  const dismissRegistrationFailure = useCallback(() => {
    swController.dismissRegistrationFailure();
  }, []);

  /**
   * Safe recovery for stale or corrupted app-shell caches.
   * Removes ONLY Workbox / Google Fonts CacheStorage entries and NEVER touches localStorage.
   */
  const recoverStaleShell = useCallback(
    async () => swController.recoverStaleShell(),
    []
  );

  return {
    ...state,
    hasUnsavedWork,
    applyUpdate,
    retryRegistration,
    dismissUpdate,
    reopenUpdatePrompt,
    dismissOfflineReady,
    dismissRegistrationFailure,
    recoverStaleShell,
  };
}
