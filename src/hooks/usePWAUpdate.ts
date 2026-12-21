import { useCallback, useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import {
  SW_RELOAD_GUARD_KEY,
  clearObsoleteShellCaches,
  hasAnyUnsavedWork,
  safelyReadStorage,
  safelyRemoveStorage,
  safelyWriteStorage,
  subscribeUnsavedWork,
} from '../utils/pwaLifecycle';

export interface PWAUpdateState {
  needRefresh: boolean;
  offlineReady: boolean;
  updateFailed: boolean;
  updating: boolean;
  registrationFailed: boolean;
}

let swState: PWAUpdateState = {
  needRefresh: false,
  offlineReady: false,
  updateFailed: false,
  updating: false,
  registrationFailed: false,
};
let swInitialized = false;
let updateSWFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
const swSubscribers = new Set<() => void>();

function setSWState(patch: Partial<PWAUpdateState>) {
  swState = { ...swState, ...patch };
  swSubscribers.forEach((fn) => fn());
}

/**
 * Production-only service-worker registration with controlled prompt-based updates.
 * Never forces immediate reloads during active data entry and never crashes when
 * service workers are unavailable or blocked.
 */
export function initPWAServiceWorker(): void {
  if (swInitialized || typeof window === 'undefined') return;
  if (!import.meta.env.PROD) return;
  if (!('serviceWorker' in navigator)) return;

  swInitialized = true;
  // Clear prior reload-loop guard after successful boot of the new build.
  safelyRemoveStorage(window.sessionStorage, SW_RELOAD_GUARD_KEY);

  try {
    updateSWFn = registerSW({
      immediate: false,
      onNeedRefresh() {
        setSWState({ needRefresh: true, updateFailed: false });
      },
      onOfflineReady() {
        setSWState({ offlineReady: true });
      },
      onRegisterError() {
        setSWState({ registrationFailed: true });
      },
    });
  } catch {
    setSWState({ registrationFailed: true });
  }
}

export function usePWAUpdate() {
  const [state, setState] = useState<PWAUpdateState>(swState);
  const [hasUnsavedWork, setHasUnsavedWork] = useState<boolean>(() => hasAnyUnsavedWork());

  useEffect(() => {
    const syncSW = () => setState(swState);
    const syncDirty = () => setHasUnsavedWork(hasAnyUnsavedWork());

    swSubscribers.add(syncSW);
    const unsubDirty = subscribeUnsavedWork(syncDirty);
    syncSW();
    syncDirty();

    return () => {
      swSubscribers.delete(syncSW);
      unsubDirty();
    };
  }, []);

  const applyUpdate = useCallback(async (force = false): Promise<boolean> => {
    if (!updateSWFn) return false;
    if (!force && hasAnyUnsavedWork()) {
      return false;
    }
    setSWState({ updating: true, updateFailed: false });
    try {
      const storage = typeof window !== 'undefined' ? window.sessionStorage : null;
      const alreadyReloaded = safelyReadStorage(storage, SW_RELOAD_GUARD_KEY) === '1';
      safelyWriteStorage(storage, SW_RELOAD_GUARD_KEY, '1');
      await updateSWFn(!alreadyReloaded);
      setSWState({ needRefresh: false, updating: false });
      return true;
    } catch {
      setSWState({ updating: false, updateFailed: true });
      return false;
    }
  }, []);

  const dismissUpdate = useCallback(() => {
    setSWState({ needRefresh: false, updateFailed: false });
  }, []);

  const dismissOfflineReady = useCallback(() => {
    setSWState({ offlineReady: false });
  }, []);

  /**
   * Safe recovery for stale or corrupted app-shell caches.
   * Removes ONLY Workbox / Google Fonts CacheStorage entries and NEVER touches localStorage.
   */
  const recoverStaleShell = useCallback(async () => {
    const cacheStorage =
      typeof window !== 'undefined' && 'caches' in window ? window.caches : null;
    await clearObsoleteShellCaches(cacheStorage, { deleteAllShellCaches: true });
    if (typeof window !== 'undefined') {
      safelyRemoveStorage(window.sessionStorage, SW_RELOAD_GUARD_KEY);
      window.location.reload();
    }
  }, []);

  return {
    ...state,
    hasUnsavedWork,
    applyUpdate,
    dismissUpdate,
    dismissOfflineReady,
    recoverStaleShell,
  };
}
