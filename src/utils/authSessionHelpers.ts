import {
  INITIAL_ADS,
  INITIAL_COMPANIES,
  OFFICIAL_HELPLINES,
  RMG_2026_GRADES,
  createInitialSeedData,
  getDefaultDesignationIdForGrade,
  getGradesForSchedule,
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
import { resolveLegacyRecordsOwnership } from './salaryCore';

export const DEMO_WORKER_ID = 'worker-local-01';
export const DEMO_WORKER_EMAIL = 'rahima.worker@betonhisab.bd';

export const LEGACY_STORAGE_KEY_V2 = 'betonhisab_rmg_state_v2';
export const LEGACY_STORAGE_KEY_V1 = 'shromikmate_rmg_state_v2';
export const USER_CACHE_PREFIX = 'betonhisab_cache_v3_';
export const NON_SENSITIVE_PREFS_KEY = 'betonhisab_prefs_v1';
export const LEGACY_ACCOUNTS_KEY = 'betonhisab_legacy_accounts_v1';
export const ACTIVE_SESSION_HINT_KEY = 'betonhisab_active_uid_v1';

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
  nonSensitiveLanguage: LanguagePref | null;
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
      nonSensitiveLanguage,
    };
  }

  const defaultState = createDefaultPersistedState();
  const parsedProfile =
    parsed.profile && typeof parsed.profile === 'object'
      ? (parsed.profile as Partial<WorkerProfile>)
      : {};
  const hydratedProfile: WorkerProfile = {
    ...defaultState.profile,
    ...parsedProfile,
    id: parsedProfile.id || userId,
    wage_schedule_id: 'rmg-2026',
    designation:
      parsedProfile.designation ??
      getDefaultDesignationIdForGrade(parsedProfile.grade_id ?? defaultState.profile.grade_id),
    gender: normalizeGender(parsedProfile.gender),
    height: typeof parsedProfile.height === 'string' ? parsedProfile.height : '',
    weight:
      typeof parsedProfile.weight === 'number' && Number.isFinite(parsedProfile.weight)
        ? parsedProfile.weight
        : null,
    address: typeof parsedProfile.address === 'string' ? parsedProfile.address : '',
  };

  const sanitizedUser: AppUser = {
    id: userId,
    email: typeof parsedUser?.email === 'string' ? parsedUser.email.trim().toLowerCase() : '',
    role: 'worker',
    language_pref: nonSensitiveLanguage ?? 'bn',
  };

  // Safely bind missing-user_id legacy rows to the verified legacy owner;
  // never reassign or delete foreign-owned records (quarantine instead).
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
  const slipRes = resolveLegacyRecordsOwnership(
    Array.isArray(parsed.paySlips) ? (parsed.paySlips as PaySlip[]) : [],
    userId
  );
  const quarantinedRecordCount =
    attRes.quarantined.length +
    otRes.quarantined.length +
    leaveRes.quarantined.length +
    holidayRes.quarantined.length +
    slipRes.quarantined.length;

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
    leaveRules: Array.isArray(parsed.leaveRules) ? (parsed.leaveRules as LeaveCategoryRule[]) : [],
    leaveAdjustments: Array.isArray(parsed.leaveAdjustments)
      ? (parsed.leaveAdjustments as LeaveBalanceAdjustment[])
      : [],
    leavePolicy:
      parsed.leavePolicy && typeof parsed.leavePolicy === 'object'
        ? { ...createDefaultLeavePolicySettings(), ...(parsed.leavePolicy as Partial<LeavePolicySettings>) }
        : createDefaultLeavePolicySettings(),
    paySlips: slipRes.owned,
    companies: Array.isArray(parsed.companies) && parsed.companies.length > 0
      ? (parsed.companies as Company[])
      : defaultState.companies,
    grades: getGradesForSchedule('rmg-2026'),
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
    nonSensitiveLanguage,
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
    grades: RMG_2026_GRADES,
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
    grades: RMG_2026_GRADES,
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
