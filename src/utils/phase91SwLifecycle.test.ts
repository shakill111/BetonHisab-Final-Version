import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  SW_RELOAD_GUARD_KEY,
  type SWRegisterCallbacks,
  createSWLifecycleController,
  resetPwaBusesForTests,
  resolveActivePWANotice,
  setUnsavedWorkFlag,
} from './pwaLifecycle';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

function createFakeCaches(names: string[]) {
  const store = new Set<string>(names);
  const deleted: string[] = [];
  return {
    store,
    deleted,
    keys: async () => [...store],
    delete: async (name: string) => {
      if (!store.has(name)) return false;
      store.delete(name);
      deleted.push(name);
      return true;
    },
  };
}

function createHarness(overrides?: {
  isProd?: boolean;
  isSupported?: boolean;
  sessionInitial?: Record<string, string>;
  cacheNames?: string[];
  hasUnsavedWork?: () => boolean;
  onRegisterCall?: (callbacks: SWRegisterCallbacks, callIndex: number) => ((reloadPage?: boolean) => Promise<void>);
}) {
  const calls: SWRegisterCallbacks[] = [];
  const sessionStorage = createMemoryStorage(overrides?.sessionInitial);
  const caches = createFakeCaches(
    overrides?.cacheNames ?? [
      'workbox-precache-v2-old',
      'google-fonts-cache',
      'gstatic-fonts-cache',
      'user-private-non-shell',
    ]
  );
  let reloadCount = 0;

  const controller = createSWLifecycleController({
    registerSW: (callbacks) => {
      calls.push(callbacks);
      if (overrides?.onRegisterCall) {
        return overrides.onRegisterCall(callbacks, calls.length - 1);
      }
      return async () => {};
    },
    isProd: () => overrides?.isProd ?? true,
    isSupported: () => overrides?.isSupported ?? true,
    getSessionStorage: () => sessionStorage,
    getCaches: () => caches,
    reloadPage: () => {
      reloadCount += 1;
    },
    hasUnsavedWork: overrides?.hasUnsavedWork,
  });

  return {
    controller,
    calls,
    sessionStorage,
    caches,
    getReloadCount: () => reloadCount,
  };
}

test('Phase 9.1 (1): Initial production registration enters registering and confirms only after onRegisteredSW', () => {
  const h = createHarness({
    sessionInitial: { [SW_RELOAD_GUARD_KEY]: '1', other_session_key: 'keep' },
  });

  assert.equal(h.controller.getState().registrationStatus, 'idle');
  assert.equal(h.controller.init(), 'started');
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].immediate, false);

  // Must NOT claim registered before browser callback resolves
  assert.equal(h.controller.getState().registrationStatus, 'registering');
  assert.equal(h.controller.getState().isRegistering, true);
  assert.equal(h.controller.getState().registrationFailed, false);
  assert.equal(h.sessionStorage.getItem(SW_RELOAD_GUARD_KEY), null);
  assert.equal(h.sessionStorage.getItem('other_session_key'), 'keep');
  assert.equal(resolveActivePWANotice(h.controller.getState()), null);

  // Undefined registration must NOT be falsely reported as registered
  h.calls[0].onRegisteredSW('/sw.js', undefined);
  assert.equal(h.controller.getState().registrationStatus, 'failed');
  assert.equal(h.controller.getState().registrationFailed, true);

  // Retry succeeds with a real registration object
  assert.equal(h.controller.retryRegistration(), 'started');
  assert.equal(h.calls.length, 2);
  assert.equal(h.calls[1].immediate, true);
  h.calls[1].onRegisteredSW('/sw.js', { scope: '/' });
  assert.equal(h.controller.getState().registrationStatus, 'registered');
  assert.equal(h.controller.getState().registrationFailed, false);
  assert.equal(h.controller.getState().isRegistering, false);
});

test('Phase 9.1 (2): Successful registration never duplicates on repeated init() or retryRegistration()', () => {
  const h = createHarness();
  assert.equal(h.controller.init(), 'started');
  h.calls[0].onRegisteredSW('/sw.js', { scope: '/' });
  assert.equal(h.controller.getState().registrationStatus, 'registered');

  assert.equal(h.controller.init(), 'already_registered');
  assert.equal(h.controller.retryRegistration(), 'already_registered');
  assert.equal(h.calls.length, 1);
});

test('Phase 9.1 (3): Synchronous registration failure transitions to visible failed state without unhandled throw', () => {
  const h = createHarness({
    onRegisterCall: (_cb, idx) => {
      if (idx === 0) {
        throw new Error('SecurityError: Service worker blocked');
      }
      return async () => {};
    },
  });

  assert.equal(h.controller.init(), 'started');
  assert.equal(h.controller.getState().registrationStatus, 'failed');
  assert.equal(h.controller.getState().registrationFailed, true);
  assert.equal(h.controller.getState().isRegistering, false);
  assert.equal(resolveActivePWANotice(h.controller.getState()), 'registration_failed');
});

test('Phase 9.1 (4): Asynchronous registration failure via onRegisterError transitions to visible failed state', async () => {
  const h = createHarness();
  assert.equal(h.controller.init(), 'started');
  assert.equal(h.controller.getState().registrationStatus, 'registering');

  // Simulate async rejection routed to onRegisterError
  await Promise.resolve();
  h.calls[0].onRegisterError(new Error('NetworkError: Failed to fetch sw.js'));

  assert.equal(h.controller.getState().registrationStatus, 'failed');
  assert.equal(h.controller.getState().registrationFailed, true);
  assert.equal(h.controller.getState().isRegistering, false);
  assert.equal(resolveActivePWANotice(h.controller.getState()), 'registration_failed');
});

test('Phase 9.1 (5): Retry after failure creates a clean new attempt, ignores stale callbacks, and recovers on success', () => {
  const h = createHarness();
  assert.equal(h.controller.init(), 'started');
  h.calls[0].onRegisterError(new Error('First attempt failed'));
  assert.equal(h.controller.getState().registrationStatus, 'failed');

  // Dismiss notice first; retry should re-arm visibility if it fails again
  h.controller.dismissRegistrationFailure();
  assert.equal(resolveActivePWANotice(h.controller.getState()), null);

  assert.equal(h.controller.retryRegistration(), 'started');
  assert.equal(h.calls.length, 2);
  assert.equal(h.calls[1].immediate, true);
  assert.equal(h.controller.getState().registrationStatus, 'registering');
  assert.equal(h.controller.getState().isRegistering, true);
  // Stays in failure notice while retrying (avoids flash/disappear)
  assert.equal(h.controller.getState().registrationFailed, true);
  assert.equal(h.controller.getState().registrationFailureDismissed, false);

  // Stale callback from attempt 0 must NOT overwrite attempt 1
  h.calls[0].onRegisteredSW('/sw.js', { scope: '/' });
  assert.equal(h.controller.getState().registrationStatus, 'registering');
  assert.equal(h.controller.getState().isRegistering, true);

  // Attempt 1 succeeds
  h.calls[1].onRegisteredSW('/sw.js', { scope: '/' });
  assert.equal(h.controller.getState().registrationStatus, 'registered');
  assert.equal(h.controller.getState().registrationFailed, false);
  assert.equal(h.controller.getState().isRegistering, false);
  assert.equal(resolveActivePWANotice(h.controller.getState()), null);
});

test('Phase 9.1 (6): Repeated retry clicks while a retry is in progress do not create duplicate registrations', () => {
  const h = createHarness();
  h.controller.init();
  h.calls[0].onRegisterError(new Error('Temporary failure'));

  assert.equal(h.controller.retryRegistration(), 'started');
  assert.equal(h.controller.retryRegistration(), 'in_progress');
  assert.equal(h.controller.retryRegistration(), 'in_progress');
  assert.equal(h.controller.init(), 'already_active');
  assert.equal(h.calls.length, 2);
});

test('Phase 9.1 (7): Unsupported browser and dev mode never produce misleading registration failures', () => {
  const unsupported = createHarness({ isSupported: false });
  assert.equal(unsupported.controller.init(), 'unsupported');
  assert.equal(unsupported.controller.getState().registrationStatus, 'unsupported');
  assert.equal(unsupported.controller.getState().registrationFailed, false);
  assert.equal(unsupported.controller.retryRegistration(), 'unsupported');
  assert.equal(unsupported.calls.length, 0);
  assert.equal(resolveActivePWANotice(unsupported.controller.getState()), null);

  const dev = createHarness({ isProd: false });
  assert.equal(dev.controller.init(), 'skipped_dev');
  assert.equal(dev.controller.retryRegistration(), 'skipped_dev');
  assert.equal(dev.controller.getState().registrationStatus, 'idle');
  assert.equal(dev.controller.getState().registrationFailed, false);
  assert.equal(dev.calls.length, 0);
});

test('Phase 9.1 (8): onOfflineReady produces a visible and dismissible offline-ready state', () => {
  const h = createHarness();
  h.controller.init();
  h.calls[0].onRegisteredSW('/sw.js', { scope: '/' });
  assert.equal(resolveActivePWANotice(h.controller.getState()), null);

  h.calls[0].onOfflineReady();
  assert.equal(h.controller.getState().offlineReady, true);
  assert.equal(resolveActivePWANotice(h.controller.getState()), 'offline_ready');

  h.controller.dismissOfflineReady();
  assert.equal(h.controller.getState().offlineReady, false);
  assert.equal(resolveActivePWANotice(h.controller.getState()), null);
});

test('Phase 9.1 (9): Dismissing offline-ready feedback does not dismiss update-available state', () => {
  const h = createHarness();
  h.controller.init();
  h.calls[0].onRegisteredSW('/sw.js', { scope: '/' });
  h.calls[0].onOfflineReady();
  h.calls[0].onNeedRefresh();

  // Update notice takes priority so notices never overlap
  assert.equal(resolveActivePWANotice(h.controller.getState()), 'update_available');

  h.controller.dismissOfflineReady();
  assert.equal(h.controller.getState().offlineReady, false);
  assert.equal(h.controller.getState().needRefresh, true);
  assert.equal(resolveActivePWANotice(h.controller.getState()), 'update_available');
});

test('Phase 9.1 (10): Registration failure remains visible when an update is dismissed', () => {
  const h = createHarness();
  h.controller.init();
  h.calls[0].onNeedRefresh();
  h.calls[0].onRegisterError(new Error('Failed'));
  h.calls[0].onNeedRefresh();

  assert.equal(h.controller.getState().registrationFailed, true);
  assert.equal(h.controller.getState().needRefresh, true);
  assert.equal(resolveActivePWANotice(h.controller.getState()), 'update_available');

  h.controller.dismissUpdate();
  assert.equal(h.controller.getState().needRefresh, false);
  assert.equal(h.controller.getState().registrationFailed, true);
  assert.equal(resolveActivePWANotice(h.controller.getState()), 'registration_failed');
});

test('Phase 9.1 (11): Update and unsaved-work confirmation plus reload-loop guard remain intact', async () => {
  resetPwaBusesForTests();
  let updateCallCount = 0;
  let shouldReject = false;

  const h = createHarness({
    onRegisterCall: () => async () => {
      updateCallCount += 1;
      if (shouldReject) throw new Error('Skip waiting failed');
    },
  });

  h.controller.init();
  h.calls[0].onRegisteredSW('/sw.js', { scope: '/' });
  h.calls[0].onNeedRefresh();

  // Active unsaved entry blocks non-forced update
  setUnsavedWorkFlag('daily-log-sheet', true);
  assert.equal(await h.controller.applyUpdate(false), false);
  assert.equal(updateCallCount, 0);
  assert.equal(h.controller.getState().needRefresh, true);

  // Explicit force confirmation proceeds
  assert.equal(await h.controller.applyUpdate(true), true);
  assert.equal(updateCallCount, 1);
  assert.equal(h.sessionStorage.getItem(SW_RELOAD_GUARD_KEY), '1');
  h.calls[0].onNeedReload();
  assert.equal(h.getReloadCount(), 1);

  // Second attempt while guard is still set must NOT auto-reload (loop protection)
  h.calls[0].onNeedRefresh();
  assert.equal(await h.controller.applyUpdate(true), true);
  h.calls[0].onNeedReload();
  assert.equal(h.getReloadCount(), 1);

  // Update failure transitions cleanly without clearing session/private keys
  h.sessionStorage.setItem('private_user_marker', 'keep-me');
  h.calls[0].onNeedRefresh();
  shouldReject = true;
  assert.equal(await h.controller.applyUpdate(true), false);
  assert.equal(h.controller.getState().updateFailed, true);
  assert.equal(h.controller.getState().updating, false);
  assert.equal(resolveActivePWANotice(h.controller.getState()), 'update_failed');
  assert.equal(h.sessionStorage.getItem('private_user_marker'), 'keep-me');

  setUnsavedWorkFlag('daily-log-sheet', false);
  resetPwaBusesForTests();
});

test('Phase 9.1 (12): Recovery clears only app-shell/font caches and never clears private storage or non-shell caches', async () => {
  const h = createHarness({
    sessionInitial: {
      [SW_RELOAD_GUARD_KEY]: '1',
      sb_auth_marker: 'preserve-me',
    },
    cacheNames: [
      'workbox-precache-v2-old',
      'google-fonts-cache',
      'gstatic-fonts-cache',
      'user-private-non-shell',
    ],
  });

  await h.controller.recoverStaleShell();

  assert.deepEqual(
    h.caches.deleted.sort(),
    ['google-fonts-cache', 'gstatic-fonts-cache', 'workbox-precache-v2-old'].sort()
  );
  assert.equal(h.caches.store.has('user-private-non-shell'), true);
  assert.equal(h.sessionStorage.getItem(SW_RELOAD_GUARD_KEY), null);
  assert.equal(h.sessionStorage.getItem('sb_auth_marker'), 'preserve-me');
  assert.equal(h.getReloadCount(), 1);

  // Verify EN/BN copy honesty & parity for all new Phase 9.1 keys
  const en = JSON.parse(fs.readFileSync('src/i18n/en.json', 'utf8')) as {
    pwa: Record<string, string>;
  };
  const bn = JSON.parse(fs.readFileSync('src/i18n/bn.json', 'utf8')) as {
    pwa: Record<string, string>;
  };
  const requiredKeys = [
    'registrationFailedTitle',
    'registrationFailedDesc',
    'retryRegistrationBtn',
    'retryingRegistrationBtn',
    'dismissBtn',
    'offlineReadyTitle',
    'offlineReadyDesc',
  ];
  for (const key of requiredKeys) {
    assert.ok(en.pwa[key]?.trim().length > 0, `Missing EN key pwa.${key}`);
    assert.ok(bn.pwa[key]?.trim().length > 0, `Missing BN key pwa.${key}`);
  }
  assert.ok(en.pwa.offlineReadyDesc.toLowerCase().includes('internet connection'));
  assert.ok(bn.pwa.offlineReadyDesc.includes('ইন্টারনেট সংযোগ'));
});
