import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import {
  INITIAL_ADS,
  INITIAL_COMPANIES,
  OFFICIAL_2023_GRADES,
  OFFICIAL_HELPLINES,
  createInitialManagedUsers,
  createInitialSeedData,
} from '../data/rmgReference';
import i18nConfig from '../i18n';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type {
  AdPlacement,
  AdPlacementSlot,
  AppNotification,
  AppUser,
  AttendanceRecord,
  AttendanceStatus,
  Company,
  DocumentCategory,
  Helpline,
  LanguagePref,
  LeaveRequest,
  LeaveStatus,
  LeaveType,
  ManagedUserRecord,
  NotificationPreferences,
  NotificationType,
  OvertimeRecord,
  PaySlip,
  UserRole,
  WageGrade,
  WorkerDocument,
  WorkerProfile,
} from '../types/rmg';
import {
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
  documents: WorkerDocument[];
  companies: Company[];
  grades: WageGrade[];
  helplines: Helpline[];
  ads: AdPlacement[];
  managedUsers: ManagedUserRecord[];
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
      title: '2023 Minimum Wage OT Rate Active',
      title_bn: '২০২৩ ন্যূনতম মজুরি ওটি রেট সক্রিয়',
      message: 'Your overtime pay is calculated at (Basic Wage ÷ 208) × 2 per hour under Section 108.',
      message_bn: 'শ্রম আইন ধারা ১০৮ অনুযায়ী আপনার ওভারটাইম (মূল মজুরি ÷ ২০৮) × ২ হিসেবে হিসাব করা হচ্ছে।',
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
      {
        email: 'supervisor.admin@shromikmate.bd',
        password: 'password123',
        role: 'admin',
        hasCompletedProfile: true,
      },
    ],
    profile: seed.profile,
    attendance: seed.attendance,
    overtime: seed.overtime,
    leaves: seed.leaves,
    paySlips: seed.paySlips,
    documents: [],
    companies: INITIAL_COMPANIES,
    grades: OFFICIAL_2023_GRADES,
    helplines: OFFICIAL_HELPLINES,
    ads: INITIAL_ADS,
    managedUsers: createInitialManagedUsers(getTodayIsoDate()),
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

    return {
      ...defaultState,
      ...parsed,
      registeredAccounts: parsed.registeredAccounts?.length
        ? parsed.registeredAccounts
        : defaultState.registeredAccounts,
      documents: Array.isArray(parsed.documents) ? parsed.documents : defaultState.documents,
      companies: parsed.companies?.length ? parsed.companies : defaultState.companies,
      grades: parsed.grades?.length ? parsed.grades : defaultState.grades,
      helplines:
        parsed.helplines && parsed.helplines.length >= OFFICIAL_HELPLINES.length
          ? parsed.helplines
          : defaultState.helplines,
      ads: parsed.ads?.length ? parsed.ads : defaultState.ads,
      managedUsers: parsed.managedUsers?.length
        ? parsed.managedUsers
        : defaultState.managedUsers,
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
  managedUsers: ManagedUserRecord[];
  notifications: AppNotification[];
  unreadCount: number;
  attendance: AttendanceRecord[];
  overtime: OvertimeRecord[];
  leaves: LeaveRequest[];
  paySlips: PaySlip[];
  documents: WorkerDocument[];
  notificationPrefs: NotificationPreferences;
  holidayCompensationTarget: number;
  completedHolidayAdjustments: number;
  setHolidayCompensationTarget: (target: number) => void;
  setNotificationPrefs: (patch: Partial<NotificationPreferences>) => void;
  uploadDocument: (params: { category: DocumentCategory; file: File }) => Promise<WorkerDocument>;
  deleteDocument: (docId: string) => Promise<void>;
  changePassword: (params: { currentPassword: string; newPassword: string }) => Promise<void>;
  toggleUserBan: (userId: string) => Promise<void>;
  deleteManagedUser: (userId: string) => Promise<void>;
  uploadAdImage: (file: File) => Promise<string>;
  createAd: (params: {
    title?: string;
    description?: string;
    image_url: string;
    target_url: string;
    placement: AdPlacementSlot;
    is_active: boolean;
  }) => Promise<AdPlacement>;
  toggleAdActive: (adId: string) => Promise<void>;
  deleteAd: (adId: string) => Promise<void>;
  saveCompany: (params: {
    id?: string;
    name: string;
    branches: string[];
    min_wage_grade: string;
  }) => Promise<Company>;
  deleteCompany: (companyId: string) => Promise<void>;
  saveGrade: (params: {
    id?: string;
    grade_name: string;
    grade_name_bn?: string;
    basic_wage: number;
    house_rent: number;
    medical: number;
    conveyance: number;
    food: number;
    default_ot_rate: number;
  }) => Promise<WageGrade>;
  isSupabaseReady: boolean;
  signIn: (params: {
    email: string;
    password?: string;
    role?: UserRole;
    isQuickDemo?: boolean;
  }) => Promise<{ hasProfile: boolean; role: UserRole }>;
  signUp: (params: { email: string; password: string }) => Promise<void>;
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
  broadcastGlobalNotification: (params: {
    title: string;
    title_bn?: string;
    message: string;
    message_bn?: string;
    type: NotificationType;
  }) => Promise<AppNotification>;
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
  reviewLeaveRequest: (leaveId: string, status: LeaveStatus) => Promise<void>;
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
      if (autostart === 'admin') {
        loaded.user = {
          id: 'admin-local-01',
          email: 'supervisor.admin@shromikmate.bd',
          role: 'admin',
          language_pref: loaded.user?.language_pref ?? 'en',
        };
        loaded.hasCompletedProfile = true;
      } else if (autostart === '1' && !loaded.user) {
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

    const hydrateFromSession = async (uid: string, email: string) => {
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

        const resolvedRole: UserRole = userRow?.role === 'admin' ? 'admin' : 'worker';
        const isAdmin = resolvedRole === 'admin';

        const [
          { data: adData },
          { data: attData },
          { data: otData },
          { data: leaveData },
          { data: slipData },
          { data: notifData },
        ] = await Promise.all([
          isAdmin ? sb.from('ads').select('*') : sb.from('ads').select('*').eq('is_active', true),
          sb.from('attendance').select('*').eq('user_id', uid),
          sb.from('overtime').select('*').eq('user_id', uid),
          sb.from('leaves').select('*').eq('user_id', uid),
          sb.from('pay_slips').select('*').eq('user_id', uid),
          sb
            .from('notifications')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(40),
        ]);

        let remoteUsers: ManagedUserRecord[] | null = null;
        if (isAdmin) {
          const [{ data: uRows }, { data: pRows }, { data: allOtRows }] = await Promise.all([
            sb.from('users').select('id, email, role, is_banned, created_at'),
            sb.from('profiles').select('id, full_name, company_id, branch, grade_id, join_date'),
            sb.from('overtime').select('user_id, hours, date'),
          ]);
          if (uRows && pRows) {
            const profMap = new Map(pRows.map((p: Record<string, unknown>) => [String(p.id), p]));
            const monthPrefix = getCurrentMonthYear();
            const otHoursMap = new Map<string, number>();
            for (const o of allOtRows ?? []) {
              const row = o as { user_id: string; hours: number; date: string };
              if (row.date?.startsWith(monthPrefix)) {
                otHoursMap.set(row.user_id, (otHoursMap.get(row.user_id) ?? 0) + Number(row.hours || 0));
              }
            }
            remoteUsers = uRows.map((u: Record<string, unknown>) => {
              const p = (profMap.get(String(u.id)) ?? {}) as Record<string, unknown>;
              return {
                id: String(u.id),
                email: String(u.email ?? ''),
                role: (u.role === 'admin' ? 'admin' : 'worker') as UserRole,
                is_banned: Boolean(u.is_banned),
                created_at: String(u.created_at ?? getTodayIsoDate()).slice(0, 10),
                full_name: String(p.full_name ?? u.email ?? 'Worker'),
                company_id: (p.company_id as string | null) ?? null,
                branch: String(p.branch ?? ''),
                grade_id: (p.grade_id as string | null) ?? null,
                join_date: String(p.join_date ?? getTodayIsoDate()),
                monthly_ot_hours: Number((otHoursMap.get(String(u.id)) ?? 0).toFixed(1)),
              };
            });
          }
        }

        if (!active) return;
        setState((prev) => {
          const dismissedSet = new Set(prev.dismissedNotificationIds);
          const readGlobalSet = new Set(prev.readGlobalNotificationIds);
          const hydratedNotifs = (notifData ?? [])
            .map(normalizeNotification)
            .filter((n): n is AppNotification => n !== null)
            .filter((n) => !dismissedSet.has(n.id))
            .map((n) => (n.is_global && readGlobalSet.has(n.id) ? { ...n, is_read: true } : n));

          return {
            ...prev,
            user: {
              id: uid,
              email,
              role: resolvedRole,
              language_pref:
                (userRow?.language_pref as LanguagePref) ?? prev.user?.language_pref ?? language,
            },
            hasCompletedProfile: isAdmin ? true : Boolean(existingProfile),
            profile: existingProfile ? (existingProfile as WorkerProfile) : prev.profile,
            companies: compData?.length ? (compData as Company[]) : prev.companies,
            grades: gradeData?.length ? (gradeData as WageGrade[]) : prev.grades,
            helplines: helplineData?.length ? (helplineData as Helpline[]) : prev.helplines,
            ads: adData?.length ? (adData as AdPlacement[]) : prev.ads,
            attendance: attData?.length ? (attData as AttendanceRecord[]) : prev.attendance,
            overtime: otData?.length ? (otData as OvertimeRecord[]) : prev.overtime,
            leaves: leaveData?.length ? (leaveData as LeaveRequest[]) : prev.leaves,
            paySlips: slipData?.length ? (slipData as PaySlip[]) : prev.paySlips,
            notifications: hydratedNotifs.length ? hydratedNotifs : prev.notifications,
            managedUsers: remoteUsers?.length ? remoteUsers : prev.managedUsers,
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
          await hydrateFromSession(sessionUser.id, sessionUser.email ?? '');
        }
      } catch {
        notifyNetworkFailure();
      } finally {
        if (active) {
          setAuthLoading(false);
        }
      }
    };

    bootstrapSession();

    const { data: authSub } = sb.auth.onAuthStateChange(async (event, session) => {
      if (!active) return;
      if (event === 'SIGNED_OUT') {
        setState((prev) => ({ ...prev, user: null }));
        return;
      }
      if (session?.user) {
        await hydrateFromSession(session.user.id, session.user.email ?? '');
      }
    });

    return () => {
      active = false;
      authSub.subscription.unsubscribe();
    };
  }, [notifyNetworkFailure]);

  const activeGrade = useMemo(() => {
    return (
      state.grades.find((g) => g.id === state.profile.grade_id) ??
      state.grades[state.grades.length - 1] ??
      OFFICIAL_2023_GRADES[3]
    );
  }, [state.grades, state.profile.grade_id]);

  const signIn = useCallback(
    async ({
      email,
      password,
      role = 'worker',
      isQuickDemo = false,
    }: {
      email: string;
      password?: string;
      role?: UserRole;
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
        const [{ data: prof }, { data: userRow }] = await Promise.all([
          supabase.from('profiles').select('*').eq('id', uid).maybeSingle(),
          supabase.from('users').select('role, is_banned').eq('id', uid).maybeSingle(),
        ]);
        if (userRow?.is_banned) {
          await supabase.auth.signOut();
          throw new Error('ACCOUNT_BANNED');
        }
        const resolvedRole: UserRole = userRow?.role === 'admin' ? 'admin' : role;
        const hasProfile = resolvedRole === 'admin' ? true : Boolean(prof);
        setState((prev) => ({
          ...prev,
          user: { id: uid, email: cleanEmail, role: resolvedRole, language_pref: language },
          hasCompletedProfile: hasProfile,
          profile: prof ? (prof as WorkerProfile) : prev.profile,
        }));
        return { hasProfile, role: resolvedRole };
      }

      if (!isQuickDemo) {
        const found = state.registeredAccounts.find((a) => a.email === cleanEmail);
        if (!found || found.password !== password) {
          throw new Error('INVALID_CREDENTIALS');
        }
        const dirEntry = state.managedUsers.find((u) => u.email === cleanEmail);
        if (dirEntry?.is_banned) {
          throw new Error('ACCOUNT_BANNED');
        }
        const userId = found.role === 'admin' ? 'admin-local-01' : dirEntry?.id ?? state.profile.id;
        const hasProfile = found.role === 'admin' ? true : found.hasCompletedProfile;
        setState((prev) => ({
          ...prev,
          user: {
            id: userId,
            email: cleanEmail,
            role: found.role,
            language_pref: language,
          },
          hasCompletedProfile: hasProfile,
        }));
        return { hasProfile, role: found.role };
      }

      const userId = role === 'admin' ? 'admin-local-01' : state.profile.id;
      setState((prev) => ({
        ...prev,
        user: {
          id: userId,
          email: cleanEmail,
          role,
          language_pref: language,
        },
        hasCompletedProfile: true,
      }));
      return { hasProfile: true, role };
    },
    [language, state.managedUsers, state.profile.id, state.registeredAccounts]
  );

  const signUp = useCallback(
    async ({ email, password }: { email: string; password: string }) => {
      const cleanEmail = email.trim().toLowerCase();

      if (isSupabaseConfigured && supabase) {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
        });
        if (error) {
          throw new Error(error.message);
        }
        const uid = data.user?.id ?? `worker-${Date.now()}`;
        await supabase.from('users').upsert({
          id: uid,
          email: cleanEmail,
          role: 'worker',
          language_pref: language,
        });
        setState((prev) => ({
          ...prev,
          user: { id: uid, email: cleanEmail, role: 'worker', language_pref: language },
          hasCompletedProfile: false,
        }));
        return;
      }

      const newUserId = `worker-${Date.now()}`;
      const todayIso = getTodayIsoDate();
      setState((prev) => {
        const withoutExisting = prev.registeredAccounts.filter((a) => a.email !== cleanEmail);
        const withoutManaged = prev.managedUsers.filter((u) => u.email !== cleanEmail);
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
          managedUsers: [
            {
              id: newUserId,
              email: cleanEmail,
              role: 'worker',
              is_banned: false,
              created_at: todayIso,
              full_name: cleanEmail.split('@')[0],
              company_id: prev.companies[0]?.id ?? null,
              branch: prev.companies[0]?.branches[0] ?? '',
              grade_id: prev.grades[3]?.id ?? null,
              join_date: todayIso,
              monthly_ot_hours: 0,
            },
            ...withoutManaged,
          ],
          profile: {
            ...prev.profile,
            id: newUserId,
            full_name: '',
            worker_id: '',
            custom_ot_rate: null,
            attendance_bonus: 300,
          },
        };
      });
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
      setState((prev) => ({
        ...prev,
        user: prev.user ? { ...prev.user, language_pref: lang } : prev.user,
      }));
    },
    [i18n]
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
      const selectedGrade =
        state.grades.find((g) => g.id === patch.grade_id) ??
        state.grades.find((g) => g.id === state.profile.grade_id) ??
        OFFICIAL_2023_GRADES[3];

      const nextProfile: WorkerProfile = {
        ...state.profile,
        ...patch,
        id: userId,
        base_salary:
          patch.base_salary ??
          selectedGrade.basic_wage +
            selectedGrade.house_rent +
            selectedGrade.medical +
            selectedGrade.conveyance +
            selectedGrade.food,
      };

      if (isSupabaseConfigured && supabase) {
        try {
          await supabase.from('profiles').upsert(nextProfile);
        } catch {
          notifyNetworkFailure();
        }
      }

      setState((prev) => ({
        ...prev,
        hasCompletedProfile: true,
        profile: nextProfile,
        registeredAccounts: prev.registeredAccounts.map((acc) =>
          acc.email === prev.user?.email ? { ...acc, hasCompletedProfile: true } : acc
        ),
        managedUsers: prev.managedUsers.map((u) =>
          u.id === nextProfile.id || u.email === prev.user?.email
            ? {
                ...u,
                full_name: nextProfile.full_name || u.full_name,
                company_id: nextProfile.company_id,
                branch: nextProfile.branch,
                grade_id: nextProfile.grade_id,
                join_date: nextProfile.join_date,
              }
            : u
        ),
      }));
    },
    [state.grades, state.profile, state.user?.id]
  );

  const updateProfile = useCallback(
    async (patch: Partial<WorkerProfile>) => {
      let nextProfileSnapshot: WorkerProfile | null = null;
      setState((prev) => {
        const nextGrade = patch.grade_id
          ? prev.grades.find((g) => g.id === patch.grade_id)
          : prev.grades.find((g) => g.id === prev.profile.grade_id);
        const computedBase = nextGrade
          ? nextGrade.basic_wage +
            nextGrade.house_rent +
            nextGrade.medical +
            nextGrade.conveyance +
            nextGrade.food
          : prev.profile.base_salary;

        nextProfileSnapshot = {
          ...prev.profile,
          ...patch,
          base_salary: patch.base_salary ?? computedBase,
        };

        return {
          ...prev,
          profile: nextProfileSnapshot,
        };
      });

      if (isSupabaseConfigured && supabase && nextProfileSnapshot) {
        try {
          const prof = nextProfileSnapshot as WorkerProfile;
          await supabase.from('profiles').upsert({
            id: prof.id,
            full_name: prof.full_name,
            company_id: prof.company_id,
            branch: prof.branch,
            worker_id: prof.worker_id,
            join_date: prof.join_date,
            grade_id: prof.grade_id,
            base_salary: prof.base_salary,
            custom_ot_rate: prof.custom_ot_rate,
            attendance_bonus: prof.attendance_bonus,
            target_bonus: prof.target_bonus,
            festival_bonus: prof.festival_bonus,
          });
        } catch {
          notifyNetworkFailure();
        }
      }
    },
    []
  );

  const markQuickAttendance = useCallback(
    async (params: {
      date: string;
      status: AttendanceStatus;
      isHolidayAdjustment?: boolean;
    }) => {
      const userId = state.user?.id ?? state.profile.id;
      const isHolidayAdj = Boolean(params.isHolidayAdjustment);

      if (isSupabaseConfigured && supabase) {
        try {
          await supabase.from('attendance').upsert(
            {
              user_id: userId,
              date: params.date,
              status: params.status,
              note: '',
              is_holiday_adjustment: isHolidayAdj,
            },
            { onConflict: 'user_id,date' }
          );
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
      const hourlyRate = calculateHourlyOtRate(activeGrade.basic_wage, state.profile.custom_ot_rate);
      const effectiveHours = Math.max(0, params.hours);
      const otCalc = calculateDailyOtAmount({
        hours: effectiveHours,
        hourlyOtRate: hourlyRate,
        snackBill: params.snackBill,
        nightBill: params.nightBill,
      });

      if (isSupabaseConfigured && supabase) {
        try {
          if (effectiveHours > 0 || params.snackBill || params.nightBill) {
            await supabase.from('overtime').upsert(
              {
                user_id: userId,
                date: params.date,
                hours: effectiveHours,
                snack_bill: params.snackBill,
                night_bill: params.nightBill,
                calculated_amount: otCalc.total,
              },
              { onConflict: 'user_id,date' }
            );
          } else {
            await supabase.from('overtime').delete().eq('user_id', userId).eq('date', params.date);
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
      if (isSupabaseConfigured && supabase && target && !target.is_global && prev.user?.id) {
        supabase
          .from('notifications')
          .update({ is_read: true })
          .eq('id', id)
          .eq('user_id', prev.user.id)
          .then(() => undefined);
      }
      const nextReadGlobals =
        target?.is_global && !prev.readGlobalNotificationIds.includes(id)
          ? [...prev.readGlobalNotificationIds, id]
          : prev.readGlobalNotificationIds;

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
      if (isSupabaseConfigured && supabase && prev.user?.id) {
        supabase
          .from('notifications')
          .update({ is_read: true })
          .eq('user_id', prev.user.id)
          .eq('is_read', false)
          .then(() => undefined);
      }
      const globalIds = prev.notifications.filter((n) => n.is_global).map((n) => n.id);
      const mergedGlobals = Array.from(
        new Set([...prev.readGlobalNotificationIds, ...globalIds])
      );
      return {
        ...prev,
        readGlobalNotificationIds: mergedGlobals,
        notifications: prev.notifications.map((n) => ({ ...n, is_read: true })),
      };
    });
  }, []);

  const dismissNotification = useCallback(async (id: string) => {
    const target = state.notifications.find((n) => n.id === id);
    if (isSupabaseConfigured && supabase && state.user?.id) {
      try {
        if (target?.is_global && state.user.role === 'admin') {
          await supabase.from('notifications').delete().eq('id', id);
        } else if (!target?.is_global) {
          await supabase
            .from('notifications')
            .delete()
            .eq('id', id)
            .eq('user_id', state.user.id);
        }
      } catch {
        notifyNetworkFailure();
      }
    }

    setState((prev) => ({
      ...prev,
      dismissedNotificationIds: prev.dismissedNotificationIds.includes(id)
        ? prev.dismissedNotificationIds
        : [...prev.dismissedNotificationIds, id],
      notifications: prev.notifications.filter((n) => n.id !== id),
    }));
  }, [notifyNetworkFailure, state.notifications, state.user?.id, state.user?.role]);

  const broadcastGlobalNotification = useCallback(
    async (params: {
      title: string;
      title_bn?: string;
      message: string;
      message_bn?: string;
      type: NotificationType;
    }): Promise<AppNotification> => {
      const cleanTitle = params.title.trim();
      const cleanMessage = params.message.trim();
      const createdAt = new Date().toISOString();
      let resolvedId = `notif-global-${Date.now()}`;

      if (isSupabaseConfigured && supabase) {
        try {
          const { data } = await supabase
            .from('notifications')
            .insert({
              user_id: null,
              title: cleanTitle,
              title_bn: params.title_bn?.trim() || cleanTitle,
              message: cleanMessage,
              message_bn: params.message_bn?.trim() || cleanMessage,
              type: params.type,
              is_read: false,
              is_global: true,
            })
            .select('id, created_at')
            .single();
          if (data && typeof data.id === 'string') {
            resolvedId = data.id;
          }
        } catch {
          notifyNetworkFailure();
        }
      }

      const record: AppNotification = {
        id: resolvedId,
        user_id: null,
        title: cleanTitle,
        title_bn: params.title_bn?.trim() || cleanTitle,
        message: cleanMessage,
        message_bn: params.message_bn?.trim() || cleanMessage,
        type: params.type,
        is_read: false,
        is_global: true,
        created_at: createdAt,
      };

      setState((prev) => ({
        ...prev,
        notifications: [record, ...prev.notifications],
      }));

      return record;
    },
    [notifyNetworkFailure]
  );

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
    if (!state.user || !state.hasCompletedProfile || state.user.role === 'admin') return;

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
      const hourlyRate = calculateHourlyOtRate(activeGrade.basic_wage, state.profile.custom_ot_rate);
      const effectiveHours = params.status === 'absent' ? 0 : Math.max(0, params.otHours);
      const effectiveSnack = params.status === 'absent' ? false : params.snackBill;
      const effectiveNight = params.status === 'absent' ? false : params.nightBill;
      const otCalc = calculateDailyOtAmount({
        hours: effectiveHours,
        hourlyOtRate: hourlyRate,
        snackBill: effectiveSnack,
        nightBill: effectiveNight,
      });

      if (isSupabaseConfigured && supabase) {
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

  const setHolidayCompensationTarget = useCallback((target: number) => {
    const safeTarget = Math.max(0, Math.min(30, Math.round(Number(target) || 0)));
    setState((prev) => ({
      ...prev,
      holidayCompensationTarget: safeTarget,
    }));
  }, []);

  const submitLeaveRequest = useCallback(
    async (params: { leaveType: LeaveType; startDate: string; endDate: string; reason: string }) => {
      const userId = state.user?.id ?? state.profile.id;
      let resolvedId = `lv-${Date.now()}`;

      if (isSupabaseConfigured && supabase) {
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
    if (isSupabaseConfigured && supabase) {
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

  const reviewLeaveRequest = useCallback(async (leaveId: string, status: LeaveStatus) => {
    if (isSupabaseConfigured && supabase) {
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
  }, []);

  const savePaySlip = useCallback(
    async (slip: Omit<PaySlip, 'id' | 'user_id'>) => {
      const userId = state.user?.id ?? state.profile.id;
      let resolvedId = `ps-${Date.now()}`;

      if (isSupabaseConfigured && supabase) {
        try {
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
                deductions: slip.deductions,
                net_salary: slip.net_salary,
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

  const setNotificationPrefs = useCallback((patch: Partial<NotificationPreferences>) => {
    setState((prev) => ({
      ...prev,
      notificationPrefs: {
        ...prev.notificationPrefs,
        ...patch,
      },
    }));
  }, []);

  const uploadDocument = useCallback(
    async ({
      category,
      file,
    }: {
      category: DocumentCategory;
      file: File;
    }): Promise<WorkerDocument> => {
      const userId = state.user?.id ?? state.profile.id;
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const storagePath = `${userId}/${category}/${Date.now()}-${safeName}`;

      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = () => reject(new Error('FILE_READ_FAILED'));
        reader.readAsDataURL(file);
      });

      let publicPreviewUrl = dataUrl;
      let persistedStoragePath: string | undefined;

      if (isSupabaseConfigured && supabase) {
        try {
          const { error: uploadErr } = await supabase.storage
            .from('worker-documents')
            .upload(storagePath, file, { upsert: true });
          if (!uploadErr) {
            persistedStoragePath = storagePath;
            const { data: urlData } = supabase.storage
              .from('worker-documents')
              .getPublicUrl(storagePath);
            if (urlData?.publicUrl) {
              publicPreviewUrl = urlData.publicUrl;
            }
          }
        } catch {
          notifyNetworkFailure();
        }
      }

      const newDoc: WorkerDocument = {
        id: `doc-${Date.now()}`,
        user_id: userId,
        category,
        file_name: file.name,
        file_type: file.type || 'application/octet-stream',
        file_size: file.size,
        preview_url: publicPreviewUrl,
        storage_path: persistedStoragePath,
        uploaded_at: new Date().toISOString(),
      };

      setState((prev) => ({
        ...prev,
        documents: [newDoc, ...prev.documents],
      }));

      return newDoc;
    },
    [state.profile.id, state.user?.id]
  );

  const deleteDocument = useCallback(
    async (docId: string) => {
      const target = state.documents.find((d) => d.id === docId);
      if (isSupabaseConfigured && supabase && target?.storage_path) {
        try {
          await supabase.storage.from('worker-documents').remove([target.storage_path]);
        } catch {
          notifyNetworkFailure();
        }
      }
      setState((prev) => ({
        ...prev,
        documents: prev.documents.filter((d) => d.id !== docId),
      }));
    },
    [state.documents]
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

  const toggleUserBan = useCallback(
    async (userId: string) => {
      const target = state.managedUsers.find((u) => u.id === userId);
      const nextBanned = !target?.is_banned;
      if (isSupabaseConfigured && supabase) {
        try {
          await supabase.from('users').update({ is_banned: nextBanned }).eq('id', userId);
        } catch {
          notifyNetworkFailure();
        }
      }
      setState((prev) => ({
        ...prev,
        managedUsers: prev.managedUsers.map((u) =>
          u.id === userId ? { ...u, is_banned: nextBanned } : u
        ),
      }));
    },
    [state.managedUsers]
  );

  const deleteManagedUser = useCallback(async (userId: string) => {
    const targetEmail = state.managedUsers.find((u) => u.id === userId)?.email;
    if (isSupabaseConfigured && supabase) {
      try {
        await supabase.from('users').delete().eq('id', userId);
      } catch {
        notifyNetworkFailure();
      }
    }
    setState((prev) => ({
      ...prev,
      managedUsers: prev.managedUsers.filter((u) => u.id !== userId),
      registeredAccounts: targetEmail
        ? prev.registeredAccounts.filter((a) => a.email !== targetEmail)
        : prev.registeredAccounts,
    }));
  }, [state.managedUsers]);

  const uploadAdImage = useCallback(async (file: File): Promise<string> => {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(new Error('AD_IMAGE_READ_FAILED'));
      reader.readAsDataURL(file);
    });

    if (isSupabaseConfigured && supabase) {
      try {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const path = `banners/${Date.now()}-${safeName}`;
        const { error } = await supabase.storage.from('ads').upload(path, file, { upsert: true });
        if (!error) {
          const { data } = supabase.storage.from('ads').getPublicUrl(path);
          if (data?.publicUrl) return data.publicUrl;
        }
      } catch {
        notifyNetworkFailure();
      }
    }
    return dataUrl;
  }, []);

  const createAd = useCallback(
    async (params: {
      title?: string;
      description?: string;
      image_url: string;
      target_url: string;
      placement: AdPlacementSlot;
      is_active: boolean;
    }): Promise<AdPlacement> => {
      let resolvedId = `ad-${Date.now()}`;
      if (isSupabaseConfigured && supabase) {
        try {
          const { data } = await supabase
            .from('ads')
            .insert({
              title: params.title?.trim() ?? '',
              description: params.description?.trim() ?? '',
              image_url: params.image_url,
              target_url: params.target_url.trim() || '/info',
              placement: params.placement,
              is_active: params.is_active,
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

      const newAd: AdPlacement = {
        id: resolvedId,
        title: params.title?.trim() || 'Partner Announcement',
        description: params.description?.trim() || '',
        image_url: params.image_url,
        target_url: params.target_url.trim() || '/info',
        placement: params.placement,
        is_active: params.is_active,
      };

      setState((prev) => ({
        ...prev,
        ads: [newAd, ...prev.ads],
      }));
      return newAd;
    },
    []
  );

  const toggleAdActive = useCallback(
    async (adId: string) => {
      const target = state.ads.find((a) => a.id === adId);
      const nextActive = !target?.is_active;
      if (isSupabaseConfigured && supabase) {
        try {
          await supabase.from('ads').update({ is_active: nextActive }).eq('id', adId);
        } catch {
          notifyNetworkFailure();
        }
      }
      setState((prev) => ({
        ...prev,
        ads: prev.ads.map((a) => (a.id === adId ? { ...a, is_active: nextActive } : a)),
      }));
    },
    [state.ads]
  );

  const deleteAd = useCallback(async (adId: string) => {
    if (isSupabaseConfigured && supabase) {
      try {
        await supabase.from('ads').delete().eq('id', adId);
      } catch {
        notifyNetworkFailure();
      }
    }
    setState((prev) => ({
      ...prev,
      ads: prev.ads.filter((a) => a.id !== adId),
    }));
  }, []);

  const saveCompany = useCallback(
    async (params: {
      id?: string;
      name: string;
      branches: string[];
      min_wage_grade: string;
    }): Promise<Company> => {
      const cleanBranches = params.branches.map((b) => b.trim()).filter(Boolean);
      const resolvedBranches = cleanBranches.length ? cleanBranches : ['Main Unit'];
      const isEdit = Boolean(params.id);
      let resolvedId = params.id ?? `comp-${Date.now()}`;

      if (isSupabaseConfigured && supabase) {
        try {
          if (isEdit) {
            await supabase
              .from('companies')
              .update({
                name: params.name.trim(),
                branches: resolvedBranches,
                min_wage_grade: params.min_wage_grade.trim() || 'Grade 4',
              })
              .eq('id', resolvedId);
          } else {
            const { data } = await supabase
              .from('companies')
              .insert({
                name: params.name.trim(),
                branches: resolvedBranches,
                min_wage_grade: params.min_wage_grade.trim() || 'Grade 4',
              })
              .select('id')
              .single();
            if (data && typeof data.id === 'string') {
              resolvedId = data.id;
            }
          }
        } catch {
          notifyNetworkFailure();
        }
      }

      const record: Company = {
        id: resolvedId,
        name: params.name.trim(),
        branches: resolvedBranches,
        min_wage_grade: params.min_wage_grade.trim() || 'Grade 4',
      };

      setState((prev) => ({
        ...prev,
        companies: isEdit
          ? prev.companies.map((c) => (c.id === resolvedId ? record : c))
          : [...prev.companies, record],
      }));
      return record;
    },
    []
  );

  const deleteCompany = useCallback(async (companyId: string) => {
    if (isSupabaseConfigured && supabase) {
      try {
        await supabase.from('companies').delete().eq('id', companyId);
      } catch {
        notifyNetworkFailure();
      }
    }
    setState((prev) => ({
      ...prev,
      companies: prev.companies.filter((c) => c.id !== companyId),
    }));
  }, []);

  const saveGrade = useCallback(
    async (params: {
      id?: string;
      grade_name: string;
      grade_name_bn?: string;
      basic_wage: number;
      house_rent: number;
      medical: number;
      conveyance: number;
      food: number;
      default_ot_rate: number;
    }): Promise<WageGrade> => {
      const isEdit = Boolean(params.id);
      let resolvedId = params.id ?? `grade-${Date.now()}`;

      if (isSupabaseConfigured && supabase) {
        try {
          if (isEdit) {
            await supabase
              .from('grades')
              .update({
                grade_name: params.grade_name.trim(),
                basic_wage: params.basic_wage,
                house_rent: params.house_rent,
                medical: params.medical,
                conveyance: params.conveyance,
                food: params.food,
              })
              .eq('id', resolvedId);
          } else {
            const { data } = await supabase
              .from('grades')
              .insert({
                grade_name: params.grade_name.trim(),
                basic_wage: params.basic_wage,
                house_rent: params.house_rent,
                medical: params.medical,
                conveyance: params.conveyance,
                food: params.food,
              })
              .select('id')
              .single();
            if (data && typeof data.id === 'string') {
              resolvedId = data.id;
            }
          }
        } catch {
          notifyNetworkFailure();
        }
      }

      const record: WageGrade = {
        id: resolvedId,
        grade_name: params.grade_name.trim(),
        grade_name_bn: params.grade_name_bn?.trim() || params.grade_name.trim(),
        basic_wage: params.basic_wage,
        house_rent: params.house_rent,
        medical: params.medical,
        conveyance: params.conveyance,
        food: params.food,
        default_ot_rate: params.default_ot_rate,
      };

      setState((prev) => ({
        ...prev,
        grades: isEdit
          ? prev.grades.map((g) => (g.id === resolvedId ? record : g))
          : [...prev.grades, record],
      }));
      return record;
    },
    []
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
      grades: state.grades,
      companies: state.companies,
      helplines: state.helplines,
      ads: state.ads,
      managedUsers: state.managedUsers,
      notifications: state.notifications,
      unreadCount,
      attendance: state.attendance,
      overtime: state.overtime,
      leaves: state.leaves,
      paySlips: state.paySlips,
      documents: state.documents,
      notificationPrefs: state.notificationPrefs,
      holidayCompensationTarget: state.holidayCompensationTarget,
      completedHolidayAdjustments,
      setHolidayCompensationTarget,
      setNotificationPrefs,
      uploadDocument,
      deleteDocument,
      changePassword,
      toggleUserBan,
      deleteManagedUser,
      uploadAdImage,
      createAd,
      toggleAdActive,
      deleteAd,
      saveCompany,
      deleteCompany,
      saveGrade,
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
      broadcastGlobalNotification,
      requestPushPermission,
      submitLeaveRequest,
      cancelLeaveRequest,
      reviewLeaveRequest,
      savePaySlip,
    }),
    [
      activeGrade,
      addCustomCompany,
      authLoading,
      broadcastGlobalNotification,
      cancelLeaveRequest,
      changePassword,
      completedHolidayAdjustments,
      completeOnboarding,
      createAd,
      deleteAd,
      deleteCompany,
      deleteDocument,
      deleteManagedUser,
      dismissNotification,
      language,
      markAllNotificationsRead,
      markNotificationRead,
      markQuickAttendance,
      requestPasswordReset,
      requestPushPermission,
      reviewLeaveRequest,
      saveCompany,
      saveGrade,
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
      state.documents,
      state.grades,
      state.hasCompletedProfile,
      state.helplines,
      state.holidayCompensationTarget,
      state.leaves,
      state.managedUsers,
      state.notificationPrefs,
      state.notifications,
      state.overtime,
      state.paySlips,
      state.profile,
      state.user,
      submitLeaveRequest,
      toggleAdActive,
      toggleUserBan,
      unreadCount,
      updateProfile,
      uploadAdImage,
      uploadDocument,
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
