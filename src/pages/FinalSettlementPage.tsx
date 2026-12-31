import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import toast from 'react-hot-toast';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  Banknote,
  Building2,
  Calculator,
  CalendarCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  FileCheck2,
  HeartPulse,
  LogOut,
  PhoneCall,
  RotateCcw,
  Scale,
  ShieldAlert,
  ShieldX,
  Skull,
  UserCheck,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BrandLogo } from '../components/BrandLogo';
import {
  FilledCheckBadge,
  hasFilledValue,
  NO_SPINNER_INPUT_CLASS,
} from '../components/FilledCheckBadge';
import { InfoHintButton } from '../components/InfoHintButton';
import { ModernSelect } from '../components/ModernSelect';
import { SettlementResultCard } from '../components/SettlementResultCard';
import { SmartDateInput } from '../components/SmartDateInput';
import { useApp } from '../context/AppContext';
import { resolveDesignationLabel } from '../data/rmgReference';
import { calculateGrossFromGrade } from '../utils/calculations';
import {
  calculateServiceTenure,
  formatCurrencyBDT,
  formatMonthYearLocalized,
  formatNumberLocalized,
  formatServiceTenure,
  getTodayIsoDate,
  parseIsoDateParts,
  toBengaliDigits,
} from '../utils/dateHelpers';
import {
  calculateEarnedLeaveFromAttendance,
  calculateFinalSettlement,
  formatSettlementShareText,
  getDefaultEarnedLeaveCap,
  getDefaultEarnedLeaveDivisor,
  isTemporaryWorkerCategory,
  reconcileAppDataForSettlement,
  resolveRequiredNoticeDays,
  resolveSettlementPrefs,
  resolveStatutoryEarnedLeaveEligibility,
  SETTLEMENT_PREFS_VERSION,
  type EarnedLeaveDivisor,
  type EarnedLeaveMaxCap,
  type EarnedLeaveSourceMode,
  type GratuityPolicy,
  type LeaveEncashmentWageMode,
  type PersistedSettlementPrefs,
  type SeparationReason,
  type SettlementLegalCoverage,
  type SettlementPrefSource,
  type SettlementWageBase,
  type SettlementWageComponentStatus,
  type WorkerCategory,
} from '../utils/finalSettlementEngine';
import type {
  FestivalFoodGrainStatus,
  FestivalWageComponentStatus,
} from '../types/rmg';
import { resolveEffectiveHourlyOtRate } from '../utils/salaryCore';
import type { HiddenSettlementFields } from '../utils/settlementCardExport';
import { resolveCompensationForDate } from '../utils/workplaceSettingsResolver';

const REASON_OPTIONS: Array<{
  key: SeparationReason;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'resignation', icon: LogOut },
  { key: 'retrenchment', icon: Building2 },
  { key: 'termination', icon: ShieldAlert },
  { key: 'retirement', icon: UserCheck },
  { key: 'discharge', icon: HeartPulse },
  { key: 'dismissal', icon: ShieldX },
  { key: 'death', icon: Skull },
];

const POLICY_OPTIONS: GratuityPolicy[] = ['statutory', 'gratuity_auto', 'gratuity_30'];
const WORKER_CATEGORY_OPTIONS: WorkerCategory[] = [
  'permanent_monthly',
  'permanent_other',
  'temporary_monthly',
  'temporary_other',
];

function getSettlementPrefsKey(userId?: string): string {
  return `bh_settlement_prefs_v1_${userId || 'guest'}`;
}

function getSettlementPrefsBackupKey(userId?: string): string {
  return `bh_settlement_prefs_v1_backup_${userId || 'guest'}`;
}

function readSettlementPrefsRaw(userId?: string): Record<string, unknown> | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(getSettlementPrefsKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function backupLegacyV1SettlementPrefs(
  userId: string | undefined,
  raw: Record<string, unknown> | null
): void {
  try {
    if (typeof window === 'undefined' || !raw) return;
    if (raw.prefsVersion === SETTLEMENT_PREFS_VERSION) return;
    const backupKey = getSettlementPrefsBackupKey(userId);
    if (!window.localStorage.getItem(backupKey)) {
      window.localStorage.setItem(backupKey, JSON.stringify(raw));
    }
  } catch {
    // Ignore storage quota/private mode errors safely
  }
}

export const FinalSettlementPage: React.FC = () => {
  const { t } = useTranslation();
  const {
    user,
    language,
    profile,
    activeGrade,
    companies,
    attendance,
    overtime,
    leaves,
    leaveRules,
    leaveAdjustments,
    holidayEvents,
    festivalCompensationInputsByDate,
    leavePolicy,
    workplaceSettingsVersions,
    paySlips,
  } = useApp();

  const today = getTodayIsoDate();
  const defaultGross = useMemo(
    () =>
      profile.base_salary > 0
        ? profile.base_salary
        : calculateGrossFromGrade(activeGrade),
    [activeGrade, profile.base_salary]
  );

  const rawInitialPrefs = useMemo(() => readSettlementPrefsRaw(user?.id), [user?.id]);
  const policyDefaultDivisor: EarnedLeaveDivisor =
    leavePolicy.earned_leave_divisor === 14 || leavePolicy.earned_leave_divisor === 18
      ? leavePolicy.earned_leave_divisor
      : getDefaultEarnedLeaveDivisor();
  const policyDefaultCap: EarnedLeaveMaxCap =
    leavePolicy.earned_leave_max_cap === 40 || leavePolicy.earned_leave_max_cap === 60
      ? leavePolicy.earned_leave_max_cap
      : getDefaultEarnedLeaveCap();
  const resolvedInitialPrefs = useMemo(
    () =>
      resolveSettlementPrefs({
        rawPrefs: rawInitialPrefs,
        policyDivisor: policyDefaultDivisor,
        policyMaxCap: policyDefaultCap,
      }),
    [policyDefaultCap, policyDefaultDivisor, rawInitialPrefs]
  );

  const initialJoinDate = profile.join_date || '';
  const [joinDate, setJoinDate] = useState<string>(initialJoinDate);
  const [separationDate, setSeparationDate] = useState<string>(today);
  const [reason, setReason] = useState<SeparationReason>('resignation');
  const [workerCategory, setWorkerCategory] = useState<WorkerCategory>(
    () => resolvedInitialPrefs.prefs.workerCategory ?? 'permanent_monthly'
  );
  const [legalCoverage, setLegalCoverage] = useState<SettlementLegalCoverage>(() =>
    profile.employment_category === 'employee' ? 'unverified' : 'labour_act_worker'
  );
  const [noticeExceptionSec16_7, setNoticeExceptionSec16_7] = useState<boolean>(false);
  const [dismissalMisconductMode, setDismissalMisconductMode] = useState<
    'pending' | 'eligible' | 'excluded'
  >('pending');
  const [deathOnDuty, setDeathOnDuty] = useState<boolean>(false);
  const [deathRetirementBenefitStatus, setDeathRetirementBenefitStatus] =
    useState<SettlementWageComponentStatus>('unknown');
  const [deathRetirementBenefitInput, setDeathRetirementBenefitInput] = useState<string>('0');
  const [noticeServedOrGiven, setNoticeServedOrGiven] = useState<boolean>(true);
  const [noticeServedDaysInput, setNoticeServedDaysInput] = useState<string>('0');
  const [noticePayWageBase, setNoticePayWageBase] = useState<SettlementWageBase>(
    () => resolvedInitialPrefs.prefs.noticePayWageBase ?? 'basic_da'
  );
  const [leaveEncashmentWageBase, setLeaveEncashmentWageBase] = useState<SettlementWageBase>(
    () => resolvedInitialPrefs.prefs.leaveEncashmentWageBase ?? 'gross'
  );
  const [leaveEncashmentWageMode, setLeaveEncashmentWageMode] = useState<LeaveEncashmentWageMode>(
    () => resolvedInitialPrefs.prefs.leaveEncashmentWageBase ?? 'gross'
  );
  const [sec119FullTimeWagesInput, setSec119FullTimeWagesInput] = useState<string>('');
  const [sec119WorkedDaysInput, setSec119WorkedDaysInput] = useState<string>('');
  const [sec119DaStatus, setSec119DaStatus] = useState<FestivalWageComponentStatus>('unknown');
  const [sec119AdhocStatus, setSec119AdhocStatus] = useState<FestivalWageComponentStatus>('unknown');
  const [sec119FoodGrainStatus, setSec119FoodGrainStatus] =
    useState<FestivalFoodGrainStatus>('unknown');
  const [sec119FoodGrainAmountInput, setSec119FoodGrainAmountInput] = useState<string>('0');
  const [gratuityPolicy, setGratuityPolicy] = useState<GratuityPolicy>(
    () => resolvedInitialPrefs.prefs.gratuityPolicy ?? 'statutory'
  );
  const [isReconciliationExpanded, setIsReconciliationExpanded] = useState<boolean>(false);

  const [basicWageInput, setBasicWageInput] = useState<string>(String(activeGrade.basic_wage));
  const [dearnessAllowanceInput, setDearnessAllowanceInput] = useState<string>(
    String(profile.dearness_allowance ?? 0)
  );
  const [dearnessAllowanceStatus, setDearnessAllowanceStatus] =
    useState<SettlementWageComponentStatus>('unknown');
  const [adhocInterimWageInput, setAdhocInterimWageInput] = useState<string>('0');
  const [adhocInterimWageStatus, setAdhocInterimWageStatus] =
    useState<SettlementWageComponentStatus>('unknown');
  const [contractualBenefitInput, setContractualBenefitInput] = useState<string>('0');
  const [grossSalaryInput, setGrossSalaryInput] = useState<string>(String(defaultGross));

  const prefersReducedMotion = useReducedMotion();
  const [activeStep, setActiveStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [syncSpinCount, setSyncSpinCount] = useState<number>(0);
  const [isSyncingVisual, setIsSyncingVisual] = useState<boolean>(false);
  const syncFeedbackTimeoutRef = useRef<number | null>(null);

  type CalcPhase = 'idle' | 'calculating' | 'ready';
  const [calcPhase, setCalcPhase] = useState<CalcPhase>('idle');
  const [calcStageIndex, setCalcStageIndex] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [committedSnapshot, setCommittedSnapshot] = useState<{
    signature: string;
    result: ReturnType<typeof calculateFinalSettlement>;
    joinDate: string;
    separationDate: string;
    reason: SeparationReason;
    tenureText: string;
    lifetimeStats: ReturnType<typeof reconcileAppDataForSettlement>['lifetimeStats'];
  } | null>(null);
  const calcTimersRef = useRef<number[]>([]);

  const hasManualDateEditRef = useRef<boolean>(false);
  const hasManualWageEditRef = useRef<boolean>(false);
  const hasManualDuesEditRef = useRef<boolean>(false);
  const hasManualTakenLeaveEditRef = useRef<boolean>(false);

  const clearCalcTimers = () => {
    calcTimersRef.current.forEach((id) => window.clearTimeout(id));
    calcTimersRef.current = [];
  };

  useEffect(() => {
    return () => {
      if (syncFeedbackTimeoutRef.current !== null) {
        window.clearTimeout(syncFeedbackTimeoutRef.current);
      }
      clearCalcTimers();
    };
  }, []);

  const goToStep = (stepNum: 1 | 2 | 3 | 4 | 5) => {
    setActiveStep(stepNum);
    const targetId = stepNum === 5 ? 'settlement-result' : `settlement-step-${stepNum}`;
    const targetEl = document.getElementById(targetId);
    if (targetEl) {
      targetEl.scrollIntoView({
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
        block: 'start',
      });
    }
  };

  const markStepInteracted = (stepNum: 1 | 2 | 3 | 4) => {
    setActiveStep(stepNum);
  };

  const activeUserId = user?.id ?? profile.id;

  const effectiveSeparationComp = useMemo(
    () =>
      workplaceSettingsVersions.length > 0 && parseIsoDateParts(separationDate)
        ? resolveCompensationForDate({
            versions: workplaceSettingsVersions,
            referenceDate: separationDate,
            userId: activeUserId,
            profileFallback: profile,
            gradeFallback: activeGrade,
          })
        : null,
    [activeGrade, activeUserId, profile, separationDate, workplaceSettingsVersions]
  );
  const hasCompleteSeparationComp =
    effectiveSeparationComp?.snapshotCompleteness === 'complete_snapshot';
  const separationDefaultBasic =
    hasCompleteSeparationComp && effectiveSeparationComp.basicWage !== null
      ? effectiveSeparationComp.basicWage
      : activeGrade.basic_wage;
  const separationDefaultDearness =
    hasCompleteSeparationComp && effectiveSeparationComp.dearnessAllowance !== null
      ? effectiveSeparationComp.dearnessAllowance
      : profile.dearness_allowance ?? 0;
  const separationDefaultGross =
    hasCompleteSeparationComp &&
    effectiveSeparationComp.baseSalary !== null &&
    effectiveSeparationComp.baseSalary > 0
      ? effectiveSeparationComp.baseSalary
      : defaultGross;
  const separationDefaultCustomOtRate =
    hasCompleteSeparationComp && effectiveSeparationComp.customOtRate !== undefined
      ? effectiveSeparationComp.customOtRate
      : profile.custom_ot_rate;
  const usesDifferentSeparationRate = Boolean(
    hasCompleteSeparationComp &&
      (separationDefaultGross !== defaultGross ||
        separationDefaultBasic !== activeGrade.basic_wage ||
        separationDefaultDearness !== (profile.dearness_allowance ?? 0) ||
        (separationDefaultCustomOtRate ?? null) !== (profile.custom_ot_rate ?? null))
  );

  const appReconciliation = useMemo(
    () =>
      reconcileAppDataForSettlement({
        userId: activeUserId,
        joinDate,
        separationDate,
        profile,
        grade: activeGrade,
        attendance,
        overtime,
        leaves,
        leaveRules,
        paySlips,
        holidayEvents,
        leaveAdjustments,
        weeklyOffDay: leavePolicy.weekly_off_day,
        establishmentType: leavePolicy.establishment_type,
        dateOfBirth: profile.date_of_birth,
        workplaceSettingsVersions,
        festivalCompensationInputsByDate,
      }),
    [
      activeGrade,
      activeUserId,
      attendance,
      festivalCompensationInputsByDate,
      holidayEvents,
      joinDate,
      leaveAdjustments,
      leavePolicy.weekly_off_day,
      leavePolicy.establishment_type,
      leaveRules,
      leaves,
      overtime,
      paySlips,
      profile,
      separationDate,
      workplaceSettingsVersions,
    ]
  );

  // Earned Leave Auto-Calculator State (BLA Sec. 117(1)(a) adult factory default: 18 days divisor, 40 days ceiling)
  const [leaveDivisor, setLeaveDivisor] = useState<EarnedLeaveDivisor>(
    () => resolvedInitialPrefs.leaveDivisor
  );
  const [leaveDivisorSource, setLeaveDivisorSource] = useState<SettlementPrefSource>(
    () => resolvedInitialPrefs.leaveDivisorSource
  );
  const [leaveMaxCap, setLeaveMaxCap] = useState<EarnedLeaveMaxCap>(
    () => resolvedInitialPrefs.leaveMaxCap
  );
  const [leaveMaxCapSource, setLeaveMaxCapSource] = useState<SettlementPrefSource>(
    () => resolvedInitialPrefs.leaveMaxCapSource
  );
  const [showVoluntaryLeaveBenefit, setShowVoluntaryLeaveBenefit] = useState<boolean>(false);
  const [voluntaryLeaveBenefitInput, setVoluntaryLeaveBenefitInput] = useState<string>('0');
  const [leaveSourceMode, setLeaveSourceMode] = useState<EarnedLeaveSourceMode>('hybrid');
  const [autoSyncLeaveFromTenure, setAutoSyncLeaveFromTenure] = useState<boolean>(true);
  const [workedDaysForLeaveInput, setWorkedDaysForLeaveInput] = useState<string>(
    String(appReconciliation.earnedLeave.hybridWorkedDays)
  );
  const [takenAnnualLeaveInput, setTakenAnnualLeaveInput] = useState<string>(
    String(appReconciliation.earnedLeave.approvedAnnualLeaveTakenDays)
  );
  const elEligibility = useMemo(
    () => resolveStatutoryEarnedLeaveEligibility({ joinDate, separationDate }),
    [joinDate, separationDate]
  );
  const isJoinDateValid = elEligibility.status !== 'unverified_join_date';
  const isUnderOneYearService = elEligibility.status === 'under_tenure';
  const isStatutoryElEligible = elEligibility.isEligible;

  const [earnedLeaveDaysInput, setEarnedLeaveDaysInput] = useState<string>(() => {
    const initEligibility = resolveStatutoryEarnedLeaveEligibility({
      joinDate: initialJoinDate,
      separationDate: today,
    });
    if (!initEligibility.isEligible) {
      return '0';
    }
    const authRes = appReconciliation.earnedLeave.authoritativeResult;
    if (
      resolvedInitialPrefs.leaveDivisorSource === 'default' &&
      authRes &&
      (authRes.calculationStatus === 'UNVERIFIED_AGE' ||
        authRes.calculationStatus === 'UNVERIFIED_CATEGORY' ||
        authRes.calculationStatus === 'INSUFFICIENT_DATA')
    ) {
      return '0';
    }
    const initCalc = calculateEarnedLeaveFromAttendance({
      presentDays: appReconciliation.earnedLeave.hybridWorkedDays,
      takenAnnualLeaveDays: appReconciliation.earnedLeave.approvedAnnualLeaveTakenDays,
      divisor: resolvedInitialPrefs.leaveDivisor,
      maxCapDays: resolvedInitialPrefs.leaveMaxCap,
    });
    return String(initCalc.remainingDays);
  });

  // Sync EL divisor & cap with async Leave Policy updates ONLY when source is 'default'
  useEffect(() => {
    if (leaveDivisorSource === 'default') {
      setLeaveDivisor(policyDefaultDivisor);
    }
  }, [leaveDivisorSource, policyDefaultDivisor]);

  useEffect(() => {
    if (leaveMaxCapSource === 'default') {
      setLeaveMaxCap(policyDefaultCap);
    }
  }, [leaveMaxCapSource, policyDefaultCap]);

  const needsLegacyDivisorConfirmation =
    leaveDivisorSource === 'legacy_unconfirmed' && leaveDivisor === 14;
  const needsLegacyCapConfirmation =
    leaveMaxCapSource === 'legacy_unconfirmed' && leaveMaxCap !== policyDefaultCap;

  // Persist user preferences ONLY upon explicit user action (never auto-write divisor/cap on mount)
  const persistSettlementPrefs = (overrides?: {
    workerCategory?: WorkerCategory;
    gratuityPolicy?: GratuityPolicy;
    noticePayWageBase?: SettlementWageBase;
    leaveEncashmentWageBase?: SettlementWageBase;
    leaveDivisor?: EarnedLeaveDivisor;
    leaveDivisorSource?: SettlementPrefSource;
    leaveMaxCap?: EarnedLeaveMaxCap;
    leaveMaxCapSource?: SettlementPrefSource;
  }) => {
    try {
      if (typeof window === 'undefined') return;
      backupLegacyV1SettlementPrefs(user?.id, rawInitialPrefs);

      const nextDivSource = overrides?.leaveDivisorSource ?? leaveDivisorSource;
      const nextDivVal = overrides?.leaveDivisor ?? leaveDivisor;
      const nextCapSource = overrides?.leaveMaxCapSource ?? leaveMaxCapSource;
      const nextCapVal = overrides?.leaveMaxCap ?? leaveMaxCap;

      const payload: PersistedSettlementPrefs = {
        prefsVersion: SETTLEMENT_PREFS_VERSION,
        workerCategory: overrides?.workerCategory ?? workerCategory,
        gratuityPolicy: overrides?.gratuityPolicy ?? gratuityPolicy,
        noticePayWageBase: overrides?.noticePayWageBase ?? noticePayWageBase,
        leaveEncashmentWageBase: overrides?.leaveEncashmentWageBase ?? leaveEncashmentWageBase,
      };
      if (nextDivSource === 'explicit' || nextDivSource === 'legacy_unconfirmed') {
        payload.leaveDivisor = nextDivVal;
        payload.leaveDivisorSource = nextDivSource;
      }
      if (nextCapSource === 'explicit' || nextCapSource === 'legacy_unconfirmed') {
        payload.leaveMaxCap = nextCapVal;
        payload.leaveMaxCapSource = nextCapSource;
      }
      window.localStorage.setItem(getSettlementPrefsKey(user?.id), JSON.stringify(payload));
    } catch {
      // Ignore storage quota/private mode errors safely
    }
  };

  const [pendingDaysInput, setPendingDaysInput] = useState<string>(
    String(appReconciliation.unpaid.pendingWorkedDays)
  );
  const [pendingOtInput, setPendingOtInput] = useState<string>(
    String(appReconciliation.unpaid.pendingOtHours)
  );
  const [pendingBonusInput, setPendingBonusInput] = useState<string>(
    String(Math.round(appReconciliation.unpaid.pendingAllowances))
  );
  const [festivalBonusInput, setFestivalBonusInput] = useState<string>(
    String(Math.round(appReconciliation.unpaid.pendingFestivalBonus))
  );
  const [providentFundInput, setProvidentFundInput] = useState<string>('0');
  const [pfEmployeeInput, setPfEmployeeInput] = useState<string>('');
  const [pfEmployerInput, setPfEmployerInput] = useState<string>('');
  const [alreadyEncashedLeaveInput, setAlreadyEncashedLeaveInput] = useState<string>('0');
  const [alreadyPaidFestivalInput, setAlreadyPaidFestivalInput] = useState<string>('0');
  const [confirmedOtherDuesInput, setConfirmedOtherDuesInput] = useState<string>('0');
  const [outstandingLoanInput, setOutstandingLoanInput] = useState<string>('0');
  const [advanceInput, setAdvanceInput] = useState<string>(
    String(Math.round(appReconciliation.unpaid.pendingAdvanceDeduction))
  );
  const [otherDeductionInput, setOtherDeductionInput] = useState<string>(
    String(Math.round(appReconciliation.unpaid.pendingOtherDeduction))
  );

  const getWorkedDaysForMode = (mode: EarnedLeaveSourceMode): number => {
    if (mode === 'tenure') return appReconciliation.earnedLeave.tenureEstimatedWorkedDays;
    if (mode === 'logs') return appReconciliation.earnedLeave.appLoggedWorkedDays;
    return appReconciliation.earnedLeave.hybridWorkedDays;
  };

  // Automatically reflect profile join_date (including async Supabase hydration or Profile page edits)
  useEffect(() => {
    if (hasManualDateEditRef.current) return;
    if (!profile.join_date || !parseIsoDateParts(profile.join_date)) return;
    setJoinDate(profile.join_date);
  }, [profile.join_date]);

  // Keep Approved Annual Leave Taken synced with app leaves until manually overridden
  useEffect(() => {
    if (hasManualTakenLeaveEditRef.current) return;
    setTakenAnnualLeaveInput(String(appReconciliation.earnedLeave.approvedAnnualLeaveTakenDays));
  }, [appReconciliation.earnedLeave.approvedAnnualLeaveTakenDays]);

  // Force statutory Earned Leave days back to 0 whenever eligibility fails (even after manual edits)
  useEffect(() => {
    if (!isStatutoryElEligible) {
      setEarnedLeaveDaysInput('0');
    }
  }, [isStatutoryElEligible]);

  // Keep statutory Earned Leave days synced with chosen source mode, divisor, cap, and 1-year eligibility until manually overridden
  useEffect(() => {
    if (!autoSyncLeaveFromTenure) return;
    const worked =
      leaveSourceMode === 'tenure'
        ? appReconciliation.earnedLeave.tenureEstimatedWorkedDays
        : leaveSourceMode === 'logs'
          ? appReconciliation.earnedLeave.appLoggedWorkedDays
          : appReconciliation.earnedLeave.hybridWorkedDays;
    setWorkedDaysForLeaveInput(String(worked));
    if (!isStatutoryElEligible) {
      setEarnedLeaveDaysInput('0');
      return;
    }
    const authRes = appReconciliation.earnedLeave.authoritativeResult;
    const hasExplicitOverride =
      leaveDivisorSource === 'explicit' || leaveMaxCapSource === 'explicit';
    if (!hasExplicitOverride && authRes) {
      if (
        authRes.calculationStatus === 'UNVERIFIED_AGE' ||
        authRes.calculationStatus === 'UNVERIFIED_CATEGORY' ||
        authRes.calculationStatus === 'INSUFFICIENT_DATA'
      ) {
        setEarnedLeaveDaysInput('0');
        return;
      }
      if (
        leaveSourceMode === 'logs' &&
        authRes.calculationStatus === 'verified_statutory' &&
        !hasManualTakenLeaveEditRef.current
      ) {
        setEarnedLeaveDaysInput(String(authRes.remainingDays));
        return;
      }
    }
    const calc = calculateEarnedLeaveFromAttendance({
      presentDays: worked,
      takenAnnualLeaveDays: Math.max(0, Number(takenAnnualLeaveInput) || 0),
      divisor: leaveDivisor,
      maxCapDays: leaveMaxCap,
    });
    setEarnedLeaveDaysInput(String(calc.remainingDays));
  }, [
    appReconciliation.earnedLeave.appLoggedWorkedDays,
    appReconciliation.earnedLeave.authoritativeResult,
    appReconciliation.earnedLeave.hybridWorkedDays,
    appReconciliation.earnedLeave.tenureEstimatedWorkedDays,
    autoSyncLeaveFromTenure,
    isStatutoryElEligible,
    leaveDivisor,
    leaveDivisorSource,
    leaveMaxCap,
    leaveMaxCapSource,
    leaveSourceMode,
    takenAnnualLeaveInput,
  ]);

  // Keep Basic, Dearness Allowance & Gross synced with effective compensation on separationDate until manually edited
  useEffect(() => {
    if (hasManualWageEditRef.current) return;
    setBasicWageInput(String(separationDefaultBasic));
    setDearnessAllowanceInput(String(separationDefaultDearness));
    setGrossSalaryInput(String(separationDefaultGross));
  }, [separationDefaultBasic, separationDefaultDearness, separationDefaultGross]);

  // Keep unpaid arrears synced with full-app reconciliation until user edits Step 4 dues manually
  useEffect(() => {
    if (hasManualDuesEditRef.current) return;
    setPendingDaysInput(String(appReconciliation.unpaid.pendingWorkedDays));
    setPendingOtInput(String(appReconciliation.unpaid.pendingOtHours));
    setPendingBonusInput(String(Math.round(appReconciliation.unpaid.pendingAllowances)));
    setFestivalBonusInput(String(Math.round(appReconciliation.unpaid.pendingFestivalBonus)));
    setAdvanceInput(String(Math.round(appReconciliation.unpaid.pendingAdvanceDeduction)));
    setOtherDeductionInput(String(Math.round(appReconciliation.unpaid.pendingOtherDeduction)));
  }, [
    appReconciliation.unpaid.pendingAdvanceDeduction,
    appReconciliation.unpaid.pendingAllowances,
    appReconciliation.unpaid.pendingFestivalBonus,
    appReconciliation.unpaid.pendingOtHours,
    appReconciliation.unpaid.pendingOtherDeduction,
    appReconciliation.unpaid.pendingWorkedDays,
  ]);

  const numericBasic = Math.max(0, Number(basicWageInput) || 0);
  const numericDearness = Math.max(0, Number(dearnessAllowanceInput) || 0);
  const numericAdhoc = Math.max(0, Number(adhocInterimWageInput) || 0);
  const numericContractualBenefit = Math.max(0, Number(contractualBenefitInput) || 0);
  const numericGross = Math.max(0, Number(grossSalaryInput) || 0);
  const effectiveOtRate = useMemo(
    () =>
      resolveEffectiveHourlyOtRate({
        basicWage: numericBasic,
        dearnessAllowance: numericDearness,
        customOtRate: separationDefaultCustomOtRate,
        isContractualUnverified: activeGrade.is_contractual_unverified,
      }),
    [activeGrade.is_contractual_unverified, numericBasic, numericDearness, separationDefaultCustomOtRate]
  );

  const earnedLeavePreview = useMemo(
    () =>
      calculateEarnedLeaveFromAttendance({
        presentDays: Math.max(0, Number(workedDaysForLeaveInput) || 0),
        takenAnnualLeaveDays: Math.max(0, Number(takenAnnualLeaveInput) || 0),
        divisor: leaveDivisor,
        maxCapDays: leaveMaxCap,
      }),
    [leaveDivisor, leaveMaxCap, takenAnnualLeaveInput, workedDaysForLeaveInput]
  );

  const syncEarnedLeaveFromInputs = (
    nextWorked: string,
    nextTaken: string,
    nextDivisor: EarnedLeaveDivisor,
    nextCap: EarnedLeaveMaxCap = leaveMaxCap
  ) => {
    if (!isStatutoryElEligible) {
      setEarnedLeaveDaysInput('0');
      return;
    }
    const calc = calculateEarnedLeaveFromAttendance({
      presentDays: Math.max(0, Number(nextWorked) || 0),
      takenAnnualLeaveDays: Math.max(0, Number(nextTaken) || 0),
      divisor: nextDivisor,
      maxCapDays: nextCap,
    });
    setEarnedLeaveDaysInput(String(calc.remainingDays));
  };

  const handleDateRangeChange = (nextJoinDate: string, nextSeparationDate: string) => {
    hasManualDateEditRef.current = true;
    setJoinDate(nextJoinDate);
    setSeparationDate(nextSeparationDate);
  };

  const handleSelectEarnedLeaveSource = (mode: EarnedLeaveSourceMode) => {
    const days = getWorkedDaysForMode(mode);
    const daysStr = String(days);
    setLeaveSourceMode(mode);
    setAutoSyncLeaveFromTenure(true);
    setWorkedDaysForLeaveInput(daysStr);
    syncEarnedLeaveFromInputs(daysStr, takenAnnualLeaveInput, leaveDivisor, leaveMaxCap);
    const toastKey =
      mode === 'tenure'
        ? 'settlement.estimatedWorkedDaysToast'
        : mode === 'logs'
          ? 'settlement.loggedWorkedDaysToast'
          : 'settlement.hybridWorkedDaysToast';
    toast.success(
      t(toastKey, {
        days: formatNumberLocalized(days, language),
      })
    );
  };

  const requiredNoticeDays = useMemo(
    () =>
      resolveRequiredNoticeDays(reason, workerCategory, {
        tenureYears: elEligibility.tenure.years,
        noticeExceptionSec16_7,
        legalCoverage,
      }),
    [elEligibility.tenure.years, legalCoverage, noticeExceptionSec16_7, reason, workerCategory]
  );

  const parsedVoluntaryBenefit = Number(voluntaryLeaveBenefitInput);
  const safeVoluntaryBenefitInput =
    showVoluntaryLeaveBenefit &&
    Number.isFinite(parsedVoluntaryBenefit) &&
    parsedVoluntaryBenefit > 0
      ? parsedVoluntaryBenefit
      : 0;

  const numericPendingOtHours = Math.max(0, Number(pendingOtInput) || 0);
  const useReconciledPendingOtAmount =
    Math.abs(numericPendingOtHours - appReconciliation.unpaid.pendingOtHours) < 1e-6;

  const hasPfSplitEntered =
    pfEmployeeInput.trim() !== '' || pfEmployerInput.trim() !== '';
  const dismissalGrossMisconductExcluded =
    reason === 'dismissal'
      ? dismissalMisconductMode === 'excluded'
        ? true
        : dismissalMisconductMode === 'eligible'
          ? false
          : undefined
      : undefined;
  const sec119LeaveWageInput = useMemo(() => {
    if (leaveEncashmentWageMode !== 'sec119') return null;
    const fullTime = Number(sec119FullTimeWagesInput);
    const workedDays = Number(sec119WorkedDaysInput);
    const hasCore =
      sec119FullTimeWagesInput.trim() !== '' &&
      Number.isFinite(fullTime) &&
      fullTime > 0 &&
      sec119WorkedDaysInput.trim() !== '' &&
      Number.isFinite(workedDays) &&
      workedDays > 0;
    return {
      fullTimeWagesPaid: hasCore ? fullTime : undefined,
      dearnessAllowancePaid: sec119DaStatus === 'amount_entered' ? numericDearness : 0,
      daStatus: sec119DaStatus,
      adhocInterimWagePaid: sec119AdhocStatus === 'amount_entered' ? numericAdhoc : 0,
      adhocStatus: sec119AdhocStatus,
      foodGrainApplicable: sec119FoodGrainStatus === 'applicable',
      foodGrainApplicabilityStatus: sec119FoodGrainStatus,
      foodGrainCashEquivalent:
        sec119FoodGrainStatus === 'applicable'
          ? Math.max(0, Number(sec119FoodGrainAmountInput) || 0)
          : 0,
      actualWorkedDaysInPrecedingMonth: hasCore ? workedDays : undefined,
      sourceVerified:
        hasCore &&
        sec119DaStatus !== 'unknown' &&
        sec119AdhocStatus !== 'unknown' &&
        sec119FoodGrainStatus !== 'unknown',
    };
  }, [
    leaveEncashmentWageMode,
    numericAdhoc,
    numericDearness,
    sec119AdhocStatus,
    sec119DaStatus,
    sec119FoodGrainAmountInput,
    sec119FoodGrainStatus,
    sec119FullTimeWagesInput,
    sec119WorkedDaysInput,
  ]);

  const result = useMemo(
    () =>
      calculateFinalSettlement({
        joinDate,
        separationDate,
        todayIso: today,
        basicWage: numericBasic,
        dearnessAllowance: numericDearness,
        dearnessAllowanceStatus,
        adhocInterimWage: numericAdhoc,
        adhocInterimWageStatus,
        grossSalary: numericGross,
        hourlyOtRate: effectiveOtRate,
        separationReason: reason,
        workerCategory,
        legalCoverage,
        noticeExceptionSec16_7,
        dismissalGrossMisconductExcluded,
        deathOnDuty,
        deathRetirementBenefitStatus,
        deathRetirementBenefitAmount: Math.max(0, Number(deathRetirementBenefitInput) || 0),
        noticeServedOrGiven,
        noticeServedDays: Math.max(0, Number(noticeServedDaysInput) || 0),
        noticePayWageBase,
        leaveEncashmentWageBase,
        leaveEncashmentWageMode,
        sec119LeaveWageInput,
        gratuityPolicy,
        contractualServiceBenefitAmount: numericContractualBenefit,
        unavailedEarnedLeaveDays: isStatutoryElEligible
          ? Math.max(0, Number(earnedLeaveDaysInput) || 0)
          : 0,
        alreadyEncashedLeaveDays: Math.max(0, Number(alreadyEncashedLeaveInput) || 0),
        voluntaryCompanyLeaveBenefitAmount: safeVoluntaryBenefitInput,
        pendingWorkedDays: Math.max(0, Number(pendingDaysInput) || 0),
        pendingOtHours: numericPendingOtHours,
        pendingOtAmount: useReconciledPendingOtAmount
          ? appReconciliation.unpaid.pendingOtAmount
          : undefined,
        uncertainOtDates: useReconciledPendingOtAmount
          ? appReconciliation.unpaid.uncertainOtDates
          : [],
        pendingAllowances: Math.max(0, Number(pendingBonusInput) || 0),
        festivalBonusDue: Math.max(0, Number(festivalBonusInput) || 0),
        alreadyPaidFestivalBonus: Math.max(0, Number(alreadyPaidFestivalInput) || 0),
        confirmedOtherDues: Math.max(0, Number(confirmedOtherDuesInput) || 0),
        providentFundDue: Math.max(0, Number(providentFundInput) || 0),
        ...(hasPfSplitEntered
          ? {
              pfEmployeeContribution: Math.max(0, Number(pfEmployeeInput) || 0),
              pfEmployerContribution: Math.max(0, Number(pfEmployerInput) || 0),
            }
          : {}),
        advanceDeduction: Math.max(0, Number(advanceInput) || 0),
        outstandingLoanDeduction: Math.max(0, Number(outstandingLoanInput) || 0),
        otherDeduction: Math.max(0, Number(otherDeductionInput) || 0),
      }),
    [
      advanceInput,
      alreadyEncashedLeaveInput,
      alreadyPaidFestivalInput,
      appReconciliation.unpaid.pendingOtAmount,
      appReconciliation.unpaid.uncertainOtDates,
      confirmedOtherDuesInput,
      adhocInterimWageStatus,
      dearnessAllowanceStatus,
      deathOnDuty,
      deathRetirementBenefitInput,
      deathRetirementBenefitStatus,
      dismissalGrossMisconductExcluded,
      earnedLeaveDaysInput,
      effectiveOtRate,
      festivalBonusInput,
      gratuityPolicy,
      hasPfSplitEntered,
      isStatutoryElEligible,
      joinDate,
      leaveEncashmentWageBase,
      leaveEncashmentWageMode,
      legalCoverage,
      noticeExceptionSec16_7,
      noticePayWageBase,
      noticeServedDaysInput,
      noticeServedOrGiven,
      numericAdhoc,
      numericBasic,
      numericContractualBenefit,
      numericDearness,
      numericGross,
      numericPendingOtHours,
      otherDeductionInput,
      outstandingLoanInput,
      pendingBonusInput,
      pendingDaysInput,
      pfEmployeeInput,
      pfEmployerInput,
      providentFundInput,
      reason,
      safeVoluntaryBenefitInput,
      sec119LeaveWageInput,
      separationDate,
      today,
      useReconciledPendingOtAmount,
      workerCategory,
    ]
  );

  const tenureText = useMemo(
    () => formatServiceTenure(joinDate, language, separationDate),
    [joinDate, language, separationDate]
  );

  const currentInputSignature = useMemo(
    () =>
      JSON.stringify([
        joinDate,
        separationDate,
        today,
        numericBasic,
        numericDearness,
        dearnessAllowanceStatus,
        numericAdhoc,
        adhocInterimWageStatus,
        numericContractualBenefit,
        numericGross,
        effectiveOtRate,
        reason,
        workerCategory,
        legalCoverage,
        noticeExceptionSec16_7,
        dismissalMisconductMode,
        deathOnDuty,
        deathRetirementBenefitStatus,
        deathRetirementBenefitInput,
        noticeServedOrGiven,
        noticeServedDaysInput,
        noticePayWageBase,
        leaveEncashmentWageBase,
        leaveEncashmentWageMode,
        sec119FullTimeWagesInput,
        sec119WorkedDaysInput,
        sec119DaStatus,
        sec119AdhocStatus,
        sec119FoodGrainStatus,
        sec119FoodGrainAmountInput,
        gratuityPolicy,
        isStatutoryElEligible ? earnedLeaveDaysInput : '0',
        alreadyEncashedLeaveInput,
        safeVoluntaryBenefitInput,
        pendingDaysInput,
        pendingOtInput,
        pendingBonusInput,
        festivalBonusInput,
        alreadyPaidFestivalInput,
        confirmedOtherDuesInput,
        providentFundInput,
        pfEmployeeInput,
        pfEmployerInput,
        advanceInput,
        outstandingLoanInput,
        otherDeductionInput,
      ]),
    [
      advanceInput,
      alreadyEncashedLeaveInput,
      alreadyPaidFestivalInput,
      confirmedOtherDuesInput,
      adhocInterimWageStatus,
      dearnessAllowanceStatus,
      deathOnDuty,
      deathRetirementBenefitInput,
      deathRetirementBenefitStatus,
      dismissalMisconductMode,
      earnedLeaveDaysInput,
      effectiveOtRate,
      festivalBonusInput,
      gratuityPolicy,
      isStatutoryElEligible,
      joinDate,
      leaveEncashmentWageBase,
      leaveEncashmentWageMode,
      legalCoverage,
      noticeExceptionSec16_7,
      noticePayWageBase,
      noticeServedDaysInput,
      noticeServedOrGiven,
      numericAdhoc,
      numericBasic,
      numericContractualBenefit,
      numericDearness,
      numericGross,
      otherDeductionInput,
      outstandingLoanInput,
      pendingBonusInput,
      pendingDaysInput,
      pendingOtInput,
      pfEmployeeInput,
      pfEmployerInput,
      providentFundInput,
      reason,
      safeVoluntaryBenefitInput,
      sec119AdhocStatus,
      sec119DaStatus,
      sec119FoodGrainAmountInput,
      sec119FoodGrainStatus,
      sec119FullTimeWagesInput,
      sec119WorkedDaysInput,
      separationDate,
      today,
      workerCategory,
    ]
  );

  const isDirtyAfterCalc =
    committedSnapshot !== null && committedSnapshot.signature !== currentInputSignature;
  const isResultReadyAndFresh =
    calcPhase === 'ready' && committedSnapshot !== null && !isDirtyAfterCalc;
  const displayResult = committedSnapshot?.result ?? result;

  const handleCalculateSettlement = () => {
    if (calcPhase === 'calculating') return;
    if (isResultReadyAndFresh) {
      goToStep(5);
      return;
    }
    if (!result.isValidRange) {
      toast.error(t('settlement.invalidRangeToast'));
      goToStep(1);
      return;
    }

    clearCalcTimers();
    setCalcPhase('calculating');
    setCalcStageIndex(1);

    const snapshotToCommit = {
      signature: currentInputSignature,
      result,
      joinDate,
      separationDate,
      reason,
      tenureText,
      lifetimeStats,
    };

    const durationMs = prefersReducedMotion ? 600 : 6000;
    const t1 = window.setTimeout(() => setCalcStageIndex(2), Math.round(durationMs * 0.2));
    const t2 = window.setTimeout(() => setCalcStageIndex(3), Math.round(durationMs * 0.4));
    const t3 = window.setTimeout(() => setCalcStageIndex(4), Math.round(durationMs * 0.6));
    const t4 = window.setTimeout(() => setCalcStageIndex(5), Math.round(durationMs * 0.8));
    const t5 = window.setTimeout(() => {
      setCommittedSnapshot(snapshotToCommit);
      setCalcPhase('ready');
      toast.success(t('settlement.calcSuccessToast'));
      const tScroll = window.setTimeout(
        () => {
          goToStep(5);
        },
        prefersReducedMotion ? 80 : 450
      );
      calcTimersRef.current.push(tScroll);
    }, durationMs);

    calcTimersRef.current.push(t1, t2, t3, t4, t5);
  };

  const companyName = useMemo(
    () =>
      companies.find((c) => c.id === profile.company_id)?.name ??
      profile.custom_company_name ??
      'RMG Factory',
    [companies, profile.company_id, profile.custom_company_name]
  );

  const designationLabel = useMemo(
    () =>
      resolveDesignationLabel(
        profile.designation,
        profile.grade_id,
        language,
        profile.employment_category
      ),
    [language, profile.designation, profile.employment_category, profile.grade_id]
  );

  const lifetimeStats = appReconciliation.lifetimeStats;

  const handleResetWageFromProfile = () => {
    setSyncSpinCount((prev) => prev + 1);
    setIsSyncingVisual(true);
    if (syncFeedbackTimeoutRef.current !== null) {
      window.clearTimeout(syncFeedbackTimeoutRef.current);
    }
    syncFeedbackTimeoutRef.current = window.setTimeout(() => {
      setIsSyncingVisual(false);
      syncFeedbackTimeoutRef.current = null;
    }, 900);

    hasManualDateEditRef.current = false;
    hasManualWageEditRef.current = false;
    hasManualTakenLeaveEditRef.current = false;
    const nextJoin = profile.join_date || '';
    setJoinDate(nextJoin);
    setBasicWageInput(String(separationDefaultBasic));
    setDearnessAllowanceInput(String(separationDefaultDearness));
    setGrossSalaryInput(String(separationDefaultGross));
    setLeaveSourceMode('hybrid');
    setAutoSyncLeaveFromTenure(true);
    toast.success(t('settlement.resetToast'));
  };

  const handleFillFromUnpaidReconciliation = () => {
    hasManualDuesEditRef.current = false;
    setPendingDaysInput(String(appReconciliation.unpaid.pendingWorkedDays));
    setPendingOtInput(String(appReconciliation.unpaid.pendingOtHours));
    setPendingBonusInput(String(Math.round(appReconciliation.unpaid.pendingAllowances)));
    setFestivalBonusInput(String(Math.round(appReconciliation.unpaid.pendingFestivalBonus)));
    setAdvanceInput(String(Math.round(appReconciliation.unpaid.pendingAdvanceDeduction)));
    setOtherDeductionInput(String(Math.round(appReconciliation.unpaid.pendingOtherDeduction)));
    toast.success(
      t('settlement.filledFromUnpaidToast', {
        months: formatNumberLocalized(appReconciliation.unpaid.unpaidMonthCount, language),
        days: formatNumberLocalized(appReconciliation.unpaid.pendingWorkedDays, language),
      })
    );
  };

  const handleCopySummary = async (hiddenFields: HiddenSettlementFields = {}) => {
    const activeSnap = committedSnapshot;
    const genderLabel =
      profile.gender === 'male'
        ? t('profile.genderMale')
        : profile.gender === 'female'
          ? t('profile.genderFemale')
          : t('profile.notSet');

    const shareText = formatSettlementShareText({
      workerName: profile.full_name || (language === 'bn' ? 'কর্মী' : 'Worker'),
      workerId: profile.worker_id || t('profile.notSet'),
      companyName: profile.branch ? `${companyName} · ${profile.branch}` : companyName,
      roleLabel: designationLabel,
      genderLabel,
      bloodGroup: profile.blood_group || t('profile.notSet'),
      joinDate: activeSnap?.joinDate ?? joinDate,
      separationDate: activeSnap?.separationDate ?? separationDate,
      reasonLabel: t(`settlement.reasons.${activeSnap?.reason ?? reason}`),
      result: activeSnap?.result ?? result,
      language,
      hiddenFields,
      lifetimeStats: activeSnap?.lifetimeStats ?? lifetimeStats,
    });

    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(shareText);
        toast.success(t('settlement.copiedToast'));
        return;
      }
    } catch {
      // Fallback below
    }

    try {
      const textarea = document.createElement('textarea');
      textarea.value = shareText;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (copied) {
        toast.success(t('settlement.copiedToast'));
      }
    } catch {
      toast.error(t('settlement.copyFailedToast'));
    }
  };

  const showNoticeToggle =
    requiredNoticeDays > 0 &&
    (reason === 'resignation' || reason === 'retrenchment' || reason === 'termination');
  const noticeServedNum = Math.max(
    0,
    Math.min(requiredNoticeDays, Math.round(Number(noticeServedDaysInput) || 0))
  );
  const noticeShortfallNum = noticeServedOrGiven
    ? 0
    : Math.max(0, requiredNoticeDays - noticeServedNum);

  return (
    <div className="space-y-4 pb-6">
      {/* Header */}
      <header className="flex flex-col gap-2 px-1 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-chip bg-[#0C0E12] text-[#B8FF35] shadow-xs"
            aria-hidden="true"
          >
            <Scale className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="text-xl sm:text-2xl font-bold text-[var(--text-primary)] leading-tight">
                {t('settlement.title')}
              </h1>
              <InfoHintButton
                title={t('settlement.guideInfoTitle')}
                body={t('settlement.guideInfoBody')}
                ariaLabel={t('settlement.guideInfoTitle')}
              />
            </div>
            <p className="mt-0.5 text-xs sm:text-[13px] font-medium text-[var(--text-muted)] leading-relaxed">
              {t('settlement.subtitle')}
            </p>
          </div>
        </div>

        <p className="inline-flex items-center gap-1.5 self-start sm:self-auto text-xs font-semibold text-accent-neon shrink-0">
          <Scale className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{t('settlement.lawTag')}</span>
        </p>
      </header>

      {/* Step-by-Step Guided Progress Bar */}
      <nav
        aria-label={t('settlement.title')}
        className="rounded-card glossy-card p-3.5 sm:p-4 space-y-3 print:hidden"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11.5px] sm:text-xs font-semibold text-[var(--text-muted)] leading-snug">
            {t('settlement.flowGuidePrompt')}
          </p>
          <span className="text-[11px] font-bold text-accent-neon whitespace-nowrap shrink-0 tabular-nums">
            {activeStep <= 4
              ? t('settlement.stepCounter', {
                  current: formatNumberLocalized(activeStep, language),
                  total: formatNumberLocalized(4, language),
                })
              : t('settlement.stepFinalBadge')}
          </span>
        </div>

        <div className="relative grid grid-cols-5 gap-1 sm:gap-2">
          {/* Connecting Progress Rail */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-[17px] sm:top-[19px] left-[10%] right-[10%] h-[2px] rounded-full bg-[var(--border-subtle)]"
          >
            <div
              className="h-full rounded-full bg-[#67C500] dark:bg-[#B8FF35] transition-[width] duration-200"
              style={{ width: `${((activeStep - 1) / 4) * 100}%` }}
            />
          </div>

          {([1, 2, 3, 4, 5] as const).map((stepNum) => {
            const isCurrent = activeStep === stepNum;
            const isPast = stepNum < activeStep;
            const isResultNode = stepNum === 5;
            const labelKey = isResultNode
              ? 'settlement.steps.result.short'
              : `settlement.steps.${stepNum}.short`;

            return (
              <button
                key={stepNum}
                type="button"
                onClick={() => goToStep(stepNum)}
                aria-current={isCurrent ? 'step' : undefined}
                className="relative z-10 flex flex-col items-center justify-start gap-1.5 min-h-[48px] px-0.5 py-0.5 rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF35]/70 group"
              >
                <span
                  className={`flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-control text-xs font-bold tabular-nums transition-[transform,opacity,background-color,color,box-shadow] ${
                    isCurrent
                      ? 'bg-[#0C0E12] text-[#B8FF35] dark:bg-[#B8FF35] dark:text-[#0C0E12] shadow-xs'
                      : isPast
                        ? 'bg-[var(--bg-surface)] text-accent-neon ring-1 ring-[#75E900]/45'
                        : 'bg-[var(--bg-surface-2)] text-[var(--text-muted)] group-hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isPast ? (
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : isResultNode ? (
                    <Banknote className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    formatNumberLocalized(stepNum, language)
                  )}
                </span>
                <span
                  className={`max-w-full truncate text-[10px] sm:text-[11px] font-bold leading-tight ${
                    isCurrent
                      ? 'text-[var(--text-primary)]'
                      : isPast
                        ? 'text-accent-neon'
                        : 'text-[var(--text-muted)]'
                  }`}
                >
                  {t(labelKey)}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Main Responsive 12-Col Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Connected 4-Step Input Flow */}
        <div className="lg:col-span-7 space-y-2.5">
          {/* 1. Service Tenure & Dates */}
          <section
            id="settlement-step-1"
            onClick={() => markStepInteracted(1)}
            onFocusCapture={() => markStepInteracted(1)}
            className={`scroll-mt-20 rounded-card glossy-card p-4 sm:p-5 transition-colors ${
              activeStep === 1 ? 'border-[var(--border-strong)]' : ''
            }`}
          >
            <div className="space-y-1 pb-4 border-b border-[var(--border-subtle)]">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-control text-[11px] font-bold tabular-nums ${
                      activeStep === 1
                        ? 'bg-[#0C0E12] text-[#B8FF35] dark:bg-[#B8FF35] dark:text-[#0C0E12]'
                        : 'bg-[var(--bg-surface-2)] text-[var(--text-secondary)]'
                    }`}
                    aria-hidden="true"
                  >
                    {formatNumberLocalized(1, language)}
                  </span>
                  <h2 className="text-[15px] sm:text-base font-bold leading-snug text-[var(--text-primary)] min-w-0">
                    {t('settlement.tenureHeading')}{' '}
                    <span className="inline-flex items-center align-middle -translate-y-[1px]">
                      <InfoHintButton
                        title={t('settlement.sixMonthRuleTitle')}
                        body={t('settlement.sixMonthRuleBody')}
                        ariaLabel={t('settlement.sixMonthRuleTitle')}
                      />
                    </span>
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleResetWageFromProfile();
                  }}
                  data-syncing={isSyncingVisual ? 'true' : 'false'}
                  className={`btn-xs shrink-0 whitespace-nowrap inline-flex items-center gap-1 sm:gap-1.5 rounded-control border px-2 sm:px-2.5 py-1 active:scale-[0.98] transition-[transform,opacity,background-color,color,border-color] ${
                    isSyncingVisual
                      ? 'border-[#5EC200] dark:border-[#B8FF35] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-secondary)] hover:border-[#75E900]/50'
                  }`}
                >
                  <motion.span
                    data-spin-count={syncSpinCount}
                    animate={
                      prefersReducedMotion
                        ? undefined
                        : {
                            rotate: -syncSpinCount * 360,
                            scale: isSyncingVisual ? [1, 1.18, 1] : 1,
                          }
                    }
                    transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                    className="inline-flex items-center justify-center shrink-0"
                    aria-hidden="true"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-accent-neon" />
                  </motion.span>
                  <span>{t('settlement.syncProfileBtn')}</span>
                </button>
              </div>
              <p className="pl-[34px] text-xs font-medium text-[var(--text-muted)] leading-relaxed">
                {t('settlement.steps.1.desc')}
              </p>
            </div>

            <div className="pt-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="settlement-join-date"
                  className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5"
                >
                  {t('settlement.joinDateLabel')}
                </label>
                <SmartDateInput
                  id="settlement-join-date"
                  value={joinDate}
                  onChange={(nextJoin) => handleDateRangeChange(nextJoin, separationDate)}
                  maxDate={separationDate || today}
                  language={language}
                  ariaLabel={t('settlement.joinDateLabel')}
                />
              </div>
              <div>
                <label
                  htmlFor="settlement-exit-date"
                  className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5"
                >
                  {t('settlement.separationDateLabel')}
                </label>
                <SmartDateInput
                  id="settlement-exit-date"
                  value={separationDate}
                  onChange={(nextExit) => handleDateRangeChange(joinDate, nextExit)}
                  maxDate="2035-12-31"
                  language={language}
                  ariaLabel={t('settlement.separationDateLabel')}
                />
              </div>
            </div>

            {!result.isValidRange ? (
              <div
                role="alert"
                className="mt-4 pt-4 border-t border-[var(--border-subtle)] flex items-center gap-2 text-xs font-bold text-[#FF4545]"
              >
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{t('settlement.invalidDateRange')}</span>
              </div>
            ) : (
              <div className="mt-5 pt-4 border-t border-[var(--border-subtle)] space-y-2.5">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-semibold text-[var(--text-muted)]">
                      {t('settlement.exactTenureLabel')}
                    </p>
                    <p className="mt-0.5 text-[15px] font-bold text-[var(--text-primary)] tabular-nums">
                      {tenureText || (language === 'bn' ? '০ দিন' : '0 days')}
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="text-[11px] font-semibold text-[var(--text-muted)]">
                      {t('settlement.countedYearsLabel')}
                    </p>
                    <p className="mt-0.5 text-[15px] font-bold text-accent-neon tabular-nums">
                      {result.serviceBenefitEligible
                        ? t('settlement.yearsValue', {
                            years: formatNumberLocalized(result.statutoryCompletedYears, language),
                          })
                        : t('settlement.notEligibleYetShort')}
                    </p>
                  </div>
                </div>

                {result.roundedUpBySixMonthRule && (
                  <p className="text-[11px] font-semibold text-accent-neon leading-relaxed">
                    {t('settlement.sixMonthRoundedNotice')}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-2 border-t border-[var(--border-subtle)]">
                  <span className="font-semibold text-[var(--text-secondary)]">
                    {t(`settlement.lawRegimes.${result.lawRegime}`)}
                  </span>
                  <span className="font-medium text-[var(--text-muted)] tabular-nums">
                    {result.legalSectionRef}
                  </span>
                </div>

                {result.isFutureProjection && (
                  <p
                    role="note"
                    className="text-[11px] font-semibold text-[#C85A00] dark:text-[#FF9E44] leading-relaxed"
                  >
                    {t('settlement.futureProjectionNote')}
                  </p>
                )}
              </div>
            )}

            <div className="mt-5 pt-4 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3 print:hidden">
              <div className="min-w-0">
                <p className="text-[10.5px] font-semibold text-[var(--text-muted)] truncate">
                  {t('settlement.nextStepBtn')}
                </p>
                <p className="text-xs font-bold text-[var(--text-primary)] truncate">
                  {t('settlement.steps.1.nextLabel')}
                </p>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  goToStep(2);
                }}
                className="btn-md inline-flex items-center justify-center gap-1.5 liquid-neon-btn px-4 whitespace-nowrap shrink-0"
              >
                <span>{t('settlement.nextStepBtn')}</span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </section>

          {/* Step 1 -> Step 2 Connector */}
          <div className="flex justify-center py-0.5 print:hidden" aria-hidden="true">
            <span className="flex h-6 w-6 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-accent-neon shadow-xs">
              <ArrowDown className="w-3.5 h-3.5" />
            </span>
          </div>

          {/* 2. Separation Reason & Notice Status */}
          <section
            id="settlement-step-2"
            onClick={() => markStepInteracted(2)}
            onFocusCapture={() => markStepInteracted(2)}
            className={`scroll-mt-20 rounded-card glossy-card p-4 sm:p-5 transition-colors ${
              activeStep === 2 ? 'border-[var(--border-strong)]' : ''
            }`}
          >
            {/* Header */}
            <div className="space-y-1 pb-4 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-control text-[11px] font-bold tabular-nums ${
                    activeStep === 2
                      ? 'bg-[#0C0E12] text-[#B8FF35] dark:bg-[#B8FF35] dark:text-[#0C0E12]'
                      : 'bg-[var(--bg-surface-2)] text-[var(--text-secondary)]'
                  }`}
                  aria-hidden="true"
                >
                  {formatNumberLocalized(2, language)}
                </span>
                <h2 className="text-[15px] sm:text-base font-bold leading-snug text-[var(--text-primary)]">
                  {t('settlement.reasonHeading')}
                </h2>
                <InfoHintButton
                  title={t('settlement.reasonInfoTitle')}
                  body={t('settlement.reasonInfoBody')}
                  ariaLabel={t('settlement.reasonInfoTitle')}
                />
              </div>
              <p className="pl-[34px] text-xs font-medium text-[var(--text-muted)] leading-relaxed">
                {t('settlement.steps.2.desc')}
              </p>
            </div>

            {/* Reason Selector — Inset hairline rows with machined graphite+lime selection */}
            <div className="pt-2.5" role="group" aria-label={t('settlement.reasonHeading')}>
              {REASON_OPTIONS.map(({ key, icon: Icon }, idx) => {
                const selected = reason === key;
                const nextSelected = REASON_OPTIONS[idx + 1]?.key === reason;
                const showDivider = idx < REASON_OPTIONS.length - 1 && !selected && !nextSelected;
                return (
                  <div key={key}>
                    <button
                      type="button"
                      onClick={() => setReason(key)}
                      aria-pressed={selected}
                      className={`w-full min-h-[54px] px-2.5 py-2.5 text-left rounded-control transition-[transform,opacity,background-color,color,box-shadow] active:scale-[0.99] flex items-center gap-3 ${
                        selected
                          ? 'my-1 bg-[#0C0E12] text-white dark:bg-[#0B0D0E] dark:text-[#F4F6FA] shadow-sm ring-1 ring-[#0C0E12]/10 dark:ring-[#B8FF35]/45'
                          : 'bg-transparent text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]/65'
                      }`}
                    >
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-control transition-colors ${
                          selected
                            ? 'bg-[#B8FF35] text-[#0C0E12]'
                            : 'bg-[var(--bg-surface-2)] text-[var(--text-secondary)]'
                        }`}
                        aria-hidden="true"
                      >
                        <Icon className="w-[17px] h-[17px]" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[13.5px] font-bold leading-snug">
                          {t(`settlement.reasons.${key}`)}
                        </p>
                        <p
                          className={`mt-0.5 text-[11px] font-medium leading-snug ${
                            selected ? 'text-white/70 dark:text-[#B1BAC9]' : 'text-[var(--text-muted)]'
                          }`}
                        >
                          {t(`settlement.reasonLaw.${key}`)}
                        </p>
                      </div>
                      <span
                        aria-hidden="true"
                        className={`shrink-0 mr-0.5 flex h-5 w-5 items-center justify-center rounded-full transition-colors ${
                          selected
                            ? 'bg-[#B8FF35] text-[#0C0E12]'
                            : 'border-[1.5px] border-[var(--border-strong)] bg-transparent'
                        }`}
                      >
                        {selected && <Check className="w-3 h-3" strokeWidth={2.75} />}
                      </span>
                    </button>
                    {showDivider && (
                      <div className="ml-[58px] mr-2.5 h-px bg-[var(--border-subtle)]" aria-hidden="true" />
                    )}
                  </div>
                );
              })}
            </div>

            {/* Worker Category Selector (BLA Sec. 4, 20, 26, 27) */}
            <div className="mt-5 pt-5 border-t border-[var(--border-subtle)] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[var(--text-primary)]">
                  {t('settlement.workerCategoryLabel')}
                </span>
                <InfoHintButton
                  title={t('settlement.workerCategoryInfoTitle')}
                  body={t('settlement.workerCategoryInfoBody')}
                  ariaLabel={t('settlement.workerCategoryInfoTitle')}
                />
              </div>
              <div className="grid grid-cols-2 gap-1 rounded-control bg-[var(--bg-surface-2)] p-1">
                {WORKER_CATEGORY_OPTIONS.map((cat) => {
                  const selected = workerCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setWorkerCategory(cat);
                        persistSettlementPrefs({ workerCategory: cat });
                      }}
                      aria-pressed={selected}
                      className={`min-h-[48px] rounded-[calc(var(--radius-control)-4px)] px-3 py-2.5 text-left transition-[transform,opacity,background-color,color,box-shadow] active:scale-[0.98] flex flex-col justify-start ${
                        selected
                          ? 'bg-[#0C0E12] text-[#B8FF35] dark:bg-[#0B0D0E] dark:text-[#B8FF35] shadow-xs dark:ring-1 dark:ring-[#B8FF35]/40'
                          : 'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]/50'
                      }`}
                    >
                      <span className="block text-[11.5px] font-bold leading-snug">
                        {t(`settlement.workerCategories.${cat}`)}
                      </span>
                      <span
                        className={`block mt-0.5 text-[10.5px] font-medium leading-[1.35] ${
                          selected ? 'text-white/75 dark:text-[#F4F6FA]/70' : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {t(`settlement.workerCategoryHints.${cat}`)}
                      </span>
                    </button>
                  );
                })}
              </div>
              {isTemporaryWorkerCategory(workerCategory) && result.tenure.years >= 1 && (
                <p className="text-[11px] font-semibold text-[#C85A00] dark:text-[#FFB36B] leading-relaxed">
                  {reason === 'retrenchment' || reason === 'discharge' || reason === 'death'
                    ? t('settlement.temporaryRetrenchmentNote')
                    : t('settlement.temporaryServiceNote')}
                </p>
              )}
            </div>

            {/* Legal Coverage (BLA Sec. 2(65) Worker Definition) */}
            <div className="mt-5 pt-5 border-t border-[var(--border-subtle)] space-y-2.5">
              <span className="block text-xs font-bold text-[var(--text-primary)]">
                {t('settlement.legalCoverageLabel')}
              </span>
              <div className="grid grid-cols-3 gap-1 rounded-control bg-[var(--bg-surface-2)] p-1">
                {(['labour_act_worker', 'contract_employee', 'unverified'] as SettlementLegalCoverage[]).map(
                  (cov) => {
                    const selected = legalCoverage === cov;
                    return (
                      <button
                        key={cov}
                        type="button"
                        onClick={() => setLegalCoverage(cov)}
                        aria-pressed={selected}
                        className={`min-h-[44px] inline-flex items-center justify-center text-center rounded-[calc(var(--radius-control)-4px)] px-2 py-1.5 text-[11px] font-bold leading-snug transition-[transform,opacity,background-color,color,box-shadow] active:scale-[0.98] ${
                          selected
                            ? 'bg-[#0C0E12] text-[#B8FF35] dark:bg-[#0B0D0E] dark:text-[#B8FF35] shadow-xs dark:ring-1 dark:ring-[#B8FF35]/40'
                            : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]/50'
                        }`}
                      >
                        {t(`settlement.legalCoverages.${cov}`)}
                      </button>
                    );
                  }
                )}
              </div>
              {legalCoverage === 'contract_employee' && (
                <p className="text-[11px] font-semibold text-[#C85A00] dark:text-[#FFB36B] leading-relaxed">
                  {t('settlement.legalCoverageContractNote')}
                </p>
              )}
              {legalCoverage === 'unverified' && (
                <p className="text-[11px] font-semibold text-[#C85A00] dark:text-[#FFB36B] leading-relaxed">
                  {t('settlement.legalCoverageUnverifiedNote')}
                </p>
              )}
            </div>

            {/* Contextual Sec. 16(7) exception toggle for retrenchment */}
            {reason === 'retrenchment' && (
              <div className="mt-5 pt-5 border-t border-[var(--border-subtle)]">
                <label className="flex items-start gap-2.5 min-h-[44px] py-1 text-xs font-semibold text-[var(--text-secondary)] cursor-pointer select-none">
                  <input
                    id="settlement-sec16-7-toggle"
                    type="checkbox"
                    checked={noticeExceptionSec16_7}
                    onChange={(e) => setNoticeExceptionSec16_7(e.target.checked)}
                    className="mt-0.5 rounded border-[var(--border-subtle)] accent-[#75E900]"
                  />
                  <span className="leading-relaxed">{t('settlement.sec16_7ToggleLabel')}</span>
                </label>
              </div>
            )}

            {/* Contextual dismissal gross misconduct gate (BLA Act 43/2026 Sec. 23(3) / 23(4)) */}
            {reason === 'dismissal' && (
              <div className="mt-5 pt-5 border-t border-[var(--border-subtle)] space-y-2.5">
                <span className="block text-xs font-bold text-[var(--text-primary)]">
                  {t('settlement.dismissalStatusLabel')}
                </span>
                <div className="grid grid-cols-3 gap-1 rounded-control bg-[var(--bg-surface-2)] p-1">
                  {(['pending', 'eligible', 'excluded'] as const).map((mode) => {
                    const selected = dismissalMisconductMode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setDismissalMisconductMode(mode)}
                        aria-pressed={selected}
                        className={`min-h-[44px] rounded-[calc(var(--radius-control)-4px)] px-2 py-1.5 text-[11px] font-bold leading-snug transition-[transform,opacity,background-color,color,box-shadow] active:scale-[0.98] ${
                          selected
                            ? 'bg-[#0C0E12] text-[#B8FF35] dark:bg-[#0B0D0E] dark:text-[#B8FF35] shadow-xs dark:ring-1 dark:ring-[#B8FF35]/40'
                            : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]/50'
                        }`}
                      >
                        {t(`settlement.dismissalStatuses.${mode}`)}
                      </button>
                    );
                  })}
                </div>
                {dismissalMisconductMode === 'pending' && (
                  <p className="text-[11px] font-semibold text-[#C85A00] dark:text-[#FFB36B] leading-relaxed">
                    {t('settlement.dismissalPendingNote')}
                  </p>
                )}
              </div>
            )}

            {/* Contextual death-in-service selector (BLA Sec. 19) */}
            {reason === 'death' && (
              <div className="mt-5 pt-5 border-t border-[var(--border-subtle)] space-y-4">
                <div className="space-y-2.5">
                  <span className="block text-xs font-bold text-[var(--text-primary)]">
                    {t('settlement.deathTypeLabel')}
                  </span>
                  <div className="grid grid-cols-2 gap-1 rounded-control bg-[var(--bg-surface-2)] p-1">
                    {([false, true] as const).map((isOnDuty) => {
                      const selected = deathOnDuty === isOnDuty;
                      return (
                        <button
                          key={String(isOnDuty)}
                          type="button"
                          onClick={() => setDeathOnDuty(isOnDuty)}
                          aria-pressed={selected}
                          className={`min-h-[44px] rounded-[calc(var(--radius-control)-4px)] px-2.5 py-1.5 text-[11.5px] font-bold leading-snug transition-[transform,opacity,background-color,color,box-shadow] active:scale-[0.98] ${
                            selected
                              ? 'bg-[#0C0E12] text-[#B8FF35] dark:bg-[#0B0D0E] dark:text-[#B8FF35] shadow-xs dark:ring-1 dark:ring-[#B8FF35]/40'
                              : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]/50'
                          }`}
                        >
                          {t(`settlement.deathTypes.${isOnDuty ? 'on_duty' : 'normal'}`)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Sec. 19 Additional Retirement Benefit (separate from death compensation) */}
                <div className="pt-4 border-t border-[var(--border-subtle)] space-y-2.5">
                  <div className="space-y-0.5">
                    <span className="block text-xs font-bold text-[var(--text-primary)]">
                      {t('settlement.deathRetirementBenefitLabel')}
                    </span>
                    <p className="text-[11px] font-medium text-[var(--text-muted)] leading-relaxed">
                      {t('settlement.deathRetirementBenefitHint')}
                    </p>
                  </div>
                  <div className="grid grid-cols-3 gap-1 rounded-control bg-[var(--bg-surface-2)] p-1">
                    {(['unknown', 'confirmed_zero', 'amount_entered'] as SettlementWageComponentStatus[]).map(
                      (statusOpt) => {
                        const selected = deathRetirementBenefitStatus === statusOpt;
                        return (
                          <button
                            key={statusOpt}
                            type="button"
                            onClick={() => setDeathRetirementBenefitStatus(statusOpt)}
                            aria-pressed={selected}
                            className={`min-h-[44px] rounded-[calc(var(--radius-control)-4px)] px-2 py-1.5 text-[11px] font-bold leading-snug transition-[transform,opacity,background-color,color,box-shadow] active:scale-[0.98] ${
                              selected
                                ? 'bg-[#0C0E12] text-[#B8FF35] dark:bg-[#0B0D0E] dark:text-[#B8FF35] shadow-xs dark:ring-1 dark:ring-[#B8FF35]/40'
                                : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]/50'
                            }`}
                          >
                            {t(`settlement.wageComponentStatuses.${statusOpt}`)}
                          </button>
                        );
                      }
                    )}
                  </div>
                  {(deathRetirementBenefitStatus === 'amount_entered' ||
                    (Number(deathRetirementBenefitInput) || 0) > 0) && (
                    <div className="pt-1">
                      <label
                        htmlFor="settlement-death-retirement-benefit"
                        className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1"
                      >
                        {t('settlement.deathRetirementBenefitAmountLabel')}
                      </label>
                      <div className="relative">
                        <input
                          id="settlement-death-retirement-benefit"
                          type="number"
                          min="0"
                          value={deathRetirementBenefitInput}
                          onChange={(e) => setDeathRetirementBenefitInput(e.target.value)}
                          className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                        />
                        {hasFilledValue(deathRetirementBenefitInput) && <FilledCheckBadge />}
                      </div>
                    </div>
                  )}
                  {result.hasPendingDeathRetirementBenefit && (
                    <p
                      role="note"
                      className="text-[11px] font-semibold text-[#C85A00] dark:text-[#FFB36B] leading-relaxed"
                    >
                      {result.deathRetirementBenefitWarning ===
                      'death_retirement_benefit_contradicts_confirmed_zero'
                        ? t('settlement.deathRetirementBenefitContradictionNote')
                        : result.deathRetirementBenefitWarning ===
                            'death_retirement_benefit_amount_missing'
                          ? t('settlement.deathRetirementBenefitMissingNote')
                          : t('settlement.deathRetirementBenefitPendingNote')}
                    </p>
                  )}
                </div>
              </div>
            )}

            {showNoticeToggle && (
              <div className="mt-5 pt-5 border-t border-[var(--border-subtle)] space-y-2.5">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <p className="text-xs font-bold text-[var(--text-primary)] leading-snug">
                      {t(`settlement.noticeQuestion.${reason}`, {
                        days: formatNumberLocalized(requiredNoticeDays, language),
                      })}
                    </p>
                    <InfoHintButton
                      title={t('settlement.noticeInfoTitle')}
                      body={t(`settlement.noticeInfoBody.${reason}`)}
                      ariaLabel={t('settlement.noticeInfoTitle')}
                    />
                  </div>
                  <p className="text-[11px] font-medium text-[var(--text-muted)] leading-relaxed">
                    {t(`settlement.noticeHint.${reason}`, {
                      days: formatNumberLocalized(requiredNoticeDays, language),
                    })}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-1 rounded-control bg-[var(--bg-surface-2)] p-1">
                  <button
                    type="button"
                    onClick={() => setNoticeServedOrGiven(true)}
                    aria-pressed={noticeServedOrGiven}
                    className={`min-h-[44px] rounded-[calc(var(--radius-control)-4px)] px-3 text-xs font-bold transition-[transform,opacity,background-color,color,box-shadow] active:scale-[0.98] ${
                      noticeServedOrGiven
                        ? 'bg-[#0C0E12] text-[#B8FF35] dark:bg-[#0B0D0E] dark:text-[#B8FF35] shadow-xs dark:ring-1 dark:ring-[#B8FF35]/40'
                        : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]/50'
                    }`}
                  >
                    {t('settlement.noticeYes')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setNoticeServedOrGiven(false)}
                    aria-pressed={!noticeServedOrGiven}
                    className={`min-h-[44px] rounded-[calc(var(--radius-control)-4px)] px-3 text-xs font-bold transition-[transform,opacity,background-color,color,box-shadow] active:scale-[0.98] ${
                      !noticeServedOrGiven
                        ? 'bg-[#FF8A24] text-[#0C0E12] shadow-xs'
                        : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]/50'
                    }`}
                  >
                    {t('settlement.noticeNo')}
                  </button>
                </div>

                {!noticeServedOrGiven && (
                  <div className="pt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
                    <div>
                      <label
                        htmlFor="settlement-notice-served-days"
                        className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                      >
                        {t('settlement.noticeServedDaysLabel', {
                          max: formatNumberLocalized(requiredNoticeDays, language),
                        })}
                      </label>
                      <div className="relative">
                        <input
                          id="settlement-notice-served-days"
                          type="number"
                          min="0"
                          max={requiredNoticeDays}
                          value={noticeServedDaysInput}
                          onChange={(e) => setNoticeServedDaysInput(e.target.value)}
                          className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                        />
                        {hasFilledValue(noticeServedDaysInput) && <FilledCheckBadge />}
                      </div>
                    </div>
                    <p className="text-[11px] font-bold text-[#C85A00] dark:text-[#FFB36B] leading-snug pb-2 tabular-nums">
                      {t('settlement.noticeShortfallPreview', {
                        shortfall: formatNumberLocalized(noticeShortfallNum, language),
                        required: formatNumberLocalized(requiredNoticeDays, language),
                      })}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Single Primary Focal CTA */}
            <div className="mt-5 pt-4 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3 print:hidden">
              <div className="min-w-0">
                <p className="text-[10.5px] font-semibold text-[var(--text-muted)] truncate">
                  {t('settlement.nextStepBtn')}
                </p>
                <p className="text-xs font-bold text-[var(--text-primary)] truncate">
                  {t('settlement.steps.2.nextLabel')}
                </p>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  goToStep(3);
                }}
                className="btn-md inline-flex items-center justify-center gap-1.5 liquid-neon-btn px-4 whitespace-nowrap shrink-0"
              >
                <span>{t('settlement.nextStepBtn')}</span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </section>

          {/* Step 2 -> Step 3 Connector */}
          <div className="flex justify-center py-0.5 print:hidden" aria-hidden="true">
            <span className="flex h-6 w-6 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-accent-neon shadow-xs">
              <ArrowDown className="w-3.5 h-3.5" />
            </span>
          </div>

          {/* 3. Wage Base & Gratuity Policy */}
          <section
            id="settlement-step-3"
            onClick={() => markStepInteracted(3)}
            onFocusCapture={() => markStepInteracted(3)}
            className={`scroll-mt-20 rounded-card glossy-card p-4 sm:p-5 transition-colors ${
              activeStep === 3 ? 'border-[var(--border-strong)]' : ''
            }`}
          >
            <div className="space-y-1 pb-4 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-control text-[11px] font-bold tabular-nums ${
                    activeStep === 3
                      ? 'bg-[#0C0E12] text-[#B8FF35] dark:bg-[#B8FF35] dark:text-[#0C0E12]'
                      : 'bg-[var(--bg-surface-2)] text-[var(--text-secondary)]'
                  }`}
                  aria-hidden="true"
                >
                  {formatNumberLocalized(3, language)}
                </span>
                <h2 className="text-[15px] sm:text-base font-bold leading-snug text-[var(--text-primary)]">
                  {t('settlement.wageHeading')}
                </h2>
                <InfoHintButton
                  title={t('calculator.basicInfoTitle')}
                  body={t('calculator.basicInfoBody')}
                  ariaLabel={t('calculator.basicInfoTitle')}
                />
              </div>
              <p className="pl-[34px] text-xs font-medium text-[var(--text-muted)] leading-relaxed">
                {t('settlement.steps.3.desc')}
              </p>
              {usesDifferentSeparationRate && (
                <p className="pl-[34px] pt-1 text-[11px] font-semibold text-accent-neon leading-relaxed">
                  {language === 'bn'
                    ? `শেষ কর্মদিবস (${toBengaliDigits(separationDate)}) অনুযায়ী কার্যকর বেতন ৳${formatNumberLocalized(separationDefaultGross, language)} ও OT রেট ৳${formatNumberLocalized(effectiveOtRate, language)} স্বয়ংক্রিয়ভাবে নেওয়া হয়েছে।`
                    : `Auto-loaded effective salary ৳${formatNumberLocalized(separationDefaultGross, language)} and OT rate ৳${formatNumberLocalized(effectiveOtRate, language)} active on separation date (${separationDate}).`}
                </p>
              )}
            </div>

            <div className="pt-4 grid grid-cols-2 gap-3">
              <div className="flex flex-col justify-end">
                <label
                  htmlFor="settlement-basic"
                  className="block text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                >
                  {t('calculator.basicWageLabel')}
                </label>
                <div className="relative">
                  <input
                    id="settlement-basic"
                    type="number"
                    min="0"
                    value={basicWageInput}
                    onChange={(e) => {
                      hasManualWageEditRef.current = true;
                      setBasicWageInput(e.target.value);
                    }}
                    className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(basicWageInput) && <FilledCheckBadge />}
                </div>
              </div>

              <div className="flex flex-col justify-end">
                <label
                  htmlFor="settlement-gross"
                  className="block text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                >
                  {t('calculator.grossSalaryLabel')}
                </label>
                <div className="relative">
                  <input
                    id="settlement-gross"
                    type="number"
                    min="0"
                    value={grossSalaryInput}
                    onChange={(e) => {
                      hasManualWageEditRef.current = true;
                      setGrossSalaryInput(e.target.value);
                    }}
                    className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(grossSalaryInput) && <FilledCheckBadge />}
                </div>
              </div>

              <div className="flex flex-col justify-end gap-1.5">
                <label
                  htmlFor="settlement-dearness"
                  className="block text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] leading-snug"
                >
                  {t('settlement.dearnessAllowanceLabel')}
                </label>
                <div className="relative">
                  <input
                    id="settlement-dearness"
                    type="number"
                    min="0"
                    value={dearnessAllowanceInput}
                    onChange={(e) => {
                      hasManualWageEditRef.current = true;
                      setDearnessAllowanceInput(e.target.value);
                    }}
                    className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(dearnessAllowanceInput) && <FilledCheckBadge />}
                </div>
                <ModernSelect
                  id="settlement-dearness-status"
                  ariaLabel={`${t('settlement.dearnessAllowanceLabel')} — ${t('settlement.wageComponentStatusLabel')}`}
                  value={dearnessAllowanceStatus}
                  onChange={(val) =>
                    setDearnessAllowanceStatus(val as SettlementWageComponentStatus)
                  }
                  options={(['unknown', 'confirmed_zero', 'amount_entered'] as const).map((s) => ({
                    value: s,
                    label: t(`settlement.wageComponentStatuses.${s}`),
                  }))}
                  menuMinWidth={190}
                />
              </div>

              <div className="flex flex-col justify-end gap-1.5">
                <label
                  htmlFor="settlement-adhoc"
                  className="block text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] leading-snug"
                >
                  {t('settlement.adhocInterimWageLabel')}
                </label>
                <div className="relative">
                  <input
                    id="settlement-adhoc"
                    type="number"
                    min="0"
                    value={adhocInterimWageInput}
                    onChange={(e) => {
                      hasManualWageEditRef.current = true;
                      setAdhocInterimWageInput(e.target.value);
                    }}
                    className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(adhocInterimWageInput) && <FilledCheckBadge />}
                </div>
                <ModernSelect
                  id="settlement-adhoc-status"
                  ariaLabel={`${t('settlement.adhocInterimWageLabel')} — ${t('settlement.wageComponentStatusLabel')}`}
                  value={adhocInterimWageStatus}
                  onChange={(val) =>
                    setAdhocInterimWageStatus(val as SettlementWageComponentStatus)
                  }
                  options={(['unknown', 'confirmed_zero', 'amount_entered'] as const).map((s) => ({
                    value: s,
                    label: t(`settlement.wageComponentStatuses.${s}`),
                  }))}
                  menuMinWidth={190}
                />
              </div>

              {!result.statutoryWageBasisVerified && result.wageBasisWarnings.length > 0 && (
                <p
                  role="note"
                  className="col-span-2 text-[11px] font-semibold text-[#C85A00] dark:text-[#FF9E44] leading-relaxed"
                >
                  {result.wageBasisWarnings.some(
                    (w) => w.includes('contradicts') || w.includes('amount_missing')
                  )
                    ? t('settlement.wageBasisContradictionNote')
                    : t('settlement.wageBasisPendingNote')}
                </p>
              )}

              <div className="flex flex-col justify-end col-span-2 sm:col-span-1">
                <label
                  htmlFor="settlement-contractual-benefit"
                  className="block text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                >
                  {t('settlement.contractualServiceBenefitLabel')}
                </label>
                <div className="relative">
                  <input
                    id="settlement-contractual-benefit"
                    type="number"
                    min="0"
                    value={contractualBenefitInput}
                    onChange={(e) => setContractualBenefitInput(e.target.value)}
                    className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(contractualBenefitInput) && <FilledCheckBadge />}
                </div>
              </div>

              <div className="col-span-2 rounded-control bg-[var(--bg-surface-2)] px-3.5 py-2.5 flex flex-col justify-center">
                <span className="text-[11px] font-semibold text-[var(--text-muted)] leading-snug">
                  {t('settlement.statutoryWageSummaryLabel')}
                </span>
                <span className="mt-0.5 text-[13px] font-bold text-[var(--text-primary)] tabular-nums">
                  {formatCurrencyBDT(numericBasic + numericDearness + numericAdhoc, language, 0)} · OT{' '}
                  <span className="text-accent-neon">
                    {formatCurrencyBDT(effectiveOtRate, language, 2)}/h
                  </span>
                </span>
                <span className="mt-0.5 text-[10.5px] font-medium text-[var(--text-muted)] leading-relaxed">
                  {t('settlement.contractualServiceBenefitHint')}
                </span>
              </div>
            </div>

            <div className="mt-5 pt-5 border-t border-[var(--border-subtle)] space-y-2.5">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-[var(--text-primary)]">
                  {t('settlement.gratuityPolicyLabel')}
                </span>
                <InfoHintButton
                  title={t('settlement.gratuityPolicyInfoTitle')}
                  body={t('settlement.gratuityPolicyInfoBody')}
                  ariaLabel={t('settlement.gratuityPolicyInfoTitle')}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1 rounded-control bg-[var(--bg-surface-2)] p-1">
                {POLICY_OPTIONS.map((policy) => {
                  const active = gratuityPolicy === policy;
                  return (
                    <button
                      key={policy}
                      type="button"
                      onClick={() => {
                        setGratuityPolicy(policy);
                        persistSettlementPrefs({ gratuityPolicy: policy });
                      }}
                      aria-pressed={active}
                      className={`min-h-[46px] rounded-[calc(var(--radius-control)-4px)] px-3 py-2 text-left sm:text-center transition-[transform,opacity,background-color,color,box-shadow] active:scale-[0.98] ${
                        active
                          ? 'bg-[#0C0E12] text-[#B8FF35] dark:bg-[#0B0D0E] dark:text-[#B8FF35] shadow-xs dark:ring-1 dark:ring-[#B8FF35]/40'
                          : 'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]/50'
                      }`}
                    >
                      <span className="block text-xs font-bold leading-snug">
                        {t(`settlement.policies.${policy}`)}
                      </span>
                      <span
                        className={`block mt-0.5 text-[10.5px] font-medium leading-[1.35] ${
                          active ? 'text-white/75 dark:text-[#F4F6FA]/70' : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {t(`settlement.policyHints.${policy}`)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Legal vs Factory Policy Wage Base Options (BLA Sec. 2(45), 20, 26, 119) */}
            <div className="mt-5 pt-5 border-t border-[var(--border-subtle)] space-y-3">
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-bold text-[var(--text-primary)]">
                    {t('settlement.leaveWageBaseLabel')}
                  </span>
                  <span className="text-[10.5px] font-semibold text-accent-neon shrink-0">
                    {t('settlement.sec119Tag')}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1 rounded-control bg-[var(--bg-surface-2)] p-1">
                  {(['gross', 'basic_da', 'sec119'] as LeaveEncashmentWageMode[]).map((mode) => {
                    const active = leaveEncashmentWageMode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => {
                          setLeaveEncashmentWageMode(mode);
                          if (mode === 'gross' || mode === 'basic_da') {
                            setLeaveEncashmentWageBase(mode);
                            persistSettlementPrefs({ leaveEncashmentWageBase: mode });
                          }
                        }}
                        aria-pressed={active}
                        className={`min-h-[44px] rounded-[calc(var(--radius-control)-4px)] px-2 py-1.5 text-[11px] font-bold leading-snug transition-[transform,opacity,background-color,color,box-shadow] active:scale-[0.98] ${
                          active
                            ? 'bg-[#0C0E12] text-[#B8FF35] dark:bg-[#0B0D0E] dark:text-[#B8FF35] shadow-xs dark:ring-1 dark:ring-[#B8FF35]/40'
                            : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]/50'
                        }`}
                      >
                        {t(`settlement.leaveWageBases.${mode}`)}
                      </button>
                    );
                  })}
                </div>
                {leaveEncashmentWageMode === 'sec119' && (
                  <div className="mt-4 pt-3.5 border-t border-[var(--border-subtle)] space-y-2.5">
                    <div>
                      <p className="text-[11.5px] font-bold text-[var(--text-primary)]">
                        {t('settlement.sec119Inputs.title')}
                      </p>
                      <p className="text-[10.5px] font-medium text-[var(--text-muted)] leading-snug">
                        {t('settlement.sec119Inputs.hint')}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="flex flex-col justify-end">
                        <label
                          htmlFor="settlement-sec119-wages"
                          className="block text-[10.5px] font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                        >
                          {t('settlement.sec119Inputs.fullTimeWagesLabel')}
                        </label>
                        <div className="relative">
                          <input
                            id="settlement-sec119-wages"
                            type="number"
                            min="0"
                            value={sec119FullTimeWagesInput}
                            onChange={(e) => setSec119FullTimeWagesInput(e.target.value)}
                            className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                          />
                          {hasFilledValue(sec119FullTimeWagesInput) && <FilledCheckBadge />}
                        </div>
                      </div>
                      <div className="flex flex-col justify-end">
                        <label
                          htmlFor="settlement-sec119-days"
                          className="block text-[10.5px] font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                        >
                          {t('settlement.sec119Inputs.workedDaysLabel')}
                        </label>
                        <div className="relative">
                          <input
                            id="settlement-sec119-days"
                            type="number"
                            min="0"
                            max="31"
                            value={sec119WorkedDaysInput}
                            onChange={(e) => setSec119WorkedDaysInput(e.target.value)}
                            className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                          />
                          {hasFilledValue(sec119WorkedDaysInput) && <FilledCheckBadge />}
                        </div>
                      </div>
                      <div className="flex flex-col justify-end">
                        <label
                          htmlFor="settlement-sec119-da"
                          className="block text-[10.5px] font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                        >
                          {t('settlement.sec119Inputs.daStatusLabel')}
                        </label>
                        <ModernSelect
                          id="settlement-sec119-da"
                          ariaLabel={t('settlement.sec119Inputs.daStatusLabel')}
                          value={sec119DaStatus}
                          onChange={(val) =>
                            setSec119DaStatus(val as FestivalWageComponentStatus)
                          }
                          options={(['unknown', 'confirmed_zero', 'amount_entered'] as const).map(
                            (s) => ({
                              value: s,
                              label: t(`settlement.sec119Inputs.componentStatuses.${s}`),
                            })
                          )}
                          menuMinWidth={190}
                        />
                      </div>
                      <div className="flex flex-col justify-end">
                        <label
                          htmlFor="settlement-sec119-adhoc"
                          className="block text-[10.5px] font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                        >
                          {t('settlement.sec119Inputs.adhocStatusLabel')}
                        </label>
                        <ModernSelect
                          id="settlement-sec119-adhoc"
                          ariaLabel={t('settlement.sec119Inputs.adhocStatusLabel')}
                          value={sec119AdhocStatus}
                          onChange={(val) =>
                            setSec119AdhocStatus(val as FestivalWageComponentStatus)
                          }
                          options={(['unknown', 'confirmed_zero', 'amount_entered'] as const).map(
                            (s) => ({
                              value: s,
                              label: t(`settlement.sec119Inputs.componentStatuses.${s}`),
                            })
                          )}
                          menuMinWidth={190}
                        />
                      </div>
                      <div className="flex flex-col justify-end">
                        <label
                          htmlFor="settlement-sec119-food"
                          className="block text-[10.5px] font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                        >
                          {t('settlement.sec119Inputs.foodGrainStatusLabel')}
                        </label>
                        <ModernSelect
                          id="settlement-sec119-food"
                          ariaLabel={t('settlement.sec119Inputs.foodGrainStatusLabel')}
                          value={sec119FoodGrainStatus}
                          onChange={(val) =>
                            setSec119FoodGrainStatus(val as FestivalFoodGrainStatus)
                          }
                          options={(['unknown', 'not_applicable', 'applicable'] as const).map(
                            (s) => ({
                              value: s,
                              label: t(`settlement.sec119Inputs.foodGrainStatuses.${s}`),
                            })
                          )}
                          menuMinWidth={190}
                        />
                      </div>
                      {sec119FoodGrainStatus === 'applicable' && (
                        <div className="flex flex-col justify-end">
                          <label
                            htmlFor="settlement-sec119-food-amt"
                            className="block text-[10.5px] font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                          >
                            {t('settlement.sec119Inputs.foodGrainAmountLabel')}
                          </label>
                          <div className="relative">
                            <input
                              id="settlement-sec119-food-amt"
                              type="number"
                              min="0"
                              value={sec119FoodGrainAmountInput}
                              onChange={(e) => setSec119FoodGrainAmountInput(e.target.value)}
                              className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                            />
                            {hasFilledValue(sec119FoodGrainAmountInput) && <FilledCheckBadge />}
                          </div>
                        </div>
                      )}
                    </div>
                    {result.leaveEncashmentSource === 'sec119_verified' &&
                    result.leaveEncashmentDailyRate !== null ? (
                      <p className="text-[11px] font-bold text-accent-neon tabular-nums">
                        {t('settlement.sec119Inputs.verifiedResult', {
                          rate: formatCurrencyBDT(result.leaveEncashmentDailyRate, language, 2),
                          days: formatNumberLocalized(
                            result.leaveEncashmentDenominatorDays ?? 0,
                            language
                          ),
                        })}
                      </p>
                    ) : result.leaveEncashmentStatus === 'insufficient_data' ? (
                      <p className="text-[11px] font-semibold text-[#C85A00] dark:text-[#FFB36B]">
                        {t('settlement.sec119Inputs.incompleteWarning')}
                      </p>
                    ) : null}
                  </div>
                )}
              </div>

              {(reason === 'retrenchment' || reason === 'termination') && (
                <div className="pt-4 border-t border-[var(--border-subtle)] space-y-2">
                  <span className="block text-xs font-bold text-[var(--text-primary)]">
                    {t('settlement.noticeWageBaseLabel')}
                  </span>
                  <div className="grid grid-cols-2 gap-1 rounded-control bg-[var(--bg-surface-2)] p-1">
                    {(['basic_da', 'gross'] as SettlementWageBase[]).map((base) => {
                      const active = noticePayWageBase === base;
                      return (
                        <button
                          key={base}
                          type="button"
                          onClick={() => {
                            setNoticePayWageBase(base);
                            persistSettlementPrefs({ noticePayWageBase: base });
                          }}
                          aria-pressed={active}
                          className={`min-h-[44px] rounded-[calc(var(--radius-control)-4px)] px-2.5 py-1.5 text-xs font-bold transition-[transform,opacity,background-color,color,box-shadow] active:scale-[0.98] ${
                            active
                              ? 'bg-[#0C0E12] text-[#B8FF35] dark:bg-[#0B0D0E] dark:text-[#B8FF35] shadow-xs dark:ring-1 dark:ring-[#B8FF35]/40'
                              : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]/50'
                          }`}
                        >
                          {t(`settlement.noticeWageBases.${base}`)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-5 pt-4 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3 print:hidden">
              <div className="min-w-0">
                <p className="text-[10.5px] font-semibold text-[var(--text-muted)] truncate">
                  {t('settlement.nextStepBtn')}
                </p>
                <p className="text-xs font-bold text-[var(--text-primary)] truncate">
                  {t('settlement.steps.3.nextLabel')}
                </p>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  goToStep(4);
                }}
                className="btn-md inline-flex items-center justify-center gap-1.5 liquid-neon-btn px-4 whitespace-nowrap shrink-0"
              >
                <span>{t('settlement.nextStepBtn')}</span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </section>

          {/* Step 3 -> Step 4 Connector */}
          <div className="flex justify-center py-0.5 print:hidden" aria-hidden="true">
            <span className="flex h-6 w-6 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-accent-neon shadow-xs">
              <ArrowDown className="w-3.5 h-3.5" />
            </span>
          </div>

          {/* 4. Earned Leave Auto-Calculator (18-day / 14-day rule), Pending Dues & Deductions */}
          <section
            id="settlement-step-4"
            onClick={() => markStepInteracted(4)}
            onFocusCapture={() => markStepInteracted(4)}
            className={`scroll-mt-20 rounded-card glossy-card p-4 sm:p-5 transition-colors ${
              activeStep === 4 ? 'border-[var(--border-strong)]' : ''
            }`}
          >
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex items-start gap-2.5 min-w-0">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-control text-[11px] font-bold tabular-nums mt-[1px] ${
                      activeStep === 4
                        ? 'bg-[#0C0E12] text-[#B8FF35] dark:bg-[#B8FF35] dark:text-[#0C0E12]'
                        : 'bg-[var(--bg-surface-2)] text-[var(--text-secondary)]'
                    }`}
                    aria-hidden="true"
                  >
                    {formatNumberLocalized(4, language)}
                  </span>
                  <h2 className="text-[15px] sm:text-base font-bold leading-snug text-[var(--text-primary)] min-w-0">
                    {t('settlement.duesHeading')}{' '}
                    <span className="inline-flex items-center align-middle -translate-y-[1px]">
                      <InfoHintButton
                        title={t('settlement.earnedLeaveInfoTitle')}
                        body={t('settlement.earnedLeaveInfoBody')}
                        ariaLabel={t('settlement.earnedLeaveInfoTitle')}
                      />
                    </span>
                  </h2>
                </div>
                <p className="pl-[34px] text-xs font-medium text-[var(--text-muted)] leading-relaxed">
                  {t('settlement.steps.4.desc')}
                </p>
              </div>

              <div className="pl-[34px] sm:pl-0 shrink-0">
                <button
                  type="button"
                  onClick={handleFillFromUnpaidReconciliation}
                  className="btn-xs shrink-0 whitespace-nowrap inline-flex items-center gap-1 sm:gap-1.5 rounded-control border px-2 sm:px-2.5 py-1 active:scale-[0.98] transition-[transform,opacity,background-color,color,border-color] border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-secondary)] hover:border-[#75E900]/50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-accent-neon" aria-hidden="true" />
                  <span>{t('settlement.fillMonthLogBtn')}</span>
                </button>
              </div>
            </div>

            {/* App Data & PaySlip Reconciliation Status Strip */}
            <div className="pt-4">
              <div className="rounded-control bg-[var(--bg-surface-2)] px-3.5 py-2.5 text-[11.5px] leading-relaxed space-y-2">
                {appReconciliation.hasPaySlipConflict && (
                  <div
                    role="alert"
                    className="pb-2 border-b border-[#FF8A24]/30 flex items-start gap-2 text-[11.5px] leading-relaxed"
                  >
                    <AlertTriangle
                      className="w-3.5 h-3.5 text-[#C85A00] dark:text-[#FF9E44] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 space-y-0.5">
                      <p className="font-bold text-[#C85A00] dark:text-[#FF9E44]">
                        {t('payslipConflict.bannerTitle', {
                          count: formatNumberLocalized(
                            appReconciliation.paySlipConflictMonths.length,
                            language
                          ),
                        })}
                      </p>
                      <p className="text-[var(--text-secondary)]">
                        {t('payslipConflict.bannerDesc', {
                          months: appReconciliation.paySlipConflictMonths.join(', '),
                        })}
                      </p>
                    </div>
                  </div>
                )}
                {appReconciliation.unpaid.unpaidMonthCount > 0 ? (
                  <>
                    <p className="font-semibold text-[var(--text-secondary)] tabular-nums">
                      {t('settlement.reconciliationSummary', {
                        months: formatNumberLocalized(
                          appReconciliation.unpaid.unpaidMonthCount,
                          language
                        ),
                        days: formatNumberLocalized(
                          appReconciliation.unpaid.pendingWorkedDays,
                          language
                        ),
                        fridays: formatNumberLocalized(
                          appReconciliation.unpaid.pendingPaidFridaysIncluded,
                          language
                        ),
                        ot: formatNumberLocalized(
                          appReconciliation.unpaid.pendingOtHours,
                          language,
                          1
                        ),
                        paid: formatNumberLocalized(
                          appReconciliation.unpaid.paidMonthsExcludedCount,
                          language
                        ),
                      })}
                    </p>
                    <button
                      type="button"
                      onClick={() => setIsReconciliationExpanded((prev) => !prev)}
                      aria-expanded={isReconciliationExpanded}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-accent-neon hover:underline"
                    >
                      <span>
                        {isReconciliationExpanded
                          ? t('settlement.hideMonthlyBreakdownBtn')
                          : t('settlement.showMonthlyBreakdownBtn')}
                      </span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform ${
                          isReconciliationExpanded ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                    {isReconciliationExpanded && (
                      <div className="pt-1.5 border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] tabular-nums">
                        {appReconciliation.unpaid.unpaidMonths.map((u) => {
                          const extras = Math.round(
                            u.snackNightPay +
                              u.holidayDutyBonus +
                              u.festivalCompensationConfirmed +
                              u.attendanceBonus +
                              u.targetBonus
                          );
                          return (
                            <div
                              key={u.monthYear}
                              className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-1 last:pb-0.5 text-[11px]"
                            >
                              <span className="font-bold text-[var(--text-primary)]">
                                {formatMonthYearLocalized(u.monthYear, language)}
                              </span>
                              <span className="font-semibold text-[var(--text-secondary)]">
                                {formatNumberLocalized(u.payableDays, language)}{' '}
                                {language === 'bn' ? 'দিন' : 'd'} ·{' '}
                                {formatNumberLocalized(u.otHours, language, 1)}{' '}
                                {language === 'bn' ? 'ঘণ্টা ওটি' : 'h OT'}
                                {extras > 0
                                  ? ` · +${formatCurrencyBDT(extras, language, 0)}`
                                  : ''}
                                {u.festivalBonus > 0
                                  ? ` · +${formatCurrencyBDT(u.festivalBonus, language, 0)} ${
                                      language === 'bn' ? 'উৎসব' : 'Eid'
                                    }`
                                  : ''}
                                {u.deductions > 0
                                  ? ` · -${formatCurrencyBDT(u.deductions, language, 0)}`
                                  : ''}
                              </span>
                              {(u.attendanceBonus > 0 ||
                                u.targetBonus > 0 ||
                                u.targetBonusUnverifiedAmount > 0) && (
                                <span className="w-full text-[10px] font-semibold text-[var(--text-muted)]">
                                  {[
                                    u.attendanceBonus > 0
                                      ? `${t('settlement.attendanceBonusShortLabel')}: +${formatCurrencyBDT(u.attendanceBonus, language, 0)}`
                                      : null,
                                    u.targetBonus > 0
                                      ? `${t('settlement.targetBonusShortLabel')}: +${formatCurrencyBDT(u.targetBonus, language, 0)}`
                                      : null,
                                    u.targetBonusUnverifiedAmount > 0
                                      ? `${t('settlement.targetBonusPotentialShortLabel')}: ${formatCurrencyBDT(u.targetBonusUnverifiedAmount, language, 0)}`
                                      : null,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                ) : (
                  <p className="font-semibold text-[var(--text-muted)] tabular-nums">
                    {t('settlement.reconciliationEmptyNote', {
                      paid: formatNumberLocalized(
                        appReconciliation.unpaid.paidMonthsExcludedCount,
                        language
                      ),
                    })}
                  </p>
                )}

                {appReconciliation.unpaid.hasUnverifiedTargetBonusPolicy && (
                  <p
                    role="note"
                    className="pt-1.5 border-t border-[var(--border-subtle)] flex items-start gap-1.5 text-[11px] font-semibold text-[#A64700] dark:text-[#FF9E44]"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      {t('settlement.targetBonusUnverifiedPolicyNote', {
                        amount: formatCurrencyBDT(
                          appReconciliation.unpaid.targetBonusUnverifiedTotal,
                          language,
                          0
                        ),
                        months: appReconciliation.unpaid.unverifiedTargetBonusMonths
                          .map((ym) => formatMonthYearLocalized(ym, language))
                          .join(', '),
                      })}
                    </span>
                  </p>
                )}

                {appReconciliation.unpaid.festivalCompensationPendingDays > 0 && (
                  <p
                    role="note"
                    className="pt-1.5 border-t border-[var(--border-subtle)] flex items-start gap-1.5 text-[11px] font-semibold text-[#A64700] dark:text-[#FF9E44]"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      {t('settlement.festivalPendingDaysNote', {
                        days: formatNumberLocalized(
                          appReconciliation.unpaid.festivalCompensationPendingDays,
                          language
                        ),
                      })}
                    </span>
                  </p>
                )}

                {appReconciliation.unpaid.separationMonthLocked && (
                  <p className="pt-1.5 border-t border-[var(--border-subtle)] flex items-start gap-1.5 font-semibold text-[#C85A00] dark:text-[#FF9E44]">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{t('settlement.separationMonthPaidNote')}</span>
                  </p>
                )}
              </div>
            </div>

            {/* Auto Earned Leave Sub-Calculator (14-day / 18-day rule & 40d/60d cap) */}
            <div className="mt-5 pt-5 border-t border-[var(--border-subtle)] space-y-4">
              <div className="flex items-center gap-1.5 min-w-0">
                <CalendarCheck className="w-4 h-4 text-accent-neon shrink-0" aria-hidden="true" />
                <p className="text-xs font-bold text-[var(--text-primary)]">
                  {t('settlement.earnedLeaveAutoTitle')}
                </p>
              </div>

              {/* Worked Days Source (3-column segmented control) */}
              <div className="space-y-1.5">
                <span className="block text-[11px] font-bold text-[var(--text-muted)]">
                  {t('settlement.leaveSourceLabel')}
                </span>
                <div className="grid grid-cols-3 gap-1 rounded-control bg-[var(--bg-surface-2)] p-1">
                  {(
                    [
                      ['hybrid', 'settlement.hybridWorkedBtn'],
                      ['tenure', 'settlement.estimateByTenureBtn'],
                      ['logs', 'settlement.useLoggedAttendanceBtn'],
                    ] as const
                  ).map(([mode, labelKey]) => {
                    const isActiveSource = autoSyncLeaveFromTenure && leaveSourceMode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => handleSelectEarnedLeaveSource(mode)}
                        aria-pressed={isActiveSource}
                        className={`min-h-[44px] h-full rounded-[calc(var(--radius-control)-4px)] px-2 py-2 text-[length:var(--btn-text-xs)] font-bold leading-tight text-center flex items-center justify-center transition-[transform,opacity,background-color,color,box-shadow] active:scale-[0.98] ${
                          isActiveSource
                            ? 'bg-[#0C0E12] text-[#B8FF35] dark:bg-[#0B0D0E] dark:text-[#B8FF35] shadow-xs dark:ring-1 dark:ring-[#B8FF35]/40'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {t(labelKey)}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Non-destructive Legacy v1 Confirmation Banners */}
              {needsLegacyDivisorConfirmation && (
                <div
                  role="note"
                  className="pt-3 border-t border-[var(--border-subtle)] space-y-2 text-[11.5px] leading-relaxed"
                >
                  <p className="font-bold text-[#C85A00] dark:text-[#FF9E44] flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{t('settlement.legacyDivisorConfirmTitle')}</span>
                  </p>
                  <p className="text-[var(--text-secondary)]">
                    {t('settlement.legacyDivisorConfirmDesc')}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setLeaveDivisor(18);
                        setLeaveDivisorSource('explicit');
                        persistSettlementPrefs({
                          leaveDivisor: 18,
                          leaveDivisorSource: 'explicit',
                        });
                        syncEarnedLeaveFromInputs(
                          workedDaysForLeaveInput,
                          takenAnnualLeaveInput,
                          18,
                          leaveMaxCap
                        );
                      }}
                      className="rounded-control bg-[#0C0E12] text-[#B8FF35] dark:bg-[#B8FF35] dark:text-[#0C0E12] px-2.5 py-1.5 text-[11px] font-bold active:scale-[0.98]"
                    >
                      {t('settlement.legacyDivisorSwitch18Btn')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLeaveDivisor(14);
                        setLeaveDivisorSource('explicit');
                        persistSettlementPrefs({
                          leaveDivisor: 14,
                          leaveDivisorSource: 'explicit',
                        });
                        syncEarnedLeaveFromInputs(
                          workedDaysForLeaveInput,
                          takenAnnualLeaveInput,
                          14,
                          leaveMaxCap
                        );
                      }}
                      className="rounded-control bg-[var(--bg-surface-2)] text-[var(--text-primary)] px-3 py-2 text-[11px] font-bold hover:text-accent-neon active:scale-[0.98] transition-colors"
                    >
                      {t('settlement.legacyDivisorKeep14Btn')}
                    </button>
                  </div>
                </div>
              )}

              {needsLegacyCapConfirmation && (
                <div
                  role="note"
                  className="pt-3 border-t border-[var(--border-subtle)] space-y-2 text-[11.5px] leading-relaxed"
                >
                  <p className="font-bold text-[#C85A00] dark:text-[#FF9E44] flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{t('settlement.legacyCapConfirmTitle')}</span>
                  </p>
                  <p className="text-[var(--text-secondary)]">
                    {t('settlement.legacyCapConfirmDesc', {
                      savedCap: formatNumberLocalized(leaveMaxCap, language),
                      policyCap: formatNumberLocalized(policyDefaultCap, language),
                    })}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setLeaveMaxCap(policyDefaultCap);
                        setLeaveMaxCapSource('explicit');
                        persistSettlementPrefs({
                          leaveMaxCap: policyDefaultCap,
                          leaveMaxCapSource: 'explicit',
                        });
                        syncEarnedLeaveFromInputs(
                          workedDaysForLeaveInput,
                          takenAnnualLeaveInput,
                          leaveDivisor,
                          policyDefaultCap
                        );
                      }}
                      className="rounded-control bg-[#0C0E12] text-[#B8FF35] dark:bg-[#B8FF35] dark:text-[#0C0E12] px-2.5 py-1.5 text-[11px] font-bold active:scale-[0.98]"
                    >
                      {t('settlement.legacyCapSwitchBtn', {
                        policyCap: formatNumberLocalized(policyDefaultCap, language),
                      })}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLeaveMaxCap(leaveMaxCap);
                        setLeaveMaxCapSource('explicit');
                        persistSettlementPrefs({
                          leaveMaxCap,
                          leaveMaxCapSource: 'explicit',
                        });
                        syncEarnedLeaveFromInputs(
                          workedDaysForLeaveInput,
                          takenAnnualLeaveInput,
                          leaveDivisor,
                          leaveMaxCap
                        );
                      }}
                      className="rounded-control bg-[var(--bg-surface-2)] text-[var(--text-primary)] px-3 py-2 text-[11px] font-bold hover:text-accent-neon active:scale-[0.98] transition-colors"
                    >
                      {t('settlement.legacyCapKeepBtn', {
                        savedCap: formatNumberLocalized(leaveMaxCap, language),
                      })}
                    </button>
                  </div>
                </div>
              )}

              {(() => {
                const status = appReconciliation.earnedLeave.calculationStatus;
                const aggDays = appReconciliation.earnedLeave.payslipAggregateWorkedDays ?? 0;
                const aggMonths = appReconciliation.earnedLeave.payslipAggregateMonths ?? [];
                const overlapMonths = appReconciliation.earnedLeave.mixedOverlapMonths ?? [];
                const overlapDays = appReconciliation.earnedLeave.mixedOverlapPayslipWorkedDays ?? 0;
                const hasOverlap = Boolean(appReconciliation.earnedLeave.hasUnresolvedOverlap);
                const conflictMonths = appReconciliation.earnedLeave.duplicateConflictMonths ?? [];
                const conflictDetails = appReconciliation.earnedLeave.duplicateConflictDetails ?? [];
                const hasDuplicateConflict = Boolean(
                  appReconciliation.earnedLeave.hasDuplicateMonthConflict
                );
                const hasOverride =
                  leaveDivisorSource === 'explicit' || leaveMaxCapSource === 'explicit';
                const showUnverified =
                  hasDuplicateConflict ||
                  (!hasOverride &&
                    (status === 'UNVERIFIED_AGE' ||
                      status === 'UNVERIFIED_CATEGORY' ||
                      status === 'INSUFFICIENT_DATA'));
                if (!showUnverified && aggDays <= 0 && !hasOverlap && !hasDuplicateConflict) {
                  return null;
                }
                const conflictSummary = conflictDetails
                  .map(
                    (d) =>
                      `${d.monthYear}: [${d.conflictingPresentDays
                        .map((v) => formatNumberLocalized(v, language))
                        .join(', ')}]`
                  )
                  .join(' · ');
                return (
                  <div
                    role="note"
                    className="pt-3 border-t border-[var(--border-subtle)] text-[11.5px] leading-relaxed text-[var(--text-secondary)] space-y-1.5"
                  >
                    {showUnverified && (
                      <>
                        <p className="font-bold text-[#C85A00] dark:text-[#FF9E44] flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>
                            {hasDuplicateConflict
                              ? language === 'bn'
                                ? 'ডুপ্লিকেট পে-স্লিপে পরস্পরবিরোধী কর্মদিবস'
                                : 'Conflicting duplicate monthly PaySlips'
                              : status === 'UNVERIFIED_AGE'
                                ? language === 'bn'
                                  ? 'জন্মতারিখ নেই — বিধিবদ্ধ হার অনুমান করা হয়নি'
                                  : 'DOB missing — statutory rate not assumed'
                                : hasOverlap
                                  ? language === 'bn'
                                    ? 'হাজিরা ও পে-স্লিপ ওভারল্যাপ অমীমাংসিত'
                                    : 'Unresolved attendance & PaySlip overlap'
                                  : status === 'INSUFFICIENT_DATA'
                                    ? language === 'bn'
                                      ? 'অপর্যাপ্ত তারিখ তথ্য — বিধিবদ্ধ হিসাব যাচাই হয়নি'
                                      : 'Insufficient date data — statutory accrual unverified'
                                    : language === 'bn'
                                      ? 'অযাচাইকৃত প্রতিষ্ঠান/বয়স শ্রেণি'
                                      : 'Unverified establishment/age category'}
                          </span>
                        </p>
                        <p>
                          {hasDuplicateConflict
                            ? language === 'bn'
                              ? `দ্বন্দ্বপূর্ণ মাস (${conflictSummary || conflictMonths.join(', ')}): কোনো মান স্বয়ংক্রিয়ভাবে বাছাই, যোগ বা গড় করা হয়নি। স্পষ্ট ওভাররাইডও এই অমীমাংসিত দ্বন্দ্ব লুকায় না।${hasOverlap ? ` মিশ্র হাজিরা/পে-স্লিপ ওভারল্যাপও আছে (${overlapMonths.join(', ')})।` : ''}`
                              : `Conflicting month(s) (${conflictSummary || conflictMonths.join(', ')}): no value was automatically selected, summed, or averaged. Explicit overrides do not conceal this conflict.${hasOverlap ? ` Mixed attendance/PaySlip overlap also exists (${overlapMonths.join(', ')}).` : ''}`
                            : status === 'UNVERIFIED_AGE'
                              ? language === 'bn'
                                ? 'সঠিক জন্মতারিখ প্রোফাইল সেটিংসে যোগ করুন, অথবা নিচ থেকে নিজ দায়িত্বে স্পষ্ট অর্জনের হার/সীমা নির্বাচন করুন।'
                                : 'Add your date of birth in Profile Settings, or explicitly select a divisor/cap override below.'
                              : hasOverlap
                                ? language === 'bn'
                                  ? `মিশ্র মাস (${overlapMonths.join(', ')}): আংশিক হাজিরার কারণে পে-স্লিপের মোট ${formatNumberLocalized(overlapDays, language)} দিন বাদ বা যোগ করা হয়নি।`
                                  : `Mixed month(s) (${overlapMonths.join(', ')}): ${formatNumberLocalized(overlapDays, language)} PaySlip aggregate day(s) were neither discarded nor added due to potential partial-attendance overlap.`
                                : language === 'bn'
                                  ? 'সঠিক যোগদানের তারিখ/জন্মতারিখ ও তারিখভিত্তিক হাজিরা নিশ্চিত করুন, অথবা নিচ থেকে নিজ দায়িত্বে স্পষ্ট ওভাররাইড নির্বাচন করুন।'
                                  : 'Ensure valid join date, DOB, and date-level attendance logs, or explicitly select a divisor/cap override below.'}
                        </p>
                        {!hasDuplicateConflict && status === 'UNVERIFIED_AGE' && hasOverlap && (
                          <p className="text-[var(--text-muted)]">
                            {language === 'bn'
                              ? `মিশ্র মাস (${overlapMonths.join(', ')}): আংশিক হাজিরার কারণে পে-স্লিপের মোট ${formatNumberLocalized(overlapDays, language)} দিন বাদ বা যোগ করা হয়নি।`
                              : `Mixed month(s) (${overlapMonths.join(', ')}): ${formatNumberLocalized(overlapDays, language)} PaySlip aggregate day(s) were neither discarded nor added due to potential partial-attendance overlap.`}
                          </p>
                        )}
                      </>
                    )}
                    {aggDays > 0 && (
                      <p className="font-semibold text-[var(--text-secondary)]">
                        {language === 'bn'
                          ? `পে-স্লিপ মোট কর্মদিবস (শুধু পে-স্লিপ মাস): ${formatNumberLocalized(aggDays, language)} দিন (${aggMonths.join(', ')}) — কোনো কাল্পনিক তারিখ তৈরি করা হয়নি।`
                          : `PaySlip-only aggregate worked days: ${formatNumberLocalized(aggDays, language)} days (${aggMonths.join(', ')}) — no dates were fabricated from monthly totals.`}
                      </p>
                    )}
                  </div>
                );
              })()}

              {/* Accrual Rate (14 vs 18 days) */}
              <div className="space-y-1.5">
                <span className="block text-[11px] font-bold text-[var(--text-muted)]">
                  {t('settlement.leaveDivisorLabel')}
                  {leaveDivisorSource === 'explicit'
                    ? language === 'bn'
                      ? ' (ওভাররাইড)'
                      : ' (override)'
                    : ''}
                </span>
                <div className="grid grid-cols-2 gap-1 rounded-control bg-[var(--bg-surface-2)] p-1">
                  {([14, 18] as EarnedLeaveDivisor[]).map((div) => {
                    const selected = leaveDivisor === div;
                    return (
                      <button
                        key={div}
                        type="button"
                        onClick={() => {
                          setLeaveDivisor(div);
                          setLeaveDivisorSource('explicit');
                          persistSettlementPrefs({
                            leaveDivisor: div,
                            leaveDivisorSource: 'explicit',
                          });
                          syncEarnedLeaveFromInputs(
                            workedDaysForLeaveInput,
                            takenAnnualLeaveInput,
                            div,
                            leaveMaxCap
                          );
                        }}
                        aria-pressed={selected}
                        className={`min-h-[44px] h-full flex items-center justify-center rounded-[calc(var(--radius-control)-4px)] px-3 py-2 text-[length:var(--btn-text-xs)] font-bold leading-snug text-center transition-[transform,opacity,background-color,color,box-shadow] active:scale-[0.98] ${
                          selected
                            ? 'bg-[#0C0E12] text-[#B8FF35] dark:bg-[#0B0D0E] dark:text-[#B8FF35] shadow-xs dark:ring-1 dark:ring-[#B8FF35]/40'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {t(`settlement.leaveDivisor.${div}`)}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Max Carry-Forward Limit (40 vs 60 days) */}
              <div className="space-y-1.5">
                <span className="block text-[11px] font-bold text-[var(--text-muted)]">
                  {t('settlement.leaveCapLabel')}
                  {leaveMaxCapSource === 'explicit'
                    ? language === 'bn'
                      ? ' (ওভাররাইড)'
                      : ' (override)'
                    : ''}
                </span>
                <div className="grid grid-cols-2 gap-1 rounded-control bg-[var(--bg-surface-2)] p-1">
                  {([40, 60] as EarnedLeaveMaxCap[]).map((cap) => {
                    const selected = leaveMaxCap === cap;
                    return (
                      <button
                        key={cap}
                        type="button"
                        onClick={() => {
                          setLeaveMaxCap(cap);
                          setLeaveMaxCapSource('explicit');
                          persistSettlementPrefs({
                            leaveMaxCap: cap,
                            leaveMaxCapSource: 'explicit',
                          });
                          syncEarnedLeaveFromInputs(
                            workedDaysForLeaveInput,
                            takenAnnualLeaveInput,
                            leaveDivisor,
                            cap
                          );
                        }}
                        aria-pressed={selected}
                        className={`min-h-[44px] h-full flex items-center justify-center rounded-[calc(var(--radius-control)-4px)] px-3 py-2 text-[length:var(--btn-text-xs)] font-bold leading-snug text-center transition-[transform,opacity,background-color,color,box-shadow] active:scale-[0.98] ${
                          selected
                            ? 'bg-[#0C0E12] text-[#B8FF35] dark:bg-[#0B0D0E] dark:text-[#B8FF35] shadow-xs dark:ring-1 dark:ring-[#B8FF35]/40'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {t(`settlement.leaveCap.${cap}`)}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="flex flex-col justify-end">
                  <label
                    htmlFor="settlement-worked-days-total"
                    className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                  >
                    {t('settlement.totalWorkedDaysLabel')}
                  </label>
                  <div className="relative">
                    <input
                      id="settlement-worked-days-total"
                      type="number"
                      min="0"
                      value={workedDaysForLeaveInput}
                      onChange={(e) => {
                        const val = e.target.value;
                        setAutoSyncLeaveFromTenure(false);
                        setWorkedDaysForLeaveInput(val);
                        syncEarnedLeaveFromInputs(val, takenAnnualLeaveInput, leaveDivisor, leaveMaxCap);
                      }}
                      className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                    />
                    {hasFilledValue(workedDaysForLeaveInput) && <FilledCheckBadge />}
                  </div>
                </div>
                <div className="flex flex-col justify-end">
                  <label
                    htmlFor="settlement-taken-leave-days"
                    className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                  >
                    {t('settlement.takenEarnedLeaveLabel')}
                  </label>
                  <div className="relative">
                    <input
                      id="settlement-taken-leave-days"
                      type="number"
                      min="0"
                      step="0.5"
                      value={takenAnnualLeaveInput}
                      onChange={(e) => {
                        const val = e.target.value;
                        hasManualTakenLeaveEditRef.current = true;
                        setTakenAnnualLeaveInput(val);
                        syncEarnedLeaveFromInputs(
                          workedDaysForLeaveInput,
                          val,
                          leaveDivisor,
                          leaveMaxCap
                        );
                      }}
                      className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                    />
                    {hasFilledValue(takenAnnualLeaveInput) && <FilledCheckBadge />}
                  </div>
                </div>
              </div>

              <p className="text-[11px] font-semibold text-[var(--text-muted)] tabular-nums leading-relaxed">
                {t('settlement.earnedLeaveBreakdownNote', {
                  worked: formatNumberLocalized(earnedLeavePreview.presentDays, language),
                  divisor: formatNumberLocalized(earnedLeavePreview.divisor, language),
                  earned: formatNumberLocalized(earnedLeavePreview.grossEarnedDays, language),
                  taken: formatNumberLocalized(earnedLeavePreview.takenDays, language, 1),
                  remaining: formatNumberLocalized(earnedLeavePreview.remainingDays, language, 1),
                })}
                {earnedLeavePreview.cappedAtLimit
                  ? ` · ${t('settlement.earnedLeaveCapNote', {
                      cap: formatNumberLocalized(earnedLeavePreview.maxCapDays, language),
                    })}`
                  : ''}
              </p>

              {!isJoinDateValid && (
                <p
                  role="note"
                  className="text-[11px] font-semibold text-[#C85A00] dark:text-[#FFB36B] leading-relaxed pt-1 border-t border-[var(--border-subtle)] flex items-start gap-1.5"
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{t('settlement.missingJoinDateNotice')}</span>
                </p>
              )}

              {isUnderOneYearService && (
                <p className="text-[11px] font-semibold text-[#C85A00] dark:text-[#FFB36B] leading-relaxed pt-2 border-t border-[var(--border-subtle)]">
                  {t('settlement.earnedLeaveUnder1YearNote')}
                </p>
              )}

              {/* Separate Optional Voluntary Company / Contractual Leave Benefit (never feeds into statutory EL days) */}
              <div className="space-y-2.5 pt-2 border-t border-[var(--border-subtle)]">
                <label className="flex items-start gap-2 text-[11px] font-semibold text-[var(--text-secondary)] cursor-pointer select-none">
                  <input
                    id="settlement-voluntary-benefit-toggle"
                    type="checkbox"
                    checked={showVoluntaryLeaveBenefit}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setShowVoluntaryLeaveBenefit(checked);
                      if (!checked) {
                        setVoluntaryLeaveBenefitInput('0');
                      }
                    }}
                    className="mt-0.5 rounded border-[var(--border-subtle)] accent-[#75E900]"
                  />
                  <span>{t('settlement.voluntaryUnder1YearToggle')}</span>
                </label>

                {showVoluntaryLeaveBenefit && (
                  <div className="pl-6 pt-1 space-y-1.5">
                    <label
                      htmlFor="settlement-voluntary-leave-benefit"
                      className="block text-[11px] font-bold text-[var(--text-secondary)] leading-snug"
                    >
                      {t('settlement.voluntaryLeaveBenefitLabel')}
                      <span className="ml-1.5 inline-block text-[10px] font-bold text-[#C85A00] dark:text-[#FF9E44]">
                        ({t('settlement.voluntaryUnder1YearBadge')})
                      </span>
                    </label>
                    <div className="relative">
                      <input
                        id="settlement-voluntary-leave-benefit"
                        type="number"
                        min="0"
                        step="1"
                        value={voluntaryLeaveBenefitInput}
                        onChange={(e) => {
                          setVoluntaryLeaveBenefitInput(e.target.value);
                        }}
                        className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                      />
                      {hasFilledValue(voluntaryLeaveBenefitInput) && <FilledCheckBadge />}
                    </div>
                    <p className="text-[11px] font-medium text-[var(--text-muted)] leading-relaxed">
                      {t('settlement.voluntaryLeaveBenefitHint')}
                    </p>
                  </div>
                )}
              </div>

              {isStatutoryElEligible && (Number(earnedLeaveDaysInput) || 0) > leaveMaxCap && (
                <p className="text-[11px] font-semibold text-[var(--text-secondary)] leading-relaxed pt-2 border-t border-[var(--border-subtle)]">
                  {t('settlement.earnedLeaveRefusedOverrideNote', {
                    cap: formatNumberLocalized(leaveMaxCap, language),
                  })}
                </p>
              )}
            </div>

            <div className="mt-5 pt-5 border-t border-[var(--border-subtle)] grid grid-cols-2 gap-3">
              <div className="flex flex-col justify-end">
                <label
                  htmlFor="settlement-earned-leave"
                  className="block text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                >
                  {t('settlement.earnedLeaveDaysLabel')}
                </label>
                <div className="relative">
                  <input
                    id="settlement-earned-leave"
                    type="number"
                    min="0"
                    max="120"
                    step="0.5"
                    disabled={!isStatutoryElEligible}
                    value={isStatutoryElEligible ? earnedLeaveDaysInput : '0'}
                    onChange={(e) => {
                      if (!isStatutoryElEligible) {
                        setEarnedLeaveDaysInput('0');
                        return;
                      }
                      setAutoSyncLeaveFromTenure(false);
                      setEarnedLeaveDaysInput(e.target.value);
                    }}
                    className={`app-input pr-9 font-bold tabular-nums disabled:opacity-60 disabled:cursor-not-allowed ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {isStatutoryElEligible && hasFilledValue(earnedLeaveDaysInput) && (
                    <FilledCheckBadge />
                  )}
                </div>
              </div>

              <div className="flex flex-col justify-end">
                <label
                  htmlFor="settlement-pending-days"
                  className="block text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                >
                  {t('settlement.pendingDaysLabel')}
                </label>
                <div className="relative">
                  <input
                    id="settlement-pending-days"
                    type="number"
                    min="0"
                    max="365"
                    step="0.5"
                    value={pendingDaysInput}
                    onChange={(e) => {
                      hasManualDuesEditRef.current = true;
                      setPendingDaysInput(e.target.value);
                    }}
                    className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(pendingDaysInput) && <FilledCheckBadge />}
                </div>
              </div>

              {!isStatutoryElEligible && (
                <p
                  role="note"
                  className="col-span-2 -mt-1.5 text-[10.5px] font-semibold text-[#C85A00] dark:text-[#FFB36B] leading-snug"
                >
                  {!isJoinDateValid
                    ? t('settlement.earnedLeaveLockedMissingJoinHint')
                    : t('settlement.earnedLeaveLockedUnder1YearHint')}
                </p>
              )}

              <div className="flex flex-col justify-end">
                <label
                  htmlFor="settlement-pending-ot"
                  className="block text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                >
                  {t('settlement.pendingOtLabel', {
                    rate: formatCurrencyBDT(effectiveOtRate, language, 2),
                  })}
                </label>
                <div className="relative">
                  <input
                    id="settlement-pending-ot"
                    type="number"
                    min="0"
                    step="0.5"
                    value={pendingOtInput}
                    onChange={(e) => {
                      hasManualDuesEditRef.current = true;
                      setPendingOtInput(e.target.value);
                    }}
                    className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(pendingOtInput) && <FilledCheckBadge />}
                </div>
              </div>

              <div className="flex flex-col justify-end">
                <label
                  htmlFor="settlement-pending-bonus"
                  className="block text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                >
                  {t('settlement.pendingBonusLabel')}
                </label>
                <div className="relative">
                  <input
                    id="settlement-pending-bonus"
                    type="number"
                    min="0"
                    value={pendingBonusInput}
                    onChange={(e) => {
                      hasManualDuesEditRef.current = true;
                      setPendingBonusInput(e.target.value);
                    }}
                    className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(pendingBonusInput) && <FilledCheckBadge />}
                </div>
              </div>

              <div className="flex flex-col justify-end">
                <label
                  htmlFor="settlement-festival-bonus"
                  className="block text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                >
                  {t('settlement.festivalBonusLabel')}
                </label>
                <div className="relative">
                  <input
                    id="settlement-festival-bonus"
                    type="number"
                    min="0"
                    value={festivalBonusInput}
                    onChange={(e) => {
                      hasManualDuesEditRef.current = true;
                      setFestivalBonusInput(e.target.value);
                    }}
                    className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(festivalBonusInput) && <FilledCheckBadge />}
                </div>
              </div>

              <div className="flex flex-col justify-end">
                <label
                  htmlFor="settlement-provident-fund"
                  className="block text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                >
                  {t('settlement.providentFundLabel')}
                </label>
                <div className="relative">
                  <input
                    id="settlement-provident-fund"
                    type="number"
                    min="0"
                    value={providentFundInput}
                    onChange={(e) => {
                      hasManualDuesEditRef.current = true;
                      setProvidentFundInput(e.target.value);
                    }}
                    className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(providentFundInput) && <FilledCheckBadge />}
                </div>
              </div>

              <div className="flex flex-col justify-end">
                <label
                  htmlFor="settlement-advance"
                  className="block text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                >
                  {t('settlement.advanceDeductionLabel')}
                </label>
                <div className="relative">
                  <input
                    id="settlement-advance"
                    type="number"
                    min="0"
                    value={advanceInput}
                    onChange={(e) => {
                      hasManualDuesEditRef.current = true;
                      setAdvanceInput(e.target.value);
                    }}
                    className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(advanceInput) && <FilledCheckBadge />}
                </div>
              </div>

              <div className="flex flex-col justify-end">
                <label
                  htmlFor="settlement-other-deduction"
                  className="block text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                >
                  {t('settlement.otherDeductionLabel')}
                </label>
                <div className="relative">
                  <input
                    id="settlement-other-deduction"
                    type="number"
                    min="0"
                    value={otherDeductionInput}
                    onChange={(e) => {
                      hasManualDuesEditRef.current = true;
                      setOtherDeductionInput(e.target.value);
                    }}
                    className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(otherDeductionInput) && <FilledCheckBadge />}
                </div>
              </div>

              <div className="flex flex-col justify-between">
                <label
                  htmlFor="settlement-already-encashed-leave"
                  className="block text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                >
                  {t('settlement.alreadyEncashedLeaveLabel')}
                </label>
                <div className="relative">
                  <input
                    id="settlement-already-encashed-leave"
                    type="number"
                    min="0"
                    step="0.5"
                    value={alreadyEncashedLeaveInput}
                    onChange={(e) => setAlreadyEncashedLeaveInput(e.target.value)}
                    className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(alreadyEncashedLeaveInput) && <FilledCheckBadge />}
                </div>
              </div>

              <div className="flex flex-col justify-between">
                <label
                  htmlFor="settlement-already-paid-festival"
                  className="block text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                >
                  {t('settlement.alreadyPaidFestivalBonusLabel')}
                </label>
                <div className="relative">
                  <input
                    id="settlement-already-paid-festival"
                    type="number"
                    min="0"
                    value={alreadyPaidFestivalInput}
                    onChange={(e) => setAlreadyPaidFestivalInput(e.target.value)}
                    className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(alreadyPaidFestivalInput) && <FilledCheckBadge />}
                </div>
              </div>

              <div className="flex flex-col justify-between">
                <label
                  htmlFor="settlement-confirmed-other-dues"
                  className="block text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                >
                  {t('settlement.confirmedOtherDuesLabel')}
                </label>
                <div className="relative">
                  <input
                    id="settlement-confirmed-other-dues"
                    type="number"
                    min="0"
                    value={confirmedOtherDuesInput}
                    onChange={(e) => setConfirmedOtherDuesInput(e.target.value)}
                    className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(confirmedOtherDuesInput) && <FilledCheckBadge />}
                </div>
              </div>

              <div className="flex flex-col justify-between">
                <label
                  htmlFor="settlement-outstanding-loan"
                  className="block text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                >
                  {t('settlement.outstandingLoanLabel')}
                </label>
                <div className="relative">
                  <input
                    id="settlement-outstanding-loan"
                    type="number"
                    min="0"
                    value={outstandingLoanInput}
                    onChange={(e) => setOutstandingLoanInput(e.target.value)}
                    className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(outstandingLoanInput) && <FilledCheckBadge />}
                </div>
              </div>

              <div className="flex flex-col justify-between">
                <label
                  htmlFor="settlement-pf-employee"
                  className="block text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                >
                  {t('settlement.pfEmployeeLabel')}
                </label>
                <div className="relative">
                  <input
                    id="settlement-pf-employee"
                    type="number"
                    min="0"
                    value={pfEmployeeInput}
                    onChange={(e) => setPfEmployeeInput(e.target.value)}
                    className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(pfEmployeeInput) && <FilledCheckBadge />}
                </div>
              </div>

              <div className="flex flex-col justify-between">
                <label
                  htmlFor="settlement-pf-employer"
                  className="block text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                >
                  {t('settlement.pfEmployerLabel')}
                </label>
                <div className="relative">
                  <input
                    id="settlement-pf-employer"
                    type="number"
                    min="0"
                    value={pfEmployerInput}
                    onChange={(e) => setPfEmployerInput(e.target.value)}
                    className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(pfEmployerInput) && <FilledCheckBadge />}
                </div>
              </div>
            </div>
            <div className="mt-5 pt-4 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 print:hidden">
              <div className="min-w-0">
                <p className="text-[10.5px] font-bold text-[var(--text-muted)]">
                  {t('settlement.stepFinalBadge')}
                </p>
                <p className="text-xs font-bold text-[var(--text-primary)] truncate">
                  {calcPhase === 'calculating' ? (
                    t('settlement.calcInProgressNote')
                  ) : isResultReadyAndFresh ? (
                    <>
                      {t('settlement.calcVerifiedSummary')} ·{' '}
                      <span className="text-accent-neon tabular-nums">
                        {formatCurrencyBDT(displayResult.netSettlement, language, 0)}
                      </span>
                    </>
                  ) : isDirtyAfterCalc ? (
                    t('settlement.inputsModifiedNote')
                  ) : (
                    t('settlement.readyToCalculateTitle')
                  )}
                </p>
              </div>
              <button
                type="button"
                disabled={calcPhase === 'calculating'}
                data-calc-phase={isDirtyAfterCalc && calcPhase === 'ready' ? 'dirty' : calcPhase}
                onClick={(e) => {
                  e.stopPropagation();
                  handleCalculateSettlement();
                }}
                className={`btn-md relative overflow-hidden inline-flex items-center justify-center gap-2 rounded-control px-4 py-2 whitespace-nowrap shrink-0 transition-[transform,opacity,background-color,color,border-color] ${
                  calcPhase === 'calculating'
                    ? 'bg-[#0C0E12] text-white border border-[#B8FF35]/50 cursor-wait'
                    : isResultReadyAndFresh
                      ? 'liquid-neon-btn ring-1 ring-[#67C500]/50 dark:ring-[#B8FF35]/50'
                      : 'liquid-neon-btn'
                }`}
              >
                {calcPhase === 'calculating' && (
                  <motion.span
                    key="calc-progress-sweep"
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{
                      duration: prefersReducedMotion ? 0.6 : 6,
                      ease: 'linear',
                    }}
                    className="pointer-events-none absolute inset-0 origin-left bg-[#B8FF35]/20"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10 inline-flex items-center justify-center gap-2">
                  {calcPhase === 'calculating' ? (
                    <>
                      <span
                        className="relative flex h-5 w-5 items-center justify-center shrink-0"
                        aria-hidden="true"
                      >
                        <span className="bh-orbit-ring absolute inset-0 rounded-full border-2 border-transparent border-t-[#B8FF35] border-r-[#75E900]" />
                        <BrandLogo size={12} />
                      </span>
                      <span>{t(`settlement.calculatingStep${calcStageIndex}`)}</span>
                    </>
                  ) : isResultReadyAndFresh ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{t('settlement.calcSuccessBtn')}</span>
                      <ArrowDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    </>
                  ) : (
                    <>
                      <Calculator className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>
                        {committedSnapshot !== null
                          ? t('settlement.recalculateBtn')
                          : t('settlement.calculateBtn')}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    </>
                  )}
                </span>
              </button>
            </div>
          </section>

          {/* Mobile Step 4 -> Final Result Connector */}
          <div className="flex lg:hidden justify-center py-0.5 print:hidden" aria-hidden="true">
            <span className="flex h-6 w-6 items-center justify-center rounded-full border border-[#75E900]/45 bg-[#0C0E12] text-[#B8FF35] shadow-xs">
              <ArrowDown className="w-3.5 h-3.5" />
            </span>
          </div>
        </div>

        {/* Right: Live Settlement Hero Result & Legal Safeguard */}
        <div
          id="settlement-result"
          className="scroll-mt-20 lg:col-span-5 space-y-4 lg:sticky lg:top-6 print:static"
        >
          <motion.section
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18 }}
            data-result-state={
              calcPhase === 'calculating'
                ? 'calculating'
                : isResultReadyAndFresh
                  ? 'ready'
                  : isDirtyAfterCalc
                    ? 'dirty'
                    : 'idle'
            }
            className={`rounded-card glossy-hero text-white [-webkit-print-color-adjust:exact] [print-color-adjust:exact] print:shadow-none ${
              calcPhase === 'calculating' || !isResultReadyAndFresh ? 'p-5 space-y-4' : ''
            } ${activeStep === 5 || isResultReadyAndFresh ? 'ring-1 ring-[#B8FF35]/45' : ''}`}
          >
            <div className="hidden print:block border-b border-white/20 px-5 pt-4 pb-2 text-[11px] text-white/85">
              <p className="font-bold text-white">
                {profile.full_name} ({profile.worker_id}) · {companyName}
              </p>
              <p className="mt-0.5 tabular-nums">
                {committedSnapshot?.joinDate ?? joinDate} →{' '}
                {committedSnapshot?.separationDate ?? separationDate} (
                {committedSnapshot?.tenureText ?? tenureText}) ·{' '}
                {t(`settlement.reasons.${committedSnapshot?.reason ?? reason}`)}
              </p>
            </div>

            {calcPhase === 'calculating' ? (
              <div
                role="status"
                aria-live="polite"
                className="relative z-10 py-8 flex flex-col items-center justify-center text-center space-y-4"
              >
                <div className="relative flex h-18 w-18 items-center justify-center">
                  <span
                    className="bh-orbit-ring absolute inset-0 rounded-full border-2 border-white/15 border-t-[#B8FF35]"
                    aria-hidden="true"
                  />
                  <div className="relative z-10 flex items-center justify-center">
                    <BrandLogo size={38} />
                  </div>
                </div>

                <div className="space-y-1.5 max-w-xs">
                  <p className="text-xs font-semibold text-[#B8FF35]">
                    {t('settlement.resultHeading')}
                  </p>
                  <p className="text-[11px] font-semibold text-white/75 tabular-nums">
                    {t('settlement.calcStageProgress', {
                      current: formatNumberLocalized(calcStageIndex, language),
                      total: formatNumberLocalized(5, language),
                    })}
                  </p>
                  <p className="text-sm font-bold text-white">
                    {t(`settlement.calculatingStep${calcStageIndex}`)}
                  </p>
                  <p className="text-[11.5px] text-white/70 leading-relaxed">
                    {t('settlement.calcInProgressNote')}
                  </p>
                </div>

                <div
                  className="h-1.5 w-44 overflow-hidden rounded-full bg-white/15"
                  aria-hidden="true"
                >
                  <motion.div
                    key="hero-calc-bar"
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{
                      duration: prefersReducedMotion ? 0.6 : 6,
                      ease: 'linear',
                    }}
                    className="h-full origin-left rounded-full bg-[#B8FF35]"
                  />
                </div>
              </div>
            ) : !isResultReadyAndFresh ? (
              <div className="relative z-10 py-3 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#B8FF35]">
                    {t('settlement.resultHeading')}
                  </p>
                  <span className="text-[11px] font-bold text-white/70">
                    {t('settlement.awaitingBadge')}
                  </span>
                </div>

                <div className="flex items-center gap-3.5 pt-1">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-chip bg-white/8">
                    <BrandLogo size={30} glow />
                  </div>
                  <div className="min-w-0">
                    <p className="text-2xl sm:text-3xl font-bold text-white/85 tabular-nums">
                      ৳ — —
                    </p>
                    <p className="text-xs font-semibold text-white/65">
                      {isDirtyAfterCalc
                        ? t('settlement.inputsModifiedNote')
                        : t('settlement.awaitingAmountPlaceholder')}
                    </p>
                  </div>
                </div>

                <p className="rounded-control bg-white/[0.06] px-3.5 py-2.5 text-[11.5px] font-medium text-white/80 leading-relaxed">
                  {isDirtyAfterCalc
                    ? t('settlement.staleResultHint')
                    : t('settlement.awaitingHint')}
                </p>

                <button
                  type="button"
                  onClick={() => goToStep(4)}
                  className="btn-md w-full liquid-neon-btn px-4 py-2.5 flex items-center justify-center gap-2"
                >
                  <Calculator className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{t('settlement.goToCalculateBtn')}</span>
                </button>
              </div>
            ) : (
              <SettlementResultCard
                signatureKey={committedSnapshot.signature}
                result={displayResult}
                profile={profile}
                companyName={companyName}
                designationLabel={designationLabel}
                joinDate={committedSnapshot.joinDate}
                separationDate={committedSnapshot.separationDate}
                tenureText={formatServiceTenure(
                  committedSnapshot.joinDate,
                  language,
                  committedSnapshot.separationDate
                )}
                reason={committedSnapshot.reason}
                reasonLabel={t(`settlement.reasons.${committedSnapshot.reason}`)}
                lifetimeStats={committedSnapshot.lifetimeStats}
                language={language}
                onCopySummary={(hidden) => handleCopySummary(hidden)}
                onPrint={() => window.print()}
              />
            )}
          </motion.section>

          {/* 30-Working-Day Legal Payment Deadline & Helpline Safeguard */}
          <section className="rounded-card glossy-card p-4 sm:p-5 print:hidden">
            <div className="flex items-start gap-3 pb-4 border-b border-[var(--border-subtle)]">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-chip bg-[#0C0E12] text-[#B8FF35]">
                <FileCheck2 className="w-4 h-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="text-[14px] sm:text-[15px] font-bold leading-snug text-[var(--text-primary)]">
                  {t('settlement.deadlineTitle', {
                    days: language === 'bn' ? toBengaliDigits(30) : '30',
                  })}
                </h2>
                <p className="mt-1 text-xs font-medium text-[var(--text-muted)] leading-relaxed">
                  {t('settlement.deadlineBody')}
                </p>
              </div>
            </div>

            <div className="pt-2">
              <Link
                to="/info?tab=helplines"
                className="group flex items-center gap-3 rounded-control px-2.5 py-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] active:scale-[0.99] transition-[transform,background-color]"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-[var(--bg-surface-2)] text-accent-neon group-hover:bg-[var(--bg-surface)] transition-colors">
                  <PhoneCall className="w-4 h-4" aria-hidden="true" />
                </span>
                <span className="flex-1 min-w-0 text-[13px] font-bold leading-snug truncate">
                  {t('settlement.difeHelplineBtn')}
                </span>
                <ArrowRight
                  className="w-4 h-4 shrink-0 text-[var(--text-muted)] group-hover:text-[var(--text-primary)] group-hover:translate-x-0.5 transition-[transform,color]"
                  aria-hidden="true"
                />
              </Link>

              <div className="ml-[58px] mr-2.5 h-px bg-[var(--border-subtle)]" aria-hidden="true" />

              <Link
                to="/info?tab=laws"
                className="group flex items-center gap-3 rounded-control px-2.5 py-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] active:scale-[0.99] transition-[transform,background-color]"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-[var(--bg-surface-2)] text-accent-neon group-hover:bg-[var(--bg-surface)] transition-colors">
                  <Scale className="w-4 h-4" aria-hidden="true" />
                </span>
                <span className="flex-1 min-w-0 text-[13px] font-bold leading-snug truncate">
                  {t('settlement.readLawBtn')}
                </span>
                <ArrowRight
                  className="w-4 h-4 shrink-0 text-[var(--text-muted)] group-hover:text-[var(--text-primary)] group-hover:translate-x-0.5 transition-[transform,color]"
                  aria-hidden="true"
                />
              </Link>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
