import { useCallback, useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import {
  type SWLifecycleState,
  createSWLifecycleController,
  hasAnyUnsavedWork,
  subscribeUnsavedWork,
} from '../utils/pwaLifecycle';

export type PWAUpdateState = SWLifecycleState;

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
