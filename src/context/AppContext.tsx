import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import {
  INITIAL_ADS,
  INITIAL_COMPANIES,
  OFFICIAL_HELPLINES,
  RMG_2026_GRADES,
  createInitialSeedData,
  getDefaultDesignationIdForGrade,
  getGradesForSchedule,
} from '../data/rmgReference';
import i18nConfig from '../i18n';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type {
  AdPlacement,
  AppNotification,
  AppUser,
  AttendanceRecord,
  AttendanceStatus,
  Company,
  Helpline,
  LanguagePref,
  LeaveRequest,
  LeaveStatus,
  LeaveType,
  NotificationPreferences,
  NotificationType,
  OvertimeRecord,
  PaySlip,
  UserRole,
  WageGrade,
  WageScheduleId,
  WorkerProfile,
} from '../types/rmg';
import {
  DEFAULT_NIGHT_BILL_BDT,
  DEFAULT_SNACK_BILL_BDT,
  calculateDailyOtAmount,
  calculateHourlyOtRate,
  countCompletedHolidayAdjustments,
} from '../utils/calculations';
import { getCurrentMonthYear, getTodayIsoDate } from '../utils/dateHelpers';
import {
  dispatchBrowserPushNotification,
  evaluateAutomatedReminders,
  getNotificationLocalizedText,
  type ReminderTracker,
} from '../utils/notificationEngine';

const STORAGE_KEY = 'shromikmate_rmg_state_v2';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuid(value: string | null | undefined): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

interface ProfileMetaSnapshot {
  completed: boolean;
  full_name: string;
  company_id: string | null;
  branch: string;
  worker_id: string;
  join_date: string;
  wage_schedule_id: WageScheduleId;
  grade_id: string | null;
  designation?: string;
  blood_group?: WorkerProfile['blood_group'];
  height?: string;
  weight?: number | null;
  address?: string;
  base_salary: number;
  custom_ot_rate: number | null;
  dearness_allowance?: number;
  snack_bill_rate?: number;
  night_bill_rate?: number;
  attendance_bonus: number;
  target_bonus: number;
  festival_bonus: number;
  emergency_contact_name?: string;
  emergency_contact_phone?: string;
}

function createBlankProfile(userId: string): WorkerProfile {
  const defaultGrade = RMG_2026_GRADES[3] ?? RMG_2026_GRADES[0];
  return {
    id: userId,
    full_name: '',
    company_id: INITIAL_COMPANIES[0]?.id ?? null,
    branch: INITIAL_COMPANIES[0]?.branches[0] ?? '',
    worker_id: '',
    join_date: getTodayIsoDate(),
    wage_schedule_id: 'rmg-2026',
    grade_id: defaultGrade.id,
    designation: getDefaultDesignationIdForGrade(defaultGrade.id),
    blood_group: '',
    height: '',
    weight: null,
    address: '',
    base_salary:
      defaultGrade.basic_wage +
      defaultGrade.house_rent +
      defaultGrade.medical +
      defaultGrade.conveyance +
      defaultGrade.food,
    custom_ot_rate: null,
    dearness_allowance: 0,
    snack_bill_rate: DEFAULT_SNACK_BILL_BDT,
    night_bill_rate: DEFAULT_NIGHT_BILL_BDT,
    attendance_bonus: 300,
    target_bonus: 0,
    festival_bonus: 0,
    emergency_contact_name: '',
    emergency_contact_phone: '',
  };
}

function extractProfileMeta(prof: WorkerProfile, completed = true): ProfileMetaSnapshot {
  return {
    completed,
    full_name: prof.full_name,
    company_id: prof.company_id,
    branch: prof.branch,
    worker_id: prof.worker_id,
    join_date: prof.join_date,
    wage_schedule_id: prof.wage_schedule_id ?? 'rmg-2026',
    grade_id: prof.grade_id,
    designation: prof.designation,
    blood_group: prof.blood_group,
    height: prof.height,
    weight: prof.weight,
    address: prof.address,
    base_salary: prof.base_salary,
    custom_ot_rate: prof.custom_ot_rate,
    dearness_allowance: prof.dearness_allowance,
    snack_bill_rate: prof.snack_bill_rate,
    night_bill_rate: prof.night_bill_rate,
    attendance_bonus: prof.attendance_bonus,
    target_bonus: prof.target_bonus,
    festival_bonus: prof.festival_bonus,
    emergency_contact_name: prof.emergency_contact_name,
    emergency_contact_phone: prof.emergency_contact_phone,
  };
}

function buildSupabaseProfilePayload(prof: WorkerProfile) {
  return {
    id: prof.id,
    full_name: prof.full_name.trim() || 'Worker',
    company_id: isUuid(prof.company_id) ? prof.company_id : null,
    company_code: prof.company_id ?? '',
    branch: prof.branch ?? '',
    worker_id: prof.worker_id ?? '',
    join_date: prof.join_date || getTodayIsoDate(),
    wage_schedule_id: prof.wage_schedule_id ?? 'rmg-2026',
    grade_id: isUuid(prof.grade_id) ? prof.grade_id : null,
    grade_code: prof.grade_id ?? 'grade-4',
    designation: prof.designation ?? getDefaultDesignationIdForGrade(prof.grade_id),
    blood_group: prof.blood_group ?? '',
    height: prof.height ?? '',
    weight:
      typeof prof.weight === 'number' && Number.isFinite(prof.weight) && prof.weight > 0
        ? prof.weight
        : null,
    address: prof.address ?? '',
    base_salary: Number.isFinite(prof.base_salary) ? prof.base_salary : 0,
    custom_ot_rate:
      typeof prof.custom_ot_rate === 'number' && Number.isFinite(prof.custom_ot_rate)
        ? prof.custom_ot_rate
        : null,
    dearness_allowance:
      typeof prof.dearness_allowance === 'number' && Number.isFinite(prof.dearness_allowance)
        ? prof.dearness_allowance
        : 0,
    snack_bill_rate:
      typeof prof.snack_bill_rate === 'number' && Number.isFinite(prof.snack_bill_rate)
        ? prof.snack_bill_rate
        : DEFAULT_SNACK_BILL_BDT,
    night_bill_rate:
      typeof prof.night_bill_rate === 'number' && Number.isFinite(prof.night_bill_rate)
        ? prof.night_bill_rate
        : DEFAULT_NIGHT_BILL_BDT,
    attendance_bonus: Number.isFinite(prof.attendance_bonus) ? prof.attendance_bonus : 0,
    target_bonus: Number.isFinite(prof.target_bonus) ? prof.target_bonus : 0,
    festival_bonus: Number.isFinite(prof.festival_bonus) ? prof.festival_bonus : 0,
    emergency_contact_name: prof.emergency_contact_name ?? '',
    emergency_contact_phone: prof.emergency_contact_phone ?? '',
    photo_url: prof.photo_url ?? '',
  };
}

function parseProfileMeta(userMetadata: unknown): Partial<ProfileMetaSnapshot> | undefined {
  if (!userMetadata || typeof userMetadata !== 'object') return undefined;
  const raw = (userMetadata as Record<string, unknown>).sm_profile_meta;
  if (!raw || typeof raw !== 'object') return undefined;
  return raw as Partial<ProfileMetaSnapshot>;
}

function mergeHydratedProfile(params: {
  uid: string;
  dbProfile: Record<string, unknown> | null;
  meta: Partial<ProfileMetaSnapshot> | undefined;
  localProfile: WorkerProfile | null;
}): WorkerProfile {
  const blank = createBlankProfile(params.uid);
  const local = params.localProfile;
  const meta = params.meta;
  const db = params.dbProfile as (Partial<WorkerProfile> & {
    company_code?: string;
    grade_code?: string;
  }) | null;

  const resolvedGradeId =
    (typeof db?.grade_code === 'string' && db.grade_code) ||
    (typeof meta?.grade_id === 'string' && meta.grade_id) ||
    (typeof local?.grade_id === 'string' && local.grade_id) ||
    (typeof db?.grade_id === 'string' && db.grade_id) ||
    blank.grade_id;

  const resolvedCompanyId =
    (typeof db?.company_id === 'string' && db.company_id) ||
    (typeof db?.company_code === 'string' && db.company_code) ||
    (meta && 'company_id' in meta ? meta.company_id ?? null : undefined) ||
    (local && 'company_id' in local ? local.company_id : undefined) ||
    blank.company_id;

  return {
    ...blank,
    ...(local ?? {}),
    ...(meta ?? {}),
    ...(db ?? {}),
    id: params.uid,
    company_id: resolvedCompanyId ?? null,
    grade_id: resolvedGradeId ?? null,
    wage_schedule_id: 'rmg-2026',
    designation:
      (typeof db?.designation === 'string' && db.designation) ||
      meta?.designation ||
      local?.designation ||
      getDefaultDesignationIdForGrade(resolvedGradeId ?? undefined),
  };
}

interface LocalRegisteredAccount {
  email: string;
  password: string;
  role: UserRole;
  hasCompletedProfile: boolean;
}

interface PersistedState {
  user: AppUser | null;
  hasCompletedProfile: boolean;
  registeredAccounts: LocalRegisteredAccount[];
  profile: WorkerProfile;
  attendance: AttendanceRecord[];
  overtime: OvertimeRecord[];
  leaves: LeaveRequest[];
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
    created_at: createdAt,
  };
}

function createInitialNotifications(): AppNotification[] {
  const today = new Date().toISOString();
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
      created_at: today,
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
      created_at: today,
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
      created_at: today,
    },
  ];
}

function loadInitialState(): PersistedState {
  const currentMonth = getCurrentMonthYear();
  const seed = createInitialSeedData(currentMonth);
  const defaultState: PersistedState = {
    user: null,
    hasCompletedProfile: true,
    registeredAccounts: [
      {
        email: 'rahima.worker@shromikmate.bd',
        password: 'password123',
        role: 'worker',
        hasCompletedProfile: true,
      },
    ],
    profile: seed.profile,
    attendance: seed.attendance,
    overtime: seed.overtime,
    leaves: seed.leaves,
    paySlips: seed.paySlips,
    companies: INITIAL_COMPANIES,
    grades: RMG_2026_GRADES,
    helplines: OFFICIAL_HELPLINES,
    ads: INITIAL_ADS,
    notifications: createInitialNotifications(),
    dismissedNotificationIds: [],
    readGlobalNotificationIds: [],
    notificationPrefs: {
      pushEnabled: false,
      dailyLogReminder: true,
      paydayAlert: true,
      holidayCompAlert: true,
    },
    reminderTracker: {
      lastDailyReminderDate: null,
      lastSalaryReminderMonth: null,
    },
    holidayCompensationTarget: 2,
  };

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState;
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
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

    const sanitizedAccounts = parsed.registeredAccounts?.length
      ? parsed.registeredAccounts.map((acc) => ({ ...acc, role: 'worker' as UserRole }))
      : defaultState.registeredAccounts;

    const parsedProfile = parsed.profile;
    const inferredScheduleId: WageScheduleId = 'rmg-2026';

    const hydratedProfile: WorkerProfile = {
      ...defaultState.profile,
      ...(parsedProfile ?? {}),
      wage_schedule_id: inferredScheduleId,
      designation:
        parsedProfile?.designation ?? getDefaultDesignationIdForGrade(parsedProfile?.grade_id ?? defaultState.profile.grade_id),
      height: typeof parsedProfile?.height === 'string' ? parsedProfile.height : '',
      weight:
        typeof parsedProfile?.weight === 'number' && Number.isFinite(parsedProfile.weight)
          ? parsedProfile.weight
          : null,
      address: typeof parsedProfile?.address === 'string' ? parsedProfile.address : '',
      snack_bill_rate:
        typeof parsedProfile?.snack_bill_rate === 'number' ? parsedProfile.snack_bill_rate : DEFAULT_SNACK_BILL_BDT,
      night_bill_rate:
        typeof parsedProfile?.night_bill_rate === 'number' ? parsedProfile.night_bill_rate : DEFAULT_NIGHT_BILL_BDT,
      dearness_allowance:
        typeof parsedProfile?.dearness_allowance === 'number' ? parsedProfile.dearness_allowance : 0,
    };

    const scheduleGrades = getGradesForSchedule(inferredScheduleId);

    return {
      ...defaultState,
      ...parsed,
      user: sanitizedUser,
      registeredAccounts: sanitizedAccounts,
      profile: hydratedProfile,
      companies: parsed.companies?.length ? parsed.companies : defaultState.companies,
      grades: scheduleGrades,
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
      holidayCompensationTarget:
        typeof parsed.holidayCompensationTarget === 'number' &&
        Number.isFinite(parsed.holidayCompensationTarget)
          ? Math.max(0, Math.round(parsed.holidayCompensationTarget))
          : defaultState.holidayCompensationTarget,
    };
  } catch {
    return defaultState;
  }
}

interface AppContextValue {
  user: AppUser | null;
  authLoading: boolean;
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
  paySlips: PaySlip[];
  notificationPrefs: NotificationPreferences;
  holidayCompensationTarget: number;
  completedHolidayAdjustments: number;
  setHolidayCompensationTarget: (target: number) => void;
  setNotificationPrefs: (patch: Partial<NotificationPreferences>) => void;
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
  }) => Promise<{ needsEmailConfirmation: boolean }>;
  signInWithGoogle: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
  setLanguage: (lang: LanguagePref) => void;
  addCustomCompany: (params: {
    name: string;
    branch: string;
    minWageGrade?: string;
  }) => Promise<Company>;
  completeOnboarding: (patch: Partial<WorkerProfile>) => Promise<void>;
  updateProfile: (patch: Partial<WorkerProfile>) => Promise<void>;
  upsertAttendanceAndOt: (params: {
    date: string;
    status: AttendanceStatus;
    note: string;
    isHolidayAdjustment: boolean;
    otHours: number;
    snackBill: boolean;
    nightBill: boolean;
  }) => Promise<void>;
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
  }) => Promise<void>;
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
  }) => Promise<void>;
  cancelLeaveRequest: (leaveId: string) => Promise<void>;
  updateLeaveStatus: (leaveId: string, status: LeaveStatus) => Promise<void>;
  savePaySlip: (slip: Omit<PaySlip, 'id' | 'user_id'>) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { t, i18n } = useTranslation();
  const [authLoading, setAuthLoading] = useState<boolean>(
    Boolean(isSupabaseConfigured && supabase)
  );
  const [state, setState] = useState<PersistedState>(() => {
    const loaded = loadInitialState();
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const autostart = params.get('autostart');
      if (autostart === '1' && !loaded.user) {
        loaded.user = {
          id: loaded.profile.id,
          email: 'rahima.worker@shromikmate.bd',
          role: 'worker',
          language_pref: 'bn',
        };
        loaded.hasCompletedProfile = true;
      }
    }
    return loaded;
  });

  const completedProfileUidRef = useRef<string | null>(null);
  const profileMutationSeqRef = useRef<number>(0);

  const notifyNetworkFailure = useCallback(() => {
    toast.error(i18nConfig.t('common.networkError'), { id: 'network-error-toast' });
  }, []);

  const language: LanguagePref = state.user?.language_pref ?? (i18n.language === 'en' ? 'en' : 'bn');

  useEffect(() => {
    i18n.changeLanguage(language);
    document.documentElement.lang = language;
  }, [language, i18n]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota issues
    }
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
    }, 8000);

    const hydrateFromSession = async (
      uid: string,
      email: string,
      userMetadata?: unknown
    ) => {
      const startSeq = profileMutationSeqRef.current;
      try {
        const [
          { data: existingProfile },
          { data: userRow },
          { data: compData },
          { data: gradeData },
          { data: helplineData },
        ] = await Promise.all([
          sb.from('profiles').select('*').eq('id', uid).maybeSingle(),
          sb.from('users').select('role, is_banned, language_pref').eq('id', uid).maybeSingle(),
          sb.from('companies').select('*'),
          sb.from('grades').select('*'),
          sb.from('helplines').select('*'),
        ]);

        if (!active) return;
        if (userRow?.is_banned) {
          await sb.auth.signOut();
          setState((prev) => ({ ...prev, user: null }));
          return;
        }

        const resolvedRole: UserRole = 'worker';

        const [
          { data: adData },
          { data: attData },
          { data: otData },
          { data: leaveData },
          { data: slipData },
          { data: notifData },
          { data: prefRow },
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
        ]);

        if (!active) return;
        const meta = parseProfileMeta(userMetadata);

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

          const dismissedSet = new Set([
            ...prev.dismissedNotificationIds,
            ...(Array.isArray(dbPrefs?.dismissed_notification_ids)
              ? dbPrefs.dismissed_notification_ids
              : []),
          ]);
          const readGlobalSet = new Set([
            ...prev.readGlobalNotificationIds,
            ...(Array.isArray(dbPrefs?.read_global_notification_ids)
              ? dbPrefs.read_global_notification_ids
              : []),
          ]);
          const hydratedNotifs = (notifData ?? [])
            .map(normalizeNotification)
            .filter((n): n is AppNotification => n !== null)
            .filter((n) => !dismissedSet.has(n.id))
            .map((n) => (n.is_global && readGlobalSet.has(n.id) ? { ...n, is_read: true } : n));

          const isSameUser = prev.user?.id === uid || prev.profile?.id === uid;
          const mutatedDuringFetch = profileMutationSeqRef.current !== startSeq;
          const localMarkedCompleted =
            completedProfileUidRef.current === uid ||
            (isSameUser && prev.hasCompletedProfile);

          const hasProfile =
            mutatedDuringFetch && isSameUser
              ? prev.hasCompletedProfile
              : Boolean(existingProfile || meta?.completed || localMarkedCompleted);

          const nextProfile =
            mutatedDuringFetch && isSameUser
              ? prev.profile
              : mergeHydratedProfile({
                  uid,
                  dbProfile: (existingProfile as Record<string, unknown> | null) ?? null,
                  meta,
                  localProfile: isSameUser ? prev.profile : null,
                });

          const mergedCompanies = compData?.length
            ? [
                ...(compData as Company[]),
                ...prev.companies.filter(
                  (c) =>
                    c.id.startsWith('comp-') &&
                    !INITIAL_COMPANIES.some((ic) => ic.id === c.id) &&
                    !(compData as Company[]).some((dc) => dc.id === c.id)
                ),
              ]
            : prev.companies;

          return {
            ...prev,
            user: {
              id: uid,
              email,
              role: resolvedRole,
              language_pref:
                (userRow?.language_pref as LanguagePref) ?? prev.user?.language_pref ?? language,
            },
            hasCompletedProfile: hasProfile,
            profile: nextProfile,
            companies: mergedCompanies,
            grades: gradeData?.length ? (gradeData as WageGrade[]) : prev.grades,
            helplines: helplineData?.length ? (helplineData as Helpline[]) : prev.helplines,
            ads: adData?.length ? (adData as AdPlacement[]) : prev.ads,
            attendance: attData?.length
              ? (attData as AttendanceRecord[])
              : isSameUser
                ? prev.attendance
                : [],
            overtime: otData?.length
              ? (otData as OvertimeRecord[])
              : isSameUser
                ? prev.overtime
                : [],
            leaves: leaveData?.length
              ? (leaveData as LeaveRequest[])
              : isSameUser
                ? prev.leaves
                : [],
            paySlips: slipData?.length
              ? (slipData as PaySlip[])
              : isSameUser
                ? prev.paySlips
                : [],
            notificationPrefs: dbPrefs
              ? {
                  pushEnabled: dbPrefs.push_enabled ?? prev.notificationPrefs.pushEnabled,
                  dailyLogReminder:
                    dbPrefs.daily_log_reminder ?? prev.notificationPrefs.dailyLogReminder,
                  paydayAlert: dbPrefs.payday_alert ?? prev.notificationPrefs.paydayAlert,
                  holidayCompAlert:
                    dbPrefs.holiday_comp_alert ?? prev.notificationPrefs.holidayCompAlert,
                }
              : prev.notificationPrefs,
            holidayCompensationTarget:
              typeof dbPrefs?.holiday_compensation_target === 'number'
                ? dbPrefs.holiday_compensation_target
                : prev.holidayCompensationTarget,
            dismissedNotificationIds: Array.from(dismissedSet),
            readGlobalNotificationIds: Array.from(readGlobalSet),
            notifications: hydratedNotifs.length ? hydratedNotifs : prev.notifications,
          };
        });
      } catch {
        notifyNetworkFailure();
      }
    };

    const bootstrapSession = async () => {
      try {
        const { data, error } = await sb.auth.getSession();
        if (error) {
          notifyNetworkFailure();
          return;
        }
        const sessionUser = data.session?.user;
        if (sessionUser) {
          await hydrateFromSession(
            sessionUser.id,
            sessionUser.email ?? '',
            sessionUser.user_metadata
          );
        }
      } catch {
        notifyNetworkFailure();
      } finally {
        window.clearTimeout(safetyTimer);
        if (active) {
          setAuthLoading(false);
        }
      }
    };

    bootstrapSession();

    const { data: authSub } = sb.auth.onAuthStateChange(async (event, session) => {
      if (!active) return;
      if (event === 'SIGNED_OUT') {
        completedProfileUidRef.current = null;
        setState((prev) => ({ ...prev, user: null }));
        return;
      }
      if (session?.user) {
        await hydrateFromSession(
          session.user.id,
          session.user.email ?? '',
          session.user.user_metadata
        );
      }
    });

    return () => {
      active = false;
      window.clearTimeout(safetyTimer);
      authSub.subscription.unsubscribe();
    };
  }, [notifyNetworkFailure]);

  const resolvedGrades = useMemo(
    () => getGradesForSchedule(state.profile.wage_schedule_id ?? 'rmg-2026'),
    [state.profile.wage_schedule_id]
  );

  const activeGrade = useMemo(() => {
    return (
      resolvedGrades.find((g) => g.id === state.profile.grade_id) ??
      resolvedGrades[resolvedGrades.length - 1] ??
      RMG_2026_GRADES[3]
    );
  }, [resolvedGrades, state.profile.grade_id]);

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

      if (isSupabaseConfigured && supabase && !isQuickDemo && password) {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (error) {
          throw new Error(error.message);
        }
        const uid = data.user.id;
        const meta = parseProfileMeta(data.user.user_metadata);
        const { data: prof } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', uid)
          .maybeSingle();

        const hasProfile = Boolean(prof || meta?.completed);
        if (hasProfile) {
          completedProfileUidRef.current = uid;
        }
        profileMutationSeqRef.current += 1;

        setState((prev) => {
          const isSameUser = prev.user?.id === uid || prev.profile?.id === uid;
          const nextProfile = mergeHydratedProfile({
            uid,
            dbProfile: (prof as Record<string, unknown> | null) ?? null,
            meta,
            localProfile: isSameUser ? prev.profile : null,
          });
          return {
            ...prev,
            user: { id: uid, email: cleanEmail, role: 'worker', language_pref: language },
            hasCompletedProfile: hasProfile,
            profile: nextProfile,
            attendance: isSameUser ? prev.attendance : [],
            overtime: isSameUser ? prev.overtime : [],
            leaves: isSameUser ? prev.leaves : [],
            paySlips: isSameUser ? prev.paySlips : [],
          };
        });
        return { hasProfile, role: 'worker' };
      }

      if (!isQuickDemo) {
        const found = state.registeredAccounts.find((a) => a.email === cleanEmail);
        if (!found || found.password !== password) {
          throw new Error('INVALID_CREDENTIALS');
        }
        const hasProfile = found.hasCompletedProfile;
        setState((prev) => ({
          ...prev,
          user: {
            id: state.profile.id,
            email: cleanEmail,
            role: 'worker',
            language_pref: language,
          },
          hasCompletedProfile: hasProfile,
        }));
        return { hasProfile, role: 'worker' };
      }

      setState((prev) => {
        const needsDemoRestore = !prev.profile.full_name.trim();
        const seed = needsDemoRestore ? createInitialSeedData(getCurrentMonthYear()) : null;
        return {
          ...prev,
          user: {
            id: seed ? seed.profile.id : prev.profile.id,
            email: cleanEmail,
            role: 'worker',
            language_pref: language,
          },
          hasCompletedProfile: true,
          profile: seed ? seed.profile : prev.profile,
          attendance: seed && prev.attendance.length === 0 ? seed.attendance : prev.attendance,
          overtime: seed && prev.overtime.length === 0 ? seed.overtime : prev.overtime,
          leaves: seed && prev.leaves.length === 0 ? seed.leaves : prev.leaves,
          paySlips: seed && prev.paySlips.length === 0 ? seed.paySlips : prev.paySlips,
        };
      });
      return { hasProfile: true, role: 'worker' };
    },
    [language, state.profile.id, state.registeredAccounts]
  );

  const signUp = useCallback(
    async ({
      email,
      password,
    }: {
      email: string;
      password: string;
    }): Promise<{ needsEmailConfirmation: boolean }> => {
      const cleanEmail = email.trim().toLowerCase();

      if (isSupabaseConfigured && supabase) {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
        });
        if (error) {
          throw new Error(error.message);
        }
        if (!data.session || !data.user) {
          return { needsEmailConfirmation: true };
        }
        const uid = data.user.id;
        completedProfileUidRef.current = null;
        profileMutationSeqRef.current += 1;

        try {
          await supabase.from('users').upsert(
            {
              id: uid,
              email: cleanEmail,
              role: 'worker',
              language_pref: language,
            },
            { onConflict: 'id' }
          );
        } catch {
          // Allow onboarding to proceed even if public.users upsert fails momentarily
        }

        setState((prev) => ({
          ...prev,
          user: { id: uid, email: cleanEmail, role: 'worker', language_pref: language },
          hasCompletedProfile: false,
          profile: createBlankProfile(uid),
          attendance: [],
          overtime: [],
          leaves: [],
          paySlips: [],
        }));
        return { needsEmailConfirmation: false };
      }

      const newUserId = `worker-${Date.now()}`;
      completedProfileUidRef.current = null;
      profileMutationSeqRef.current += 1;
      setState((prev) => {
        const withoutExisting = prev.registeredAccounts.filter((a) => a.email !== cleanEmail);
        return {
          ...prev,
          user: {
            id: newUserId,
            email: cleanEmail,
            role: 'worker',
            language_pref: language,
          },
          hasCompletedProfile: false,
          registeredAccounts: [
            ...withoutExisting,
            {
              email: cleanEmail,
              password,
              role: 'worker',
              hasCompletedProfile: false,
            },
          ],
          profile: createBlankProfile(newUserId),
          attendance: [],
          overtime: [],
          leaves: [],
          paySlips: [],
        };
      });
      return { needsEmailConfirmation: false };
    },
    [language]
  );

  const signInWithGoogle = useCallback(async () => {
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin,
        },
      });
      if (error) {
        throw new Error(error.message);
      }
      return;
    }

    // Local preview fallback when Supabase OAuth credentials are not configured yet
    const googleEmail = 'google.worker@shromikmate.bd';
    const existing = state.registeredAccounts.find((a) => a.email === googleEmail);
    const uid = existing ? state.profile.id : `worker-google-${Date.now()}`;

    setState((prev) => ({
      ...prev,
      user: {
        id: uid,
        email: googleEmail,
        role: 'worker',
        language_pref: language,
      },
      hasCompletedProfile: existing ? existing.hasCompletedProfile : false,
      registeredAccounts: existing
        ? prev.registeredAccounts
        : [
            ...prev.registeredAccounts,
            {
              email: googleEmail,
              password: '',
              role: 'worker',
              hasCompletedProfile: false,
            },
          ],
      profile: existing
        ? prev.profile
        : {
            ...prev.profile,
            id: uid,
            full_name: '',
            worker_id: '',
            custom_ot_rate: null,
            attendance_bonus: 300,
          },
    }));
  }, [language, state.profile.id, state.registeredAccounts]);

  const requestPasswordReset = useCallback(async (email: string) => {
    const cleanEmail = email.trim().toLowerCase();
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: window.location.origin,
      });
      if (error) {
        throw new Error(error.message);
      }
    }
  }, []);

  const signOut = useCallback(async () => {
    completedProfileUidRef.current = null;
    if (isSupabaseConfigured && supabase) {
      try {
        await supabase.auth.signOut();
      } catch {
        // Ignore network errors on sign out
      }
    }
    setState((prev) => ({
      ...prev,
      user: null,
    }));
  }, []);

  const setLanguage = useCallback(
    (lang: LanguagePref) => {
      i18n.changeLanguage(lang);
      document.documentElement.lang = lang;
      const uid = state.user?.id;
      if (isSupabaseConfigured && supabase && isUuid(uid)) {
        supabase
          .from('users')
          .update({ language_pref: lang })
          .eq('id', uid)
          .then(() => undefined);
      }
      setState((prev) => ({
        ...prev,
        user: prev.user ? { ...prev.user, language_pref: lang } : prev.user,
      }));
    },
    [i18n, state.user?.id]
  );

  const addCustomCompany = useCallback(
    async (params: { name: string; branch: string; minWageGrade?: string }): Promise<Company> => {
      const newCompany: Company = {
        id: `comp-${Date.now()}`,
        name: params.name.trim(),
        branches: [params.branch.trim()],
        min_wage_grade: params.minWageGrade ?? 'Grade 4',
      };

      if (isSupabaseConfigured && supabase) {
        try {
          const { data } = await supabase
            .from('companies')
            .insert({
              name: newCompany.name,
              branches: newCompany.branches,
              min_wage_grade: newCompany.min_wage_grade,
            })
            .select('*')
            .single();
          if (data) {
            const inserted = data as Company;
            setState((prev) => ({
              ...prev,
              companies: [...prev.companies, inserted],
            }));
            return inserted;
          }
        } catch {
          notifyNetworkFailure();
        }
      }

      setState((prev) => ({
        ...prev,
        companies: [...prev.companies, newCompany],
      }));
      return newCompany;
    },
    []
  );

  const completeOnboarding = useCallback(
    async (patch: Partial<WorkerProfile>) => {
      const userId = state.user?.id ?? state.profile.id;
      const scheduleId = patch.wage_schedule_id ?? state.profile.wage_schedule_id ?? 'rmg-2026';
      const scheduleGrades = getGradesForSchedule(scheduleId);
      const selectedGrade =
        scheduleGrades.find((g) => g.id === patch.grade_id) ??
        scheduleGrades.find((g) => g.id === state.profile.grade_id) ??
        scheduleGrades[scheduleGrades.length - 1];

      const nextProfile: WorkerProfile = {
        ...state.profile,
        ...patch,
        id: userId,
        wage_schedule_id: scheduleId,
        designation: patch.designation ?? getDefaultDesignationIdForGrade(selectedGrade.id),
        snack_bill_rate: patch.snack_bill_rate ?? state.profile.snack_bill_rate ?? DEFAULT_SNACK_BILL_BDT,
        night_bill_rate: patch.night_bill_rate ?? state.profile.night_bill_rate ?? DEFAULT_NIGHT_BILL_BDT,
        base_salary:
          patch.base_salary ??
          selectedGrade.basic_wage +
            selectedGrade.house_rent +
            selectedGrade.medical +
            selectedGrade.conveyance +
            selectedGrade.food,
      };

      completedProfileUidRef.current = userId;
      profileMutationSeqRef.current += 1;

      setState((prev) => ({
        ...prev,
        hasCompletedProfile: true,
        grades: scheduleGrades,
        profile: nextProfile,
        registeredAccounts: prev.registeredAccounts.map((acc) =>
          acc.email === prev.user?.email ? { ...acc, hasCompletedProfile: true } : acc
        ),
      }));

      if (isSupabaseConfigured && supabase && isUuid(userId)) {
        try {
          const { data: sessionRes } = await supabase.auth.getSession();
          const activeSessionUser = sessionRes.session?.user;
          if (activeSessionUser?.id === userId) {
            await supabase.from('users').upsert(
              {
                id: userId,
                email: activeSessionUser.email ?? state.user?.email ?? '',
                role: 'worker',
                language_pref: state.user?.language_pref ?? language,
              },
              { onConflict: 'id' }
            );
            const { error: profileError } = await supabase
              .from('profiles')
              .upsert(buildSupabaseProfilePayload(nextProfile));
            if (profileError) {
              notifyNetworkFailure();
            }
            await supabase.auth.updateUser({
              data: { sm_profile_meta: extractProfileMeta(nextProfile, true) },
            });
          }
        } catch {
          notifyNetworkFailure();
        }
      }
    },
    [
      language,
      notifyNetworkFailure,
      state.profile,
      state.user?.email,
      state.user?.id,
      state.user?.language_pref,
    ]
  );

  const updateProfile = useCallback(
    async (patch: Partial<WorkerProfile>) => {
      let nextProfileSnapshot: WorkerProfile | null = null;
      profileMutationSeqRef.current += 1;
      setState((prev) => {
        const nextScheduleId = patch.wage_schedule_id ?? prev.profile.wage_schedule_id ?? 'rmg-2026';
        const nextGrades = getGradesForSchedule(nextScheduleId);
        const nextGradeId = patch.grade_id ?? prev.profile.grade_id;
        const gradeOrScheduleChanged =
          (patch.wage_schedule_id !== undefined && patch.wage_schedule_id !== prev.profile.wage_schedule_id) ||
          (patch.grade_id !== undefined && patch.grade_id !== prev.profile.grade_id);
        const nextGrade = nextGradeId ? nextGrades.find((g) => g.id === nextGradeId) : undefined;
        const computedBase =
          gradeOrScheduleChanged && nextGrade
            ? nextGrade.basic_wage +
              nextGrade.house_rent +
              nextGrade.medical +
              nextGrade.conveyance +
              nextGrade.food
            : prev.profile.base_salary;

        nextProfileSnapshot = {
          ...prev.profile,
          ...patch,
          wage_schedule_id: nextScheduleId,
          base_salary: patch.base_salary ?? computedBase,
        };

        return {
          ...prev,
          grades: nextGrades,
          profile: nextProfileSnapshot,
        };
      });

      if (isSupabaseConfigured && supabase && nextProfileSnapshot && isUuid((nextProfileSnapshot as WorkerProfile).id)) {
        try {
          const prof = nextProfileSnapshot as WorkerProfile;
          const { data: sessionRes } = await supabase.auth.getSession();
          if (sessionRes.session?.user?.id === prof.id) {
            const { error: profileError } = await supabase
              .from('profiles')
              .upsert(buildSupabaseProfilePayload(prof));
            if (profileError) {
              notifyNetworkFailure();
            }
            await supabase.auth.updateUser({
              data: { sm_profile_meta: extractProfileMeta(prof, true) },
            });
          }
        } catch {
          notifyNetworkFailure();
        }
      }
    },
    [notifyNetworkFailure]
  );

  const markQuickAttendance = useCallback(
    async (params: {
      date: string;
      status: AttendanceStatus;
      isHolidayAdjustment?: boolean;
    }) => {
      const userId = state.user?.id ?? state.profile.id;
      const isHolidayAdj = Boolean(params.isHolidayAdjustment);

      if (isSupabaseConfigured && supabase && isUuid(userId)) {
        try {
          const attOp = supabase.from('attendance').upsert(
            {
              user_id: userId,
              date: params.date,
              status: params.status,
              note: '',
              is_holiday_adjustment: isHolidayAdj,
            },
            { onConflict: 'user_id,date' }
          );
          if (params.status === 'absent') {
            await Promise.all([
              attOp,
              supabase.from('overtime').delete().eq('user_id', userId).eq('date', params.date),
            ]);
          } else {
            await attOp;
          }
        } catch {
          notifyNetworkFailure();
        }
      }

      setState((prev) => {
        const existingIdx = prev.attendance.findIndex((a) => a.date === params.date);
        const existingNote = existingIdx >= 0 ? prev.attendance[existingIdx].note : '';
        const attRecord: AttendanceRecord = {
          id: existingIdx >= 0 ? prev.attendance[existingIdx].id : `att-${Date.now()}`,
          user_id: userId,
          date: params.date,
          status: params.status,
          note: existingNote,
          is_holiday_adjustment: isHolidayAdj,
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
    [state.profile.id, state.user?.id]
  );

  const upsertOvertimeOnly = useCallback(
    async (params: {
      date: string;
      hours: number;
      snackBill: boolean;
      nightBill: boolean;
    }) => {
      const userId = state.user?.id ?? state.profile.id;
      const hourlyRate = calculateHourlyOtRate(
        activeGrade.basic_wage,
        state.profile.custom_ot_rate,
        state.profile.dearness_allowance ?? 0
      );
      const effectiveHours = Math.max(0, params.hours);
      const otCalc = calculateDailyOtAmount({
        hours: effectiveHours,
        hourlyOtRate: hourlyRate,
        snackBill: params.snackBill,
        nightBill: params.nightBill,
        snackAmount: state.profile.snack_bill_rate ?? DEFAULT_SNACK_BILL_BDT,
        nightAmount: state.profile.night_bill_rate ?? DEFAULT_NIGHT_BILL_BDT,
      });

      const needsAttendanceFallback =
        !state.attendance.some((a) => a.date === params.date) &&
        (effectiveHours > 0 || params.snackBill || params.nightBill);

      if (isSupabaseConfigured && supabase && isUuid(userId)) {
        try {
          const otOp =
            effectiveHours > 0 || params.snackBill || params.nightBill
              ? supabase.from('overtime').upsert(
                  {
                    user_id: userId,
                    date: params.date,
                    hours: effectiveHours,
                    snack_bill: params.snackBill,
                    night_bill: params.nightBill,
                    calculated_amount: otCalc.total,
                  },
                  { onConflict: 'user_id,date' }
                )
              : supabase.from('overtime').delete().eq('user_id', userId).eq('date', params.date);

          if (needsAttendanceFallback) {
            await Promise.all([
              otOp,
              supabase.from('attendance').upsert(
                {
                  user_id: userId,
                  date: params.date,
                  status: 'present',
                  note: '',
                  is_holiday_adjustment: false,
                },
                { onConflict: 'user_id,date' }
              ),
            ]);
          } else {
            await otOp;
          }
        } catch {
          notifyNetworkFailure();
        }
      }

      setState((prev) => {
        const existingOtIdx = prev.overtime.findIndex((o) => o.date === params.date);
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
          };
          nextOvertime =
            existingOtIdx >= 0
              ? prev.overtime.map((o, idx) => (idx === existingOtIdx ? otRecord : o))
              : [otRecord, ...prev.overtime];
        } else if (existingOtIdx >= 0) {
          nextOvertime = prev.overtime.filter((_, idx) => idx !== existingOtIdx);
        }

        // Ensure today's OT also reflects present if no attendance record existed yet for that date
        const hasAtt = prev.attendance.some((a) => a.date === params.date);
        const nextAttendance =
          !hasAtt && (effectiveHours > 0 || params.snackBill || params.nightBill)
            ? [
                {
                  id: `att-${Date.now()}`,
                  user_id: userId,
                  date: params.date,
                  status: 'present' as AttendanceStatus,
                  note: '',
                  is_holiday_adjustment: false,
                },
                ...prev.attendance,
              ]
            : prev.attendance;

        return {
          ...prev,
          attendance: nextAttendance,
          overtime: nextOvertime,
        };
      });
    },
    [activeGrade.basic_wage, state.profile.custom_ot_rate, state.profile.id, state.user?.id]
  );

  const markNotificationRead = useCallback((id: string) => {
    setState((prev) => {
      const target = prev.notifications.find((n) => n.id === id);
      const uid = prev.user?.id;
      if (isSupabaseConfigured && supabase && isUuid(uid) && target && !target.is_global && isUuid(id)) {
        supabase
          .from('notifications')
          .update({ is_read: true })
          .eq('id', id)
          .eq('user_id', uid)
          .then(() => undefined);
      }
      const nextReadGlobals =
        target?.is_global && !prev.readGlobalNotificationIds.includes(id)
          ? [...prev.readGlobalNotificationIds, id]
          : prev.readGlobalNotificationIds;

      if (
        isSupabaseConfigured &&
        supabase &&
        isUuid(uid) &&
        target?.is_global &&
        !prev.readGlobalNotificationIds.includes(id)
      ) {
        supabase
          .from('worker_preferences')
          .upsert(
            { user_id: uid, read_global_notification_ids: nextReadGlobals },
            { onConflict: 'user_id' }
          )
          .then(() => undefined);
      }

      return {
        ...prev,
        readGlobalNotificationIds: nextReadGlobals,
        notifications: prev.notifications.map((n) =>
          n.id === id ? { ...n, is_read: true } : n
        ),
      };
    });
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setState((prev) => {
      const uid = prev.user?.id;
      if (isSupabaseConfigured && supabase && isUuid(uid)) {
        supabase
          .from('notifications')
          .update({ is_read: true })
          .eq('user_id', uid)
          .eq('is_read', false)
          .then(() => undefined);
      }
      const globalIds = prev.notifications.filter((n) => n.is_global).map((n) => n.id);
      const mergedGlobals = Array.from(
        new Set([...prev.readGlobalNotificationIds, ...globalIds])
      );
      if (
        isSupabaseConfigured &&
        supabase &&
        isUuid(uid) &&
        mergedGlobals.length > prev.readGlobalNotificationIds.length
      ) {
        supabase
          .from('worker_preferences')
          .upsert(
            { user_id: uid, read_global_notification_ids: mergedGlobals },
            { onConflict: 'user_id' }
          )
          .then(() => undefined);
      }
      return {
        ...prev,
        readGlobalNotificationIds: mergedGlobals,
        notifications: prev.notifications.map((n) => ({ ...n, is_read: true })),
      };
    });
  }, []);

  const dismissNotification = useCallback(async (id: string) => {
    const target = state.notifications.find((n) => n.id === id);
    const uid = state.user?.id;
    if (isSupabaseConfigured && supabase && isUuid(uid) && !target?.is_global && isUuid(id)) {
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

    setState((prev) => {
      const nextDismissed = prev.dismissedNotificationIds.includes(id)
        ? prev.dismissedNotificationIds
        : [...prev.dismissedNotificationIds, id];
      if (isSupabaseConfigured && supabase && isUuid(uid) && !prev.dismissedNotificationIds.includes(id)) {
        supabase
          .from('worker_preferences')
          .upsert(
            { user_id: uid, dismissed_notification_ids: nextDismissed },
            { onConflict: 'user_id' }
          )
          .then(() => undefined);
      }
      return {
        ...prev,
        dismissedNotificationIds: nextDismissed,
        notifications: prev.notifications.filter((n) => n.id !== id),
      };
    });
  }, [notifyNetworkFailure, state.notifications, state.user?.id]);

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
        title: language === 'bn' ? 'শ্রমসাথী রিমাইন্ডার চালু হয়েছে' : 'ShromikMate Reminders Enabled',
        body:
          language === 'bn'
            ? 'বিকেল ৬টায় হাজিরা ও মাসের ১ তারিখে বেতন রিমাইন্ডার পাঠানো হবে।'
            : 'You will receive 6:00 PM attendance reminders and 1st-of-month salary alerts.',
        tag: 'shromikmate-push-welcome',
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
          icon: item.type === 'salary' ? '💰' : '⏰',
          duration: 5000,
        });

        if (state.notificationPrefs.pushEnabled) {
          void dispatchBrowserPushNotification({
            title: localized.title,
            body: localized.message,
            tag: item.id,
          });
        }

        if (isSupabaseConfigured && supabase && state.user?.id) {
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
            .then(() => undefined);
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
    }) => {
      const userId = state.user?.id ?? state.profile.id;
      const hourlyRate = calculateHourlyOtRate(
        activeGrade.basic_wage,
        state.profile.custom_ot_rate,
        state.profile.dearness_allowance ?? 0
      );
      const effectiveHours = params.status === 'absent' ? 0 : Math.max(0, params.otHours);
      const effectiveSnack = params.status === 'absent' ? false : params.snackBill;
      const effectiveNight = params.status === 'absent' ? false : params.nightBill;
      const otCalc = calculateDailyOtAmount({
        hours: effectiveHours,
        hourlyOtRate: hourlyRate,
        snackBill: effectiveSnack,
        nightBill: effectiveNight,
        snackAmount: state.profile.snack_bill_rate ?? DEFAULT_SNACK_BILL_BDT,
        nightAmount: state.profile.night_bill_rate ?? DEFAULT_NIGHT_BILL_BDT,
      });

      if (isSupabaseConfigured && supabase && isUuid(userId)) {
        try {
          const attPromise = supabase.from('attendance').upsert(
            {
              user_id: userId,
              date: params.date,
              status: params.status,
              note: params.note.trim(),
              is_holiday_adjustment: params.isHolidayAdjustment,
            },
            { onConflict: 'user_id,date' }
          );

          const otPromise =
            effectiveHours > 0 || effectiveSnack || effectiveNight
              ? supabase.from('overtime').upsert(
                  {
                    user_id: userId,
                    date: params.date,
                    hours: effectiveHours,
                    snack_bill: effectiveSnack,
                    night_bill: effectiveNight,
                    calculated_amount: otCalc.total,
                  },
                  { onConflict: 'user_id,date' }
                )
              : supabase.from('overtime').delete().eq('user_id', userId).eq('date', params.date);

          await Promise.all([attPromise, otPromise]);
        } catch {
          notifyNetworkFailure();
        }
      }

      setState((prev) => {
        const existingAttIdx = prev.attendance.findIndex((a) => a.date === params.date);
        const attRecord: AttendanceRecord = {
          id: existingAttIdx >= 0 ? prev.attendance[existingAttIdx].id : `att-${Date.now()}`,
          user_id: userId,
          date: params.date,
          status: params.status,
          note: params.note.trim(),
          is_holiday_adjustment: params.isHolidayAdjustment,
        };
        const nextAttendance =
          existingAttIdx >= 0
            ? prev.attendance.map((a, idx) => (idx === existingAttIdx ? attRecord : a))
            : [attRecord, ...prev.attendance];

        const existingOtIdx = prev.overtime.findIndex((o) => o.date === params.date);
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
      });
    },
    [activeGrade.basic_wage, state.profile.custom_ot_rate, state.profile.id, state.user?.id]
  );

  const completedHolidayAdjustments = useMemo(
    () => countCompletedHolidayAdjustments(state.attendance),
    [state.attendance]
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
          .then(() => undefined);
      }
    },
    [state.profile.id, state.user?.id]
  );

  const submitLeaveRequest = useCallback(
    async (params: { leaveType: LeaveType; startDate: string; endDate: string; reason: string }) => {
      const userId = state.user?.id ?? state.profile.id;
      let resolvedId = `lv-${Date.now()}`;

      if (isSupabaseConfigured && supabase && isUuid(userId)) {
        try {
          const { data } = await supabase
            .from('leaves')
            .insert({
              user_id: userId,
              leave_type: params.leaveType,
              start_date: params.startDate,
              end_date: params.endDate,
              status: 'pending',
              reason: params.reason.trim(),
            })
            .select('id')
            .single();
          if (data && typeof data.id === 'string') {
            resolvedId = data.id;
          }
        } catch {
          notifyNetworkFailure();
        }
      }

      const newLeave: LeaveRequest = {
        id: resolvedId,
        user_id: userId,
        leave_type: params.leaveType,
        start_date: params.startDate,
        end_date: params.endDate,
        status: 'pending',
        reason: params.reason.trim(),
      };
      setState((prev) => ({
        ...prev,
        leaves: [newLeave, ...prev.leaves],
      }));
    },
    [state.profile.id, state.user?.id]
  );

  const cancelLeaveRequest = useCallback(async (leaveId: string) => {
    if (isSupabaseConfigured && supabase && isUuid(leaveId)) {
      try {
        await supabase.from('leaves').delete().eq('id', leaveId);
      } catch {
        notifyNetworkFailure();
      }
    }
    setState((prev) => ({
      ...prev,
      leaves: prev.leaves.filter((l) => l.id !== leaveId),
    }));
  }, []);

  const updateLeaveStatus = useCallback(async (leaveId: string, status: LeaveStatus) => {
    if (isSupabaseConfigured && supabase && isUuid(leaveId)) {
      try {
        await supabase.from('leaves').update({ status }).eq('id', leaveId);
      } catch {
        notifyNetworkFailure();
      }
    }
    setState((prev) => ({
      ...prev,
      leaves: prev.leaves.map((l) => (l.id === leaveId ? { ...l, status } : l)),
    }));
  }, [notifyNetworkFailure]);

  const savePaySlip = useCallback(
    async (slip: Omit<PaySlip, 'id' | 'user_id'>) => {
      const userId = state.user?.id ?? state.profile.id;
      let resolvedId = `ps-${Date.now()}`;

      if (isSupabaseConfigured && supabase && isUuid(userId)) {
        try {
          const generatedAt = slip.generated_at ?? new Date().toISOString();
          const { data } = await supabase
            .from('pay_slips')
            .upsert(
              {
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
              },
              { onConflict: 'user_id,month_year' }
            )
            .select('id')
            .single();
          if (data && typeof data.id === 'string') {
            resolvedId = data.id;
          }
        } catch {
          notifyNetworkFailure();
        }
      }

      setState((prev) => {
        const existingIdx = prev.paySlips.findIndex((p) => p.month_year === slip.month_year);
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
    [state.profile.id, state.user?.id]
  );

  const setNotificationPrefs = useCallback(
    (patch: Partial<NotificationPreferences>) => {
      const userId = state.user?.id ?? state.profile.id;
      setState((prev) => {
        const nextPrefs = {
          ...prev.notificationPrefs,
          ...patch,
        };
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
            .then(() => undefined);
        }
        return {
          ...prev,
          notificationPrefs: nextPrefs,
        };
      });
    },
    [state.profile.id, state.user?.id]
  );

  const changePassword = useCallback(
    async ({ currentPassword, newPassword }: { currentPassword: string; newPassword: string }) => {
      if (newPassword.length < 6) {
        throw new Error('PASSWORD_TOO_SHORT');
      }

      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase.auth.updateUser({ password: newPassword });
        if (error) {
          throw new Error(error.message);
        }
        return;
      }

      const activeEmail = state.user?.email?.toLowerCase();
      if (activeEmail) {
        const account = state.registeredAccounts.find((a) => a.email === activeEmail);
        if (account && account.password && account.password !== currentPassword) {
          throw new Error('WRONG_CURRENT_PASSWORD');
        }
        setState((prev) => ({
          ...prev,
          registeredAccounts: prev.registeredAccounts.map((acc) =>
            acc.email === activeEmail ? { ...acc, password: newPassword } : acc
          ),
        }));
      }
    },
    [state.registeredAccounts, state.user?.email]
  );

  const value = useMemo<AppContextValue>(
    () => ({
      user: state.user,
      authLoading,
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
      paySlips: state.paySlips,
      notificationPrefs: state.notificationPrefs,
      holidayCompensationTarget: state.holidayCompensationTarget,
      completedHolidayAdjustments,
      setHolidayCompensationTarget,
      setNotificationPrefs,
      changePassword,
      isSupabaseReady: isSupabaseConfigured,
      signIn,
      signUp,
      signInWithGoogle,
      requestPasswordReset,
      signOut,
      setLanguage,
      addCustomCompany,
      completeOnboarding,
      updateProfile,
      upsertAttendanceAndOt,
      markQuickAttendance,
      upsertOvertimeOnly,
      markNotificationRead,
      markAllNotificationsRead,
      dismissNotification,
      requestPushPermission,
      submitLeaveRequest,
      cancelLeaveRequest,
      updateLeaveStatus,
      savePaySlip,
    }),
    [
      activeGrade,
      addCustomCompany,
      authLoading,
      cancelLeaveRequest,
      changePassword,
      completedHolidayAdjustments,
      completeOnboarding,
      dismissNotification,
      language,
      markAllNotificationsRead,
      markNotificationRead,
      markQuickAttendance,
      requestPasswordReset,
      requestPushPermission,
      resolvedGrades,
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
      state.leaves,
      state.notificationPrefs,
      state.notifications,
      state.overtime,
      state.paySlips,
      state.profile,
      state.user,
      submitLeaveRequest,
      unreadCount,
      updateLeaveStatus,
      updateProfile,
      upsertAttendanceAndOt,
      upsertOvertimeOnly,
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
