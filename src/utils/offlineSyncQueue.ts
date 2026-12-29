import {
  safelyReadStorage,
  safelyRemoveStorage,
  safelyWriteStorage,
  selectOwnerScopedReplayQueue,
  type ScopedPendingOp,
  type StorageLike,
} from './pwaLifecycle';

export const OFFLINE_SYNC_QUEUE_KEY_PREFIX = 'betonhisab_offline_sync_queue_v1:';
export const OFFLINE_SYNC_UPDATED_EVENT = 'betonhisab:offline-sync-updated';

export type OfflineSyncOpType =
  | 'upsert_attendance'
  | 'upsert_overtime'
  | 'delete_overtime'
  | 'delete_day_log'
  | 'upsert_payslip'
  | 'upsert_workplace_version'
  | 'delete_workplace_version';

export interface OfflineSyncOp<TPayload = Record<string, unknown>> extends ScopedPendingOp {
  type: OfflineSyncOpType;
  payload: TPayload;
  updatedAt: number;
  retries: number;
  lastError?: string;
}

export interface OfflineSyncQueueSummary {
  pendingCount: number;
  failedCount: number;
  oldestCreatedAt: number | null;
}

export function getOfflineSyncStorageKey(userId: string): string {
  return `${OFFLINE_SYNC_QUEUE_KEY_PREFIX}${userId}`;
}

export function makeOfflineOpId(prefix = 'op'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function emitOfflineSyncUpdated(userId?: string | null): void {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
  try {
    window.dispatchEvent(
      new CustomEvent(OFFLINE_SYNC_UPDATED_EVENT, {
        detail: { userId: userId ?? null, timestamp: Date.now() },
      })
    );
  } catch {
    // Ignore dispatch errors in restricted environments
  }
}

export function isLikelyNetworkError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const msg = (
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === 'object' && error !== null && 'message' in error
        ? String((error as { message?: unknown }).message ?? '')
        : String(error ?? '')
  ).toLowerCase();

  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('err_internet_disconnected') ||
    msg.includes('err_network') ||
    msg.includes('load failed') ||
    msg.includes('fetch error') ||
    msg.includes('timeout') ||
    msg.includes('offline')
  );
}

/**
 * Pure coalescing logic:
 * - Same `dedupeKey` replaces the previous payload with the latest state.
 * - `delete_day_log` for a date cancels any pending `upsert_attendance`, `upsert_overtime`,
 *   or `delete_overtime` on that same date so replay executes a single idempotent delete.
 * - `upsert_attendance` or `upsert_overtime` on a date clears a prior `delete_day_log` on that
 *   same date (Wait: keep only latest intent for that specific sub-key, removing conflicting delete).
 */
export function coalesceOfflineQueue(
  existing: ReadonlyArray<OfflineSyncOp>,
  incoming: OfflineSyncOp
): OfflineSyncOp[] {
  const dateTag =
    typeof incoming.payload?.date === 'string'
      ? incoming.payload.date
      : typeof (incoming.payload as { work_date?: unknown })?.work_date === 'string'
        ? String((incoming.payload as { work_date?: unknown }).work_date)
        : null;

  const filtered = existing.filter((item) => {
    if (item.userId !== incoming.userId) return true;
    if (item.dedupeKey === incoming.dedupeKey) return false;

    if (dateTag) {
      const itemDate =
        typeof item.payload?.date === 'string'
          ? item.payload.date
          : typeof (item.payload as { work_date?: unknown })?.work_date === 'string'
            ? String((item.payload as { work_date?: unknown }).work_date)
            : null;
      if (itemDate === dateTag) {
        if (incoming.type === 'delete_day_log') {
          return (
            item.type !== 'upsert_attendance' &&
            item.type !== 'upsert_overtime' &&
            item.type !== 'delete_overtime' &&
            item.type !== 'delete_day_log'
          );
        }
        if (
          incoming.type === 'upsert_attendance' ||
          incoming.type === 'upsert_overtime'
        ) {
          if (item.type === 'delete_day_log') return false;
          if (incoming.type === 'upsert_overtime' && item.type === 'delete_overtime') return false;
        }
        if (incoming.type === 'delete_overtime' && item.type === 'upsert_overtime') {
          return false;
        }
      }
    }

    return true;
  });

  return [...filtered, incoming].sort((a, b) => a.createdAt - b.createdAt);
}

export function readOfflineSyncQueue(
  userId: string | null | undefined,
  storage: StorageLike | null = getDefaultStorage()
): OfflineSyncOp[] {
  if (!userId || !storage) return [];
  const raw = safelyReadStorage(storage, getOfflineSyncStorageKey(userId));
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return selectOwnerScopedReplayQueue(
      parsed.filter(
        (item): item is OfflineSyncOp =>
          Boolean(
            item &&
              typeof item.id === 'string' &&
              typeof item.userId === 'string' &&
              typeof item.dedupeKey === 'string' &&
              typeof item.type === 'string' &&
              item.payload &&
              typeof item.createdAt === 'number'
          )
      ),
      userId
    );
  } catch {
    return [];
  }
}

export function writeOfflineSyncQueue(
  userId: string,
  queue: ReadonlyArray<OfflineSyncOp>,
  storage: StorageLike | null = getDefaultStorage()
): boolean {
  if (!userId || !storage) return false;
  const scoped = queue.filter((op) => op.userId === userId);
  const key = getOfflineSyncStorageKey(userId);
  const ok =
    scoped.length === 0
      ? safelyRemoveStorage(storage, key)
      : safelyWriteStorage(storage, key, JSON.stringify(scoped));
  if (ok && storage === getDefaultStorage()) {
    emitOfflineSyncUpdated(userId);
  }
  return ok;
}

export function enqueueOfflineSyncOp<TPayload extends Record<string, unknown>>(
  params: {
    userId: string;
    type: OfflineSyncOpType;
    dedupeKey: string;
    payload: TPayload;
    nowMs?: number;
  },
  storage: StorageLike | null = getDefaultStorage()
): OfflineSyncOp<TPayload>[] {
  const now = params.nowMs ?? Date.now();
  const existing = readOfflineSyncQueue(params.userId, storage);
  const incoming: OfflineSyncOp<TPayload> = {
    id: makeOfflineOpId(params.type),
    userId: params.userId,
    type: params.type,
    dedupeKey: params.dedupeKey,
    payload: params.payload,
    createdAt: now,
    updatedAt: now,
    retries: 0,
  };
  const next = coalesceOfflineQueue(existing, incoming);
  writeOfflineSyncQueue(params.userId, next, storage);
  return next as OfflineSyncOp<TPayload>[];
}

export function removeOfflineSyncOp(
  userId: string,
  opId: string,
  storage: StorageLike | null = getDefaultStorage()
): OfflineSyncOp[] {
  const existing = readOfflineSyncQueue(userId, storage);
  const next = existing.filter((op) => op.id !== opId);
  writeOfflineSyncQueue(userId, next, storage);
  return next;
}

export function recordOfflineSyncOpFailure(
  userId: string,
  opId: string,
  errorMessage: string,
  nowMs = Date.now(),
  storage: StorageLike | null = getDefaultStorage()
): OfflineSyncOp[] {
  const existing = readOfflineSyncQueue(userId, storage);
  const next = existing.map((op) =>
    op.id === opId
      ? {
          ...op,
          retries: (op.retries ?? 0) + 1,
          lastError: errorMessage.slice(0, 240),
          updatedAt: nowMs,
        }
      : op
  );
  writeOfflineSyncQueue(userId, next, storage);
  return next;
}

export function clearOfflineSyncQueue(
  userId: string,
  storage: StorageLike | null = getDefaultStorage()
): boolean {
  if (!userId || !storage) return false;
  const ok = safelyRemoveStorage(storage, getOfflineSyncStorageKey(userId));
  if (ok && storage === getDefaultStorage()) {
    emitOfflineSyncUpdated(userId);
  }
  return ok;
}

export function summarizeOfflineSyncQueue(
  queue: ReadonlyArray<OfflineSyncOp>
): OfflineSyncQueueSummary {
  if (queue.length === 0) {
    return { pendingCount: 0, failedCount: 0, oldestCreatedAt: null };
  }
  let failedCount = 0;
  let oldest = queue[0].createdAt;
  for (const op of queue) {
    if ((op.retries ?? 0) > 0) failedCount += 1;
    if (op.createdAt < oldest) oldest = op.createdAt;
  }
  return {
    pendingCount: queue.length,
    failedCount,
    oldestCreatedAt: oldest,
  };
}
