import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Bell, Wallet } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  INITIAL_COMPANIES,
  OFFICIAL_HELPLINES,
  RMG_2026_GRADES,
  getDefaultDesignationIdForGrade,
} from '../data/rmgReference';
import { matchesNotificationTarget } from '../utils/adminOperationsHelpers';
import i18nConfig from '../i18n';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type {
  AdPlacement,
  AppNotification,
  AppUser,
  AttendanceDutyType,
  AttendanceRecord,
  AttendanceStatus,
  Company,
  FestivalCompLoadErrorKind,
  FestivalCompensationInputRecord,
  FestivalCompensationLoadStatus,
  Gender,
  Helpline,
  HolidayEvent,
  LanguagePref,
  LeaveBalanceAdjustment,
  LeaveCategoryRule,
  LeaveDayPortion,
  LeavePolicySettings,
  LeaveRequest,
  LeaveStatus,
  LeaveType,
  NotificationPreferences,
  NotificationType,
  OvertimeDutyType,
  OvertimeEntryMethod,
  OvertimeRecord,
  PaySlip,
  UserRole,
  WageGrade,
  WageScheduleId,
  WorkerProfile,
  WorkplaceSettingsVersion,
} from '../types/rmg';
import {
  OVERTIME_CALCULATION_VERSION,
  type ResolvedWorkplaceSettings,
  bindLegacyLocalVersionsToOwner,
  canDeleteCompensationVersion,
  canModifyCompensationVersion,
  createCompensationVersionFromProfileChange,
  detectEffectiveDateOverlaps,
  filterCloudVersionsByOwner,
  getNextMonthStartIso,
  hasCompensationDiffAgainstTargetDate,
  hasCompensationProfileChanged,
  isImmutableTriggerError,
  loadUserDobFromStorage,
  loadWorkplaceSettingsVersions,
  mapSupabaseRowToWorkplaceVersion,
  mapWorkplaceVersionToSupabaseRow,
  mergeCloudAndLocalWorkplaceVersions,
  recalculateUnlockedMonthOvertimeSnapshots,
  resolveCompensationForDate,
  resolveWorkplaceSettingsForDate,
  saveUserDobToStorage,
  saveWorkplaceSettingsVersions,
  upsertWorkplaceSettingsVersion,
} from '../utils/workplaceSettingsResolver';
import { isValidIsoDateString, resolveAlternativeHolidayStatus } from '../utils/fridayDutyEngine';
import {
  applyLeaveStatusTransition,
  createDefaultLeavePolicySettings,
  getLeaveRecordDayCount,
  getLeaveRecordYear,
} from '../utils/leaveHolidayEngine';
import type { FestivalSec119WageBasisInput } from '../utils/festivalHolidayEngine';
import {
  type FestivalCompensationDraftInput,
  applyFestivalCompHydrationToRecords,
  buildFestivalCompensationInputsByDate,
  mapCompensationRecordToSupabasePayload,
  mapSupabaseRowToCompensationRecord,
  resolveFestivalCompHydrationResult,
  validateFestivalCompensationInput,
} from '../utils/festivalCompensationHelpers';
import {
  DEFAULT_NIGHT_BILL_BDT,
  DEFAULT_SNACK_BILL_BDT,
  calculateDailyOtAmount,
  countCompletedHolidayAdjustments,
  resolveEffectiveHourlyOtRate,
} from '../utils/calculations';
import { compareIsoDates, getCurrentMonthYear, getTodayIsoDate } from '../utils/dateHelpers';
import {
  matchesScopedUser,
  normalizeOvertimeRecord,
  normalizePaySlipRecord,
} from '../utils/salaryCore';
import {
  dispatchBrowserPushNotification,
  evaluateAutomatedReminders,
  getNotificationLocalizedText,
  type ReminderTracker,
} from '../utils/notificationEngine';

import {
  buildSupabaseProfilePayload,
  createBlankProfile,
  extractProfileMeta,
  isUuid,
  mergeHydratedProfile,
  normalizeGender,
  parseProfileMeta,
} from '../utils/profileHydrationHelpers';
import {
  type ProfileSaveResult,
  areNamesDuplicate,
  isSafeImageUrl,
  isValidIsoDate,
  sanitizeNonNegativeNumber,
  sanitizePositiveOrNull,
} from '../utils/profileValidation';
import {
  type BranchPersistResult,
  type CompanyPersistResult,
  type ProfilePersistenceClient,
  createProfileWriteCoordinator,
  persistProfileSnapshotToSupabase,
} from '../utils/profilePersistenceQueue';
import {
  type AttendanceSaveResult,
  commitOwnerScopedState,
  executeAttendanceAndOtSave,
  executeOvertimeOnlySave,
} from '../utils/attendancePersistenceCoordinator';
import { recordCloudFailure } from '../utils/pwaLifecycle';
import {
  enqueueOfflineSyncOp,
  isLikelyNetworkError,
  readOfflineSyncQueue,
} from '../utils/offlineSyncQueue';
import { replayOfflineSyncQueue } from '../services/offlineSyncService';
import {
  type CompanyCloudClient,
  type CompanyWithProvenance,
  createCompanyPersistenceCoordinator,
  executeAddCompanyBranch,
  executeAddCustomCompany,
  mergeUniqueBranches,
} from '../utils/companyPersistenceCoordinator';
import {
  type LocalRegisteredAccount,
  type PersistedAppState,
  ACTIVE_SESSION_HINT_KEY,
  DEMO_WORKER_ID,
  LEGACY_ACCOUNTS_KEY,
  NON_SENSITIVE_PREFS_KEY,
  buildCleanSignedOutState,
  buildDemoSessionState,
  createDefaultNotificationPrefs,
  createDefaultPersistedState,
  executeLegacyStorageMigration,
  extractScopedUserCache,
  getUserCacheKey,
  hasEmailPasswordIdentity,
  hasUrlPasswordRecoverySignal,
  isDemoUserId,
  isSupabaseSameUser,
  isTransientAuthError,
  clearPendingAuthLanguage,
  markPendingAuthLanguage,
  normalizeLanguagePref,
  readNonSensitiveLanguage,
  readPendingAuthLanguage,
  resolveHydratedLanguagePref,
  shouldClearOnSupabaseSignedOut,
  shouldSkipDuplicateHydration,
  stripPasswordsFromAccount,
  writeNonSensitiveLanguagePref,
} from '../utils/authSessionHelpers';
import {
  type AccountBackupCategoryLoadInput,
  assertAuthenticatedSupabaseMutation,
  extractSupabaseErrorMessage,
  isValidPublicUserId,
  shouldRequireCurrentPasswordForChange,
  validateAndPrepareLocalEmailChange,
} from '../utils/accountSecurityHelpers';
import { isValidEmailAddress } from '../utils/passwordStrength';
import {
  DEFAULT_LEGAL_WAGE_SCHEDULE_ID,
  normalizeEmploymentCategory,
  normalizeWageScheduleId,
} from '../utils/wageScheduleResolver';
import {
  getCategoryGradesForSchedule,
  resolveGradeForCategoryDisplay,
} from '../utils/wageExperienceHelpers';

type PersistedState = PersistedAppState;

const VALID_NOTIFICATION_TYPES: ReadonlySet<NotificationType> = new Set([
  'general',
  'ot',
  'salary',
  'attendance',
  'holiday',
]);

function normalizeNotification(raw: unknown): AppNotification | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const id = typeof row.id === 'string' && row.id ? row.id : '';
  if (!id) return null;
  const title = typeof row.title === 'string' ? row.title : '';
  const message =
    typeof row.message === 'string'
      ? row.message
      : typeof row.body === 'string'
        ? row.body
        : '';
  const rawType = typeof row.type === 'string' ? (row.type as NotificationType) : 'general';
  const type: NotificationType = VALID_NOTIFICATION_TYPES.has(rawType) ? rawType : 'general';
  const createdAt =
    typeof row.created_at === 'string' && row.created_at
      ? row.created_at
      : typeof row.date === 'string' && row.date
        ? row.date
        : getTodayIsoDate();

  return {
    id,
    user_id: typeof row.user_id === 'string' ? row.user_id : null,
    title,
    title_bn: typeof row.title_bn === 'string' && row.title_bn ? row.title_bn : title,
    message,
    message_bn: typeof row.message_bn === 'string' && row.message_bn ? row.message_bn : message,
    type,
    is_read:
      typeof row.is_read === 'boolean'
        ? row.is_read
        : typeof row.read === 'boolean'
          ? row.read
          : false,
    is_global: Boolean(row.is_global),
    target_scope:
      row.target_scope === 'global' ||
      row.target_scope === 'user' ||
      row.target_scope === 'company' ||
      row.target_scope === 'grade' ||
      row.target_scope === 'area'
        ? row.target_scope
        : Boolean(row.is_global)
          ? 'global'
          : 'user',
    target_filter:
      row.target_filter && typeof row.target_filter === 'object' && !Array.isArray(row.target_filter)
        ? (row.target_filter as AppNotification['target_filter'])
        : undefined,
    created_at: createdAt,
  };
}

function readMigratedLegacyAccounts(): LocalRegisteredAccount[] {
  try {
    const raw = localStorage.getItem(LEGACY_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(stripPasswordsFromAccount)
      .filter((acc): acc is LocalRegisteredAccount => acc !== null);
  } catch {
    return [];
  }
}

function saveMigratedLegacyAccounts(accounts: LocalRegisteredAccount[]): void {
  try {
    const sanitized = accounts
      .map(stripPasswordsFromAccount)
      .filter((acc): acc is LocalRegisteredAccount => acc !== null);
    localStorage.setItem(LEGACY_ACCOUNTS_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore storage quota issues
  }
}

function writeNonSensitiveLanguage(lang: LanguagePref): void {
  if (typeof window === 'undefined') return;
  writeNonSensitiveLanguagePref(window.localStorage, lang);
}

function writeScopedUserCache(userId: string, state: PersistedState): void {
  if (!userId) return;
  try {
    const payload = extractScopedUserCache(state);
    localStorage.setItem(getUserCacheKey(userId), JSON.stringify(payload));
    localStorage.setItem(ACTIVE_SESSION_HINT_KEY, userId);
  } catch {
    // Ignore storage quota issues
  }
}

function removeScopedUserCache(userId: string | null | undefined): void {
  if (!userId) return;
  try {
    localStorage.removeItem(getUserCacheKey(userId));
  } catch {
    // Ignore storage errors
  }
}

function clearActiveSessionHint(): void {
  try {
    localStorage.removeItem(ACTIVE_SESSION_HINT_KEY);
  } catch {
    // Ignore storage errors
  }
}

function hydratePersistedStatePayload(
  parsed: Partial<PersistedState>,
  defaultState: PersistedState,
  legacyAccounts: LocalRegisteredAccount[]
): PersistedState {
  const dismissedSet = new Set(
    Array.isArray(parsed.dismissedNotificationIds) ? parsed.dismissedNotificationIds : []
  );
  const readGlobalSet = new Set(
    Array.isArray(parsed.readGlobalNotificationIds) ? parsed.readGlobalNotificationIds : []
  );
  const normalizedNotifications = Array.isArray(parsed.notifications)
    ? parsed.notifications
        .map(normalizeNotification)
        .filter((n): n is AppNotification => n !== null)
        .filter((n) => !dismissedSet.has(n.id))
        .map((n) => (n.is_global && readGlobalSet.has(n.id) ? { ...n, is_read: true } : n))
    : defaultState.notifications;

  const sanitizedUser: AppUser | null = parsed.user
    ? {
        ...parsed.user,
        role: 'worker',
      }
    : null;

  const parsedProfile = parsed.profile;
  const inferredScheduleId: WageScheduleId =
    normalizeWageScheduleId(parsedProfile?.wage_schedule_id) ?? DEFAULT_LEGAL_WAGE_SCHEDULE_ID;

  const inferredCategory = normalizeEmploymentCategory(parsedProfile?.employment_category);
  const hydratedProfile: WorkerProfile = {
    ...defaultState.profile,
    ...(parsedProfile ?? {}),
    join_date: isValidIsoDate(parsedProfile?.join_date)
      ? parsedProfile.join_date.trim()
      : defaultState.profile.join_date,
    wage_schedule_id: inferredScheduleId,
    employment_category: inferredCategory,
    designation:
      parsedProfile?.designation ??
      (inferredCategory === 'employee'
        ? ''
        : getDefaultDesignationIdForGrade(parsedProfile?.grade_id ?? defaultState.profile.grade_id)),
    gender: normalizeGender(parsedProfile?.gender),
    height: typeof parsedProfile?.height === 'string' ? parsedProfile.height : '',
    weight: sanitizePositiveOrNull(parsedProfile?.weight),
    address: typeof parsedProfile?.address === 'string' ? parsedProfile.address : '',
    base_salary: sanitizeNonNegativeNumber(
      parsedProfile?.base_salary,
      defaultState.profile.base_salary
    ),
    contract_basic_wage: sanitizePositiveOrNull(parsedProfile?.contract_basic_wage),
    custom_ot_rate: sanitizePositiveOrNull(parsedProfile?.custom_ot_rate),
    snack_bill_rate: sanitizeNonNegativeNumber(
      parsedProfile?.snack_bill_rate,
      DEFAULT_SNACK_BILL_BDT
    ),
    night_bill_rate: sanitizeNonNegativeNumber(
      parsedProfile?.night_bill_rate,
      DEFAULT_NIGHT_BILL_BDT
    ),
    dearness_allowance: sanitizeNonNegativeNumber(parsedProfile?.dearness_allowance, 0),
    attendance_bonus: sanitizeNonNegativeNumber(
      parsedProfile?.attendance_bonus,
      defaultState.profile.attendance_bonus
    ),
    target_bonus: sanitizeNonNegativeNumber(parsedProfile?.target_bonus, 0),
    festival_bonus: sanitizeNonNegativeNumber(parsedProfile?.festival_bonus, 0),
    photo_url: isSafeImageUrl(parsedProfile?.photo_url) ? (parsedProfile?.photo_url ?? '').trim() : '',
  };

  return {
    ...defaultState,
    ...parsed,
    user: sanitizedUser,
    registeredAccounts: legacyAccounts,
    profile: hydratedProfile,
    companies: parsed.companies?.length ? parsed.companies : defaultState.companies,
    grades: getCategoryGradesForSchedule(hydratedProfile.employment_category, inferredScheduleId),
    helplines:
      parsed.helplines && parsed.helplines.length >= OFFICIAL_HELPLINES.length
        ? parsed.helplines
        : defaultState.helplines,
    ads: parsed.ads?.length ? parsed.ads : defaultState.ads,
    notifications: normalizedNotifications,
    dismissedNotificationIds: Array.from(dismissedSet),
    readGlobalNotificationIds: Array.from(readGlobalSet),
    notificationPrefs: parsed.notificationPrefs
      ? { ...defaultState.notificationPrefs, ...parsed.notificationPrefs }
      : defaultState.notificationPrefs,
    reminderTracker: parsed.reminderTracker
      ? { ...defaultState.reminderTracker, ...parsed.reminderTracker }
      : defaultState.reminderTracker,
    overtime: Array.isArray(parsed.overtime)
      ? parsed.overtime.map((o) => normalizeOvertimeRecord(o))
      : [],
    paySlips: Array.isArray(parsed.paySlips)
      ? parsed.paySlips.map((s) => normalizePaySlipRecord(s))
      : [],
    leaves: Array.isArray(parsed.leaves) ? parsed.leaves : [],
    holidayEvents: Array.isArray(parsed.holidayEvents) ? parsed.holidayEvents : [],
    leaveRules: Array.isArray(parsed.leaveRules) ? parsed.leaveRules : [],
    leaveAdjustments: Array.isArray(parsed.leaveAdjustments) ? parsed.leaveAdjustments : [],
    leavePolicy: parsed.leavePolicy
      ? { ...createDefaultLeavePolicySettings(), ...parsed.leavePolicy }
      : createDefaultLeavePolicySettings(),
    holidayCompensationTarget:
      typeof parsed.holidayCompensationTarget === 'number' &&
      Number.isFinite(parsed.holidayCompensationTarget)
        ? Math.max(0, Math.round(parsed.holidayCompensationTarget))
        : defaultState.holidayCompensationTarget,
  };
}

function readScopedUserCache(
  userId: string,
  legacyAccounts: LocalRegisteredAccount[]
): PersistedState | null {
  try {
    const raw = localStorage.getItem(getUserCacheKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    const hydrated = hydratePersistedStatePayload(
      parsed,
      createDefaultPersistedState(),
      legacyAccounts
    );
    if (!hydrated.user || hydrated.user.id !== userId) {
      return null;
    }
    return hydrated;
  } catch {
    return null;
  }
}

function migrateLegacyStorageIfNeeded(): LocalRegisteredAccount[] {
  try {
    const result = executeLegacyStorageMigration(localStorage);
    return result.accounts;
  } catch {
    return readMigratedLegacyAccounts();
  }
}

function loadInitialState(): PersistedState {
  const defaultState = createDefaultPersistedState();
  const legacyAccounts = migrateLegacyStorageIfNeeded();
  const base: PersistedState = {
    ...defaultState,
    registeredAccounts: legacyAccounts,
  };

  try {
    const activeHint = localStorage.getItem(ACTIVE_SESSION_HINT_KEY);
    // When Supabase is configured, never expose real-user cached records before getSession() verifies auth.
    // Only restore Demo Worker cache eagerly or when explicitly running in Demo Worker mode.
    if (activeHint === DEMO_WORKER_ID) {
      const demoCache = readScopedUserCache(DEMO_WORKER_ID, legacyAccounts);
      if (demoCache) return demoCache;
    }
  } catch {
    // Ignore storage read failures
  }

  return base;
}

interface AppContextValue {
  user: AppUser | null;
  isDemoAccount: boolean;
  authLoading: boolean;
  isPasswordRecovery: boolean;
  hasCompletedProfile: boolean;
  name: string;
  custom_ot_rate: number | null;
  base_salary: number;
  role: UserRole | null;
  language: LanguagePref;
  profile: WorkerProfile;
  activeGrade: WageGrade;
  grades: WageGrade[];
  companies: Company[];
  helplines: Helpline[];
  ads: AdPlacement[];
  notifications: AppNotification[];
  unreadCount: number;
  attendance: AttendanceRecord[];
  overtime: OvertimeRecord[];
  leaves: LeaveRequest[];
  holidayEvents: HolidayEvent[];
  festivalCompensationInputs: FestivalCompensationInputRecord[];
  festivalCompensationInputsByDate: Record<string, FestivalSec119WageBasisInput>;
  festivalCompensationLoadStatus: FestivalCompensationLoadStatus;
  festivalCompensationLoadErrorKind: FestivalCompLoadErrorKind | null;
  festivalCompensationLoadErrorMessage: string | null;
  festivalCompensationTableAvailable: boolean;
  retryLoadFestivalCompensationInputs: () => Promise<void>;
  backupCategoryLoadStatus: AccountBackupCategoryLoadInput;
  leaveRules: LeaveCategoryRule[];
  leaveAdjustments: LeaveBalanceAdjustment[];
  leavePolicy: LeavePolicySettings;
  workplaceSettingsVersions: WorkplaceSettingsVersion[];
  activeWorkplaceSettings: ResolvedWorkplaceSettings;
  saveWorkplaceSettingsVersion: (version: WorkplaceSettingsVersion) => {
    ok: boolean;
    reason?:
      | 'immutable_identity'
      | 'referenced_by_overtime'
      | 'overlaps_locked_payslip'
      | 'invalid_effective_to_close'
      | 'overlapping_effective_dates'
      | 'missing_user';
    referencedOvertimeCount?: number;
    lockedPaySlipMonths?: string[];
  };
  deleteWorkplaceSettingsVersion: (versionId: string) => {
    ok: boolean;
    reason?: 'referenced_by_overtime' | 'overlaps_locked_payslip' | 'missing_user';
    blockedByReferences?: number;
    referencedDates?: string[];
    lockedPaySlipMonths?: string[];
  };
  paySlips: PaySlip[];
  notificationPrefs: NotificationPreferences;
  holidayCompensationTarget: number;
  completedHolidayAdjustments: number;
  setHolidayCompensationTarget: (target: number) => void;
  setNotificationPrefs: (patch: Partial<NotificationPreferences>) => void;
  hasAccountPassword: boolean;
  changeEmail: (params: {
    currentPassword?: string;
    newEmail: string;
  }) => Promise<{
    needsEmailConfirmation: boolean;
    updatedEmail: string;
    pendingEmail: string | null;
  }>;
  changePassword: (params: { currentPassword: string; newPassword: string }) => Promise<void>;
  isSupabaseReady: boolean;
  signIn: (params: {
    email: string;
    password?: string;
    isQuickDemo?: boolean;
  }) => Promise<{ hasProfile: boolean; role: UserRole }>;
  signUp: (params: {
    email: string;
    password: string;
    gender?: Gender | '';
  }) => Promise<{ needsEmailConfirmation: boolean }>;
  signInWithGoogle: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  completePasswordRecovery: (newPassword: string) => Promise<void>;
  cancelPasswordRecovery: () => Promise<void>;
  signOut: () => Promise<void>;
  setLanguage: (lang: LanguagePref) => void;
  addCustomCompany: (params: {
    name: string;
    branch: string;
    minWageGrade?: string;
  }) => Promise<CompanyPersistResult>;
  addCompanyBranch: (companyId: string, branchName: string) => Promise<BranchPersistResult>;
  completeOnboarding: (patch: Partial<WorkerProfile>) => Promise<ProfileSaveResult>;
  updateProfile: (
    patch: Partial<WorkerProfile>,
    options?: { effectiveFrom?: string; recalculateUnlockedMonth?: boolean }
  ) => Promise<ProfileSaveResult>;
  upsertAttendanceAndOt: (params: {
    date: string;
    status: AttendanceStatus;
    note: string;
    isHolidayAdjustment: boolean;
    otHours: number;
    snackBill: boolean;
    nightBill: boolean;
    dutyType?: AttendanceDutyType;
    alternativeHolidayDate?: string | null;
    holidayReason?: string;
    overtimeDutyType?: OvertimeDutyType;
    overtimeEntryMethod?: OvertimeEntryMethod;
    overtimeStartTime?: string | null;
    overtimeEndTime?: string | null;
    overtimeBreakDuration?: number;
    replaceHolidayConflictWorkDate?: string | null;
  }) => Promise<AttendanceSaveResult>;
  markQuickAttendance: (params: {
    date: string;
    status: AttendanceStatus;
    isHolidayAdjustment?: boolean;
  }) => Promise<void>;
  upsertOvertimeOnly: (params: {
    date: string;
    hours: number;
    snackBill: boolean;
    nightBill: boolean;
    dutyType?: OvertimeDutyType;
    overtimeEntryMethod?: OvertimeEntryMethod;
    overtimeStartTime?: string | null;
    overtimeEndTime?: string | null;
    overtimeBreakDuration?: number;
    removeExistingAttendance?: boolean;
  }) => Promise<AttendanceSaveResult>;
  deleteDayLog: (date: string) => Promise<void>;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  dismissNotification: (id: string) => Promise<void>;
  requestPushPermission: () => Promise<{
    granted: boolean;
    status: NotificationPermission | 'unsupported';
  }>;
  submitLeaveRequest: (params: {
    leaveType: LeaveType;
    startDate: string;
    endDate: string;
    reason: string;
    status?: LeaveStatus;
    dayPortion?: LeaveDayPortion;
    customCategoryId?: string | null;
    supportingDocRef?: string;
    leaveYear?: number;
  }) => Promise<LeaveRequest>;
  updateLeaveRecord: (
    leaveId: string,
    patch: {
      leaveType?: LeaveType;
      startDate?: string;
      endDate?: string;
      reason?: string;
      status?: LeaveStatus;
      dayPortion?: LeaveDayPortion;
      customCategoryId?: string | null;
      supportingDocRef?: string;
      note?: string;
    }
  ) => Promise<void>;
  cancelLeaveRequest: (leaveId: string, reason?: string) => Promise<void>;
  deleteLeaveRecord: (leaveId: string) => Promise<void>;
  updateLeaveStatus: (leaveId: string, status: LeaveStatus, note?: string) => Promise<void>;
  upsertHolidayEvent: (
    event: Omit<HolidayEvent, 'id' | 'user_id'> & { id?: string }
  ) => Promise<HolidayEvent>;
  deleteHolidayEvent: (eventId: string) => Promise<void>;
  upsertFestivalCompensationInput: (
    draft: FestivalCompensationDraftInput
  ) => Promise<FestivalCompensationInputRecord>;
  deleteFestivalCompensationInput: (idOrDate: string) => Promise<void>;
  saveLeaveRule: (rule: LeaveCategoryRule) => Promise<LeaveCategoryRule>;
  deleteLeaveRule: (ruleId: string) => Promise<void>;
  addLeaveAdjustment: (
    adjustment: Omit<LeaveBalanceAdjustment, 'id' | 'user_id'>
  ) => Promise<LeaveBalanceAdjustment>;
  deleteLeaveAdjustment: (adjustmentId: string) => Promise<void>;
  updateLeavePolicy: (patch: Partial<LeavePolicySettings>) => Promise<void>;
  savePaySlip: (slip: Omit<PaySlip, 'id' | 'user_id'>) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { t, i18n } = useTranslation();
  const [authLoading, setAuthLoading] = useState<boolean>(
    Boolean(isSupabaseConfigured && supabase)
  );
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(() => {
    if (!isSupabaseConfigured || typeof window === 'undefined') return false;
    return hasUrlPasswordRecoverySignal(window.location.search, window.location.hash);
  });
  const [hasEmailIdentity, setHasEmailIdentity] = useState<boolean>(false);
  const [state, setRawState] = useState<PersistedState>(() => {
    const loaded = loadInitialState();
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const autostart = params.get('autostart');
      if (autostart === '1' && !loaded.user && !hasUrlPasswordRecoverySignal(window.location.search, window.location.hash)) {
        return buildDemoSessionState(
          loaded,
          readNonSensitiveLanguage(window.localStorage) ?? 'bn',
          getCurrentMonthYear(),
          getTodayIsoDate()
        );
      }
    }
    return loaded;
  });

  const stateRef = useRef<PersistedState>(state);
  /**
   * Authoritative synchronous state dispatcher. Computes `next` from `stateRef.current`,
   * commits it synchronously to `stateRef.current`, and forwards the concrete snapshot to React
   * so no stale render snapshot can overwrite `stateRef` and no concurrent updates are lost.
   */
  const setState: React.Dispatch<React.SetStateAction<PersistedState>> = useCallback((action) => {
    const prev = stateRef.current;
    const next =
      typeof action === 'function'
        ? (action as (prevState: PersistedState) => PersistedState)(prev)
        : action;
    if (next === prev) {
      return;
    }
    stateRef.current = next;
    setRawState(next);
  }, []);
  const completedProfileUidRef = useRef<string | null>(null);
  const profileMutationSeqRef = useRef<number>(0);
  const profileWriteCoordinatorRef = useRef(createProfileWriteCoordinator());
  const companyPersistenceCoordinatorRef = useRef(createCompanyPersistenceCoordinator());
  const pendingProfileSyncUidRef = useRef<string | null>(null);
  const hydrationEpochRef = useRef<number>(0);
  const lastHydratedUidRef = useRef<string | null>(null);
  const inFlightHydrationRef = useRef<{ uid: string; promise: Promise<void> } | null>(null);
  const languageMutationSeqRef = useRef<number>(0);
  const signUpInFlightLangRef = useRef<LanguagePref | null>(null);

  const notifyNetworkFailure = useCallback(() => {
    recordCloudFailure();
    toast.error(i18nConfig.t('common.networkError'), { id: 'network-error-toast' });
  }, []);

  const activeUserIdForSettings = state.user?.id ?? '';
  const [workplaceSettingsVersions, setWorkplaceSettingsVersions] = useState<
    WorkplaceSettingsVersion[]
  >(() => (activeUserIdForSettings ? loadWorkplaceSettingsVersions(activeUserIdForSettings) : []));
  const workplaceSettingsRef = useRef<WorkplaceSettingsVersion[]>(workplaceSettingsVersions);
  workplaceSettingsRef.current = workplaceSettingsVersions;

  // Kept strictly in React memory + Supabase RLS table — NEVER written to localStorage or shared browser cache.
  const [festivalCompensationInputs, setFestivalCompensationInputs] = useState<
    FestivalCompensationInputRecord[]
  >([]);
  const [festivalCompensationLoadStatus, setFestivalCompensationLoadStatus] =
    useState<FestivalCompensationLoadStatus>('idle');
  const [festivalCompensationLoadErrorKind, setFestivalCompensationLoadErrorKind] =
    useState<FestivalCompLoadErrorKind | null>(null);
  const [festivalCompensationLoadErrorMessage, setFestivalCompensationLoadErrorMessage] =
    useState<string | null>(null);
  // Derived compatibility boolean: true ONLY after a confirmed successful query on the table.
  // Never reports idle, loading, or load_failed as confirmed table availability.
  const festivalCompensationTableAvailable =
    festivalCompensationLoadStatus === 'available';
  const festivalCompInputsRef = useRef<FestivalCompensationInputRecord[]>(festivalCompensationInputs);
  festivalCompInputsRef.current = festivalCompensationInputs;

  // Honest per-category backup load state: never treat unhydrated/failed cloud tables as confirmed empty.
  const buildAllBackupStatus = (
    status: 'loaded' | 'unavailable'
  ): AccountBackupCategoryLoadInput => ({
    attendance: status,
    overtime: status,
    leaves: status,
    paySlips: status,
    workplaceSettingsVersions: status,
    holidayEvents: status,
    leaveRules: status,
    leaveAdjustments: status,
    leavePolicy: status,
    personalCompanies: status,
  });
  const [backupCategoryLoadStatus, setBackupCategoryLoadStatus] =
    useState<AccountBackupCategoryLoadInput>(() =>
      isSupabaseConfigured ? buildAllBackupStatus('unavailable') : buildAllBackupStatus('loaded')
    );

  useEffect(() => {
    if (!activeUserIdForSettings) {
      setWorkplaceSettingsVersions([]);
      workplaceSettingsRef.current = [];
      setFestivalCompensationInputs([]);
      festivalCompInputsRef.current = [];
      setFestivalCompensationLoadStatus('idle');
      setFestivalCompensationLoadErrorKind(null);
      setFestivalCompensationLoadErrorMessage(null);
      if (stateRef.current.profile.date_of_birth) {
        setState((prev) =>
          !prev.profile.date_of_birth
            ? prev
            : { ...prev, profile: { ...prev.profile, date_of_birth: null } }
        );
      }
      return;
    }
    const nextVersions = bindLegacyLocalVersionsToOwner(
      loadWorkplaceSettingsVersions(activeUserIdForSettings),
      activeUserIdForSettings
    ).owned;
    setWorkplaceSettingsVersions(nextVersions);
    workplaceSettingsRef.current = nextVersions;
    const storedDob = loadUserDobFromStorage(activeUserIdForSettings);
    const resolvedDob =
      storedDob ??
      (isDemoUserId(activeUserIdForSettings)
        ? stateRef.current.profile.date_of_birth ?? null
        : null);
    if (stateRef.current.profile.date_of_birth !== resolvedDob) {
      setState((prev) =>
        prev.profile.date_of_birth === resolvedDob
          ? prev
          : { ...prev, profile: { ...prev.profile, date_of_birth: resolvedDob } }
      );
    }
  }, [activeUserIdForSettings]);

  const isSessionEpochActive = useCallback(
    (expectedUserId: string, expectedEpoch: number) =>
      hydrationEpochRef.current === expectedEpoch &&
      (stateRef.current.user?.id ?? stateRef.current.profile.id) === expectedUserId,
    []
  );

  const saveWorkplaceSettingsVersion = useCallback(
    (
      version: WorkplaceSettingsVersion
    ): {
      ok: boolean;
      reason?:
        | 'immutable_identity'
        | 'referenced_by_overtime'
        | 'overlaps_locked_payslip'
        | 'invalid_effective_to_close'
        | 'overlapping_effective_dates'
        | 'missing_user';
      referencedOvertimeCount?: number;
      lockedPaySlipMonths?: string[];
    } => {
      const uid = stateRef.current.user?.id ?? stateRef.current.profile.id ?? '';
      if (!uid) return { ok: false, reason: 'missing_user' };
      const scopedOt = stateRef.current.overtime.filter((o) => matchesScopedUser(o.user_id, uid));
      const scopedSlips = stateRef.current.paySlips.filter((s) =>
        matchesScopedUser(s.user_id, uid)
      );
      const prevVersions = workplaceSettingsRef.current;
      const existingVer = prevVersions.find((v) => v.id === version.id) ?? null;
      const stamped: WorkplaceSettingsVersion = {
        ...version,
        user_id: uid,
        ...(existingVer?.created_at ? { created_at: existingVer.created_at } : {}),
        updated_at: new Date().toISOString(),
      };
      if (existingVer) {
        const modCheck = canModifyCompensationVersion({
          existingVersion: existingVer,
          nextVersion: stamped,
          overtimeRecords: scopedOt,
          paySlips: scopedSlips,
        });
        if (!modCheck.canModify) {
          return {
            ok: false,
            reason: modCheck.reason,
            referencedOvertimeCount: modCheck.referencedOvertimeCount,
            lockedPaySlipMonths: modCheck.lockedPaySlipMonths,
          };
        }
      }
      const duplicateStart = prevVersions.find(
        (v) => v.id !== stamped.id && v.effective_from === stamped.effective_from
      );
      if (duplicateStart) {
        return {
          ok: false,
          reason: 'overlapping_effective_dates',
          referencedOvertimeCount: 0,
          lockedPaySlipMonths: [],
        };
      }
      const next = upsertWorkplaceSettingsVersion(prevVersions, stamped);
      const remainingOverlaps = detectEffectiveDateOverlaps(next);
      if (remainingOverlaps.length > 0) {
        return {
          ok: false,
          reason: 'overlapping_effective_dates',
          referencedOvertimeCount: 0,
          lockedPaySlipMonths: [],
        };
      }
      const prevById = new Map(prevVersions.map((v) => [v.id, v]));
      const autoClosed: WorkplaceSettingsVersion[] = [];
      for (const nv of next) {
        if (nv.id === stamped.id) continue;
        const orig = prevById.get(nv.id);
        if (!orig) continue;
        if ((orig.effective_to ?? null) !== (nv.effective_to ?? null)) {
          const closeCheck = canModifyCompensationVersion({
            existingVersion: orig,
            nextVersion: nv,
            overtimeRecords: scopedOt,
            paySlips: scopedSlips,
          });
          if (!closeCheck.canModify) {
            return {
              ok: false,
              reason: closeCheck.reason,
              referencedOvertimeCount: closeCheck.referencedOvertimeCount,
              lockedPaySlipMonths: closeCheck.lockedPaySlipMonths,
            };
          }
          autoClosed.push(nv);
        }
      }
      workplaceSettingsRef.current = next;
      saveWorkplaceSettingsVersions(uid, next);
      setWorkplaceSettingsVersions(next);
      if (isSupabaseConfigured && supabase && isUuid(uid)) {
        const persistMap = new Map<string, WorkplaceSettingsVersion>();
        for (const cv of autoClosed) {
          persistMap.set(cv.id, cv);
        }
        const persisted = next.find((v) => v.id === stamped.id) ?? stamped;
        persistMap.set(persisted.id, persisted);
        const rowsToUpsert = Array.from(persistMap.values()).map((v) =>
          mapWorkplaceVersionToSupabaseRow(uid, v)
        );
        const enqueueRows = () => {
          for (const row of rowsToUpsert) {
            enqueueOfflineSyncOp({
              userId: uid,
              type: 'upsert_workplace_version',
              dedupeKey: `wpsv:${String(row.client_version_id)}`,
              payload: row,
            });
          }
        };
        const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
        if (isOffline) {
          enqueueRows();
        } else {
          const epochAtCall = hydrationEpochRef.current;
          void supabase
            .from('workplace_settings_versions')
            .upsert(rowsToUpsert, { onConflict: 'user_id,client_version_id' })
            .then(({ error }) => {
              if (error) {
                if (isImmutableTriggerError(error)) {
                  if (isSessionEpochActive(uid, epochAtCall)) {
                    workplaceSettingsRef.current = prevVersions;
                    saveWorkplaceSettingsVersions(uid, prevVersions);
                    setWorkplaceSettingsVersions(prevVersions);
                  }
                  const isBn = (stateRef.current.user?.language_pref ?? i18nConfig.language) === 'bn';
                  toast.error(
                    isBn
                      ? 'সংরক্ষিত ওভারটাইম বা লক করা পে-স্লিপের সাথে যুক্ত ঐতিহাসিক নিয়ম পরিবর্তন করা যাবে না। নতুন কার্যকর তারিখ দিয়ে নতুন নিয়ম তৈরি করুন।'
                      : 'Cannot alter a historical rule protected by saved overtime or a locked pay slip. Create a new rule with a new effective date.'
                  );
                  return;
                }
                const code = typeof error.code === 'string' ? error.code : '';
                const msg = typeof error.message === 'string' ? error.message.toLowerCase() : '';
                const missingTable =
                  code === '42P01' ||
                  code === 'PGRST205' ||
                  msg.includes('does not exist') ||
                  msg.includes('could not find the table');
                if (!missingTable) {
                  if (isLikelyNetworkError(error)) {
                    enqueueRows();
                  }
                  notifyNetworkFailure();
                }
              }
            });
        }
      }
      return { ok: true };
    },
    [isSessionEpochActive, notifyNetworkFailure]
  );

  const deleteWorkplaceSettingsVersion = useCallback(
    (
      versionId: string
    ): {
      ok: boolean;
      reason?: 'referenced_by_overtime' | 'overlaps_locked_payslip' | 'missing_user';
      blockedByReferences?: number;
      referencedDates?: string[];
      lockedPaySlipMonths?: string[];
    } => {
      const uid = stateRef.current.user?.id ?? stateRef.current.profile.id ?? '';
      if (!uid) return { ok: false, reason: 'missing_user' };
      const prevVersions = workplaceSettingsRef.current;
      const existingVer = prevVersions.find((v) => v.id === versionId) ?? null;
      const refCheck = canDeleteCompensationVersion({
        versionId,
        overtimeRecords: stateRef.current.overtime.filter((o) =>
          matchesScopedUser(o.user_id, uid)
        ),
        paySlips: stateRef.current.paySlips.filter((s) => matchesScopedUser(s.user_id, uid)),
        version: existingVer,
      });
      if (!refCheck.canDelete) {
        return {
          ok: false,
          reason: refCheck.reason,
          blockedByReferences: refCheck.referencedOvertimeCount,
          referencedDates: refCheck.referencedDates,
          lockedPaySlipMonths: refCheck.lockedPaySlipMonths,
        };
      }
      const next = prevVersions.filter((v) => v.id !== versionId);
      workplaceSettingsRef.current = next;
      saveWorkplaceSettingsVersions(uid, next);
      setWorkplaceSettingsVersions(next);
      if (isSupabaseConfigured && supabase && isUuid(uid)) {
        const enqueueDelete = () => {
          enqueueOfflineSyncOp({
            userId: uid,
            type: 'delete_workplace_version',
            dedupeKey: `wpsv:${versionId}`,
            payload: { client_version_id: versionId },
          });
        };
        const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
        if (isOffline) {
          enqueueDelete();
        } else {
          const epochAtCall = hydrationEpochRef.current;
          void supabase
            .from('workplace_settings_versions')
            .delete()
            .eq('user_id', uid)
            .eq('client_version_id', versionId)
            .then(({ error }) => {
              if (error) {
                if (isImmutableTriggerError(error)) {
                  if (isSessionEpochActive(uid, epochAtCall)) {
                    workplaceSettingsRef.current = prevVersions;
                    saveWorkplaceSettingsVersions(uid, prevVersions);
                    setWorkplaceSettingsVersions(prevVersions);
                  }
                  const isBn = (stateRef.current.user?.language_pref ?? i18nConfig.language) === 'bn';
                  toast.error(
                    isBn
                      ? 'সংরক্ষিত ওভারটাইম বা লক করা পে-স্লিপের সাথে যুক্ত নিয়মটি মুছা যাবে না।'
                      : 'Cannot delete a rule protected by saved overtime or a locked pay slip.'
                  );
                  return;
                }
                const code = typeof error.code === 'string' ? error.code : '';
                const msg = typeof error.message === 'string' ? error.message.toLowerCase() : '';
                const missingTable =
                  code === '42P01' ||
                  code === 'PGRST205' ||
                  msg.includes('does not exist') ||
                  msg.includes('could not find the table');
                if (!missingTable) {
                  if (isLikelyNetworkError(error)) {
                    enqueueDelete();
                  }
                  notifyNetworkFailure();
                }
              }
            });
        }
      }
      return { ok: true };
    },
    [isSessionEpochActive, notifyNetworkFailure]
  );

  const activeWorkplaceSettings = useMemo(
    () =>
      resolveWorkplaceSettingsForDate({
        versions: workplaceSettingsVersions,
        referenceDate: getTodayIsoDate(),
        profileFallback: state.profile,
        defaultWeeklyOffDay: state.leavePolicy.weekly_off_day,
      }),
    [workplaceSettingsVersions, state.profile, state.leavePolicy.weekly_off_day]
  );

  const festivalCompensationInputsByDate = useMemo(
    () =>
      buildFestivalCompensationInputsByDate(
        festivalCompensationInputs,
        state.user?.id ?? state.profile.id ?? ''
      ),
    [festivalCompensationInputs, state.user?.id, state.profile.id]
  );

  const language: LanguagePref = state.user?.language_pref ?? (i18n.language === 'en' ? 'en' : 'bn');

  useEffect(() => {
    if (i18n.language !== language) {
      i18n.changeLanguage(language);
    }
    document.documentElement.lang = language;
  }, [language, i18n]);

  // Persist ONLY under user-scoped cache key; never write private records or passwords into a shared key.
  useEffect(() => {
    const activeUid = state.user?.id;
    if (activeUid) {
      writeScopedUserCache(activeUid, state);
    }
    saveMigratedLegacyAccounts(state.registeredAccounts);
  }, [state]);

  // Single-load Supabase session + profile + worker data hydration upon app mount
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setAuthLoading(false);
      return;
    }
    const sb = supabase;
    let active = true;
    const safetyTimer = window.setTimeout(() => {
      if (active) {
        setAuthLoading(false);
      }
    }, 15000);
    const deferredAuthTimers: number[] = [];

    const clearAuthenticatedState = (prevUid?: string | null) => {
      // Invalidate any in-flight hydration, queued profile writes, or retry requests from the previous session
      hydrationEpochRef.current += 1;
      inFlightHydrationRef.current = null;
      profileWriteCoordinatorRef.current.invalidateAll();
      companyPersistenceCoordinatorRef.current.invalidateAll();
      profileMutationSeqRef.current += 1;
      completedProfileUidRef.current = null;
      pendingProfileSyncUidRef.current = null;
      lastHydratedUidRef.current = null;
      setHasEmailIdentity(false);
      if (prevUid && !isDemoUserId(prevUid)) {
        removeScopedUserCache(prevUid);
      }
      clearActiveSessionHint();
      setWorkplaceSettingsVersions([]);
      workplaceSettingsRef.current = [];
      setFestivalCompensationInputs([]);
      festivalCompInputsRef.current = [];
      setFestivalCompensationLoadStatus('idle');
      setFestivalCompensationLoadErrorKind(null);
      setFestivalCompensationLoadErrorMessage(null);
      setBackupCategoryLoadStatus(buildAllBackupStatus('unavailable'));
      setState((prev) => {
        const nextState = buildCleanSignedOutState(prev);
        stateRef.current = nextState;
        return nextState;
      });
    };

    const runHydration = async (
      uid: string,
      email: string,
      userMetadata?: unknown,
      identities?: ReadonlyArray<{ provider?: string }> | null
    ) => {
      const epoch = ++hydrationEpochRef.current;
      const startSeq = profileMutationSeqRef.current;
      const startLangSeq = languageMutationSeqRef.current;
      const prevActiveUid = stateRef.current.user?.id;
      const isAccountSwitch = Boolean(prevActiveUid && prevActiveUid !== uid);

      // Synchronously wipe any prior user's private data before async DB fetches begin
      if (isAccountSwitch) {
        if (!isDemoUserId(prevActiveUid!)) {
          removeScopedUserCache(prevActiveUid!);
        }
        setFestivalCompensationInputs([]);
        festivalCompInputsRef.current = [];
        setFestivalCompensationLoadStatus('loading');
        setFestivalCompensationLoadErrorKind(null);
        setFestivalCompensationLoadErrorMessage(null);
        setState((prev) => {
          const wiped = buildCleanSignedOutState(prev);
          stateRef.current = wiped;
          return wiped;
        });
      } else {
        setFestivalCompensationLoadStatus('loading');
        setFestivalCompensationLoadErrorKind(null);
        setFestivalCompensationLoadErrorMessage(null);
      }

      setHasEmailIdentity(hasEmailPasswordIdentity(identities));

      try {
        const [
          profileRes,
          userRes,
          compRes,
          gradeRes,
          helplineRes,
        ] = await Promise.all([
          sb.from('profiles').select('*').eq('id', uid).maybeSingle(),
          sb.from('users').select('role, is_banned, language_pref, public_id').eq('id', uid).maybeSingle(),
          sb.from('companies').select('*'),
          sb.from('grades').select('*'),
          sb.from('helplines').select('*'),
        ]);

        if (!active || epoch !== hydrationEpochRef.current) return;

        if (userRes.data?.is_banned) {
          setIsPasswordRecovery(false);
          clearAuthenticatedState(uid);
          try {
            await sb.auth.signOut();
          } catch {
            // Best-effort sign-out after clearing local state
          }
          toast.error(i18nConfig.t('auth.accountBannedError'), {
            id: 'account-banned-toast',
            duration: 6000,
          });
          return;
        }

        let resolvedRole: UserRole = userRes.data?.role === 'admin' ? 'admin' : 'worker';
        if (resolvedRole !== 'admin') {
          const { data: adminCtx } = await sb.rpc('get_my_admin_context');
          if (adminCtx && typeof adminCtx === 'object' && (adminCtx as { is_admin?: boolean }).is_admin === true) {
            resolvedRole = 'admin';
          }
        }

        const [
          adRes,
          attRes,
          otRes,
          leaveRes,
          slipRes,
          notifRes,
          prefRes,
          holidayRes,
          rulesRes,
          adjustmentsRes,
          policyRes,
          festivalCompRes,
          workplaceVersionsRes,
        ] = await Promise.all([
          sb.from('ads').select('*').eq('is_active', true),
          sb.from('attendance').select('*').eq('user_id', uid),
          sb.from('overtime').select('*').eq('user_id', uid),
          sb.from('leaves').select('*').eq('user_id', uid),
          sb.from('pay_slips').select('*').eq('user_id', uid),
          sb
            .from('notifications')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(40),
          sb.from('worker_preferences').select('*').eq('user_id', uid).maybeSingle(),
          sb.from('holiday_events').select('*').eq('user_id', uid).order('date', { ascending: true }),
          sb.from('leave_category_rules').select('*').eq('user_id', uid),
          sb.from('leave_balance_adjustments').select('*').eq('user_id', uid).order('effective_date', { ascending: false }),
          sb.from('leave_policy_settings').select('*').eq('user_id', uid).maybeSingle(),
          sb
            .from('festival_compensation_inputs')
            .select('*')
            .eq('user_id', uid)
            .order('festival_date', { ascending: false }),
          sb
            .from('workplace_settings_versions')
            .select('*')
            .eq('user_id', uid)
            .order('effective_from', { ascending: true }),
        ]);

        if (!active || epoch !== hydrationEpochRef.current) return;

        const compHydration = resolveFestivalCompHydrationResult({
          userId: uid,
          data: festivalCompRes.data,
          error: festivalCompRes.error,
        });
        const compTransition = applyFestivalCompHydrationToRecords({
          hydration: compHydration,
          existingRecords: festivalCompInputsRef.current,
          activeUserId: uid,
          requestUserId: uid,
          isCurrentEpoch: active && epoch === hydrationEpochRef.current,
          isAccountSwitch,
        });
        if (compTransition.shouldApply) {
          setFestivalCompensationLoadStatus(compHydration.loadStatus);
          setFestivalCompensationLoadErrorKind(compHydration.errorKind);
          setFestivalCompensationLoadErrorMessage(compHydration.errorMessage);
          setFestivalCompensationInputs(compTransition.nextRecords);
          festivalCompInputsRef.current = compTransition.nextRecords;
          if (compHydration.loadStatus === 'load_failed') {
            toast.error(i18nConfig.t('festivalComp.loadFailedToast'), {
              id: 'festival-comp-load-failed',
            });
          }
        }

        const isMissingTableErr = (err: { code?: string; message?: string } | null | undefined): boolean => {
          if (!err) return false;
          const code = typeof err.code === 'string' ? err.code : '';
          const msg = typeof err.message === 'string' ? err.message.toLowerCase() : '';
          return code === '42P01' || code === 'PGRST205' || msg.includes('does not exist') || msg.includes('could not find the table');
        };
        const hasLeaveAuxQueryError =
          (Boolean(holidayRes.error) && !isMissingTableErr(holidayRes.error)) ||
          (Boolean(rulesRes.error) && !isMissingTableErr(rulesRes.error)) ||
          (Boolean(adjustmentsRes.error) && !isMissingTableErr(adjustmentsRes.error)) ||
          (Boolean(policyRes.error) && !isMissingTableErr(policyRes.error));
        const hasCoreQueryError = Boolean(
          profileRes.error ||
            userRes.error ||
            attRes.error ||
            otRes.error ||
            leaveRes.error ||
            slipRes.error ||
            notifRes.error ||
            prefRes.error ||
            hasLeaveAuxQueryError
        );
        if (hasCoreQueryError) {
          notifyNetworkFailure();
        }

        // Merge strictly owner-verified cloud versions with owner-bound local versions,
        // while preserving any pending offline upserts and respecting pending offline deletes.
        // Ownerless or foreign cloud rows are NEVER accepted.
        if (!workplaceVersionsRes.error && Array.isArray(workplaceVersionsRes.data)) {
          const mappedCloud = workplaceVersionsRes.data
            .map((row) => mapSupabaseRowToWorkplaceVersion(row as Record<string, unknown>))
            .filter((v): v is WorkplaceSettingsVersion => v !== null);
          const cloudVersions = filterCloudVersionsByOwner(mappedCloud, uid);
          const localBound = bindLegacyLocalVersionsToOwner(
            loadWorkplaceSettingsVersions(uid),
            uid
          ).owned;
          const queuedOps = readOfflineSyncQueue(uid);
          const pendingUpsertIds = new Set<string>();
          const pendingDeleteIds = new Set<string>();
          for (const op of queuedOps) {
            const clientVersionId =
              typeof op.payload?.client_version_id === 'string'
                ? op.payload.client_version_id.trim()
                : '';
            if (!clientVersionId) continue;
            if (op.type === 'upsert_workplace_version') {
              pendingUpsertIds.add(clientVersionId);
              pendingDeleteIds.delete(clientVersionId);
            } else if (op.type === 'delete_workplace_version') {
              pendingDeleteIds.add(clientVersionId);
              pendingUpsertIds.delete(clientVersionId);
            }
          }
          const mergedList = mergeCloudAndLocalWorkplaceVersions({
            cloudVersions,
            localVersions: localBound,
            pendingUpsertIds,
            pendingDeleteIds,
          });
          setWorkplaceSettingsVersions(mergedList);
          workplaceSettingsRef.current = mergedList;
          saveWorkplaceSettingsVersions(uid, mergedList);
        }

        // Record honest per-category availability for backup exports (missing tables stay 'unavailable', errors stay 'failed').
        setBackupCategoryLoadStatus({
          attendance: attRes.error ? 'failed' : 'loaded',
          overtime: otRes.error ? 'failed' : 'loaded',
          leaves: leaveRes.error ? 'failed' : 'loaded',
          paySlips: slipRes.error ? 'failed' : 'loaded',
          workplaceSettingsVersions: workplaceVersionsRes.error
            ? isMissingTableErr(workplaceVersionsRes.error)
              ? 'unavailable'
              : 'failed'
            : 'loaded',
          holidayEvents: holidayRes.error
            ? isMissingTableErr(holidayRes.error)
              ? 'unavailable'
              : 'failed'
            : 'loaded',
          leaveRules: rulesRes.error
            ? isMissingTableErr(rulesRes.error)
              ? 'unavailable'
              : 'failed'
            : 'loaded',
          leaveAdjustments: adjustmentsRes.error
            ? isMissingTableErr(adjustmentsRes.error)
              ? 'unavailable'
              : 'failed'
            : 'loaded',
          leavePolicy: policyRes.error
            ? isMissingTableErr(policyRes.error)
              ? 'unavailable'
              : 'failed'
            : 'loaded',
          personalCompanies: compRes.error ? 'failed' : 'loaded',
        });

        const existingProfile = profileRes.error ? null : profileRes.data;
        const userRow = userRes.error ? null : userRes.data;
        const compData = compRes.error ? null : compRes.data;
        const gradeData = gradeRes.error ? null : gradeRes.data;
        const helplineData = helplineRes.error ? null : helplineRes.data;
        const adData = adRes.error ? null : adRes.data;
        const attData = attRes.error ? null : attRes.data;
        const otData = otRes.error ? null : otRes.data;
        const leaveData = leaveRes.error ? null : leaveRes.data;
        const slipData = slipRes.error ? null : slipRes.data;
        const notifData = notifRes.error ? null : notifRes.data;
        const prefRow = prefRes.error ? null : prefRes.data;

        const meta = parseProfileMeta(userMetadata);
        const scopedCache = readScopedUserCache(uid, stateRef.current.registeredAccounts);

        if (Array.isArray(compData)) {
          companyPersistenceCoordinatorRef.current.hydrateFromCloudRows(
            compData as CompanyWithProvenance[]
          );
        }

        lastHydratedUidRef.current = uid;

        const prevSnapshot = stateRef.current;
        const isSameUserForLang = isSupabaseSameUser(prevSnapshot.user?.id, prevSnapshot.profile?.id, uid);
        const fallbackForLang = isSameUserForLang ? prevSnapshot : scopedCache;
        const pendingAuthLang =
          typeof window !== 'undefined' ? readPendingAuthLanguage(window.localStorage) : null;
        const metaSignupLang = normalizeLanguagePref(
          (userMetadata as { language_pref?: unknown } | null)?.language_pref
        );
        const isNewOrUnprofiledForLang = !existingProfile && !meta?.completed;
        const resolvedHydratedLang = resolveHydratedLanguagePref({
          dbLanguage: userRow?.language_pref,
          cachedLanguage: fallbackForLang?.user?.language_pref,
          persistedPrefLanguage:
            typeof window !== 'undefined' ? readNonSensitiveLanguage(window.localStorage) : null,
          pendingAuthLanguage:
            signUpInFlightLangRef.current ??
            pendingAuthLang ??
            (isNewOrUnprofiledForLang ? metaSignupLang : null),
          isNewOrUnprofiledUser: isNewOrUnprofiledForLang,
          forcePendingAuth: signUpInFlightLangRef.current !== null,
          fallbackLanguage: i18nConfig.language === 'en' ? 'en' : 'bn',
          mutatedDuringFetch: languageMutationSeqRef.current !== startLangSeq,
          currentLanguage:
            prevSnapshot.user?.language_pref ?? (i18nConfig.language === 'en' ? 'en' : 'bn'),
        });
        writeNonSensitiveLanguage(resolvedHydratedLang);
        if (
          (pendingAuthLang || (isNewOrUnprofiledForLang && metaSignupLang)) &&
          normalizeLanguagePref(userRow?.language_pref) !== resolvedHydratedLang
        ) {
          void sb
            .from('users')
            .update({ language_pref: resolvedHydratedLang })
            .eq('id', uid)
            .then(({ error: langSyncErr }) => {
              if (!langSyncErr && typeof window !== 'undefined') {
                clearPendingAuthLanguage(window.localStorage);
              }
            });
        } else if (
          pendingAuthLang &&
          normalizeLanguagePref(userRow?.language_pref) === resolvedHydratedLang &&
          typeof window !== 'undefined'
        ) {
          clearPendingAuthLanguage(window.localStorage);
        }

        setState((prev) => {
          const dbPrefs = prefRow as {
            push_enabled?: boolean;
            daily_log_reminder?: boolean;
            payday_alert?: boolean;
            holiday_comp_alert?: boolean;
            holiday_compensation_target?: number;
            dismissed_notification_ids?: string[] | null;
            read_global_notification_ids?: string[] | null;
          } | null;

          const isSameUser = isSupabaseSameUser(prev.user?.id, prev.profile?.id, uid);
          const fallbackUserState = isSameUser ? prev : scopedCache;

          const dismissedSet = new Set([
            ...(fallbackUserState ? fallbackUserState.dismissedNotificationIds : []),
            ...(Array.isArray(dbPrefs?.dismissed_notification_ids)
              ? dbPrefs.dismissed_notification_ids
              : []),
          ]);
          const readGlobalSet = new Set([
            ...(fallbackUserState ? fallbackUserState.readGlobalNotificationIds : []),
            ...(Array.isArray(dbPrefs?.read_global_notification_ids)
              ? dbPrefs.read_global_notification_ids
              : []),
          ]);
          const hydratedNotifs = Array.isArray(notifData)
            ? notifData
                .map(normalizeNotification)
                .filter((n): n is AppNotification => n !== null)
                .filter((n) => !dismissedSet.has(n.id))
                .map((n) => (n.is_global && readGlobalSet.has(n.id) ? { ...n, is_read: true } : n))
            : null;

          const mutatedDuringFetch = profileMutationSeqRef.current !== startSeq;
          const preferLocalOrMeta =
            pendingProfileSyncUidRef.current === uid || meta?.db_synced === false;
          const localMarkedCompleted =
            completedProfileUidRef.current === uid ||
            Boolean(fallbackUserState?.hasCompletedProfile);

          const hasProfile =
            mutatedDuringFetch && isSameUser
              ? prev.hasCompletedProfile
              : Boolean(existingProfile || meta?.completed || localMarkedCompleted);

          const dbProfileWithResolvedGrade = (() => {
            if (!existingProfile || typeof existingProfile !== 'object') {
              return (existingProfile as Record<string, unknown> | null) ?? null;
            }
            const raw = existingProfile as Record<string, unknown>;
            const hasGradeCode =
              typeof raw.grade_code === 'string' && raw.grade_code.trim().length > 0;
            const rawGradeId =
              typeof raw.grade_id === 'string' ? raw.grade_id.trim() : '';
            if (!hasGradeCode && rawGradeId && isUuid(rawGradeId) && Array.isArray(gradeData)) {
              const matchedGradeRow = (gradeData as Array<{ id?: string; grade_code?: string }>).find(
                (g) => g.id === rawGradeId && typeof g.grade_code === 'string' && g.grade_code.trim().length > 0
              );
              if (matchedGradeRow?.grade_code) {
                return { ...raw, grade_code: matchedGradeRow.grade_code.trim() };
              }
            }
            return raw;
          })();

          const nextProfile =
            mutatedDuringFetch && isSameUser
              ? prev.profile
              : {
                  ...mergeHydratedProfile({
                    uid,
                    dbProfile: dbProfileWithResolvedGrade,
                    meta,
                    localProfile: fallbackUserState ? fallbackUserState.profile : null,
                    preferLocalOrMeta,
                  }),
                  date_of_birth: loadUserDobFromStorage(uid),
                };

          const baseCompanies = compData?.length
            ? [
                ...(compData as Company[]),
                ...(fallbackUserState
                  ? fallbackUserState.companies.filter(
                      (c) =>
                        c.id.startsWith('comp-') &&
                        !INITIAL_COMPANIES.some((ic) => ic.id === c.id) &&
                        !(compData as Company[]).some((dc) => dc.id === c.id)
                    )
                  : []),
              ]
            : fallbackUserState
              ? fallbackUserState.companies
              : INITIAL_COMPANIES;

          const mergedCompanies =
            nextProfile.company_id &&
            nextProfile.custom_company_name &&
            !baseCompanies.some((c) => c.id === nextProfile.company_id)
              ? [
                  ...baseCompanies,
                  {
                    id: nextProfile.company_id,
                    name: nextProfile.custom_company_name,
                    branches: nextProfile.branch ? [nextProfile.branch] : [],
                    min_wage_grade: 'Grade 4',
                  },
                ]
              : baseCompanies;

          const matchedCompanyName =
            mergedCompanies.find((c) => c.id === nextProfile.company_id)?.name ??
            nextProfile.custom_company_name ??
            '';
          const resolvedWorkerGradeCode = (() => {
            const fromDb = dbProfileWithResolvedGrade?.grade_code;
            if (typeof fromDb === 'string' && fromDb.trim().length > 0) {
              return fromDb.trim();
            }
            const candidate = nextProfile.grade_id ?? '';
            if (candidate && Array.isArray(gradeData)) {
              const row = (gradeData as Array<{ id?: string; grade_code?: string }>).find(
                (g) => g.id === candidate || g.grade_code === candidate
              );
              if (row?.grade_code) return row.grade_code.trim();
            }
            return candidate;
          })();
          const visibleHydratedNotifs = hydratedNotifs
            ? hydratedNotifs.filter((n) =>
                matchesNotificationTarget(n, {
                  userId: uid,
                  companyId: nextProfile.company_id,
                  companyName: matchedCompanyName,
                  gradeCode: resolvedWorkerGradeCode,
                  branch: nextProfile.branch,
                  address: nextProfile.address,
                })
              )
            : null;

          const defaultPrefs = createDefaultNotificationPrefs();

          const hydratedPublicId =
            !isDemoUserId(uid) && isValidPublicUserId((userRow as { public_id?: unknown } | null)?.public_id)
              ? ((userRow as { public_id: string }).public_id).trim()
              : !isDemoUserId(uid) && isValidPublicUserId(fallbackUserState?.user?.public_id)
                ? (fallbackUserState!.user!.public_id as string).trim()
                : undefined;

          return {
            ...prev,
            user: {
              id: uid,
              email,
              role: resolvedRole,
              language_pref: resolvedHydratedLang,
              ...(hydratedPublicId ? { public_id: hydratedPublicId } : {}),
            },
            hasCompletedProfile: hasProfile,
            profile: nextProfile,
            companies: mergedCompanies,
            grades: gradeData?.length ? (gradeData as WageGrade[]) : prev.grades,
            helplines: helplineData?.length ? (helplineData as Helpline[]) : prev.helplines,
            ads: adData?.length ? (adData as AdPlacement[]) : prev.ads,
            attendance: Array.isArray(attData)
              ? (attData as AttendanceRecord[])
              : fallbackUserState
                ? fallbackUserState.attendance
                : [],
            overtime: Array.isArray(otData)
              ? (otData as OvertimeRecord[]).map((o) => normalizeOvertimeRecord(o))
              : fallbackUserState
                ? fallbackUserState.overtime.map((o) => normalizeOvertimeRecord(o))
                : [],
            leaves: Array.isArray(leaveData)
              ? (leaveData as LeaveRequest[])
              : fallbackUserState
                ? fallbackUserState.leaves
                : [],
            holidayEvents:
              !holidayRes.error && Array.isArray(holidayRes.data)
                ? (holidayRes.data as HolidayEvent[])
                : fallbackUserState
                  ? fallbackUserState.holidayEvents
                  : [],
            leaveRules:
              !rulesRes.error && Array.isArray(rulesRes.data)
                ? (rulesRes.data as LeaveCategoryRule[])
                : fallbackUserState
                  ? fallbackUserState.leaveRules
                  : [],
            leaveAdjustments:
              !adjustmentsRes.error && Array.isArray(adjustmentsRes.data)
                ? (adjustmentsRes.data as LeaveBalanceAdjustment[])
                : fallbackUserState
                  ? fallbackUserState.leaveAdjustments
                  : [],
            leavePolicy:
              !policyRes.error && policyRes.data
                ? {
                    ...createDefaultLeavePolicySettings(),
                    ...(policyRes.data as Partial<LeavePolicySettings>),
                  }
                : fallbackUserState
                  ? fallbackUserState.leavePolicy
                  : createDefaultLeavePolicySettings(),
            paySlips: Array.isArray(slipData)
              ? (slipData as PaySlip[]).map((s) => normalizePaySlipRecord(s))
              : fallbackUserState
                ? fallbackUserState.paySlips.map((s) => normalizePaySlipRecord(s))
                : [],
            notificationPrefs: dbPrefs
              ? {
                  pushEnabled: dbPrefs.push_enabled ?? defaultPrefs.pushEnabled,
                  dailyLogReminder: dbPrefs.daily_log_reminder ?? defaultPrefs.dailyLogReminder,
                  paydayAlert: dbPrefs.payday_alert ?? defaultPrefs.paydayAlert,
                  holidayCompAlert: dbPrefs.holiday_comp_alert ?? defaultPrefs.holidayCompAlert,
                }
              : fallbackUserState
                ? fallbackUserState.notificationPrefs
                : defaultPrefs,
            holidayCompensationTarget:
              typeof dbPrefs?.holiday_compensation_target === 'number'
                ? dbPrefs.holiday_compensation_target
                : fallbackUserState
                  ? fallbackUserState.holidayCompensationTarget
                  : 2,
            dismissedNotificationIds: Array.from(dismissedSet),
            readGlobalNotificationIds: Array.from(readGlobalSet),
            notifications:
              visibleHydratedNotifs !== null
                ? visibleHydratedNotifs
                : fallbackUserState
                  ? fallbackUserState.notifications
                  : [],
            reminderTracker: fallbackUserState
              ? fallbackUserState.reminderTracker
              : {
                  lastDailyReminderDate: null,
                  lastSalaryReminderMonth: null,
                },
          };
        });
      } catch (err) {
        if (active && epoch === hydrationEpochRef.current) {
          const compHydration = resolveFestivalCompHydrationResult({
            userId: uid,
            data: null,
            error: err,
          });
          const compTransition = applyFestivalCompHydrationToRecords({
            hydration: compHydration,
            existingRecords: festivalCompInputsRef.current,
            activeUserId: uid,
            requestUserId: uid,
            isCurrentEpoch: active && epoch === hydrationEpochRef.current,
            isAccountSwitch,
          });
          if (compTransition.shouldApply) {
            setFestivalCompensationLoadStatus(compHydration.loadStatus);
            setFestivalCompensationLoadErrorKind(compHydration.errorKind);
            setFestivalCompensationLoadErrorMessage(compHydration.errorMessage);
            setFestivalCompensationInputs(compTransition.nextRecords);
            festivalCompInputsRef.current = compTransition.nextRecords;
          }
          setBackupCategoryLoadStatus({
            attendance: 'failed',
            overtime: 'failed',
            leaves: 'failed',
            paySlips: 'failed',
            workplaceSettingsVersions: 'loaded',
            holidayEvents: 'failed',
            leaveRules: 'failed',
            leaveAdjustments: 'failed',
            leavePolicy: 'failed',
            personalCompanies: 'failed',
          });
        }
        notifyNetworkFailure();
      }
    };

    const hydrateFromSession = (
      uid: string,
      email: string,
      userMetadata?: unknown,
      identities?: ReadonlyArray<{ provider?: string }> | null
    ): Promise<void> => {
      // Reuse in-flight hydration for the same user so overlapping mount/auth events never cancel each other.
      if (inFlightHydrationRef.current && inFlightHydrationRef.current.uid === uid) {
        return inFlightHydrationRef.current.promise;
      }
      const promise = runHydration(uid, email, userMetadata, identities).finally(() => {
        if (inFlightHydrationRef.current?.promise === promise) {
          inFlightHydrationRef.current = null;
        }
      });
      inFlightHydrationRef.current = { uid, promise };
      return promise;
    };

    const bootstrapSession = async () => {
      try {
        const { data, error } = await sb.auth.getSession();
        if (error) {
          // Do not force-logout an already-hydrated session on transient network/server hiccups.
          if (!isTransientAuthError(error) || !lastHydratedUidRef.current) {
            if (shouldClearOnSupabaseSignedOut(stateRef.current.user?.id)) {
              clearAuthenticatedState(stateRef.current.user?.id);
            }
            setIsPasswordRecovery(false);
          }
          notifyNetworkFailure();
          return;
        }
        const sessionUser = data.session?.user;
        if (sessionUser) {
          await hydrateFromSession(
            sessionUser.id,
            sessionUser.email ?? '',
            sessionUser.user_metadata,
            sessionUser.identities
          );
          // If an account switch replaced the hydration mid-flight, wait for the latest one before unlocking routes.
          while (active && inFlightHydrationRef.current) {
            await inFlightHydrationRef.current.promise;
          }
        } else {
          if (
            typeof window !== 'undefined' &&
            hasUrlPasswordRecoverySignal(window.location.search, window.location.hash)
          ) {
            setIsPasswordRecovery(false);
          }
          if (shouldClearOnSupabaseSignedOut(stateRef.current.user?.id)) {
            clearAuthenticatedState(stateRef.current.user?.id);
          }
        }
      } catch (err) {
        if (!isTransientAuthError(err) || !lastHydratedUidRef.current) {
          if (shouldClearOnSupabaseSignedOut(stateRef.current.user?.id)) {
            clearAuthenticatedState(stateRef.current.user?.id);
          }
        }
        notifyNetworkFailure();
      } finally {
        window.clearTimeout(safetyTimer);
        if (active) {
          setAuthLoading(false);
        }
      }
    };

    bootstrapSession();

    const { data: authSub } = sb.auth.onAuthStateChange((event, session) => {
      if (!active) return;

      if (event === 'SIGNED_OUT') {
        if (!shouldClearOnSupabaseSignedOut(stateRef.current.user?.id)) {
          return;
        }
        setIsPasswordRecovery(false);
        clearAuthenticatedState(stateRef.current.user?.id);
        return;
      }

      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      }

      const sessionUser = session?.user;
      if (!sessionUser) return;

      // Defer async Supabase queries outside the auth callback to avoid v2 auth lock deadlocks.
      const timerId = window.setTimeout(() => {
        if (!active) return;
        const idx = deferredAuthTimers.indexOf(timerId);
        if (idx >= 0) deferredAuthTimers.splice(idx, 1);

        if (event === 'PASSWORD_RECOVERY') {
          void hydrateFromSession(
            sessionUser.id,
            sessionUser.email ?? '',
            sessionUser.user_metadata,
            sessionUser.identities
          );
          return;
        }

        if (signUpInFlightLangRef.current !== null && event === 'SIGNED_IN') {
          return;
        }

        const shouldSkip = shouldSkipDuplicateHydration({
          event,
          sessionUid: sessionUser.id,
          lastHydratedUid: lastHydratedUidRef.current,
          currentUserId: stateRef.current.user?.id,
          inFlightUid: inFlightHydrationRef.current?.uid ?? null,
        });

        if (shouldSkip) {
          setHasEmailIdentity(hasEmailPasswordIdentity(sessionUser.identities));
          if (
            event === 'USER_UPDATED' &&
            sessionUser.email &&
            stateRef.current.user?.id === sessionUser.id &&
            stateRef.current.user.email !== sessionUser.email
          ) {
            setState((prev) =>
              prev.user && prev.user.id === sessionUser.id
                ? { ...prev, user: { ...prev.user, email: sessionUser.email! } }
                : prev
            );
          }
          return;
        }

        void hydrateFromSession(
          sessionUser.id,
          sessionUser.email ?? '',
          sessionUser.user_metadata,
          sessionUser.identities
        );
      }, 0);
      deferredAuthTimers.push(timerId);
    });

    return () => {
      active = false;
      window.clearTimeout(safetyTimer);
      for (const timerId of deferredAuthTimers) {
        window.clearTimeout(timerId);
      }
      authSub.subscription.unsubscribe();
    };
  }, [notifyNetworkFailure]);

  const resolvedGrades = useMemo(
    () =>
      getCategoryGradesForSchedule(
        state.profile.employment_category,
        normalizeWageScheduleId(state.profile.wage_schedule_id) ?? DEFAULT_LEGAL_WAGE_SCHEDULE_ID
      ),
    [state.profile.employment_category, state.profile.wage_schedule_id]
  );

  const activeGrade = useMemo(
    () =>
      resolveGradeForCategoryDisplay(
        state.profile.grade_id,
        state.profile.base_salary,
        state.profile.employment_category,
        state.profile.wage_schedule_id,
        state.profile.custom_ot_rate,
        state.profile.contract_basic_wage
      ),
    [
      state.profile.base_salary,
      state.profile.contract_basic_wage,
      state.profile.custom_ot_rate,
      state.profile.employment_category,
      state.profile.grade_id,
      state.profile.wage_schedule_id,
    ]
  );
  const activeGradeRef = useRef(activeGrade);
  activeGradeRef.current = activeGrade;

  const signIn = useCallback(
    async ({
      email,
      password,
      isQuickDemo = false,
    }: {
      email: string;
      password?: string;
      isQuickDemo?: boolean;
    }): Promise<{ hasProfile: boolean; role: UserRole }> => {
      const cleanEmail = email.trim().toLowerCase();

      if (!isQuickDemo) {
        if (!isSupabaseConfigured || !supabase) {
          throw new Error('CLOUD_AUTH_NOT_CONFIGURED');
        }
        if (!password || password.length === 0) {
          throw new Error('INVALID_CREDENTIALS');
        }

        const { data, error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (error) {
          throw new Error(error.message);
        }
        const uid = data.user.id;
        const meta = parseProfileMeta(data.user.user_metadata);

        const signInStartLangSeq = languageMutationSeqRef.current;
        const [{ data: userRow, error: userErr }, { data: prof, error: profErr }] =
          await Promise.all([
            supabase.from('users').select('role, is_banned, language_pref, public_id').eq('id', uid).maybeSingle(),
            supabase.from('profiles').select('*').eq('id', uid).maybeSingle(),
          ]);

        if (userRow?.is_banned) {
          removeScopedUserCache(uid);
          clearActiveSessionHint();
          setIsPasswordRecovery(false);
          setHasEmailIdentity(false);
          try {
            await supabase.auth.signOut();
          } catch {
            // Best-effort sign-out
          }
          setState((prev) => buildCleanSignedOutState(prev));
          throw new Error('ACCOUNT_BANNED');
        }

        if (userErr || profErr) {
          notifyNetworkFailure();
        }

        const hasProfile = Boolean(prof || meta?.completed);
        if (hasProfile) {
          completedProfileUidRef.current = uid;
        }
        const prevUidBeforeSignIn = stateRef.current.user?.id;
        if (prevUidBeforeSignIn && prevUidBeforeSignIn !== uid) {
          profileWriteCoordinatorRef.current.invalidateUser(prevUidBeforeSignIn);
          companyPersistenceCoordinatorRef.current.invalidateUser(prevUidBeforeSignIn);
          hydrationEpochRef.current += 1;
          setWorkplaceSettingsVersions([]);
          workplaceSettingsRef.current = [];
          setFestivalCompensationInputs([]);
          festivalCompInputsRef.current = [];
          setFestivalCompensationLoadStatus('idle');
          setFestivalCompensationLoadErrorKind(null);
          setFestivalCompensationLoadErrorMessage(null);
          setBackupCategoryLoadStatus(buildAllBackupStatus('unavailable'));
        }
        profileMutationSeqRef.current += 1;
        setIsPasswordRecovery(false);
        setHasEmailIdentity(hasEmailPasswordIdentity(data.user.identities));
        if (inFlightHydrationRef.current?.uid !== uid) {
          lastHydratedUidRef.current = null;
        }

        let resolvedSignInRole: UserRole =
          (userRow as { role?: string } | null)?.role === 'admin' ? 'admin' : 'worker';
        if (resolvedSignInRole !== 'admin') {
          try {
            const { data: adminCtx } = await supabase.rpc('get_my_admin_context');
            if (
              adminCtx &&
              typeof adminCtx === 'object' &&
              (adminCtx as { is_admin?: boolean }).is_admin === true
            ) {
              resolvedSignInRole = 'admin';
            }
          } catch {
            // Migration 018 RPC optional fallback
          }
        }

        const signInPendingLang =
          typeof window !== 'undefined' ? readPendingAuthLanguage(window.localStorage) : null;
        const signInMetaLang = normalizeLanguagePref(
          (data.user.user_metadata as { language_pref?: unknown } | null)?.language_pref
        );
        const resolvedSignInLanguage = resolveHydratedLanguagePref({
          dbLanguage: (userRow as { language_pref?: unknown } | null)?.language_pref,
          cachedLanguage: stateRef.current.user?.id === uid ? stateRef.current.user.language_pref : null,
          persistedPrefLanguage:
            typeof window !== 'undefined' ? readNonSensitiveLanguage(window.localStorage) : null,
          pendingAuthLanguage: signInPendingLang ?? (!hasProfile ? signInMetaLang : null),
          isNewOrUnprofiledUser: !hasProfile,
          fallbackLanguage: normalizeLanguagePref(i18nConfig.language) ?? language,
          mutatedDuringFetch: languageMutationSeqRef.current !== signInStartLangSeq,
          currentLanguage: i18nConfig.language === 'en' ? 'en' : 'bn',
        });
        writeNonSensitiveLanguage(resolvedSignInLanguage);
        if (
          (signInPendingLang || (!hasProfile && signInMetaLang)) &&
          normalizeLanguagePref((userRow as { language_pref?: unknown } | null)?.language_pref) !==
            resolvedSignInLanguage
        ) {
          void supabase
            .from('users')
            .update({ language_pref: resolvedSignInLanguage })
            .eq('id', uid)
            .then(({ error: langSyncErr }) => {
              if (!langSyncErr && typeof window !== 'undefined') {
                clearPendingAuthLanguage(window.localStorage);
              }
            });
        } else if (
          signInPendingLang &&
          normalizeLanguagePref((userRow as { language_pref?: unknown } | null)?.language_pref) ===
            resolvedSignInLanguage &&
          typeof window !== 'undefined'
        ) {
          clearPendingAuthLanguage(window.localStorage);
        }

        setState((prev) => {
          const isSameUser = isSupabaseSameUser(prev.user?.id, prev.profile?.id, uid);
          const baseState = isSameUser ? prev : buildCleanSignedOutState(prev);
          if (prev.user?.id && prev.user.id !== uid && !isDemoUserId(prev.user.id)) {
            removeScopedUserCache(prev.user.id);
          }
          const storedDob = loadUserDobFromStorage(uid);
          const nextProfile = mergeHydratedProfile({
            uid,
            dbProfile: (prof as Record<string, unknown> | null) ?? null,
            meta,
            localProfile: isSameUser ? prev.profile : null,
            preferLocalOrMeta:
              pendingProfileSyncUidRef.current === uid || meta?.db_synced === false,
          });
          const signInPublicId =
            !isDemoUserId(uid) && isValidPublicUserId((userRow as { public_id?: unknown } | null)?.public_id)
              ? ((userRow as { public_id: string }).public_id).trim()
              : !isDemoUserId(uid) && isSameUser && isValidPublicUserId(prev.user?.public_id)
                ? (prev.user!.public_id as string).trim()
                : undefined;

          return {
            ...baseState,
            user: {
              id: uid,
              email: cleanEmail,
              role: resolvedSignInRole,
              language_pref: resolvedSignInLanguage,
              ...(signInPublicId ? { public_id: signInPublicId } : {}),
            },
            hasCompletedProfile: hasProfile,
            profile: storedDob ? { ...nextProfile, date_of_birth: storedDob } : nextProfile,
          };
        });
        return { hasProfile, role: resolvedSignInRole };
      }

      const prevUid = stateRef.current.user?.id;
      profileWriteCoordinatorRef.current.invalidateAll();
      companyPersistenceCoordinatorRef.current.invalidateAll();
      completedProfileUidRef.current = null;
      pendingProfileSyncUidRef.current = null;
      lastHydratedUidRef.current = null;
      profileMutationSeqRef.current += 1;
      hydrationEpochRef.current += 1;
      setWorkplaceSettingsVersions([]);
      workplaceSettingsRef.current = [];
      setFestivalCompensationInputs([]);
      festivalCompInputsRef.current = [];
      setFestivalCompensationLoadStatus('idle');
      setFestivalCompensationLoadErrorKind(null);
      setFestivalCompensationLoadErrorMessage(null);
      setBackupCategoryLoadStatus(buildAllBackupStatus('loaded'));
      setIsPasswordRecovery(false);
      setHasEmailIdentity(false);

      if (prevUid && !isDemoUserId(prevUid)) {
        removeScopedUserCache(prevUid);
      }

      if (isSupabaseConfigured && supabase) {
        try {
          const { data: sessionData } = await supabase.auth.getSession();
          if (sessionData.session) {
            await supabase.auth.signOut();
          }
        } catch {
          // Ignore network errors while switching to offline Demo Worker mode
        }
      }

      const liveDemoLanguage: LanguagePref =
        normalizeLanguagePref(i18nConfig.language) ??
        (typeof window !== 'undefined' ? readNonSensitiveLanguage(window.localStorage) : null) ??
        language;
      setState((prev) => {
        const nextState = buildDemoSessionState(
          prev,
          liveDemoLanguage,
          getCurrentMonthYear(),
          getTodayIsoDate()
        );
        stateRef.current = nextState;
        return nextState;
      });
      return { hasProfile: true, role: 'worker' };
    },
    [language, notifyNetworkFailure]
  );

  const signUp = useCallback(
    async ({
      email,
      password,
      gender,
    }: {
      email: string;
      password: string;
      gender?: Gender | '';
    }): Promise<{ needsEmailConfirmation: boolean }> => {
      if (!isSupabaseConfigured || !supabase) {
        throw new Error('CLOUD_AUTH_NOT_CONFIGURED');
      }

      const cleanEmail = email.trim().toLowerCase();
      const normalizedGender = normalizeGender(gender);
      const chosenLang: LanguagePref =
        normalizeLanguagePref(i18nConfig.language) ??
        (typeof window !== 'undefined' ? readNonSensitiveLanguage(window.localStorage) : null) ??
        language;

      // Persist chosen language before signUp so concurrent auth listeners or DB trigger
      // defaults ('bn') can never flip the UI back to Bengali.
      languageMutationSeqRef.current += 1;
      signUpInFlightLangRef.current = chosenLang;
      writeNonSensitiveLanguage(chosenLang);
      if (typeof window !== 'undefined') {
        markPendingAuthLanguage(window.localStorage, chosenLang);
      }
      if (i18nConfig.language !== chosenLang) {
        void i18nConfig.changeLanguage(chosenLang);
      }
      document.documentElement.lang = chosenLang;

      try {
        const signupData: Record<string, string> = { language_pref: chosenLang };
        if (normalizedGender) {
          signupData.gender = normalizedGender;
        }

        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: { data: signupData },
        });
        if (error) {
          throw new Error(error.message);
        }
        if (!data.session || !data.user) {
          return { needsEmailConfirmation: true };
        }
        const uid = data.user.id;
        const prevUid = stateRef.current.user?.id;
        if (prevUid && prevUid !== uid) {
          profileWriteCoordinatorRef.current.invalidateUser(prevUid);
          companyPersistenceCoordinatorRef.current.invalidateUser(prevUid);
          if (!isDemoUserId(prevUid)) {
            removeScopedUserCache(prevUid);
          }
        }
        completedProfileUidRef.current = null;
        profileMutationSeqRef.current += 1;
        lastHydratedUidRef.current = uid;
        setIsPasswordRecovery(false);
        setHasEmailIdentity(hasEmailPasswordIdentity(data.user.identities));

        const { error: userUpsertErr } = await supabase.from('users').upsert(
          {
            id: uid,
            email: cleanEmail,
            role: 'worker',
            language_pref: chosenLang,
          },
          { onConflict: 'id' }
        );
        if (userUpsertErr) {
          notifyNetworkFailure();
        } else if (typeof window !== 'undefined') {
          clearPendingAuthLanguage(window.localStorage);
        }

        // Fetch DB-generated permanent 9-digit Public ID immediately after signup provisioning
        const signUpEpoch = hydrationEpochRef.current;
        let provisionedPublicId: string | undefined;
        if (!userUpsertErr) {
          const { data: createdUserRow } = await supabase
            .from('users')
            .select('public_id')
            .eq('id', uid)
            .maybeSingle();
          if (
            hydrationEpochRef.current === signUpEpoch &&
            isValidPublicUserId((createdUserRow as { public_id?: unknown } | null)?.public_id)
          ) {
            provisionedPublicId = ((createdUserRow as { public_id: string }).public_id).trim();
          }
        }

        if (hydrationEpochRef.current !== signUpEpoch) {
          return { needsEmailConfirmation: false };
        }

        setBackupCategoryLoadStatus(buildAllBackupStatus('unavailable'));
        setState((prev) => ({
          ...buildCleanSignedOutState(prev),
          user: {
            id: uid,
            email: cleanEmail,
            role: 'worker',
            language_pref: chosenLang,
            ...(provisionedPublicId ? { public_id: provisionedPublicId } : {}),
          },
          hasCompletedProfile: false,
          profile: {
            ...createBlankProfile(uid),
            gender: normalizedGender,
          },
        }));
        return { needsEmailConfirmation: false };
      } finally {
        signUpInFlightLangRef.current = null;
      }
    },
    [language, notifyNetworkFailure]
  );

  const signInWithGoogle = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) {
      throw new Error('CLOUD_AUTH_NOT_CONFIGURED');
    }
    const chosenLang: LanguagePref =
      normalizeLanguagePref(i18nConfig.language) ??
      (typeof window !== 'undefined' ? readNonSensitiveLanguage(window.localStorage) : null) ??
      language;
    writeNonSensitiveLanguage(chosenLang);
    if (typeof window !== 'undefined') {
      markPendingAuthLanguage(window.localStorage, chosenLang);
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
      },
    });
    if (error) {
      throw new Error(error.message);
    }
  }, [language]);

  const requestPasswordReset = useCallback(async (email: string) => {
    if (!isSupabaseConfigured || !supabase) {
      throw new Error('CLOUD_AUTH_NOT_CONFIGURED');
    }
    const cleanEmail = email.trim().toLowerCase();
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: `${window.location.origin}/login?mode=recovery`,
    });
    if (error) {
      throw new Error(error.message);
    }
  }, []);

  const completePasswordRecovery = useCallback(async (newPassword: string) => {
    if (!isSupabaseConfigured || !supabase) {
      throw new Error('CLOUD_AUTH_NOT_CONFIGURED');
    }
    if (newPassword.length < 6) {
      throw new Error('PASSWORD_TOO_SHORT');
    }
    const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
    if (sessionErr || !sessionData.session?.user) {
      setIsPasswordRecovery(false);
      throw new Error('NO_RECOVERY_SESSION');
    }
    const { data: updated, error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      throw new Error(error.message);
    }
    setIsPasswordRecovery(false);
    setHasEmailIdentity(
      hasEmailPasswordIdentity(updated.user?.identities) || true
    );
  }, []);

  const signOut = useCallback(async () => {
    const prevUid = stateRef.current.user?.id;
    profileWriteCoordinatorRef.current.invalidateAll();
    companyPersistenceCoordinatorRef.current.invalidateAll();
    completedProfileUidRef.current = null;
    pendingProfileSyncUidRef.current = null;
    lastHydratedUidRef.current = null;
    profileMutationSeqRef.current += 1;
    setIsPasswordRecovery(false);
    setHasEmailIdentity(false);

    if (isSupabaseConfigured && supabase) {
      try {
        const { error } = await supabase.auth.signOut();
        if (error) {
          notifyNetworkFailure();
        }
      } catch {
        notifyNetworkFailure();
      }
    }

    if (prevUid && !isDemoUserId(prevUid)) {
      removeScopedUserCache(prevUid);
    }
    clearActiveSessionHint();
    setWorkplaceSettingsVersions([]);
    workplaceSettingsRef.current = [];
    // Invalidate any in-flight hydration or retry requests from the signed-out session
    hydrationEpochRef.current += 1;
    setFestivalCompensationInputs([]);
    festivalCompInputsRef.current = [];
    setFestivalCompensationLoadStatus('idle');
    setFestivalCompensationLoadErrorKind(null);
    setFestivalCompensationLoadErrorMessage(null);
    setBackupCategoryLoadStatus(
      isSupabaseConfigured ? buildAllBackupStatus('unavailable') : buildAllBackupStatus('loaded')
    );

    setState((prev) => {
      const nextState = buildCleanSignedOutState(prev);
      stateRef.current = nextState;
      return nextState;
    });
  }, [notifyNetworkFailure]);

  const cancelPasswordRecovery = useCallback(async () => {
    await signOut();
  }, [signOut]);

  const setLanguage = useCallback(
    (lang: LanguagePref) => {
      languageMutationSeqRef.current += 1;
      i18n.changeLanguage(lang);
      document.documentElement.lang = lang;
      writeNonSensitiveLanguage(lang);
      const uid = stateRef.current.user?.id;
      if (isSupabaseConfigured && supabase && isUuid(uid)) {
        if (typeof window !== 'undefined') {
          clearPendingAuthLanguage(window.localStorage);
        }
        supabase
          .from('users')
          .update({ language_pref: lang })
          .eq('id', uid)
          .then(({ error }) => {
            if (error) notifyNetworkFailure();
          });
      } else if (typeof window !== 'undefined') {
        markPendingAuthLanguage(window.localStorage, lang);
      }
      setState((prev) => ({
        ...prev,
        user: prev.user ? { ...prev.user, language_pref: lang } : prev.user,
      }));
    },
    [i18n, notifyNetworkFailure]
  );

  const createSupabasePersistenceClient = useCallback((): ProfilePersistenceClient | null => {
    if (!isSupabaseConfigured || !supabase) return null;
    const sb = supabase;
    return {
      getSessionUser: async () => {
        const { data } = await sb.auth.getSession();
        const user = data.session?.user;
        return user ? { id: user.id, email: user.email } : null;
      },
      upsertUser: async (payload) => {
        const { error } = await sb.from('users').upsert(payload, { onConflict: 'id' });
        return { error };
      },
      upsertProfile: async (payload) => {
        const { error } = await sb.from('profiles').upsert(payload, { onConflict: 'id' });
        return { error };
      },
      updateAuthMetadata: async (data) => {
        const { error } = await sb.auth.updateUser({ data });
        return { error };
      },
    };
  }, []);

  const createSupabaseCompanyCloudClient = useCallback((): CompanyCloudClient | null => {
    if (!isSupabaseConfigured || !supabase) return null;
    const sb = supabase;
    return {
      getSessionUser: async () => {
        const { data } = await sb.auth.getSession();
        const u = data.session?.user;
        return u ? { id: u.id } : null;
      },
      insertCompany: async (payload) => {
        const { data, error } = await sb
          .from('companies')
          .insert(payload)
          .select('*')
          .single();
        return {
          data: (data as CompanyWithProvenance | null) ?? null,
          error,
        };
      },
      updateCompanyBranches: async (companyId, branches) => {
        const { data, error } = await sb
          .from('companies')
          .update({ branches })
          .eq('id', companyId)
          .select('id')
          .maybeSingle();
        const confirmedId =
          data &&
          typeof data === 'object' &&
          !Array.isArray(data) &&
          typeof (data as { id?: unknown }).id === 'string'
            ? (data as { id: string }).id
            : null;
        return {
          data: confirmedId !== null ? { id: confirmedId } : null,
          error,
        };
      },
    };
  }, []);

  const upsertLocalCompanyState = useCallback(
    (company: CompanyWithProvenance, replaceTempId?: string) => {
      const computeNext = (prev: PersistedState): PersistedState => {
        const existingIdx = prev.companies.findIndex(
          (c) =>
            (replaceTempId && c.id === replaceTempId) ||
            c.id === company.id ||
            areNamesDuplicate(c.name, company.name)
        );
        let nextCompanies: Company[];
        if (existingIdx >= 0) {
          nextCompanies = prev.companies.map((c, idx) =>
            idx === existingIdx
              ? {
                  ...company,
                  branches: mergeUniqueBranches(c.branches, company.branches),
                }
              : c
          );
        } else {
          nextCompanies = [...prev.companies, company];
        }
        const shouldRepointProfileCompany =
          Boolean(replaceTempId) && prev.profile.company_id === replaceTempId;
        return {
          ...prev,
          companies: nextCompanies,
          profile: shouldRepointProfileCompany
            ? { ...prev.profile, company_id: company.id }
            : prev.profile,
        };
      };
      setState(computeNext);
    },
    []
  );

  const upsertLocalCompanyBranchesState = useCallback(
    (companyId: string, branchesToMerge: string[]) => {
      const computeNext = (prev: PersistedState): PersistedState => ({
        ...prev,
        companies: prev.companies.map((c) =>
          c.id === companyId
            ? { ...c, branches: mergeUniqueBranches(c.branches, branchesToMerge) }
            : c
        ),
      });
      setState(computeNext);
    },
    []
  );

  const addCustomCompany = useCallback(
    async (params: {
      name: string;
      branch: string;
      minWageGrade?: string;
    }): Promise<CompanyPersistResult> => {
      const initiatingUid = stateRef.current.user?.id ?? null;
      return executeAddCustomCompany({
        coordinator: companyPersistenceCoordinatorRef.current,
        name: params.name,
        branch: params.branch,
        minWageGrade: params.minWageGrade,
        initiatingUid,
        cloudClient: createSupabaseCompanyCloudClient(),
        isUserActive: (uid) => (stateRef.current.user?.id ?? null) === uid,
        findCompanyByName: (cleanName) =>
          stateRef.current.companies.find((c) => areNamesDuplicate(c.name, cleanName)),
        getLatestCompany: (cid) => stateRef.current.companies.find((c) => c.id === cid),
        upsertLocalCompany: upsertLocalCompanyState,
        upsertLocalBranches: upsertLocalCompanyBranchesState,
        onFailure: notifyNetworkFailure,
      });
    },
    [
      createSupabaseCompanyCloudClient,
      notifyNetworkFailure,
      upsertLocalCompanyBranchesState,
      upsertLocalCompanyState,
    ]
  );

  const addCompanyBranch = useCallback(
    async (companyId: string, branchName: string): Promise<BranchPersistResult> => {
      const initiatingUid = stateRef.current.user?.id ?? null;
      const res = await executeAddCompanyBranch({
        coordinator: companyPersistenceCoordinatorRef.current,
        companyId,
        branchName,
        initiatingUid,
        cloudClient: createSupabaseCompanyCloudClient(),
        isUserActive: (uid) => (stateRef.current.user?.id ?? null) === uid,
        getLatestCompany: (cid) => stateRef.current.companies.find((c) => c.id === cid),
        upsertLocalBranches: upsertLocalCompanyBranchesState,
        onFailure: notifyNetworkFailure,
      });
      return {
        ok: res.ok,
        status: res.status,
        dbSynced: res.dbSynced,
        savedLocally: res.savedLocally,
        errorMessage: res.errorMessage,
      };
    },
    [createSupabaseCompanyCloudClient, notifyNetworkFailure, upsertLocalCompanyBranchesState]
  );

  const completeOnboarding = useCallback(
    async (patch: Partial<WorkerProfile>): Promise<ProfileSaveResult> => {
      const curState = stateRef.current;
      const userId = curState.user?.id ?? curState.profile.id;
      const scheduleId =
        normalizeWageScheduleId(patch.wage_schedule_id) ??
        normalizeWageScheduleId(curState.profile.wage_schedule_id) ??
        DEFAULT_LEGAL_WAGE_SCHEDULE_ID;
      const nextCategory = normalizeEmploymentCategory(
        patch.employment_category ?? curState.profile.employment_category
      );
      const scheduleGrades = getCategoryGradesForSchedule(nextCategory, scheduleId);
      const nextCompanyId =
        patch.company_id !== undefined ? patch.company_id : curState.profile.company_id;
      const matchedCompany = curState.companies.find((c) => c.id === nextCompanyId);
      const isStarterCompany = INITIAL_COMPANIES.some((ic) => ic.id === nextCompanyId);
      const resolvedCustomCompanyName =
        patch.custom_company_name !== undefined
          ? patch.custom_company_name
          : matchedCompany && !isStarterCompany
            ? matchedCompany.name
            : isStarterCompany
              ? ''
              : curState.profile.custom_company_name ?? '';
      const selectedGrade =
        scheduleGrades.find((g) => g.id === patch.grade_id) ??
        scheduleGrades.find((g) => g.id === curState.profile.grade_id) ??
        (nextCategory === 'worker' ? scheduleGrades[scheduleGrades.length - 1] : undefined);
      const fallbackBaseSalary = selectedGrade
        ? selectedGrade.basic_wage +
          selectedGrade.house_rent +
          selectedGrade.medical +
          selectedGrade.conveyance +
          selectedGrade.food
        : nextCategory === 'employee'
          ? 0
          : curState.profile.base_salary;
      const resolvedDesignation =
        patch.designation?.trim() ||
        curState.profile.designation?.trim() ||
        (nextCategory === 'worker'
          ? getDefaultDesignationIdForGrade(selectedGrade?.id ?? patch.grade_id)
          : 'supervisor');

      const nextProfile: WorkerProfile = {
        ...curState.profile,
        ...patch,
        id: userId,
        custom_company_name: resolvedCustomCompanyName,
        wage_schedule_id: scheduleId,
        employment_category: nextCategory,
        grade_id:
          patch.grade_id !== undefined
            ? patch.grade_id
            : selectedGrade?.id ?? (nextCategory === 'employee' ? null : curState.profile.grade_id),
        designation: resolvedDesignation,
        snack_bill_rate:
          patch.snack_bill_rate ?? curState.profile.snack_bill_rate ?? DEFAULT_SNACK_BILL_BDT,
        night_bill_rate:
          patch.night_bill_rate ?? curState.profile.night_bill_rate ?? DEFAULT_NIGHT_BILL_BDT,
        base_salary: patch.base_salary ?? fallbackBaseSalary,
        ...(patch.date_of_birth !== undefined
          ? { date_of_birth: patch.date_of_birth }
          : curState.profile.date_of_birth !== undefined
            ? { date_of_birth: curState.profile.date_of_birth }
            : {}),
      };
      if (patch.date_of_birth !== undefined) {
        saveUserDobToStorage(userId, patch.date_of_birth);
      }

      completedProfileUidRef.current = userId;
      pendingProfileSyncUidRef.current = userId;
      profileMutationSeqRef.current += 1;

      setState((prev) => {
        const nextState: PersistedState = {
          ...prev,
          hasCompletedProfile: true,
          grades: scheduleGrades,
          profile: nextProfile,
          registeredAccounts: prev.registeredAccounts.map((acc) =>
            acc.email === prev.user?.email
              ? {
                  ...acc,
                  hasCompletedProfile: true,
                  gender: normalizeGender(nextProfile.gender),
                }
              : acc
          ),
        };
        stateRef.current = nextState;
        return nextState;
      });

      const persistenceClient = createSupabasePersistenceClient();
      if (persistenceClient && isUuid(userId)) {
        return profileWriteCoordinatorRef.current.enqueue({
          userId,
          isUserActive: (uid) => stateRef.current.user?.id === uid,
          execute: (ctx) =>
            persistProfileSnapshotToSupabase({
              client: persistenceClient,
              userId,
              fallbackEmail: curState.user?.email ?? '',
              languagePref: curState.user?.language_pref ?? language,
              profile: nextProfile,
              ctx,
              onDbSynced: () => {
                if (pendingProfileSyncUidRef.current === userId) {
                  pendingProfileSyncUidRef.current = null;
                }
              },
              onFailure: () => {
                notifyNetworkFailure();
              },
            }),
        });
      }

      return { ok: true, status: 'local_only', dbSynced: false, savedLocally: true };
    },
    [createSupabasePersistenceClient, language, notifyNetworkFailure]
  );

  const updateProfile = useCallback(
    async (
      patch: Partial<WorkerProfile>,
      options?: { effectiveFrom?: string; recalculateUnlockedMonth?: boolean }
    ): Promise<ProfileSaveResult> => {
      const curState = stateRef.current;
      const prevProfile = curState.profile;
      const nextScheduleId =
        normalizeWageScheduleId(patch.wage_schedule_id) ??
        normalizeWageScheduleId(prevProfile.wage_schedule_id) ??
        DEFAULT_LEGAL_WAGE_SCHEDULE_ID;
      const nextCategory = normalizeEmploymentCategory(
        patch.employment_category ?? prevProfile.employment_category
      );
      const nextGrades = getCategoryGradesForSchedule(nextCategory, nextScheduleId);
      const nextGradeId = patch.grade_id !== undefined ? patch.grade_id : prevProfile.grade_id;
      const categoryChanged =
        patch.employment_category !== undefined &&
        normalizeEmploymentCategory(patch.employment_category) !==
          normalizeEmploymentCategory(prevProfile.employment_category);
      const gradeOrScheduleChanged =
        (patch.wage_schedule_id !== undefined &&
          patch.wage_schedule_id !== prevProfile.wage_schedule_id) ||
        (patch.grade_id !== undefined && patch.grade_id !== prevProfile.grade_id);
      const nextGrade = nextGradeId ? nextGrades.find((g) => g.id === nextGradeId) : undefined;
      const gradeChanged = patch.grade_id !== undefined && patch.grade_id !== prevProfile.grade_id;
      // Preserve custom/existing base_salary unless caller supplies patch.base_salary or explicitly switches to a worker preset grade.
      const computedBase =
        !categoryChanged && gradeChanged && nextGrade
          ? nextGrade.basic_wage +
            nextGrade.house_rent +
            nextGrade.medical +
            nextGrade.conveyance +
            nextGrade.food
          : !categoryChanged && gradeOrScheduleChanged && nextGrade && nextCategory === 'worker'
            ? nextGrade.basic_wage +
              nextGrade.house_rent +
              nextGrade.medical +
              nextGrade.conveyance +
              nextGrade.food
            : prevProfile.base_salary;

      const resolvedUid = curState.user?.id ?? prevProfile.id;
      const companyChanged =
        patch.company_id !== undefined && patch.company_id !== prevProfile.company_id;
      const nextCompanyId =
        patch.company_id !== undefined ? patch.company_id : prevProfile.company_id;
      const matchedCompany = curState.companies.find((c) => c.id === nextCompanyId);
      const isStarterCompany = INITIAL_COMPANIES.some((ic) => ic.id === nextCompanyId);
      const resolvedCustomCompanyName =
        patch.custom_company_name !== undefined
          ? patch.custom_company_name
          : patch.company_id !== undefined
            ? matchedCompany && !isStarterCompany
              ? matchedCompany.name
              : ''
            : prevProfile.custom_company_name ?? '';
      const resolvedBranch =
        patch.branch !== undefined
          ? patch.branch
          : companyChanged
            ? matchedCompany?.branches.some((b) => areNamesDuplicate(b, prevProfile.branch))
              ? prevProfile.branch
              : ''
            : prevProfile.branch;

      const rawBase = patch.base_salary ?? computedBase;
      const nextProfileSnapshot: WorkerProfile = {
        ...prevProfile,
        ...patch,
        id: resolvedUid,
        custom_company_name: resolvedCustomCompanyName,
        branch: resolvedBranch,
        wage_schedule_id: nextScheduleId,
        employment_category: nextCategory,
        base_salary: sanitizeNonNegativeNumber(rawBase, prevProfile.base_salary),
        contract_basic_wage:
          patch.contract_basic_wage !== undefined
            ? sanitizePositiveOrNull(patch.contract_basic_wage)
            : prevProfile.contract_basic_wage,
        custom_ot_rate:
          patch.custom_ot_rate !== undefined
            ? sanitizePositiveOrNull(patch.custom_ot_rate)
            : prevProfile.custom_ot_rate,
        dearness_allowance:
          patch.dearness_allowance !== undefined
            ? sanitizeNonNegativeNumber(patch.dearness_allowance, 0)
            : sanitizeNonNegativeNumber(prevProfile.dearness_allowance, 0),
        snack_bill_rate:
          patch.snack_bill_rate !== undefined
            ? sanitizeNonNegativeNumber(patch.snack_bill_rate, DEFAULT_SNACK_BILL_BDT)
            : sanitizeNonNegativeNumber(prevProfile.snack_bill_rate, DEFAULT_SNACK_BILL_BDT),
        night_bill_rate:
          patch.night_bill_rate !== undefined
            ? sanitizeNonNegativeNumber(patch.night_bill_rate, DEFAULT_NIGHT_BILL_BDT)
            : sanitizeNonNegativeNumber(prevProfile.night_bill_rate, DEFAULT_NIGHT_BILL_BDT),
        attendance_bonus:
          patch.attendance_bonus !== undefined
            ? sanitizeNonNegativeNumber(patch.attendance_bonus, 0)
            : sanitizeNonNegativeNumber(prevProfile.attendance_bonus, 0),
        target_bonus:
          patch.target_bonus !== undefined
            ? sanitizeNonNegativeNumber(patch.target_bonus, 0)
            : sanitizeNonNegativeNumber(prevProfile.target_bonus, 0),
        festival_bonus:
          patch.festival_bonus !== undefined
            ? sanitizeNonNegativeNumber(patch.festival_bonus, 0)
            : sanitizeNonNegativeNumber(prevProfile.festival_bonus, 0),
        weight:
          patch.weight !== undefined
            ? sanitizePositiveOrNull(patch.weight)
            : sanitizePositiveOrNull(prevProfile.weight),
        photo_url:
          patch.photo_url !== undefined
            ? isSafeImageUrl(patch.photo_url)
              ? patch.photo_url.trim()
              : ''
            : prevProfile.photo_url,
      };

      const hasDobPatch = patch.date_of_birth !== undefined;
      if (hasDobPatch && resolvedUid) {
        saveUserDobToStorage(resolvedUid, patch.date_of_birth ?? null);
      }
      const isDobOnlyPatch =
        hasDobPatch && Object.keys(patch).every((key) => key === 'date_of_birth');

      const todayIso = getTodayIsoDate();
      const requestedEffectiveFrom = options?.effectiveFrom?.trim();
      const effectiveFrom =
        requestedEffectiveFrom && isValidIsoDate(requestedEffectiveFrom)
          ? requestedEffectiveFrom
          : todayIso;

      const prevGrade = curState.grades.find((g) => g.id === prevProfile.grade_id) ?? null;
      const prevVersionsForCheck = workplaceSettingsRef.current;
      const hasTargetDateVersionDiff =
        !isDobOnlyPatch &&
        hasCompensationDiffAgainstTargetDate({
          versions: prevVersionsForCheck,
          effectiveFrom,
          todayIso,
          userId: resolvedUid,
          nextProfile: nextProfileSnapshot,
          defaultSnackRate: DEFAULT_SNACK_BILL_BDT,
          defaultNightRate: DEFAULT_NIGHT_BILL_BDT,
        });
      const shouldCreateCompVersion =
        !isDobOnlyPatch &&
        (hasCompensationProfileChanged(prevProfile, nextProfileSnapshot) ||
          hasTargetDateVersionDiff);
      const isFutureCompChange = shouldCreateCompVersion && effectiveFrom > todayIso;
      const compKeys = new Set<keyof WorkerProfile>([
        'wage_schedule_id',
        'employment_category',
        'grade_id',
        'base_salary',
        'contract_basic_wage',
        'custom_ot_rate',
        'dearness_allowance',
        'snack_bill_rate',
        'night_bill_rate',
        'attendance_bonus',
        'target_bonus',
        'festival_bonus',
      ]);
      const hasNonCompFieldChange = Object.keys(patch).some(
        (key) => !compKeys.has(key as keyof WorkerProfile)
      );
      const effectiveProfileToSave: WorkerProfile = isFutureCompChange
        ? {
            ...nextProfileSnapshot,
            wage_schedule_id: prevProfile.wage_schedule_id,
            employment_category: prevProfile.employment_category,
            grade_id: prevProfile.grade_id,
            base_salary: prevProfile.base_salary,
            contract_basic_wage: prevProfile.contract_basic_wage,
            custom_ot_rate: prevProfile.custom_ot_rate,
            dearness_allowance: prevProfile.dearness_allowance,
            snack_bill_rate: prevProfile.snack_bill_rate,
            night_bill_rate: prevProfile.night_bill_rate,
            attendance_bonus: prevProfile.attendance_bonus,
            target_bonus: prevProfile.target_bonus,
            festival_bonus: prevProfile.festival_bonus,
          }
        : nextProfileSnapshot;

      const prevVersionsSnapshot = workplaceSettingsRef.current;
      let compResult: ReturnType<typeof createCompensationVersionFromProfileChange> | null = null;
      if (shouldCreateCompVersion && resolvedUid) {
        const historicalDates = [
          ...curState.attendance
            .filter((a) => matchesScopedUser(a.user_id, resolvedUid))
            .map((a) => a.date),
          ...curState.overtime
            .filter((o) => matchesScopedUser(o.user_id, resolvedUid))
            .map((o) => o.date),
        ].filter(Boolean);
        historicalDates.sort();
        const scopedOtForComp = curState.overtime.filter((o) =>
          matchesScopedUser(o.user_id, resolvedUid)
        );
        const scopedSlipsForComp = curState.paySlips.filter((s) =>
          matchesScopedUser(s.user_id, resolvedUid)
        );
        const requestedTargetMonth = /^\d{4}-(0[1-9]|1[0-2])-01$/.test(effectiveFrom)
          ? effectiveFrom.slice(0, 7)
          : null;
        const allowOverrideUnlockedMonth =
          options?.recalculateUnlockedMonth &&
          requestedTargetMonth &&
          !scopedSlipsForComp.some((s) => s.locked !== false && s.month_year === requestedTargetMonth)
            ? requestedTargetMonth
            : null;
        compResult = createCompensationVersionFromProfileChange({
          existing: prevVersionsSnapshot,
          userId: resolvedUid,
          prevProfile,
          nextProfile: nextProfileSnapshot,
          prevGrade,
          nextGrade: nextGrade ?? prevGrade,
          effectiveFrom,
          earliestHistoricalDate: historicalDates[0] ?? null,
          defaultWeeklyOffDay: curState.leavePolicy.weekly_off_day,
          overtimeRecords: scopedOtForComp,
          paySlips: scopedSlipsForComp,
          allowOverrideUnlockedMonth,
        });
        if (compResult.effectiveDateOverlapBlocked || compResult.protectedSameDayBlocked) {
          const isBn = (curState.user?.language_pref ?? i18nConfig.language) === 'bn';
          const months = (compResult.blockedLockedPaySlipMonths ?? []).join(', ');
          const refDates = (compResult.blockedReferencedDates ?? []).slice(0, 3).join(', ');
          const endDate = compResult.blockedExistingEndDate ?? null;
          toast.error(
            compResult.protectedSameDayBlocked
              ? months
                ? isBn
                  ? `এই তারিখের নিয়মটি লক করা পে-স্লিপ (${months}) দ্বারা সুরক্ষিত। অন্য একটি আনলকড মাস নির্বাচন করুন।`
                  : `This date’s rule is protected by locked pay slip month(s) (${months}). Choose an unlocked month.`
                : refDates
                  ? isBn
                    ? `এই তারিখের নিয়মটি আগের ওভারটাইম এন্ট্রি (${refDates}) দ্বারা ব্যবহৃত হচ্ছে। পরবর্তী আনলকড মাস নির্বাচন করুন।`
                    : `This date’s rule is referenced by saved overtime (${refDates}). Select a later unlocked month.`
                  : isBn
                    ? 'এই তারিখে সংরক্ষিত ওভারটাইম বা লক করা পে-স্লিপের কারণে একই তারিখের বেতন/রেট পুনরায় পরিবর্তন করা যাবে না। পরবর্তী কার্যকর তারিখ নির্বাচন করুন।'
                    : 'Cannot overwrite this date’s compensation rule because saved overtime or a locked pay slip protects it. Select a later effective date.'
              : endDate
                ? isBn
                  ? `আগের একটি সুরক্ষিত নিয়মের শেষ তারিখ ইতিমধ্যে ${endDate} হিসেবে নির্ধারিত আছে, তাই বর্তমান মাস (${effectiveFrom}) থেকে সেটি ছোট করা যায়নি। অনুগ্রহ করে আগামী মাস (${getNextMonthStartIso(endDate)}) নির্বাচন করুন।`
                  : `A previous protected rule already ends on ${endDate}, so it cannot be shortened to start a new rule on ${effectiveFrom}. Please choose Next Month (${getNextMonthStartIso(endDate)}).`
                : isBn
                  ? months
                    ? `এই মাসটি লক করা পে-স্লিপ (${months}) দ্বারা সুরক্ষিত; আগের নিয়ম বন্ধ না করে ওভারল্যাপ ভার্সন তৈরি করা যাবে না। অনুগ্রহ করে লক করা মাসের পরের কার্যকর তারিখ দিন।`
                    : refDates
                      ? `সুরক্ষিত ওভারটাইম রেকর্ড (${refDates})-এর কারণে আগের নিয়মটি বন্ধ করা যায়নি; ওভারল্যাপ এড়াতে নতুন কার্যকর তারিখ দিন।`
                      : 'সুরক্ষিত পুরোনো ওভারটাইম রেকর্ডের কারণে আগের নিয়মটি বন্ধ করা যায়নি; ওভারল্যাপ এড়াতে নতুন কার্যকর তারিখ দিন।'
                  : months
                    ? `Cannot create an overlapping version while locked pay slip month(s) (${months}) protect the previous rule. Choose an effective date after the locked month (policy decision required for mid-month changes).`
                    : refDates
                      ? `Cannot create an overlapping version because saved overtime (${refDates}) protects the previous rule. Choose a later effective date.`
                      : 'Cannot create an overlapping version because saved overtime protects the previous rule. Choose a later effective date.',
            { id: 'comp-save-blocked' }
          );
          return {
            ok: false,
            status: 'cloud_failed',
            dbSynced: false,
            savedLocally: false,
            errorMessage: compResult.protectedSameDayBlocked
              ? 'protected_same_day_blocked'
              : 'effective_date_overlap_blocked',
          };
        }
      }

      const shouldSkipProfileWrite = isDobOnlyPatch || (isFutureCompChange && !hasNonCompFieldChange);
      if (!shouldSkipProfileWrite) {
        profileMutationSeqRef.current += 1;
        pendingProfileSyncUidRef.current = resolvedUid;
      }

      if (!isFutureCompChange || hasNonCompFieldChange) {
        setState((prev) => {
          const nextState: PersistedState = {
            ...prev,
            grades: isFutureCompChange ? prev.grades : nextGrades,
            profile: effectiveProfileToSave,
            registeredAccounts: prev.registeredAccounts.map((acc) =>
              acc.email === prev.user?.email
                ? { ...acc, gender: normalizeGender(effectiveProfileToSave.gender) }
                : acc
            ),
          };
          stateRef.current = nextState;
          return nextState;
        });
      }

      let compCloudSynced = false;
      let compVersionRejectedByDb = false;
      if (compResult && resolvedUid) {
        if (compResult.protectedBaselineSkipped) {
          const isBn = (curState.user?.language_pref ?? i18nConfig.language) === 'bn';
          toast(
            isBn
              ? 'সুরক্ষিত পুরোনো শিফট বা লক করা পে-স্লিপের নিয়মটি অপরিবর্তিত রাখা হয়েছে; নতুন বেতন/রেট নতুন কার্যকর তারিখ থেকে প্রযোজ্য হবে।'
              : 'Protected historical shift or locked pay-slip rule was preserved unchanged; new rates apply from the new effective date.'
          );
        }

        const isUnlockedMonthOverride = Boolean(
          options?.recalculateUnlockedMonth &&
            /^\d{4}-(0[1-9]|1[0-2])-01$/.test(effectiveFrom) &&
            compResult.createdVersion
        );
        const targetMonthYear = isUnlockedMonthOverride ? effectiveFrom.slice(0, 7) : '';
        const touchedVersionIds = new Set<string>();
        if (isUnlockedMonthOverride) {
          if (compResult.createdVersion) touchedVersionIds.add(compResult.createdVersion.id);
          for (const cv of compResult.closedVersions) {
            touchedVersionIds.add(cv.id);
          }
        }
        const prevMonthOtToDetach = isUnlockedMonthOverride
          ? stateRef.current.overtime.filter(
              (rec) =>
                matchesScopedUser(rec.user_id, resolvedUid) &&
                rec.date.startsWith(`${targetMonthYear}-`) &&
                Boolean(rec.compensation_version_id) &&
                touchedVersionIds.has(rec.compensation_version_id as string)
            )
          : [];
        const isOfflineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
        const canDetachInCloud =
          isUnlockedMonthOverride &&
          prevMonthOtToDetach.length > 0 &&
          isSupabaseConfigured &&
          supabase &&
          isUuid(resolvedUid) &&
          !isOfflineNow;
        let detachedInCloud = false;

        // STEP 1 (for repeated edits like 60 -> 70 -> 80 in an unlocked current month):
        // Temporarily detach ONLY the unlocked target month's OT rows from the version IDs being
        // updated/closed so the live PostgreSQL trigger `trg_prevent_referenced_workplace_version_mutation`
        // sees zero references and allows updating the unlocked month's rate cleanly.
        if (canDetachInCloud && supabase) {
          const { error: detachErr } = await supabase
            .from('overtime')
            .update({ compensation_version_id: null })
            .eq('user_id', resolvedUid)
            .in(
              'date',
              prevMonthOtToDetach.map((r) => r.date)
            );
          if (!detachErr) {
            detachedInCloud = true;
          }
        }

        const restoreDetachedOtInCloud = async () => {
          if (!detachedInCloud || !supabase) return;
          const byOldVersion = new Map<string, string[]>();
          for (const r of prevMonthOtToDetach) {
            const oldVid = r.compensation_version_id;
            if (!oldVid) continue;
            const list = byOldVersion.get(oldVid) ?? [];
            list.push(r.date);
            byOldVersion.set(oldVid, list);
          }
          for (const [oldVid, dates] of byOldVersion.entries()) {
            await supabase
              .from('overtime')
              .update({ compensation_version_id: oldVid })
              .eq('user_id', resolvedUid)
              .in('date', dates);
          }
        };

        if (compResult.changed) {
          setWorkplaceSettingsVersions(compResult.versions);
          workplaceSettingsRef.current = compResult.versions;
          saveWorkplaceSettingsVersions(resolvedUid, compResult.versions);
          if (isSupabaseConfigured && supabase && isUuid(resolvedUid)) {
            const persistMap = new Map<string, WorkplaceSettingsVersion>();
            for (const item of [
              compResult.baselineVersion,
              ...(compResult.backfilledVersions ?? []),
              ...compResult.closedVersions,
              compResult.createdVersion,
            ]) {
              if (item) persistMap.set(item.id, item);
            }
            const toPersist = Array.from(persistMap.values());
            if (toPersist.length > 0) {
              const rowsToUpsert = toPersist.map((v) =>
                mapWorkplaceVersionToSupabaseRow(resolvedUid, v)
              );
              const enqueueRows = () => {
                for (const row of rowsToUpsert) {
                  enqueueOfflineSyncOp({
                    userId: resolvedUid,
                    type: 'upsert_workplace_version',
                    dedupeKey: `wpsv:${String(row.client_version_id)}`,
                    payload: row,
                  });
                }
              };
              const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
              if (isOffline) {
                enqueueRows();
              } else {
                const epochAtCall = hydrationEpochRef.current;
                const { error } = await supabase
                  .from('workplace_settings_versions')
                  .upsert(rowsToUpsert, { onConflict: 'user_id,client_version_id' });
                if (!error) {
                  compCloudSynced = true;
                } else if (isImmutableTriggerError(error)) {
                  compVersionRejectedByDb = true;
                  await restoreDetachedOtInCloud();
                  if (isSessionEpochActive(resolvedUid, epochAtCall)) {
                    setWorkplaceSettingsVersions(prevVersionsSnapshot);
                    workplaceSettingsRef.current = prevVersionsSnapshot;
                    saveWorkplaceSettingsVersions(resolvedUid, prevVersionsSnapshot);
                    setState((prev) => {
                      const reverted: PersistedState = {
                        ...prev,
                        grades: curState.grades,
                        profile: prevProfile,
                      };
                      stateRef.current = reverted;
                      return reverted;
                    });
                  }
                  const isBn = (stateRef.current.user?.language_pref ?? language) === 'bn';
                  toast.error(
                    isBn
                      ? 'ডাটাবেস সুরক্ষা নীতির কারণে পুরোনো বেতনের নিয়মটি পরিবর্তন করা যায়নি; আগের ইতিহাস অপরিবর্তিত আছে।'
                      : 'Database immutability protection rejected modifying a protected historical compensation rule; existing history was preserved.'
                  );
                  return {
                    ok: false,
                    status: 'cloud_failed',
                    dbSynced: false,
                    savedLocally: false,
                    errorMessage: 'db_immutability_rejected',
                  };
                } else {
                  await restoreDetachedOtInCloud();
                  const code = typeof error.code === 'string' ? error.code : '';
                  const msg = typeof error.message === 'string' ? error.message.toLowerCase() : '';
                  const missingTable =
                    code === '42P01' ||
                    code === 'PGRST205' ||
                    msg.includes('does not exist') ||
                    msg.includes('could not find the table');
                  if (!missingTable) {
                    if (isLikelyNetworkError(error)) {
                      enqueueRows();
                      notifyNetworkFailure();
                    } else {
                      compVersionRejectedByDb = true;
                      if (isSessionEpochActive(resolvedUid, epochAtCall)) {
                        setWorkplaceSettingsVersions(prevVersionsSnapshot);
                        workplaceSettingsRef.current = prevVersionsSnapshot;
                        saveWorkplaceSettingsVersions(resolvedUid, prevVersionsSnapshot);
                        setState((prev) => {
                          const reverted: PersistedState = {
                            ...prev,
                            grades: curState.grades,
                            profile: prevProfile,
                          };
                          stateRef.current = reverted;
                          return reverted;
                        });
                      }
                      const isBn = (stateRef.current.user?.language_pref ?? language) === 'bn';
                      toast.error(
                        isBn
                          ? 'ডাটাবেসে নতুন বেতন/রেটের নিয়ম সংরক্ষণ করা যায়নি; আগের তথ্য অপরিবর্তিত রাখা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।'
                          : 'Could not save the new compensation rule to the database; previous records were preserved. Please try again.'
                      );
                      return {
                        ok: false,
                        status: 'cloud_failed',
                        dbSynced: false,
                        savedLocally: false,
                        errorMessage: 'workplace_version_db_failed',
                      };
                    }
                  }
                }
              }
            }
          }
        }
        // If user explicitly chose to apply from the start of an unlocked month (YYYY-MM-01),
        // recalculate ONLY that month's OT snapshot records with the new rates so the entire
        // month stays consistent while all earlier months and locked PaySlips stay untouched.
        if (
          !compVersionRejectedByDb &&
          isUnlockedMonthOverride &&
          compResult.createdVersion
        ) {
          const resolvedGradeForRecalc = nextGrade ?? prevGrade;
          const nextHourlyOtRate =
            compResult.createdVersion.compensation.hourly_ot_rate ??
            resolveEffectiveHourlyOtRate({
              basicWage: resolvedGradeForRecalc?.basic_wage ?? 0,
              customOtRate: nextProfileSnapshot.custom_ot_rate,
              dearnessAllowance: nextProfileSnapshot.dearness_allowance ?? 0,
              isContractualUnverified: resolvedGradeForRecalc?.is_contractual_unverified,
            });
          const nextSnackRate =
            compResult.createdVersion.allowances.snack_bill_amount ??
            nextProfileSnapshot.snack_bill_rate ??
            DEFAULT_SNACK_BILL_BDT;
          const nextNightRate =
            compResult.createdVersion.allowances.night_bill_amount ??
            nextProfileSnapshot.night_bill_rate ??
            DEFAULT_NIGHT_BILL_BDT;

          const recalcRes = recalculateUnlockedMonthOvertimeSnapshots({
            overtimeRecords: stateRef.current.overtime,
            monthYear: targetMonthYear,
            userId: resolvedUid,
            hourlyOtRate: nextHourlyOtRate,
            snackRate: nextSnackRate,
            nightRate: nextNightRate,
            compensationVersionId: compResult.createdVersion.id,
            paySlips: stateRef.current.paySlips.filter((s) =>
              matchesScopedUser(s.user_id, resolvedUid)
            ),
            calculationVersion: OVERTIME_CALCULATION_VERSION,
          });

          if (!recalcRes.blockedByLockedPaySlip && recalcRes.changedRecords.length > 0) {
            const prevOvertimeSnapshot = stateRef.current.overtime;
            const epochAtOtCall = hydrationEpochRef.current;
            setState((prev) => {
              const nextState: PersistedState = {
                ...prev,
                overtime: recalcRes.updatedOvertime,
              };
              stateRef.current = nextState;
              return nextState;
            });

            if (isSupabaseConfigured && supabase && isUuid(resolvedUid)) {
              const otRowsFull = recalcRes.changedRecords.map((rec) => ({
                user_id: resolvedUid,
                date: rec.date,
                hours: rec.hours,
                snack_bill: rec.snack_bill,
                night_bill: rec.night_bill,
                calculated_amount: rec.calculated_amount,
                duty_type: rec.duty_type ?? 'regular_ot',
                overtime_entry_method: rec.overtime_entry_method ?? 'hours',
                overtime_start_time: rec.overtime_start_time ?? null,
                overtime_end_time: rec.overtime_end_time ?? null,
                overtime_break_duration: rec.overtime_break_duration ?? 0,
                applied_hourly_ot_rate: rec.applied_hourly_ot_rate ?? null,
                applied_snack_rate: rec.applied_snack_rate ?? null,
                applied_night_rate: rec.applied_night_rate ?? null,
                pure_ot_amount: rec.pure_ot_amount ?? null,
                snack_allowance_amount: rec.snack_allowance_amount ?? null,
                night_allowance_amount: rec.night_allowance_amount ?? null,
                compensation_version_id: rec.compensation_version_id ?? null,
                rate_provenance: rec.rate_provenance ?? 'snapshot_verified',
                calculation_version: rec.calculation_version ?? OVERTIME_CALCULATION_VERSION,
              }));
              const enqueueOtRows = () => {
                for (const row of otRowsFull) {
                  enqueueOfflineSyncOp({
                    userId: resolvedUid,
                    type: 'upsert_overtime',
                    dedupeKey: `ot:${row.date}`,
                    payload: row,
                  });
                }
              };
              const handleOtNonNetworkFailure = async () => {
                await restoreDetachedOtInCloud();
                if (isSessionEpochActive(resolvedUid, epochAtOtCall)) {
                  setState((prev) => {
                    const reverted: PersistedState = {
                      ...prev,
                      overtime: prevOvertimeSnapshot,
                      grades: curState.grades,
                      profile: prevProfile,
                    };
                    stateRef.current = reverted;
                    return reverted;
                  });
                }
                const isBn = (stateRef.current.user?.language_pref ?? language) === 'bn';
                toast.error(
                  isBn
                    ? 'ডাটাবেসে এই মাসের ওভারটাইম হিসাব আপডেট করা যায়নি। কোনো আংশিক পরিবর্তন না করতে আগের ওটি লিংক পুনরুদ্ধার করা হয়েছে; অনুগ্রহ করে আবার সেভ করুন।'
                    : 'Could not update this month’s overtime records in the database. Detached links were restored to avoid silent drift; please save again.'
                );
                return {
                  ok: false as const,
                  status: 'cloud_failed' as const,
                  dbSynced: false,
                  savedLocally: false,
                  errorMessage: 'overtime_recalc_db_failed',
                };
              };
              const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
              if (isOffline) {
                enqueueOtRows();
              } else {
                const { error: otErr } = await supabase
                  .from('overtime')
                  .upsert(otRowsFull, { onConflict: 'user_id,date' });
                if (otErr && /column|schema cache/i.test(String(otErr.message ?? ''))) {
                  const otRowsFallback = recalcRes.changedRecords.map((rec) => ({
                    user_id: resolvedUid,
                    date: rec.date,
                    hours: rec.hours,
                    snack_bill: rec.snack_bill,
                    night_bill: rec.night_bill,
                    calculated_amount: rec.calculated_amount,
                  }));
                  const fallbackRes = await supabase
                    .from('overtime')
                    .upsert(otRowsFallback, { onConflict: 'user_id,date' });
                  if (fallbackRes.error) {
                    if (isLikelyNetworkError(fallbackRes.error)) {
                      enqueueOtRows();
                      notifyNetworkFailure();
                    } else {
                      return await handleOtNonNetworkFailure();
                    }
                  }
                } else if (otErr) {
                  if (isLikelyNetworkError(otErr)) {
                    enqueueOtRows();
                    notifyNetworkFailure();
                  } else {
                    return await handleOtNonNetworkFailure();
                  }
                }
              }
            }
          }
        }
      }

      if (shouldSkipProfileWrite) {
        return {
          ok: true,
          status: compCloudSynced ? 'synced' : 'local_only',
          dbSynced: compCloudSynced,
          savedLocally: true,
        };
      }

      const persistenceClient = createSupabasePersistenceClient();
      if (persistenceClient && isUuid(nextProfileSnapshot.id)) {
        return profileWriteCoordinatorRef.current.enqueue({
          userId: nextProfileSnapshot.id,
          isUserActive: (uid) => stateRef.current.user?.id === uid,
          execute: (ctx) =>
            persistProfileSnapshotToSupabase({
              client: persistenceClient,
              userId: effectiveProfileToSave.id,
              fallbackEmail: curState.user?.email ?? '',
              languagePref: curState.user?.language_pref ?? language,
              profile: effectiveProfileToSave,
              ctx,
              onDbSynced: () => {
                if (pendingProfileSyncUidRef.current === effectiveProfileToSave.id) {
                  pendingProfileSyncUidRef.current = null;
                }
              },
              onFailure: () => {
                notifyNetworkFailure();
              },
            }),
        });
      }

      return { ok: true, status: 'local_only', dbSynced: false, savedLocally: true };
    },
    [createSupabasePersistenceClient, isSessionEpochActive, language, notifyNetworkFailure]
  );

  const markQuickAttendance = useCallback(
    async (params: {
      date: string;
      status: AttendanceStatus;
      isHolidayAdjustment?: boolean;
    }) => {
      const curState = stateRef.current;
      const userId = curState.user?.id ?? curState.profile.id;
      const existingAtt = curState.attendance.find((a) => a.date === params.date);
      const preservedNote = existingAtt?.note ?? '';
      const isHolidayAdj = Boolean(params.isHolidayAdjustment);
      const resolvedDutyType: AttendanceDutyType =
        params.status === 'holiday_duty' ? 'holiday_duty' : 'normal';

      const attPayload = {
        user_id: userId,
        date: params.date,
        status: params.status,
        note: preservedNote,
        is_holiday_adjustment: isHolidayAdj,
        duty_type: resolvedDutyType,
        alternative_holiday_date: null,
        holiday_reason: '',
      };

      if (isSupabaseConfigured && supabase && isUuid(userId)) {
        const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
        if (isOffline) {
          enqueueOfflineSyncOp({
            userId,
            type: 'upsert_attendance',
            dedupeKey: `att:${params.date}`,
            payload: attPayload,
          });
          if (params.status === 'absent') {
            enqueueOfflineSyncOp({
              userId,
              type: 'delete_overtime',
              dedupeKey: `ot:${params.date}`,
              payload: { date: params.date },
            });
          }
        } else {
          let attErr: { message?: string } | null = null;
          try {
            const res = await supabase
              .from('attendance')
              .upsert(attPayload, { onConflict: 'user_id,date' });
            attErr = res.error;
          } catch (err) {
            attErr = { message: err instanceof Error ? err.message : 'Network error' };
          }
          let finalAttErr = attErr;
          if (attErr && /column|schema cache/i.test(String(attErr.message ?? ''))) {
            const fallbackRes = await supabase.from('attendance').upsert(
              {
                user_id: userId,
                date: params.date,
                status: params.status,
                note: preservedNote,
                is_holiday_adjustment: isHolidayAdj,
              },
              { onConflict: 'user_id,date' }
            );
            finalAttErr = fallbackRes.error;
          }
          if (finalAttErr) {
            if (isLikelyNetworkError(finalAttErr)) {
              enqueueOfflineSyncOp({
                userId,
                type: 'upsert_attendance',
                dedupeKey: `att:${params.date}`,
                payload: attPayload,
              });
              if (params.status === 'absent') {
                enqueueOfflineSyncOp({
                  userId,
                  type: 'delete_overtime',
                  dedupeKey: `ot:${params.date}`,
                  payload: { date: params.date },
                });
              }
              notifyNetworkFailure();
            } else {
              notifyNetworkFailure();
              throw new Error(extractSupabaseErrorMessage(finalAttErr, 'Failed to save attendance'));
            }
          } else if (params.status === 'absent') {
            const { error: otDelErr } = await supabase
              .from('overtime')
              .delete()
              .eq('user_id', userId)
              .eq('date', params.date);
            if (otDelErr) {
              if (isLikelyNetworkError(otDelErr)) {
                enqueueOfflineSyncOp({
                  userId,
                  type: 'delete_overtime',
                  dedupeKey: `ot:${params.date}`,
                  payload: { date: params.date },
                });
                notifyNetworkFailure();
              } else {
                notifyNetworkFailure();
                throw new Error(extractSupabaseErrorMessage(otDelErr, 'Failed to clear overtime'));
              }
            }
          }
        }
      }

      setState((prev) => {
        const existingIdx = prev.attendance.findIndex((a) => a.date === params.date);
        const existingNote = existingIdx >= 0 ? prev.attendance[existingIdx].note : preservedNote;
        const attRecord: AttendanceRecord = {
          id: existingIdx >= 0 ? prev.attendance[existingIdx].id : `att-${Date.now()}`,
          user_id: userId,
          date: params.date,
          status: params.status,
          note: existingNote,
          is_holiday_adjustment: isHolidayAdj,
          duty_type: resolvedDutyType,
          alternative_holiday_date: null,
          holiday_reason: '',
          alternative_holiday_status: null,
        };
        const nextAttendance =
          existingIdx >= 0
            ? prev.attendance.map((a, idx) => (idx === existingIdx ? attRecord : a))
            : [attRecord, ...prev.attendance];

        const nextOvertime =
          params.status === 'absent'
            ? prev.overtime.filter((o) => o.date !== params.date)
            : prev.overtime;

        return {
          ...prev,
          attendance: nextAttendance,
          overtime: nextOvertime,
        };
      });
    },
    [notifyNetworkFailure]
  );

  const upsertOvertimeOnly = useCallback(
    async (params: {
      date: string;
      hours: number;
      snackBill: boolean;
      nightBill: boolean;
      dutyType?: OvertimeDutyType;
      overtimeEntryMethod?: OvertimeEntryMethod;
      overtimeStartTime?: string | null;
      overtimeEndTime?: string | null;
      overtimeBreakDuration?: number;
      removeExistingAttendance?: boolean;
    }): Promise<AttendanceSaveResult> => {
      const curState = stateRef.current;
      const userId = curState.user?.id ?? curState.profile.id;
      const currentProfile = curState.profile;
      const currentActiveGrade =
        curState.grades.find((g) => g.id === currentProfile.grade_id) ?? activeGradeRef.current;
      const isSameActiveSession = () =>
        (stateRef.current.user?.id ?? stateRef.current.profile.id) === userId;
      const dateComp = resolveCompensationForDate({
        versions: workplaceSettingsRef.current,
        referenceDate: params.date,
        userId,
        profileFallback: currentProfile,
        gradeFallback: currentActiveGrade,
        defaultSnackRate: DEFAULT_SNACK_BILL_BDT,
        defaultNightRate: DEFAULT_NIGHT_BILL_BDT,
      });
      const hourlyRate =
        dateComp.hourlyOtRate ??
        resolveEffectiveHourlyOtRate({
          basicWage: currentActiveGrade.basic_wage,
          customOtRate: currentProfile.custom_ot_rate,
          dearnessAllowance: currentProfile.dearness_allowance ?? 0,
          isContractualUnverified:
            currentActiveGrade === activeGradeRef.current
              ? activeGrade.is_contractual_unverified
              : currentActiveGrade.is_contractual_unverified,
        });
      const effectiveHours = Math.min(
        16,
        Math.max(0, Number.isFinite(params.hours) ? params.hours : 0)
      );
      const clampedBreakDuration = Math.min(
        360,
        Math.max(0, Math.round(params.overtimeBreakDuration ?? 0))
      );
      const otCalc = calculateDailyOtAmount({
        hours: effectiveHours,
        hourlyOtRate: hourlyRate,
        snackBill: params.snackBill,
        nightBill: params.nightBill,
        snackAmount: dateComp.snackRate,
        nightAmount: dateComp.nightRate,
      });

      const resolvedDutyType: OvertimeDutyType = params.dutyType ?? 'overtime_duty';
      const isStrictOvertimeOnly = resolvedDutyType === 'overtime_duty';
      const shouldRemoveAttendance = Boolean(params.removeExistingAttendance);
      const needsAttendanceFallback =
        !isStrictOvertimeOnly &&
        !shouldRemoveAttendance &&
        !stateRef.current.attendance.some(
          (a) => matchesScopedUser(a.user_id, userId) && a.date === params.date
        ) &&
        (effectiveHours > 0 || params.snackBill || params.nightBill);

      const useCloud = Boolean(isSupabaseConfigured && supabase && isUuid(userId));
      const sb = supabase;

      return executeOvertimeOnlySave({
        userId,
        isSameActiveSession,
        useCloud,
        cloud:
          useCloud && sb
            ? {
                deleteAttendance: async ({ userId: ownerId, date: targetDate }) => {
                  const res = await sb
                    .from('attendance')
                    .delete()
                    .eq('user_id', ownerId)
                    .eq('date', targetDate);
                  return { error: res.error };
                },
                upsertAttendance: async (payload) => {
                  const res = await sb
                    .from('attendance')
                    .upsert(payload, { onConflict: 'user_id,date' });
                  return { error: res.error };
                },
                upsertOvertime: async (payload) => {
                  const res = await sb
                    .from('overtime')
                    .upsert(payload, { onConflict: 'user_id,date' });
                  return { error: res.error };
                },
                deleteOvertime: async ({ userId: ownerId, date: targetDate }) => {
                  const res = await sb
                    .from('overtime')
                    .delete()
                    .eq('user_id', ownerId)
                    .eq('date', targetDate);
                  return { error: res.error };
                },
              }
            : null,
        onNetworkFailure: notifyNetworkFailure,
        input: {
          date: params.date,
          rawHours: params.hours,
          effectiveHours,
          snackBill: params.snackBill,
          nightBill: params.nightBill,
          otTotal: otCalc.total,
          dutyType: resolvedDutyType,
          overtimeEntryMethod: params.overtimeEntryMethod,
          overtimeStartTime: params.overtimeStartTime,
          overtimeEndTime: params.overtimeEndTime,
          overtimeBreakDuration: clampedBreakDuration,
          shouldRemoveAttendance,
          needsAttendanceFallback,
          appliedHourlyOtRate: hourlyRate,
          appliedSnackRate: dateComp.snackRate,
          appliedNightRate: dateComp.nightRate,
          pureOtAmount: otCalc.otPay,
          snackAllowanceAmount: otCalc.snackAllowance,
          nightAllowanceAmount: otCalc.nightAllowance,
          compensationVersionId: dateComp.versionId,
          rateProvenance: 'snapshot_verified',
          calculationVersion: OVERTIME_CALCULATION_VERSION,
        },
        commitLocalState: () =>
          commitOwnerScopedState({
            store: {
              getSnapshot: () => stateRef.current,
              getOwnerId: (snap) => snap.user?.id ?? snap.profile.id,
              commitSnapshot: (nextState) => {
                stateRef.current = nextState;
                setRawState(nextState);
              },
            },
            expectedUserId: userId,
            isSameActiveSession,
            computeNext: (prev) => {
              const existingOtIdx = prev.overtime.findIndex(
                (o) => matchesScopedUser(o.user_id, userId) && o.date === params.date
              );
              let nextOvertime = prev.overtime;
              if (effectiveHours > 0 || params.snackBill || params.nightBill) {
                const otRecord: OvertimeRecord = {
                  id: existingOtIdx >= 0 ? prev.overtime[existingOtIdx].id : `ot-${Date.now()}`,
                  user_id: userId,
                  date: params.date,
                  hours: effectiveHours,
                  snack_bill: params.snackBill,
                  night_bill: params.nightBill,
                  calculated_amount: otCalc.total,
                  duty_type: resolvedDutyType,
                  overtime_entry_method: params.overtimeEntryMethod ?? 'hours',
                  overtime_start_time: params.overtimeStartTime ?? null,
                  overtime_end_time: params.overtimeEndTime ?? null,
                  overtime_break_duration: clampedBreakDuration,
                  applied_hourly_ot_rate: hourlyRate,
                  applied_snack_rate: dateComp.snackRate,
                  applied_night_rate: dateComp.nightRate,
                  pure_ot_amount: otCalc.otPay,
                  snack_allowance_amount: otCalc.snackAllowance,
                  night_allowance_amount: otCalc.nightAllowance,
                  compensation_version_id: dateComp.versionId,
                  rate_provenance: 'snapshot_verified',
                  calculation_version: OVERTIME_CALCULATION_VERSION,
                };
                nextOvertime =
                  existingOtIdx >= 0
                    ? prev.overtime.map((o, idx) => (idx === existingOtIdx ? otRecord : o))
                    : [otRecord, ...prev.overtime];
              } else if (existingOtIdx >= 0) {
                nextOvertime = prev.overtime.filter((_, idx) => idx !== existingOtIdx);
              }

              let nextAttendance = prev.attendance;
              if (shouldRemoveAttendance) {
                nextAttendance = prev.attendance.filter(
                  (a) => !(matchesScopedUser(a.user_id, userId) && a.date === params.date)
                );
              } else if (
                needsAttendanceFallback &&
                !prev.attendance.some(
                  (a) => matchesScopedUser(a.user_id, userId) && a.date === params.date
                )
              ) {
                nextAttendance = [
                  {
                    id: `att-${Date.now()}`,
                    user_id: userId,
                    date: params.date,
                    status: 'present' as AttendanceStatus,
                    note: '',
                    is_holiday_adjustment: false,
                    duty_type: 'normal',
                  },
                  ...prev.attendance,
                ];
              }

              return {
                ...prev,
                attendance: nextAttendance,
                overtime: nextOvertime,
              };
            },
          }),
      });
    },
    [
      activeGrade.basic_wage,
      activeGrade.is_contractual_unverified,
      notifyNetworkFailure,
      state.profile.custom_ot_rate,
      state.profile.dearness_allowance,
      state.profile.id,
      state.profile.night_bill_rate,
      state.profile.snack_bill_rate,
      state.user?.id,
    ]
  );

  const deleteDayLog = useCallback(
    async (date: string) => {
      const userId = stateRef.current.user?.id ?? stateRef.current.profile.id;
      const startEpoch = hydrationEpochRef.current;
      if (isSupabaseConfigured && supabase && isUuid(userId)) {
        const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
        if (isOffline) {
          enqueueOfflineSyncOp({
            userId,
            type: 'delete_day_log',
            dedupeKey: `del_day:${date}`,
            payload: { date },
          });
        } else {
          const [attDelRes, otDelRes] = await Promise.all([
            supabase.from('attendance').delete().eq('user_id', userId).eq('date', date),
            supabase.from('overtime').delete().eq('user_id', userId).eq('date', date),
          ]);
          const err = attDelRes.error ?? otDelRes.error;
          if (err) {
            if (isLikelyNetworkError(err)) {
              enqueueOfflineSyncOp({
                userId,
                type: 'delete_day_log',
                dedupeKey: `del_day:${date}`,
                payload: { date },
              });
              if (isSessionEpochActive(userId, startEpoch)) {
                notifyNetworkFailure();
              }
            } else {
              if (isSessionEpochActive(userId, startEpoch)) {
                notifyNetworkFailure();
              }
              throw new Error(extractSupabaseErrorMessage(err, 'Failed to delete log'));
            }
          }
        }
      }
      if (!isSessionEpochActive(userId, startEpoch)) return;
      setState((prev) => ({
        ...prev,
        attendance: prev.attendance.filter((a) => !(a.date === date && a.user_id === userId)),
        overtime: prev.overtime.filter((o) => !(o.date === date && o.user_id === userId)),
      }));
    },
    [isSessionEpochActive, notifyNetworkFailure]
  );

  const markNotificationRead = useCallback((id: string) => {
    const cur = stateRef.current;
    const target = cur.notifications.find((n) => n.id === id);
    const uid = cur.user?.id;
    const shouldMarkGlobal = Boolean(target?.is_global && !cur.readGlobalNotificationIds.includes(id));
    const nextReadGlobals = shouldMarkGlobal
      ? [...cur.readGlobalNotificationIds, id]
      : cur.readGlobalNotificationIds;

    setState((prev) => {
      const prevTarget = prev.notifications.find((n) => n.id === id);
      const updatedGlobals =
        prevTarget?.is_global && !prev.readGlobalNotificationIds.includes(id)
          ? [...prev.readGlobalNotificationIds, id]
          : prev.readGlobalNotificationIds;
      return {
        ...prev,
        readGlobalNotificationIds: updatedGlobals,
        notifications: prev.notifications.map((n) =>
          n.id === id ? { ...n, is_read: true } : n
        ),
      };
    });

    if (isSupabaseConfigured && supabase && isUuid(uid)) {
      if (target && !target.is_global && isUuid(id)) {
        supabase
          .from('notifications')
          .update({ is_read: true })
          .eq('id', id)
          .eq('user_id', uid)
          .then(({ error }) => {
            if (error) notifyNetworkFailure();
          });
      }
      if (shouldMarkGlobal) {
        supabase
          .from('worker_preferences')
          .upsert(
            { user_id: uid, read_global_notification_ids: nextReadGlobals },
            { onConflict: 'user_id' }
          )
          .then(({ error }) => {
            if (error) notifyNetworkFailure();
          });
      }
    }
  }, [notifyNetworkFailure]);

  const markAllNotificationsRead = useCallback(() => {
    const cur = stateRef.current;
    const uid = cur.user?.id;
    const globalIds = cur.notifications.filter((n) => n.is_global).map((n) => n.id);
    const mergedGlobals = Array.from(
      new Set([...cur.readGlobalNotificationIds, ...globalIds])
    );

    setState((prev) => {
      const prevGlobalIds = prev.notifications.filter((n) => n.is_global).map((n) => n.id);
      const nextMergedGlobals = Array.from(
        new Set([...prev.readGlobalNotificationIds, ...prevGlobalIds])
      );
      return {
        ...prev,
        readGlobalNotificationIds: nextMergedGlobals,
        notifications: prev.notifications.map((n) => ({ ...n, is_read: true })),
      };
    });

    if (isSupabaseConfigured && supabase && isUuid(uid)) {
      supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('user_id', uid)
        .eq('is_read', false)
        .then(({ error }) => {
          if (error) notifyNetworkFailure();
        });

      if (mergedGlobals.length > cur.readGlobalNotificationIds.length) {
        supabase
          .from('worker_preferences')
          .upsert(
            { user_id: uid, read_global_notification_ids: mergedGlobals },
            { onConflict: 'user_id' }
          )
          .then(({ error }) => {
            if (error) notifyNetworkFailure();
          });
      }
    }
  }, [notifyNetworkFailure]);

  const dismissNotification = useCallback(async (id: string) => {
    const cur = stateRef.current;
    const target = cur.notifications.find((n) => n.id === id);
    const uid = cur.user?.id;
    const shouldPersistDismiss = !cur.dismissedNotificationIds.includes(id);
    const nextDismissed = shouldPersistDismiss
      ? [...cur.dismissedNotificationIds, id]
      : cur.dismissedNotificationIds;

    setState((prev) => ({
      ...prev,
      dismissedNotificationIds: prev.dismissedNotificationIds.includes(id)
        ? prev.dismissedNotificationIds
        : [...prev.dismissedNotificationIds, id],
      notifications: prev.notifications.filter((n) => n.id !== id),
    }));

    if (isSupabaseConfigured && supabase && isUuid(uid)) {
      if (!target?.is_global && isUuid(id)) {
        try {
          await supabase
            .from('notifications')
            .delete()
            .eq('id', id)
            .eq('user_id', uid);
        } catch {
          notifyNetworkFailure();
        }
      }
      if (shouldPersistDismiss) {
        supabase
          .from('worker_preferences')
          .upsert(
            { user_id: uid, dismissed_notification_ids: nextDismissed },
            { onConflict: 'user_id' }
          )
          .then(({ error }) => {
            if (error) notifyNetworkFailure();
          });
      }
    }
  }, [notifyNetworkFailure]);

  const requestPushPermission = useCallback(async (): Promise<{
    granted: boolean;
    status: NotificationPermission | 'unsupported';
  }> => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setState((prev) => ({
        ...prev,
        notificationPrefs: { ...prev.notificationPrefs, pushEnabled: false },
      }));
      return { granted: false, status: 'unsupported' };
    }

    let permission = window.Notification.permission;
    if (permission === 'default') {
      try {
        permission = await window.Notification.requestPermission();
      } catch {
        permission = 'denied';
      }
    }

    const granted = permission === 'granted';
    setState((prev) => ({
      ...prev,
      notificationPrefs: {
        ...prev.notificationPrefs,
        pushEnabled: granted,
      },
    }));

    if (granted) {
      await dispatchBrowserPushNotification({
        title: language === 'bn' ? 'BetonHisab রিমাইন্ডার চালু হয়েছে' : 'BetonHisab Reminders Enabled',
        body:
          language === 'bn'
            ? 'বিকেল ৬টায় হাজিরা ও মাসের ১ তারিখে বেতন রিমাইন্ডার পাঠানো হবে।'
            : 'You will receive 6:00 PM attendance reminders and 1st-of-month salary alerts.',
        tag: 'betonhisab-push-welcome',
      });
    }

    return { granted, status: permission };
  }, [language]);

  const unreadCount = useMemo(
    () => state.notifications.filter((n) => !n.is_read).length,
    [state.notifications]
  );

  // Automated Local & PWA Push Reminder Scheduler (checks on mount + every 60s)
  useEffect(() => {
    if (!state.user || !state.hasCompletedProfile) return;

    const runScheduler = () => {
      const todayIso = getTodayIsoDate();
      const currentHour = new Date().getHours();
      const userId = state.user?.id ?? state.profile.id;

      const { reminders, nextTracker } = evaluateAutomatedReminders({
        userId,
        todayIso,
        currentHour,
        attendance: state.attendance,
        notificationPrefs: state.notificationPrefs,
        tracker: state.reminderTracker,
      });

      if (reminders.length === 0) return;

      const createdAt = new Date().toISOString();
      const newRecords: AppNotification[] = reminders.map((r) => ({
        id: r.id,
        user_id: userId,
        title: r.title,
        title_bn: r.title_bn,
        message: r.message,
        message_bn: r.message_bn,
        type: r.type,
        is_read: false,
        is_global: false,
        created_at: createdAt,
      }));

      setState((prev) => {
        const existingIds = new Set(prev.notifications.map((n) => n.id));
        const uniqueAdditions = newRecords.filter((n) => !existingIds.has(n.id));
        if (uniqueAdditions.length === 0) {
          return { ...prev, reminderTracker: nextTracker };
        }
        return {
          ...prev,
          reminderTracker: nextTracker,
          notifications: [...uniqueAdditions, ...prev.notifications],
        };
      });

      for (const item of newRecords) {
        const localized = getNotificationLocalizedText(item, language);
        toast(localized.message, {
          id: item.id,
          icon:
            item.type === 'salary' ? (
              <Wallet className="h-4 w-4 text-[#B8FF35] shrink-0" aria-hidden="true" />
            ) : (
              <Bell className="h-4 w-4 text-[#FFB36B] shrink-0" aria-hidden="true" />
            ),
          duration: 5000,
        });

        if (state.notificationPrefs.pushEnabled) {
          void dispatchBrowserPushNotification({
            title: localized.title,
            body: localized.message,
            tag: item.id,
          });
        }

        if (isSupabaseConfigured && supabase && isUuid(state.user?.id)) {
          supabase
            .from('notifications')
            .insert({
              user_id: state.user.id,
              title: item.title,
              title_bn: item.title_bn,
              message: item.message,
              message_bn: item.message_bn,
              type: item.type,
              is_read: false,
              is_global: false,
            })
            .then(({ error }) => {
              if (error) notifyNetworkFailure();
            });
        }
      }
    };

    runScheduler();
    const interval = window.setInterval(runScheduler, 60_000);
    return () => window.clearInterval(interval);
  }, [
    language,
    state.attendance,
    state.hasCompletedProfile,
    state.notificationPrefs,
    state.profile.id,
    state.reminderTracker,
    state.user,
  ]);

  const upsertAttendanceAndOt = useCallback(
    async (params: {
      date: string;
      status: AttendanceStatus;
      note: string;
      isHolidayAdjustment: boolean;
      otHours: number;
      snackBill: boolean;
      nightBill: boolean;
      dutyType?: AttendanceDutyType;
      alternativeHolidayDate?: string | null;
      holidayReason?: string;
      overtimeDutyType?: OvertimeDutyType;
      overtimeEntryMethod?: OvertimeEntryMethod;
      overtimeStartTime?: string | null;
      overtimeEndTime?: string | null;
      overtimeBreakDuration?: number;
      replaceHolidayConflictWorkDate?: string | null;
    }): Promise<AttendanceSaveResult> => {
      const curState = stateRef.current;
      const userId = curState.user?.id ?? curState.profile.id;
      const currentProfile = curState.profile;
      const currentActiveGrade =
        curState.grades.find((g) => g.id === currentProfile.grade_id) ?? activeGradeRef.current;
      const isSameActiveSession = () =>
        (stateRef.current.user?.id ?? stateRef.current.profile.id) === userId;
      const dateComp = resolveCompensationForDate({
        versions: workplaceSettingsRef.current,
        referenceDate: params.date,
        userId,
        profileFallback: currentProfile,
        gradeFallback: currentActiveGrade,
        defaultSnackRate: DEFAULT_SNACK_BILL_BDT,
        defaultNightRate: DEFAULT_NIGHT_BILL_BDT,
      });
      const hourlyRate =
        dateComp.hourlyOtRate ??
        resolveEffectiveHourlyOtRate({
          basicWage: currentActiveGrade.basic_wage,
          customOtRate: currentProfile.custom_ot_rate,
          dearnessAllowance: currentProfile.dearness_allowance ?? 0,
          isContractualUnverified:
            currentActiveGrade === activeGradeRef.current
              ? activeGrade.is_contractual_unverified
              : currentActiveGrade.is_contractual_unverified,
        });
      const effectiveHours =
        params.status === 'absent'
          ? 0
          : Math.min(16, Math.max(0, Number.isFinite(params.otHours) ? params.otHours : 0));
      const clampedBreakDuration = Math.min(
        360,
        Math.max(0, Math.round(params.overtimeBreakDuration ?? 0))
      );
      const effectiveSnack = params.status === 'absent' ? false : params.snackBill;
      const effectiveNight = params.status === 'absent' ? false : params.nightBill;
      const otCalc = calculateDailyOtAmount({
        hours: effectiveHours,
        hourlyOtRate: hourlyRate,
        snackBill: effectiveSnack,
        nightBill: effectiveNight,
        snackAmount: dateComp.snackRate,
        nightAmount: dateComp.nightRate,
      });

      const resolvedDutyType: AttendanceDutyType =
        params.dutyType ?? (params.status === 'holiday_duty' ? 'holiday_duty' : 'normal');
      const cleanAltHoliday =
        resolvedDutyType === 'general_duty' && params.alternativeHolidayDate
          ? params.alternativeHolidayDate.trim()
          : null;
      const cleanHolidayReason =
        resolvedDutyType === 'general_duty' ? (params.holidayReason ?? '').trim() : '';
      const resolvedNote = params.note.trim();
      const resolvedAltStatus = cleanAltHoliday
        ? resolveAlternativeHolidayStatus(cleanAltHoliday, getTodayIsoDate())
        : null;
      const resolvedOtDutyType: OvertimeDutyType =
        params.overtimeDutyType ??
        (resolvedDutyType === 'general_duty' ? 'general_duty_ot' : 'regular_ot');

      const useCloud = Boolean(isSupabaseConfigured && supabase && isUuid(userId));
      const sb = supabase;

      return executeAttendanceAndOtSave({
        userId,
        isSameActiveSession,
        useCloud,
        cloud:
          useCloud && sb
            ? {
                updateHolidayConflict: async ({ userId: ownerId, workDate }) => {
                  const res = await sb
                    .from('attendance')
                    .update({
                      alternative_holiday_date: null,
                      duty_type: 'normal',
                      holiday_reason: '',
                    })
                    .eq('user_id', ownerId)
                    .eq('date', workDate);
                  return { error: res.error };
                },
                upsertAttendance: async (payload) => {
                  const res = await sb
                    .from('attendance')
                    .upsert(payload, { onConflict: 'user_id,date' });
                  return { error: res.error };
                },
                upsertOvertime: async (payload) => {
                  const res = await sb
                    .from('overtime')
                    .upsert(payload, { onConflict: 'user_id,date' });
                  return { error: res.error };
                },
                deleteOvertime: async ({ userId: ownerId, date: targetDate }) => {
                  const res = await sb
                    .from('overtime')
                    .delete()
                    .eq('user_id', ownerId)
                    .eq('date', targetDate);
                  return { error: res.error };
                },
              }
            : null,
        onNetworkFailure: notifyNetworkFailure,
        input: {
          date: params.date,
          status: params.status,
          note: resolvedNote,
          isHolidayAdjustment: params.isHolidayAdjustment,
          dutyType: resolvedDutyType,
          alternativeHolidayDate: cleanAltHoliday,
          holidayReason: cleanHolidayReason,
          otHours: params.otHours,
          effectiveHours,
          effectiveSnack,
          effectiveNight,
          otTotal: otCalc.total,
          overtimeDutyType: resolvedOtDutyType,
          overtimeEntryMethod: params.overtimeEntryMethod,
          overtimeStartTime: params.overtimeStartTime,
          overtimeEndTime: params.overtimeEndTime,
          overtimeBreakDuration: clampedBreakDuration,
          replaceHolidayConflictWorkDate: params.replaceHolidayConflictWorkDate,
          appliedHourlyOtRate: hourlyRate,
          appliedSnackRate: dateComp.snackRate,
          appliedNightRate: dateComp.nightRate,
          pureOtAmount: otCalc.otPay,
          snackAllowanceAmount: otCalc.snackAllowance,
          nightAllowanceAmount: otCalc.nightAllowance,
          compensationVersionId: dateComp.versionId,
          rateProvenance: 'snapshot_verified',
          calculationVersion: OVERTIME_CALCULATION_VERSION,
        },
        commitLocalState: () =>
          commitOwnerScopedState({
            store: {
              getSnapshot: () => stateRef.current,
              getOwnerId: (snap) => snap.user?.id ?? snap.profile.id,
              commitSnapshot: (nextState) => {
                stateRef.current = nextState;
                setRawState(nextState);
              },
            },
            expectedUserId: userId,
            isSameActiveSession,
            computeNext: (prev) => {
              const cleanedAttendance = params.replaceHolidayConflictWorkDate
                ? prev.attendance.map((a) =>
                    matchesScopedUser(a.user_id, userId) &&
                    a.date === params.replaceHolidayConflictWorkDate
                      ? {
                          ...a,
                          duty_type: 'normal' as AttendanceDutyType,
                          alternative_holiday_date: null,
                          holiday_reason: '',
                          alternative_holiday_status: null,
                        }
                      : a
                  )
                : prev.attendance;

              const existingAttIdx = cleanedAttendance.findIndex(
                (a) => matchesScopedUser(a.user_id, userId) && a.date === params.date
              );
              const attRecord: AttendanceRecord = {
                id: existingAttIdx >= 0 ? cleanedAttendance[existingAttIdx].id : `att-${Date.now()}`,
                user_id: userId,
                date: params.date,
                status: params.status,
                note: resolvedNote,
                is_holiday_adjustment: params.isHolidayAdjustment,
                duty_type: resolvedDutyType,
                alternative_holiday_date: cleanAltHoliday,
                holiday_reason: cleanHolidayReason,
                alternative_holiday_status: resolvedAltStatus,
              };
              const nextAttendance =
                existingAttIdx >= 0
                  ? cleanedAttendance.map((a, idx) => (idx === existingAttIdx ? attRecord : a))
                  : [attRecord, ...cleanedAttendance];

              const existingOtIdx = prev.overtime.findIndex(
                (o) => matchesScopedUser(o.user_id, userId) && o.date === params.date
              );
              let nextOvertime = prev.overtime;
              if (effectiveHours > 0 || effectiveSnack || effectiveNight) {
                const otRecord: OvertimeRecord = {
                  id: existingOtIdx >= 0 ? prev.overtime[existingOtIdx].id : `ot-${Date.now()}`,
                  user_id: userId,
                  date: params.date,
                  hours: effectiveHours,
                  snack_bill: effectiveSnack,
                  night_bill: effectiveNight,
                  calculated_amount: otCalc.total,
                  duty_type: resolvedOtDutyType,
                  overtime_entry_method: params.overtimeEntryMethod ?? 'hours',
                  overtime_start_time: params.overtimeStartTime ?? null,
                  overtime_end_time: params.overtimeEndTime ?? null,
                  overtime_break_duration: clampedBreakDuration,
                  applied_hourly_ot_rate: hourlyRate,
                  applied_snack_rate: dateComp.snackRate,
                  applied_night_rate: dateComp.nightRate,
                  pure_ot_amount: otCalc.otPay,
                  snack_allowance_amount: otCalc.snackAllowance,
                  night_allowance_amount: otCalc.nightAllowance,
                  compensation_version_id: dateComp.versionId,
                  rate_provenance: 'snapshot_verified',
                  calculation_version: OVERTIME_CALCULATION_VERSION,
                };
                nextOvertime =
                  existingOtIdx >= 0
                    ? prev.overtime.map((o, idx) => (idx === existingOtIdx ? otRecord : o))
                    : [otRecord, ...prev.overtime];
              } else if (existingOtIdx >= 0) {
                nextOvertime = prev.overtime.filter((_, idx) => idx !== existingOtIdx);
              }

              return {
                ...prev,
                attendance: nextAttendance,
                overtime: nextOvertime,
              };
            },
          }),
      });
    },
    [
      activeGrade.basic_wage,
      activeGrade.is_contractual_unverified,
      notifyNetworkFailure,
      state.profile.custom_ot_rate,
      state.profile.dearness_allowance,
      state.profile.id,
      state.profile.night_bill_rate,
      state.profile.snack_bill_rate,
      state.user?.id,
    ]
  );

  const completedHolidayAdjustments = useMemo(
    () =>
      countCompletedHolidayAdjustments(
        state.attendance,
        undefined,
        state.user?.id ?? state.profile.id
      ),
    [state.attendance, state.profile.id, state.user?.id]
  );

  const setHolidayCompensationTarget = useCallback(
    (target: number) => {
      const safeTarget = Math.max(0, Math.min(30, Math.round(Number(target) || 0)));
      const userId = state.user?.id ?? state.profile.id;
      setState((prev) => ({
        ...prev,
        holidayCompensationTarget: safeTarget,
      }));
      if (isSupabaseConfigured && supabase && isUuid(userId)) {
        supabase
          .from('worker_preferences')
          .upsert(
            {
              user_id: userId,
              holiday_compensation_target: safeTarget,
            },
            { onConflict: 'user_id' }
          )
          .then(({ error }) => {
            if (error) notifyNetworkFailure();
          });
      }
    },
    [notifyNetworkFailure, state.profile.id, state.user?.id]
  );

  const submitLeaveRequest = useCallback(
    async (params: {
      leaveType: LeaveType;
      startDate: string;
      endDate: string;
      reason: string;
      status?: LeaveStatus;
      dayPortion?: LeaveDayPortion;
      customCategoryId?: string | null;
      supportingDocRef?: string;
      leaveYear?: number;
    }): Promise<LeaveRequest> => {
      const userId = stateRef.current.user?.id ?? stateRef.current.profile.id;
      const startEpoch = hydrationEpochRef.current;
      if (!isValidIsoDateString(params.startDate) || !isValidIsoDateString(params.endDate) || compareIsoDates(params.endDate, params.startDate) < 0) {
        throw new Error('Invalid leave date range');
      }
      const nowIso = new Date().toISOString();
      const targetStatus: LeaveStatus = params.status ?? 'pending';
      const dayPortion: LeaveDayPortion = params.dayPortion ?? 'full_day';
      const totalDays = getLeaveRecordDayCount({
        start_date: params.startDate,
        end_date: params.endDate,
        day_portion: dayPortion,
      });
      const leaveYear = params.leaveYear ?? getLeaveRecordYear({ start_date: params.startDate });
      const cleanReason = params.reason.trim();
      const cleanDocRef = params.supportingDocRef?.trim() ?? '';
      const initialHistory = [{ status: targetStatus, changed_at: nowIso }];
      let resolvedId = `lv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      if (isSupabaseConfigured && supabase && isUuid(userId)) {
        const payload = {
          user_id: userId,
          leave_type: params.leaveType,
          start_date: params.startDate,
          end_date: params.endDate,
          status: targetStatus,
          reason: cleanReason,
          leave_year: leaveYear,
          day_portion: dayPortion,
          total_days: totalDays,
          custom_category_id: params.customCategoryId ?? null,
          supporting_doc_ref: cleanDocRef,
          status_history: initialHistory,
        };
        const { data, error } = await supabase
          .from('leaves')
          .insert(payload)
          .select('id')
          .single();

        if (error) {
          throw new Error(error.message || 'Failed to save leave record');
        }
        if (data && typeof data.id === 'string') {
          resolvedId = data.id;
        }
      }

      const newLeave: LeaveRequest = {
        id: resolvedId,
        user_id: userId,
        leave_type: params.leaveType,
        start_date: params.startDate,
        end_date: params.endDate,
        status: targetStatus,
        reason: cleanReason,
        leave_year: leaveYear,
        day_portion: dayPortion,
        total_days: totalDays,
        custom_category_id: params.customCategoryId ?? null,
        supporting_doc_ref: cleanDocRef,
        status_history: initialHistory,
        created_at: nowIso,
        updated_at: nowIso,
      };
      if (isSessionEpochActive(userId, startEpoch)) {
        setState((prev) => ({
          ...prev,
          leaves: [newLeave, ...prev.leaves],
        }));
      }
      return newLeave;
    },
    [isSessionEpochActive]
  );

  const updateLeaveRecord = useCallback(
    async (
      leaveId: string,
      patch: {
        leaveType?: LeaveType;
        startDate?: string;
        endDate?: string;
        reason?: string;
        status?: LeaveStatus;
        dayPortion?: LeaveDayPortion;
        customCategoryId?: string | null;
        supportingDocRef?: string;
        note?: string;
      }
    ): Promise<void> => {
      const userId = stateRef.current.user?.id ?? stateRef.current.profile.id;
      const startEpoch = hydrationEpochRef.current;
      const existing = stateRef.current.leaves.find(
        (l) => l.id === leaveId && (!userId || l.user_id === userId)
      );
      if (!existing) throw new Error('Leave record not found');

      const nowIso = new Date().toISOString();
      const nextStart = patch.startDate ?? existing.start_date;
      const nextEnd = patch.endDate ?? existing.end_date;
      if (!isValidIsoDateString(nextStart) || !isValidIsoDateString(nextEnd) || compareIsoDates(nextEnd, nextStart) < 0) {
        throw new Error('Invalid leave date range');
      }
      const nextPortion = patch.dayPortion ?? existing.day_portion ?? 'full_day';
      const nextTotalDays = getLeaveRecordDayCount({
        start_date: nextStart,
        end_date: nextEnd,
        day_portion: nextPortion,
      });
      const nextLeaveYear = getLeaveRecordYear({ start_date: nextStart });
      const baseNext: LeaveRequest = {
        ...existing,
        leave_type: patch.leaveType ?? existing.leave_type,
        start_date: nextStart,
        end_date: nextEnd,
        reason: patch.reason !== undefined ? patch.reason.trim() : existing.reason,
        day_portion: nextPortion,
        total_days: nextTotalDays,
        leave_year: nextLeaveYear,
        custom_category_id:
          patch.customCategoryId !== undefined ? patch.customCategoryId : existing.custom_category_id ?? null,
        supporting_doc_ref:
          patch.supportingDocRef !== undefined
            ? patch.supportingDocRef.trim()
            : existing.supporting_doc_ref ?? '',
        updated_at: nowIso,
      };
      const updated =
        patch.status && patch.status !== existing.status
          ? applyLeaveStatusTransition({
              record: baseNext,
              nextStatus: patch.status,
              note: patch.note,
              nowIso,
            })
          : baseNext;

      if (isSupabaseConfigured && supabase && isUuid(leaveId)) {
        const { requiresDb, safeUserId } = assertAuthenticatedSupabaseMutation(
          isSupabaseConfigured,
          userId
        );
        if (requiresDb) {
          const dbPatch = {
            leave_type: updated.leave_type,
            start_date: updated.start_date,
            end_date: updated.end_date,
            status: updated.status,
            reason: updated.reason,
            leave_year: updated.leave_year,
            day_portion: updated.day_portion,
            total_days: updated.total_days,
            custom_category_id: updated.custom_category_id ?? null,
            supporting_doc_ref: updated.supporting_doc_ref ?? '',
            status_history: updated.status_history ?? [],
            cancelled_at: updated.cancelled_at ?? null,
            cancelled_reason: updated.cancelled_reason ?? '',
          };
          const { error } = await supabase
            .from('leaves')
            .update(dbPatch)
            .eq('id', leaveId)
            .eq('user_id', safeUserId);
          if (error) {
            throw new Error(error.message || 'Failed to update leave record');
          }
        }
      }

      if (!isSessionEpochActive(userId, startEpoch)) return;
      setState((prev) => ({
        ...prev,
        leaves: prev.leaves.map((l) => (l.id === leaveId && l.user_id === userId ? updated : l)),
      }));
    },
    [isSessionEpochActive]
  );

  // Soft cancellation preserves audit history and restores leave balance automatically
  const cancelLeaveRequest = useCallback(async (leaveId: string, reason?: string): Promise<void> => {
    await updateLeaveRecord(leaveId, {
      status: 'cancelled',
      note: reason?.trim() || 'Cancelled by worker',
    });
  }, [updateLeaveRecord]);

  // Explicit permanent hard delete
  const deleteLeaveRecord = useCallback(async (leaveId: string): Promise<void> => {
    const userId = stateRef.current.user?.id ?? stateRef.current.profile.id;
    const startEpoch = hydrationEpochRef.current;
    if (isSupabaseConfigured && supabase && isUuid(leaveId)) {
      const { requiresDb, safeUserId } = assertAuthenticatedSupabaseMutation(
        isSupabaseConfigured,
        userId
      );
      if (requiresDb) {
        const { error } = await supabase
          .from('leaves')
          .delete()
          .eq('id', leaveId)
          .eq('user_id', safeUserId);
        if (error) {
          throw new Error(error.message || 'Failed to delete leave record');
        }
      }
    }
    if (!isSessionEpochActive(userId, startEpoch)) return;
    setState((prev) => ({
      ...prev,
      leaves: prev.leaves.filter((l) => !(l.id === leaveId && (!userId || l.user_id === userId))),
    }));
  }, [isSessionEpochActive]);

  const updateLeaveStatus = useCallback(
    async (leaveId: string, status: LeaveStatus, note?: string): Promise<void> => {
      await updateLeaveRecord(leaveId, { status, note });
    },
    [updateLeaveRecord]
  );

  const upsertHolidayEvent = useCallback(
    async (event: Omit<HolidayEvent, 'id' | 'user_id'> & { id?: string }): Promise<HolidayEvent> => {
      const userId = stateRef.current.user?.id ?? stateRef.current.profile.id;
      const startEpoch = hydrationEpochRef.current;
      const nowIso = new Date().toISOString();
      const isEditing = Boolean(event.id);
      let resolvedId = event.id ?? `hol-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      const rowPayload = {
        user_id: userId,
        date: event.date,
        name_en: event.name_en.trim(),
        name_bn: event.name_bn.trim(),
        event_type: event.event_type,
        is_paid: event.is_paid,
        source_ref: event.source_ref?.trim() ?? '',
        effective_year: event.effective_year,
        note: event.note?.trim() ?? '',
        linked_duty_date: event.linked_duty_date || null,
        status: event.status,
      };

      if (isSupabaseConfigured && supabase && isUuid(userId)) {
        if (isEditing && isUuid(resolvedId)) {
          const { error } = await supabase
            .from('holiday_events')
            .update(rowPayload)
            .eq('id', resolvedId)
            .eq('user_id', userId);
          if (error) throw new Error(error.message || 'Failed to update holiday event');
        } else {
          const { data, error } = await supabase
            .from('holiday_events')
            .insert(rowPayload)
            .select('id')
            .single();
          if (error) throw new Error(error.message || 'Failed to create holiday event');
          if (data && typeof data.id === 'string') resolvedId = data.id;
        }
      }

      const saved: HolidayEvent = {
        ...rowPayload,
        id: resolvedId,
        updated_at: nowIso,
        created_at: event.created_at ?? nowIso,
      };

      if (isSessionEpochActive(userId, startEpoch)) {
        setState((prev) => {
          const exists = prev.holidayEvents.some((h) => h.id === saved.id && h.user_id === userId);
          const nextList = exists
            ? prev.holidayEvents.map((h) => (h.id === saved.id && h.user_id === userId ? saved : h))
            : [...prev.holidayEvents, saved];
          return {
            ...prev,
            holidayEvents: nextList.sort((a, b) => a.date.localeCompare(b.date)),
          };
        });
      }
      return saved;
    },
    [isSessionEpochActive]
  );

  const deleteHolidayEvent = useCallback(async (eventId: string): Promise<void> => {
    const userId = stateRef.current.user?.id ?? stateRef.current.profile.id;
    const startEpoch = hydrationEpochRef.current;
    if (isSupabaseConfigured && supabase && isUuid(eventId)) {
      const { requiresDb, safeUserId } = assertAuthenticatedSupabaseMutation(
        isSupabaseConfigured,
        userId
      );
      if (requiresDb) {
        const { error } = await supabase
          .from('holiday_events')
          .delete()
          .eq('id', eventId)
          .eq('user_id', safeUserId);
        if (error) throw new Error(error.message || 'Failed to delete holiday event');
      }
    }
    if (!isSessionEpochActive(userId, startEpoch)) return;
    setState((prev) => ({
      ...prev,
      holidayEvents: prev.holidayEvents.filter((h) => !(h.id === eventId && h.user_id === userId)),
    }));
  }, [isSessionEpochActive]);

  const upsertFestivalCompensationInput = useCallback(
    async (
      draft: FestivalCompensationDraftInput
    ): Promise<FestivalCompensationInputRecord> => {
      const userId = stateRef.current.user?.id ?? stateRef.current.profile.id ?? '';
      const startEpoch = hydrationEpochRef.current;
      if (!userId) {
        throw new Error('Authentication required to save festival compensation inputs.');
      }

      const validation = validateFestivalCompensationInput({
        draft,
        userId,
        paySlips: stateRef.current.paySlips,
      });
      if (!validation.isValid) {
        throw new Error(`INVALID_COMPENSATION_INPUT:${validation.errors.join(',')}`);
      }

      const payload = mapCompensationRecordToSupabasePayload({ userId, draft });
      const nowIso = new Date().toISOString();

      let savedRecord: FestivalCompensationInputRecord;

      if (isSupabaseConfigured && supabase && !isDemoUserId(userId)) {
        const { safeUserId } = assertAuthenticatedSupabaseMutation(
          isSupabaseConfigured,
          userId
        );
        const { data, error } = await supabase
          .from('festival_compensation_inputs')
          .upsert(
            { ...payload, user_id: safeUserId },
            { onConflict: 'user_id,festival_date' }
          )
          .select('*')
          .single();
        if (error) {
          throw new Error(error.message || 'Failed to save festival compensation input.');
        }
        const mapped = data
          ? mapSupabaseRowToCompensationRecord(data as Record<string, unknown>)
          : null;
        if (!mapped || mapped.user_id !== safeUserId) {
          throw new Error('Invalid response received while saving festival compensation input.');
        }
        if (isSessionEpochActive(userId, startEpoch)) {
          setFestivalCompensationLoadStatus('available');
          setFestivalCompensationLoadErrorKind(null);
          setFestivalCompensationLoadErrorMessage(null);
        }
        savedRecord = mapped;
      } else {
        // Demo / offline-unconfigured preview mode: keep strictly in React memory (never shared localStorage).
        const existing = festivalCompInputsRef.current.find(
          (r) => r.user_id === userId && r.festival_date === draft.festival_date.trim()
        );
        savedRecord = {
          id:
            existing?.id ??
            draft.id ??
            `fci-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          user_id: userId,
          festival_date: String(payload.festival_date),
          preceding_month_year: String(payload.preceding_month_year),
          full_time_wages_paid: payload.full_time_wages_paid as number | null,
          dearness_allowance_paid: payload.dearness_allowance_paid as number | null,
          da_status: payload.da_status as FestivalCompensationInputRecord['da_status'],
          adhoc_interim_wage_paid: payload.adhoc_interim_wage_paid as number | null,
          adhoc_status: payload.adhoc_status as FestivalCompensationInputRecord['adhoc_status'],
          food_grain_applicable: Boolean(payload.food_grain_applicable),
          food_grain_status: payload.food_grain_status as FestivalCompensationInputRecord['food_grain_status'],
          food_grain_cash_equivalent: payload.food_grain_cash_equivalent as number | null,
          actual_worked_days_in_preceding_month: payload.actual_worked_days_in_preceding_month as number | null,
          source_verified: Boolean(payload.source_verified),
          verification_provenance: payload.source_verified
            ? 'user_attested_payroll_record'
            : 'unverified',
          source_note: String(payload.source_note ?? ''),
          manual_confirmed_amount: payload.manual_confirmed_amount as number | null,
          manual_confirmation_note: String(payload.manual_confirmation_note ?? ''),
          created_at: existing?.created_at ?? nowIso,
          updated_at: nowIso,
        };
      }

      if (isSessionEpochActive(userId, startEpoch)) {
        setFestivalCompensationInputs((prev) => {
          const filtered = prev.filter(
            (r) => !(r.user_id === savedRecord.user_id && r.festival_date === savedRecord.festival_date)
          );
          const next = [...filtered, savedRecord].sort((a, b) =>
            b.festival_date.localeCompare(a.festival_date)
          );
          festivalCompInputsRef.current = next;
          return next;
        });
      }
      return savedRecord;
    },
    [isSessionEpochActive]
  );

  const deleteFestivalCompensationInput = useCallback(async (idOrDate: string): Promise<void> => {
    const userId = stateRef.current.user?.id ?? stateRef.current.profile.id ?? '';
    const startEpoch = hydrationEpochRef.current;
    if (!userId) {
      throw new Error('Authentication required to delete festival compensation inputs.');
    }
    const target = festivalCompInputsRef.current.find(
      (r) => r.user_id === userId && (r.id === idOrDate || r.festival_date === idOrDate)
    );
    if (!target) return;

    if (isSupabaseConfigured && supabase && !isDemoUserId(userId) && isUuid(target.id)) {
      const { safeUserId } = assertAuthenticatedSupabaseMutation(
        isSupabaseConfigured,
        userId
      );
      const { error } = await supabase
        .from('festival_compensation_inputs')
        .delete()
        .eq('id', target.id)
        .eq('user_id', safeUserId);
      if (error) {
        throw new Error(error.message || 'Failed to delete festival compensation input.');
      }
    }

    if (!isSessionEpochActive(userId, startEpoch)) return;
    setFestivalCompensationInputs((prev) => {
      const next = prev.filter((r) => !(r.user_id === userId && r.id === target.id));
      festivalCompInputsRef.current = next;
      return next;
    });
  }, [isSessionEpochActive]);

  const retryLoadFestivalCompensationInputs = useCallback(async (): Promise<void> => {
    const uid = stateRef.current.user?.id ?? '';
    if (!uid || isDemoUserId(uid) || !isSupabaseConfigured || !supabase) {
      setFestivalCompensationLoadStatus(uid ? 'available' : 'idle');
      setFestivalCompensationLoadErrorKind(null);
      setFestivalCompensationLoadErrorMessage(null);
      return;
    }

    const epoch = hydrationEpochRef.current;
    setFestivalCompensationLoadStatus('loading');
    setFestivalCompensationLoadErrorKind(null);
    setFestivalCompensationLoadErrorMessage(null);

    try {
      const { safeUserId } = assertAuthenticatedSupabaseMutation(isSupabaseConfigured, uid);
      const { data, error } = await supabase
        .from('festival_compensation_inputs')
        .select('*')
        .eq('user_id', safeUserId)
        .order('festival_date', { ascending: false });

      // Discard stale response if user signed out or switched accounts mid-request
      if (epoch !== hydrationEpochRef.current || stateRef.current.user?.id !== safeUserId) {
        return;
      }

      const compHydration = resolveFestivalCompHydrationResult({
        userId: safeUserId,
        data,
        error,
      });
      const compTransition = applyFestivalCompHydrationToRecords({
        hydration: compHydration,
        existingRecords: festivalCompInputsRef.current,
        activeUserId: stateRef.current.user?.id ?? '',
        requestUserId: safeUserId,
        isCurrentEpoch: epoch === hydrationEpochRef.current,
      });
      if (!compTransition.shouldApply) return;

      setFestivalCompensationLoadStatus(compHydration.loadStatus);
      setFestivalCompensationLoadErrorKind(compHydration.errorKind);
      setFestivalCompensationLoadErrorMessage(compHydration.errorMessage);
      setFestivalCompensationInputs(compTransition.nextRecords);
      festivalCompInputsRef.current = compTransition.nextRecords;
      if (compHydration.loadStatus === 'load_failed') {
        toast.error(i18nConfig.t('festivalComp.loadFailedToast'), {
          id: 'festival-comp-load-failed',
        });
      }
    } catch (err) {
      if (epoch !== hydrationEpochRef.current || stateRef.current.user?.id !== uid) {
        return;
      }
      const compHydration = resolveFestivalCompHydrationResult({
        userId: uid,
        data: null,
        error: err,
      });
      const compTransition = applyFestivalCompHydrationToRecords({
        hydration: compHydration,
        existingRecords: festivalCompInputsRef.current,
        activeUserId: stateRef.current.user?.id ?? '',
        requestUserId: uid,
        isCurrentEpoch: epoch === hydrationEpochRef.current,
      });
      if (!compTransition.shouldApply) return;

      setFestivalCompensationLoadStatus(compHydration.loadStatus);
      setFestivalCompensationLoadErrorKind(compHydration.errorKind);
      setFestivalCompensationLoadErrorMessage(compHydration.errorMessage);
      setFestivalCompensationInputs(compTransition.nextRecords);
      festivalCompInputsRef.current = compTransition.nextRecords;
      toast.error(i18nConfig.t('festivalComp.loadFailedToast'), {
        id: 'festival-comp-load-failed',
      });
    }
  }, []);

  const saveLeaveRule = useCallback(async (rule: LeaveCategoryRule): Promise<LeaveCategoryRule> => {
    const userId = stateRef.current.user?.id ?? stateRef.current.profile.id;
    const startEpoch = hydrationEpochRef.current;
    const nowIso = new Date().toISOString();
    const saved: LeaveCategoryRule = {
      ...rule,
      user_id: userId,
      updated_at: nowIso,
    };

    if (isSupabaseConfigured && supabase && isUuid(userId)) {
      const { error } = await supabase.from('leave_category_rules').upsert(
        {
          id: saved.id,
          user_id: userId,
          leave_type: saved.leave_type,
          label_en: saved.label_en,
          label_bn: saved.label_bn,
          source_type: saved.source_type,
          is_paid: saved.is_paid,
          annual_entitlement: saved.annual_entitlement,
          accrual_method: saved.accrual_method,
          accrual_rate: saved.accrual_rate,
          min_service_months: saved.min_service_months,
          carry_forward_allowed: saved.carry_forward_allowed,
          max_accumulation: saved.max_accumulation,
          encashment_eligible: saved.encashment_eligible,
          requires_medical_doc: saved.requires_medical_doc,
          partial_day_allowed: saved.partial_day_allowed,
          effective_from: saved.effective_from,
          effective_to: saved.effective_to ?? null,
          is_active: saved.is_active,
          establishment_types: saved.establishment_types,
          legal_source: saved.legal_source,
          legal_section: saved.legal_section,
          verification_status: saved.verification_status,
          verification_note_en: saved.verification_note_en,
          verification_note_bn: saved.verification_note_bn,
        },
        { onConflict: 'user_id,id' }
      );
      if (error) throw new Error(error.message || 'Failed to save leave rule');
    }

    if (isSessionEpochActive(userId, startEpoch)) {
      setState((prev) => {
        const exists = prev.leaveRules.some((r) => r.id === saved.id && r.user_id === userId);
        return {
          ...prev,
          leaveRules: exists
            ? prev.leaveRules.map((r) => (r.id === saved.id && r.user_id === userId ? saved : r))
            : [...prev.leaveRules, saved],
        };
      });
    }
    return saved;
  }, [isSessionEpochActive]);

  const deleteLeaveRule = useCallback(async (ruleId: string): Promise<void> => {
    const userId = stateRef.current.user?.id ?? stateRef.current.profile.id;
    const startEpoch = hydrationEpochRef.current;
    if (isSupabaseConfigured && supabase && isUuid(userId)) {
      const { error } = await supabase
        .from('leave_category_rules')
        .delete()
        .eq('id', ruleId)
        .eq('user_id', userId);
      if (error) throw new Error(error.message || 'Failed to delete leave rule');
    }
    if (!isSessionEpochActive(userId, startEpoch)) return;
    setState((prev) => ({
      ...prev,
      leaveRules: prev.leaveRules.filter((r) => !(r.id === ruleId && r.user_id === userId)),
    }));
  }, [isSessionEpochActive]);

  const addLeaveAdjustment = useCallback(
    async (
      adjustment: Omit<LeaveBalanceAdjustment, 'id' | 'user_id'>
    ): Promise<LeaveBalanceAdjustment> => {
      const userId = stateRef.current.user?.id ?? stateRef.current.profile.id;
      const startEpoch = hydrationEpochRef.current;
      if (!Number.isFinite(adjustment.days) || adjustment.days === 0 || Math.abs(adjustment.days) > 366) {
        throw new Error('Invalid adjustment days');
      }
      if (!isValidIsoDateString(adjustment.effective_date)) {
        throw new Error('Invalid adjustment effective date');
      }
      const nowIso = new Date().toISOString();
      let resolvedId = `adj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      const payload = {
        user_id: userId,
        leave_type: adjustment.leave_type,
        custom_category_id: adjustment.custom_category_id ?? null,
        leave_year: adjustment.leave_year,
        adjustment_type: adjustment.adjustment_type,
        days: Math.round(adjustment.days * 100) / 100,
        reason: adjustment.reason.trim(),
        effective_date: adjustment.effective_date,
      };

      if (isSupabaseConfigured && supabase && isUuid(userId)) {
        const { data, error } = await supabase
          .from('leave_balance_adjustments')
          .insert(payload)
          .select('id')
          .single();
        if (error) throw new Error(error.message || 'Failed to save leave balance adjustment');
        if (data && typeof data.id === 'string') resolvedId = data.id;
      }

      const saved: LeaveBalanceAdjustment = {
        ...payload,
        id: resolvedId,
        created_at: nowIso,
      };
      if (isSessionEpochActive(userId, startEpoch)) {
        setState((prev) => ({
          ...prev,
          leaveAdjustments: [saved, ...prev.leaveAdjustments],
        }));
      }
      return saved;
    },
    [isSessionEpochActive]
  );

  const deleteLeaveAdjustment = useCallback(async (adjustmentId: string): Promise<void> => {
    const userId = stateRef.current.user?.id ?? stateRef.current.profile.id;
    const startEpoch = hydrationEpochRef.current;
    if (isSupabaseConfigured && supabase && isUuid(adjustmentId)) {
      const { requiresDb, safeUserId } = assertAuthenticatedSupabaseMutation(
        isSupabaseConfigured,
        userId
      );
      if (requiresDb) {
        const { error } = await supabase
          .from('leave_balance_adjustments')
          .delete()
          .eq('id', adjustmentId)
          .eq('user_id', safeUserId);
        if (error) throw new Error(error.message || 'Failed to delete leave balance adjustment');
      }
    }
    if (!isSessionEpochActive(userId, startEpoch)) return;
    setState((prev) => ({
      ...prev,
      leaveAdjustments: prev.leaveAdjustments.filter(
        (a) => !(a.id === adjustmentId && (!userId || a.user_id === userId))
      ),
    }));
  }, [isSessionEpochActive]);

  const updateLeavePolicy = useCallback(async (patch: Partial<LeavePolicySettings>): Promise<void> => {
    const userId = stateRef.current.user?.id ?? stateRef.current.profile.id;
    const startEpoch = hydrationEpochRef.current;
    const nowIso = new Date().toISOString();
    const nextPolicy: LeavePolicySettings = {
      ...stateRef.current.leavePolicy,
      ...patch,
      updated_at: nowIso,
    };

    if (isSupabaseConfigured && supabase && isUuid(userId)) {
      const { error } = await supabase.from('leave_policy_settings').upsert(
        {
          user_id: userId,
          establishment_type: nextPolicy.establishment_type,
          weekly_off_day: nextPolicy.weekly_off_day,
          earned_leave_divisor: nextPolicy.earned_leave_divisor,
          earned_leave_max_cap: nextPolicy.earned_leave_max_cap,
          maternity_entitlement_days: nextPolicy.maternity_entitlement_days,
          festival_holiday_entitlement_days: nextPolicy.festival_holiday_entitlement_days,
          reserve_pending_balance: nextPolicy.reserve_pending_balance,
          allow_intentional_overlap: nextPolicy.allow_intentional_overlap,
        },
        { onConflict: 'user_id' }
      );
      if (error) throw new Error(error.message || 'Failed to save leave policy settings');
    }

    if (!isSessionEpochActive(userId, startEpoch)) return;
    setState((prev) => ({
      ...prev,
      leavePolicy: nextPolicy,
    }));
  }, [isSessionEpochActive]);

  const savePaySlip = useCallback(
    async (slip: Omit<PaySlip, 'id' | 'user_id'>) => {
      const userId = stateRef.current.user?.id ?? stateRef.current.profile.id;
      const startEpoch = hydrationEpochRef.current;
      let resolvedId = `ps-${Date.now()}`;

      if (isSupabaseConfigured && supabase && isUuid(userId)) {
        const generatedAt = slip.generated_at ?? new Date().toISOString();
        const psPayload = {
          user_id: userId,
          month_year: slip.month_year,
          basic_salary: slip.basic_salary,
          ot_amount: slip.ot_amount,
          allowances: slip.allowances,
          festival_bonus: slip.festival_bonus,
          attendance_bonus: slip.attendance_bonus,
          target_bonus: slip.target_bonus ?? 0,
          advance_deduction: slip.advance_deduction ?? 0,
          other_deduction: slip.other_deduction ?? 0,
          deductions: slip.deductions,
          net_salary: slip.net_salary,
          ot_hours: slip.ot_hours ?? 0,
          present_days: slip.present_days ?? 26,
          absent_days: slip.absent_days ?? 0,
          company_name: slip.company_name ?? '',
          worker_name: slip.worker_name ?? '',
          worker_id: slip.worker_id ?? '',
          grade_name: slip.grade_name ?? '',
          designation: slip.designation ?? '',
          join_date: slip.join_date ?? '',
          locked: slip.locked ?? true,
          generated_at: generatedAt,
        };
        const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
        if (isOffline) {
          enqueueOfflineSyncOp({
            userId,
            type: 'upsert_payslip',
            dedupeKey: `payslip:${slip.month_year}`,
            payload: psPayload,
          });
        } else {
          let psErr: { message?: string } | null = null;
          let psData: { id?: string } | null = null;
          try {
            const res = await supabase
              .from('pay_slips')
              .upsert(psPayload, { onConflict: 'user_id,month_year' })
              .select('id')
              .single();
            psData = res.data;
            psErr = res.error;
          } catch (err) {
            psErr = { message: err instanceof Error ? err.message : 'Network error' };
          }
          if (psErr) {
            if (isLikelyNetworkError(psErr)) {
              enqueueOfflineSyncOp({
                userId,
                type: 'upsert_payslip',
                dedupeKey: `payslip:${slip.month_year}`,
                payload: psPayload,
              });
              if (isSessionEpochActive(userId, startEpoch)) {
                notifyNetworkFailure();
              }
            } else {
              if (isSessionEpochActive(userId, startEpoch)) {
                notifyNetworkFailure();
              }
              throw new Error(extractSupabaseErrorMessage(psErr, 'Failed to save pay slip'));
            }
          } else if (psData && typeof psData.id === 'string') {
            resolvedId = psData.id;
          }
        }
      }

      if (!isSessionEpochActive(userId, startEpoch)) return;
      setState((prev) => {
        const existingIdx = prev.paySlips.findIndex(
          (p) => p.month_year === slip.month_year && p.user_id === userId
        );
        const record: PaySlip = {
          ...slip,
          id: existingIdx >= 0 ? prev.paySlips[existingIdx].id : resolvedId,
          user_id: userId,
          locked: slip.locked ?? true,
          generated_at: slip.generated_at ?? new Date().toISOString(),
        };
        const nextSlips =
          existingIdx >= 0
            ? prev.paySlips.map((p, idx) => (idx === existingIdx ? record : p))
            : [record, ...prev.paySlips];
        return {
          ...prev,
          paySlips: nextSlips,
        };
      });
    },
    [isSessionEpochActive, notifyNetworkFailure]
  );

  const setNotificationPrefs = useCallback(
    (patch: Partial<NotificationPreferences>) => {
      const cur = stateRef.current;
      const userId = cur.user?.id ?? cur.profile.id;
      const nextPrefs = {
        ...cur.notificationPrefs,
        ...patch,
      };
      setState((prev) => ({
        ...prev,
        notificationPrefs: {
          ...prev.notificationPrefs,
          ...patch,
        },
      }));
      if (isSupabaseConfigured && supabase && isUuid(userId)) {
        supabase
          .from('worker_preferences')
          .upsert(
            {
              user_id: userId,
              push_enabled: nextPrefs.pushEnabled,
              daily_log_reminder: nextPrefs.dailyLogReminder,
              payday_alert: nextPrefs.paydayAlert,
              holiday_comp_alert: nextPrefs.holidayCompAlert,
            },
            { onConflict: 'user_id' }
          )
          .then(({ error }) => {
            if (error) notifyNetworkFailure();
          });
      }
    },
    [notifyNetworkFailure]
  );

  const hasAccountPassword = useMemo(() => {
    if (!state.user || isDemoUserId(state.user.id)) return false;
    if (isSupabaseConfigured && supabase && isUuid(state.user.id)) {
      return hasEmailIdentity;
    }
    return false;
  }, [hasEmailIdentity, state.user]);

  const changeEmail = useCallback(
    async ({
      currentPassword = '',
      newEmail,
    }: {
      currentPassword?: string;
      newEmail: string;
    }): Promise<{
      needsEmailConfirmation: boolean;
      updatedEmail: string;
      pendingEmail: string | null;
    }> => {
      if (isDemoUserId(state.user?.id)) {
        throw new Error('DEMO_ACCOUNT_IMMUTABLE');
      }

      const cleanNewEmail = newEmail.trim().toLowerCase();
      const cleanCurrentEmail = (state.user?.email ?? '').trim().toLowerCase();

      if (!isValidEmailAddress(cleanNewEmail)) {
        throw new Error('INVALID_EMAIL');
      }
      if (cleanCurrentEmail && cleanNewEmail === cleanCurrentEmail) {
        throw new Error('SAME_EMAIL');
      }

      if (isSupabaseConfigured && supabase && isUuid(state.user?.id)) {
        const uid = state.user.id;
        const { data: userData } = await supabase.auth.getUser();
        const emailIdentityPresent = hasEmailPasswordIdentity(userData?.user?.identities);
        setHasEmailIdentity(emailIdentityPresent);

        if (
          shouldRequireCurrentPasswordForChange({
            isPasswordRecovery: false,
            isDemo: false,
            hasEmailIdentity: emailIdentityPresent,
          }) &&
          cleanCurrentEmail
        ) {
          if (!currentPassword) {
            throw new Error('WRONG_CURRENT_PASSWORD');
          }
          const { error: reauthError } = await supabase.auth.signInWithPassword({
            email: cleanCurrentEmail,
            password: currentPassword,
          });
          if (reauthError) {
            throw new Error('WRONG_CURRENT_PASSWORD');
          }
        }

        const { data, error } = await supabase.auth.updateUser({
          email: cleanNewEmail,
        });
        if (error) {
          const lower = error.message.toLowerCase();
          if (lower.includes('already') || lower.includes('registered') || lower.includes('exists')) {
            throw new Error('EMAIL_ALREADY_EXISTS');
          }
          throw new Error(error.message);
        }

        const confirmedImmediately = data.user?.email?.trim().toLowerCase() === cleanNewEmail;
        if (confirmedImmediately) {
          const { error: syncErr } = await supabase
            .from('users')
            .update({ email: cleanNewEmail })
            .eq('id', uid);
          if (syncErr) {
            notifyNetworkFailure();
          }
          setState((prev) => ({
            ...prev,
            user: prev.user ? { ...prev.user, email: cleanNewEmail } : prev.user,
          }));
          return {
            needsEmailConfirmation: false,
            updatedEmail: cleanNewEmail,
            pendingEmail: null,
          };
        }

        return {
          needsEmailConfirmation: true,
          updatedEmail: cleanCurrentEmail,
          pendingEmail: cleanNewEmail,
        };
      }

      const { updatedEmail, updatedAccounts } = validateAndPrepareLocalEmailChange({
        currentUserId: state.user?.id,
        currentEmail: state.user?.email,
        newEmail: cleanNewEmail,
        currentPassword,
        registeredAccounts: state.registeredAccounts,
      });

      setState((prev) => ({
        ...prev,
        user: prev.user ? { ...prev.user, email: updatedEmail } : prev.user,
        registeredAccounts: updatedAccounts,
      }));

      return {
        needsEmailConfirmation: false,
        updatedEmail,
        pendingEmail: null,
      };
    },
    [notifyNetworkFailure, state.registeredAccounts, state.user?.email, state.user?.id]
  );

  const changePassword = useCallback(
    async ({ currentPassword, newPassword }: { currentPassword: string; newPassword: string }) => {
      if (isDemoUserId(state.user?.id)) {
        throw new Error('DEMO_ACCOUNT_IMMUTABLE');
      }

      if (newPassword.length < 6) {
        throw new Error('PASSWORD_TOO_SHORT');
      }

      if (isSupabaseConfigured && supabase && isUuid(state.user?.id)) {
        const cleanCurrentEmail = (state.user?.email ?? '').trim().toLowerCase();
        const { data: userData } = await supabase.auth.getUser();
        const emailIdentityPresent = hasEmailPasswordIdentity(userData?.user?.identities);
        setHasEmailIdentity(emailIdentityPresent);

        if (
          shouldRequireCurrentPasswordForChange({
            isPasswordRecovery: false,
            isDemo: false,
            hasEmailIdentity: emailIdentityPresent,
          }) &&
          cleanCurrentEmail
        ) {
          if (!currentPassword) {
            throw new Error('WRONG_CURRENT_PASSWORD');
          }
          const { error: reauthError } = await supabase.auth.signInWithPassword({
            email: cleanCurrentEmail,
            password: currentPassword,
          });
          if (reauthError) {
            throw new Error('WRONG_CURRENT_PASSWORD');
          }
        }

        const { data: updated, error } = await supabase.auth.updateUser({ password: newPassword });
        if (error) {
          throw new Error(error.message);
        }
        setHasEmailIdentity(
          hasEmailPasswordIdentity(updated.user?.identities) || true
        );
        return;
      }

      throw new Error('LOCAL_PASSWORD_STORAGE_DISABLED');
    },
    [state.user?.email, state.user?.id]
  );

  useEffect(() => {
    const uid = state.user?.id;
    if (!uid || !isSupabaseConfigured || !supabase || !isUuid(uid) || isDemoUserId(uid)) {
      return;
    }

    const runReplay = () => {
      void replayOfflineSyncQueue(uid);
    };

    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      runReplay();
    }

    window.addEventListener('online', runReplay);
    return () => {
      window.removeEventListener('online', runReplay);
    };
  }, [state.user?.id]);

  const value = useMemo<AppContextValue>(
    () => ({
      user: state.user,
      isDemoAccount: isDemoUserId(state.user?.id),
      authLoading,
      isPasswordRecovery,
      hasCompletedProfile: state.hasCompletedProfile,
      name: state.profile.full_name,
      custom_ot_rate: state.profile.custom_ot_rate,
      base_salary: state.profile.base_salary,
      role: state.user?.role ?? null,
      language,
      profile: state.profile,
      activeGrade,
      grades: resolvedGrades,
      companies: state.companies,
      helplines: state.helplines,
      ads: state.ads,
      notifications: state.notifications,
      unreadCount,
      attendance: state.attendance,
      overtime: state.overtime,
      leaves: state.leaves,
      holidayEvents: state.holidayEvents,
      festivalCompensationInputs,
      festivalCompensationInputsByDate,
      festivalCompensationLoadStatus,
      festivalCompensationLoadErrorKind,
      festivalCompensationLoadErrorMessage,
      festivalCompensationTableAvailable,
      retryLoadFestivalCompensationInputs,
      backupCategoryLoadStatus,
      leaveRules: state.leaveRules,
      leaveAdjustments: state.leaveAdjustments,
      leavePolicy: state.leavePolicy,
      workplaceSettingsVersions,
      activeWorkplaceSettings,
      saveWorkplaceSettingsVersion,
      deleteWorkplaceSettingsVersion,
      paySlips: state.paySlips,
      notificationPrefs: state.notificationPrefs,
      holidayCompensationTarget: state.holidayCompensationTarget,
      completedHolidayAdjustments,
      setHolidayCompensationTarget,
      setNotificationPrefs,
      hasAccountPassword,
      changeEmail,
      changePassword,
      isSupabaseReady: isSupabaseConfigured,
      signIn,
      signUp,
      signInWithGoogle,
      requestPasswordReset,
      completePasswordRecovery,
      cancelPasswordRecovery,
      signOut,
      setLanguage,
      addCustomCompany,
      addCompanyBranch,
      completeOnboarding,
      updateProfile,
      upsertAttendanceAndOt,
      markQuickAttendance,
      upsertOvertimeOnly,
      deleteDayLog,
      markNotificationRead,
      markAllNotificationsRead,
      dismissNotification,
      requestPushPermission,
      submitLeaveRequest,
      updateLeaveRecord,
      cancelLeaveRequest,
      deleteLeaveRecord,
      updateLeaveStatus,
      upsertHolidayEvent,
      deleteHolidayEvent,
      upsertFestivalCompensationInput,
      deleteFestivalCompensationInput,
      saveLeaveRule,
      deleteLeaveRule,
      addLeaveAdjustment,
      deleteLeaveAdjustment,
      updateLeavePolicy,
      savePaySlip,
    }),
    [
      activeGrade,
      addCompanyBranch,
      addCustomCompany,
      addLeaveAdjustment,
      authLoading,
      cancelLeaveRequest,
      cancelPasswordRecovery,
      changeEmail,
      changePassword,
      completedHolidayAdjustments,
      completeOnboarding,
      completePasswordRecovery,
      deleteDayLog,
      deleteHolidayEvent,
      deleteLeaveAdjustment,
      deleteLeaveRecord,
      deleteLeaveRule,
      dismissNotification,
      hasAccountPassword,
      isPasswordRecovery,
      language,
      markAllNotificationsRead,
      markNotificationRead,
      markQuickAttendance,
      requestPasswordReset,
      requestPushPermission,
      resolvedGrades,
      saveLeaveRule,
      savePaySlip,
      setHolidayCompensationTarget,
      setLanguage,
      setNotificationPrefs,
      signIn,
      signInWithGoogle,
      signOut,
      signUp,
      state.ads,
      state.attendance,
      state.companies,
      state.hasCompletedProfile,
      state.helplines,
      state.holidayCompensationTarget,
      state.holidayEvents,
      state.leaveAdjustments,
      state.leavePolicy,
      state.leaveRules,
      state.leaves,
      state.notificationPrefs,
      state.notifications,
      state.overtime,
      state.paySlips,
      state.profile,
      state.user,
      submitLeaveRequest,
      unreadCount,
      updateLeavePolicy,
      updateLeaveRecord,
      updateLeaveStatus,
      updateProfile,
      upsertAttendanceAndOt,
      upsertHolidayEvent,
      upsertFestivalCompensationInput,
      deleteFestivalCompensationInput,
      upsertOvertimeOnly,
      festivalCompensationInputs,
      festivalCompensationInputsByDate,
      festivalCompensationLoadStatus,
      festivalCompensationLoadErrorKind,
      festivalCompensationLoadErrorMessage,
      festivalCompensationTableAvailable,
      retryLoadFestivalCompensationInputs,
      backupCategoryLoadStatus,
      workplaceSettingsVersions,
      activeWorkplaceSettings,
      saveWorkplaceSettingsVersion,
      deleteWorkplaceSettingsVersion,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export const UserProvider = AppProvider;

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}

export const useAuth = useApp;
