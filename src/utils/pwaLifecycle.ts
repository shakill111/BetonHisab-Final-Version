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
