import type {
  AttendanceRecord,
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

export interface AccountBackupPayload {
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

export function buildAccountBackupPayload(params: {
  userId: string;
  email: string;
  profile: WorkerProfile;
  attendance: AttendanceRecord[];
  overtime: OvertimeRecord[];
  leaves: LeaveRequest[];
  paySlips: PaySlip[];
  holidayCompensationTarget: number;
  notificationPrefs: NotificationPreferences;
  workplaceSettingsVersions?: WorkplaceSettingsVersion[];
  exportedAt?: string;
}): AccountBackupPayload {
  return {
    app: 'BetonHisab',
    version: 1,
    exportedAt: params.exportedAt ?? new Date().toISOString(),
    account: {
      id: params.userId,
      email: params.email,
      role: 'worker',
    },
    profile: params.profile,
    attendance: params.attendance,
    overtime: params.overtime,
    leaves: params.leaves,
    paySlips: params.paySlips,
    holidayCompensationTarget: params.holidayCompensationTarget,
    notificationPrefs: params.notificationPrefs,
    ...(params.workplaceSettingsVersions
      ? { workplaceSettingsVersions: params.workplaceSettingsVersions }
      : {}),
  };
}

export function formatBackupFilename(dateIso: string): string {
  const safeDate = dateIso.replace(/[^0-9-]/g, '').slice(0, 10) || 'backup';
  return `BetonHisab_Backup_${safeDate}.json`;
}
