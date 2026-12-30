import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  AlertCircle,
  Bell,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronRight,
  Cloud,
  Download,
  Droplets,
  Eye,
  EyeOff,
  HardDrive,
  KeyRound,
  LogIn,
  LogOut,
  Mail,
  Pencil,
  Scale,
  ShieldCheck,
  Smartphone,
  Trash2,
  TrendingUp,
  UserPlus,
  UserRound,
  XCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { ActionLoadingContent } from '../components/ActionLoadingContent';
import { BottomSheet } from '../components/BottomSheet';
import { DigitalIdCard } from '../components/DigitalIdCard';
import { FemaleIcon, GenderSelector, MaleIcon } from '../components/GenderSelector';
import { InfoHintButton } from '../components/InfoHintButton';
import { ModernSelect, type ModernSelectOption } from '../components/ModernSelect';
import { PasswordStrengthMeter } from '../components/PasswordStrengthMeter';
import { SmartDateInput } from '../components/SmartDateInput';
import { WorkplaceSettingsSection } from '../components/WorkplaceSettingsSection';
import { useApp } from '../context/AppContext';
import { useOverlayHistory } from '../context/OverlayHistoryContext';
import {
  BLOOD_GROUPS,
  RMG_DESIGNATIONS,
  WAGE_SCHEDULES_METADATA,
  buildContractualEmployeeGrade,
  buildCustomWageGrade,
  createCustomGradeId,
  extractCustomGradeName,
  getDefaultDesignationIdForGrade,
  getDesignationsForCategory,
  isCustomGradeId,
  resolveDesignationLabel,
} from '../data/rmgReference';
import type { EmploymentCategory, Gender, WageScheduleId } from '../types/rmg';
import {
  DEFAULT_NIGHT_BILL_BDT,
  DEFAULT_SNACK_BILL_BDT,
  calculateGrossFromGrade,
  calculateHourlyOtRate,
} from '../utils/calculations';
import {
  formatCurrencyBDT,
  formatDateLocalized,
  formatNumberLocalized,
  formatServiceTenure,
  getTodayIsoDate,
  toBengaliDigits,
} from '../utils/dateHelpers';
import {
  buildAccountBackupPayload,
  formatBackupFilename,
} from '../utils/accountSecurityHelpers';
import {
  getPasswordMatchState,
  isValidEmailAddress,
} from '../utils/passwordStrength';
import { getWageGradeRankTheme } from '../utils/wageGradeRank';
import {
  getCategoryGradesForSchedule,
  getOrderedScheduleOptions,
  getScheduleMetadataForCategory,
  isEmployeeContractWithoutVerifiedGrade,
  planEmploymentCategorySwitch,
  planScheduleSwitch,
} from '../utils/wageExperienceHelpers';
import {
  DEFAULT_LEGAL_WAGE_SCHEDULE_ID,
  isDraftWageScheduleId,
  normalizeEmploymentCategory,
  normalizeWageScheduleId,
} from '../utils/wageScheduleResolver';
import {
  type JobProfileValidationErrors,
  type PersonalProfileValidationErrors,
  getEarliestHistoricalDate,
  validateJobProfileInput,
  validatePersonalProfileInput,
} from '../utils/profileValidation';
import {
  signOutOtherDevices,
  submitAccountDeletionRequest,
} from '../services/accountSecurityService';
import {
  getWebPushState,
  subscribeToWebPush,
  unsubscribeFromWebPush,
  type WebPushState,
} from '../utils/webPushManager';
import {
  getMonthStartIso,
  getNextMonthStartIso,
  hasExplicitCompensationSnapshot,
  hasJobEditCompChanged,
  mergeDirtyCompFieldsOntoTarget,
  resolveCompensationForDate,
  resolveJobEditCompensationDefaults,
} from '../utils/workplaceSettingsResolver';
import {
  APP_BADGE_TONES,
  getAppBadgeClass,
  getScheduleBadgeTone,
} from '../utils/badgeStyles';



const OptionalBadge: React.FC<{ label: string }> = ({ label }) => (
  <span className="inline-flex items-center rounded-badge-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-1 py-[1px] text-[9px] font-semibold text-[var(--text-muted)] leading-none shrink-0">
    {label}
  </span>
);

const FilledCheckBadge: React.FC<{ positionClass?: string }> = ({
  positionClass = 'top-1/2 -translate-y-1/2 right-2.5',
}) => (
  <span
    className={`pointer-events-none absolute ${positionClass} flex h-4 w-4 items-center justify-center rounded-full bg-[#75E900] dark:bg-[#B8FF35] text-[#0C0E12]`}
    aria-hidden="true"
  >
    <Check className="h-2.5 w-2.5 stroke-[3]" />
  </span>
);

const ProfileSkeleton: React.FC = () => (
  <div className="space-y-4 animate-pulse" aria-hidden="true">
    <div className="h-56 rounded-card bg-[var(--bg-surface-2)]" />
    <div className="h-44 rounded-card bg-[var(--bg-surface-2)]" />
    <div className="h-52 rounded-card bg-[var(--bg-surface-2)]" />
  </div>
);

export const ProfilePage: React.FC = () => {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const overlayHistory = useOverlayHistory();
  const {
    user,
    isDemoAccount,
    isSupabaseReady,
    hasAccountPassword,
    language,
    profile,
    activeGrade,
    companies,
    attendance,
    overtime,
    leaves,
    paySlips,
    festivalCompensationInputs,
    festivalCompensationLoadStatus,
    backupCategoryLoadStatus,
    holidayEvents,
    leaveRules,
    leaveAdjustments,
    leavePolicy,
    workplaceSettingsVersions,
    holidayCompensationTarget,
    notificationPrefs,
    setNotificationPrefs,
    requestPushPermission,
    addCustomCompany,
    addCompanyBranch,
    updateProfile,
    deleteWorkplaceSettingsVersion,
    changeEmail,
    changePassword,
    requestPasswordReset,
    signOut,
  } = useApp();

  const [personalEditOpen, setPersonalEditOpen] = useState(false);
  const [jobEditOpen, setJobEditOpen] = useState(false);
  const [emailSheetOpen, setEmailSheetOpen] = useState(false);
  const [passwordSheetOpen, setPasswordSheetOpen] = useState(false);
  const [remindersSheetOpen, setRemindersSheetOpen] = useState(false);
  const [logoutSheetOpen, setLogoutSheetOpen] = useState(false);
  const [securityHighlighted, setSecurityHighlighted] = useState(false);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);

  // Account & Security forms state
  const [newEmail, setNewEmail] = useState('');
  const [confirmNewEmail, setConfirmNewEmail] = useState('');
  const [emailCurrentPassword, setEmailCurrentPassword] = useState('');
  const [showEmailPassword, setShowEmailPassword] = useState(false);
  const [isUpdatingEmail, setIsUpdatingEmail] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [isSendingReset, setIsSendingReset] = useState(false);
  const [revokingSessions, setRevokingSessions] = useState(false);
  const [deleteSheetOpen, setDeleteSheetOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteReason, setDeleteReason] = useState('');
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [webPushState, setWebPushState] = useState<WebPushState>({
    status: 'unsupported',
    permission: 'unsupported',
    syncedToCloud: false,
  });
  const [pushBusy, setPushBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void getWebPushState().then((st) => {
      if (active) setWebPushState(st);
    });
    return () => {
      active = false;
    };
  }, [remindersSheetOpen]);

  const securitySectionRef = useRef<HTMLElement | null>(null);
  const newEmailInputRef = useRef<HTMLInputElement | null>(null);
  const confirmEmailInputRef = useRef<HTMLInputElement | null>(null);
  const emailPassInputRef = useRef<HTMLInputElement | null>(null);
  const currPassInputRef = useRef<HTMLInputElement | null>(null);
  const newPassInputRef = useRef<HTMLInputElement | null>(null);
  const confirmNewPassInputRef = useRef<HTMLInputElement | null>(null);

  // Personal Details form state
  const [fullName, setFullName] = useState(profile.full_name);
  const [gender, setGender] = useState<Gender | ''>(profile.gender ?? '');
  const [bloodGroup, setBloodGroup] = useState<string>(profile.blood_group ?? '');
  const [height, setHeight] = useState(profile.height ?? '');
  const [weight, setWeight] = useState(profile.weight != null ? String(profile.weight) : '');
  const [address, setAddress] = useState(profile.address ?? '');
  const [emergencyName, setEmergencyName] = useState(profile.emergency_contact_name ?? '');
  const [emergencyPhone, setEmergencyPhone] = useState(profile.emergency_contact_phone ?? '');

  // Job Details form state
  const [workerId, setWorkerId] = useState(profile.worker_id);
  const [joinDate, setJoinDate] = useState(profile.join_date);
  const [companyId, setCompanyId] = useState(profile.company_id ?? '');
  const [branch, setBranch] = useState(profile.branch);
  const [wageScheduleId, setWageScheduleId] = useState<WageScheduleId>(
    () => normalizeWageScheduleId(profile.wage_schedule_id) ?? DEFAULT_LEGAL_WAGE_SCHEDULE_ID
  );
  const [employmentCategory, setEmploymentCategory] = useState<EmploymentCategory>(
    () => normalizeEmploymentCategory(profile.employment_category)
  );
  const [gradeId, setGradeId] = useState(profile.grade_id ?? activeGrade.id);
  const [gradeNeedsSelection, setGradeNeedsSelection] = useState(false);
  const [customAddedGrades, setCustomAddedGrades] = useState<string[]>(() =>
    isCustomGradeId(profile.grade_id) && profile.grade_id ? [profile.grade_id] : []
  );
  const [designationChoice, setDesignationChoice] = useState<string>(
    () => profile.designation?.trim() || getDefaultDesignationIdForGrade(profile.grade_id)
  );
  const [customAddedDesignations, setCustomAddedDesignations] = useState<string[]>(() => {
    const raw = profile.designation?.trim() ?? '';
    return raw && !RMG_DESIGNATIONS.some((d) => d.id === raw) ? [raw] : [];
  });
  const [baseSalary, setBaseSalary] = useState(String(profile.base_salary));
  const [contractBasicWage, setContractBasicWage] = useState(
    profile.contract_basic_wage != null && profile.contract_basic_wage > 0
      ? String(profile.contract_basic_wage)
      : ''
  );
  const [customOtRate, setCustomOtRate] = useState(
    profile.custom_ot_rate != null ? String(profile.custom_ot_rate) : ''
  );
  const [dearnessAllowance, setDearnessAllowance] = useState(
    String(profile.dearness_allowance ?? 0)
  );
  const [snackBillRate, setSnackBillRate] = useState(
    String(profile.snack_bill_rate ?? DEFAULT_SNACK_BILL_BDT)
  );
  const [nightBillRate, setNightBillRate] = useState(
    String(profile.night_bill_rate ?? DEFAULT_NIGHT_BILL_BDT)
  );
  const [targetBonus, setTargetBonus] = useState(String(profile.target_bonus));
  const [attendanceBonus, setAttendanceBonus] = useState(String(profile.attendance_bonus));
  const [festivalBonus, setFestivalBonus] = useState(
    profile.festival_bonus > 0 ? String(profile.festival_bonus) : ''
  );
  const [compEffectiveScope, setCompEffectiveScope] = useState<'current_month' | 'next_month' | 'custom'>('next_month');
  const [confirmCurrentMonthRecalc, setConfirmCurrentMonthRecalc] = useState(false);
  const [compEffectiveFrom, setCompEffectiveFrom] = useState<string>(() =>
    getNextMonthStartIso(getTodayIsoDate())
  );
  const [showCustomEffectiveDate, setShowCustomEffectiveDate] = useState(false);
  const dirtyCompFieldsRef = useRef<Set<string>>(new Set());
  const otManuallyEditedRef = useRef(false);
  const [dirtyCompVersion, setDirtyCompVersion] = useState(0);
  const [personalErrors, setPersonalErrors] = useState<PersonalProfileValidationErrors>({});
  const [jobErrors, setJobErrors] = useState<JobProfileValidationErrors>({});
  const [categorySwitchedNotice, setCategorySwitchedNotice] = useState<
    'none' | 'requires_selection' | 'unverified_staff'
  >('none');
  const [isSavingPersonal, setIsSavingPersonal] = useState(false);
  const [isSavingJob, setIsSavingJob] = useState(false);

  const selectedCompany = useMemo(
    () =>
      companies.find((c) => c.id === profile.company_id) ??
      (profile.custom_company_name
        ? {
            id: profile.company_id ?? 'custom-company',
            name: profile.custom_company_name,
            branches: profile.branch ? [profile.branch] : [],
            min_wage_grade: 'Grade 4',
          }
        : companies[0]),
    [companies, profile.branch, profile.company_id, profile.custom_company_name]
  );

  const formCompany = useMemo(
    () => companies.find((c) => c.id === companyId) ?? null,
    [companies, companyId]
  );

  const formGrades = useMemo(
    () => getCategoryGradesForSchedule(employmentCategory, wageScheduleId),
    [employmentCategory, wageScheduleId]
  );

  const profileCategory = normalizeEmploymentCategory(profile.employment_category);
  const activeScheduleId =
    normalizeWageScheduleId(profile.wage_schedule_id) ?? DEFAULT_LEGAL_WAGE_SCHEDULE_ID;
  const activeScheduleMeta = WAGE_SCHEDULES_METADATA[activeScheduleId];
  const activeCategoryScheduleMeta = useMemo(
    () => getScheduleMetadataForCategory(profileCategory, activeScheduleId),
    [activeScheduleId, profileCategory]
  );
  const formCategoryScheduleMeta = useMemo(
    () => getScheduleMetadataForCategory(employmentCategory, wageScheduleId),
    [employmentCategory, wageScheduleId]
  );

  const profileGradeIsUnverifiedContract = isEmployeeContractWithoutVerifiedGrade(
    profileCategory,
    profile.grade_id,
    activeScheduleId
  );
  const formIsUnverifiedEmployeeContract = useMemo(
    () => isEmployeeContractWithoutVerifiedGrade(employmentCategory, gradeId, wageScheduleId),
    [employmentCategory, gradeId, wageScheduleId]
  );
  const chosenPresetGrade = useMemo(
    () =>
      !formIsUnverifiedEmployeeContract && !isCustomGradeId(gradeId)
        ? formGrades.find((g) => g.id === gradeId) ?? null
        : null,
    [formGrades, formIsUnverifiedEmployeeContract, gradeId]
  );
  const chosenPresetDefaultGross = useMemo(
    () => (chosenPresetGrade ? calculateGrossFromGrade(chosenPresetGrade) : null),
    [chosenPresetGrade]
  );
  const chosenPresetDefaultOt = useMemo(
    () =>
      chosenPresetGrade
        ? calculateHourlyOtRate(
            chosenPresetGrade.basic_wage,
            null,
            Number(dearnessAllowance) || 0
          )
        : null,
    [chosenPresetGrade, dearnessAllowance]
  );
  const isCompOverridingPresetDefault = useMemo(() => {
    if (!chosenPresetGrade || chosenPresetDefaultGross === null) return false;
    const baseNum = Number(baseSalary.trim());
    const baseChanged =
      baseSalary.trim() !== '' &&
      Number.isFinite(baseNum) &&
      Math.abs(baseNum - chosenPresetDefaultGross) > 0.01;
    const otCustomSet = customOtRate.trim() !== '' && Number(customOtRate.trim()) > 0;
    return baseChanged || otCustomSet;
  }, [baseSalary, chosenPresetDefaultGross, chosenPresetGrade, customOtRate]);
  const profileHasContractBasic =
    typeof profile.contract_basic_wage === 'number' &&
    Number.isFinite(profile.contract_basic_wage) &&
    profile.contract_basic_wage > 0;
  const profileContractBasicMissing = profileGradeIsUnverifiedContract && !profileHasContractBasic;
  const profileOtNeedsContractInfo =
    profileGradeIsUnverifiedContract &&
    !(typeof profile.custom_ot_rate === 'number' && profile.custom_ot_rate > 0);

  const gradeName = profileGradeIsUnverifiedContract
    ? t('profile.customContractGradeLabel')
    : language === 'bn' && activeGrade.grade_name_bn
      ? activeGrade.grade_name_bn
      : activeGrade.grade_name;
  const activeGradeRank = useMemo(
    () =>
      getWageGradeRankTheme(
        profileGradeIsUnverifiedContract ? null : activeGrade.id,
        language
      ),
    [activeGrade.id, language, profileGradeIsUnverifiedContract]
  );

  const designationDisplay = useMemo(
    () =>
      resolveDesignationLabel(
        profile.designation,
        profile.grade_id,
        language,
        profileCategory
      ) || t('profile.notSet'),
    [language, profile.designation, profile.grade_id, profileCategory, t]
  );

  const earliestHistoryDate = useMemo(
    () =>
      getEarliestHistoricalDate({
        attendance,
        overtime,
        leaves,
        userId: user?.id ?? profile.id,
      }),
    [attendance, leaves, overtime, profile.id, user?.id]
  );

  const todayIsoForComp = getTodayIsoDate();
  const todayEffectiveComp = useMemo(
    () =>
      resolveCompensationForDate({
        versions: workplaceSettingsVersions,
        referenceDate: todayIsoForComp,
        userId: user?.id ?? profile.id,
        profileFallback: profile,
        gradeFallback: activeGrade,
        defaultSnackRate: DEFAULT_SNACK_BILL_BDT,
        defaultNightRate: DEFAULT_NIGHT_BILL_BDT,
      }),
    [activeGrade, profile, todayIsoForComp, user?.id, workplaceSettingsVersions]
  );
  const hasEffectiveTodayComp = todayEffectiveComp.snapshotCompleteness === 'complete_snapshot';
  const displayBaseSalary =
    hasEffectiveTodayComp && todayEffectiveComp.baseSalary !== null
      ? todayEffectiveComp.baseSalary
      : profile.base_salary;
  const displayCustomOtRate =
    hasEffectiveTodayComp && todayEffectiveComp.customOtRate !== undefined
      ? todayEffectiveComp.customOtRate
      : profile.custom_ot_rate;
  const displayDearnessAllowance = hasEffectiveTodayComp
    ? todayEffectiveComp.dearnessAllowance
    : profile.dearness_allowance ?? 0;
  const displayAttendanceBonus =
    hasEffectiveTodayComp && todayEffectiveComp.attendanceBonus !== null
      ? todayEffectiveComp.attendanceBonus
      : profile.attendance_bonus;
  const displayTargetBonus =
    hasEffectiveTodayComp && todayEffectiveComp.targetBonus !== null
      ? todayEffectiveComp.targetBonus
      : profile.target_bonus;
  const displayFestivalBonus =
    hasEffectiveTodayComp && todayEffectiveComp.festivalBonus !== null
      ? todayEffectiveComp.festivalBonus
      : profile.festival_bonus;
  const upcomingCompVersion = useMemo(() => {
    const future = workplaceSettingsVersions
      .filter(
        (v) => v.effective_from > todayIsoForComp && hasExplicitCompensationSnapshot(v)
      )
      .sort((a, b) => a.effective_from.localeCompare(b.effective_from));
    return future[0] ?? null;
  }, [todayIsoForComp, workplaceSettingsVersions]);

  const effectiveOtRate = useMemo(
    () =>
      hasEffectiveTodayComp && todayEffectiveComp.hourlyOtRate !== null
        ? todayEffectiveComp.hourlyOtRate
        : profileGradeIsUnverifiedContract
          ? typeof displayCustomOtRate === 'number' &&
            Number.isFinite(displayCustomOtRate) &&
            displayCustomOtRate > 0
            ? Math.round(displayCustomOtRate * 100) / 100
            : 0
          : calculateHourlyOtRate(
              activeGrade.basic_wage,
              displayCustomOtRate,
              displayDearnessAllowance
            ),
    [
      activeGrade.basic_wage,
      displayCustomOtRate,
      displayDearnessAllowance,
      hasEffectiveTodayComp,
      profileGradeIsUnverifiedContract,
      todayEffectiveComp.hourlyOtRate,
    ]
  );

  const openPersonalEditSheet = () => {
    setFullName(profile.full_name);
    setGender(profile.gender ?? '');
    setBloodGroup(profile.blood_group ?? '');
    setHeight(profile.height ?? '');
    setWeight(profile.weight != null ? String(profile.weight) : '');
    setAddress(profile.address ?? '');
    setEmergencyName(profile.emergency_contact_name ?? '');
    setEmergencyPhone(profile.emergency_contact_phone ?? '');
    setPersonalErrors({});
    setPersonalEditOpen(true);
  };

  const markCompDirty = (...keys: string[]) => {
    for (const k of keys) dirtyCompFieldsRef.current.add(k);
    setDirtyCompVersion((v) => v + 1);
  };

  const activeEditEffectiveDate = useMemo(() => {
    const todayIso = getTodayIsoDate();
    if (compEffectiveScope === 'next_month') return getNextMonthStartIso(todayIso);
    if (compEffectiveScope === 'current_month') return getMonthStartIso(todayIso);
    return /^\d{4}-\d{2}-\d{2}$/.test(compEffectiveFrom.trim())
      ? compEffectiveFrom.trim()
      : getNextMonthStartIso(todayIso);
  }, [compEffectiveFrom, compEffectiveScope]);

  const currentProfileCompBaseline = useMemo(
    () =>
      resolveJobEditCompensationDefaults({
        versions: [],
        targetDate: getTodayIsoDate(),
        todayIso: getTodayIsoDate(),
        userId: user?.id ?? profile.id,
        profile,
        defaultSnackRate: DEFAULT_SNACK_BILL_BDT,
        defaultNightRate: DEFAULT_NIGHT_BILL_BDT,
      }),
    [profile, user?.id]
  );

  const nextMonthScheduledDefaults = useMemo(() => {
    const todayIso = getTodayIsoDate();
    return resolveJobEditCompensationDefaults({
      versions: workplaceSettingsVersions,
      targetDate: getNextMonthStartIso(todayIso),
      todayIso,
      userId: user?.id ?? profile.id,
      profile,
      defaultSnackRate: DEFAULT_SNACK_BILL_BDT,
      defaultNightRate: DEFAULT_NIGHT_BILL_BDT,
    });
  }, [profile, user?.id, workplaceSettingsVersions]);

  const openJobEditSheet = () => {
    dirtyCompFieldsRef.current = new Set();
    otManuallyEditedRef.current = false;
    setDirtyCompVersion(0);
    const todayIso = getTodayIsoDate();
    const curMonthYear = todayIso.slice(0, 7);
    const activeUid = user?.id ?? profile.id;
    const hasCurMonthOt = overtime.some(
      (o) => (!o.user_id || o.user_id === activeUid) && o.date.startsWith(`${curMonthYear}-`)
    );
    const isCurMonthLocked = paySlips.some(
      (s) => s.locked && s.month_year === curMonthYear && (!s.user_id || s.user_id === activeUid)
    );
    const initialScope: 'next_month' | 'current_month' =
      isCurMonthLocked || hasCurMonthOt ? 'next_month' : 'current_month';
    const initialTargetDate =
      initialScope === 'next_month' ? getNextMonthStartIso(todayIso) : getMonthStartIso(todayIso);

    // Input boxes ALWAYS show the CURRENT active profile values.
    const curSchedule: WageScheduleId =
      normalizeWageScheduleId(profile.wage_schedule_id) ?? DEFAULT_LEGAL_WAGE_SCHEDULE_ID;
    const curCategory = normalizeEmploymentCategory(profile.employment_category);
    const availableGrades = getCategoryGradesForSchedule(curCategory, curSchedule);
    const isCustomGrade = isCustomGradeId(profile.grade_id);
    const hasCompatiblePreset = Boolean(
      profile.grade_id && availableGrades.some((g) => g.id === profile.grade_id)
    );
    const resolvedGradeId =
      isCustomGrade && profile.grade_id
        ? profile.grade_id
        : hasCompatiblePreset
          ? (profile.grade_id as string)
          : curCategory === 'employee'
            ? ''
            : availableGrades[availableGrades.length - 1]?.id ?? '';
    const rawDesig =
      profile.designation?.trim() ||
      (curCategory === 'worker' ? getDefaultDesignationIdForGrade(resolvedGradeId) : 'supervisor');
    const isPreset = RMG_DESIGNATIONS.some((d) => d.id === rawDesig);

    setCompEffectiveScope(initialScope);
    setCompEffectiveFrom(initialTargetDate);
    setWorkerId(profile.worker_id);
    setJoinDate(profile.join_date || todayIso);
    setCompanyId(profile.company_id ?? companies[0]?.id ?? '');
    setBranch(profile.branch);
    setWageScheduleId(curSchedule);
    setEmploymentCategory(curCategory);
    setGradeId(resolvedGradeId);
    setGradeNeedsSelection(
      Boolean(
        curCategory === 'employee' &&
          profile.grade_id &&
          !isCustomGrade &&
          !hasCompatiblePreset &&
          availableGrades.length > 0
      )
    );
    if (isCustomGrade && resolvedGradeId) {
      setCustomAddedGrades((prev) =>
        prev.includes(resolvedGradeId) ? prev : [resolvedGradeId, ...prev]
      );
    }
    setDesignationChoice(rawDesig);
    if (!isPreset && rawDesig) {
      setCustomAddedDesignations((prev) => (prev.includes(rawDesig) ? prev : [rawDesig, ...prev]));
    }
    setBaseSalary(String(profile.base_salary));
    setContractBasicWage(
      profile.contract_basic_wage != null && profile.contract_basic_wage > 0
        ? String(profile.contract_basic_wage)
        : ''
    );
    setCustomOtRate(profile.custom_ot_rate != null ? String(profile.custom_ot_rate) : '');
    setDearnessAllowance(String(profile.dearness_allowance ?? 0));
    setSnackBillRate(String(profile.snack_bill_rate ?? DEFAULT_SNACK_BILL_BDT));
    setNightBillRate(String(profile.night_bill_rate ?? DEFAULT_NIGHT_BILL_BDT));
    setTargetBonus(String(profile.target_bonus));
    setAttendanceBonus(String(profile.attendance_bonus));
    setFestivalBonus(profile.festival_bonus > 0 ? String(profile.festival_bonus) : '');
    setConfirmCurrentMonthRecalc(false);
    setShowCustomEffectiveDate(false);
    setJobErrors({});
    setCategorySwitchedNotice('none');
    setJobEditOpen(true);
  };

  const handleScheduleChange = (nextSched: string) => {
    const plan = planScheduleSwitch({
      nextScheduleRaw: nextSched,
      employmentCategory,
      currentGradeId: gradeId,
      baseSalary,
      contractBasicWage,
      otRate: customOtRate,
      otManuallyEdited: otManuallyEditedRef.current,
      compensationManuallyEdited: false,
      // Apply selected schedule + grade statutory defaults automatically unless custom/unverified.
      preserveExistingCompensation: false,
    });
    setWageScheduleId(plan.nextScheduleId);
    setGradeId(plan.nextGradeId);
    markCompDirty('wage_schedule_id', 'grade_id');
    if (plan.nextContractBasicWage !== undefined) {
      markCompDirty('contract_basic_wage');
      setContractBasicWage(plan.nextContractBasicWage);
    }
    if (!plan.compensationPreserved) {
      const matchedNextGrade = plan.availableGrades.find((g) => g.id === plan.nextGradeId) ?? null;
      setBaseSalary(plan.nextBaseSalary);
      markCompDirty('base_salary');
      if (!otManuallyEditedRef.current) {
        // Keep custom_ot_rate blank/null so statutory (basic + DA) / 208 * 2 updates live everywhere.
        setCustomOtRate('');
        markCompDirty('custom_ot_rate');
      }
      if (matchedNextGrade) {
        setFestivalBonus(String(matchedNextGrade.basic_wage));
        markCompDirty('festival_bonus');
      }
    }
    setGradeNeedsSelection(
      !plan.nextGradeId && !plan.isUnverifiedEmployeeSchedule && plan.availableGrades.length > 0
    );
  };

  const handleEmploymentCategoryChange = (val: string) => {
    markCompDirty('employment_category', 'grade_id');
    const plan = planEmploymentCategorySwitch({
      nextCategoryRaw: val,
      wageScheduleId,
      currentGradeId: gradeId,
      currentDesignation: designationChoice,
      baseSalary,
      contractBasicWage,
      customOtRate,
      attendanceBonus,
      targetBonus,
      festivalBonus,
      compensationManuallyEdited: true,
    });
    setEmploymentCategory(plan.nextCategory);
    setGradeId(plan.nextGradeId);
    setDesignationChoice(plan.nextDesignation);
    const needsSel = plan.gradeAction === 'requires_selection';
    setGradeNeedsSelection(needsSel);
    setCategorySwitchedNotice(
      needsSel
        ? 'requires_selection'
        : plan.nextCategory === 'employee' &&
            getScheduleMetadataForCategory('employee', wageScheduleId).isUnverified
          ? 'unverified_staff'
          : 'none'
    );
    setJobErrors((prev) => ({ ...prev, grade_id: undefined, contract_basic_wage: undefined }));
    // Preserved compensation fields are NEVER overwritten when switching categories in Profile.
  };

  const handleEditGradeChange = (nextGradeId: string) => {
    markCompDirty('grade_id');
    setGradeId(nextGradeId);
    setGradeNeedsSelection(false);
    if (!isCustomGradeId(nextGradeId)) {
      const chosen = formGrades.find((g) => g.id === nextGradeId);
      if (chosen) {
        markCompDirty('base_salary', 'festival_bonus');
        setBaseSalary(String(calculateGrossFromGrade(chosen)));
        setFestivalBonus(String(chosen.basic_wage));
        if (!otManuallyEditedRef.current) {
          // Reset custom OT so the new grade's statutory OT rate applies automatically.
          markCompDirty('custom_ot_rate');
          setCustomOtRate('');
        }
      }
      // Only auto-sync worker designation defaults when category is 'worker'
      if (employmentCategory === 'worker') {
        setDesignationChoice(getDefaultDesignationIdForGrade(nextGradeId));
      }
    }
  };

  const handleAddCustomFactory = async (factoryName: string) => {
    const clean = factoryName.trim();
    if (!clean) return;
    const res = await addCustomCompany({ name: clean, branch: '' });
    if (res.status === 'session_changed') return;
    setCompanyId(res.company.id);
    setBranch(res.company.branches[0] ?? '');
    if (res.status === 'cloud_failed') {
      toast.error(t('profile.companyCloudFailedError', { name: res.company.name }));
      return;
    }
    if (res.status === 'local_only') {
      toast(t('profile.companySavedLocallyToast', { name: res.company.name }));
      return;
    }
    toast.success(t('profile.customAddedToast', { name: res.company.name }));
  };

  const handleAddCustomBranch = async (branchName: string) => {
    const clean = branchName.trim();
    if (!clean) return;
    if (companyId) {
      const res = await addCompanyBranch(companyId, clean);
      if (res.status === 'session_changed') return;
      setBranch(clean);
      if (res.status === 'cloud_failed') {
        toast.error(t('profile.branchCloudFailedError', { name: clean }));
        return;
      }
      if (res.status === 'local_only') {
        toast(t('profile.branchSavedLocallyToast', { name: clean }));
        return;
      }
      toast.success(t('profile.customAddedToast', { name: clean }));
      return;
    }
    setBranch(clean);
    toast(t('profile.branchSavedLocallyToast', { name: clean }));
  };

  const handleAddCustomGrade = (gradeLabel: string) => {
    const clean = gradeLabel.trim();
    if (!clean) return;
    markCompDirty('grade_id');
    const nextId = createCustomGradeId(clean);
    setCustomAddedGrades((prev) => (prev.includes(nextId) ? prev : [nextId, ...prev]));
    setGradeId(nextId);
    setGradeNeedsSelection(false);
    toast.success(t('profile.customAddedToast', { name: clean }));
  };

  const handleAddCustomDesignation = (roleName: string) => {
    const clean = roleName.trim();
    if (!clean) return;
    const matchedPreset = RMG_DESIGNATIONS.find(
      (d) =>
        d.label_en.toLowerCase() === clean.toLowerCase() ||
        d.label_bn.toLowerCase() === clean.toLowerCase()
    );
    if (matchedPreset) {
      setDesignationChoice(matchedPreset.id);
      toast.success(
        t('profile.customAddedToast', {
          name: language === 'bn' ? matchedPreset.label_bn : matchedPreset.label_en,
        })
      );
      return;
    }
    setCustomAddedDesignations((prev) => (prev.includes(clean) ? prev : [clean, ...prev]));
    setDesignationChoice(clean);
    toast.success(t('profile.customAddedToast', { name: clean }));
  };

  const handleSavePersonalDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validatePersonalProfileInput({
      fullName,
      gender,
      bloodGroup,
      height,
      weight,
      address,
      emergencyName,
      emergencyPhone,
    });
    if (!validation.ok || !validation.sanitized) {
      setPersonalErrors(validation.errors);
      if (validation.errors.full_name) {
        toast.error(t('profile.errFullNameRequired'));
      } else if (validation.errors.weight) {
        toast.error(t('profile.errWeightInvalid'));
      } else if (validation.errors.emergency_contact_phone) {
        toast.error(t('profile.errEmergencyPhoneInvalid'));
      }
      return;
    }
    setPersonalErrors({});
    setIsSavingPersonal(true);
    try {
      const result = await updateProfile({
        full_name: validation.sanitized.full_name,
        gender: validation.sanitized.gender,
        blood_group: validation.sanitized.blood_group,
        height: validation.sanitized.height,
        weight: validation.sanitized.weight,
        address: validation.sanitized.address,
        emergency_contact_name: validation.sanitized.emergency_contact_name,
        emergency_contact_phone: validation.sanitized.emergency_contact_phone,
      });
      if (result.status === 'superseded' || result.status === 'session_changed') {
        return;
      }
      if (!result.ok) {
        toast.error(t('profile.saveFailedCloudError'));
        return;
      }
      toast.success(t('profile.savedToast'));
      setPersonalEditOpen(false);
    } finally {
      setIsSavingPersonal(false);
    }
  };

  const hasPendingCompChange = useMemo(() => {
    const numOrZero = (raw: string): number => {
      const n = Number(raw.trim());
      return raw.trim() !== '' && Number.isFinite(n) ? Math.max(0, n) : 0;
    };
    const posOrNull = (raw: string): number | null => {
      const n = Number(raw.trim());
      return raw.trim() !== '' && Number.isFinite(n) && n > 0 ? n : null;
    };
    const draft = {
      wage_schedule_id: wageScheduleId,
      employment_category: employmentCategory,
      grade_id: gradeId || null,
      base_salary: numOrZero(baseSalary),
      contract_basic_wage: posOrNull(contractBasicWage),
      custom_ot_rate: posOrNull(customOtRate),
      dearness_allowance: numOrZero(dearnessAllowance),
      snack_bill_rate: numOrZero(snackBillRate),
      night_bill_rate: numOrZero(nightBillRate),
      attendance_bonus: numOrZero(attendanceBonus),
      target_bonus: numOrZero(targetBonus),
      festival_bonus: numOrZero(festivalBonus),
    };
    if (hasJobEditCompChanged(currentProfileCompBaseline, draft)) return true;
    // Also detect when user re-enters the current active value explicitly to revert a scheduled next-month rule.
    if (
      dirtyCompVersion > 0 &&
      dirtyCompFieldsRef.current.size > 0 &&
      nextMonthScheduledDefaults.isFromFutureScheduledVersion
    ) {
      const merged = mergeDirtyCompFieldsOntoTarget({
        targetBaseline: nextMonthScheduledDefaults,
        draft,
        dirtyFields: dirtyCompFieldsRef.current,
      });
      if (hasJobEditCompChanged(nextMonthScheduledDefaults, merged)) return true;
    }
    return false;
  }, [
    attendanceBonus,
    baseSalary,
    contractBasicWage,
    currentProfileCompBaseline,
    customOtRate,
    dearnessAllowance,
    dirtyCompVersion,
    employmentCategory,
    festivalBonus,
    gradeId,
    nextMonthScheduledDefaults,
    nightBillRate,
    snackBillRate,
    targetBonus,
    wageScheduleId,
  ]);

  const handleSaveJobDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateJobProfileInput({
      workerId,
      joinDate,
      companyId,
      branch,
      wageScheduleId,
      employmentCategory,
      gradeId,
      designation: designationChoice,
      baseSalary,
      contractBasicWage,
      customOtRate,
      dearnessAllowance,
      snackBillRate,
      nightBillRate,
      attendanceBonus,
      targetBonus,
      festivalBonus,
      allowFestivalBonusEdit: employmentCategory === 'employee' && formIsUnverifiedEmployeeContract,
      earliestHistoryDate,
    });
    if (!validation.ok || !validation.sanitized) {
      setJobErrors(validation.errors);
      if (validation.errors.grade_id === 'required') {
        toast.error(t('profile.selectCategoryGradeRequired'));
      } else if (validation.errors.grade_id === 'incompatible') {
        toast.error(t('profile.errGradeIncompatible'));
      } else if (validation.errors.join_date === 'required') {
        toast.error(t('profile.errJoinDateRequired'));
      } else if (validation.errors.join_date === 'future_date') {
        toast.error(t('profile.errJoinDateFuture'));
      } else if (validation.errors.join_date === 'invalid_date') {
        toast.error(t('profile.errJoinDateInvalid'));
      } else if (validation.errors.contract_basic_wage === 'exceeds_gross') {
        toast.error(t('profile.errContractBasicExceedsGross'));
      } else if (validation.errors.base_salary) {
        toast.error(t('profile.errBaseSalaryInvalid'));
      } else if (validation.errors.custom_ot_rate) {
        toast.error(t('profile.errOtRateInvalid'));
      } else {
        toast.error(t('profile.errAmountInvalid'));
      }
      return;
    }

    setJobErrors({});
    const sanitized = validation.sanitized;
    const finalDesignation =
      sanitized.designation ||
      (sanitized.employment_category === 'worker'
        ? getDefaultDesignationIdForGrade(sanitized.grade_id)
        : '');
    setIsSavingJob(true);
    try {
      if (sanitized.company_id && sanitized.branch) {
        const branchRes = await addCompanyBranch(sanitized.company_id, sanitized.branch);
        if (branchRes.status === 'session_changed') {
          return;
        }
        if (branchRes.status === 'cloud_failed') {
          toast.error(t('profile.branchCloudFailedError', { name: sanitized.branch }));
        }
      }

      const todayIsoForSave = getTodayIsoDate();
      const curMonthYearForSave = todayIsoForSave.slice(0, 7);
      const activeUidForSave = user?.id ?? profile.id;
      const curMonthOtCountForSave = overtime.filter(
        (o) =>
          (!o.user_id || o.user_id === activeUidForSave) &&
          o.date.startsWith(`${curMonthYearForSave}-`)
      ).length;
      const isCurMonthLockedForSave = paySlips.some(
        (s) =>
          s.locked &&
          s.month_year === curMonthYearForSave &&
          (!s.user_id || s.user_id === activeUidForSave)
      );
      const effectiveFromToUse =
        compEffectiveScope === 'next_month'
          ? getNextMonthStartIso(todayIsoForSave)
          : compEffectiveScope === 'current_month'
            ? getMonthStartIso(todayIsoForSave)
            : /^\d{4}-\d{2}-\d{2}$/.test(compEffectiveFrom.trim())
              ? compEffectiveFrom.trim()
              : getNextMonthStartIso(todayIsoForSave);

      if (hasPendingCompChange && compEffectiveScope === 'custom') {
        const customMonth = effectiveFromToUse.slice(0, 7);
        const isCustomMonthLocked = paySlips.some(
          (s) =>
            s.locked &&
            s.month_year === customMonth &&
            (!s.user_id || s.user_id === activeUidForSave)
        );
        if (isCustomMonthLocked) {
          toast.error(
            language === 'bn'
              ? `নির্বাচিত মাসের (${customMonth}) পে-স্লিপ লক করা আছে। অনুগ্রহ করে লক না করা কোনো মাসের তারিখ নির্বাচন করুন।`
              : `The pay slip for ${customMonth} is locked. Please pick a date in an unlocked month.`
          );
          return;
        }
      }

      if (hasPendingCompChange && compEffectiveScope === 'current_month') {
        if (isCurMonthLockedForSave) {
          toast.error(
            language === 'bn'
              ? 'বর্তমান মাসের পে-স্লিপ লক করা আছে। অনুগ্রহ করে আগামী মাস নির্বাচন করুন।'
              : 'Current month pay slip is locked. Please choose Next Month.'
          );
          return;
        }
        if (curMonthOtCountForSave > 0 && !confirmCurrentMonthRecalc) {
          toast.error(
            language === 'bn'
              ? `এই মাসের ${formatNumberLocalized(curMonthOtCountForSave, language)}টি ওটি এন্ট্রি নতুন রেটে আপডেট করতে নিচের নিশ্চিতকরণ বক্সে টিক দিন, অথবা আগামী মাস নির্বাচন করুন।`
              : `Check the confirmation box to recalculate this month's ${curMonthOtCountForSave} OT record(s), or choose Next Month.`
          );
          return;
        }
      }

      const isTargetFuture = effectiveFromToUse > todayIsoForSave;
      const targetMonthForLock = effectiveFromToUse.slice(0, 7);
      const isNextMonthLockedForSave = paySlips.some(
        (s) =>
          s.locked &&
          s.month_year === targetMonthForLock &&
          (!s.user_id || s.user_id === activeUidForSave)
      );
      if (hasPendingCompChange && compEffectiveScope === 'next_month' && isNextMonthLockedForSave) {
        toast.error(
          language === 'bn'
            ? `আগামী মাসের (${targetMonthForLock}) পে-স্লিপ লক করা আছে। অনুগ্রহ করে অন্য একটি আনলকড মাস নির্বাচন করুন।`
            : `Next month’s pay slip (${targetMonthForLock}) is locked. Please choose another unlocked month.`,
          { id: 'comp-save-blocked' }
        );
        return;
      }

      const shouldRecalcCurrentMonth =
        hasPendingCompChange &&
        compEffectiveScope === 'current_month' &&
        !isCurMonthLockedForSave &&
        (curMonthOtCountForSave === 0 || confirmCurrentMonthRecalc);
      const shouldAllowUnlockedNextMonthOverride =
        hasPendingCompChange &&
        compEffectiveScope === 'next_month' &&
        !isNextMonthLockedForSave;

      // When saving for a future date where a rule is ALREADY scheduled,
      // merge ONLY the fields the user actually edited so untouched scheduled fields stay intact!
      const rawDraftComp = {
        wage_schedule_id: sanitized.wage_schedule_id,
        employment_category: sanitized.employment_category,
        grade_id: sanitized.grade_id || null,
        base_salary: sanitized.base_salary,
        contract_basic_wage:
          sanitized.employment_category === 'employee'
            ? sanitized.contract_basic_wage
            : profile.contract_basic_wage ?? null,
        custom_ot_rate: sanitized.custom_ot_rate,
        dearness_allowance: sanitized.dearness_allowance,
        snack_bill_rate: sanitized.snack_bill_rate,
        night_bill_rate: sanitized.night_bill_rate,
        target_bonus: sanitized.target_bonus,
        attendance_bonus: sanitized.attendance_bonus,
        festival_bonus:
          sanitized.festival_bonus !== undefined
            ? sanitized.festival_bonus
            : profile.festival_bonus,
      };
      const targetBaselineForSave = isTargetFuture
        ? resolveJobEditCompensationDefaults({
            versions: workplaceSettingsVersions,
            targetDate: effectiveFromToUse,
            todayIso: todayIsoForSave,
            userId: activeUidForSave,
            profile,
            defaultSnackRate: DEFAULT_SNACK_BILL_BDT,
            defaultNightRate: DEFAULT_NIGHT_BILL_BDT,
          })
        : null;
      const mergedCompForSave =
        targetBaselineForSave && targetBaselineForSave.isFromFutureScheduledVersion
          ? mergeDirtyCompFieldsOntoTarget({
              targetBaseline: targetBaselineForSave,
              draft: rawDraftComp,
              dirtyFields: dirtyCompFieldsRef.current,
            })
          : rawDraftComp;
      const shouldSaveCompPatch =
        hasPendingCompChange &&
        (targetBaselineForSave && targetBaselineForSave.isFromFutureScheduledVersion
          ? hasJobEditCompChanged(targetBaselineForSave, mergedCompForSave)
          : hasJobEditCompChanged(currentProfileCompBaseline, rawDraftComp));

      const result = await updateProfile(
        shouldSaveCompPatch
          ? {
              worker_id: sanitized.worker_id || profile.worker_id,
              join_date: sanitized.join_date,
              company_id: sanitized.company_id,
              branch: sanitized.branch,
              designation: finalDesignation,
              wage_schedule_id: mergedCompForSave.wage_schedule_id as WageScheduleId,
              employment_category: mergedCompForSave.employment_category,
              grade_id: mergedCompForSave.grade_id ?? '',
              base_salary: mergedCompForSave.base_salary,
              contract_basic_wage: mergedCompForSave.contract_basic_wage,
              custom_ot_rate: mergedCompForSave.custom_ot_rate,
              dearness_allowance: mergedCompForSave.dearness_allowance,
              snack_bill_rate: mergedCompForSave.snack_bill_rate,
              night_bill_rate: mergedCompForSave.night_bill_rate,
              target_bonus: mergedCompForSave.target_bonus,
              attendance_bonus: mergedCompForSave.attendance_bonus,
              festival_bonus: mergedCompForSave.festival_bonus,
            }
          : {
              worker_id: sanitized.worker_id || profile.worker_id,
              join_date: sanitized.join_date,
              company_id: sanitized.company_id,
              branch: sanitized.branch,
              designation: finalDesignation,
            },
        shouldSaveCompPatch
          ? {
              effectiveFrom: effectiveFromToUse,
              ...(shouldRecalcCurrentMonth || shouldAllowUnlockedNextMonthOverride
                ? { recalculateUnlockedMonth: true }
                : {}),
            }
          : undefined
      );

      if (result.status === 'superseded' || result.status === 'session_changed') {
        return;
      }
      if (!result.ok) {
        if (
          result.errorMessage !== 'effective_date_overlap_blocked' &&
          result.errorMessage !== 'protected_same_day_blocked' &&
          result.errorMessage !== 'db_immutability_rejected' &&
          result.errorMessage !== 'workplace_version_db_failed' &&
          result.errorMessage !== 'overtime_recalc_db_failed'
        ) {
          toast.error(t('profile.saveFailedCloudError'));
        }
        return;
      }

      if (validation.warnings.includes('join_date_after_history') && earliestHistoryDate) {
        toast(
          t('profile.joinDateAfterHistoryWarning', {
            date: formatDateLocalized(earliestHistoryDate, language),
          })
        );
      }
      if (hasPendingCompChange && effectiveFromToUse > todayIsoForSave) {
        toast.success(
          language === 'bn'
            ? `নতুন বেতন/রেট ${formatDateLocalized(effectiveFromToUse, language)} (আগামী মাস) থেকে কার্যকর হবে। বর্তমান ও আগের সব হিসাব অপরিবর্তিত থাকবে।`
            : `New salary/rates will apply from ${formatDateLocalized(effectiveFromToUse, language)} (Next Month). Current and past records remain unchanged.`
        );
      } else if (shouldRecalcCurrentMonth && curMonthOtCountForSave > 0) {
        toast.success(
          language === 'bn'
            ? `বর্তমান মাসের (${formatDateLocalized(effectiveFromToUse, language)} থেকে) নতুন বেতন/রেট কার্যকর হয়েছে এবং এই মাসের ${formatNumberLocalized(curMonthOtCountForSave, language)}টি ওটি এন্ট্রি আপডেট হয়েছে। আগের সব মাস অপরিবর্তিত আছে।`
            : `New rates applied from ${formatDateLocalized(effectiveFromToUse, language)} and ${curMonthOtCountForSave} OT record(s) in this month were updated. All earlier months remain unchanged.`
        );
      } else if (shouldRecalcCurrentMonth) {
        toast.success(
          language === 'bn'
            ? `বর্তমান মাসের (${formatDateLocalized(effectiveFromToUse, language)} থেকে) নতুন বেতন/রেট কার্যকর হয়েছে। আগের সব মাস অপরিবর্তিত আছে।`
            : `New rates applied for the full current month from ${formatDateLocalized(effectiveFromToUse, language)}. All earlier months remain unchanged.`
        );
      } else {
        toast.success(t('profile.savedToast'));
      }
      setJobEditOpen(false);
    } finally {
      setIsSavingJob(false);
    }
  };

  // Scroll to & briefly highlight Account & Security when navigated from Sidebar
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const routeState = location.state as { focusSecurity?: boolean; ts?: number } | null;
    const shouldFocusSecurity =
      params.get('section') === 'security' ||
      location.hash === '#account-security' ||
      Boolean(routeState?.focusSecurity);

    if (!shouldFocusSecurity) return;

    const scrollTimer = window.setTimeout(() => {
      securitySectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setSecurityHighlighted(true);
    }, 100);

    const clearTimer = window.setTimeout(() => {
      setSecurityHighlighted(false);
    }, 2400);

    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [location.hash, location.key, location.search, location.state]);

  const emailMatchState = useMemo(() => {
    const trimmedConfirm = confirmNewEmail.trim().toLowerCase();
    if (!trimmedConfirm) return 'idle' as const;
    return newEmail.trim().toLowerCase() === trimmedConfirm ? ('match' as const) : ('mismatch' as const);
  }, [confirmNewEmail, newEmail]);

  const passwordMatchState = getPasswordMatchState(newPassword, confirmPassword);

  const activeReminderCount = useMemo(
    () =>
      [
        notificationPrefs.pushEnabled,
        notificationPrefs.dailyLogReminder,
        notificationPrefs.paydayAlert,
        notificationPrefs.holidayCompAlert,
      ].filter(Boolean).length,
    [notificationPrefs]
  );

  const openChangeEmailSheet = () => {
    if (isDemoAccount) return;
    setNewEmail('');
    setConfirmNewEmail('');
    setEmailCurrentPassword('');
    setShowEmailPassword(false);
    setEmailSheetOpen(true);
  };

  const openChangePasswordSheet = () => {
    if (isDemoAccount) return;
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowPasswords(false);
    setPasswordSheetOpen(true);
  };

  const handleUpdateEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = newEmail.trim().toLowerCase();
    const trimmedConfirm = confirmNewEmail.trim().toLowerCase();

    if (!isValidEmailAddress(trimmedEmail)) {
      toast.error(t('auth.invalidEmailError'));
      newEmailInputRef.current?.focus();
      return;
    }
    if (user?.email && trimmedEmail === user.email.trim().toLowerCase()) {
      toast.error(t('profile.sameEmailError'));
      newEmailInputRef.current?.focus();
      return;
    }
    if (trimmedEmail !== trimmedConfirm) {
      toast.error(t('profile.emailsDoNotMatch'));
      confirmEmailInputRef.current?.focus();
      return;
    }
    if (hasAccountPassword && !emailCurrentPassword) {
      toast.error(t('profile.wrongCurrentPass'));
      emailPassInputRef.current?.focus();
      return;
    }

    setIsUpdatingEmail(true);
    try {
      const result = await changeEmail({
        currentPassword: emailCurrentPassword,
        newEmail: trimmedEmail,
      });

      if (result.needsEmailConfirmation) {
        setPendingEmail(result.pendingEmail);
        toast.success(
          t('profile.emailConfirmationSentToast', { email: result.pendingEmail ?? trimmedEmail }),
          { duration: 5500 }
        );
      } else {
        setPendingEmail(null);
        toast.success(t('profile.emailChangedToast'));
      }

      setNewEmail('');
      setConfirmNewEmail('');
      setEmailCurrentPassword('');
      setEmailSheetOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'INVALID_EMAIL') {
        toast.error(t('auth.invalidEmailError'));
      } else if (msg === 'SAME_EMAIL') {
        toast.error(t('profile.sameEmailError'));
      } else if (msg === 'WRONG_CURRENT_PASSWORD') {
        toast.error(t('profile.wrongCurrentPass'));
      } else if (msg === 'EMAIL_ALREADY_EXISTS') {
        toast.error(t('profile.emailAlreadyExistsError'));
      } else if (msg === 'DEMO_ACCOUNT_IMMUTABLE') {
        toast.error(t('profile.demoSecurityNotice'));
      } else {
        toast.error(msg || t('profile.wrongCurrentPass'));
      }
    } finally {
      setIsUpdatingEmail(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      toast.error(t('auth.shortPasswordError'));
      newPassInputRef.current?.focus();
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error(t('auth.passwordMismatch'));
      confirmNewPassInputRef.current?.focus();
      return;
    }
    if (hasAccountPassword && !currentPassword) {
      toast.error(t('profile.wrongCurrentPass'));
      currPassInputRef.current?.focus();
      return;
    }

    setIsUpdatingPassword(true);
    try {
      await changePassword({ currentPassword, newPassword });
      toast.success(t('profile.passwordChangedToast'));
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordSheetOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'WRONG_CURRENT_PASSWORD') {
        toast.error(t('profile.wrongCurrentPass'));
      } else if (msg === 'PASSWORD_TOO_SHORT') {
        toast.error(t('auth.shortPasswordError'));
      } else if (msg === 'DEMO_ACCOUNT_IMMUTABLE') {
        toast.error(t('profile.demoSecurityNotice'));
      } else {
        toast.error(msg || t('profile.wrongCurrentPass'));
      }
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const handleSendResetEmail = async () => {
    if (!user?.email || isDemoAccount) return;
    if (!isSupabaseReady) {
      toast(t('profile.resetEmailLocalNotice'));
      return;
    }
    setIsSendingReset(true);
    try {
      await requestPasswordReset(user.email);
      toast.success(t('auth.resetSent'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('common.networkError'));
    } finally {
      setIsSendingReset(false);
    }
  };

  const handleTogglePush = async (next: boolean) => {
    if (!next) {
      setNotificationPrefs({ pushEnabled: false });
      return;
    }
    const result = await requestPushPermission();
    if (result.granted) {
      toast.success(t('profile.pushEnabledToast'));
    } else if (result.status === 'unsupported') {
      toast(t('profile.pushUnsupportedToast'));
    } else {
      toast.error(t('profile.pushPermissionDeniedToast'));
    }
  };

  const handleExportBackup = () => {
    const today = getTodayIsoDate();
    const filename = formatBackupFilename(today);
    const payload = buildAccountBackupPayload({
      userId: user?.id ?? profile.id,
      email: user?.email ?? '',
      language,
      publicId: isDemoAccount ? null : (user?.public_id ?? null),
      profile,
      attendance,
      overtime,
      leaves,
      paySlips,
      holidayCompensationTarget,
      notificationPrefs,
      workplaceSettingsVersions,
      festivalCompensationInputs,
      festivalCompensationLoadStatus,
      holidayEvents,
      leaveRules,
      leaveAdjustments,
      leavePolicy,
      companies,
      categoryLoadStatus: backupCategoryLoadStatus,
    });

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    try {
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      if (!payload.metadata.complete) {
        toast.error(
          t('profile.backupIncompleteWarningToast', {
            filename,
            categories: payload.metadata.incompleteCategories.join(', '),
          }),
          { duration: 6000 }
        );
      } else {
        toast.success(t('profile.backupExportedToast', { filename }));
      }
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  };

  const handleSwitchAccount = async () => {
    overlayHistory?.prepareRouteExit();
    if (user) {
      await signOut();
    }
    navigate('/login', { replace: true });
  };

  const handleCreateRealAccount = async () => {
    overlayHistory?.prepareRouteExit();
    if (user) {
      await signOut();
    }
    navigate('/login?mode=signup', { replace: true });
  };

  const companyOptions = useMemo<ModernSelectOption[]>(
    () =>
      companies.map((c) => ({
        value: c.id,
        label: c.name,
        subtitle: c.branches.join(' · '),
      })),
    [companies]
  );

  const branchOptions = useMemo<ModernSelectOption[]>(
    () =>
      (formCompany?.branches ?? []).map((b) => ({
        value: b,
        label: b,
      })),
    [formCompany]
  );

  const scheduleOptions = useMemo<ModernSelectOption[]>(
    () =>
      getOrderedScheduleOptions(language, employmentCategory).map((opt) => ({
        value: opt.value,
        label: opt.label,
        subtitle: opt.subtitle,
        hint: opt.hint,
        badge: opt.badge,
      })),
    [employmentCategory, language]
  );

  const employmentCategoryOptions = useMemo<ModernSelectOption[]>(
    () => [
      {
        value: 'worker',
        label: language === 'bn' ? 'শ্রমিক (Worker)' : 'Worker (Statutory Grade)',
        subtitle:
          language === 'bn'
            ? 'অপারেটর, হেল্পার, QC ইত্যাদি'
            : 'Operator, Helper, QC, etc.',
      },
      {
        value: 'employee',
        label: language === 'bn' ? 'কর্মকর্তা / স্টাফ (Employee)' : 'Employee / Staff / Officer',
        subtitle:
          language === 'bn'
            ? 'সুপারভাইজার, HR, অ্যাকাউন্টস, ম্যানেজার'
            : 'Supervisor, HR, Accounts, Manager',
      },
    ],
    [language]
  );

  const gradeOptions = useMemo<ModernSelectOption[]>(() => {
    const customGradeIds = new Set(customAddedGrades);
    if (isCustomGradeId(gradeId) && gradeId) {
      customGradeIds.add(gradeId);
    }
    const numericBase = Math.max(0, Number(baseSalary) || profile.base_salary || 0);
    const numericContractBasic = Math.max(0, Number(contractBasicWage) || 0);
    const customOpts: ModernSelectOption[] = Array.from(customGradeIds).map((cid) => {
      if (employmentCategory === 'employee') {
        const built = buildContractualEmployeeGrade({
          gradeId: cid,
          baseSalary: numericBase,
          contractBasicWage: numericContractBasic > 0 ? numericContractBasic : null,
        });
        return {
          value: cid,
          label: extractCustomGradeName(cid),
          badge: t('profile.customTag'),
          subtitle:
            built.basic_wage > 0
              ? `${t('salary.basicWage')}: ${formatCurrencyBDT(built.basic_wage, language)} · ${t('salary.grossBase')}: ${formatCurrencyBDT(numericBase, language)}`
              : `${t('profile.contractCompensationBadge')} · ${t('salary.grossBase')}: ${formatCurrencyBDT(numericBase, language)}`,
          accent: getWageGradeRankTheme(cid, language),
        };
      }
      const built = buildCustomWageGrade(cid, numericBase || 12500);
      return {
        value: cid,
        label: extractCustomGradeName(cid),
        badge: t('profile.customTag'),
        subtitle: `${t('salary.basicWage')}: ${formatCurrencyBDT(built.basic_wage, language)} · ${t('salary.grossBase')}: ${formatCurrencyBDT(numericBase || 12500, language)}`,
        accent: getWageGradeRankTheme(cid, language),
      };
    });
    const presetOpts: ModernSelectOption[] = formGrades.map((g) => ({
      value: g.id,
      label: language === 'bn' && g.grade_name_bn ? g.grade_name_bn : g.grade_name,
      badge: formatCurrencyBDT(calculateGrossFromGrade(g), language),
      subtitle: `${t('salary.basicWage')}: ${formatCurrencyBDT(g.basic_wage, language)}`,
      accent: getWageGradeRankTheme(g.id, language),
    }));
    return [...customOpts, ...presetOpts];
  }, [baseSalary, contractBasicWage, customAddedGrades, employmentCategory, formGrades, gradeId, language, profile.base_salary, t]);

  const designationOptions = useMemo<ModernSelectOption[]>(() => {
    const customSet = new Set(
      customAddedDesignations.filter((d) => !RMG_DESIGNATIONS.some((p) => p.id === d))
    );
    if (
      designationChoice &&
      !RMG_DESIGNATIONS.some((p) => p.id === designationChoice)
    ) {
      customSet.add(designationChoice);
    }
    const customOpts: ModernSelectOption[] = Array.from(customSet).map((label) => ({
      value: label,
      label,
      badge: t('profile.customTag'),
    }));
    const presetOpts: ModernSelectOption[] = getDesignationsForCategory(employmentCategory).map(
      (d) => ({
        value: d.id,
        label: language === 'bn' ? d.label_bn : d.label_en,
        subtitle: language === 'bn' ? d.category_bn : d.category_en,
      })
    );
    return [...customOpts, ...presetOpts];
  }, [customAddedDesignations, designationChoice, employmentCategory, language, t]);

  const bloodGroupOptions = useMemo<ModernSelectOption[]>(
    () => [
      { value: '', label: t('profile.bloodGroupUnset') },
      ...BLOOD_GROUPS.map((bg) => ({
        value: bg,
        label: bg,
      })),
    ],
    [t]
  );

  const serviceTenureText = useMemo(
    () => formatServiceTenure(profile.join_date, language),
    [language, profile.join_date]
  );

  if (!profile.id) {
    return <ProfileSkeleton />;
  }

  const displayWorkerId = profile.worker_id
    ? language === 'bn'
      ? toBengaliDigits(profile.worker_id)
      : profile.worker_id
    : '';

  const displayEmergencyPhone = profile.emergency_contact_phone
    ? language === 'bn'
      ? toBengaliDigits(profile.emergency_contact_phone)
      : profile.emergency_contact_phone
    : '';

  const displayHeight = profile.height?.trim()
    ? language === 'bn'
      ? toBengaliDigits(profile.height.trim())
      : profile.height.trim()
    : '';

  const displayWeight =
    typeof profile.weight === 'number' && Number.isFinite(profile.weight) && profile.weight > 0
      ? `${formatNumberLocalized(profile.weight, language, profile.weight % 1 !== 0 ? 1 : 0)} ${t('profile.weightUnit')}`
      : '';

  const configuredSnack = hasEffectiveTodayComp
    ? todayEffectiveComp.snackRate
    : profile.snack_bill_rate ?? DEFAULT_SNACK_BILL_BDT;
  const configuredNight = hasEffectiveTodayComp
    ? todayEffectiveComp.nightRate
    : profile.night_bill_rate ?? DEFAULT_NIGHT_BILL_BDT;

  return (
    <div className="space-y-4 pb-4">
      <div className="px-1">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)] leading-tight">
          {t('profile.title')}
        </h1>
      </div>

      {!profile.worker_id?.trim() && (
        <div className="rounded-card border border-[#75E900]/45 dark:border-[#B8FF35]/40 bg-[#B8FF35]/10 px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-bold text-[var(--text-primary)]">
              {t('profile.incompleteBannerTitle')}
            </p>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)] leading-relaxed">
              {t('profile.incompleteBannerDesc')}
            </p>
          </div>
          <button
            type="button"
            onClick={openJobEditSheet}
            className="btn-sm shrink-0 liquid-neon-btn px-3.5 py-2 whitespace-nowrap"
          >
            {t('profile.completeProfileBtn')}
          </button>
        </div>
      )}

      <div className="space-y-4 xl:grid xl:grid-cols-12 xl:gap-5 xl:items-start xl:space-y-0">
        <div className="space-y-4 xl:col-span-5">
          {/* 1. Digital ID Card Hero */}
          <DigitalIdCard
            profile={profile}
            companyName={selectedCompany?.name ?? 'RMG Factory'}
            gradeName={gradeName}
            language={language}
            isDemo={isDemoAccount}
            publicId={isDemoAccount ? null : (user?.public_id ?? null)}
            onUpdatePhoto={async (photoUrl) => updateProfile({ photo_url: photoUrl })}
          />

          {/* 2. Personal Details Section */}
          <motion.section
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, delay: 0.03 }}
            className="rounded-card glossy-card p-5"
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-2 min-w-0">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-chip bg-[#0C0E12] text-[#B8FF35]">
                  <UserRound className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="flex items-center gap-1.5 min-w-0">
                  <h2 className="text-sm sm:text-base font-bold tracking-tight text-[var(--text-primary)] truncate">
                    {t('profile.personalDetailsHeading')}
                  </h2>
                  <InfoHintButton
                    title={t('profile.personalInfoTitle')}
                    body={t('profile.personalInfoBody')}
                    ariaLabel={t('profile.personalInfoTitle')}
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={openPersonalEditSheet}
                className="btn-sm inline-flex shrink-0 items-center gap-1.5 rounded-control glossy-subcard px-3.5 py-1.5 text-[var(--text-primary)] hover:border-[#75E900]/50 active:scale-[0.98] transition-[transform,opacity,background-color,color,border-color]"
              >
                <Pencil className="h-3.5 w-3.5 text-accent-neon" aria-hidden="true" />
                <span>{t('profile.editDetailsBtn')}</span>
              </button>
            </div>

            <dl className="divide-y divide-[var(--border-subtle)] text-sm">
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-xs font-bold text-[var(--text-muted)]">{t('profile.fullNameLabel')}</dt>
                <dd className="text-right font-bold text-[var(--text-primary)]">{profile.full_name}</dd>
              </div>

              {user?.email && (
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-xs font-bold text-[var(--text-muted)]">{t('auth.emailLabel')}</dt>
                  <dd className="text-right text-xs font-bold text-[var(--text-secondary)] break-all">
                    {user.email}
                  </dd>
                </div>
              )}

              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-xs font-bold text-[var(--text-muted)]">{t('profile.genderLabel')}</dt>
                <dd className="text-right text-xs font-bold text-[var(--text-primary)]">
                  {profile.gender === 'male' ? (
                    <span className="inline-flex items-center gap-1.5 font-bold">
                      <MaleIcon className="h-4 w-4 text-accent-neon shrink-0" />
                      <span>{t('profile.genderMale')}</span>
                    </span>
                  ) : profile.gender === 'female' ? (
                    <span className="inline-flex items-center gap-1.5 font-bold">
                      <FemaleIcon className="h-4 w-4 text-accent-neon shrink-0" />
                      <span>{t('profile.genderFemale')}</span>
                    </span>
                  ) : (
                    <span className="text-[var(--text-muted)]">{t('profile.notSet')}</span>
                  )}
                </dd>
              </div>

              <div className="grid grid-cols-3 gap-2 py-2.5">
                <div className="min-w-0">
                  <dt className="text-[11px] sm:text-xs font-bold text-[var(--text-muted)] truncate">
                    {t('profile.bloodGroupLabel')}
                  </dt>
                  <dd className="mt-1 text-xs font-bold text-[var(--text-primary)] truncate">
                    {profile.blood_group ? (
                      <span className="inline-flex items-center gap-1 text-[#C81E1E] dark:text-[#FF6060] font-bold">
                        <Droplets className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{profile.blood_group}</span>
                      </span>
                    ) : (
                      <span className="text-[var(--text-muted)]">{t('profile.notSet')}</span>
                    )}
                  </dd>
                </div>

                <div className="min-w-0 text-center">
                  <dt className="text-[11px] sm:text-xs font-bold text-[var(--text-muted)] truncate">
                    {t('profile.heightLabel')}
                  </dt>
                  <dd className="mt-1 text-xs font-bold text-[var(--text-primary)] tabular-nums truncate">
                    {displayHeight ? (
                      <span>{displayHeight}</span>
                    ) : (
                      <span className="text-[var(--text-muted)]">{t('profile.notSet')}</span>
                    )}
                  </dd>
                </div>

                <div className="min-w-0 text-right">
                  <dt className="text-[11px] sm:text-xs font-bold text-[var(--text-muted)] truncate">
                    {t('profile.weightLabel')}
                  </dt>
                  <dd className="mt-1 text-xs font-bold text-[var(--text-primary)] tabular-nums truncate">
                    {displayWeight ? (
                      <span>{displayWeight}</span>
                    ) : (
                      <span className="text-[var(--text-muted)]">{t('profile.notSet')}</span>
                    )}
                  </dd>
                </div>
              </div>

              <div className="flex items-start justify-between gap-4 py-2.5">
                <dt className="text-xs font-bold text-[var(--text-muted)] shrink-0 pt-0.5">
                  {t('profile.addressLabel')}
                </dt>
                <dd className="text-right text-xs font-bold text-[var(--text-primary)] break-words max-w-[65%]">
                  {profile.address?.trim() ? (
                    <span>{profile.address.trim()}</span>
                  ) : (
                    <span className="text-[var(--text-muted)]">{t('profile.notSet')}</span>
                  )}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-xs font-bold text-[var(--text-muted)]">{t('profile.emergencyNameLabel')}</dt>
                <dd className="text-right text-xs font-bold text-[var(--text-primary)]">
                  {profile.emergency_contact_name ? (
                    <span>{profile.emergency_contact_name}</span>
                  ) : (
                    <span className="text-[var(--text-muted)]">{t('profile.notSet')}</span>
                  )}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-4 pt-2.5">
                <dt className="text-xs font-bold text-[var(--text-muted)]">{t('profile.emergencyPhoneLabel')}</dt>
                <dd className="text-right text-xs font-bold text-[var(--text-primary)] tabular-nums">
                  {displayEmergencyPhone ? (
                    <span>{displayEmergencyPhone}</span>
                  ) : (
                    <span className="text-[var(--text-muted)]">{t('profile.notSet')}</span>
                  )}
                </dd>
              </div>
            </dl>
          </motion.section>
        </div>

        <div className="space-y-4 xl:col-span-7">
          {/* 3. Job Details Section */}
          <motion.section
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, delay: 0.06 }}
            className="rounded-card glossy-card p-5"
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-2 min-w-0">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-chip bg-[#0C0E12] text-[#B8FF35]">
                  <Briefcase className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="flex items-center gap-1.5 min-w-0">
                  <h2 className="text-sm sm:text-base font-bold tracking-tight text-[var(--text-primary)] truncate">
                    {t('profile.jobDetailsHeading')}
                  </h2>
                  <InfoHintButton
                    title={t('profile.jobInfoTitle')}
                    body={t('profile.jobInfoBody')}
                    ariaLabel={t('profile.jobInfoTitle')}
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={openJobEditSheet}
                className="btn-sm inline-flex shrink-0 items-center gap-1.5 rounded-control glossy-subcard px-3.5 py-1.5 text-[var(--text-primary)] hover:border-[#75E900]/50 active:scale-[0.98] transition-[transform,opacity,background-color,color,border-color]"
              >
                <Pencil className="h-3.5 w-3.5 text-accent-neon" aria-hidden="true" />
                <span>{t('profile.editDetailsBtn')}</span>
              </button>
            </div>

            <dl className="divide-y divide-[var(--border-subtle)] text-sm">
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-xs font-bold text-[var(--text-muted)]">{t('profile.workerId')}</dt>
                <dd className="text-right font-bold text-[var(--text-primary)] tabular-nums">
                  {displayWorkerId || <span className="text-[var(--text-muted)]">{t('profile.notSet')}</span>}
                </dd>
              </div>

              <div className="flex items-start justify-between gap-4 py-2.5">
                <dt className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-muted)] pt-0.5">
                  <span>{t('profile.joinDate')}</span>
                  <InfoHintButton
                    title={t('profile.joinDateInfoTitle')}
                    body={t('profile.joinDateInfoBody')}
                    ariaLabel={t('profile.joinDateInfoTitle')}
                  />
                </dt>
                <dd className="text-right">
                  <div className="font-bold text-[var(--text-primary)] tabular-nums">
                    {formatDateLocalized(profile.join_date, language)}
                  </div>
                  {serviceTenureText && (
                    <div className="mt-0.5 text-[11px] font-semibold text-accent-neon tabular-nums">
                      {t('profile.serviceTenureLabel')}: {serviceTenureText}
                    </div>
                  )}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-xs font-bold text-[var(--text-muted)]">{t('profile.designationLabel')}</dt>
                <dd className="text-right font-bold text-accent-neon">{designationDisplay}</dd>
              </div>

              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-xs font-bold text-[var(--text-muted)]">{t('profile.factory')}</dt>
                <dd className="text-right font-bold text-[var(--text-primary)]">
                  {profile.branch ? `${selectedCompany?.name ?? ''} · ${profile.branch}` : (selectedCompany?.name ?? t('profile.notSet'))}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-xs font-bold text-[var(--text-muted)]">
                  {language === 'bn' ? 'চাকরির ধরন' : 'Category'}
                </dt>
                <dd className="text-right text-xs font-bold text-[var(--text-primary)]">
                  {normalizeEmploymentCategory(profile.employment_category) === 'employee'
                    ? language === 'bn'
                      ? 'কর্মকর্তা / স্টাফ'
                      : 'Employee / Staff'
                    : language === 'bn'
                      ? 'শ্রমিক'
                      : 'Worker'}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-xs font-bold text-[var(--text-muted)]">{t('profile.wageSchedule')}</dt>
                <dd className="text-right text-xs font-bold text-[var(--text-primary)]">
                  <span>
                    {profileCategory === 'employee'
                      ? activeScheduleId === 'rmg-2026'
                        ? language === 'bn'
                          ? '২০২৬ খসড়া তফসিল-খ (কর্মচারী)'
                          : '2026 Draft Schedule "Kha" (Employee)'
                        : language === 'bn'
                          ? '২০২৩ গেজেট তফসিল-খ (কর্মচারী)'
                          : '2023 Gazette Schedule "Kha" (Employee)'
                      : language === 'bn'
                        ? activeScheduleMeta.label_bn
                        : activeScheduleMeta.label_en}
                  </span>
                  {(isDraftWageScheduleId(activeScheduleId) ||
                    activeCategoryScheduleMeta.isUnverified) && (
                    <span
                      className={getAppBadgeClass(
                        activeCategoryScheduleMeta.isUnverified ? 'caution' : 'warning',
                        'ml-1.5 align-middle'
                      )}
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full bg-current opacity-85 shrink-0"
                        aria-hidden="true"
                      />
                      <span>
                        {activeCategoryScheduleMeta.isUnverified
                          ? language === 'bn'
                            ? 'অযাচাইকৃত'
                            : 'Unverified'
                          : language === 'bn'
                            ? 'খসড়া প্রস্তাব'
                            : 'Draft Proposal'}
                      </span>
                    </span>
                  )}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-xs font-bold text-[var(--text-muted)] shrink-0">{t('profile.grade')}</dt>
                <dd className="flex items-center justify-end gap-2 min-w-0 text-right">
                  <span
                    className={`h-6 min-w-[26px] px-1.5 rounded-badge inline-flex items-center justify-center text-[10px] font-black tracking-tight shrink-0 tabular-nums ${activeGradeRank.chipClass}`}
                    aria-hidden="true"
                  >
                    {activeGradeRank.chipText}
                  </span>
                  <span className={`font-bold truncate ${activeGradeRank.textClass}`}>
                    {gradeName}
                  </span>
                </dd>
              </div>

              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-xs font-bold text-[var(--text-muted)]">
                  {profileGradeIsUnverifiedContract
                    ? t('onboarding.contractGrossSalaryLabel')
                    : t('profile.baseSalaryField')}
                </dt>
                <dd className="text-right font-bold text-[var(--text-primary)] tabular-nums">
                  {formatCurrencyBDT(displayBaseSalary, language)}
                  {profileGradeIsUnverifiedContract && (
                    <span className={getAppBadgeClass('caution', 'ml-1.5 align-middle')}>
                      {t('profile.contractCompensationBadge')}
                    </span>
                  )}
                </dd>
              </div>

              {profileGradeIsUnverifiedContract && (
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-xs font-bold text-[var(--text-muted)]">
                    {t('profile.contractBasicWageField')}
                  </dt>
                  <dd className="text-right text-xs font-bold text-[var(--text-primary)] tabular-nums">
                    {profileHasContractBasic ? (
                      formatCurrencyBDT(profile.contract_basic_wage as number, language)
                    ) : (
                      <span className="text-amber-700 dark:text-amber-300 font-semibold">
                        {t('profile.notEnteredContractBasic')}
                      </span>
                    )}
                  </dd>
                </div>
              )}

              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-xs font-bold text-[var(--text-muted)]">{t('profile.customOtField')}</dt>
                <dd className="text-right font-bold tabular-nums">
                  {profileOtNeedsContractInfo ? (
                    <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                      {t('profile.otRequiresContractInfoShort')}
                    </span>
                  ) : (
                    <span className="text-accent-neon">
                      {formatCurrencyBDT(effectiveOtRate, language, 2)}
                    </span>
                  )}
                </dd>
              </div>

              {displayDearnessAllowance > 0 && (
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-xs font-bold text-[var(--text-muted)]">
                    {t('profile.dearnessAllowanceLabel')}
                  </dt>
                  <dd className="text-right font-bold text-[var(--text-primary)] tabular-nums">
                    {formatCurrencyBDT(displayDearnessAllowance, language)}
                  </dd>
                </div>
              )}

              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-xs font-bold text-[var(--text-muted)]">
                  {t('profile.factoryPolicyHeading')}
                </dt>
                <dd className="text-right text-xs font-bold text-[var(--text-primary)] tabular-nums">
                  {formatCurrencyBDT(configuredSnack, language)} / {formatCurrencyBDT(configuredNight, language)}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-xs font-bold text-[var(--text-muted)]">
                  {t('profile.attendanceBonusLabel')}
                </dt>
                <dd className="text-right font-bold text-[var(--text-primary)] tabular-nums">
                  {formatCurrencyBDT(displayAttendanceBonus, language)}
                </dd>
              </div>

              {profileCategory === 'employee' && (
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-xs font-bold text-[var(--text-muted)]">
                    {t('profile.contractFestivalBonusField')}
                  </dt>
                  <dd className="text-right font-bold text-[var(--text-primary)] tabular-nums">
                    {formatCurrencyBDT(displayFestivalBonus, language)}
                  </dd>
                </div>
              )}

              <div className="flex items-center justify-between gap-4 pt-2.5">
                <dt className="text-xs font-bold text-[var(--text-muted)]">{t('profile.targetBonusField')}</dt>
                <dd className="text-right font-bold text-[var(--text-primary)] tabular-nums">
                  {formatCurrencyBDT(displayTargetBonus, language)}
                </dd>
              </div>
            </dl>

            {upcomingCompVersion && (
              <div className="mt-3 rounded-card border border-[#B8FF35]/40 bg-[#B8FF35]/10 px-3.5 py-2.5 space-y-1">
                <p className="text-xs font-bold text-[var(--text-primary)]">
                  {language === 'bn'
                    ? `আসন্ন বেতন/রেট পরিবর্তন (${formatDateLocalized(upcomingCompVersion.effective_from, language)} থেকে)`
                    : `Upcoming Compensation Change (from ${formatDateLocalized(upcomingCompVersion.effective_from, language)})`}
                </p>
                <p className="text-[11px] font-medium text-[var(--text-secondary)] leading-relaxed tabular-nums">
                  {[
                    upcomingCompVersion.compensation.base_salary != null
                      ? `${language === 'bn' ? 'বেতন' : 'Salary'} ${formatCurrencyBDT(upcomingCompVersion.compensation.base_salary, language)}`
                      : null,
                    upcomingCompVersion.compensation.custom_ot_rate != null
                      ? `OT ${formatCurrencyBDT(upcomingCompVersion.compensation.custom_ot_rate, language, 2)}`
                      : null,
                    upcomingCompVersion.allowances.snack_bill_amount != null
                      ? `${language === 'bn' ? 'নাস্তা' : 'Snack'} ${formatCurrencyBDT(upcomingCompVersion.allowances.snack_bill_amount, language)}`
                      : null,
                    upcomingCompVersion.allowances.night_bill_amount != null
                      ? `${language === 'bn' ? 'নাইট' : 'Night'} ${formatCurrencyBDT(upcomingCompVersion.allowances.night_bill_amount, language)}`
                      : null,
                    upcomingCompVersion.compensation.attendance_bonus != null && upcomingCompVersion.compensation.attendance_bonus > 0
                      ? `${language === 'bn' ? 'হাজিরা বোনাস' : 'Att. Bonus'} ${formatCurrencyBDT(upcomingCompVersion.compensation.attendance_bonus, language)}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
            )}

            {(profileContractBasicMissing || profileOtNeedsContractInfo) && (
              <div className="mt-3 rounded-card border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 space-y-1">
                {profileContractBasicMissing && (
                  <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-200 leading-relaxed">
                    {t('profile.missingContractDetailsBanner')}
                  </p>
                )}
                {profileOtNeedsContractInfo && (
                  <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-200 leading-relaxed">
                    {t('onboarding.otRequiresContractInfoNotice')}
                  </p>
                )}
              </div>
            )}

            <div className="mt-4 pt-3 border-t border-[var(--border-subtle)] space-y-2">
              <Link
                to="/tools?tab=milestones"
                className="btn-md w-full rounded-control glossy-subcard px-3.5 py-2.5 flex items-center justify-between gap-2.5 hover:border-[#75E900]/50 active:scale-[0.99] transition-[transform,opacity,background-color,color,border-color]"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-chip bg-[#0C0E12] text-[#B8FF35]">
                    <TrendingUp className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <span className="text-xs sm:text-[13px] font-bold text-[var(--text-primary)] truncate">
                    {language === 'bn'
                      ? 'ইনক্রিমেন্ট, লোন ও ডকুমেন্ট ভল্ট'
                      : 'Increment, Loans & Document Vault'}
                  </span>
                </span>
                <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
              </Link>
              <Link
                to="/settlement"
                className="btn-md w-full rounded-control glossy-subcard px-3.5 py-2.5 flex items-center justify-between gap-2.5 hover:border-[#75E900]/50 active:scale-[0.99] transition-[transform,opacity,background-color,color,border-color]"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-chip bg-[#0C0E12] text-[#B8FF35]">
                    <Scale className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <span className="text-xs sm:text-[13px] font-bold text-[var(--text-primary)] truncate">
                    {t('settlement.openFromProfileBtn')}
                  </span>
                </span>
                <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
              </Link>
            </div>
          </motion.section>

          {/* 4. Account & Security Section */}
          <motion.section
            id="account-security"
            ref={securitySectionRef}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, delay: 0.09 }}
            className={`scroll-mt-20 rounded-card glossy-card p-5 transition-colors duration-200 ${
              securityHighlighted
                ? 'ring-2 ring-[#67C500] dark:ring-[#B8FF35]'
                : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-2 min-w-0">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-chip bg-[#0C0E12] text-[#B8FF35]">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="flex items-center gap-1.5 min-w-0">
                  <h2 className="text-sm sm:text-base font-bold tracking-tight text-[var(--text-primary)] truncate">
                    {t('profile.accountSecurityHeading')}
                  </h2>
                  <InfoHintButton
                    title={t('profile.accountSecurityInfoTitle')}
                    body={t('profile.accountSecurityInfoBody')}
                    ariaLabel={t('profile.accountSecurityInfoTitle')}
                  />
                </div>
              </div>

              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[var(--text-secondary)] shrink-0">
                {isSupabaseReady ? (
                  <Cloud className="h-3.5 w-3.5 text-accent-neon shrink-0" aria-hidden="true" />
                ) : (
                  <HardDrive className="h-3.5 w-3.5 text-accent-neon shrink-0" aria-hidden="true" />
                )}
                <span className="hidden sm:inline">
                  {isSupabaseReady ? t('profile.syncModeCloud') : t('profile.syncModeLocal')}
                </span>
              </span>
            </div>

            {isDemoAccount && (
              <div className="mt-3 rounded-card border border-[#FFB86C]/45 bg-[#FF8A24]/10 p-3.5 space-y-3">
                <p className="text-xs font-bold leading-relaxed text-[#9A4200] dark:text-[#FFCA95]">
                  {t('profile.demoSecurityNotice')}
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleCreateRealAccount()}
                    className="btn-sm liquid-neon-btn px-3 py-2 flex items-center justify-center gap-1.5"
                  >
                    <UserPlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{t('auth.signupTab')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSwitchAccount()}
                    className="btn-sm rounded-control glossy-subcard px-3 py-2 text-[var(--text-primary)] flex items-center justify-center gap-1.5 hover:border-[#75E900]/50 active:scale-[0.98] transition-[transform,opacity,background-color,color,border-color]"
                  >
                    <LogIn className="h-3.5 w-3.5 text-accent-neon shrink-0" aria-hidden="true" />
                    <span className="truncate">{t('auth.loginTab')}</span>
                  </button>
                </div>
              </div>
            )}

            <div className="divide-y divide-[var(--border-subtle)] text-sm">
              {/* Row 1: Login Email + Change Email */}
              <div className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-[var(--text-muted)]">
                    {t('profile.loginEmailLabel')}
                  </p>
                  <p className="mt-0.5 text-xs sm:text-[13px] font-bold text-[var(--text-primary)] [overflow-wrap:anywhere]">
                    {user?.email || t('profile.notSet')}
                  </p>
                  {pendingEmail && (
                    <p className="mt-1 text-[11px] font-bold text-[#B84E00] dark:text-[#FFA754] break-all">
                      {t('profile.emailConfirmationPendingNote', { email: pendingEmail })}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={openChangeEmailSheet}
                  disabled={isDemoAccount}
                  className="btn-sm inline-flex shrink-0 items-center gap-1.5 rounded-control glossy-subcard px-3.5 py-1.5 text-[var(--text-primary)] hover:border-[#75E900]/50 active:scale-[0.98] transition-[transform,opacity,background-color,color,border-color] disabled:opacity-45 disabled:pointer-events-none"
                >
                  <Mail className="h-3.5 w-3.5 text-accent-neon" aria-hidden="true" />
                  <span>{t('profile.changeEmailBtn')}</span>
                </button>
              </div>

              {/* Row 2: Password + Change Password */}
              <div className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-[var(--text-muted)]">
                    {t('profile.passwordSecurityLabel')}
                  </p>
                  <p className="mt-0.5 text-xs font-bold text-[var(--text-secondary)]">
                    {hasAccountPassword || isDemoAccount
                      ? t('profile.passwordProtectedHint')
                      : t('profile.passwordUnsetHint')}
                  </p>
                  {isSupabaseReady && !isDemoAccount && user?.email && (
                    <button
                      type="button"
                      onClick={() => void handleSendResetEmail()}
                      disabled={isSendingReset}
                      className="mt-1 inline-flex items-center text-[11px] font-bold text-accent-neon hover:underline disabled:opacity-50"
                    >
                      {t('profile.sendResetEmailBtn')}
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={openChangePasswordSheet}
                  disabled={isDemoAccount}
                  className="btn-sm inline-flex shrink-0 items-center gap-1.5 rounded-control glossy-subcard px-3.5 py-1.5 text-[var(--text-primary)] hover:border-[#75E900]/50 active:scale-[0.98] transition-[transform,opacity,background-color,color,border-color] disabled:opacity-45 disabled:pointer-events-none"
                >
                  <KeyRound className="h-3.5 w-3.5 text-accent-neon" aria-hidden="true" />
                  <span>
                    {hasAccountPassword || isDemoAccount
                      ? t('profile.changePasswordBtn')
                      : t('profile.setPasswordBtn')}
                  </span>
                </button>
              </div>

              {/* Row 3: Reminders & Push Alerts */}
              <div className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-[var(--text-muted)]">
                    {t('profile.remindersManageBtn')}
                  </p>
                  <p className="mt-0.5 text-xs font-bold text-accent-neon tabular-nums">
                    {t('profile.remindersActiveCount', {
                      active: formatNumberLocalized(activeReminderCount, language),
                    })}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRemindersSheetOpen(true)}
                  className="btn-sm inline-flex shrink-0 items-center gap-1.5 rounded-control glossy-subcard px-3.5 py-1.5 text-[var(--text-primary)] hover:border-[#75E900]/50 active:scale-[0.98] transition-[transform,opacity,background-color,color,border-color]"
                >
                  <Bell className="h-4 w-4 text-accent-neon" aria-hidden="true" />
                  <span>{t('profile.editDetailsBtn')}</span>
                </button>
              </div>
            </div>

            {/* Row 4: Data Backup Export & Account Switch / Sign Out */}
            <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleExportBackup}
                className="btn-md rounded-control glossy-subcard px-3 py-2 text-[var(--text-primary)] flex items-center justify-center gap-1.5 hover:border-[#75E900]/50 active:scale-[0.98] transition-[transform,opacity,background-color,color,border-color]"
              >
                <Download className="h-4 w-4 text-accent-neon shrink-0" aria-hidden="true" />
                <span className="truncate">{t('profile.exportBackupBtn')}</span>
              </button>

              <button
                type="button"
                onClick={() => setLogoutSheetOpen(true)}
                className="btn-md rounded-control glossy-subcard px-3 py-2 text-[#C81E1E] dark:text-[#FF7070] flex items-center justify-center gap-1.5 hover:border-[#FF4545]/50 active:scale-[0.98] transition-[transform,opacity,background-color,color,border-color]"
              >
                <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{t('profile.switchOrSignOutBtn')}</span>
              </button>
            </div>
            <p className="mt-2.5 text-[11px] font-medium leading-relaxed text-[var(--text-secondary)]">
              {t('profile.backupContentsHint')}
            </p>

            {/* Row 5: Multi-Device Session Security & Account Deletion Request */}
            {!isDemoAccount && (
              <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] space-y-2">
                <button
                  type="button"
                  disabled={revokingSessions}
                  onClick={async () => {
                    setRevokingSessions(true);
                    const res = await signOutOtherDevices(isDemoAccount);
                    setRevokingSessions(false);
                    if (res.ok) {
                      toast.success(
                        language === 'bn'
                          ? 'অন্য সব ডিভাইস থেকে সফলভাবে লগআউট করা হয়েছে।'
                          : 'Signed out from all other devices.'
                      );
                    } else {
                      toast.error(
                        res.message ||
                          (language === 'bn'
                            ? 'অন্যান্য সেশন বন্ধ করা যায়নি।'
                            : 'Could not revoke other sessions.')
                      );
                    }
                  }}
                  className="btn-sm w-full min-h-[42px] rounded-control glossy-subcard px-3.5 flex items-center justify-between gap-2 text-[var(--text-primary)] hover:border-[#75E900]/50 disabled:opacity-50"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Smartphone className="h-4 w-4 text-accent-neon shrink-0" aria-hidden="true" />
                    <span className="truncate text-xs font-bold">
                      {revokingSessions
                        ? language === 'bn'
                          ? 'লগআউট হচ্ছে...'
                          : 'Signing out others...'
                        : language === 'bn'
                          ? 'অন্যান্য সব ডিভাইস থেকে লগআউট'
                          : 'Sign Out All Other Devices'}
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-[var(--text-muted)] shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setDeleteConfirmText('');
                    setDeleteReason('');
                    setDeleteSheetOpen(true);
                  }}
                  className="btn-sm w-full min-h-[42px] rounded-control border border-[#FF4545]/35 bg-[#FF4545]/[0.07] px-3.5 flex items-center justify-between gap-2 text-[#C81E1E] dark:text-[#FF7070] hover:bg-[#FF4545]/15"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate text-xs font-bold">
                      {language === 'bn'
                        ? 'অ্যাকাউন্ট ডিলিট করার অনুরোধ'
                        : 'Request Account Deletion'}
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0" />
                </button>
              </div>
            )}
          </motion.section>

          {/* 5. Personal Date-Effective Workplace Settings (Phase 4.4) */}
          <WorkplaceSettingsSection />
        </div>
      </div>

      {/* BottomSheet: Edit Personal Details */}
      <BottomSheet
        isOpen={personalEditOpen}
        onClose={() => setPersonalEditOpen(false)}
        title={t('profile.editPersonalTitle')}
        titleExtra={
          <InfoHintButton
            title={t('profile.personalInfoTitle')}
            body={t('profile.personalInfoBody')}
            ariaLabel={t('profile.personalInfoTitle')}
          />
        }
        historyId="profile-personal-edit"
        onRestore={() => {
          if (!personalEditOpen) openPersonalEditSheet();
        }}
      >
        <form onSubmit={handleSavePersonalDetails} className="space-y-3.5">
          <div>
            <label htmlFor="edit-name" className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
              {t('profile.fullNameLabel')}
            </label>
            <div className="relative">
              <input
                id="edit-name"
                type="text"
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  if (personalErrors.full_name) {
                    setPersonalErrors((prev) => ({ ...prev, full_name: undefined }));
                  }
                }}
                className="app-input pr-9"
              />
              {fullName.trim().length > 0 && <FilledCheckBadge />}
            </div>
            {personalErrors.full_name && (
              <p className="mt-1 text-[11px] font-semibold text-red-600 dark:text-red-400">
                {t('profile.errFullNameRequired')}
              </p>
            )}
          </div>

          <div>
            <span className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5">
              {t('profile.genderLabel')}
            </span>
            <GenderSelector value={gender} onChange={setGender} />
          </div>

          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <div className="flex flex-col justify-end min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
                <label
                  htmlFor="edit-blood-group"
                  className="text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] leading-tight"
                >
                  {t('profile.bloodGroupLabel')}
                </label>
                <OptionalBadge label={t('profile.optionalTag')} />
              </div>
              <ModernSelect
                id="edit-blood-group"
                value={bloodGroup}
                onChange={setBloodGroup}
                options={bloodGroupOptions}
                ariaLabel={t('profile.bloodGroupLabel')}
                showSelectedCheck
              />
            </div>

            <div className="flex flex-col justify-end min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
                <label
                  htmlFor="edit-height"
                  className="text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] leading-tight"
                >
                  {t('profile.heightLabel')}
                </label>
                <OptionalBadge label={t('profile.optionalTag')} />
              </div>
              <div className="relative">
                <input
                  id="edit-height"
                  type="text"
                  value={height}
                  onChange={(e) => setHeight(e.target.value)}
                  placeholder={t('profile.heightPlaceholder')}
                  className="app-input pr-8"
                />
                {height.trim().length > 0 && <FilledCheckBadge />}
              </div>
            </div>

            <div className="flex flex-col justify-end min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
                <label
                  htmlFor="edit-weight"
                  className="text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] leading-tight"
                >
                  {t('profile.weightLabel')}
                </label>
                <OptionalBadge label={t('profile.optionalTag')} />
              </div>
              <div className="relative">
                <input
                  id="edit-weight"
                  type="number"
                  min="1"
                  max="300"
                  step="0.5"
                  value={weight}
                  onChange={(e) => {
                    setWeight(e.target.value);
                    if (personalErrors.weight) {
                      setPersonalErrors((prev) => ({ ...prev, weight: undefined }));
                    }
                  }}
                  placeholder={t('profile.weightPlaceholder')}
                  className="app-input pr-8 tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                {weight.trim() !== '' && Number(weight) > 0 && <FilledCheckBadge />}
              </div>
              {personalErrors.weight && (
                <p className="mt-1 text-[10.5px] font-semibold text-red-600 dark:text-red-400">
                  {t('profile.errWeightInvalid')}
                </p>
              )}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label htmlFor="edit-address" className="text-xs font-bold text-[var(--text-secondary)]">
                {t('profile.addressLabel')}
              </label>
              <OptionalBadge label={t('profile.optionalTag')} />
            </div>
            <div className="relative">
              <textarea
                id="edit-address"
                rows={2}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder={t('profile.addressPlaceholder')}
                className="app-input min-h-[72px] resize-none pr-9"
              />
              {address.trim().length > 0 && <FilledCheckBadge positionClass="top-3 right-2.5" />}
            </div>
          </div>

          <div className="border-t border-[var(--border-subtle)] pt-3">
            <p className="text-xs font-bold text-[var(--text-muted)] mb-2">
              {t('profile.emergencyHeading')}
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col justify-end">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label
                    htmlFor="edit-emergency-name"
                    className="text-xs font-bold leading-snug text-[var(--text-secondary)]"
                  >
                    {t('profile.emergencyNameLabel')}
                  </label>
                  <OptionalBadge label={t('profile.optionalTag')} />
                </div>
                <div className="relative">
                  <input
                    id="edit-emergency-name"
                    type="text"
                    value={emergencyName}
                    onChange={(e) => setEmergencyName(e.target.value)}
                    className="app-input pr-9"
                  />
                  {emergencyName.trim().length > 0 && <FilledCheckBadge />}
                </div>
              </div>
              <div className="flex flex-col justify-end">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label
                    htmlFor="edit-emergency-phone"
                    className="text-xs font-bold leading-snug text-[var(--text-secondary)]"
                  >
                    {t('profile.emergencyPhoneLabel')}
                  </label>
                  <OptionalBadge label={t('profile.optionalTag')} />
                </div>
                <div className="relative">
                  <input
                    id="edit-emergency-phone"
                    type="tel"
                    value={emergencyPhone}
                    onChange={(e) => {
                      setEmergencyPhone(e.target.value);
                      if (personalErrors.emergency_contact_phone) {
                        setPersonalErrors((prev) => ({
                          ...prev,
                          emergency_contact_phone: undefined,
                        }));
                      }
                    }}
                    placeholder="017XX-XXXXXX"
                    className="app-input pr-9 tabular-nums"
                  />
                  {emergencyPhone.trim().length > 0 && <FilledCheckBadge />}
                </div>
              </div>
              {personalErrors.emergency_contact_phone && (
                <p className="sm:col-span-2 -mt-1.5 text-[11px] font-semibold text-red-600 dark:text-red-400">
                  {t('profile.errEmergencyPhoneInvalid')}
                </p>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={isSavingPersonal}
            aria-busy={isSavingPersonal}
            className={`btn-md w-full liquid-neon-btn px-4 py-3 flex items-center justify-center disabled:opacity-60 ${
              isSavingPersonal ? 'btn-loading-active' : ''
            }`}
          >
            <ActionLoadingContent
              loading={isSavingPersonal}
              loadingText={t('common.saving')}
            >
              {t('profile.saveProfile')}
            </ActionLoadingContent>
          </button>
        </form>
      </BottomSheet>

      {/* BottomSheet: Edit Job Details */}
      <BottomSheet
        isOpen={jobEditOpen}
        onClose={() => setJobEditOpen(false)}
        title={t('profile.editJobTitle')}
        titleExtra={
          <InfoHintButton
            title={t('profile.jobInfoTitle')}
            body={t('profile.jobInfoBody')}
            ariaLabel={t('profile.jobInfoTitle')}
          />
        }
        historyId="profile-job-edit"
        onRestore={() => {
          if (!jobEditOpen) openJobEditSheet();
        }}
      >
        <form onSubmit={handleSaveJobDetails} className="space-y-3.5">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label
                htmlFor="edit-worker-id"
                className="text-xs font-bold text-[var(--text-secondary)]"
              >
                {t('profile.workerId')}
              </label>
              <OptionalBadge label={t('profile.optionalTag')} />
            </div>
            <div className="relative">
              <input
                id="edit-worker-id"
                type="text"
                value={workerId}
                onChange={(e) => setWorkerId(e.target.value)}
                placeholder={t('onboarding.workerIdPlaceholder')}
                className="app-input pr-9 tabular-nums"
              />
              {workerId.trim().length > 0 && <FilledCheckBadge />}
            </div>
          </div>

          <div>
            <label
              htmlFor="edit-join-date"
              className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
            >
              {t('profile.joinDate')}
            </label>
            <SmartDateInput
              id="edit-join-date"
              value={joinDate}
              onChange={(val) => {
                setJoinDate(val);
                if (jobErrors.join_date) {
                  setJobErrors((prev) => ({ ...prev, join_date: undefined }));
                }
              }}
              language={language}
              maxDate={getTodayIsoDate()}
              ariaLabel={t('profile.joinDate')}
            />
            {jobErrors.join_date && (
              <p className="mt-1 text-[11px] font-semibold text-red-600 dark:text-red-400">
                {jobErrors.join_date === 'required'
                  ? t('profile.errJoinDateRequired')
                  : jobErrors.join_date === 'future_date'
                    ? t('profile.errJoinDateFuture')
                    : t('profile.errJoinDateInvalid')}
              </p>
            )}
            {!jobErrors.join_date &&
              earliestHistoryDate &&
              joinDate.trim() > earliestHistoryDate && (
                <p className="mt-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300 leading-snug">
                  {t('profile.joinDateAfterHistoryWarning', {
                    date: formatDateLocalized(earliestHistoryDate, language),
                  })}
                </p>
              )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col justify-end">
              <label
                htmlFor="edit-factory"
                className="block text-xs font-bold leading-snug text-[var(--text-secondary)] mb-1"
              >
                {t('profile.factory')}
              </label>
              <ModernSelect
                id="edit-factory"
                value={companyId}
                onChange={(nextId) => {
                  setCompanyId(nextId);
                  const comp = companies.find((c) => c.id === nextId);
                  setBranch(comp?.branches[0] ?? '');
                }}
                options={companyOptions}
                searchable
                searchPlaceholder={t('onboarding.searchCompanyPlaceholder')}
                emptyText={t('onboarding.noCompanyFound')}
                ariaLabel={t('profile.factory')}
                showSelectedCheck
                onAddCustom={handleAddCustomFactory}
                customAddLabel={t('profile.addCustomBtn')}
                customAddInputPlaceholder={t('profile.customFactoryPlaceholder')}
                customAddConfirmLabel={t('profile.addBtn')}
              />
            </div>

            <div className="flex flex-col justify-end">
              <label
                htmlFor="edit-branch"
                className="block text-xs font-bold leading-snug text-[var(--text-secondary)] mb-1"
              >
                {t('profile.branch')}
              </label>
              {branchOptions.length > 0 ? (
                <ModernSelect
                  id="edit-branch"
                  value={branch}
                  onChange={setBranch}
                  options={branchOptions}
                  placeholder={t('onboarding.branchPlaceholder')}
                  searchable
                  searchPlaceholder={t('profile.searchBranchPlaceholder')}
                  ariaLabel={t('profile.branch')}
                  showSelectedCheck
                  onAddCustom={handleAddCustomBranch}
                  customAddLabel={t('profile.addCustomBtn')}
                  customAddInputPlaceholder={t('profile.customBranchPlaceholder')}
                  customAddConfirmLabel={t('profile.addBtn')}
                />
              ) : (
                <input
                  id="edit-branch"
                  type="text"
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  placeholder={t('onboarding.branchPlaceholder')}
                  className="app-input"
                />
              )}
            </div>
          </div>

          {/* Wage Schedule Switcher */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label
                htmlFor="edit-schedule"
                className="block text-xs font-bold text-[var(--text-secondary)]"
              >
                {t('profile.wageSchedule')}
              </label>
              <span
                className={getAppBadgeClass(
                  getScheduleBadgeTone(formCategoryScheduleMeta),
                  'gap-1.5 text-left'
                )}
              >
                {formCategoryScheduleMeta.isLegallyEffective ? (
                  <ShieldCheck className="h-3 w-3 shrink-0 stroke-[2.4]" aria-hidden="true" />
                ) : (
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-current opacity-85 shrink-0"
                    aria-hidden="true"
                  />
                )}
                <span>
                  {language === 'bn'
                    ? formCategoryScheduleMeta.statusLabelBn
                    : formCategoryScheduleMeta.statusLabelEn}
                </span>
              </span>
            </div>
            <ModernSelect
              id="edit-schedule"
              value={wageScheduleId}
              onChange={handleScheduleChange}
              options={scheduleOptions}
              ariaLabel={t('profile.wageSchedule')}
              showSelectedCheck
            />
            <p className="mt-1 text-[11px] font-medium text-[var(--text-muted)] leading-snug">
              {language === 'bn'
                ? formCategoryScheduleMeta.sourceBn
                : formCategoryScheduleMeta.sourceEn}
            </p>
            {formCategoryScheduleMeta.isDraft && !formCategoryScheduleMeta.isUnverified && (
              <div className="mt-1.5 space-y-0.5">
                <p className="text-[10.5px] font-bold text-amber-800 dark:text-amber-200 leading-snug line-clamp-2">
                  {t('profile.draft2026Banner')}
                </p>
                {formCategoryScheduleMeta.hasGrade4TransportDiscrepancy && (
                  <p className="text-[10.5px] font-medium text-amber-700 dark:text-amber-300 leading-snug">
                    {t('profile.draft2026Grade4TransportWarning')}
                  </p>
                )}
              </div>
            )}
            {formCategoryScheduleMeta.isUnverified && (
              <div className="mt-1.5 rounded-control border border-amber-500/45 bg-amber-500/12 px-3 py-2 space-y-1">
                <p className="text-[11px] font-bold text-amber-800 dark:text-amber-200 leading-snug">
                  {t('profile.unverified2026StaffTitle')}
                </p>
                <p className="text-[10.5px] font-medium text-amber-700 dark:text-amber-300 leading-snug">
                  {t('profile.unverified2026StaffBody')}
                </p>
              </div>
            )}
            {formCategoryScheduleMeta.isLegallyEffective && (
              <p className="mt-1 text-[10.5px] font-medium text-[var(--text-muted)] leading-snug">
                {t('profile.active2023ReferenceNote')}
              </p>
            )}
          </div>

          {/* Employment Category (Worker vs Employee/Staff) */}
          <div>
            <label
              htmlFor="edit-employment-category"
              className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
            >
              {language === 'bn' ? 'চাকরির ধরন (শ্রমিক / স্টাফ)' : 'Employment Category'}
            </label>
            <ModernSelect
              id="edit-employment-category"
              value={employmentCategory}
              onChange={handleEmploymentCategoryChange}
              options={employmentCategoryOptions}
              ariaLabel={language === 'bn' ? 'চাকরির ধরন' : 'Employment Category'}
              showSelectedCheck
            />
          </div>

          {/* Separate Wage Grade & Designation with Auto-Sync + (i) Info Buttons */}
          <div className="grid grid-cols-1 gap-3">
            <div>
              <div className="flex items-center gap-1.5 mb-1">
                <label
                  htmlFor="edit-grade"
                  className="text-xs font-bold text-[var(--text-secondary)]"
                >
                  {employmentCategory === 'employee'
                    ? t('profile.employeeGradeLabel')
                    : t('profile.grade')}
                </label>
                <InfoHintButton
                  title={t('profile.gradeInfoTitle')}
                  body={t('profile.gradeInfoBody')}
                  ariaLabel={t('profile.gradeInfoTitle')}
                />
              </div>
              <ModernSelect
                id="edit-grade"
                value={gradeId}
                onChange={handleEditGradeChange}
                options={gradeOptions}
                placeholder={
                  formCategoryScheduleMeta.isUnverified
                    ? t('profile.customContractGradePlaceholder')
                    : t('profile.selectCategoryGradePlaceholder')
                }
                emptyText={
                  formCategoryScheduleMeta.isUnverified
                    ? t('profile.unverified2026StaffEmptyGrades')
                    : undefined
                }
                searchable
                searchPlaceholder={t('profile.searchGradePlaceholder')}
                ariaLabel={
                  employmentCategory === 'employee'
                    ? t('profile.employeeGradeLabel')
                    : t('profile.grade')
                }
                showSelectedCheck
                onAddCustom={handleAddCustomGrade}
                customAddLabel={t('profile.addCustomBtn')}
                customAddInputPlaceholder={t('profile.customGradePlaceholder')}
                customAddConfirmLabel={t('profile.addBtn')}
              />
              {(gradeNeedsSelection || categorySwitchedNotice === 'requires_selection') && (
                <p className="mt-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300 leading-snug">
                  {t('profile.categoryGradeResetNotice')}
                </p>
              )}
              {categorySwitchedNotice === 'unverified_staff' && (
                <p className="mt-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300 leading-snug">
                  {t('profile.categorySwitchedUnverifiedNotice')}
                </p>
              )}
              {jobErrors.grade_id && (
                <p className="mt-1 text-[11px] font-semibold text-red-600 dark:text-red-400">
                  {jobErrors.grade_id === 'incompatible'
                    ? t('profile.errGradeIncompatible')
                    : t('profile.selectCategoryGradeRequired')}
                </p>
              )}
              {formCategoryScheduleMeta.isUnverified && !isCustomGradeId(gradeId) && (
                <p className="mt-1 text-[11px] font-medium text-[var(--text-secondary)] leading-snug">
                  {t('profile.customContractContinueHint')}
                </p>
              )}
            </div>

            <div>
              <div className="flex items-center gap-1.5 mb-1">
                <label
                  htmlFor="edit-designation"
                  className="text-xs font-bold text-[var(--text-secondary)]"
                >
                  {t('profile.designationLabel')}
                </label>
                <InfoHintButton
                  title={t('profile.designationInfoTitle')}
                  body={t('profile.designationInfoBody')}
                  ariaLabel={t('profile.designationInfoTitle')}
                />
              </div>
              <ModernSelect
                id="edit-designation"
                value={designationChoice}
                onChange={setDesignationChoice}
                options={designationOptions}
                searchable
                searchPlaceholder={t('profile.searchRolePlaceholder')}
                ariaLabel={t('profile.designationLabel')}
                showSelectedCheck
                onAddCustom={handleAddCustomDesignation}
                customAddLabel={t('profile.addCustomBtn')}
                customAddInputPlaceholder={t('profile.customDesignationPlaceholder')}
                customAddConfirmLabel={t('profile.addBtn')}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col justify-end">
              <div className="flex items-center gap-1.5 mb-1">
                <label
                  htmlFor="edit-base-salary"
                  className="text-xs font-bold leading-snug text-[var(--text-secondary)]"
                >
                  {formIsUnverifiedEmployeeContract
                    ? t('onboarding.contractGrossSalaryLabel')
                    : t('profile.baseSalaryField')}
                </label>
                <InfoHintButton
                  title={t('profile.baseSalaryInfoTitle')}
                  body={t('profile.baseSalaryInfoBody')}
                  ariaLabel={t('profile.baseSalaryInfoTitle')}
                />
              </div>
              <div className="relative">
                <input
                  id="edit-base-salary"
                  type="number"
                  min="0"
                  value={baseSalary}
                  onChange={(e) => {
                    markCompDirty('base_salary');
                    setBaseSalary(e.target.value);
                    if (jobErrors.base_salary) {
                      setJobErrors((prev) => ({ ...prev, base_salary: undefined }));
                    }
                  }}
                  className="app-input pr-9 font-semibold tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                {baseSalary.trim() !== '' && <FilledCheckBadge />}
              </div>
            </div>

            <div className="flex flex-col justify-end">
              <div className="flex items-center gap-1.5 mb-1">
                <label
                  htmlFor="edit-custom-ot"
                  className="text-xs font-bold leading-snug text-[var(--text-secondary)]"
                >
                  {t('profile.customOtField')}
                </label>
                <InfoHintButton
                  title={t('profile.customOtInfoTitle')}
                  body={t('profile.customOtInfoBody')}
                  ariaLabel={t('profile.customOtInfoTitle')}
                />
              </div>
              <div className="relative">
                <input
                  id="edit-custom-ot"
                  type="number"
                  min="0"
                  step="0.5"
                  placeholder={
                    formIsUnverifiedEmployeeContract
                      ? t('profile.otRequiresContractInfoShort')
                      : String(
                          calculateHourlyOtRate(
                            isCustomGradeId(gradeId)
                              ? buildCustomWageGrade(gradeId, Number(baseSalary) || 17000).basic_wage
                              : formGrades.find((g) => g.id === gradeId)?.basic_wage ??
                                  activeGrade.basic_wage,
                            null,
                            Number(dearnessAllowance) || 0
                          )
                        )
                  }
                  value={customOtRate}
                  onChange={(e) => {
                    otManuallyEditedRef.current = e.target.value.trim() !== '';
                    markCompDirty('custom_ot_rate');
                    setCustomOtRate(e.target.value);
                    if (jobErrors.custom_ot_rate) {
                      setJobErrors((prev) => ({ ...prev, custom_ot_rate: undefined }));
                    }
                  }}
                  className="app-input pr-9 font-semibold tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                {customOtRate.trim() !== '' && <FilledCheckBadge />}
              </div>
            </div>
            {(jobErrors.base_salary || jobErrors.custom_ot_rate) && (
              <div className="col-span-2 -mt-1.5 space-y-1">
                {jobErrors.base_salary && (
                  <p className="text-[10.5px] font-semibold text-red-600 dark:text-red-400">
                    {t('profile.errBaseSalaryInvalid')}
                  </p>
                )}
                {jobErrors.custom_ot_rate && (
                  <p className="text-[10.5px] font-semibold text-red-600 dark:text-red-400">
                    {t('profile.errOtRateInvalid')}
                  </p>
                )}
              </div>
            )}
            {chosenPresetGrade &&
              chosenPresetDefaultGross !== null &&
              chosenPresetDefaultOt !== null && (
                <div className="col-span-2 -mt-1 flex flex-wrap items-center justify-between gap-2 text-[10.5px] leading-snug">
                  <span className="font-medium text-[var(--text-muted)] tabular-nums">
                    {language === 'bn'
                      ? `ডিফল্ট: বেতন ${formatCurrencyBDT(chosenPresetDefaultGross, language, 0)} • OT ${formatCurrencyBDT(chosenPresetDefaultOt, language, 2)}/ঘণ্টা (${customOtRate.trim() === '' ? 'অটো' : 'কাস্টম সক্রিয়'})`
                      : `Default: Salary ${formatCurrencyBDT(chosenPresetDefaultGross, language, 0)} • OT ${formatCurrencyBDT(chosenPresetDefaultOt, language, 2)}/hr (${customOtRate.trim() === '' ? 'Auto' : 'Custom active'})`}
                  </span>
                  {isCompOverridingPresetDefault && (
                    <button
                      type="button"
                      onClick={() => {
                        otManuallyEditedRef.current = false;
                        setBaseSalary(String(chosenPresetDefaultGross));
                        setCustomOtRate('');
                        setFestivalBonus(String(chosenPresetGrade.basic_wage));
                        markCompDirty('base_salary', 'custom_ot_rate', 'festival_bonus');
                        setJobErrors((prev) => ({
                          ...prev,
                          base_salary: undefined,
                          custom_ot_rate: undefined,
                        }));
                      }}
                      className="font-bold text-[#3B8F00] dark:text-[#B8FF35] underline underline-offset-2 shrink-0"
                    >
                      {language === 'bn' ? 'ডিফল্টে ফিরুন' : 'Reset to default'}
                    </button>
                  )}
                </div>
              )}
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label
                htmlFor="edit-dearness-allowance"
                className="text-xs font-bold text-[var(--text-secondary)]"
              >
                {t('profile.dearnessAllowanceLabel')}
              </label>
              <OptionalBadge label={t('profile.optionalTag')} />
            </div>
            <div className="relative">
              <input
                id="edit-dearness-allowance"
                type="number"
                min="0"
                value={dearnessAllowance}
                onChange={(e) => {
                  markCompDirty('dearness_allowance');
                  setDearnessAllowance(e.target.value);
                  if (jobErrors.dearness_allowance) {
                    setJobErrors((prev) => ({ ...prev, dearness_allowance: undefined }));
                  }
                }}
                className="app-input pr-9 font-semibold tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              />
              {dearnessAllowance.trim() !== '' && <FilledCheckBadge />}
            </div>
            {jobErrors.dearness_allowance && (
              <p className="mt-1 text-[10.5px] font-semibold text-red-600 dark:text-red-400">
                {t('profile.errAmountInvalid')}
              </p>
            )}
          </div>

          {formIsUnverifiedEmployeeContract && (
            <div className="rounded-card border border-amber-500/35 bg-amber-500/8 p-3 space-y-3">
              <p className="text-[11px] font-bold text-amber-800 dark:text-amber-200 leading-snug">
                {t('onboarding.contractCompensationNotice')}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-y-1">
                <div className="flex flex-col gap-1 sm:row-span-3 sm:grid sm:grid-rows-subgrid sm:gap-y-1">
                  <label
                    htmlFor="edit-contract-basic"
                    className="block text-xs font-bold leading-snug text-[var(--text-secondary)] sm:self-end"
                  >
                    {t('profile.contractBasicWageField')}
                  </label>
                  <div className="relative">
                    <input
                      id="edit-contract-basic"
                      type="number"
                      min="0"
                      placeholder={t('onboarding.contractBasicWagePlaceholder')}
                      value={contractBasicWage}
                      onChange={(e) => {
                        markCompDirty('contract_basic_wage');
                        setContractBasicWage(e.target.value);
                      }}
                      className="app-input pr-9 font-semibold tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                    />
                    {contractBasicWage.trim() !== '' && <FilledCheckBadge />}
                  </div>
                  <p className="text-[10.5px] text-[var(--text-muted)] leading-snug">
                    {t('profile.contractBasicWageHint')}
                  </p>
                </div>

                <div className="flex flex-col gap-1 sm:row-span-3 sm:grid sm:grid-rows-subgrid sm:gap-y-1">
                  <label
                    htmlFor="edit-festival-bonus"
                    className="block text-xs font-bold leading-snug text-[var(--text-secondary)] sm:self-end"
                  >
                    {t('profile.contractFestivalBonusField')}
                  </label>
                  <div className="relative">
                    <input
                      id="edit-festival-bonus"
                      type="number"
                      min="0"
                      placeholder={t('onboarding.contractFestivalBonusPlaceholder')}
                      value={festivalBonus}
                      onChange={(e) => {
                        markCompDirty('festival_bonus');
                        setFestivalBonus(e.target.value);
                      }}
                      className="app-input pr-9 font-semibold tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                    />
                    {festivalBonus.trim() !== '' && <FilledCheckBadge />}
                  </div>
                  <p className="text-[10.5px] text-[var(--text-muted)] leading-snug">
                    {t('profile.contractFestivalBonusHint')}
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col justify-end">
              <div className="flex items-center gap-1.5 mb-1">
                <label
                  htmlFor="edit-att-bonus"
                  className="text-xs font-bold leading-snug text-[var(--text-secondary)]"
                >
                  {t('profile.attendanceBonusLabel')}
                </label>
                <InfoHintButton
                  title={t('profile.attendanceBonusInfoTitle')}
                  body={t('profile.attendanceBonusInfoBody')}
                  ariaLabel={t('profile.attendanceBonusInfoTitle')}
                />
              </div>
              <div className="relative">
                <input
                  id="edit-att-bonus"
                  type="number"
                  min="0"
                  value={attendanceBonus}
                  onChange={(e) => {
                    markCompDirty('attendance_bonus');
                    setAttendanceBonus(e.target.value);
                  }}
                  className="app-input pr-9 font-semibold tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                {attendanceBonus.trim() !== '' && <FilledCheckBadge />}
              </div>
            </div>

            <div className="flex flex-col justify-end">
              <label
                htmlFor="edit-target-bonus"
                className="block text-xs font-bold leading-snug text-[var(--text-secondary)] mb-1"
              >
                {t('profile.targetBonusField')}
              </label>
              <div className="relative">
                <input
                  id="edit-target-bonus"
                  type="number"
                  min="0"
                  value={targetBonus}
                  onChange={(e) => {
                    markCompDirty('target_bonus');
                    setTargetBonus(e.target.value);
                  }}
                  className="app-input pr-9 font-semibold tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                {targetBonus.trim() !== '' && <FilledCheckBadge />}
              </div>
            </div>
          </div>

          {/* Factory Policy Allowance Rates (Configurable) */}
          <div className="border-t border-[var(--border-subtle)] pt-3 space-y-2">
            <div>
              <div className="flex items-center gap-1.5">
                <p className="text-xs font-bold text-[var(--text-muted)]">
                  {t('profile.factoryPolicyHeading')}
                </p>
                <InfoHintButton
                  title={t('profile.factoryPolicyInfoTitle')}
                  body={t('profile.factoryPolicyInfoBody')}
                  ariaLabel={t('profile.factoryPolicyInfoTitle')}
                />
              </div>
              <p className="mt-0.5 text-[11px] font-medium text-[var(--text-muted)] leading-snug">
                {t('profile.factoryPolicyHint')}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col justify-end">
                <label
                  htmlFor="edit-snack-rate"
                  className="block text-xs font-bold leading-snug text-[var(--text-secondary)] mb-1"
                >
                  {t('profile.snackBillRateLabel')}
                </label>
                <div className="relative">
                  <input
                    id="edit-snack-rate"
                    type="number"
                    min="0"
                    value={snackBillRate}
                    onChange={(e) => {
                      markCompDirty('snack_bill_rate');
                      setSnackBillRate(e.target.value);
                    }}
                    className="app-input pr-9 font-semibold tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  />
                  {snackBillRate.trim() !== '' && <FilledCheckBadge />}
                </div>
              </div>
              <div className="flex flex-col justify-end">
                <label
                  htmlFor="edit-night-rate"
                  className="block text-xs font-bold leading-snug text-[var(--text-secondary)] mb-1"
                >
                  {t('profile.nightBillRateLabel')}
                </label>
                <div className="relative">
                  <input
                    id="edit-night-rate"
                    type="number"
                    min="0"
                    value={nightBillRate}
                    onChange={(e) => {
                      markCompDirty('night_bill_rate');
                      setNightBillRate(e.target.value);
                    }}
                    className="app-input pr-9 font-semibold tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  />
                  {nightBillRate.trim() !== '' && <FilledCheckBadge />}
                </div>
              </div>
            </div>
          </div>

          {nextMonthScheduledDefaults.isFromFutureScheduledVersion &&
            nextMonthScheduledDefaults.sourceEffectiveFrom &&
            nextMonthScheduledDefaults.sourceVersionId && (
              <div className="rounded-card border border-[var(--border-subtle)] bg-[var(--bg-surface-2)]/70 px-3 py-2.5 flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-0.5">
                  <p className="text-[11px] font-bold text-[var(--text-primary)] leading-snug">
                    {language === 'bn'
                      ? `${formatDateLocalized(nextMonthScheduledDefaults.sourceEffectiveFrom, language)} থেকে নির্ধারিত নতুন রেট`
                      : `Scheduled from ${formatDateLocalized(nextMonthScheduledDefaults.sourceEffectiveFrom, language)}`}
                  </p>
                  <p className="text-[10.5px] font-medium text-[var(--text-secondary)] leading-snug tabular-nums">
                    {(() => {
                      const schedNorm =
                        normalizeWageScheduleId(nextMonthScheduledDefaults.wage_schedule_id) ??
                        DEFAULT_LEGAL_WAGE_SCHEDULE_ID;
                      const catNorm = normalizeEmploymentCategory(
                        nextMonthScheduledDefaults.employment_category
                      );
                      const schedGrades = getCategoryGradesForSchedule(catNorm, schedNorm);
                      const schedGrade = schedGrades.find(
                        (g) => g.id === nextMonthScheduledDefaults.grade_id
                      );
                      const autoOtVal = schedGrade
                        ? calculateHourlyOtRate(
                            schedGrade.basic_wage,
                            null,
                            nextMonthScheduledDefaults.dearness_allowance
                          )
                        : null;
                      const otLabelBn =
                        nextMonthScheduledDefaults.custom_ot_rate != null
                          ? `OT ${formatCurrencyBDT(nextMonthScheduledDefaults.custom_ot_rate, language, 2)}/ঘণ্টা`
                          : autoOtVal !== null
                            ? `OT ${formatCurrencyBDT(autoOtVal, language, 2)}/ঘণ্টা (অটো)`
                            : 'OT অটো';
                      const otLabelEn =
                        nextMonthScheduledDefaults.custom_ot_rate != null
                          ? `OT ${formatCurrencyBDT(nextMonthScheduledDefaults.custom_ot_rate, language, 2)}/hr`
                          : autoOtVal !== null
                            ? `OT ${formatCurrencyBDT(autoOtVal, language, 2)}/hr (Auto)`
                            : 'OT Auto';
                      return language === 'bn'
                        ? `বেতন ৳${formatNumberLocalized(nextMonthScheduledDefaults.base_salary, language)} • ${otLabelBn} • টিফিন ৳${formatNumberLocalized(nextMonthScheduledDefaults.snack_bill_rate, language)} • নাইট ৳${formatNumberLocalized(nextMonthScheduledDefaults.night_bill_rate, language)}`
                        : `Salary ৳${nextMonthScheduledDefaults.base_salary} • ${otLabelEn} • Snack ৳${nextMonthScheduledDefaults.snack_bill_rate} • Night ৳${nextMonthScheduledDefaults.night_bill_rate}`;
                    })()}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const vid = nextMonthScheduledDefaults.sourceVersionId;
                    if (!vid) return;
                    const delRes = deleteWorkplaceSettingsVersion(vid);
                    if (delRes && 'ok' in delRes && !delRes.ok) {
                      toast.error(
                        language === 'bn'
                          ? 'এই নির্ধারিত নিয়মটি এখন মুছে ফেলা যায়নি।'
                          : 'Could not cancel this scheduled rule right now.'
                      );
                    } else {
                      toast.success(
                        language === 'bn'
                          ? 'আগামী মাসের নির্ধারিত পরিবর্তন বাতিল করা হয়েছে।'
                          : 'Scheduled next-month change cancelled.'
                      );
                    }
                  }}
                  className="text-[10.5px] font-bold text-[#C81E1E] dark:text-[#FF7B7B] underline underline-offset-2 shrink-0"
                >
                  {language === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
              </div>
            )}

          {hasPendingCompChange && (() => {
            const todayIsoUI = getTodayIsoDate();
            const curMonthYearUI = todayIsoUI.slice(0, 7);
            const curMonthStartUI = getMonthStartIso(todayIsoUI);
            const nextMonthStartUI = getNextMonthStartIso(todayIsoUI);
            const activeUidUI = user?.id ?? profile.id;
            const curMonthOtCountUI = overtime.filter(
              (o) =>
                (!o.user_id || o.user_id === activeUidUI) &&
                o.date.startsWith(`${curMonthYearUI}-`)
            ).length;
            const isCurMonthLockedUI = paySlips.some(
              (s) =>
                s.locked &&
                s.month_year === curMonthYearUI &&
                (!s.user_id || s.user_id === activeUidUI)
            );
            const recommendNextMonth = isCurMonthLockedUI || curMonthOtCountUI > 0;
            const isNextSelected = compEffectiveScope === 'next_month';
            const isCurrentSelected = compEffectiveScope === 'current_month';
            return (
              <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-[var(--text-primary)] tracking-tight">
                    {language === 'bn'
                      ? 'নতুন বেতন, OT ও ভাতা কোন মাস থেকে কার্যকর হবে?'
                      : 'Which month should new salary, OT & allowances start from?'}
                  </p>
                  <p className="text-[11px] font-medium text-[var(--text-muted)] leading-snug">
                    {language === 'bn'
                      ? 'ভাঙা মাসের ঝামেলা এড়াতে সবকিছু একসাথে মাসের ১ তারিখ থেকে কার্যকর হবে।'
                      : 'To avoid mid-month splits, all changes apply together from the 1st of a month.'}
                  </p>
                </div>

                <div className="space-y-2" role="group" aria-label={language === 'bn' ? 'কার্যকর মাস নির্বাচন' : 'Select effective month'}>
                  {/* Option 1: Next Month */}
                  <button
                    type="button"
                    aria-pressed={isNextSelected}
                    onClick={() => {
                      setCompEffectiveScope('next_month');
                      setCompEffectiveFrom(nextMonthStartUI);
                      setConfirmCurrentMonthRecalc(false);
                    }}
                    className={`w-full text-left rounded-card border px-3.5 py-3 transition-colors active:scale-[0.99] flex items-start gap-3 ${
                      isNextSelected
                        ? 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {isNextSelected ? (
                      <span
                        className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#7CE600] dark:bg-[#B8FF35] text-[#0C0E12] border border-[#67C500] dark:border-[#9BE01C]"
                        aria-hidden="true"
                      >
                        <Check className="h-3 w-3 stroke-[3]" />
                      </span>
                    ) : (
                      <span
                        className="mt-0.5 h-5 w-5 shrink-0 rounded-full border-[1.5px] border-[var(--border-strong)] bg-[var(--bg-surface-2)]/65"
                        aria-hidden="true"
                      />
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                        <span className={`text-[12.5px] leading-snug ${isNextSelected ? 'font-bold text-[var(--text-primary)]' : 'font-semibold'}`}>
                          {language === 'bn'
                            ? `আগামী মাস থেকে (${formatDateLocalized(nextMonthStartUI, language)})`
                            : `From Next Month (${formatDateLocalized(nextMonthStartUI, language)})`}
                        </span>
                        {recommendNextMonth && (
                          <span
                            className={`inline-flex items-center gap-1 rounded-badge border px-2 py-[3px] text-[10px] font-bold tracking-[0.01em] leading-[1.2] shrink-0 shadow-[0_1px_2px_rgba(10,12,18,0.14)] ${APP_BADGE_TONES.verified}`}
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full bg-[#B8FF35] dark:bg-[#0C0E12]"
                              aria-hidden="true"
                            />
                            {language === 'bn' ? 'প্রস্তাবিত' : 'Recommended'}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] font-medium text-[var(--text-secondary)] leading-snug">
                        {nextMonthScheduledDefaults.isFromFutureScheduledVersion
                          ? language === 'bn'
                            ? 'শুধু আপনি যে ঘরগুলো পরিবর্তন করেছেন সেগুলোই আপডেট হবে; আগামী মাসের আগের বাকি সব রেট অপরিবর্তিত থাকবে।'
                            : 'Only the fields you edited will update; all other rates scheduled for next month stay intact.'
                          : language === 'bn'
                            ? 'বর্তমান ও আগের সব মাসের হিসাব অপরিবর্তিত থাকবে; নতুন রেট আগামী মাসের ১ তারিখ থেকে চালু হবে।'
                            : 'Current and earlier months stay completely untouched; new rates begin on the 1st of next month.'}
                      </p>
                    </div>
                  </button>

                  {/* Option 2: Current Month (Full month from 1st) */}
                  <button
                    type="button"
                    disabled={isCurMonthLockedUI}
                    aria-pressed={isCurrentSelected}
                    onClick={() => {
                      setCompEffectiveScope('current_month');
                      setCompEffectiveFrom(curMonthStartUI);
                    }}
                    className={`w-full text-left rounded-card border px-3.5 py-3 transition-colors active:scale-[0.99] flex items-start gap-3 disabled:opacity-55 disabled:cursor-not-allowed ${
                      isCurrentSelected
                        ? 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {isCurrentSelected ? (
                      <span
                        className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#7CE600] dark:bg-[#B8FF35] text-[#0C0E12] border border-[#67C500] dark:border-[#9BE01C]"
                        aria-hidden="true"
                      >
                        <Check className="h-3 w-3 stroke-[3]" />
                      </span>
                    ) : (
                      <span
                        className="mt-0.5 h-5 w-5 shrink-0 rounded-full border-[1.5px] border-[var(--border-strong)] bg-[var(--bg-surface-2)]/65"
                        aria-hidden="true"
                      />
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                        <span className={`text-[12.5px] leading-snug ${isCurrentSelected ? 'font-bold text-[var(--text-primary)]' : 'font-semibold'}`}>
                          {language === 'bn'
                            ? `বর্তমান মাস থেকে (${formatDateLocalized(curMonthStartUI, language)})`
                            : `From Current Month (${formatDateLocalized(curMonthStartUI, language)})`}
                        </span>
                        {isCurMonthLockedUI && (
                          <span className={getAppBadgeClass('danger', 'shrink-0')}>
                            {language === 'bn' ? 'লক করা' : 'Locked'}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] font-medium text-[var(--text-secondary)] leading-snug">
                        {isCurMonthLockedUI
                          ? language === 'bn'
                            ? 'এই মাসের পে-স্লিপ লক করা থাকায় বর্তমান মাসে পরিবর্তন করা যাবে না।'
                            : 'This month’s pay slip is locked; select Next Month instead.'
                          : curMonthOtCountUI > 0
                            ? language === 'bn'
                              ? `এই মাসের ${formatNumberLocalized(curMonthOtCountUI, language)}টি ওটি এন্ট্রিও নতুন রেটে আপডেট হবে। আগের কোনো মাস পরিবর্তন হবে না।`
                              : `All ${curMonthOtCountUI} saved OT record(s) in this month will update to the new rates. Earlier months stay untouched.`
                            : language === 'bn'
                              ? 'এই মাসের ১ তারিখ থেকে নতুন রেট কার্যকর হবে। আগের কোনো মাস পরিবর্তন হবে না।'
                              : 'Applies to the full current month from the 1st. Earlier months stay untouched.'}
                      </p>
                    </div>
                  </button>
                </div>

                {isCurrentSelected && !isCurMonthLockedUI && curMonthOtCountUI > 0 && (
                  <label className="flex items-start gap-2.5 rounded-control border border-[#D97706]/35 bg-[#D97706]/8 px-3 py-2.5 text-[11px] font-semibold text-[#92400E] dark:text-[#FCD34D] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={confirmCurrentMonthRecalc}
                      onChange={(e) => setConfirmCurrentMonthRecalc(e.target.checked)}
                      className="mt-0.5 h-3.5 w-3.5 accent-[#75E900] shrink-0"
                    />
                    <span className="leading-snug">
                      {language === 'bn'
                        ? `হ্যাঁ, আমি এই মাসের ${formatNumberLocalized(curMonthOtCountUI, language)}টি ওটি এন্ট্রি নতুন রেটে আপডেট করতে চাই (আগের মাস অপরিবর্তিত থাকবে)।`
                        : `Yes, update this month's ${curMonthOtCountUI} OT entry(ies) to the new rates (earlier months remain unchanged).`}
                    </span>
                  </label>
                )}

                <div className="pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      const nextOpen = !showCustomEffectiveDate;
                      setShowCustomEffectiveDate(nextOpen);
                      if (nextOpen) {
                        setCompEffectiveScope('custom');
                      } else {
                        const fallbackDate = recommendNextMonth ? nextMonthStartUI : curMonthStartUI;
                        setCompEffectiveScope(recommendNextMonth ? 'next_month' : 'current_month');
                        setCompEffectiveFrom(fallbackDate);
                      }
                    }}
                    className="text-[11px] font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)] underline underline-offset-2 transition-colors"
                  >
                    {showCustomEffectiveDate
                      ? language === 'bn'
                        ? 'সাধারণ মাসভিত্তিক অপশনে ফিরে যান'
                        : 'Back to full-month options'
                      : language === 'bn'
                        ? 'অন্য নির্দিষ্ট তারিখ নির্বাচন করুন (ঐচ্ছিক)'
                        : 'Choose a custom date instead (optional)'}
                  </button>
                  {showCustomEffectiveDate && (
                    <div className="mt-2 space-y-1.5">
                      <input
                        id="edit-comp-effective-from"
                        type="date"
                        required
                        value={compEffectiveFrom}
                        onChange={(e) => {
                          setCompEffectiveScope('custom');
                          setCompEffectiveFrom(e.target.value);
                        }}
                        className="app-input font-semibold tabular-nums dark:[color-scheme:dark]"
                      />
                      {/^\d{4}-\d{2}-\d{2}$/.test(compEffectiveFrom.trim()) &&
                        !compEffectiveFrom.trim().endsWith('-01') && (
                          <p className="text-[10.5px] font-semibold text-[#92400E] dark:text-[#FCD34D] leading-snug">
                            {language === 'bn'
                              ? 'সতর্কতা: মাসের মাঝের তারিখ দিলে ওই মাসে দুইটি আলাদা রেটে (ভাঙা মাস) হিসাব হবে।'
                              : 'Note: Choosing a mid-month date will split that month across two rate periods.'}
                          </p>
                        )}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          <p className="rounded-control bg-[var(--bg-surface-2)] px-3 py-2 text-[11px] font-medium text-[var(--text-muted)] leading-snug">
            {t('profile.historySnapshotPreservedNote')}
          </p>

          <button
            type="submit"
            disabled={isSavingJob}
            aria-busy={isSavingJob}
            className={`btn-md w-full liquid-neon-btn px-4 py-3 flex items-center justify-center disabled:opacity-60 ${
              isSavingJob ? 'btn-loading-active' : ''
            }`}
          >
            <ActionLoadingContent
              loading={isSavingJob}
              loadingText={t('common.saving')}
            >
              {t('profile.saveProfile')}
            </ActionLoadingContent>
          </button>
        </form>
      </BottomSheet>

      {/* BottomSheet: Change Login Email */}
      <BottomSheet
        isOpen={emailSheetOpen}
        onClose={() => setEmailSheetOpen(false)}
        title={t('profile.editEmailTitle')}
        titleExtra={
          <InfoHintButton
            title={t('profile.changeEmailInfoTitle')}
            body={t('profile.changeEmailInfoBody')}
            ariaLabel={t('profile.changeEmailInfoTitle')}
          />
        }
        historyId="profile-change-email"
        onRestore={() => setEmailSheetOpen(true)}
      >
        <form onSubmit={handleUpdateEmail} className="space-y-3.5">
          <div className="rounded-card glossy-subcard px-3.5 py-2.5">
            <p className="text-[11px] font-bold text-[var(--text-muted)]">
              {t('profile.currentEmailLabel')}
            </p>
            <p className="mt-0.5 text-xs font-bold text-[var(--text-primary)] break-all">
              {user?.email || t('profile.notSet')}
            </p>
          </div>

          <div>
            <label htmlFor="profile-new-email" className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
              {t('profile.newEmailLabel')}
            </label>
            <input
              ref={newEmailInputRef}
              id="profile-new-email"
              type="email"
              autoComplete="email"
              enterKeyHint="next"
              placeholder="name@example.com"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  confirmEmailInputRef.current?.focus();
                }
              }}
              required
              className="app-input"
            />
          </div>

          <div>
            <label htmlFor="profile-confirm-email" className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
              {t('profile.confirmNewEmailLabel')}
            </label>
            <div className="relative">
              <input
                ref={confirmEmailInputRef}
                id="profile-confirm-email"
                type="email"
                autoComplete="email"
                enterKeyHint={hasAccountPassword ? 'next' : 'done'}
                placeholder="name@example.com"
                value={confirmNewEmail}
                onChange={(e) => setConfirmNewEmail(e.target.value)}
                onKeyDown={(e) => {
                  if (hasAccountPassword && e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    emailPassInputRef.current?.focus();
                  }
                }}
                required
                className={`app-input ${emailMatchState !== 'idle' ? 'pr-10' : ''} ${
                  emailMatchState === 'match'
                    ? '!border-[#75E900] dark:!border-[#B8FF35]'
                    : emailMatchState === 'mismatch'
                      ? '!border-[#FF4545]'
                      : ''
                }`}
              />
              {emailMatchState === 'match' && (
                <CheckCircle2
                  className="w-4 h-4 text-accent-neon absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
              )}
              {emailMatchState === 'mismatch' && (
                <XCircle
                  className="w-4 h-4 text-[#FF4545] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
              )}
            </div>
            {emailMatchState !== 'idle' && (
              <p
                aria-live="polite"
                className={`mt-1.5 flex items-center gap-1 text-[11px] font-bold ${
                  emailMatchState === 'match'
                    ? 'text-accent-neon'
                    : 'text-[#FF4545]'
                }`}
              >
                {emailMatchState === 'match' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>
                  {emailMatchState === 'match'
                    ? t('profile.emailsMatch')
                    : t('profile.emailsDoNotMatch')}
                </span>
              </p>
            )}
          </div>

          {hasAccountPassword && (
            <div>
              <label htmlFor="profile-email-curr-pass" className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
                {t('profile.currentPasswordLabel')}
              </label>
              <div className="relative">
                <input
                  ref={emailPassInputRef}
                  id="profile-email-curr-pass"
                  type={showEmailPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  enterKeyHint="done"
                  value={emailCurrentPassword}
                  onChange={(e) => setEmailCurrentPassword(e.target.value)}
                  required
                  className="app-input pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowEmailPassword((v) => !v)}
                  aria-label={showEmailPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-control text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
                >
                  {showEmailPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={isUpdatingEmail}
            aria-busy={isUpdatingEmail}
            className={`btn-md w-full liquid-neon-btn px-4 py-3 flex items-center justify-center disabled:opacity-60 ${
              isUpdatingEmail ? 'btn-loading-active' : ''
            }`}
          >
            <ActionLoadingContent
              loading={isUpdatingEmail}
              loadingText={t('common.updating')}
            >
              {t('profile.changeEmailBtn')}
            </ActionLoadingContent>
          </button>
        </form>
      </BottomSheet>

      {/* BottomSheet: Change / Set Password */}
      <BottomSheet
        isOpen={passwordSheetOpen}
        onClose={() => setPasswordSheetOpen(false)}
        title={hasAccountPassword ? t('profile.changePasswordBtn') : t('profile.setPasswordBtn')}
        titleExtra={
          <InfoHintButton
            title={t('profile.changePasswordInfoTitle')}
            body={t('profile.changePasswordInfoBody')}
            ariaLabel={t('profile.changePasswordInfoTitle')}
          />
        }
        historyId="profile-change-password"
        onRestore={() => setPasswordSheetOpen(true)}
      >
        <form onSubmit={handleUpdatePassword} className="space-y-3.5">
          {hasAccountPassword && (
            <div>
              <label htmlFor="profile-curr-pass" className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
                {t('profile.currentPasswordLabel')}
              </label>
              <div className="relative">
                <input
                  ref={currPassInputRef}
                  id="profile-curr-pass"
                  type={showPasswords ? 'text' : 'password'}
                  autoComplete="current-password"
                  enterKeyHint="next"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      newPassInputRef.current?.focus();
                    }
                  }}
                  required
                  className="app-input pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPasswords((v) => !v)}
                  aria-label={showPasswords ? t('auth.hidePassword') : t('auth.showPassword')}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-control text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
                >
                  {showPasswords ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          )}

          <div>
            <label htmlFor="profile-new-pass" className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
              {t('profile.newPasswordLabel')}
            </label>
            <div className="relative">
              <input
                ref={newPassInputRef}
                id="profile-new-pass"
                type={showPasswords ? 'text' : 'password'}
                autoComplete="new-password"
                enterKeyHint="next"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    confirmNewPassInputRef.current?.focus();
                  }
                }}
                minLength={6}
                required
                className={`app-input ${!hasAccountPassword ? 'pr-11' : ''}`}
              />
              {!hasAccountPassword && (
                <button
                  type="button"
                  onClick={() => setShowPasswords((v) => !v)}
                  aria-label={showPasswords ? t('auth.hidePassword') : t('auth.showPassword')}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-control text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
                >
                  {showPasswords ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              )}
            </div>
            <PasswordStrengthMeter password={newPassword} />
          </div>

          <div>
            <label
              htmlFor="profile-confirm-new-pass"
              className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
            >
              {t('profile.confirmNewPasswordLabel')}
            </label>
            <div className="relative">
              <input
                ref={confirmNewPassInputRef}
                id="profile-confirm-new-pass"
                type={showPasswords ? 'text' : 'password'}
                autoComplete="new-password"
                enterKeyHint="done"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                minLength={6}
                required
                className={`app-input ${passwordMatchState !== 'idle' ? 'pr-10' : ''} ${
                  passwordMatchState === 'match'
                    ? '!border-[#75E900] dark:!border-[#B8FF35]'
                    : passwordMatchState === 'mismatch'
                      ? '!border-[#FF4545]'
                      : ''
                }`}
              />
              {passwordMatchState === 'match' && (
                <CheckCircle2
                  className="w-4 h-4 text-accent-neon absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
              )}
              {passwordMatchState === 'mismatch' && (
                <XCircle
                  className="w-4 h-4 text-[#FF4545] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
              )}
            </div>
            {passwordMatchState !== 'idle' && (
              <p
                aria-live="polite"
                className={`mt-1.5 flex items-center gap-1 text-[11px] font-bold ${
                  passwordMatchState === 'match'
                    ? 'text-accent-neon'
                    : 'text-[#FF4545]'
                }`}
              >
                {passwordMatchState === 'match' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>
                  {passwordMatchState === 'match'
                    ? t('auth.passwordsMatch')
                    : t('auth.passwordsDoNotMatch')}
                </span>
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={isUpdatingPassword}
            aria-busy={isUpdatingPassword}
            className={`btn-md w-full liquid-neon-btn px-4 py-3 flex items-center justify-center disabled:opacity-60 ${
              isUpdatingPassword ? 'btn-loading-active' : ''
            }`}
          >
            <ActionLoadingContent
              loading={isUpdatingPassword}
              loadingText={t('common.updating')}
            >
              {hasAccountPassword ? t('profile.changePasswordBtn') : t('profile.setPasswordBtn')}
            </ActionLoadingContent>
          </button>
        </form>
      </BottomSheet>

      {/* BottomSheet: Reminders & Push Alerts */}
      <BottomSheet
        isOpen={remindersSheetOpen}
        onClose={() => setRemindersSheetOpen(false)}
        title={t('profile.notificationsHeading')}
        titleExtra={
          <InfoHintButton
            title={t('profile.remindersInfoTitle')}
            body={t('profile.remindersInfoBody')}
            ariaLabel={t('profile.remindersInfoTitle')}
          />
        }
        historyId="profile-reminders"
        onRestore={() => setRemindersSheetOpen(true)}
      >
        <div className="divide-y divide-[var(--border-subtle)]">
          {[
            {
              id: 'profile-pref-push',
              label: t('profile.pushNotificationsLabel'),
              description: t('profile.pushNotificationsDesc'),
              checked: notificationPrefs.pushEnabled,
              onChange: (val: boolean) => {
                void handleTogglePush(val);
              },
            },
            {
              id: 'profile-pref-daily',
              label: t('profile.dailyLogReminder'),
              description: t('profile.dailyLogReminderDesc'),
              checked: notificationPrefs.dailyLogReminder,
              onChange: (val: boolean) => setNotificationPrefs({ dailyLogReminder: val }),
            },
            {
              id: 'profile-pref-payday',
              label: t('profile.paydayAlert'),
              description: t('profile.paydayAlertDesc'),
              checked: notificationPrefs.paydayAlert,
              onChange: (val: boolean) => setNotificationPrefs({ paydayAlert: val }),
            },
            {
              id: 'profile-pref-holiday',
              label: t('profile.holidayAlert'),
              description: t('profile.holidayAlertDesc'),
              checked: notificationPrefs.holidayCompAlert,
              onChange: (val: boolean) => setNotificationPrefs({ holidayCompAlert: val }),
            },
          ].map((item) => (
            <div key={item.id} className="flex min-h-[56px] items-center justify-between gap-3 py-2.5">
              <label htmlFor={item.id} className="min-w-0 flex-1 cursor-pointer">
                <p className="text-sm font-semibold text-[var(--text-primary)]">{item.label}</p>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">{item.description}</p>
              </label>
              <button
                id={item.id}
                type="button"
                role="switch"
                aria-checked={item.checked}
                onClick={() => item.onChange(!item.checked)}
                className={`relative inline-flex h-[26px] w-[46px] shrink-0 cursor-pointer select-none touch-manipulation [-webkit-tap-highlight-color:transparent] items-center rounded-full border transition-[background-color,border-color,transform] duration-[100ms] ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.94] shadow-[inset_0_1px_2px_rgba(0,0,0,0.16)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#75E900] dark:focus-visible:ring-[#B8FF35] ${
                  item.checked
                    ? 'bg-gradient-to-b from-[#8EF21A] to-[#6ED400] dark:from-[#C7FF59] dark:to-[#A9F51C] border-black/10 dark:border-white/30'
                    : 'bg-[var(--bg-surface-2)] border-[var(--border-strong)]'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-[20px] w-[20px] rounded-full shadow-[0_1px_3px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.95)] transition-transform duration-[110ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
                    item.checked
                      ? '[transform:translate3d(22px,0,0)] bg-white dark:bg-[#0C0E12]'
                      : '[transform:translate3d(2px,0,0)] bg-gradient-to-b from-white to-[#EDF0F5]'
                  }`}
                />
              </button>
            </div>
          ))}

          {/* Honest Web Push (VAPID) Background Subscription Card */}
          <div className="pt-3 mt-1 space-y-2.5">
            <div className="rounded-card glossy-subcard p-3.5 space-y-2">
              <p className="text-xs font-bold text-[var(--text-primary)]">
                {language === 'bn'
                  ? 'ব্যাকগ্রাউন্ড ওয়েব পুশ (Web Push / VAPID)'
                  : 'Background Web Push (VAPID)'}
              </p>
              <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                {webPushState.status === 'subscribed'
                  ? language === 'bn'
                    ? 'এই ডিভাইসে ব্যাকগ্রাউন্ড পুশ নোটিফিকেশন সক্রিয় আছে।'
                    : 'Background push notifications are active on this device.'
                  : webPushState.status === 'vapid_missing'
                    ? language === 'bn'
                      ? 'অ্যাপ খোলা থাকলে রিয়েল-টাইম আপডেট চালু থাকবে। অ্যাপ বন্ধ থাকা অবস্থায় পুশ পেতে সার্ভারে VAPID কী সেট করা প্রয়োজন।'
                      : 'Live in-app updates work automatically. Add VITE_VAPID_PUBLIC_KEY to enable closed-app push delivery.'
                    : webPushState.status === 'permission_denied'
                      ? language === 'bn'
                        ? 'ব্রাউজার সেটিংস থেকে নোটিফিকেশন অনুমতি ব্লক করা আছে।'
                        : 'Notification permission is blocked in browser settings.'
                      : webPushState.status === 'unsupported'
                        ? language === 'bn'
                          ? 'এই ব্রাউজারে ব্যাকগ্রাউন্ড ওয়েব পুশ সমর্থিত নয়।'
                          : 'Web Push is not supported on this browser.'
                        : language === 'bn'
                          ? 'অ্যাপ বন্ধ থাকলেও সাপোর্ট উত্তর ও রিমাইন্ডার পেতে পুশ সক্রিয় করুন।'
                          : 'Enable push to receive support replies and reminders while closed.'}
              </p>
              {(webPushState.status === 'ready_unsubscribed' ||
                webPushState.status === 'subscribed') && (
                <button
                  type="button"
                  disabled={pushBusy}
                  onClick={async () => {
                    setPushBusy(true);
                    const next =
                      webPushState.status === 'subscribed'
                        ? await unsubscribeFromWebPush({ userId: user?.id, isDemo: isDemoAccount })
                        : await subscribeToWebPush({ userId: user?.id, isDemo: isDemoAccount });
                    setWebPushState(next);
                    setPushBusy(false);
                    if (next.status === 'subscribed') {
                      toast.success(
                        language === 'bn' ? 'ব্যাকগ্রাউন্ড পুশ সক্রিয় হয়েছে!' : 'Web Push enabled!'
                      );
                    }
                  }}
                  className="btn-xs w-full min-h-[38px] liquid-neon-btn px-3 disabled:opacity-50"
                >
                  {pushBusy
                    ? '...'
                    : webPushState.status === 'subscribed'
                      ? language === 'bn'
                        ? 'পুশ বন্ধ করুন'
                        : 'Disable Web Push'
                      : language === 'bn'
                        ? 'ব্যাকগ্রাউন্ড পুশ চালু করুন'
                        : 'Enable Web Push'}
                </button>
              )}
            </div>
          </div>
        </div>
      </BottomSheet>

      {/* BottomSheet: Switch Account / Sign Out Confirmation */}
      <BottomSheet
        isOpen={logoutSheetOpen}
        onClose={() => setLogoutSheetOpen(false)}
        title={t('profile.logoutConfirmTitle')}
        subtitle={t('profile.logoutConfirmDesc')}
        historyId="profile-logout"
        onRestore={() => setLogoutSheetOpen(true)}
      >
        <div className="grid grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            onClick={() => setLogoutSheetOpen(false)}
            className="btn-md rounded-control glossy-subcard px-4 text-[var(--text-primary)] active:scale-[0.98] transition-transform"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={async () => {
              setLogoutSheetOpen(false);
              await handleSwitchAccount();
            }}
            className="btn-md liquid-red-btn px-4"
          >
            {t('profile.confirmLogoutBtn')}
          </button>
        </div>
      </BottomSheet>

      {/* BottomSheet: Delete Account Request */}
      <BottomSheet
        isOpen={deleteSheetOpen}
        onClose={() => setDeleteSheetOpen(false)}
        title={
          language === 'bn'
            ? 'অ্যাকাউন্ট ডিলিট করার অনুরোধ'
            : 'Request Account Deletion'
        }
        subtitle={
          language === 'bn'
            ? 'নিরাপত্তার জন্য নিচে DELETE লিখুন। আপনার অ্যাকাউন্ট ও ডেটা মুছে ফেলার অনুরোধ আমাদের টিমের কাছে যাবে।'
            : 'Type DELETE below to confirm. Your request will be processed for permanent account removal.'
        }
        historyId="profile-delete-account"
        onRestore={() => setDeleteSheetOpen(true)}
      >
        <div className="space-y-3.5">
          <div className="space-y-1">
            <label className="text-xs font-bold text-[var(--text-secondary)]">
              {language === 'bn' ? 'কারণ (ঐচ্ছিক)' : 'Reason (Optional)'}
            </label>
            <textarea
              rows={2}
              value={deleteReason}
              onChange={(e) => setDeleteReason(e.target.value)}
              placeholder={
                language === 'bn'
                  ? 'কেন অ্যাকাউন্ট মুছতে চান...'
                  : 'Optional feedback before leaving...'
              }
              className="app-input py-2.5"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-bold text-[var(--text-secondary)]">
              {language === 'bn' ? 'নিশ্চিত করতে লিখুন: DELETE' : 'Type DELETE to confirm'}
            </label>
            <input
              type="text"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder="DELETE"
              className="app-input font-mono uppercase"
            />
          </div>
          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => setDeleteSheetOpen(false)}
              className="btn-md rounded-control glossy-subcard px-4 text-[var(--text-primary)]"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              disabled={isDeletingAccount || deleteConfirmText.trim().toUpperCase() !== 'DELETE'}
              onClick={async () => {
                if (!user?.id) return;
                setIsDeletingAccount(true);
                const res = await submitAccountDeletionRequest({
                  userId: user.id,
                  userEmail: user.email,
                  publicId: user.public_id,
                  reason: deleteReason,
                  isDemo: isDemoAccount,
                });
                setIsDeletingAccount(false);
                if (res.ok) {
                  setDeleteSheetOpen(false);
                  toast.success(
                    language === 'bn'
                      ? 'আপনার অ্যাকাউন্ট ডিলিটের অনুরোধ সফলভাবে জমা হয়েছে।'
                      : 'Account deletion request submitted successfully.'
                  );
                } else {
                  toast.error(
                    res.message ||
                      (language === 'bn'
                        ? 'অনুরোধ জমা দেওয়া যায়নি।'
                        : 'Failed to submit deletion request.')
                  );
                }
              }}
              className="btn-md liquid-red-btn px-4 disabled:opacity-45"
            >
              {isDeletingAccount
                ? language === 'bn'
                  ? 'জমা হচ্ছে...'
                  : 'Submitting...'
                : language === 'bn'
                  ? 'অনুরোধ পাঠান'
                  : 'Submit Request'}
            </button>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
};
