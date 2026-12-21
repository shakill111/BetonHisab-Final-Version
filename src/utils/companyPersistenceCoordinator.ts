import type { Company } from '../types/rmg';
import type {
  BranchPersistResult,
  CompanyPersistResult,
  CompanyPersistStatus,
} from './profilePersistenceQueue';
import { areNamesDuplicate, normalizeCompanyOrBranchName } from './profileValidation';

export interface CompanyWithProvenance extends Company {
  created_by?: string | null;
}

export interface CompanyBranchPersistResult extends BranchPersistResult {
  company?: Company;
}

export interface CompanyBranchUpdateResponse {
  data: { id: string } | null;
  error: { message: string } | null;
}

export interface CompanyCloudClient {
  getSessionUser: () => Promise<{ id: string } | null>;
  insertCompany: (payload: {
    name: string;
    branches: string[];
    min_wage_grade: string;
  }) => Promise<{ data: CompanyWithProvenance | null; error: { message: string } | null }>;
  updateCompanyBranches: (
    companyId: string,
    branches: string[]
  ) => Promise<CompanyBranchUpdateResponse>;
}

export interface CompanyWriteExecutionContext {
  queueKey: string;
  userId: string | null;
  epoch: number;
  isSessionValid: () => boolean;
}

interface ConfirmedCompanyRecord {
  createdBy: string | null;
  confirmedBranches: Set<string>;
}

export interface CompanyPersistenceCoordinator {
  hydrateFromCloudRows: (rows: CompanyWithProvenance[]) => void;
  markCompanySynced: (company: CompanyWithProvenance, confirmedBranches?: string[]) => void;
  isCompanyConfirmedSynced: (companyId: string) => boolean;
  isBranchConfirmedSynced: (companyId: string, branchName: string) => boolean;
  getVerifiedOwnerId: (companyId: string) => string | null | undefined;
  invalidateUser: (userId: string) => void;
  invalidateAll: () => void;
  hasInFlight: (queueKey: string) => boolean;
  runSerialized: <T>(params: {
    queueKey: string;
    userId: string | null;
    isUserActive: (userId: string | null) => boolean;
    execute: (ctx: CompanyWriteExecutionContext) => Promise<T>;
    onSessionChanged: () => T;
    onError: (err: unknown, ctx: CompanyWriteExecutionContext) => T;
  }) => Promise<T>;
}

const DEFAULT_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuidLike(value: string | null | undefined): value is string {
  return typeof value === 'string' && DEFAULT_UUID_RE.test(value);
}

export function normalizeCompanyKey(name: string): string {
  return normalizeCompanyOrBranchName(name).toLowerCase();
}

export function normalizeBranchKey(name: string): string {
  return normalizeCompanyOrBranchName(name).toLowerCase();
}

export function mergeUniqueBranches(existing: string[], additions: string[]): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  const push = (raw: string) => {
    const clean = normalizeCompanyOrBranchName(raw);
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    result.push(clean);
  };
  for (const item of existing) push(item);
  for (const item of additions) push(item);
  return result;
}

export function createCompanyPersistenceCoordinator(): CompanyPersistenceCoordinator {
  const tailByKey = new Map<string, Promise<void>>();
  const activeCountByKey = new Map<string, number>();
  const epochByUser = new Map<string, number>();
  const confirmedById = new Map<string, ConfirmedCompanyRecord>();
  let globalEpoch = 0;

  const epochKeyForUser = (userId: string | null): string => userId ?? '__anon__';
  const getEpoch = (userId: string | null): number => epochByUser.get(epochKeyForUser(userId)) ?? 0;

  const hydrateFromCloudRows = (rows: CompanyWithProvenance[]) => {
    confirmedById.clear();
    for (const row of rows) {
      if (!row?.id) continue;
      const confirmedBranches = new Set<string>();
      if (Array.isArray(row.branches)) {
        for (const b of row.branches) {
          const clean = normalizeBranchKey(b);
          if (clean) confirmedBranches.add(clean);
        }
      }
      confirmedById.set(row.id, {
        createdBy: row.created_by ?? null,
        confirmedBranches,
      });
    }
  };

  const markCompanySynced = (company: CompanyWithProvenance, confirmedBranches?: string[]) => {
    if (!company?.id) return;
    const prev = confirmedById.get(company.id);
    const branchSet = new Set<string>();
    const sourceBranches = confirmedBranches ?? company.branches ?? [];
    for (const b of sourceBranches) {
      const clean = normalizeBranchKey(b);
      if (clean) branchSet.add(clean);
    }
    confirmedById.set(company.id, {
      createdBy:
        company.created_by !== undefined ? company.created_by : prev ? prev.createdBy : null,
      confirmedBranches: branchSet,
    });
  };

  const isCompanyConfirmedSynced = (companyId: string): boolean => {
    return confirmedById.has(companyId);
  };

  const isBranchConfirmedSynced = (companyId: string, branchName: string): boolean => {
    const rec = confirmedById.get(companyId);
    if (!rec) return false;
    const key = normalizeBranchKey(branchName);
    if (!key) return false;
    return rec.confirmedBranches.has(key);
  };

  const getVerifiedOwnerId = (companyId: string): string | null | undefined => {
    const rec = confirmedById.get(companyId);
    return rec ? rec.createdBy : undefined;
  };

  const invalidateUser = (userId: string) => {
    const key = epochKeyForUser(userId);
    epochByUser.set(key, (epochByUser.get(key) ?? 0) + 1);
    globalEpoch += 1;
    confirmedById.clear();
  };

  const invalidateAll = () => {
    globalEpoch += 1;
    for (const key of epochByUser.keys()) {
      epochByUser.set(key, (epochByUser.get(key) ?? 0) + 1);
    }
    confirmedById.clear();
  };

  const hasInFlight = (queueKey: string): boolean => (activeCountByKey.get(queueKey) ?? 0) > 0;

  const runSerialized = <T>(params: {
    queueKey: string;
    userId: string | null;
    isUserActive: (userId: string | null) => boolean;
    execute: (ctx: CompanyWriteExecutionContext) => Promise<T>;
    onSessionChanged: () => T;
    onError: (err: unknown, ctx: CompanyWriteExecutionContext) => T;
  }): Promise<T> => {
    const { queueKey, userId, isUserActive, execute, onSessionChanged, onError } = params;
    const capturedUserEpoch = getEpoch(userId);
    const capturedGlobalEpoch = globalEpoch;

    const isSessionValid = () =>
      isUserActive(userId) &&
      getEpoch(userId) === capturedUserEpoch &&
      globalEpoch === capturedGlobalEpoch;

    const ctx: CompanyWriteExecutionContext = {
      queueKey,
      userId,
      epoch: capturedGlobalEpoch,
      isSessionValid,
    };

    const prevTail = tailByKey.get(queueKey) ?? Promise.resolve();
    activeCountByKey.set(queueKey, (activeCountByKey.get(queueKey) ?? 0) + 1);

    const resultPromise = prevTail
      .catch(() => undefined)
      .then(async (): Promise<T> => {
        if (!isSessionValid()) {
          return onSessionChanged();
        }
        try {
          const outcome = await execute(ctx);
          if (!isSessionValid()) {
            return onSessionChanged();
          }
          return outcome;
        } catch (err) {
          if (!isSessionValid()) {
            return onSessionChanged();
          }
          return onError(err, ctx);
        }
      });

    const settledTail = resultPromise.then(
      () => undefined,
      () => undefined
    );
    tailByKey.set(queueKey, settledTail);

    settledTail.finally(() => {
      const remaining = Math.max(0, (activeCountByKey.get(queueKey) ?? 1) - 1);
      if (remaining === 0) {
        activeCountByKey.delete(queueKey);
      } else {
        activeCountByKey.set(queueKey, remaining);
      }
      if (tailByKey.get(queueKey) === settledTail) {
        tailByKey.delete(queueKey);
      }
    });

    return resultPromise;
  };

  return {
    hydrateFromCloudRows,
    markCompanySynced,
    isCompanyConfirmedSynced,
    isBranchConfirmedSynced,
    getVerifiedOwnerId,
    invalidateUser,
    invalidateAll,
    hasInFlight,
    runSerialized,
  };
}

function makeTempCompanyId(): string {
  return `comp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Serialized per-company branch addition & retry executor.
 * - Never claims `synced` based on UUID alone; requires actual cloud confirmation.
 * - Retries previously failed branches on owned cloud companies without creating duplicates.
 * - Merges against the latest company branches inside the serialized slot to prevent lost updates.
 * - Never mutates shared/starter companies or another user's state after session change.
 */
export async function executeAddCompanyBranch(params: {
  coordinator: CompanyPersistenceCoordinator;
  companyId: string;
  branchName: string;
  initiatingUid: string | null;
  cloudClient: CompanyCloudClient | null;
  isUserActive: (userId: string | null) => boolean;
  getLatestCompany: (companyId: string) => CompanyWithProvenance | undefined;
  upsertLocalBranches: (companyId: string, branchesToMerge: string[]) => void;
  onFailure?: () => void;
}): Promise<CompanyBranchPersistResult> {
  const {
    coordinator,
    companyId,
    branchName,
    initiatingUid,
    cloudClient,
    isUserActive,
    getLatestCompany,
    upsertLocalBranches,
    onFailure,
  } = params;

  const cleanBranch = normalizeCompanyOrBranchName(branchName);
  if (!companyId || !cleanBranch) {
    return { ok: true, status: 'local_only', dbSynced: false, savedLocally: true };
  }

  let pendingMergedBranches: string[] | null = null;
  let pendingCompanySnapshot: CompanyWithProvenance | undefined;

  return coordinator.runSerialized<CompanyBranchPersistResult>({
    queueKey: `company:${companyId}`,
    userId: initiatingUid,
    isUserActive,
    onSessionChanged: () => ({
      company: pendingCompanySnapshot,
      ok: false,
      status: 'session_changed',
      dbSynced: false,
      savedLocally: false,
      errorMessage: 'Session changed before branch update completed',
    }),
    onError: (err, ctx) => {
      if (!ctx.isSessionValid()) {
        return {
          company: pendingCompanySnapshot,
          ok: false,
          status: 'session_changed',
          dbSynced: false,
          savedLocally: false,
        };
      }
      if (pendingMergedBranches) {
        upsertLocalBranches(companyId, pendingMergedBranches);
      }
      onFailure?.();
      return {
        company: pendingCompanySnapshot
          ? { ...pendingCompanySnapshot, branches: pendingMergedBranches ?? pendingCompanySnapshot.branches }
          : undefined,
        ok: false,
        status: 'cloud_failed',
        dbSynced: false,
        savedLocally: true,
        errorMessage: err instanceof Error ? err.message : 'Cloud branch save failed',
      };
    },
    execute: async (ctx) => {
      const target = getLatestCompany(companyId);
      if (!target) {
        return { ok: true, status: 'local_only', dbSynced: false, savedLocally: true };
      }

      const alreadyInLocal = target.branches.some((b) => areNamesDuplicate(b, cleanBranch));
      const mergedBranches = mergeUniqueBranches(target.branches, [cleanBranch]);
      const updatedSnapshot: CompanyWithProvenance = {
        ...target,
        branches: mergedBranches,
      };
      pendingCompanySnapshot = updatedSnapshot;
      pendingMergedBranches = mergedBranches;

      const branchAlreadyConfirmedInCloud = coordinator.isBranchConfirmedSynced(
        companyId,
        cleanBranch
      );

      if (alreadyInLocal && branchAlreadyConfirmedInCloud) {
        return {
          company: target,
          ok: true,
          status: 'synced',
          dbSynced: true,
          savedLocally: true,
        };
      }

      const verifiedOwnerId = coordinator.getVerifiedOwnerId(companyId);
      const canUpdateOwnedCloudCompany = Boolean(
        cloudClient &&
          isUuidLike(initiatingUid) &&
          isUuidLike(companyId) &&
          coordinator.isCompanyConfirmedSynced(companyId) &&
          verifiedOwnerId === initiatingUid
      );

      if (!canUpdateOwnedCloudCompany || !cloudClient) {
        if (!alreadyInLocal) {
          upsertLocalBranches(companyId, mergedBranches);
        }
        return {
          company: alreadyInLocal ? target : updatedSnapshot,
          ok: true,
          status: 'local_only',
          dbSynced: false,
          savedLocally: true,
        };
      }

      const sessionUser = await cloudClient.getSessionUser();
      if (!ctx.isSessionValid() || !sessionUser || sessionUser.id !== initiatingUid) {
        return {
          company: target,
          ok: false,
          status: 'session_changed',
          dbSynced: false,
          savedLocally: false,
          errorMessage: 'Session changed before branch update completed',
        };
      }

      const updateRes = await cloudClient.updateCompanyBranches(companyId, mergedBranches);
      if (!ctx.isSessionValid()) {
        return {
          company: target,
          ok: false,
          status: 'session_changed',
          dbSynced: false,
          savedLocally: false,
          errorMessage: 'Session changed before branch update completed',
        };
      }

      // Always keep the merged branch list locally so user input is never lost.
      upsertLocalBranches(companyId, mergedBranches);

      if (updateRes?.error) {
        onFailure?.();
        return {
          company: updatedSnapshot,
          ok: false,
          status: 'cloud_failed',
          dbSynced: false,
          savedLocally: true,
          errorMessage: updateRes.error.message,
        };
      }

      const updatedRow = updateRes?.data;
      const isConfirmedRowMatch =
        updatedRow !== null &&
        updatedRow !== undefined &&
        typeof updatedRow === 'object' &&
        !Array.isArray(updatedRow) &&
        typeof updatedRow.id === 'string' &&
        updatedRow.id === companyId;

      if (!isConfirmedRowMatch) {
        onFailure?.();
        return {
          company: updatedSnapshot,
          ok: false,
          status: 'cloud_failed',
          dbSynced: false,
          savedLocally: true,
          errorMessage: 'COMPANY_UPDATE_NOT_CONFIRMED',
        };
      }

      coordinator.markCompanySynced(
        {
          ...target,
          created_by: verifiedOwnerId ?? initiatingUid,
          branches: mergedBranches,
        },
        mergedBranches
      );

      return {
        company: updatedSnapshot,
        ok: true,
        status: 'synced',
        dbSynced: true,
        savedLocally: true,
      };
    },
  });
}

/**
 * Serialized company creation / duplicate handling / cloud-retry executor.
 * - Serializes inserts for the same normalized company name so concurrent calls cannot duplicate rows.
 * - Delegates branch updates on confirmed cloud companies to `executeAddCompanyBranch`
 *   so both paths share the exact same per-company branch queue.
 * - Retries failed local `comp-*` companies on repeat calls instead of silently returning `local_only` or false `synced`.
 * - Never assumes a UUID alone proves ownership or cloud sync status.
 */
export async function executeAddCustomCompany(params: {
  coordinator: CompanyPersistenceCoordinator;
  name: string;
  branch: string;
  minWageGrade?: string;
  initiatingUid: string | null;
  cloudClient: CompanyCloudClient | null;
  isUserActive: (userId: string | null) => boolean;
  findCompanyByName: (cleanName: string) => CompanyWithProvenance | undefined;
  getLatestCompany: (companyId: string) => CompanyWithProvenance | undefined;
  upsertLocalCompany: (company: CompanyWithProvenance, replaceTempId?: string) => void;
  upsertLocalBranches: (companyId: string, branchesToMerge: string[]) => void;
  onFailure?: () => void;
  createTempId?: () => string;
}): Promise<CompanyPersistResult> {
  const {
    coordinator,
    name,
    branch,
    minWageGrade = 'Grade 4',
    initiatingUid,
    cloudClient,
    isUserActive,
    findCompanyByName,
    getLatestCompany,
    upsertLocalCompany,
    upsertLocalBranches,
    onFailure,
    createTempId = makeTempCompanyId,
  } = params;

  const cleanName = normalizeCompanyOrBranchName(name);
  const cleanBranch = normalizeCompanyOrBranchName(branch);
  if (!cleanName) {
    throw new Error('COMPANY_NAME_REQUIRED');
  }

  let fallbackLocalCompany: CompanyWithProvenance | undefined;
  let replaceTempIdOnFallback: string | undefined;

  const outcome = await coordinator.runSerialized<
    CompanyPersistResult | { delegateBranchForId: string }
  >({
    queueKey: `name:${normalizeCompanyKey(cleanName)}`,
    userId: initiatingUid,
    isUserActive,
    onSessionChanged: () => ({
      company: fallbackLocalCompany ?? {
        id: createTempId(),
        name: cleanName,
        branches: cleanBranch ? [cleanBranch] : [],
        min_wage_grade: minWageGrade,
      },
      ok: false,
      status: 'session_changed',
      dbSynced: false,
      savedLocally: false,
      errorMessage: 'Session changed before company save completed',
    }),
    onError: (err, ctx) => {
      const safeCompany = fallbackLocalCompany ?? {
        id: createTempId(),
        name: cleanName,
        branches: cleanBranch ? [cleanBranch] : [],
        min_wage_grade: minWageGrade,
      };
      if (!ctx.isSessionValid()) {
        return {
          company: safeCompany,
          ok: false,
          status: 'session_changed',
          dbSynced: false,
          savedLocally: false,
        };
      }
      upsertLocalCompany(safeCompany, replaceTempIdOnFallback);
      onFailure?.();
      return {
        company: safeCompany,
        ok: false,
        status: 'cloud_failed',
        dbSynced: false,
        savedLocally: true,
        errorMessage: err instanceof Error ? err.message : 'Cloud company save failed',
      };
    },
    execute: async (ctx) => {
      const existingMatch = findCompanyByName(cleanName);

      if (existingMatch) {
        const isConfirmedSynced = coordinator.isCompanyConfirmedSynced(existingMatch.id);
        const mergedBranches = cleanBranch
          ? mergeUniqueBranches(existingMatch.branches, [cleanBranch])
          : mergeUniqueBranches(existingMatch.branches, []);
        const mergedExisting: CompanyWithProvenance = {
          ...existingMatch,
          branches: mergedBranches,
        };
        fallbackLocalCompany = mergedExisting;

        if (isConfirmedSynced) {
          if (cleanBranch) {
            return { delegateBranchForId: existingMatch.id };
          }
          return {
            company: existingMatch,
            ok: true,
            status: 'synced',
            dbSynced: true,
            savedLocally: true,
          };
        }

        // Unconfirmed existing company:
        // - If its id is already UUID-like, we have no proof of ownership or sync status;
        //   do NOT claim `synced` and do NOT risk creating a duplicate cloud row.
        if (isUuidLike(existingMatch.id)) {
          if (
            cleanBranch &&
            !existingMatch.branches.some((b) => areNamesDuplicate(b, cleanBranch))
          ) {
            upsertLocalBranches(existingMatch.id, mergedBranches);
          }
          return {
            company: mergedExisting,
            ok: true,
            status: 'local_only',
            dbSynced: false,
            savedLocally: true,
          };
        }

        // Local temporary company (e.g. `comp-*`) that has not yet been confirmed in cloud.
        if (!cloudClient || !isUuidLike(initiatingUid)) {
          if (
            cleanBranch &&
            !existingMatch.branches.some((b) => areNamesDuplicate(b, cleanBranch))
          ) {
            upsertLocalBranches(existingMatch.id, mergedBranches);
          }
          return {
            company: mergedExisting,
            ok: true,
            status: 'local_only',
            dbSynced: false,
            savedLocally: true,
          };
        }

        // Retry cloud insert for the existing local-only / previously failed `comp-*` record.
        const sessionUser = await cloudClient.getSessionUser();
        if (!ctx.isSessionValid() || !sessionUser || sessionUser.id !== initiatingUid) {
          return {
            company: mergedExisting,
            ok: false,
            status: 'session_changed',
            dbSynced: false,
            savedLocally: false,
            errorMessage: 'Session changed before company insert completed',
          };
        }

        const { data, error } = await cloudClient.insertCompany({
          name: mergedExisting.name,
          branches: mergedExisting.branches,
          min_wage_grade: mergedExisting.min_wage_grade,
        });
        if (!ctx.isSessionValid()) {
          return {
            company: mergedExisting,
            ok: false,
            status: 'session_changed',
            dbSynced: false,
            savedLocally: false,
            errorMessage: 'Session changed before company insert completed',
          };
        }
        if (error || !data) {
          upsertLocalCompany(mergedExisting, existingMatch.id);
          onFailure?.();
          return {
            company: mergedExisting,
            ok: false,
            status: 'cloud_failed',
            dbSynced: false,
            savedLocally: true,
            errorMessage: error?.message ?? 'Cloud company save failed',
          };
        }

        const inserted: CompanyWithProvenance = {
          ...data,
          branches: mergeUniqueBranches(
            Array.isArray(data.branches) ? data.branches : [],
            mergedExisting.branches
          ),
          created_by: data.created_by !== undefined ? data.created_by : initiatingUid,
        };
        coordinator.markCompanySynced(inserted, data.branches ?? mergedExisting.branches);
        upsertLocalCompany(inserted, existingMatch.id);
        return {
          company: inserted,
          ok: true,
          status: 'synced',
          dbSynced: true,
          savedLocally: true,
        };
      }

      // Brand-new company
      const newCompany: CompanyWithProvenance = {
        id: createTempId(),
        name: cleanName,
        branches: cleanBranch ? [cleanBranch] : [],
        min_wage_grade: minWageGrade,
      };
      fallbackLocalCompany = newCompany;
      replaceTempIdOnFallback = undefined;

      if (!cloudClient || !isUuidLike(initiatingUid)) {
        upsertLocalCompany(newCompany);
        return {
          company: newCompany,
          ok: true,
          status: 'local_only',
          dbSynced: false,
          savedLocally: true,
        };
      }

      const sessionUser = await cloudClient.getSessionUser();
      if (!ctx.isSessionValid() || !sessionUser || sessionUser.id !== initiatingUid) {
        return {
          company: newCompany,
          ok: false,
          status: 'session_changed',
          dbSynced: false,
          savedLocally: false,
          errorMessage: 'Session changed before company insert completed',
        };
      }

      const { data, error } = await cloudClient.insertCompany({
        name: newCompany.name,
        branches: newCompany.branches,
        min_wage_grade: newCompany.min_wage_grade,
      });
      if (!ctx.isSessionValid()) {
        return {
          company: newCompany,
          ok: false,
          status: 'session_changed',
          dbSynced: false,
          savedLocally: false,
          errorMessage: 'Session changed before company insert completed',
        };
      }
      if (error || !data) {
        upsertLocalCompany(newCompany);
        onFailure?.();
        return {
          company: newCompany,
          ok: false,
          status: 'cloud_failed',
          dbSynced: false,
          savedLocally: true,
          errorMessage: error?.message ?? 'Cloud company save failed',
        };
      }

      const inserted: CompanyWithProvenance = {
        ...data,
        created_by: data.created_by !== undefined ? data.created_by : initiatingUid,
      };
      coordinator.markCompanySynced(inserted, inserted.branches);
      upsertLocalCompany(inserted);
      return {
        company: inserted,
        ok: true,
        status: 'synced',
        dbSynced: true,
        savedLocally: true,
      };
    },
  });

  if ('delegateBranchForId' in outcome) {
    const branchRes = await executeAddCompanyBranch({
      coordinator,
      companyId: outcome.delegateBranchForId,
      branchName: cleanBranch,
      initiatingUid,
      cloudClient,
      isUserActive,
      getLatestCompany,
      upsertLocalBranches,
      onFailure,
    });
    const finalCompany =
      branchRes.company ??
      getLatestCompany(outcome.delegateBranchForId) ?? {
        id: outcome.delegateBranchForId,
        name: cleanName,
        branches: cleanBranch ? [cleanBranch] : [],
        min_wage_grade: minWageGrade,
      };
    const status: CompanyPersistStatus = branchRes.status;
    return {
      company: finalCompany,
      ok: branchRes.ok,
      status,
      dbSynced: branchRes.dbSynced,
      savedLocally: branchRes.savedLocally,
      errorMessage: branchRes.errorMessage,
    };
  }

  return outcome;
}
