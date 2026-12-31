/**
 * Pure, deterministic PWA reliability helpers for BetonHisab (Phase 9).
 * All functions are side-effect-safe and testable in Node without a real browser.
 */

export type ConnectionState = 'online' | 'degraded' | 'offline';

export type OfflineAccessState =
  | 'online_authenticated'
  | 'offline_with_cache'
  | 'offline_no_session'
  | 'session_expired'
  | 'online_cloud_error'
  | 'hydration_error';

export const SW_RELOAD_GUARD_KEY = 'betonhisab_sw_reload_guard_v1';
export const SW_UPDATE_CHECK_INTERVAL_MS = 60_000;
export const SW_UPDATE_CHECK_MIN_GAP_MS = 5_000;
export const SHELL_CACHE_PREFIXES = [
  'workbox-precache',
  'google-fonts-cache',
  'gstatic-fonts-cache',
] as const;

export function isPrivateSupabaseUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      /^[^/]+\.supabase\.(co|in)$/i.test(parsed.hostname) ||
      /\/(rest|auth|storage|realtime)\/v1\//i.test(parsed.pathname)
    );
  } catch {
    return false;
  }
}

export function evaluateConnectionState(input: {
  browserOnline: boolean;
  supabaseUnreachable: boolean;
}): ConnectionState {
  if (!input.browserOnline) return 'offline';
  if (input.supabaseUnreachable) return 'degraded';
  return 'online';
}

export function resolveOfflineAccessState(input: {
  browserOnline: boolean;
  hasVerifiedSession: boolean;
  hasScopedCache: boolean;
  sessionExpired: boolean;
  cloudFailed: boolean;
  hydrationFailed?: boolean;
}): OfflineAccessState {
  if (input.hydrationFailed) return 'hydration_error';
  if (input.sessionExpired) return 'session_expired';
  if (!input.browserOnline) {
    return input.hasVerifiedSession && input.hasScopedCache
      ? 'offline_with_cache'
      : 'offline_no_session';
  }
  if (input.cloudFailed) return 'online_cloud_error';
  return input.hasVerifiedSession ? 'online_authenticated' : 'offline_no_session';
}

/**
 * Honest offline mutation policy: cloud-backed authenticated records require a live
 * connection to Supabase unless a dedicated, owner-scoped, idempotent offline queue exists.
 * Never falsely claim an offline write was saved to the cloud.
 */
export function evaluateOfflineMutationPolicy(input: {
  isCloudUser: boolean;
  browserOnline: boolean;
}): { allowed: boolean; mode: 'cloud_live' | 'local_demo' | 'blocked_offline' } {
  if (!input.isCloudUser) {
    return { allowed: true, mode: 'local_demo' };
  }
  if (!input.browserOnline) {
    return { allowed: false, mode: 'blocked_offline' };
  }
  return { allowed: true, mode: 'cloud_live' };
}

export function isIOSDevice(userAgent: string, maxTouchPoints = 0): boolean {
  const ua = userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return true;
  // iPadOS 13+ can report a Macintosh UA while exposing touch points
  return ua.includes('macintosh') && maxTouchPoints > 1;
}

export function isStandaloneDisplayMode(input: {
  appInstalledFlag?: boolean;
  matchMediaStandalone?: boolean;
  navigatorStandalone?: boolean;
}): boolean {
  return Boolean(
    input.appInstalledFlag || input.matchMediaStandalone || input.navigatorStandalone
  );
}

export function shouldAutoReloadForUpdate(input: {
  hasUnsavedChanges: boolean;
  isSubmitting: boolean;
  alreadyReloadedForBuild: boolean;
}): boolean {
  if (input.alreadyReloadedForBuild) return false;
  if (input.hasUnsavedChanges || input.isSubmitting) return false;
  return true;
}

export function isChunkLoadError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === 'string'
        ? error
        : '';
  return /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed/i.test(
    message
  );
}

/**
 * Retries transient dynamic `import()` failures (e.g., brief network drop or
 * dev-server restart) with short progressive backoff. Non-chunk errors are
 * rethrown immediately without retrying.
 */
export async function retryDynamicImport<T>(
  importer: () => Promise<T>,
  options?: { retries?: number; delayMs?: number }
): Promise<T> {
  const maxRetries = Math.max(0, options?.retries ?? 2);
  const baseDelayMs = Math.max(0, options?.delayMs ?? 350);

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      return await importer();
    } catch (error) {
      lastError = error;
      if (attempt >= maxRetries || !isChunkLoadError(error)) {
        throw error;
      }
      if (baseDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, baseDelayMs * (attempt + 1)));
      }
    }
  }
  throw lastError;
}

export function isShellCacheName(cacheName: string): boolean {
  return SHELL_CACHE_PREFIXES.some((prefix) => cacheName.startsWith(prefix));
}

export interface CacheStorageLike {
  keys: () => Promise<string[]>;
  delete: (cacheName: string) => Promise<boolean>;
}

/**
 * Deletes ONLY obsolete or explicitly targeted app-shell caches.
 * Never touches `localStorage`, `sessionStorage`, IndexedDB, or non-shell caches.
 */
export async function clearObsoleteShellCaches(
  cacheStorage: CacheStorageLike | null | undefined,
  options?: { keepNames?: ReadonlySet<string>; deleteAllShellCaches?: boolean }
): Promise<string[]> {
  if (!cacheStorage) return [];
  const deleted: string[] = [];
  let names: string[] = [];
  try {
    names = await cacheStorage.keys();
  } catch {
    return [];
  }
  const keep = options?.keepNames;
  for (const name of names) {
    if (!isShellCacheName(name)) continue;
    if (!options?.deleteAllShellCaches && keep?.has(name)) continue;
    try {
      const ok = await cacheStorage.delete(name);
      if (ok) deleted.push(name);
    } catch {
      // Ignore individual cache deletion errors
    }
  }
  return deleted;
}

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export function safelyReadStorage(
  storage: StorageLike | null | undefined,
  key: string
): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

export function safelyWriteStorage(
  storage: StorageLike | null | undefined,
  key: string,
  value: string
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function safelyRemoveStorage(
  storage: StorageLike | null | undefined,
  key: string
): boolean {
  if (!storage) return false;
  try {
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Lightweight real-request network health bus
// ---------------------------------------------------------------------------
interface NetworkHealthSnapshot {
  supabaseUnreachable: boolean;
  lastFailureAt: number | null;
}

let networkHealth: NetworkHealthSnapshot = {
  supabaseUnreachable: false,
  lastFailureAt: null,
};
const networkSubscribers = new Set<() => void>();

function notifyNetworkSubscribers() {
  networkSubscribers.forEach((fn) => fn());
}

export function recordCloudFailure(nowMs = Date.now()): void {
  if (networkHealth.supabaseUnreachable && networkHealth.lastFailureAt !== null) {
    networkHealth = { supabaseUnreachable: true, lastFailureAt: nowMs };
    return;
  }
  networkHealth = { supabaseUnreachable: true, lastFailureAt: nowMs };
  notifyNetworkSubscribers();
}

export function recordCloudSuccess(): void {
  if (!networkHealth.supabaseUnreachable && networkHealth.lastFailureAt === null) {
    return;
  }
  networkHealth = { supabaseUnreachable: false, lastFailureAt: null };
  notifyNetworkSubscribers();
}

export function getNetworkHealthSnapshot(): NetworkHealthSnapshot {
  return networkHealth;
}

export function subscribeNetworkHealth(listener: () => void): () => void {
  networkSubscribers.add(listener);
  return () => {
    networkSubscribers.delete(listener);
  };
}

// ---------------------------------------------------------------------------
// Lightweight active-form / unsaved-input bus (protects against SW reloads)
// ---------------------------------------------------------------------------
const activeDirtyScopes = new Set<string>();
const unsavedSubscribers = new Set<() => void>();

function notifyUnsavedSubscribers() {
  unsavedSubscribers.forEach((fn) => fn());
}

export function setUnsavedWorkFlag(scopeId: string, isDirty: boolean): void {
  const had = activeDirtyScopes.has(scopeId);
  if (isDirty && !had) {
    activeDirtyScopes.add(scopeId);
    notifyUnsavedSubscribers();
  } else if (!isDirty && had) {
    activeDirtyScopes.delete(scopeId);
    notifyUnsavedSubscribers();
  }
}

export function hasAnyUnsavedWork(): boolean {
  return activeDirtyScopes.size > 0;
}

export function subscribeUnsavedWork(listener: () => void): () => void {
  unsavedSubscribers.add(listener);
  return () => {
    unsavedSubscribers.delete(listener);
  };
}

export function resetPwaBusesForTests(): void {
  networkHealth = { supabaseUnreachable: false, lastFailureAt: null };
  activeDirtyScopes.clear();
  notifyNetworkSubscribers();
  notifyUnsavedSubscribers();
}

// ---------------------------------------------------------------------------
// Optional owner-scoped offline sync guard helpers (defense-in-depth contract)
// ---------------------------------------------------------------------------
export interface ScopedPendingOp {
  id: string;
  userId: string;
  dedupeKey: string;
  createdAt: number;
}

/**
 * Filters pending operations strictly to the currently authenticated owner and deduplicates
 * by `dedupeKey`, preserving chronological order. Never replays another account's ops.
 */
export function selectOwnerScopedReplayQueue<T extends ScopedPendingOp>(
  queue: ReadonlyArray<T>,
  activeUserId: string | null | undefined
): T[] {
  if (!activeUserId) return [];
  const seen = new Set<string>();
  const sorted = [...queue]
    .filter((item) => item.userId === activeUserId)
    .sort((a, b) => a.createdAt - b.createdAt);
  const result: T[] = [];
  for (const op of sorted) {
    if (seen.has(op.dedupeKey)) continue;
    seen.add(op.dedupeKey);
    result.push(op);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Service Worker registration & update lifecycle controller (Phase 9.1)
// ---------------------------------------------------------------------------
export type SWRegistrationStatus =
  | 'idle'
  | 'unsupported'
  | 'registering'
  | 'registered'
  | 'failed';

export type ActivePWANotice =
  | 'update_failed'
  | 'update_available'
  | 'registration_failed'
  | 'offline_ready'
  | null;

export interface SWLifecycleState {
  registrationStatus: SWRegistrationStatus;
  registrationFailed: boolean;
  isRegistering: boolean;
  registrationFailureDismissed: boolean;
  needRefresh: boolean;
  updateAvailable: boolean;
  offlineReady: boolean;
  updating: boolean;
  updateFailed: boolean;
}

export const INITIAL_SW_LIFECYCLE_STATE: SWLifecycleState = {
  registrationStatus: 'idle',
  registrationFailed: false,
  isRegistering: false,
  registrationFailureDismissed: false,
  needRefresh: false,
  updateAvailable: false,
  offlineReady: false,
  updating: false,
  updateFailed: false,
};

/**
 * Resolves the single highest-priority notice to display so multiple states
 * never overlap or produce contradictory UI.
 */
export function resolveActivePWANotice(state: SWLifecycleState): ActivePWANotice {
  if (state.updateFailed) return 'update_failed';
  if (state.needRefresh) return 'update_available';
  if (state.registrationFailed && !state.registrationFailureDismissed) {
    return 'registration_failed';
  }
  if (state.offlineReady) return 'offline_ready';
  return null;
}

export interface SWRegisterCallbacks {
  immediate: boolean;
  onNeedRefresh: () => void;
  onNeedReload: () => void;
  onOfflineReady: () => void;
  onRegisteredSW: (swUrl: string, registration: unknown) => void;
  onRegisterError: (error: unknown) => void;
}

export type SWRegisterFn = (
  options: SWRegisterCallbacks
) => (reloadPage?: boolean) => Promise<void>;

export type SWRegistrationActionResult =
  | 'started'
  | 'skipped_dev'
  | 'unsupported'
  | 'already_active'
  | 'already_registered'
  | 'in_progress';

export interface SWLifecycleControllerOptions {
  registerSW: SWRegisterFn;
  isProd: () => boolean;
  isSupported: () => boolean;
  getSessionStorage: () => StorageLike | null | undefined;
  getCaches: () => CacheStorageLike | null | undefined;
  reloadPage: () => void;
  hasUnsavedWork?: () => boolean;
  onRegistered?: (registration: unknown) => void;
}

export interface SWLifecycleController {
  getState: () => SWLifecycleState;
  subscribe: (listener: () => void) => () => void;
  init: () => SWRegistrationActionResult;
  retryRegistration: () => SWRegistrationActionResult;
  applyUpdate: (force?: boolean) => Promise<boolean>;
  dismissUpdate: () => void;
  reopenUpdatePrompt: () => void;
  dismissOfflineReady: () => void;
  dismissRegistrationFailure: () => void;
  recoverStaleShell: () => Promise<void>;
}

/**
 * Creates a deterministic Service Worker lifecycle state machine.
 * - Prevents duplicate registrations after success or while an attempt is in flight.
 * - Distinguishes unsupported browsers from genuine registration failures.
 * - Allows safe retry after synchronous or asynchronous registration failure.
 * - Guards stale callbacks from superseded attempts using attempt IDs.
 * - Keeps update, registration failure, and offline-ready states independent.
 */
export function createSWLifecycleController(
  options: SWLifecycleControllerOptions
): SWLifecycleController {
  let state: SWLifecycleState = { ...INITIAL_SW_LIFECYCLE_STATE };
  let activeAttemptId = 0;
  let updateSWFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
  let allowReloadForAttempt = true;
  const subscribers = new Set<() => void>();

  const setState = (patch: Partial<SWLifecycleState>) => {
    state = { ...state, ...patch };
    subscribers.forEach((fn) => fn());
  };

  const markRegistrationFailed = (attemptId: number) => {
    if (attemptId !== activeAttemptId) return;
    updateSWFn = null;
    setState({
      registrationStatus: 'failed',
      registrationFailed: true,
      isRegistering: false,
      registrationFailureDismissed: false,
      updateAvailable: false,
    });
  };

  const startRegistration = (isRetry: boolean): SWRegistrationActionResult => {
    const attemptId = ++activeAttemptId;
    updateSWFn = null;
    allowReloadForAttempt = true;

    if (!isRetry) {
      // Clear prior reload-loop guard after successful boot of a new build.
      safelyRemoveStorage(options.getSessionStorage(), SW_RELOAD_GUARD_KEY);
    }

    setState({
      registrationStatus: 'registering',
      isRegistering: true,
      registrationFailed: isRetry ? true : false,
      registrationFailureDismissed: false,
    });

    try {
      const updateFn = options.registerSW({
        immediate: isRetry,
        onNeedRefresh() {
          if (attemptId !== activeAttemptId) return;
          setState({ needRefresh: true, updateAvailable: true, updateFailed: false });
        },
        onNeedReload() {
          if (attemptId !== activeAttemptId) return;
          if (!allowReloadForAttempt) return;
          options.reloadPage();
        },
        onOfflineReady() {
          if (attemptId !== activeAttemptId) return;
          setState({ offlineReady: true });
        },
        onRegisteredSW(_swUrl, registration) {
          if (attemptId !== activeAttemptId) return;
          if (!registration) {
            markRegistrationFailed(attemptId);
            return;
          }
          setState({
            registrationStatus: 'registered',
            registrationFailed: false,
            isRegistering: false,
            registrationFailureDismissed: false,
          });
          options.onRegistered?.(registration);
        },
        onRegisterError() {
          markRegistrationFailed(attemptId);
        },
      });

      if (attemptId === activeAttemptId && state.registrationStatus !== 'failed') {
        updateSWFn = updateFn;
      }
    } catch {
      markRegistrationFailed(attemptId);
    }

    return 'started';
  };

  const init = (): SWRegistrationActionResult => {
    if (!options.isProd()) return 'skipped_dev';
    if (!options.isSupported()) {
      if (state.registrationStatus !== 'unsupported') {
        setState({
          registrationStatus: 'unsupported',
          registrationFailed: false,
          isRegistering: false,
        });
      }
      return 'unsupported';
    }
    if (state.registrationStatus === 'registered') return 'already_registered';
    if (state.registrationStatus !== 'idle') return 'already_active';
    return startRegistration(false);
  };

  const retryRegistration = (): SWRegistrationActionResult => {
    if (!options.isProd()) return 'skipped_dev';
    if (!options.isSupported()) {
      if (state.registrationStatus !== 'unsupported') {
        setState({
          registrationStatus: 'unsupported',
          registrationFailed: false,
          isRegistering: false,
        });
      }
      return 'unsupported';
    }
    if (state.isRegistering || state.registrationStatus === 'registering') {
      return 'in_progress';
    }
    if (state.registrationStatus === 'registered') {
      return 'already_registered';
    }
    if (state.registrationStatus === 'unsupported') {
      return 'unsupported';
    }
    const isRetry = state.registrationStatus === 'failed';
    return startRegistration(isRetry);
  };

  const applyUpdate = async (force = false): Promise<boolean> => {
    if (!updateSWFn) return false;
    const checkUnsaved = options.hasUnsavedWork ?? hasAnyUnsavedWork;
    if (!force && checkUnsaved()) {
      return false;
    }
    setState({ updating: true, updateFailed: false });
    try {
      const storage = options.getSessionStorage();
      const alreadyReloaded = safelyReadStorage(storage, SW_RELOAD_GUARD_KEY) === '1';
      allowReloadForAttempt = !alreadyReloaded;
      safelyWriteStorage(storage, SW_RELOAD_GUARD_KEY, '1');
      await updateSWFn(!alreadyReloaded);
      setState({ needRefresh: false, updateAvailable: false, updating: false });
      return true;
    } catch {
      allowReloadForAttempt = false;
      setState({ updating: false, updateFailed: true });
      return false;
    }
  };

  const dismissUpdate = () => {
    setState({ needRefresh: false, updateFailed: false });
  };

  const reopenUpdatePrompt = () => {
    if (!state.updateAvailable) return;
    setState({ needRefresh: true, updateFailed: false });
  };

  const dismissOfflineReady = () => {
    setState({ offlineReady: false });
  };

  const dismissRegistrationFailure = () => {
    setState({ registrationFailureDismissed: true });
  };

  const recoverStaleShell = async () => {
    await clearObsoleteShellCaches(options.getCaches(), { deleteAllShellCaches: true });
    safelyRemoveStorage(options.getSessionStorage(), SW_RELOAD_GUARD_KEY);
    options.reloadPage();
  };

  return {
    getState: () => state,
    subscribe: (listener) => {
      subscribers.add(listener);
      return () => {
        subscribers.delete(listener);
      };
    },
    init,
    retryRegistration,
    applyUpdate,
    dismissUpdate,
    reopenUpdatePrompt,
    dismissOfflineReady,
    dismissRegistrationFailure,
    recoverStaleShell,
  };
}
