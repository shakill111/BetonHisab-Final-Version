import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  isLikelyNetworkError,
  readOfflineSyncQueue,
  recordOfflineSyncOpFailure,
  removeOfflineSyncOp,
  type OfflineSyncOp,
} from '../utils/offlineSyncQueue';
import {
  recordCloudFailure,
  recordCloudSuccess,
  selectOwnerScopedReplayQueue,
} from '../utils/pwaLifecycle';

export interface OfflineSyncReplayResult {
  processed: number;
  synced: number;
  failed: number;
  remaining: number;
  stoppedOffline: boolean;
}

let inFlightUserId: string | null = null;
const syncingListeners = new Set<(syncing: boolean) => void>();

function notifySyncing(syncing: boolean) {
  syncingListeners.forEach((fn) => fn(syncing));
}

export function subscribeOfflineSyncRunning(listener: (syncing: boolean) => void): () => void {
  syncingListeners.add(listener);
  return () => {
    syncingListeners.delete(listener);
  };
}

export function isOfflineSyncRunning(): boolean {
  return inFlightUserId !== null;
}

async function replaySingleOp(op: OfflineSyncOp): Promise<{ ok: boolean; error?: string; networkError?: boolean }> {
  if (!supabase) return { ok: false, error: 'Supabase not configured', networkError: true };

  try {
    if (op.type === 'upsert_attendance') {
      const { error } = await supabase
        .from('attendance')
        .upsert(op.payload as Record<string, unknown>, { onConflict: 'user_id,date' });
      if (error) {
        return { ok: false, error: error.message, networkError: isLikelyNetworkError(error) };
      }
      return { ok: true };
    }

    if (op.type === 'delete_overtime') {
      const date = String(op.payload.date ?? '');
      if (!date) return { ok: true };
      const { error } = await supabase
        .from('overtime')
        .delete()
        .eq('user_id', op.userId)
        .eq('date', date);
      if (error) {
        return { ok: false, error: error.message, networkError: isLikelyNetworkError(error) };
      }
      return { ok: true };
    }

    if (op.type === 'upsert_overtime') {
      const { error } = await supabase
        .from('overtime')
        .upsert(op.payload as Record<string, unknown>, { onConflict: 'user_id,date' });
      if (error) {
        return { ok: false, error: error.message, networkError: isLikelyNetworkError(error) };
      }
      return { ok: true };
    }

    if (op.type === 'delete_day_log') {
      const date = String(op.payload.date ?? '');
      if (!date) return { ok: true };
      const [attRes, otRes] = await Promise.all([
        supabase.from('attendance').delete().eq('user_id', op.userId).eq('date', date),
        supabase.from('overtime').delete().eq('user_id', op.userId).eq('date', date),
      ]);
      const err = attRes.error || otRes.error;
      if (err) {
        return { ok: false, error: err.message, networkError: isLikelyNetworkError(err) };
      }
      return { ok: true };
    }

    if (op.type === 'upsert_payslip') {
      const { error } = await supabase
        .from('pay_slips')
        .upsert(op.payload as Record<string, unknown>, { onConflict: 'user_id,month_year' });
      if (error) {
        return { ok: false, error: error.message, networkError: isLikelyNetworkError(error) };
      }
      return { ok: true };
    }

    if (op.type === 'upsert_workplace_version') {
      const rows = Array.isArray(op.payload.rows)
        ? (op.payload.rows as Record<string, unknown>[]).filter(
            (r) => r && r.user_id === op.userId
          )
        : op.payload.user_id === op.userId
          ? [op.payload as Record<string, unknown>]
          : [];
      if (rows.length === 0) return { ok: true };
      const { error } = await supabase
        .from('workplace_settings_versions')
        .upsert(rows, { onConflict: 'user_id,client_version_id' });
      if (error) {
        return { ok: false, error: error.message, networkError: isLikelyNetworkError(error) };
      }
      return { ok: true };
    }

    if (op.type === 'delete_workplace_version') {
      const clientVersionId = String(op.payload.client_version_id ?? '');
      if (!clientVersionId) return { ok: true };
      const { error } = await supabase
        .from('workplace_settings_versions')
        .delete()
        .eq('user_id', op.userId)
        .eq('client_version_id', clientVersionId);
      if (error) {
        return { ok: false, error: error.message, networkError: isLikelyNetworkError(error) };
      }
      return { ok: true };
    }

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unexpected sync error',
      networkError: isLikelyNetworkError(err),
    };
  }
}

export async function replayOfflineSyncQueue(
  activeUserId: string | null | undefined
): Promise<OfflineSyncReplayResult> {
  if (!activeUserId || !isSupabaseConfigured || !supabase) {
    return { processed: 0, synced: 0, failed: 0, remaining: 0, stoppedOffline: false };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const current = readOfflineSyncQueue(activeUserId);
    return {
      processed: 0,
      synced: 0,
      failed: 0,
      remaining: current.length,
      stoppedOffline: true,
    };
  }
  if (inFlightUserId) {
    const current = readOfflineSyncQueue(activeUserId);
    return {
      processed: 0,
      synced: 0,
      failed: 0,
      remaining: current.length,
      stoppedOffline: false,
    };
  }

  const rawQueue = readOfflineSyncQueue(activeUserId);
  const ops = selectOwnerScopedReplayQueue(rawQueue, activeUserId);
  if (ops.length === 0) {
    return { processed: 0, synced: 0, failed: 0, remaining: 0, stoppedOffline: false };
  }

  // Verify live session matches activeUserId before replaying any writes
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const sessionUid = sessionData?.session?.user?.id;
    if (!sessionUid || sessionUid !== activeUserId) {
      return {
        processed: 0,
        synced: 0,
        failed: 0,
        remaining: ops.length,
        stoppedOffline: false,
      };
    }
  } catch {
    return {
      processed: 0,
      synced: 0,
      failed: 0,
      remaining: ops.length,
      stoppedOffline: true,
    };
  }

  inFlightUserId = activeUserId;
  notifySyncing(true);

  let processed = 0;
  let synced = 0;
  let failed = 0;
  let stoppedOffline = false;

  try {
    for (const op of ops) {
      processed += 1;
      const res = await replaySingleOp(op);
      if (res.ok) {
        recordCloudSuccess();
        removeOfflineSyncOp(activeUserId, op.id);
        synced += 1;
      } else {
        recordOfflineSyncOpFailure(activeUserId, op.id, res.error || 'Sync failed');
        failed += 1;
        if (res.networkError) {
          recordCloudFailure();
          stoppedOffline = true;
          break;
        }
      }
    }
  } finally {
    inFlightUserId = null;
    notifySyncing(false);
  }

  return {
    processed,
    synced,
    failed,
    remaining: readOfflineSyncQueue(activeUserId).length,
    stoppedOffline,
  };
}
