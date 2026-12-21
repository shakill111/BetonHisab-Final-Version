import type {
  AttendanceRecord,
  Company,
  FestivalCompensationInputRecord,
  FestivalCompensationLoadStatus,
  HolidayEvent,
  LanguagePref,
  LeaveBalanceAdjustment,
  LeaveCategoryRule,
  LeavePolicySettings,
  LeaveRequest,
  NotificationPreferences,
  OvertimeRecord,
  PaySlip,
  WorkerProfile,
  WorkplaceSettingsVersion,
} from '../types/rmg';
import { type LocalRegisteredAccount, isDemoUserId } from './authSessionHelpers';
import { isValidEmailAddress } from './passwordStrength';
import { isUuid } from './profileHydrationHelpers';

export interface CompanyWithOptionalOwner extends Company {
  created_by?: string | null;
}

export function isValidPublicUserId(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9][0-9]{8}$/.test(value.trim());
}

export type BackupCategoryLoadState = 'loaded' | 'unavailable' | 'failed';
export type BackupCategoryStatus = 'loaded' | 'empty' | 'unavailable' | 'failed';

export type BackupTrackedCategoryKey =
  | 'attendance'
  | 'overtime'
  | 'leaves'
  | 'paySlips'
  | 'workplaceSettingsVersions'
  | 'festivalCompensationInputs'
  | 'holidayEvents'
  | 'leaveRules'
  | 'leaveAdjustments'
  | 'leavePolicy'
  | 'personalCompanies';

export type AccountBackupCategoryAvailability = Record<
  BackupTrackedCategoryKey,
  BackupCategoryStatus
>;

export type AccountBackupCategoryLoadInput = Partial<
  Record<BackupTrackedCategoryKey, BackupCategoryLoadState>
>;

export interface AccountBackupPayloadV1 {
  app: 'BetonHisab';
  version: 1;
  exportedAt: string;
  account: {
    id: string;
    email: string;
    role: 'worker';
  };
  profile: WorkerProfile;
  attendance: AttendanceRecord[];
  overtime: OvertimeRecord[];
  leaves: LeaveRequest[];
  paySlips: PaySlip[];
  holidayCompensationTarget: number;
  notificationPrefs: NotificationPreferences;
  workplaceSettingsVersions?: WorkplaceSettingsVersion[];
}

export interface AccountBackupMetadata {
  schemaVersion: 2;
  /** Reflects honest load state of cloud-backed festival compensation inputs at export time. */
  festivalCompensationLoadStatus: FestivalCompensationLoadStatus;
  /** Explicit per-category load/availability status so confirmed empty vs unavailable/failed are never conflated. */
  categoryStatus: AccountBackupCategoryAvailability;
  /** Categories (including holidayCompensationTarget) that could not be verified complete. */
  incompleteCategories: string[];
  /** True ONLY when every required category was successfully loaded or confirmed empty. */
  complete: boolean;
}

export interface AccountBackupPayloadV2 {
  app: 'BetonHisab';
  version: 2;
  exportedAt: string;
  metadata: AccountBackupMetadata;
  account: {
    id: string;
    email: string;
    role: 'worker';
    language?: LanguagePref;
    /** Permanent, read-only 9-digit BetonHisab Public ID metadata. Never used as UUID ownership or mutated by import. */
    publicId?: string;
  };
  profile: WorkerProfile;
  attendance: AttendanceRecord[];
  overtime: OvertimeRecord[];
  leaves: LeaveRequest[];
  paySlips: PaySlip[];
  holidayCompensationTarget: number | null;
  notificationPrefs: NotificationPreferences;
  workplaceSettingsVersions: WorkplaceSettingsVersion[];
  festivalCompensationInputs: FestivalCompensationInputRecord[];
  holidayEvents: HolidayEvent[];
  leaveRules: LeaveCategoryRule[];
  leaveAdjustments: LeaveBalanceAdjustment[];
  leavePolicy: LeavePolicySettings | null;
  personalCompanies: CompanyWithOptionalOwner[];
}

export type AccountBackupPayload = AccountBackupPayloadV2;
export type AnyAccountBackupPayload = AccountBackupPayloadV1 | AccountBackupPayloadV2;

export interface NormalizedAccountBackup extends AccountBackupPayloadV2 {
  sourceVersion: 1 | 2;
}

export function findLocalAccount(
  accounts: LocalRegisteredAccount[],
  currentUserId: string | null | undefined,
  currentEmail: string | null | undefined
): LocalRegisteredAccount | undefined {
  const normalizedEmail = (currentEmail ?? '').trim().toLowerCase();
  return accounts.find(
    (acc) =>
      (normalizedEmail && acc.email.trim().toLowerCase() === normalizedEmail) ||
      (Boolean(currentUserId) && Boolean(acc.userId) && acc.userId === currentUserId)
  );
}

/**
 * Plaintext local passwords are never stored in browser storage.
 * Real password-based accounts are managed exclusively by Supabase Auth.
 */
export function doesLocalAccountHavePassword(
  _accounts: LocalRegisteredAccount[],
  _currentUserId: string | null | undefined,
  _currentEmail: string | null | undefined
): boolean {
  return false;
}

export function shouldRequireCurrentPasswordForChange(params: {
  isPasswordRecovery: boolean;
  isDemo: boolean;
  hasEmailIdentity: boolean;
}): boolean {
  if (params.isDemo || params.isPasswordRecovery) return false;
  return params.hasEmailIdentity;
}

export function assertAuthenticatedSupabaseMutation(
  isSupabaseReady: boolean,
  userId: string | null | undefined
): { requiresDb: boolean; safeUserId: string } {
  if (!isSupabaseReady || isDemoUserId(userId)) {
    return { requiresDb: false, safeUserId: userId ?? '' };
  }
  if (!userId || !isUuid(userId)) {
    throw new Error('AUTH_SESSION_REQUIRED');
  }
  return { requiresDb: true, safeUserId: userId };
}

export function extractSupabaseErrorMessage(
  error: { message?: string } | null | undefined,
  fallback: string
): string {
  const msg = typeof error?.message === 'string' ? error.message.trim() : '';
  return msg || fallback;
}

export function validateAndPrepareLocalEmailChange(params: {
  currentUserId: string | null | undefined;
  currentEmail: string | null | undefined;
  newEmail: string;
  currentPassword: string;
  registeredAccounts: LocalRegisteredAccount[];
}): {
  updatedEmail: string;
  updatedAccounts: LocalRegisteredAccount[];
} {
  if (isDemoUserId(params.currentUserId)) {
    throw new Error('DEMO_ACCOUNT_IMMUTABLE');
  }

  const cleanNewEmail = params.newEmail.trim().toLowerCase();
  const cleanCurrentEmail = (params.currentEmail ?? '').trim().toLowerCase();

  if (!isValidEmailAddress(cleanNewEmail)) {
    throw new Error('INVALID_EMAIL');
  }

  if (cleanCurrentEmail && cleanNewEmail === cleanCurrentEmail) {
    throw new Error('SAME_EMAIL');
  }

  const activeAccount = findLocalAccount(
    params.registeredAccounts,
    params.currentUserId,
    cleanCurrentEmail
  );

  const hasCollision = params.registeredAccounts.some((acc) => {
    if (acc === activeAccount) return false;
    return acc.email.trim().toLowerCase() === cleanNewEmail;
  });

  if (hasCollision) {
    throw new Error('EMAIL_ALREADY_EXISTS');
  }

  const updatedAccounts = activeAccount
    ? params.registeredAccounts.map((acc) =>
        acc === activeAccount ? { ...acc, email: cleanNewEmail } : acc
      )
    : params.registeredAccounts;

  return {
    updatedEmail: cleanNewEmail,
    updatedAccounts,
  };
}

export function validateAndPrepareLocalPasswordChange(params: {
  currentUserId: string | null | undefined;
  currentEmail: string | null | undefined;
  currentPassword: string;
  newPassword: string;
  registeredAccounts: LocalRegisteredAccount[];
}): never {
  if (isDemoUserId(params.currentUserId)) {
    throw new Error('DEMO_ACCOUNT_IMMUTABLE');
  }
  if (params.newPassword.length < 6) {
    throw new Error('PASSWORD_TOO_SHORT');
  }
  throw new Error('LOCAL_PASSWORD_STORAGE_DISABLED');
}

function cloneRecord<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function filterOwnedRecords<T extends { user_id?: string | null }>(
  records: ReadonlyArray<T> | undefined,
  ownerId: string
): T[] {
  if (!Array.isArray(records) || !ownerId) return [];
  return records
    .filter((item) => item && item.user_id === ownerId)
    .map((item) => cloneRecord(item));
}

function filterOwnedCompanies(
  companies: ReadonlyArray<CompanyWithOptionalOwner> | undefined,
  ownerId: string
): CompanyWithOptionalOwner[] {
  if (!Array.isArray(companies) || !ownerId) return [];
  return companies
    .filter((c) => c && typeof c.created_by === 'string' && c.created_by === ownerId)
    .map((c) => cloneRecord(c));
}

function resolveArrayCategoryStatus(
  rawValue: ReadonlyArray<unknown> | undefined,
  filteredLength: number,
  explicitState: BackupCategoryLoadState | undefined
): BackupCategoryStatus {
  if (explicitState === 'failed') return 'failed';
  if (explicitState === 'unavailable') return 'unavailable';
  if (!Array.isArray(rawValue)) return 'unavailable';
  return filteredLength > 0 ? 'loaded' : 'empty';
}

function resolveFestivalCategoryStatus(
  loadStatus: FestivalCompensationLoadStatus,
  filteredLength: number,
  explicitState?: BackupCategoryLoadState
): BackupCategoryStatus {
  if (loadStatus === 'load_failed' || explicitState === 'failed') return 'failed';
  if (loadStatus !== 'available' || explicitState === 'unavailable') return 'unavailable';
  return filteredLength > 0 ? 'loaded' : 'empty';
}

function resolveLeavePolicyStatus(
  rawPolicy: LeavePolicySettings | null | undefined,
  explicitState: BackupCategoryLoadState | undefined
): BackupCategoryStatus {
  if (explicitState === 'failed') return 'failed';
  if (explicitState === 'unavailable') return 'unavailable';
  if (rawPolicy === undefined) return 'unavailable';
  return rawPolicy === null ? 'empty' : 'loaded';
}

function collectIncompleteCategories(
  categoryStatus: AccountBackupCategoryAvailability,
  holidayCompensationTarget: number | null
): string[] {
  const incomplete: string[] = [];
  for (const [key, status] of Object.entries(categoryStatus)) {
    if (status === 'failed' || status === 'unavailable') {
      incomplete.push(key);
    }
  }
  if (holidayCompensationTarget === null) {
    incomplete.push('holidayCompensationTarget');
  }
  return incomplete;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function parseMetaCategoryState(
  rawMeta: Record<string, unknown> | null,
  key: BackupTrackedCategoryKey
): BackupCategoryLoadState | undefined {
  const map = rawMeta?.categoryStatus;
  if (!isPlainObject(map)) return undefined;
  const val = map[key];
  if (val === 'failed') return 'failed';
  if (val === 'unavailable') return 'unavailable';
  if (val === 'loaded' || val === 'empty') return 'loaded';
  return undefined;
}

export function buildAccountBackupPayload(params: {
  userId: string;
  email: string;
  language?: LanguagePref;
  publicId?: string | null;
  profile: WorkerProfile;
  attendance: AttendanceRecord[];
  overtime: OvertimeRecord[];
  leaves: LeaveRequest[];
  paySlips: PaySlip[];
  holidayCompensationTarget: number | null;
  notificationPrefs: NotificationPreferences;
  workplaceSettingsVersions?: WorkplaceSettingsVersion[];
  festivalCompensationInputs?: FestivalCompensationInputRecord[];
  festivalCompensationLoadStatus?: FestivalCompensationLoadStatus;
  holidayEvents?: HolidayEvent[];
  leaveRules?: LeaveCategoryRule[];
  leaveAdjustments?: LeaveBalanceAdjustment[];
  leavePolicy?: LeavePolicySettings | null;
  companies?: ReadonlyArray<CompanyWithOptionalOwner>;
  categoryLoadStatus?: AccountBackupCategoryLoadInput;
  exportedAt?: string;
}): AccountBackupPayloadV2 {
  const ownerId = params.userId;
  const loadMap = params.categoryLoadStatus ?? {};
  const festivalLoadStatus: FestivalCompensationLoadStatus =
    params.festivalCompensationLoadStatus ?? 'idle';

  const safePublicId =
    !isDemoUserId(ownerId) && isValidPublicUserId(params.publicId)
      ? params.publicId.trim()
      : undefined;

  const attendance =
    loadMap.attendance === 'failed' || loadMap.attendance === 'unavailable'
      ? []
      : filterOwnedRecords(params.attendance, ownerId);
  const overtime =
    loadMap.overtime === 'failed' || loadMap.overtime === 'unavailable'
      ? []
      : filterOwnedRecords(params.overtime, ownerId);
  const leaves =
    loadMap.leaves === 'failed' || loadMap.leaves === 'unavailable'
      ? []
      : filterOwnedRecords(params.leaves, ownerId);
  const paySlips =
    loadMap.paySlips === 'failed' || loadMap.paySlips === 'unavailable'
      ? []
      : filterOwnedRecords(params.paySlips, ownerId);
  const workplaceSettingsVersions =
    loadMap.workplaceSettingsVersions === 'failed' ||
    loadMap.workplaceSettingsVersions === 'unavailable'
      ? []
      : Array.isArray(params.workplaceSettingsVersions)
        ? cloneRecord(params.workplaceSettingsVersions)
        : [];
  const festivalCompensationInputs =
    festivalLoadStatus === 'available'
      ? filterOwnedRecords(params.festivalCompensationInputs, ownerId)
      : [];
  const holidayEvents =
    loadMap.holidayEvents === 'failed' || loadMap.holidayEvents === 'unavailable'
      ? []
      : filterOwnedRecords(params.holidayEvents, ownerId);
  const leaveRules =
    loadMap.leaveRules === 'failed' || loadMap.leaveRules === 'unavailable'
      ? []
      : filterOwnedRecords(params.leaveRules, ownerId);
  const leaveAdjustments =
    loadMap.leaveAdjustments === 'failed' || loadMap.leaveAdjustments === 'unavailable'
      ? []
      : filterOwnedRecords(params.leaveAdjustments, ownerId);
  const leavePolicy =
    loadMap.leavePolicy === 'failed' || loadMap.leavePolicy === 'unavailable'
      ? null
      : params.leavePolicy
        ? cloneRecord(params.leavePolicy)
        : null;
  const personalCompanies =
    loadMap.personalCompanies === 'failed' || loadMap.personalCompanies === 'unavailable'
      ? []
      : filterOwnedCompanies(params.companies, ownerId);

  const safeTarget =
    typeof params.holidayCompensationTarget === 'number' &&
    Number.isFinite(params.holidayCompensationTarget)
      ? params.holidayCompensationTarget
      : null;

  const categoryStatus: AccountBackupCategoryAvailability = {
    attendance: resolveArrayCategoryStatus(params.attendance, attendance.length, loadMap.attendance),
    overtime: resolveArrayCategoryStatus(params.overtime, overtime.length, loadMap.overtime),
    leaves: resolveArrayCategoryStatus(params.leaves, leaves.length, loadMap.leaves),
    paySlips: resolveArrayCategoryStatus(params.paySlips, paySlips.length, loadMap.paySlips),
    workplaceSettingsVersions: resolveArrayCategoryStatus(
      params.workplaceSettingsVersions,
      workplaceSettingsVersions.length,
      loadMap.workplaceSettingsVersions
    ),
    festivalCompensationInputs: resolveFestivalCategoryStatus(
      festivalLoadStatus,
      festivalCompensationInputs.length
    ),
    holidayEvents: resolveArrayCategoryStatus(
      params.holidayEvents,
      holidayEvents.length,
      loadMap.holidayEvents
    ),
    leaveRules: resolveArrayCategoryStatus(params.leaveRules, leaveRules.length, loadMap.leaveRules),
    leaveAdjustments: resolveArrayCategoryStatus(
      params.leaveAdjustments,
      leaveAdjustments.length,
      loadMap.leaveAdjustments
    ),
    leavePolicy: resolveLeavePolicyStatus(params.leavePolicy, loadMap.leavePolicy),
    personalCompanies: resolveArrayCategoryStatus(
      params.companies,
      personalCompanies.length,
      loadMap.personalCompanies
    ),
  };

  const incompleteCategories = collectIncompleteCategories(categoryStatus, safeTarget);

  return {
    app: 'BetonHisab',
    version: 2,
    exportedAt: params.exportedAt ?? new Date().toISOString(),
    metadata: {
      schemaVersion: 2,
      festivalCompensationLoadStatus: festivalLoadStatus,
      categoryStatus,
      incompleteCategories,
      complete: incompleteCategories.length === 0,
    },
    account: {
      id: ownerId,
      email: params.email,
      role: 'worker',
      ...(params.language ? { language: params.language } : {}),
      ...(safePublicId ? { publicId: safePublicId } : {}),
    },
    profile: cloneRecord(params.profile),
    attendance,
    overtime,
    leaves,
    paySlips,
    holidayCompensationTarget: safeTarget,
    notificationPrefs: cloneRecord(params.notificationPrefs),
    workplaceSettingsVersions,
    festivalCompensationInputs,
    holidayEvents,
    leaveRules,
    leaveAdjustments,
    leavePolicy,
    personalCompanies,
  };
}

/**
 * Safely validates and normalizes exported version-1 or version-2 backup JSON.
 * Never fabricates defaults for missing categories or missing holidayCompensationTarget,
 * and never trusts metadata.complete=true when any required category is missing/unavailable/failed.
 * Note: Read/validation helper only — does not overwrite live account data or canonical Public ID.
 */
export function parseAndNormalizeBackupPayload(raw: unknown): NormalizedAccountBackup {
  if (!isPlainObject(raw)) {
    throw new Error('INVALID_BACKUP_FORMAT');
  }
  const obj = raw;
  if (obj.app !== 'BetonHisab') {
    throw new Error('INVALID_BACKUP_FORMAT');
  }
  const version = obj.version;
  if (version !== 1 && version !== 2) {
    throw new Error('UNSUPPORTED_BACKUP_VERSION');
  }
  if (!isPlainObject(obj.account) || typeof obj.account.id !== 'string' || !obj.account.id.trim()) {
    throw new Error('INVALID_BACKUP_FORMAT');
  }
  const account = obj.account;
  if (!isPlainObject(obj.profile)) {
    throw new Error('INVALID_BACKUP_FORMAT');
  }
  const ownerId = account.id as string;
  const requiredCoreArrays = ['attendance', 'overtime', 'leaves', 'paySlips'] as const;
  for (const key of requiredCoreArrays) {
    if (!Array.isArray(obj[key])) {
      throw new Error('INVALID_BACKUP_FORMAT');
    }
  }
  if (!isPlainObject(obj.notificationPrefs)) {
    throw new Error('INVALID_BACKUP_FORMAT');
  }

  let rawMeta: Record<string, unknown> | null = null;
  let festivalStatus: FestivalCompensationLoadStatus = 'idle';

  if (version === 2) {
    if (!isPlainObject(obj.metadata)) {
      throw new Error('INVALID_BACKUP_FORMAT');
    }
    rawMeta = obj.metadata;

    if (rawMeta.schemaVersion !== 2) {
      throw new Error('INVALID_BACKUP_FORMAT');
    }

    const rawFestStatus = rawMeta.festivalCompensationLoadStatus;
    if (
      rawFestStatus !== 'idle' &&
      rawFestStatus !== 'loading' &&
      rawFestStatus !== 'available' &&
      rawFestStatus !== 'load_failed' &&
      rawFestStatus !== 'migration_pending'
    ) {
      throw new Error('INVALID_BACKUP_FORMAT');
    }
    festivalStatus = rawFestStatus;

    if (!isPlainObject(rawMeta.categoryStatus)) {
      throw new Error('INVALID_BACKUP_FORMAT');
    }
    const requiredTrackedCategories: ReadonlyArray<BackupTrackedCategoryKey> = [
      'attendance',
      'overtime',
      'leaves',
      'paySlips',
      'workplaceSettingsVersions',
      'festivalCompensationInputs',
      'holidayEvents',
      'leaveRules',
      'leaveAdjustments',
      'leavePolicy',
      'personalCompanies',
    ];
    for (const key of requiredTrackedCategories) {
      if (!Object.prototype.hasOwnProperty.call(rawMeta.categoryStatus, key)) {
        throw new Error('INVALID_BACKUP_FORMAT');
      }
      const statusVal = rawMeta.categoryStatus[key];
      if (
        statusVal !== 'loaded' &&
        statusVal !== 'empty' &&
        statusVal !== 'unavailable' &&
        statusVal !== 'failed'
      ) {
        throw new Error('INVALID_BACKUP_FORMAT');
      }
    }

    if (
      !Array.isArray(rawMeta.incompleteCategories) ||
      !rawMeta.incompleteCategories.every((entry) => typeof entry === 'string')
    ) {
      throw new Error('INVALID_BACKUP_FORMAT');
    }

    if (typeof rawMeta.complete !== 'boolean') {
      throw new Error('INVALID_BACKUP_FORMAT');
    }
  }

  const safeTarget =
    typeof obj.holidayCompensationTarget === 'number' &&
    Number.isFinite(obj.holidayCompensationTarget)
      ? obj.holidayCompensationTarget
      : null;

  const attendance = filterOwnedRecords(obj.attendance as AttendanceRecord[], ownerId);
  const overtime = filterOwnedRecords(obj.overtime as OvertimeRecord[], ownerId);
  const leaves = filterOwnedRecords(obj.leaves as LeaveRequest[], ownerId);
  const paySlips = filterOwnedRecords(obj.paySlips as PaySlip[], ownerId);

  const hasWorkplaceArr = Array.isArray(obj.workplaceSettingsVersions);
  const workplaceSettingsVersions = hasWorkplaceArr
    ? cloneRecord(obj.workplaceSettingsVersions as WorkplaceSettingsVersion[])
    : [];

  const hasFestivalArr = version === 2 && Array.isArray(obj.festivalCompensationInputs);
  const festivalCompensationInputs = hasFestivalArr
    ? filterOwnedRecords(
        obj.festivalCompensationInputs as FestivalCompensationInputRecord[],
        ownerId
      )
    : [];

  const hasHolidayArr = version === 2 && Array.isArray(obj.holidayEvents);
  const holidayEvents = hasHolidayArr
    ? filterOwnedRecords(obj.holidayEvents as HolidayEvent[], ownerId)
    : [];

  const hasLeaveRulesArr = version === 2 && Array.isArray(obj.leaveRules);
  const leaveRules = hasLeaveRulesArr
    ? filterOwnedRecords(obj.leaveRules as LeaveCategoryRule[], ownerId)
    : [];

  const hasLeaveAdjArr = version === 2 && Array.isArray(obj.leaveAdjustments);
  const leaveAdjustments = hasLeaveAdjArr
    ? filterOwnedRecords(obj.leaveAdjustments as LeaveBalanceAdjustment[], ownerId)
    : [];

  const hasLeavePolicyKey =
    version === 2 &&
    Object.prototype.hasOwnProperty.call(obj, 'leavePolicy') &&
    (obj.leavePolicy === null || isPlainObject(obj.leavePolicy));
  const leavePolicy =
    hasLeavePolicyKey && obj.leavePolicy !== null
      ? cloneRecord(obj.leavePolicy as LeavePolicySettings)
      : null;

  const hasPersonalCompaniesArr = version === 2 && Array.isArray(obj.personalCompanies);
  const personalCompanies = hasPersonalCompaniesArr
    ? filterOwnedCompanies(obj.personalCompanies as CompanyWithOptionalOwner[], ownerId)
    : [];

  const categoryStatus: AccountBackupCategoryAvailability = {
    attendance: resolveArrayCategoryStatus(
      obj.attendance as AttendanceRecord[],
      attendance.length,
      parseMetaCategoryState(rawMeta, 'attendance')
    ),
    overtime: resolveArrayCategoryStatus(
      obj.overtime as OvertimeRecord[],
      overtime.length,
      parseMetaCategoryState(rawMeta, 'overtime')
    ),
    leaves: resolveArrayCategoryStatus(
      obj.leaves as LeaveRequest[],
      leaves.length,
      parseMetaCategoryState(rawMeta, 'leaves')
    ),
    paySlips: resolveArrayCategoryStatus(
      obj.paySlips as PaySlip[],
      paySlips.length,
      parseMetaCategoryState(rawMeta, 'paySlips')
    ),
    workplaceSettingsVersions: hasWorkplaceArr
      ? resolveArrayCategoryStatus(
          workplaceSettingsVersions,
          workplaceSettingsVersions.length,
          parseMetaCategoryState(rawMeta, 'workplaceSettingsVersions')
        )
      : 'unavailable',
    festivalCompensationInputs: (() => {
      const festivalDeclaredState = parseMetaCategoryState(rawMeta, 'festivalCompensationInputs');
      if (version !== 2) return 'unavailable';
      if (!hasFestivalArr) {
        return festivalStatus === 'load_failed' || festivalDeclaredState === 'failed'
          ? 'failed'
          : 'unavailable';
      }
      return resolveFestivalCategoryStatus(
        festivalStatus,
        festivalCompensationInputs.length,
        festivalDeclaredState
      );
    })(),
    holidayEvents: hasHolidayArr
      ? resolveArrayCategoryStatus(
          holidayEvents,
          holidayEvents.length,
          parseMetaCategoryState(rawMeta, 'holidayEvents')
        )
      : 'unavailable',
    leaveRules: hasLeaveRulesArr
      ? resolveArrayCategoryStatus(
          leaveRules,
          leaveRules.length,
          parseMetaCategoryState(rawMeta, 'leaveRules')
        )
      : 'unavailable',
    leaveAdjustments: hasLeaveAdjArr
      ? resolveArrayCategoryStatus(
          leaveAdjustments,
          leaveAdjustments.length,
          parseMetaCategoryState(rawMeta, 'leaveAdjustments')
        )
      : 'unavailable',
    leavePolicy: hasLeavePolicyKey
      ? resolveLeavePolicyStatus(leavePolicy, parseMetaCategoryState(rawMeta, 'leavePolicy'))
      : 'unavailable',
    personalCompanies: hasPersonalCompaniesArr
      ? resolveArrayCategoryStatus(
          personalCompanies,
          personalCompanies.length,
          parseMetaCategoryState(rawMeta, 'personalCompanies')
        )
      : 'unavailable',
  };

  const declaredIncomplete =
    version === 2 && Array.isArray(rawMeta?.incompleteCategories)
      ? (rawMeta.incompleteCategories as string[])
      : [];
  const incompleteCategories = Array.from(
    new Set([...collectIncompleteCategories(categoryStatus, safeTarget), ...declaredIncomplete])
  );
  const metaDeclaredIncomplete = version === 2 && rawMeta?.complete === false;
  const isComplete =
    version === 2 && !metaDeclaredIncomplete && incompleteCategories.length === 0;

  const safePublicId =
    !isDemoUserId(ownerId) && isValidPublicUserId(account.publicId)
      ? (account.publicId as string).trim()
      : undefined;

  return {
    app: 'BetonHisab',
    version: 2,
    sourceVersion: version,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : '',
    metadata: {
      schemaVersion: 2,
      festivalCompensationLoadStatus: festivalStatus,
      categoryStatus,
      incompleteCategories,
      complete: isComplete,
    },
    account: {
      id: ownerId,
      email: typeof account.email === 'string' ? account.email : '',
      role: 'worker',
      ...(account.language === 'bn' || account.language === 'en' ? { language: account.language } : {}),
      ...(safePublicId ? { publicId: safePublicId } : {}),
    },
    profile: cloneRecord(obj.profile as unknown as WorkerProfile),
    attendance,
    overtime,
    leaves,
    paySlips,
    holidayCompensationTarget: safeTarget,
    notificationPrefs: cloneRecord(obj.notificationPrefs as unknown as NotificationPreferences),
    workplaceSettingsVersions,
    festivalCompensationInputs,
    holidayEvents,
    leaveRules,
    leaveAdjustments,
    leavePolicy,
    personalCompanies,
  };
}

export function formatBackupFilename(dateIso: string): string {
  const safeDate = dateIso.replace(/[^0-9-]/g, '').slice(0, 10) || 'backup';
  return `BetonHisab_Backup_${safeDate}.json`;
}
