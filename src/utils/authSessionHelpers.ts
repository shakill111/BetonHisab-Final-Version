import {
  INITIAL_ADS,
  INITIAL_COMPANIES,
  OFFICIAL_2023_GRADES,
  OFFICIAL_HELPLINES,
  RMG_2026_GRADES,
  createInitialSeedData,
  getDefaultDesignationIdForGrade,
} from '../data/rmgReference';
import type {
  AdPlacement,
  AppNotification,
  AppUser,
  AttendanceRecord,
  Company,
  Gender,
  Helpline,
  HolidayEvent,
  LanguagePref,
  LeaveBalanceAdjustment,
  LeaveCategoryRule,
  LeavePolicySettings,
  LeaveRequest,
  NotificationPreferences,
  OvertimeRecord,
  PaySlip,
  UserRole,
  WageGrade,
  WorkerProfile,
} from '../types/rmg';
import { getCurrentMonthYear, getTodayIsoDate } from './dateHelpers';
import { createDefaultLeavePolicySettings } from './leaveHolidayEngine';
import type { ReminderTracker } from './notificationEngine';
import { createBlankProfile, isUuid, normalizeGender } from './profileHydrationHelpers';
import {
  isSafeImageUrl,
  isValidIsoDate,
  sanitizeNonNegativeNumber,
  sanitizePositiveOrNull,
} from './profileValidation';
import { resolveLegacyRecordsOwnership } from './salaryCore';
import { getCategoryGradesForSchedule } from './wageExperienceHelpers';
import {
  DEFAULT_LEGAL_WAGE_SCHEDULE_ID,
  normalizeEmploymentCategory,
  normalizeWageScheduleId,
} from './wageScheduleResolver';

export const DEMO_WORKER_ID = 'worker-local-01';
export const DEMO_WORKER_EMAIL = 'rahima.worker@betonhisab.bd';

export const LEGACY_STORAGE_KEY_V2 = 'betonhisab_rmg_state_v2';
export const LEGACY_STORAGE_KEY_V1 = 'shromikmate_rmg_state_v2';
export const USER_CACHE_PREFIX = 'betonhisab_cache_v3_';
export const NON_SENSITIVE_PREFS_KEY = 'betonhisab_prefs_v1';
export const LEGACY_ACCOUNTS_KEY = 'betonhisab_legacy_accounts_v1';
export const QUARANTINE_STORAGE_KEY = 'betonhisab_legacy_quarantine_v1';
export const ACTIVE_SESSION_HINT_KEY = 'betonhisab_active_uid_v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface QuarantinedRecordBundle {
  attendance: AttendanceRecord[];
  overtime: OvertimeRecord[];
  leaves: LeaveRequest[];
  holidayEvents: HolidayEvent[];
  leaveRules: LeaveCategoryRule[];
  leaveAdjustments: LeaveBalanceAdjustment[];
  paySlips: PaySlip[];
}

export interface QuarantinedLegacyStore {
  version: 1;
  records: QuarantinedRecordBundle;
  sources: string[];
  updated_at: string;
}

export interface LegacyMigrationExecutionResult {
  accounts: LocalRegisteredAccount[];
  migratedKeys: string[];
  failedKeys: string[];
  quarantinedRecordCount: number;
  skipped: boolean;
}

/**
 * Passwordless account metadata only.
 * Plaintext passwords must NEVER be persisted in browser storage or application state.
 */
export interface LocalRegisteredAccount {
  email: string;
  role: UserRole;
  hasCompletedProfile: boolean;
  userId?: string;
  gender?: Gender | '';
  isLocalDemo?: boolean;
}

export interface PersistedAppState {
  user: AppUser | null;
  hasCompletedProfile: boolean;
  registeredAccounts: LocalRegisteredAccount[];
  profile: WorkerProfile;
  attendance: AttendanceRecord[];
  overtime: OvertimeRecord[];
  leaves: LeaveRequest[];
  holidayEvents: HolidayEvent[];
  leaveRules: LeaveCategoryRule[];
  leaveAdjustments: LeaveBalanceAdjustment[];
  leavePolicy: LeavePolicySettings;
  paySlips: PaySlip[];
  companies: Company[];
  grades: WageGrade[];
  helplines: Helpline[];
  ads: AdPlacement[];
  notifications: AppNotification[];
  dismissedNotificationIds: string[];
  readGlobalNotificationIds: string[];
  notificationPrefs: NotificationPreferences;
  reminderTracker: ReminderTracker;
  holidayCompensationTarget: number;
}

export type ScopedUserCachePayload = Omit<PersistedAppState, 'registeredAccounts'>;

export interface LegacyMigrationResult {
  migratedAccounts: LocalRegisteredAccount[];
  migratedUserCache: { userId: string; state: PersistedAppState } | null;
  strippedPasswordCount: number;
  quarantinedRecordCount: number;
  quarantinedRecords: QuarantinedRecordBundle;
  nonSensitiveLanguage: LanguagePref | null;
}

const SECRET_KEY_RE = /^(password|passcode|token|access_token|refresh_token|secret|api_?key)$/i;

export function createEmptyQuarantinedBundle(): QuarantinedRecordBundle {
  return {
    attendance: [],
    overtime: [],
    leaves: [],
    holidayEvents: [],
    leaveRules: [],
    leaveAdjustments: [],
    paySlips: [],
  };
}

function stripSecretFieldsDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripSecretFieldsDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_KEY_RE.test(k)) continue;
      out[k] = stripSecretFieldsDeep(v);
    }
    return out as T;
  }
  return value;
}

function canonicalRecordFingerprint(record: unknown): string {
  if (!record || typeof record !== 'object') return JSON.stringify(record);
  const obj = record as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  const ordered: Record<string, unknown> = {};
  for (const k of keys) ordered[k] = obj[k];
  return JSON.stringify(ordered);
}

function mergeQuarantinedArrays<T>(existing: T[], incoming: T[]): T[] {
  const seen = new Set<string>();
  const merged: T[] = [];
  for (const raw of [...existing, ...incoming]) {
    const clean = stripSecretFieldsDeep(raw);
    const fp = canonicalRecordFingerprint(clean);
    if (seen.has(fp)) continue;
    seen.add(fp);
    merged.push(clean);
  }
  return merged;
}

function countQuarantinedBundle(bundle: QuarantinedRecordBundle): number {
  return (
    bundle.attendance.length +
    bundle.overtime.length +
    bundle.leaves.length +
    bundle.holidayEvents.length +
    bundle.leaveRules.length +
    bundle.leaveAdjustments.length +
    bundle.paySlips.length
  );
}

export function readQuarantinedLegacyRecords(storage: StorageLike): QuarantinedLegacyStore | null {
  try {
    const raw = storage.getItem(QUARANTINE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<QuarantinedLegacyStore>;
    if (!parsed || typeof parsed !== 'object' || !parsed.records || typeof parsed.records !== 'object') {
      return null;
    }
    const r = parsed.records as Partial<QuarantinedRecordBundle>;
    return {
      version: 1,
      records: {
        attendance: Array.isArray(r.attendance) ? r.attendance : [],
        overtime: Array.isArray(r.overtime) ? r.overtime : [],
        leaves: Array.isArray(r.leaves) ? r.leaves : [],
        holidayEvents: Array.isArray(r.holidayEvents) ? r.holidayEvents : [],
        leaveRules: Array.isArray(r.leaveRules) ? r.leaveRules : [],
        leaveAdjustments: Array.isArray(r.leaveAdjustments) ? r.leaveAdjustments : [],
        paySlips: Array.isArray(r.paySlips) ? r.paySlips : [],
      },
      sources: Array.isArray(parsed.sources) ? parsed.sources.filter((s): s is string => typeof s === 'string') : [],
      updated_at: typeof parsed.updated_at === 'string' ? parsed.updated_at : '',
    };
  } catch {
    return null;
  }
}

export function isDemoUserId(userId: string | null | undefined): boolean {
  return userId === DEMO_WORKER_ID;
}

export function getUserCacheKey(userId: string): string {
  const safeId = userId.trim().replace(/[^a-zA-Z0-9._-]/g, '_');
  return `${USER_CACHE_PREFIX}${safeId || 'unknown'}`;
}

export function stripPasswordsFromAccount(raw: unknown): LocalRegisteredAccount | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const email = typeof obj.email === 'string' ? obj.email.trim().toLowerCase() : '';
  if (!email) return null;
  return {
    email,
    role: 'worker',
    hasCompletedProfile: Boolean(obj.hasCompletedProfile),
    userId: typeof obj.userId === 'string' && obj.userId.trim() ? obj.userId.trim() : undefined,
    gender: normalizeGender(obj.gender),
    isLocalDemo: Boolean(obj.isLocalDemo) || obj.userId === DEMO_WORKER_ID,
  };
}

export function extractScopedUserCache(state: PersistedAppState): ScopedUserCachePayload {
  const { registeredAccounts: _omitted, ...scoped } = state;
  return scoped;
}

export function sanitizeAndMigrateLegacyState(raw: unknown): LegacyMigrationResult {
  const empty: LegacyMigrationResult = {
    migratedAccounts: [],
    migratedUserCache: null,
    strippedPasswordCount: 0,
    quarantinedRecordCount: 0,
    quarantinedRecords: createEmptyQuarantinedBundle(),
    nonSensitiveLanguage: null,
  };
  if (!raw || typeof raw !== 'object') return empty;
  const parsed = raw as Record<string, unknown>;

  let strippedPasswordCount = 0;
  const migratedAccounts: LocalRegisteredAccount[] = [];
  if (Array.isArray(parsed.registeredAccounts)) {
    for (const entry of parsed.registeredAccounts) {
      if (entry && typeof entry === 'object' && 'password' in entry) {
        const pw = (entry as Record<string, unknown>).password;
        if (typeof pw === 'string' && pw.length > 0) {
          strippedPasswordCount += 1;
        }
      }
      const clean = stripPasswordsFromAccount(entry);
      if (clean) {
        // Avoid duplicate emails
        const idx = migratedAccounts.findIndex((a) => a.email === clean.email);
        if (idx >= 0) {
          migratedAccounts[idx] = clean;
        } else {
          migratedAccounts.push(clean);
        }
      }
    }
  }

  const parsedUser =
    parsed.user && typeof parsed.user === 'object'
      ? (parsed.user as Record<string, unknown>)
      : null;
  const userId =
    parsedUser && typeof parsedUser.id === 'string' && parsedUser.id.trim()
      ? parsedUser.id.trim()
      : '';
  const nonSensitiveLanguage: LanguagePref | null =
    parsedUser?.language_pref === 'en' || parsedUser?.language_pref === 'bn'
      ? parsedUser.language_pref
      : null;

  if (!userId) {
    return {
      migratedAccounts,
      migratedUserCache: null,
      strippedPasswordCount,
      quarantinedRecordCount: 0,
      quarantinedRecords: createEmptyQuarantinedBundle(),
      nonSensitiveLanguage,
    };
  }

  const defaultState = createDefaultPersistedState();
  const parsedProfile =
    parsed.profile && typeof parsed.profile === 'object'
      ? (parsed.profile as Partial<WorkerProfile>)
      : {};
  const resolvedScheduleId =
    normalizeWageScheduleId(parsedProfile.wage_schedule_id) ?? DEFAULT_LEGAL_WAGE_SCHEDULE_ID;
  const resolvedCategory = normalizeEmploymentCategory(parsedProfile.employment_category);
  const hydratedProfile: WorkerProfile = {
    ...defaultState.profile,
    ...parsedProfile,
    id: parsedProfile.id || userId,
    join_date: isValidIsoDate(parsedProfile.join_date)
      ? parsedProfile.join_date.trim()
      : defaultState.profile.join_date,
    wage_schedule_id: resolvedScheduleId,
    employment_category: resolvedCategory,
    designation:
      parsedProfile.designation ??
      (resolvedCategory === 'employee'
        ? ''
        : getDefaultDesignationIdForGrade(parsedProfile.grade_id ?? defaultState.profile.grade_id)),
    gender: normalizeGender(parsedProfile.gender),
    height: typeof parsedProfile.height === 'string' ? parsedProfile.height : '',
    weight: sanitizePositiveOrNull(parsedProfile.weight),
    address: typeof parsedProfile.address === 'string' ? parsedProfile.address : '',
    base_salary: sanitizeNonNegativeNumber(parsedProfile.base_salary, defaultState.profile.base_salary),
    contract_basic_wage: sanitizePositiveOrNull(parsedProfile.contract_basic_wage),
    custom_ot_rate: sanitizePositiveOrNull(parsedProfile.custom_ot_rate),
    dearness_allowance: sanitizeNonNegativeNumber(parsedProfile.dearness_allowance, 0),
    snack_bill_rate: sanitizeNonNegativeNumber(
      parsedProfile.snack_bill_rate,
      defaultState.profile.snack_bill_rate ?? 0
    ),
    night_bill_rate: sanitizeNonNegativeNumber(
      parsedProfile.night_bill_rate,
      defaultState.profile.night_bill_rate ?? 0
    ),
    attendance_bonus: sanitizeNonNegativeNumber(
      parsedProfile.attendance_bonus,
      defaultState.profile.attendance_bonus
    ),
    target_bonus: sanitizeNonNegativeNumber(parsedProfile.target_bonus, 0),
    festival_bonus: sanitizeNonNegativeNumber(parsedProfile.festival_bonus, 0),
    photo_url: isSafeImageUrl(parsedProfile.photo_url) ? (parsedProfile.photo_url ?? '').trim() : '',
  };

  const rawPublicId =
    !isDemoUserId(userId) &&
    typeof (parsedUser as { public_id?: unknown } | undefined)?.public_id === 'string' &&
    /^[1-9][0-9]{8}$/.test(((parsedUser as { public_id: string }).public_id).trim())
      ? (parsedUser as { public_id: string }).public_id.trim()
      : null;

  const sanitizedUser: AppUser = {
    id: userId,
    email: typeof parsedUser?.email === 'string' ? parsedUser.email.trim().toLowerCase() : '',
    role: 'worker',
    language_pref: nonSensitiveLanguage ?? 'bn',
    ...(rawPublicId ? { public_id: rawPublicId } : {}),
  };

  // Safely bind missing-user_id legacy rows to the verified legacy owner;
  // never reassign or delete foreign-owned records (quarantine & persist separately instead).
  const attRes = resolveLegacyRecordsOwnership(
    Array.isArray(parsed.attendance) ? (parsed.attendance as AttendanceRecord[]) : [],
    userId
  );
  const otRes = resolveLegacyRecordsOwnership(
    Array.isArray(parsed.overtime) ? (parsed.overtime as OvertimeRecord[]) : [],
    userId
  );
  const leaveRes = resolveLegacyRecordsOwnership(
    Array.isArray(parsed.leaves) ? (parsed.leaves as LeaveRequest[]) : [],
    userId
  );
  const holidayRes = resolveLegacyRecordsOwnership(
    Array.isArray(parsed.holidayEvents) ? (parsed.holidayEvents as HolidayEvent[]) : [],
    userId
  );
  const adjustmentRes = resolveLegacyRecordsOwnership(
    Array.isArray(parsed.leaveAdjustments) ? (parsed.leaveAdjustments as LeaveBalanceAdjustment[]) : [],
    userId
  );
  const slipRes = resolveLegacyRecordsOwnership(
    Array.isArray(parsed.paySlips) ? (parsed.paySlips as PaySlip[]) : [],
    userId
  );

  // LeaveCategoryRule allows null/missing user_id for system defaults; only quarantine foreign-owned custom rules.
  const rawLeaveRules = Array.isArray(parsed.leaveRules)
    ? (parsed.leaveRules as LeaveCategoryRule[])
    : [];
  const ownedLeaveRules: LeaveCategoryRule[] = [];
  const quarantinedLeaveRules: LeaveCategoryRule[] = [];
  for (const rule of rawLeaveRules) {
    const rOwner = typeof rule?.user_id === 'string' ? rule.user_id.trim() : '';
    if (!rOwner || rOwner === userId) {
      ownedLeaveRules.push(rule);
    } else if (rOwner.toLowerCase() === 'null' || rOwner.toLowerCase() === 'undefined') {
      ownedLeaveRules.push({ ...rule, user_id: null });
    } else {
      quarantinedLeaveRules.push(rule);
    }
  }

  const quarantinedRecords: QuarantinedRecordBundle = {
    attendance: stripSecretFieldsDeep(attRes.quarantined),
    overtime: stripSecretFieldsDeep(otRes.quarantined),
    leaves: stripSecretFieldsDeep(leaveRes.quarantined),
    holidayEvents: stripSecretFieldsDeep(holidayRes.quarantined),
    leaveRules: stripSecretFieldsDeep(quarantinedLeaveRules),
    leaveAdjustments: stripSecretFieldsDeep(adjustmentRes.quarantined),
    paySlips: stripSecretFieldsDeep(slipRes.quarantined),
  };
  const quarantinedRecordCount = countQuarantinedBundle(quarantinedRecords);

  const migratedState: PersistedAppState = {
    ...defaultState,
    user: sanitizedUser,
    hasCompletedProfile: Boolean(parsed.hasCompletedProfile),
    registeredAccounts: migratedAccounts,
    profile: hydratedProfile,
    attendance: attRes.owned,
    overtime: otRes.owned,
    leaves: leaveRes.owned,
    holidayEvents: holidayRes.owned,
    leaveRules: ownedLeaveRules,
    leaveAdjustments: adjustmentRes.owned,
    leavePolicy:
      parsed.leavePolicy && typeof parsed.leavePolicy === 'object'
        ? { ...createDefaultLeavePolicySettings(), ...(parsed.leavePolicy as Partial<LeavePolicySettings>) }
        : createDefaultLeavePolicySettings(),
    paySlips: slipRes.owned,
    companies: Array.isArray(parsed.companies) && parsed.companies.length > 0
      ? (parsed.companies as Company[])
      : defaultState.companies,
    grades: getCategoryGradesForSchedule(hydratedProfile.employment_category, resolvedScheduleId),
    helplines:
      Array.isArray(parsed.helplines) && parsed.helplines.length >= OFFICIAL_HELPLINES.length
        ? (parsed.helplines as Helpline[])
        : defaultState.helplines,
    ads: Array.isArray(parsed.ads) && parsed.ads.length > 0
      ? (parsed.ads as AdPlacement[])
      : defaultState.ads,
    notifications: Array.isArray(parsed.notifications)
      ? (parsed.notifications as AppNotification[])
      : [],
    dismissedNotificationIds: Array.isArray(parsed.dismissedNotificationIds)
      ? (parsed.dismissedNotificationIds as string[])
      : [],
    readGlobalNotificationIds: Array.isArray(parsed.readGlobalNotificationIds)
      ? (parsed.readGlobalNotificationIds as string[])
      : [],
    notificationPrefs:
      parsed.notificationPrefs && typeof parsed.notificationPrefs === 'object'
        ? {
            ...defaultState.notificationPrefs,
            ...(parsed.notificationPrefs as Partial<NotificationPreferences>),
          }
        : defaultState.notificationPrefs,
    reminderTracker:
      parsed.reminderTracker && typeof parsed.reminderTracker === 'object'
        ? {
            ...defaultState.reminderTracker,
            ...(parsed.reminderTracker as Partial<ReminderTracker>),
          }
        : defaultState.reminderTracker,
    holidayCompensationTarget:
      typeof parsed.holidayCompensationTarget === 'number' &&
      Number.isFinite(parsed.holidayCompensationTarget)
        ? Math.max(0, Math.round(parsed.holidayCompensationTarget))
        : defaultState.holidayCompensationTarget,
  };

  return {
    migratedAccounts,
    migratedUserCache: { userId, state: migratedState },
    strippedPasswordCount,
    quarantinedRecordCount,
    quarantinedRecords,
    nonSensitiveLanguage,
  };
}

/**
 * Durable, idempotent, fail-safe legacy storage migrator.
 * Guarantees:
 * 1. Processes EVERY present legacy key (`LEGACY_STORAGE_KEY_V2` and `LEGACY_STORAGE_KEY_V1`) independently.
 * 2. Strips all plaintext passwords and secrets before persisting anywhere.
 * 3. Persists quarantined foreign-owned records into `QUARANTINE_STORAGE_KEY` with idempotent dedup.
 * 4. Verifies every required write via readback before removing any original legacy key.
 * 5. On ANY parse/storage/quota/verification failure, keeps the original legacy key intact for retry.
 */
export function executeLegacyStorageMigration(
  storage: StorageLike,
  options?: { keys?: string[]; nowIso?: string }
): LegacyMigrationExecutionResult {
  const keys = options?.keys ?? [LEGACY_STORAGE_KEY_V2, LEGACY_STORAGE_KEY_V1];
  const nowIso = options?.nowIso ?? new Date().toISOString();

  let accounts: LocalRegisteredAccount[] = [];
  try {
    const existingRaw = storage.getItem(LEGACY_ACCOUNTS_KEY);
    if (existingRaw) {
      const existingParsed = JSON.parse(existingRaw) as unknown;
      if (Array.isArray(existingParsed)) {
        accounts = existingParsed
          .map(stripPasswordsFromAccount)
          .filter((a): a is LocalRegisteredAccount => a !== null);
      }
    }
  } catch {
    accounts = [];
  }

  const migratedKeys: string[] = [];
  const failedKeys: string[] = [];
  let totalQuarantinedCount = 0;
  let foundAnyKey = false;

  for (const key of keys) {
    let legacyRaw: string | null = null;
    try {
      legacyRaw = storage.getItem(key);
    } catch {
      failedKeys.push(key);
      continue;
    }
    if (!legacyRaw) continue;
    foundAnyKey = true;

    let parsed: unknown;
    try {
      parsed = JSON.parse(legacyRaw);
    } catch {
      // Corrupt JSON — keep original key intact for manual recovery
      failedKeys.push(key);
      continue;
    }

    const migration = sanitizeAndMigrateLegacyState(parsed);

    // Step A: Persist sanitized passwordless account metadata and verify readback
    const mergedAccounts = [...accounts];
    for (const acc of migration.migratedAccounts) {
      if (!mergedAccounts.some((m) => m.email === acc.email)) {
        mergedAccounts.push(acc);
      }
    }
    try {
      const sanitizedAccounts = mergedAccounts
        .map(stripPasswordsFromAccount)
        .filter((a): a is LocalRegisteredAccount => a !== null);
      const serialized = JSON.stringify(sanitizedAccounts);
      storage.setItem(LEGACY_ACCOUNTS_KEY, serialized);
      const verifyRaw = storage.getItem(LEGACY_ACCOUNTS_KEY);
      if (verifyRaw !== serialized) {
        failedKeys.push(key);
        continue;
      }
      accounts = sanitizedAccounts;
    } catch {
      failedKeys.push(key);
      continue;
    }

    // Step B: Best-effort non-sensitive language pref
    if (migration.nonSensitiveLanguage) {
      try {
        storage.setItem(
          NON_SENSITIVE_PREFS_KEY,
          JSON.stringify({ language: migration.nonSensitiveLanguage })
        );
      } catch {
        // Non-fatal preference failure
      }
    }

    // Step C: Durably persist quarantined foreign-owned records BEFORE deleting original key
    if (migration.quarantinedRecordCount > 0) {
      try {
        const existingQuarantineRaw = storage.getItem(QUARANTINE_STORAGE_KEY);
        let existingStore: QuarantinedLegacyStore | null = null;
        if (existingQuarantineRaw) {
          existingStore = readQuarantinedLegacyRecords(storage);
          if (!existingStore) {
            // Existing quarantine store is unreadable/corrupt — refuse to overwrite or delete source
            failedKeys.push(key);
            continue;
          }
        }
        const prevRecords = existingStore?.records ?? createEmptyQuarantinedBundle();
        const nextRecords: QuarantinedRecordBundle = {
          attendance: mergeQuarantinedArrays(prevRecords.attendance, migration.quarantinedRecords.attendance),
          overtime: mergeQuarantinedArrays(prevRecords.overtime, migration.quarantinedRecords.overtime),
          leaves: mergeQuarantinedArrays(prevRecords.leaves, migration.quarantinedRecords.leaves),
          holidayEvents: mergeQuarantinedArrays(prevRecords.holidayEvents, migration.quarantinedRecords.holidayEvents),
          leaveRules: mergeQuarantinedArrays(prevRecords.leaveRules, migration.quarantinedRecords.leaveRules),
          leaveAdjustments: mergeQuarantinedArrays(prevRecords.leaveAdjustments, migration.quarantinedRecords.leaveAdjustments),
          paySlips: mergeQuarantinedArrays(prevRecords.paySlips, migration.quarantinedRecords.paySlips),
        };
        const nextSources = Array.from(new Set([...(existingStore?.sources ?? []), key]));
        const nextStore: QuarantinedLegacyStore = {
          version: 1,
          records: nextRecords,
          sources: nextSources,
          updated_at: nowIso,
        };
        const serializedQ = JSON.stringify(nextStore);
        storage.setItem(QUARANTINE_STORAGE_KEY, serializedQ);
        const verifiedStore = readQuarantinedLegacyRecords(storage);
        if (
          !verifiedStore ||
          countQuarantinedBundle(verifiedStore.records) < countQuarantinedBundle(nextRecords)
        ) {
          failedKeys.push(key);
          continue;
        }
        totalQuarantinedCount = countQuarantinedBundle(verifiedStore.records);
      } catch {
        // Storage quota or write failure — keep original legacy key intact!
        failedKeys.push(key);
        continue;
      }
    }

    // Step D: Durably persist owned user cache and verify readback BEFORE deleting original key
    if (migration.migratedUserCache) {
      const { userId, state: migratedState } = migration.migratedUserCache;
      const cacheKey = getUserCacheKey(userId);
      try {
        const existingCacheRaw = storage.getItem(cacheKey);
        if (existingCacheRaw) {
          const existingCache = JSON.parse(existingCacheRaw) as Partial<PersistedAppState>;
          if (!existingCache?.user || existingCache.user.id !== userId) {
            failedKeys.push(key);
            continue;
          }
        } else {
          const payload = stripSecretFieldsDeep(extractScopedUserCache(migratedState));
          const serializedCache = JSON.stringify(payload);
          storage.setItem(cacheKey, serializedCache);
          const verifyCacheRaw = storage.getItem(cacheKey);
          if (!verifyCacheRaw) {
            failedKeys.push(key);
            continue;
          }
          const verifyCache = JSON.parse(verifyCacheRaw) as Partial<PersistedAppState>;
          if (!verifyCache?.user || verifyCache.user.id !== userId) {
            failedKeys.push(key);
            continue;
          }
        }
      } catch {
        failedKeys.push(key);
        continue;
      }
    }

    // Step E: All durable writes verified — now safe to remove this specific legacy key
    try {
      storage.removeItem(key);
      migratedKeys.push(key);
    } catch {
      failedKeys.push(key);
    }
  }

  return {
    accounts,
    migratedKeys,
    failedKeys,
    quarantinedRecordCount: totalQuarantinedCount,
    skipped: !foundAnyKey,
  };
}

export function hasUrlPasswordRecoverySignal(search: string, hash: string): boolean {
  try {
    const query = new URLSearchParams(search);
    if (query.get('mode') === 'recovery' || query.get('type') === 'recovery') {
      return true;
    }
  } catch {
    // Ignore malformed query string
  }
  const normalizedHash = hash.replace(/^#/, '');
  if (!normalizedHash) return false;
  try {
    const hashParams = new URLSearchParams(normalizedHash);
    if (hashParams.get('type') === 'recovery') {
      return true;
    }
  } catch {
    // Fallback substring check for hash fragments containing type=recovery
  }
  return /(?:^|&)type=recovery(?:&|$)/.test(normalizedHash);
}

export function hasEmailPasswordIdentity(
  identities: ReadonlyArray<{ provider?: string }> | null | undefined
): boolean {
  if (!Array.isArray(identities) || identities.length === 0) return false;
  return identities.some((identity) => identity?.provider === 'email');
}

export function isSupabaseSameUser(
  prevUserId: string | null | undefined,
  prevProfileId: string | null | undefined,
  nextUid: string
): boolean {
  return Boolean(nextUid && prevUserId === nextUid && prevProfileId === nextUid);
}

export function createInitialNotifications(nowIso: string = new Date().toISOString()): AppNotification[] {
  return [
    {
      id: 'notif-ot-rule',
      user_id: null,
      title: '2026 Wage Board & 208-Hr OT Active',
      title_bn: '২০২৬ মজুরি ও ২০৮-ঘণ্টা ওটি নিয়ম সক্রিয়',
      message:
        'Overtime is calculated at 2× ordinary rate ((Basic + dearness if any) ÷ 208) per Sec. 108 & Rule 102.',
      message_bn:
        'শ্রম আইন ধারা ১০৮ ও বিধি ১০২ অনুযায়ী আপনার ওভারটাইম ২ × (মূল মজুরি ÷ ২০৮) হারে হিসাব হচ্ছে।',
      type: 'ot',
      is_read: false,
      is_global: false,
      created_at: nowIso,
    },
    {
      id: 'notif-att-bonus',
      user_id: null,
      title: 'Attendance Bonus Reminder',
      title_bn: 'হাজিরা বোনাস সতর্কতা',
      message: 'Keep 0 unapproved absences this month to protect your attendance bonus.',
      message_bn: 'এই মাসে অনুপস্থিতি শূন্য রাখলে আপনার হাজিরা বোনাস সুরক্ষিত থাকবে।',
      type: 'attendance',
      is_read: false,
      is_global: false,
      created_at: nowIso,
    },
    {
      id: 'notif-salary-breakdown',
      user_id: null,
      title: 'Monthly Pay Slip Ready',
      title_bn: 'মাসিক বেতন স্লিপ প্রস্তুত',
      message: 'Review your verified basic wage, allowances, and OT totals anytime from the Salary tab.',
      message_bn: 'বেতন ট্যাব থেকে যেকোনো সময় আপনার মূল মজুরি, ভাতা ও ওটি হিসাব যাচাই করুন।',
      type: 'salary',
      is_read: true,
      is_global: false,
      created_at: nowIso,
    },
  ];
}

export function createDefaultNotificationPrefs(): NotificationPreferences {
  return {
    pushEnabled: false,
    dailyLogReminder: true,
    paydayAlert: true,
    holidayCompAlert: true,
  };
}

export function createDefaultPersistedState(): PersistedAppState {
  return {
    user: null,
    hasCompletedProfile: false,
    registeredAccounts: [],
    profile: createBlankProfile(''),
    attendance: [],
    overtime: [],
    leaves: [],
    holidayEvents: [],
    leaveRules: [],
    leaveAdjustments: [],
    leavePolicy: createDefaultLeavePolicySettings(),
    paySlips: [],
    companies: INITIAL_COMPANIES,
    grades: OFFICIAL_2023_GRADES,
    helplines: OFFICIAL_HELPLINES,
    ads: INITIAL_ADS,
    notifications: [],
    dismissedNotificationIds: [],
    readGlobalNotificationIds: [],
    notificationPrefs: createDefaultNotificationPrefs(),
    reminderTracker: {
      lastDailyReminderDate: null,
      lastSalaryReminderMonth: null,
    },
    holidayCompensationTarget: 2,
  };
}

/**
 * Clears all authenticated user records, profile PII, notifications, and custom companies
 * on sign-out or account switch so no previous user's data can leak into Demo mode or the next account.
 */
export function buildCleanSignedOutState(prev: PersistedAppState): PersistedAppState {
  return {
    ...prev,
    user: null,
    hasCompletedProfile: false,
    profile: createBlankProfile(''),
    attendance: [],
    overtime: [],
    leaves: [],
    holidayEvents: [],
    leaveRules: [],
    leaveAdjustments: [],
    leavePolicy: createDefaultLeavePolicySettings(),
    paySlips: [],
    companies: INITIAL_COMPANIES,
    grades: OFFICIAL_2023_GRADES,
    helplines: OFFICIAL_HELPLINES,
    ads: INITIAL_ADS,
    notifications: [],
    dismissedNotificationIds: [],
    readGlobalNotificationIds: [],
    notificationPrefs: createDefaultNotificationPrefs(),
    reminderTracker: {
      lastDailyReminderDate: null,
      lastSalaryReminderMonth: null,
    },
    holidayCompensationTarget: 2,
  };
}

/**
 * Always constructs a clean, isolated Demo Worker Account (Rahima Akter, 2026 Grade 4)
 * from fresh seed data, completely discarding any prior authenticated user's state.
 */
export function buildDemoSessionState(
  prev: PersistedAppState,
  language: LanguagePref,
  monthYear: string = getCurrentMonthYear(),
  todayIso: string = getTodayIsoDate()
): PersistedAppState {
  const seed = createInitialSeedData(monthYear, todayIso);
  return {
    ...prev,
    user: {
      id: seed.profile.id,
      email: DEMO_WORKER_EMAIL,
      role: 'worker',
      language_pref: language,
    },
    hasCompletedProfile: true,
    profile: seed.profile,
    attendance: seed.attendance,
    overtime: seed.overtime,
    leaves: seed.leaves,
    holidayEvents: [],
    leaveRules: [],
    leaveAdjustments: [],
    leavePolicy: createDefaultLeavePolicySettings(),
    paySlips: seed.paySlips,
    companies: INITIAL_COMPANIES,
    grades: RMG_2026_GRADES,
    helplines: OFFICIAL_HELPLINES,
    ads: INITIAL_ADS,
    notifications: createInitialNotifications(),
    dismissedNotificationIds: [],
    readGlobalNotificationIds: [],
    notificationPrefs: createDefaultNotificationPrefs(),
    reminderTracker: {
      lastDailyReminderDate: null,
      lastSalaryReminderMonth: null,
    },
    holidayCompensationTarget: 2,
  };
}

export function shouldClearOnSupabaseSignedOut(userId: string | null | undefined): boolean {
  if (!userId) return true;
  if (isDemoUserId(userId)) return false;
  return true;
}

export function isValidAuthenticatedUuid(userId: string | null | undefined): userId is string {
  return Boolean(userId && isUuid(userId));
}

export function normalizeLanguagePref(value: unknown): LanguagePref | null {
  return value === 'bn' || value === 'en' ? value : null;
}

export const PENDING_AUTH_LANGUAGE_TTL_MS = 15 * 60 * 1000;

interface NonSensitivePrefsRecord {
  language?: unknown;
  pendingAuthLanguage?: unknown;
  pendingAuthLanguageAt?: unknown;
}

function readRawNonSensitivePrefs(
  storage: Pick<StorageLike, 'getItem'> | null | undefined
): NonSensitivePrefsRecord {
  if (!storage) return {};
  try {
    const raw = storage.getItem(NON_SENSITIVE_PREFS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as NonSensitivePrefsRecord | null;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * Safely reads the persisted non-sensitive UI language preference.
 * Returns null if missing, malformed, or storage is inaccessible.
 */
export function readNonSensitiveLanguage(
  storage: Pick<StorageLike, 'getItem'> | null | undefined
): LanguagePref | null {
  const parsed = readRawNonSensitivePrefs(storage);
  return normalizeLanguagePref(parsed.language);
}

/**
 * Persists the non-sensitive UI language preference while preserving any active
 * pre-auth language marker.
 */
export function writeNonSensitiveLanguagePref(
  storage: Pick<StorageLike, 'getItem' | 'setItem'> | null | undefined,
  lang: LanguagePref
): void {
  if (!storage) return;
  try {
    const existing = readRawNonSensitivePrefs(storage);
    storage.setItem(
      NON_SENSITIVE_PREFS_KEY,
      JSON.stringify({
        ...existing,
        language: lang,
      })
    );
  } catch {
    // Non-fatal storage failure
  }
}

/**
 * Records an explicit pre-auth language choice (toggled on Login/Sign-Up or active
 * right before Email Sign-Up / Google OAuth) so Postgres trigger defaults ('bn')
 * cannot flip a new user back to Bengali during account creation.
 */
export function markPendingAuthLanguage(
  storage: Pick<StorageLike, 'getItem' | 'setItem'> | null | undefined,
  lang: LanguagePref,
  nowMs: number = Date.now()
): void {
  if (!storage) return;
  try {
    const existing = readRawNonSensitivePrefs(storage);
    storage.setItem(
      NON_SENSITIVE_PREFS_KEY,
      JSON.stringify({
        ...existing,
        language: lang,
        pendingAuthLanguage: lang,
        pendingAuthLanguageAt: nowMs,
      })
    );
  } catch {
    // Non-fatal storage failure
  }
}

/**
 * Reads the unexpired explicit pre-auth language marker, if present.
 */
export function readPendingAuthLanguage(
  storage: Pick<StorageLike, 'getItem'> | null | undefined,
  nowMs: number = Date.now(),
  ttlMs: number = PENDING_AUTH_LANGUAGE_TTL_MS
): LanguagePref | null {
  const parsed = readRawNonSensitivePrefs(storage);
  const lang = normalizeLanguagePref(parsed.pendingAuthLanguage);
  if (!lang) return null;
  const ts =
    typeof parsed.pendingAuthLanguageAt === 'number' && Number.isFinite(parsed.pendingAuthLanguageAt)
      ? parsed.pendingAuthLanguageAt
      : 0;
  if (ts <= 0 || nowMs - ts > ttlMs || ts > nowMs + 60_000) {
    return null;
  }
  return lang;
}

/**
 * Clears the pending pre-auth language marker once synced to Postgres (or after an
 * explicit signed-in toggle), preserving regular persisted `language`.
 */
export function clearPendingAuthLanguage(
  storage: Pick<StorageLike, 'getItem' | 'setItem'> | null | undefined
): void {
  if (!storage) return;
  try {
    const existing = readRawNonSensitivePrefs(storage);
    if (!('pendingAuthLanguage' in existing) && !('pendingAuthLanguageAt' in existing)) {
      return;
    }
    const next: NonSensitivePrefsRecord = {};
    const preservedLang = normalizeLanguagePref(existing.language);
    if (preservedLang) {
      next.language = preservedLang;
    }
    storage.setItem(NON_SENSITIVE_PREFS_KEY, JSON.stringify(next));
  } catch {
    // Non-fatal storage failure
  }
}

/**
 * Resolves the authoritative UI language after session hydration without
 * clobbering an explicit toggle made by the user while hydration was in flight
 * or letting a newly created account's default DB 'bn' value override an explicit
 * pre-auth/sign-up language choice (e.g. 'en').
 */
export function resolveHydratedLanguagePref(params: {
  dbLanguage: unknown;
  cachedLanguage: unknown;
  persistedPrefLanguage?: unknown;
  pendingAuthLanguage?: unknown;
  isNewOrUnprofiledUser?: boolean;
  forcePendingAuth?: boolean;
  fallbackLanguage: LanguagePref;
  mutatedDuringFetch: boolean;
  currentLanguage: LanguagePref;
}): LanguagePref {
  if (params.mutatedDuringFetch) {
    return params.currentLanguage;
  }
  const pending = normalizeLanguagePref(params.pendingAuthLanguage);
  if (pending && (params.forcePendingAuth || params.isNewOrUnprofiledUser)) {
    return pending;
  }
  return (
    normalizeLanguagePref(params.dbLanguage) ??
    normalizeLanguagePref(params.cachedLanguage) ??
    normalizeLanguagePref(params.persistedPrefLanguage) ??
    params.fallbackLanguage
  );
}

/**
 * Prevents duplicate full DB hydrations when Supabase emits overlapping
 * INITIAL_SESSION, SIGNED_IN, TOKEN_REFRESHED, or USER_UPDATED events
 * for the same authenticated user.
 */
export function shouldSkipDuplicateHydration(params: {
  event: string;
  sessionUid: string;
  lastHydratedUid: string | null;
  currentUserId: string | null | undefined;
  inFlightUid: string | null;
}): boolean {
  if (!params.sessionUid) return true;

  // Never cancel an already-running hydration for the exact same user.
  if (params.inFlightUid === params.sessionUid) {
    return true;
  }

  if (
    params.event === 'TOKEN_REFRESHED' &&
    params.lastHydratedUid === params.sessionUid
  ) {
    return true;
  }

  if (
    (params.event === 'INITIAL_SESSION' ||
      params.event === 'SIGNED_IN' ||
      params.event === 'USER_UPDATED') &&
    params.lastHydratedUid === params.sessionUid &&
    params.currentUserId === params.sessionUid
  ) {
    return true;
  }

  return false;
}

/**
 * Distinguishes transient network/server outages from genuine invalid/revoked
 * auth sessions so flaky mobile connections do not force-logout active users.
 */
export function isTransientAuthError(error: unknown): boolean {
  if (!error) return false;
  const msg =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
        ? String((error as { message?: unknown }).message ?? '')
        : String(error);
  const status =
    typeof error === 'object' && error !== null && 'status' in error
      ? Number((error as { status?: unknown }).status)
      : NaN;
  if (status === 0 || status === 408 || status === 429 || status >= 500) {
    return true;
  }
  return /failed to fetch|networkerror|network request failed|load failed|timeout|timed out|abort|err_internet_disconnected|retryable/i.test(
    msg
  );
}

