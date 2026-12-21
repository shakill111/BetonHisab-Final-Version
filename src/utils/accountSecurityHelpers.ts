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
  /** False if any cloud-backed category failed to load when exported. */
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
  };
  profile: WorkerProfile;
  attendance: AttendanceRecord[];
  overtime: OvertimeRecord[];
  leaves: LeaveRequest[];
  paySlips: PaySlip[];
  holidayCompensationTarget: number;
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

export function buildAccountBackupPayload(params: {
  userId: string;
  email: string;
  language?: LanguagePref;
  profile: WorkerProfile;
  attendance: AttendanceRecord[];
  overtime: OvertimeRecord[];
  leaves: LeaveRequest[];
  paySlips: PaySlip[];
  holidayCompensationTarget: number;
  notificationPrefs: NotificationPreferences;
  workplaceSettingsVersions?: WorkplaceSettingsVersion[];
  festivalCompensationInputs?: FestivalCompensationInputRecord[];
  festivalCompensationLoadStatus?: FestivalCompensationLoadStatus;
  holidayEvents?: HolidayEvent[];
  leaveRules?: LeaveCategoryRule[];
  leaveAdjustments?: LeaveBalanceAdjustment[];
  leavePolicy?: LeavePolicySettings | null;
  companies?: ReadonlyArray<CompanyWithOptionalOwner>;
  exportedAt?: string;
}): AccountBackupPayloadV2 {
  const ownerId = params.userId;
  const festivalLoadStatus: FestivalCompensationLoadStatus =
    params.festivalCompensationLoadStatus ?? 'idle';
  const isComplete = festivalLoadStatus !== 'load_failed' && festivalLoadStatus !== 'loading';

  return {
    app: 'BetonHisab',
    version: 2,
    exportedAt: params.exportedAt ?? new Date().toISOString(),
    metadata: {
      schemaVersion: 2,
      festivalCompensationLoadStatus: festivalLoadStatus,
      complete: isComplete,
    },
    account: {
      id: ownerId,
      email: params.email,
      role: 'worker',
      ...(params.language ? { language: params.language } : {}),
    },
    profile: cloneRecord(params.profile),
    attendance: filterOwnedRecords(params.attendance, ownerId),
    overtime: filterOwnedRecords(params.overtime, ownerId),
    leaves: filterOwnedRecords(params.leaves, ownerId),
    paySlips: filterOwnedRecords(params.paySlips, ownerId),
    holidayCompensationTarget: params.holidayCompensationTarget,
    notificationPrefs: cloneRecord(params.notificationPrefs),
    workplaceSettingsVersions: Array.isArray(params.workplaceSettingsVersions)
      ? cloneRecord(params.workplaceSettingsVersions)
      : [],
    festivalCompensationInputs: filterOwnedRecords(params.festivalCompensationInputs, ownerId),
    holidayEvents: filterOwnedRecords(params.holidayEvents, ownerId),
    leaveRules: filterOwnedRecords(params.leaveRules, ownerId),
    leaveAdjustments: filterOwnedRecords(params.leaveAdjustments, ownerId),
    leavePolicy: params.leavePolicy ? cloneRecord(params.leavePolicy) : null,
    personalCompanies: filterOwnedCompanies(params.companies, ownerId),
  };
}

/**
 * Safely validates and normalizes exported version-1 or version-2 backup JSON
 * without fabricating defaults for absent v2 categories.
 * Note: Read/validation helper only — does not silently overwrite live account data.
 */
export function parseAndNormalizeBackupPayload(raw: unknown): NormalizedAccountBackup {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('INVALID_BACKUP_FORMAT');
  }
  const obj = raw as Record<string, unknown>;
  if (obj.app !== 'BetonHisab') {
    throw new Error('INVALID_BACKUP_FORMAT');
  }
  const version = obj.version;
  if (version !== 1 && version !== 2) {
    throw new Error('UNSUPPORTED_BACKUP_VERSION');
  }
  const account = obj.account as Record<string, unknown> | null | undefined;
  if (!account || typeof account !== 'object' || typeof account.id !== 'string' || !account.id.trim()) {
    throw new Error('INVALID_BACKUP_FORMAT');
  }
  const profile = obj.profile;
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) {
    throw new Error('INVALID_BACKUP_FORMAT');
  }
  const ownerId = account.id;
  const requiredArrays = ['attendance', 'overtime', 'leaves', 'paySlips'] as const;
  for (const key of requiredArrays) {
    if (!Array.isArray(obj[key])) {
      throw new Error('INVALID_BACKUP_FORMAT');
    }
  }
  if (!obj.notificationPrefs || typeof obj.notificationPrefs !== 'object' || Array.isArray(obj.notificationPrefs)) {
    throw new Error('INVALID_BACKUP_FORMAT');
  }

  const rawMeta =
    version === 2 && obj.metadata && typeof obj.metadata === 'object' && !Array.isArray(obj.metadata)
      ? (obj.metadata as Record<string, unknown>)
      : null;
  const festivalStatus: FestivalCompensationLoadStatus =
    rawMeta &&
    (rawMeta.festivalCompensationLoadStatus === 'idle' ||
      rawMeta.festivalCompensationLoadStatus === 'loading' ||
      rawMeta.festivalCompensationLoadStatus === 'available' ||
      rawMeta.festivalCompensationLoadStatus === 'load_failed' ||
      rawMeta.festivalCompensationLoadStatus === 'migration_pending')
      ? rawMeta.festivalCompensationLoadStatus
      : 'idle';

  const rawLeavePolicy =
    version === 2 && obj.leavePolicy && typeof obj.leavePolicy === 'object' && !Array.isArray(obj.leavePolicy)
      ? cloneRecord(obj.leavePolicy as LeavePolicySettings)
      : null;

  return {
    app: 'BetonHisab',
    version: 2,
    sourceVersion: version,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : '',
    metadata: {
      schemaVersion: 2,
      festivalCompensationLoadStatus: festivalStatus,
      complete:
        version === 2
          ? Boolean(rawMeta?.complete ?? (festivalStatus !== 'load_failed' && festivalStatus !== 'loading'))
          : false,
    },
    account: {
      id: ownerId,
      email: typeof account.email === 'string' ? account.email : '',
      role: 'worker',
      ...(account.language === 'bn' || account.language === 'en' ? { language: account.language } : {}),
    },
    profile: cloneRecord(profile as WorkerProfile),
    attendance: filterOwnedRecords(obj.attendance as AttendanceRecord[], ownerId),
    overtime: filterOwnedRecords(obj.overtime as OvertimeRecord[], ownerId),
    leaves: filterOwnedRecords(obj.leaves as LeaveRequest[], ownerId),
    paySlips: filterOwnedRecords(obj.paySlips as PaySlip[], ownerId),
    holidayCompensationTarget:
      typeof obj.holidayCompensationTarget === 'number' && Number.isFinite(obj.holidayCompensationTarget)
        ? obj.holidayCompensationTarget
        : 0,
    notificationPrefs: cloneRecord(obj.notificationPrefs as NotificationPreferences),
    workplaceSettingsVersions: Array.isArray(obj.workplaceSettingsVersions)
      ? cloneRecord(obj.workplaceSettingsVersions as WorkplaceSettingsVersion[])
      : [],
    festivalCompensationInputs:
      version === 2
        ? filterOwnedRecords(
            obj.festivalCompensationInputs as FestivalCompensationInputRecord[] | undefined,
            ownerId
          )
        : [],
    holidayEvents:
      version === 2
        ? filterOwnedRecords(obj.holidayEvents as HolidayEvent[] | undefined, ownerId)
        : [],
    leaveRules:
      version === 2
        ? filterOwnedRecords(obj.leaveRules as LeaveCategoryRule[] | undefined, ownerId)
        : [],
    leaveAdjustments:
      version === 2
        ? filterOwnedRecords(obj.leaveAdjustments as LeaveBalanceAdjustment[] | undefined, ownerId)
        : [],
    leavePolicy: rawLeavePolicy,
    personalCompanies:
      version === 2
        ? filterOwnedCompanies(obj.personalCompanies as CompanyWithOptionalOwner[] | undefined, ownerId)
        : [],
  };
}

export function formatBackupFilename(dateIso: string): string {
  const safeDate = dateIso.replace(/[^0-9-]/g, '').slice(0, 10) || 'backup';
  return `BetonHisab_Backup_${safeDate}.json`;
}
