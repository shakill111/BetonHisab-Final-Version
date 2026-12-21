import type { Company, LanguagePref, WorkerProfile } from '../types/rmg';
import {
  buildSupabaseProfilePayload,
  extractProfileMeta,
  normalizeGender,
} from './profileHydrationHelpers';
import type { ProfileSaveResult } from './profileValidation';

export type CompanyPersistStatus =
  | 'synced'
  | 'local_only'
  | 'cloud_failed'
  | 'session_changed';

export interface CompanyPersistResult {
  company: Company;
  ok: boolean;
  status: CompanyPersistStatus;
  dbSynced: boolean;
  savedLocally: boolean;
  errorMessage?: string;
}

export interface BranchPersistResult {
  ok: boolean;
  status: CompanyPersistStatus;
  dbSynced: boolean;
  savedLocally: boolean;
  errorMessage?: string;
}

export interface ProfileWriteExecutionContext {
  userId: string;
  seq: number;
  epoch: number;
  /** True only if this user is still active, epoch is unchanged, and no newer write was queued for this user. */
  isStillCurrent: () => boolean;
  /** True only if this user is still active and epoch is unchanged (not signed out or switched). */
  isSessionValid: () => boolean;
}

export interface ProfileWriteCoordinator {
  enqueue: (params: {
    userId: string;
    isUserActive: (userId: string) => boolean;
    execute: (ctx: ProfileWriteExecutionContext) => Promise<ProfileSaveResult>;
  }) => Promise<ProfileSaveResult>;
  invalidateUser: (userId: string) => void;
  invalidateAll: () => void;
  getLatestSeq: (userId: string) => number;
  hasInFlight: (userId: string) => boolean;
}

export function createProfileWriteCoordinator(): ProfileWriteCoordinator {
  let globalSeq = 0;
  const latestSeqByUser = new Map<string, number>();
  const epochByUser = new Map<string, number>();
  const tailByUser = new Map<string, Promise<void>>();
  const activeCountByUser = new Map<string, number>();

  const getEpoch = (userId: string): number => epochByUser.get(userId) ?? 0;

  const invalidateUser = (userId: string) => {
    if (!userId) return;
    epochByUser.set(userId, getEpoch(userId) + 1);
  };

  const invalidateAll = () => {
    const keys = new Set<string>([
      ...epochByUser.keys(),
      ...latestSeqByUser.keys(),
      ...tailByUser.keys(),
    ]);
    for (const uid of keys) {
      epochByUser.set(uid, getEpoch(uid) + 1);
    }
  };

  const getLatestSeq = (userId: string): number => latestSeqByUser.get(userId) ?? 0;
  const hasInFlight = (userId: string): boolean => (activeCountByUser.get(userId) ?? 0) > 0;

  const enqueue = (params: {
    userId: string;
    isUserActive: (userId: string) => boolean;
    execute: (ctx: ProfileWriteExecutionContext) => Promise<ProfileSaveResult>;
  }): Promise<ProfileSaveResult> => {
    const { userId, isUserActive, execute } = params;
    const seq = ++globalSeq;
    const epoch = getEpoch(userId);
    latestSeqByUser.set(userId, seq);

    const isSessionValid = () => isUserActive(userId) && getEpoch(userId) === epoch;
    const isStillCurrent = () => isSessionValid() && latestSeqByUser.get(userId) === seq;

    const prevTail = tailByUser.get(userId) ?? Promise.resolve();
    activeCountByUser.set(userId, (activeCountByUser.get(userId) ?? 0) + 1);

    const resultPromise = prevTail
      .catch(() => undefined)
      .then(async (): Promise<ProfileSaveResult> => {
        if (!isSessionValid()) {
          return {
            ok: false,
            status: 'session_changed',
            dbSynced: false,
            savedLocally: false,
            sessionChanged: true,
            errorMessage: 'Session changed before profile sync started',
          };
        }

        if (latestSeqByUser.get(userId) !== seq) {
          return {
            ok: false,
            status: 'superseded',
            dbSynced: false,
            savedLocally: true,
            superseded: true,
          };
        }

        try {
          const outcome = await execute({
            userId,
            seq,
            epoch,
            isStillCurrent,
            isSessionValid,
          });

          if (!isSessionValid()) {
            return {
              ok: false,
              status: 'session_changed',
              dbSynced: false,
              savedLocally: false,
              sessionChanged: true,
              errorMessage: 'Session changed before profile sync completed',
            };
          }

          if (latestSeqByUser.get(userId) !== seq) {
            return {
              ok: false,
              status: 'superseded',
              dbSynced: false,
              savedLocally: true,
              superseded: true,
            };
          }

          return outcome;
        } catch (err) {
          if (!isSessionValid()) {
            return {
              ok: false,
              status: 'session_changed',
              dbSynced: false,
              savedLocally: false,
              sessionChanged: true,
              errorMessage: 'Session changed before profile sync completed',
            };
          }
          if (latestSeqByUser.get(userId) !== seq) {
            return {
              ok: false,
              status: 'superseded',
              dbSynced: false,
              savedLocally: true,
              superseded: true,
            };
          }
          return {
            ok: false,
            status: 'cloud_failed',
            dbSynced: false,
            savedLocally: true,
            errorMessage: err instanceof Error ? err.message : 'Cloud sync failed',
          };
        }
      });

    const settledTail = resultPromise.then(
      () => undefined,
      () => undefined
    );
    tailByUser.set(userId, settledTail);

    settledTail.finally(() => {
      const remaining = Math.max(0, (activeCountByUser.get(userId) ?? 1) - 1);
      if (remaining === 0) {
        activeCountByUser.delete(userId);
      } else {
        activeCountByUser.set(userId, remaining);
      }
      if (tailByUser.get(userId) === settledTail) {
        tailByUser.delete(userId);
      }
    });

    return resultPromise;
  };

  return {
    enqueue,
    invalidateUser,
    invalidateAll,
    getLatestSeq,
    hasInFlight,
  };
}

export interface ProfilePersistenceError {
  message: string;
}

export interface ProfilePersistenceClient {
  getSessionUser: () => Promise<{ id: string; email?: string | null } | null>;
  upsertUser: (payload: {
    id: string;
    email: string;
    role: 'worker';
    language_pref: LanguagePref;
  }) => Promise<{ error: ProfilePersistenceError | null }>;
  upsertProfile: (
    payload: Record<string, unknown>
  ) => Promise<{ error: ProfilePersistenceError | null }>;
  updateAuthMetadata: (data: {
    gender: '' | 'male' | 'female';
    sm_profile_meta: ReturnType<typeof extractProfileMeta>;
  }) => Promise<{ error: ProfilePersistenceError | null }>;
}

/**
 * Shared gated Supabase persistence executor used by BOTH `updateProfile()` and `completeOnboarding()`.
 * Runs inside the per-user serialized `ProfileWriteCoordinator` so older writes can never execute out of order,
 * and re-verifies session & latest-sequence gates before every side-effecting call.
 */
export async function persistProfileSnapshotToSupabase(params: {
  client: ProfilePersistenceClient;
  userId: string;
  fallbackEmail: string;
  languagePref: LanguagePref;
  profile: WorkerProfile;
  ctx: ProfileWriteExecutionContext;
  onDbSynced?: () => void;
  onFailure?: () => void;
}): Promise<ProfileSaveResult> {
  const { client, userId, fallbackEmail, languagePref, profile, ctx, onDbSynced, onFailure } =
    params;

  if (!ctx.isSessionValid()) {
    return {
      ok: false,
      status: 'session_changed',
      dbSynced: false,
      savedLocally: false,
      sessionChanged: true,
      errorMessage: 'Session changed before profile sync completed',
    };
  }

  const activeSessionUser = await client.getSessionUser();
  if (!ctx.isSessionValid() || !activeSessionUser || activeSessionUser.id !== userId) {
    return {
      ok: false,
      status: 'session_changed',
      dbSynced: false,
      savedLocally: false,
      sessionChanged: true,
      errorMessage: 'Session changed before profile sync completed',
    };
  }

  if (!ctx.isStillCurrent()) {
    return {
      ok: false,
      status: 'superseded',
      dbSynced: false,
      savedLocally: true,
      superseded: true,
    };
  }

  const { error: usersErr } = await client.upsertUser({
    id: userId,
    email: activeSessionUser.email ?? fallbackEmail,
    role: 'worker',
    language_pref: languagePref,
  });

  if (!ctx.isSessionValid()) {
    return {
      ok: false,
      status: 'session_changed',
      dbSynced: false,
      savedLocally: false,
      sessionChanged: true,
    };
  }
  if (!ctx.isStillCurrent()) {
    return {
      ok: false,
      status: 'superseded',
      dbSynced: false,
      savedLocally: true,
      superseded: true,
    };
  }

  const profilePayload = buildSupabaseProfilePayload(profile);
  let { error: profileError } = await client.upsertProfile(profilePayload);

  if (!ctx.isSessionValid()) {
    return {
      ok: false,
      status: 'session_changed',
      dbSynced: false,
      savedLocally: false,
      sessionChanged: true,
    };
  }
  if (!ctx.isStillCurrent()) {
    return {
      ok: false,
      status: 'superseded',
      dbSynced: false,
      savedLocally: true,
      superseded: true,
    };
  }

  if (
    profileError &&
    /gender/i.test(profileError.message) &&
    /column|schema cache/i.test(profileError.message)
  ) {
    const { gender: _ignoredGender, ...fallbackPayload } = profilePayload;
    ({ error: profileError } = await client.upsertProfile(fallbackPayload));
    if (!ctx.isSessionValid()) {
      return {
        ok: false,
        status: 'session_changed',
        dbSynced: false,
        savedLocally: false,
        sessionChanged: true,
      };
    }
    if (!ctx.isStillCurrent()) {
      return {
        ok: false,
        status: 'superseded',
        dbSynced: false,
        savedLocally: true,
        superseded: true,
      };
    }
  }

  const dbSynced = !profileError && !usersErr;
  if (dbSynced && ctx.isStillCurrent()) {
    onDbSynced?.();
  }

  let metaErr: ProfilePersistenceError | null = null;
  if (ctx.isStillCurrent()) {
    const res = await client.updateAuthMetadata({
      gender: normalizeGender(profile.gender),
      sm_profile_meta: extractProfileMeta(profile, true, { dbSynced }),
    });
    metaErr = res.error;
  }

  if (!ctx.isSessionValid()) {
    return {
      ok: false,
      status: 'session_changed',
      dbSynced: false,
      savedLocally: false,
      sessionChanged: true,
    };
  }

  if (!ctx.isStillCurrent()) {
    return {
      ok: false,
      status: 'superseded',
      dbSynced: false,
      savedLocally: true,
      superseded: true,
    };
  }

  if (profileError || usersErr || metaErr) {
    onFailure?.();
    return {
      ok: false,
      status: 'cloud_failed',
      dbSynced,
      savedLocally: true,
      errorMessage:
        profileError?.message ?? usersErr?.message ?? metaErr?.message ?? 'Cloud sync failed',
    };
  }

  return {
    ok: true,
    status: 'synced',
    dbSynced: true,
    savedLocally: true,
  };
}
