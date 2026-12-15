import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import toast from 'react-hot-toast';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  Banknote,
  Briefcase,
  Building2,
  Calculator,
  CalendarCheck,
  CalendarDays,
  Check,
  CheckCircle2,
  Copy,
  FileCheck2,
  LogOut,
  PhoneCall,
  Printer,
  RotateCcw,
  Scale,
  ShieldAlert,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BrandLogo } from '../components/BrandLogo';
import { InfoHintButton } from '../components/InfoHintButton';
import { SmartDateInput } from '../components/SmartDateInput';
import { useApp } from '../context/AppContext';
import {
  DEFAULT_NIGHT_BILL_BDT,
  DEFAULT_SNACK_BILL_BDT,
  calculateGrossFromGrade,
  calculateHourlyOtRate,
  calculateMonthlyPayroll,
} from '../utils/calculations';
import {
  countInclusiveDays,
  formatCurrencyBDT,
  formatNumberLocalized,
  formatServiceTenure,
  getCurrentMonthYear,
  getTodayIsoDate,
  parseIsoDateParts,
  toBengaliDigits,
} from '../utils/dateHelpers';
import {
  calculateEarnedLeaveFromAttendance,
  calculateFinalSettlement,
  estimateWorkedDaysFromTenure,
  formatSettlementShareText,
  type EarnedLeaveDivisor,
  type GratuityPolicy,
  type SeparationReason,
} from '../utils/finalSettlementEngine';

const REASON_OPTIONS: Array<{
  key: SeparationReason;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'resignation', icon: LogOut },
  { key: 'retrenchment', icon: Building2 },
  { key: 'termination', icon: ShieldAlert },
  { key: 'retirement', icon: UserCheck },
];

const POLICY_OPTIONS: GratuityPolicy[] = ['statutory', 'gratuity_auto', 'gratuity_30'];

export const FinalSettlementPage: React.FC = () => {
  const { t } = useTranslation();
  const {
    language,
    profile,
    activeGrade,
    companies,
    attendance,
    overtime,
    leaves,
  } = useApp();

  const today = getTodayIsoDate();
  const currentMonth = getCurrentMonthYear();
  const defaultGross = useMemo(
    () =>
      profile.base_salary > 0
        ? profile.base_salary
        : calculateGrossFromGrade(activeGrade),
    [activeGrade, profile.base_salary]
  );

  const loggedPresentTotal = useMemo(
    () => attendance.filter((a) => a.status !== 'absent').length,
    [attendance]
  );

  const approvedAnnualLeaveDaysTotal = useMemo(
    () =>
      leaves
        .filter((lv) => lv.leave_type === 'annual' && lv.status === 'approved')
        .reduce((sum, lv) => sum + countInclusiveDays(lv.start_date, lv.end_date), 0),
    [leaves]
  );

  const initialJoinDate = profile.join_date || '2024-02-01';
  const initialEstimatedWorkedDays = useMemo(
    () => estimateWorkedDaysFromTenure(initialJoinDate, today),
    [initialJoinDate, today]
  );
  const initialEarnedCalc = useMemo(
    () =>
      calculateEarnedLeaveFromAttendance({
        presentDays: initialEstimatedWorkedDays,
        takenAnnualLeaveDays: approvedAnnualLeaveDaysTotal,
        divisor: 18,
      }),
    [approvedAnnualLeaveDaysTotal, initialEstimatedWorkedDays]
  );

  const currentMonthPayroll = useMemo(
    () =>
      calculateMonthlyPayroll({
        monthYear: currentMonth,
        profile,
        grade: activeGrade,
        attendance,
        overtime,
      }),
    [activeGrade, attendance, currentMonth, overtime, profile]
  );

  const defaultHourlyOtRate = useMemo(
    () =>
      calculateHourlyOtRate(
        activeGrade.basic_wage,
        profile.custom_ot_rate,
        profile.dearness_allowance ?? 0
      ),
    [activeGrade.basic_wage, profile.custom_ot_rate, profile.dearness_allowance]
  );

  const [joinDate, setJoinDate] = useState<string>(initialJoinDate);
  const [separationDate, setSeparationDate] = useState<string>(today);
  const [reason, setReason] = useState<SeparationReason>('resignation');
  const [noticeServedOrGiven, setNoticeServedOrGiven] = useState<boolean>(true);
  const [gratuityPolicy, setGratuityPolicy] = useState<GratuityPolicy>('statutory');

  const [basicWageInput, setBasicWageInput] = useState<string>(String(activeGrade.basic_wage));
  const [grossSalaryInput, setGrossSalaryInput] = useState<string>(String(defaultGross));

  const prefersReducedMotion = useReducedMotion();
  const [activeStep, setActiveStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [syncSpinCount, setSyncSpinCount] = useState<number>(0);
  const [isSyncingVisual, setIsSyncingVisual] = useState<boolean>(false);
  const syncFeedbackTimeoutRef = useRef<number | null>(null);

  type CalcPhase = 'idle' | 'calculating' | 'ready';
  const [calcPhase, setCalcPhase] = useState<CalcPhase>('idle');
  const [calcStageIndex, setCalcStageIndex] = useState<1 | 2 | 3>(1);
  const [committedSnapshot, setCommittedSnapshot] = useState<{
    signature: string;
    result: ReturnType<typeof calculateFinalSettlement>;
    joinDate: string;
    separationDate: string;
    reason: SeparationReason;
    tenureText: string;
  } | null>(null);
  const calcTimersRef = useRef<number[]>([]);

  const hasManualDateEditRef = useRef<boolean>(false);
  const hasManualWageEditRef = useRef<boolean>(false);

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

  // Earned Leave Auto-Calculator State (18 days or 2026 amended 14 days per 1 earned leave)
  const [leaveDivisor, setLeaveDivisor] = useState<EarnedLeaveDivisor>(18);
  const [autoSyncLeaveFromTenure, setAutoSyncLeaveFromTenure] = useState<boolean>(true);
  const [workedDaysForLeaveInput, setWorkedDaysForLeaveInput] = useState<string>(
    String(initialEstimatedWorkedDays)
  );
  const [takenAnnualLeaveInput, setTakenAnnualLeaveInput] = useState<string>(
    String(approvedAnnualLeaveDaysTotal)
  );
  const [earnedLeaveDaysInput, setEarnedLeaveDaysInput] = useState<string>(
    String(initialEarnedCalc.remainingDays)
  );

  // Automatically reflect profile join_date (including async Supabase hydration or Profile page edits)
  useEffect(() => {
    if (hasManualDateEditRef.current) return;
    if (!profile.join_date || !parseIsoDateParts(profile.join_date)) return;
    setJoinDate(profile.join_date);
    if (autoSyncLeaveFromTenure) {
      const est = estimateWorkedDaysFromTenure(profile.join_date, separationDate);
      const estStr = String(est);
      setWorkedDaysForLeaveInput(estStr);
      const calc = calculateEarnedLeaveFromAttendance({
        presentDays: est,
        takenAnnualLeaveDays: Math.max(0, Number(takenAnnualLeaveInput) || 0),
        divisor: leaveDivisor,
      });
      setEarnedLeaveDaysInput(String(calc.remainingDays));
    }
  }, [
    autoSyncLeaveFromTenure,
    leaveDivisor,
    profile.join_date,
    separationDate,
    takenAnnualLeaveInput,
  ]);

  // Keep Basic & Gross synced with profile/grade updates until user edits them manually
  useEffect(() => {
    if (hasManualWageEditRef.current) return;
    setBasicWageInput(String(activeGrade.basic_wage));
    setGrossSalaryInput(String(defaultGross));
  }, [activeGrade.basic_wage, defaultGross]);

  const [pendingDaysInput, setPendingDaysInput] = useState<string>(
    String(
      Math.min(
        30,
        currentMonthPayroll.presentDays +
          currentMonthPayroll.fridayDutyDays +
          currentMonthPayroll.holidayDutyDays
      )
    )
  );
  const [pendingOtInput, setPendingOtInput] = useState<string>(
    String(currentMonthPayroll.totalOtHours)
  );
  const [pendingBonusInput, setPendingBonusInput] = useState<string>(
    String(
      Math.round(
        currentMonthPayroll.snackBillCount * (profile.snack_bill_rate ?? DEFAULT_SNACK_BILL_BDT) +
          currentMonthPayroll.nightBillCount * (profile.night_bill_rate ?? DEFAULT_NIGHT_BILL_BDT)
      )
    )
  );
  const [advanceInput, setAdvanceInput] = useState<string>('0');

  const numericBasic = Math.max(0, Number(basicWageInput) || 0);
  const numericGross = Math.max(0, Number(grossSalaryInput) || 0);
  const effectiveOtRate = useMemo(() => {
    const custom =
      typeof profile.custom_ot_rate === 'number' && profile.custom_ot_rate > 0
        ? profile.custom_ot_rate
        : null;
    return calculateHourlyOtRate(numericBasic, custom, profile.dearness_allowance ?? 0);
  }, [numericBasic, profile.custom_ot_rate, profile.dearness_allowance]);

  const earnedLeavePreview = useMemo(
    () =>
      calculateEarnedLeaveFromAttendance({
        presentDays: Math.max(0, Number(workedDaysForLeaveInput) || 0),
        takenAnnualLeaveDays: Math.max(0, Number(takenAnnualLeaveInput) || 0),
        divisor: leaveDivisor,
      }),
    [leaveDivisor, takenAnnualLeaveInput, workedDaysForLeaveInput]
  );

  const syncEarnedLeaveFromInputs = (
    nextWorked: string,
    nextTaken: string,
    nextDivisor: EarnedLeaveDivisor
  ) => {
    const calc = calculateEarnedLeaveFromAttendance({
      presentDays: Math.max(0, Number(nextWorked) || 0),
      takenAnnualLeaveDays: Math.max(0, Number(nextTaken) || 0),
      divisor: nextDivisor,
    });
    setEarnedLeaveDaysInput(String(calc.remainingDays));
  };

  const handleDateRangeChange = (nextJoinDate: string, nextSeparationDate: string) => {
    hasManualDateEditRef.current = true;
    setJoinDate(nextJoinDate);
    setSeparationDate(nextSeparationDate);
    if (autoSyncLeaveFromTenure) {
      const est = estimateWorkedDaysFromTenure(nextJoinDate, nextSeparationDate);
      const estStr = String(est);
      setWorkedDaysForLeaveInput(estStr);
      syncEarnedLeaveFromInputs(estStr, takenAnnualLeaveInput, leaveDivisor);
    }
  };

  const handleEstimateWorkedDaysFromTenure = () => {
    const est = estimateWorkedDaysFromTenure(joinDate, separationDate);
    const estStr = String(est);
    setAutoSyncLeaveFromTenure(true);
    setWorkedDaysForLeaveInput(estStr);
    syncEarnedLeaveFromInputs(estStr, takenAnnualLeaveInput, leaveDivisor);
    toast.success(
      t('settlement.estimatedWorkedDaysToast', {
        days: formatNumberLocalized(est, language),
      })
    );
  };

  const handleFillWorkedDaysFromLogs = () => {
    const presentStr = String(loggedPresentTotal);
    const takenStr = String(approvedAnnualLeaveDaysTotal);
    setAutoSyncLeaveFromTenure(false);
    setWorkedDaysForLeaveInput(presentStr);
    setTakenAnnualLeaveInput(takenStr);
    syncEarnedLeaveFromInputs(presentStr, takenStr, leaveDivisor);
    toast.success(
      t('settlement.loggedWorkedDaysToast', {
        days: formatNumberLocalized(loggedPresentTotal, language),
      })
    );
  };

  const result = useMemo(
    () =>
      calculateFinalSettlement({
        joinDate,
        separationDate,
        basicWage: numericBasic,
        grossSalary: numericGross,
        hourlyOtRate: effectiveOtRate,
        separationReason: reason,
        noticeServedOrGiven,
        gratuityPolicy,
        unavailedEarnedLeaveDays: Math.max(0, Number(earnedLeaveDaysInput) || 0),
        pendingWorkedDays: Math.max(0, Number(pendingDaysInput) || 0),
        pendingOtHours: Math.max(0, Number(pendingOtInput) || 0),
        pendingAllowances: Math.max(0, Number(pendingBonusInput) || 0),
        advanceDeduction: Math.max(0, Number(advanceInput) || 0),
      }),
    [
      advanceInput,
      earnedLeaveDaysInput,
      effectiveOtRate,
      gratuityPolicy,
      joinDate,
      noticeServedOrGiven,
      numericBasic,
      numericGross,
      pendingBonusInput,
      pendingDaysInput,
      pendingOtInput,
      reason,
      separationDate,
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
        numericBasic,
        numericGross,
        effectiveOtRate,
        reason,
        noticeServedOrGiven,
        gratuityPolicy,
        earnedLeaveDaysInput,
        pendingDaysInput,
        pendingOtInput,
        pendingBonusInput,
        advanceInput,
      ]),
    [
      advanceInput,
      earnedLeaveDaysInput,
      effectiveOtRate,
      gratuityPolicy,
      joinDate,
      noticeServedOrGiven,
      numericBasic,
      numericGross,
      pendingBonusInput,
      pendingDaysInput,
      pendingOtInput,
      reason,
      separationDate,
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
    };

    const durationMs = prefersReducedMotion ? 500 : 3500;
    const t1 = window.setTimeout(() => setCalcStageIndex(2), Math.round(durationMs * 0.34));
    const t2 = window.setTimeout(() => setCalcStageIndex(3), Math.round(durationMs * 0.68));
    const t3 = window.setTimeout(() => {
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

    calcTimersRef.current.push(t1, t2, t3);
  };

  const companyName = useMemo(
    () =>
      companies.find((c) => c.id === profile.company_id)?.name ??
      profile.custom_company_name ??
      'RMG Factory',
    [companies, profile.company_id, profile.custom_company_name]
  );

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
    const nextJoin = profile.join_date || '2024-02-01';
    setJoinDate(nextJoin);
    setBasicWageInput(String(activeGrade.basic_wage));
    setGrossSalaryInput(String(defaultGross));
    setAutoSyncLeaveFromTenure(true);
    const estDays = estimateWorkedDaysFromTenure(nextJoin, separationDate);
    const estStr = String(estDays);
    setWorkedDaysForLeaveInput(estStr);
    syncEarnedLeaveFromInputs(estStr, takenAnnualLeaveInput, leaveDivisor);
    toast.success(t('settlement.resetToast'));
  };

  const handleFillFromCurrentMonth = () => {
    const worked = Math.min(
      30,
      currentMonthPayroll.presentDays +
        currentMonthPayroll.fridayDutyDays +
        currentMonthPayroll.holidayDutyDays
    );
    const allowances = Math.round(
      currentMonthPayroll.snackBillCount * (profile.snack_bill_rate ?? DEFAULT_SNACK_BILL_BDT) +
        currentMonthPayroll.nightBillCount * (profile.night_bill_rate ?? DEFAULT_NIGHT_BILL_BDT)
    );
    setPendingDaysInput(String(worked));
    setPendingOtInput(String(currentMonthPayroll.totalOtHours));
    setPendingBonusInput(String(allowances));
    toast.success(t('settlement.filledFromMonthToast'));
  };

  const handleCopySummary = async () => {
    const activeSnap = committedSnapshot;
    const shareText = formatSettlementShareText({
      workerName: profile.full_name,
      workerId: profile.worker_id,
      companyName,
      joinDate: activeSnap?.joinDate ?? joinDate,
      separationDate: activeSnap?.separationDate ?? separationDate,
      reasonLabel: t(`settlement.reasons.${activeSnap?.reason ?? reason}`),
      result: activeSnap?.result ?? result,
      language,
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

  const showNoticeToggle = reason !== 'retirement';

  return (
    <div className="space-y-4 pb-6">
      {/* Header */}
      <header className="flex flex-col gap-2 px-1 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#090D0A] text-[#B8FF35] border border-[#B8FF35]/30 shadow-xs"
            aria-hidden="true"
          >
            <Scale className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--text-primary)] leading-tight">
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

        <span className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-xl border border-[#B8FF35]/35 bg-[#090D0A] dark:bg-[#B8FF35]/12 px-3 py-1.5 text-[11px] font-extrabold text-[#B8FF35] shrink-0">
          <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{t('settlement.lawTag')}</span>
        </span>
      </header>

      {/* Step-by-Step Guided Progress Bar */}
      <nav
        aria-label={t('settlement.title')}
        className="rounded-3xl glossy-card p-3.5 sm:p-4 space-y-3 print:hidden"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11.5px] sm:text-xs font-semibold text-[var(--text-muted)] leading-snug">
            {t('settlement.flowGuidePrompt')}
          </p>
          <span className="text-[11px] font-extrabold text-accent-neon whitespace-nowrap shrink-0 tabular-nums">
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
            className="pointer-events-none absolute top-[18px] left-[10%] right-[10%] h-[2px] rounded-full bg-[var(--border-subtle)]"
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#75E900] to-[#B8FF35] transition-all duration-300"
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
                className="relative z-10 flex flex-col items-center justify-start gap-1.5 min-h-[48px] px-0.5 py-0.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF35]/70 group"
              >
                <span
                  className={`flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-xl text-xs font-extrabold tabular-nums transition-all ${
                    isCurrent
                      ? 'bg-[#090D0A] text-[#B8FF35] dark:bg-[#B8FF35] dark:text-[#090D0A] border border-[#B8FF35]/70 shadow-[0_6px_16px_-6px_rgba(117,233,0,0.55)] scale-105'
                      : isPast
                        ? 'bg-[var(--bg-surface)] text-accent-neon border border-[#75E900]/55'
                        : 'bg-[var(--bg-surface-2)] text-[var(--text-muted)] border border-[var(--border-subtle)] group-hover:border-[#75E900]/45'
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
            className={`scroll-mt-20 rounded-3xl glossy-card p-5 space-y-3.5 transition-colors ${
              activeStep === 1 ? 'border-[#75E900]/55 dark:border-[#B8FF35]/45' : ''
            }`}
          >
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold tabular-nums ${
                      activeStep === 1
                        ? 'bg-[#090D0A] text-[#B8FF35] dark:bg-[#B8FF35] dark:text-[#090D0A]'
                        : 'bg-[var(--bg-surface-2)] text-accent-neon border border-[var(--border-subtle)]'
                    }`}
                    aria-hidden="true"
                  >
                    {formatNumberLocalized(1, language)}
                  </span>
                  <CalendarDays className="w-4 h-4 text-accent-neon shrink-0" aria-hidden="true" />
                  <h2 className="text-sm sm:text-base font-extrabold tracking-tight text-[var(--text-primary)]">
                    {t('settlement.tenureHeading')}
                  </h2>
                  <InfoHintButton
                    title={t('settlement.sixMonthRuleTitle')}
                    body={t('settlement.sixMonthRuleBody')}
                    ariaLabel={t('settlement.sixMonthRuleTitle')}
                  />
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleResetWageFromProfile();
                  }}
                  data-syncing={isSyncingVisual ? 'true' : 'false'}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] font-extrabold whitespace-nowrap shrink-0 active:scale-95 transition-all ${
                    isSyncingVisual
                      ? 'border-[#75E900] bg-[#B8FF35]/18 text-[var(--text-primary)] shadow-[0_0_0_2px_rgba(184,255,53,0.22)]'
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
              <p className="text-[11.5px] font-medium text-[var(--text-muted)] leading-snug">
                {t('settlement.steps.1.desc')}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="settlement-join-date"
                  className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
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
                  className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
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
                className="rounded-2xl border border-[#FF4545]/45 bg-[#FF4545]/10 px-3.5 py-2.5 flex items-center gap-2 text-xs font-bold text-[#FF4545]"
              >
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{t('settlement.invalidDateRange')}</span>
              </div>
            ) : (
              <div className="rounded-2xl glossy-subcard px-3.5 py-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold text-[var(--text-muted)]">
                    {t('settlement.exactTenureLabel')}
                  </p>
                  <p className="text-sm font-extrabold text-[var(--text-primary)] tabular-nums">
                    {tenureText || (language === 'bn' ? '০ দিন' : '0 days')}
                  </p>
                </div>

                <div className="text-right">
                  <p className="text-[11px] font-bold text-[var(--text-muted)]">
                    {t('settlement.countedYearsLabel')}
                  </p>
                  <p className="text-sm font-extrabold text-accent-neon tabular-nums">
                    {result.serviceBenefitEligible
                      ? t('settlement.yearsValue', {
                          years: formatNumberLocalized(result.statutoryCompletedYears, language),
                        })
                      : t('settlement.notEligibleYetShort')}
                  </p>
                </div>

                {result.roundedUpBySixMonthRule && (
                  <p className="w-full text-[11px] font-semibold text-accent-neon pt-1.5 border-t border-[var(--border-subtle)]">
                    {t('settlement.sixMonthRoundedNotice')}
                  </p>
                )}
              </div>
            )}
            <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 print:hidden">
              <div className="min-w-0">
                <p className="text-[10.5px] font-bold text-[var(--text-muted)] truncate">
                  {t('settlement.nextStepBtn')}
                </p>
                <p className="text-xs font-extrabold text-[var(--text-primary)] truncate">
                  {t('settlement.steps.1.nextLabel')}
                </p>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  goToStep(2);
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#75E900]/45 bg-[#090D0A] text-[#B8FF35] dark:bg-[#B8FF35]/16 dark:border-[#B8FF35]/55 px-3.5 py-2 text-xs font-extrabold whitespace-nowrap shrink-0 hover:border-[#B8FF35] active:scale-95 transition-all"
              >
                <span>{t('settlement.nextStepBtn')}</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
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
            className={`scroll-mt-20 rounded-3xl glossy-card p-5 space-y-3.5 transition-colors ${
              activeStep === 2 ? 'border-[#75E900]/55 dark:border-[#B8FF35]/45' : ''
            }`}
          >
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold tabular-nums ${
                    activeStep === 2
                      ? 'bg-[#090D0A] text-[#B8FF35] dark:bg-[#B8FF35] dark:text-[#090D0A]'
                      : 'bg-[var(--bg-surface-2)] text-accent-neon border border-[var(--border-subtle)]'
                  }`}
                  aria-hidden="true"
                >
                  {formatNumberLocalized(2, language)}
                </span>
                <Briefcase className="w-4 h-4 text-accent-neon shrink-0" aria-hidden="true" />
                <h2 className="text-sm sm:text-base font-extrabold tracking-tight text-[var(--text-primary)]">
                  {t('settlement.reasonHeading')}
                </h2>
                <InfoHintButton
                  title={t('settlement.reasonInfoTitle')}
                  body={t('settlement.reasonInfoBody')}
                  ariaLabel={t('settlement.reasonInfoTitle')}
                />
              </div>
              <p className="text-[11.5px] font-medium text-[var(--text-muted)] leading-snug">
                {t('settlement.steps.2.desc')}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
              {REASON_OPTIONS.map(({ key, icon: Icon }) => {
                const selected = reason === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setReason(key)}
                    aria-pressed={selected}
                    className={`min-h-[54px] rounded-2xl border px-2.5 sm:px-3.5 py-2 sm:py-2.5 text-left transition-all active:scale-[0.98] flex items-center gap-2 sm:gap-3 ${
                      selected
                        ? 'liquid-neon-btn'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-primary)] hover:border-[#75E900]/50'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        selected ? 'text-[#090D0A]' : 'text-accent-neon'
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[11.5px] sm:text-[13px] font-extrabold leading-tight">
                        {t(`settlement.reasons.${key}`)}
                      </p>
                      <p
                        className={`mt-0.5 text-[10px] sm:text-[11px] font-semibold leading-tight ${
                          selected ? 'text-[#090D0A]/75' : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {t(`settlement.reasonLaw.${key}`)}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {showNoticeToggle && (
              <div className="rounded-2xl glossy-subcard p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-xs font-extrabold text-[var(--text-primary)]">
                        {t(`settlement.noticeQuestion.${reason}`)}
                      </p>
                      <InfoHintButton
                        title={t('settlement.noticeInfoTitle')}
                        body={t(`settlement.noticeInfoBody.${reason}`)}
                        ariaLabel={t('settlement.noticeInfoTitle')}
                      />
                    </div>
                    <p className="mt-0.5 text-[11px] font-medium text-[var(--text-muted)]">
                      {t(`settlement.noticeHint.${reason}`)}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setNoticeServedOrGiven(true)}
                    className={`min-h-[42px] rounded-xl border px-3 text-xs font-extrabold transition-all active:scale-95 ${
                      noticeServedOrGiven
                        ? 'border-[#B8FF35]/45 bg-[#090D0A] text-[#B8FF35] dark:border-[#B8FF35]/65 dark:bg-[#B8FF35]/18'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
                    }`}
                  >
                    {t('settlement.noticeYes')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setNoticeServedOrGiven(false)}
                    className={`min-h-[42px] rounded-xl border px-3 text-xs font-extrabold transition-all active:scale-95 ${
                      !noticeServedOrGiven
                        ? 'border-[#FF8A24]/65 bg-[#FF8A24]/16 text-[#C85A00] dark:text-[#FF8A24]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
                    }`}
                  >
                    {t('settlement.noticeNo')}
                  </button>
                </div>
              </div>
            )}
            <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 print:hidden">
              <div className="min-w-0">
                <p className="text-[10.5px] font-bold text-[var(--text-muted)] truncate">
                  {t('settlement.nextStepBtn')}
                </p>
                <p className="text-xs font-extrabold text-[var(--text-primary)] truncate">
                  {t('settlement.steps.2.nextLabel')}
                </p>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  goToStep(3);
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#75E900]/45 bg-[#090D0A] text-[#B8FF35] dark:bg-[#B8FF35]/16 dark:border-[#B8FF35]/55 px-3.5 py-2 text-xs font-extrabold whitespace-nowrap shrink-0 hover:border-[#B8FF35] active:scale-95 transition-all"
              >
                <span>{t('settlement.nextStepBtn')}</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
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
            className={`scroll-mt-20 rounded-3xl glossy-card p-5 space-y-3.5 transition-colors ${
              activeStep === 3 ? 'border-[#75E900]/55 dark:border-[#B8FF35]/45' : ''
            }`}
          >
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold tabular-nums ${
                    activeStep === 3
                      ? 'bg-[#090D0A] text-[#B8FF35] dark:bg-[#B8FF35] dark:text-[#090D0A]'
                      : 'bg-[var(--bg-surface-2)] text-accent-neon border border-[var(--border-subtle)]'
                  }`}
                  aria-hidden="true"
                >
                  {formatNumberLocalized(3, language)}
                </span>
                <Banknote className="w-4 h-4 text-accent-neon shrink-0" aria-hidden="true" />
                <h2 className="text-sm sm:text-base font-extrabold tracking-tight text-[var(--text-primary)]">
                  {t('settlement.wageHeading')}
                </h2>
                <InfoHintButton
                  title={t('calculator.basicInfoTitle')}
                  body={t('calculator.basicInfoBody')}
                  ariaLabel={t('calculator.basicInfoTitle')}
                />
              </div>
              <p className="text-[11.5px] font-medium text-[var(--text-muted)] leading-snug">
                {t('settlement.steps.3.desc')}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col justify-between">
                <label
                  htmlFor="settlement-basic"
                  className="block text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                >
                  {t('calculator.basicWageLabel')}
                </label>
                <input
                  id="settlement-basic"
                  type="number"
                  min="0"
                  value={basicWageInput}
                  onChange={(e) => {
                    hasManualWageEditRef.current = true;
                    setBasicWageInput(e.target.value);
                  }}
                  className="app-input font-extrabold tabular-nums"
                />
              </div>

              <div className="flex flex-col justify-between">
                <label
                  htmlFor="settlement-gross"
                  className="block text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                >
                  {t('calculator.grossSalaryLabel')}
                </label>
                <input
                  id="settlement-gross"
                  type="number"
                  min="0"
                  value={grossSalaryInput}
                  onChange={(e) => {
                    hasManualWageEditRef.current = true;
                    setGrossSalaryInput(e.target.value);
                  }}
                  className="app-input font-extrabold tabular-nums"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center gap-1.5 mb-1.5">
                <span className="text-xs font-bold text-[var(--text-secondary)]">
                  {t('settlement.gratuityPolicyLabel')}
                </span>
                <InfoHintButton
                  title={t('settlement.gratuityPolicyInfoTitle')}
                  body={t('settlement.gratuityPolicyInfoBody')}
                  ariaLabel={t('settlement.gratuityPolicyInfoTitle')}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {POLICY_OPTIONS.map((policy) => {
                  const active = gratuityPolicy === policy;
                  return (
                    <button
                      key={policy}
                      type="button"
                      onClick={() => setGratuityPolicy(policy)}
                      aria-pressed={active}
                      className={`min-h-[46px] rounded-xl border px-3 py-2 text-left sm:text-center transition-all active:scale-95 ${
                        active
                          ? 'bg-[#090D0A] text-[#B8FF35] dark:bg-[#B8FF35] dark:text-[#090D0A] border-transparent shadow-xs'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-primary)]'
                      }`}
                    >
                      <span className="block text-xs font-extrabold">
                        {t(`settlement.policies.${policy}`)}
                      </span>
                      <span
                        className={`block mt-0.5 text-[10.5px] font-semibold ${
                          active ? 'opacity-80' : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {t(`settlement.policyHints.${policy}`)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 print:hidden">
              <div className="min-w-0">
                <p className="text-[10.5px] font-bold text-[var(--text-muted)] truncate">
                  {t('settlement.nextStepBtn')}
                </p>
                <p className="text-xs font-extrabold text-[var(--text-primary)] truncate">
                  {t('settlement.steps.3.nextLabel')}
                </p>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  goToStep(4);
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#75E900]/45 bg-[#090D0A] text-[#B8FF35] dark:bg-[#B8FF35]/16 dark:border-[#B8FF35]/55 px-3.5 py-2 text-xs font-extrabold whitespace-nowrap shrink-0 hover:border-[#B8FF35] active:scale-95 transition-all"
              >
                <span>{t('settlement.nextStepBtn')}</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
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
            className={`scroll-mt-20 rounded-3xl glossy-card p-5 space-y-4 transition-colors ${
              activeStep === 4 ? 'border-[#75E900]/55 dark:border-[#B8FF35]/45' : ''
            }`}
          >
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold tabular-nums ${
                      activeStep === 4
                        ? 'bg-[#090D0A] text-[#B8FF35] dark:bg-[#B8FF35] dark:text-[#090D0A]'
                        : 'bg-[var(--bg-surface-2)] text-accent-neon border border-[var(--border-subtle)]'
                    }`}
                    aria-hidden="true"
                  >
                    {formatNumberLocalized(4, language)}
                  </span>
                  <h2 className="text-sm sm:text-base font-extrabold tracking-tight text-[var(--text-primary)]">
                    {t('settlement.duesHeading')}
                  </h2>
                  <InfoHintButton
                    title={t('settlement.earnedLeaveInfoTitle')}
                    body={t('settlement.earnedLeaveInfoBody')}
                    ariaLabel={t('settlement.earnedLeaveInfoTitle')}
                  />
                </div>

                <button
                  type="button"
                  onClick={handleFillFromCurrentMonth}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-[#B8FF35]/35 bg-[#090D0A] dark:border-[#75E900]/40 dark:bg-[#B8FF35]/12 px-2.5 py-1 text-[11px] font-extrabold text-[#B8FF35] active:scale-95 transition-transform"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{t('settlement.fillMonthLogBtn')}</span>
                </button>
              </div>
              <p className="text-[11.5px] font-medium text-[var(--text-muted)] leading-snug">
                {t('settlement.steps.4.desc')}
              </p>
            </div>

            {/* Auto Earned Leave Sub-Calculator (1 day per 18 or 14 worked days) */}
            <div className="rounded-2xl glossy-subcard p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <CalendarCheck className="w-4 h-4 text-accent-neon shrink-0" aria-hidden="true" />
                  <p className="text-xs font-extrabold text-[var(--text-primary)]">
                    {t('settlement.earnedLeaveAutoTitle')}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleEstimateWorkedDaysFromTenure}
                    className="min-h-[30px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] font-bold text-[var(--text-primary)] hover:border-[#75E900]/50 active:scale-95 transition-all"
                  >
                    {t('settlement.estimateByTenureBtn')}
                  </button>
                  <button
                    type="button"
                    onClick={handleFillWorkedDaysFromLogs}
                    className="min-h-[30px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] font-bold text-[var(--text-primary)] hover:border-[#75E900]/50 active:scale-95 transition-all"
                  >
                    {t('settlement.useLoggedAttendanceBtn')}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {([18, 14] as EarnedLeaveDivisor[]).map((div) => {
                  const selected = leaveDivisor === div;
                  return (
                    <button
                      key={div}
                      type="button"
                      onClick={() => {
                        setLeaveDivisor(div);
                        syncEarnedLeaveFromInputs(
                          workedDaysForLeaveInput,
                          takenAnnualLeaveInput,
                          div
                        );
                      }}
                      aria-pressed={selected}
                      className={`min-h-[38px] rounded-xl border px-2.5 py-1.5 text-[11px] font-extrabold transition-all active:scale-95 ${
                        selected
                          ? 'border-[#B8FF35]/45 bg-[#090D0A] text-[#B8FF35] dark:border-[#B8FF35]/65 dark:bg-[#B8FF35]/18'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
                      }`}
                    >
                      {t(`settlement.leaveDivisor.${div}`)}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="flex flex-col justify-between">
                  <label
                    htmlFor="settlement-worked-days-total"
                    className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                  >
                    {t('settlement.totalWorkedDaysLabel')}
                  </label>
                  <input
                    id="settlement-worked-days-total"
                    type="number"
                    min="0"
                    value={workedDaysForLeaveInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAutoSyncLeaveFromTenure(false);
                      setWorkedDaysForLeaveInput(val);
                      syncEarnedLeaveFromInputs(val, takenAnnualLeaveInput, leaveDivisor);
                    }}
                    className="app-input font-extrabold tabular-nums"
                  />
                </div>
                <div className="flex flex-col justify-between">
                  <label
                    htmlFor="settlement-taken-leave-days"
                    className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                  >
                    {t('settlement.takenEarnedLeaveLabel')}
                  </label>
                  <input
                    id="settlement-taken-leave-days"
                    type="number"
                    min="0"
                    step="0.5"
                    value={takenAnnualLeaveInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTakenAnnualLeaveInput(val);
                      syncEarnedLeaveFromInputs(workedDaysForLeaveInput, val, leaveDivisor);
                    }}
                    className="app-input font-extrabold tabular-nums"
                  />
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
                  ? ` · ${t('settlement.earnedLeaveCapNote')}`
                  : ''}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col justify-between">
                <label
                  htmlFor="settlement-earned-leave"
                  className="block text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                >
                  {t('settlement.earnedLeaveDaysLabel')}
                </label>
                <input
                  id="settlement-earned-leave"
                  type="number"
                  min="0"
                  max="120"
                  step="0.5"
                  value={earnedLeaveDaysInput}
                  onChange={(e) => {
                    setAutoSyncLeaveFromTenure(false);
                    setEarnedLeaveDaysInput(e.target.value);
                  }}
                  className="app-input font-extrabold tabular-nums"
                />
              </div>

              <div className="flex flex-col justify-between">
                <label
                  htmlFor="settlement-pending-days"
                  className="block text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                >
                  {t('settlement.pendingDaysLabel')}
                </label>
                <input
                  id="settlement-pending-days"
                  type="number"
                  min="0"
                  max="31"
                  value={pendingDaysInput}
                  onChange={(e) => setPendingDaysInput(e.target.value)}
                  className="app-input font-extrabold tabular-nums"
                />
              </div>

              <div className="flex flex-col justify-between">
                <label
                  htmlFor="settlement-pending-ot"
                  className="block text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                >
                  {t('settlement.pendingOtLabel', {
                    rate: formatCurrencyBDT(effectiveOtRate || defaultHourlyOtRate, language, 2),
                  })}
                </label>
                <input
                  id="settlement-pending-ot"
                  type="number"
                  min="0"
                  step="0.5"
                  value={pendingOtInput}
                  onChange={(e) => setPendingOtInput(e.target.value)}
                  className="app-input font-extrabold tabular-nums"
                />
              </div>

              <div className="flex flex-col justify-between">
                <label
                  htmlFor="settlement-pending-bonus"
                  className="block text-[11px] sm:text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                >
                  {t('settlement.pendingBonusLabel')}
                </label>
                <input
                  id="settlement-pending-bonus"
                  type="number"
                  min="0"
                  value={pendingBonusInput}
                  onChange={(e) => setPendingBonusInput(e.target.value)}
                  className="app-input font-extrabold tabular-nums"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="settlement-advance"
                className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
              >
                {t('settlement.advanceDeductionLabel')}
              </label>
              <input
                id="settlement-advance"
                type="number"
                min="0"
                value={advanceInput}
                onChange={(e) => setAdvanceInput(e.target.value)}
                className="app-input font-extrabold tabular-nums"
              />
            </div>
            <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 print:hidden">
              <div className="min-w-0">
                <p className="text-[10.5px] font-bold text-[var(--text-muted)]">
                  {t('settlement.stepFinalBadge')}
                </p>
                <p className="text-xs font-extrabold text-[var(--text-primary)] truncate">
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
                className={`relative overflow-hidden inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold whitespace-nowrap shrink-0 transition-all ${
                  calcPhase === 'calculating'
                    ? 'bg-[#090D0A] text-white border border-[#B8FF35]/70 shadow-[0_0_24px_-4px_rgba(184,255,53,0.45)] cursor-wait'
                    : isResultReadyAndFresh
                      ? 'liquid-neon-btn ring-2 ring-[#B8FF35]/45'
                      : 'liquid-neon-btn'
                }`}
              >
                {calcPhase === 'calculating' && (
                  <motion.span
                    key="calc-progress-sweep"
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{
                      duration: prefersReducedMotion ? 0.5 : 3.5,
                      ease: 'linear',
                    }}
                    className="pointer-events-none absolute inset-0 origin-left bg-gradient-to-r from-[#75E900]/25 via-[#B8FF35]/35 to-[#B8FF35]/20"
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
            <span className="flex h-6 w-6 items-center justify-center rounded-full border border-[#75E900]/45 bg-[#090D0A] text-[#B8FF35] shadow-xs">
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
            className={`rounded-3xl glossy-hero text-white p-5 space-y-4 [-webkit-print-color-adjust:exact] [print-color-adjust:exact] print:shadow-none ${
              activeStep === 5 || isResultReadyAndFresh ? 'ring-2 ring-[#B8FF35]/55' : ''
            }`}
          >
            <div className="hidden print:block border-b border-white/20 pb-2 text-[11px] text-white/85">
              <p className="font-extrabold text-white">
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
                <div className="relative flex h-20 w-20 items-center justify-center">
                  <span
                    className="absolute inset-2 rounded-full bg-[#B8FF35]/25 blur-lg"
                    aria-hidden="true"
                  />
                  <span
                    className="bh-orbit-ring absolute inset-0 rounded-full border-[2.5px] border-transparent border-t-[#B8FF35] border-r-[#75E900]"
                    aria-hidden="true"
                  />
                  <span
                    className="bh-orbit-ring-reverse absolute inset-2 rounded-full border-[1.5px] border-transparent border-b-[#B8FF35]/55 border-l-[#75E900]/40"
                    aria-hidden="true"
                  />
                  <div className="bh-logo-breathe relative z-10 flex items-center justify-center">
                    <BrandLogo size={42} glow />
                  </div>
                </div>

                <div className="space-y-1.5 max-w-xs">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#B8FF35]">
                    {t('settlement.resultHeading')}
                  </p>
                  <p className="text-sm font-extrabold text-white">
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
                      duration: prefersReducedMotion ? 0.5 : 3.5,
                      ease: 'linear',
                    }}
                    className="h-full origin-left rounded-full bg-gradient-to-r from-[#75E900] to-[#B8FF35]"
                  />
                </div>
              </div>
            ) : !isResultReadyAndFresh ? (
              <div className="relative z-10 py-3 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#B8FF35]">
                    {t('settlement.resultHeading')}
                  </p>
                  <span className="text-[11px] font-bold text-white/70">
                    {t('settlement.awaitingBadge')}
                  </span>
                </div>

                <div className="flex items-center gap-3.5 pt-1">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#B8FF35]/30 bg-white/5">
                    <BrandLogo size={30} glow />
                  </div>
                  <div className="min-w-0">
                    <p className="text-2xl sm:text-3xl font-extrabold text-white/85 tabular-nums">
                      ৳ — —
                    </p>
                    <p className="text-xs font-semibold text-white/65">
                      {isDirtyAfterCalc
                        ? t('settlement.inputsModifiedNote')
                        : t('settlement.awaitingAmountPlaceholder')}
                    </p>
                  </div>
                </div>

                <p className="rounded-xl border border-white/15 bg-white/8 px-3.5 py-2.5 text-[11.5px] font-medium text-white/80 leading-relaxed">
                  {isDirtyAfterCalc
                    ? t('settlement.staleResultHint')
                    : t('settlement.awaitingHint')}
                </p>

                <button
                  type="button"
                  onClick={() => goToStep(4)}
                  className="w-full min-h-[44px] rounded-2xl border border-[#B8FF35]/45 bg-[#B8FF35]/14 hover:bg-[#B8FF35]/22 px-4 py-2.5 text-xs font-extrabold text-[#B8FF35] flex items-center justify-center gap-2 transition-colors"
                >
                  <Calculator className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{t('settlement.goToCalculateBtn')}</span>
                </button>
              </div>
            ) : (
              <motion.div
                key={committedSnapshot.signature}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.28 }}
                className="relative z-10 space-y-4"
              >
                <div>
                  <p className="text-[11px] font-bold text-white/70 mb-1 print:hidden">
                    {t('settlement.stepFinalBadge')}
                  </p>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold uppercase tracking-wider text-[#B8FF35]">
                      {t('settlement.resultHeading')}
                    </p>
                    <span className="text-[11px] font-bold text-white/70 tabular-nums">
                      {displayResult.legalSectionRef}
                    </span>
                  </div>

                  <p className="mt-2 text-3xl sm:text-4xl font-extrabold text-white tabular-nums">
                    {formatCurrencyBDT(displayResult.netSettlement, language, 0)}
                  </p>

                  <p
                    className={`mt-2 rounded-xl border px-3 py-2 text-[11.5px] font-semibold leading-relaxed ${
                      !displayResult.isValidRange
                        ? 'border-[#FF4545]/45 bg-[#FF4545]/18 text-[#FFB4B4]'
                        : displayResult.serviceBenefitEligible
                          ? 'border-[#B8FF35]/40 bg-[#B8FF35]/14 text-[#D9FF8E]'
                          : 'border-[#FF8A24]/45 bg-[#FF8A24]/16 text-[#FFD09B]'
                    }`}
                  >
                    {!displayResult.isValidRange
                      ? t('settlement.invalidDateRange')
                      : displayResult.serviceBenefitEligible
                        ? t('settlement.eligibleSummary', {
                            years: formatNumberLocalized(
                              displayResult.statutoryCompletedYears,
                              language
                            ),
                            days: formatNumberLocalized(
                              displayResult.serviceBenefitDaysPerYear,
                              language
                            ),
                          })
                        : t('settlement.under1YearNote')}
                  </p>
                </div>

                {/* Itemized Breakdown */}
                <div className="space-y-2.5 border-t border-white/15 pt-3.5 text-xs sm:text-[13px] tabular-nums">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-white/75">
                      {t('settlement.serviceBenefitLine', {
                        years: formatNumberLocalized(
                          displayResult.statutoryCompletedYears,
                          language
                        ),
                        days: formatNumberLocalized(
                          displayResult.serviceBenefitDaysPerYear,
                          language
                        ),
                      })}
                    </span>
                    <span className="font-extrabold text-[#B8FF35]">
                      {formatCurrencyBDT(displayResult.serviceBenefitAmount, language, 0)}
                    </span>
                  </div>

                  {displayResult.noticePayAmount > 0 && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-white/75">
                        {t('settlement.noticePayLine', {
                          days: formatNumberLocalized(displayResult.noticePayDays, language),
                        })}
                      </span>
                      <span className="font-extrabold text-[#B8FF35]">
                        {formatCurrencyBDT(displayResult.noticePayAmount, language, 0)}
                      </span>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-white/75">
                      {t('settlement.leaveEncashmentLine', {
                        days: formatNumberLocalized(
                          displayResult.leaveEncashmentDays,
                          language,
                          1
                        ),
                      })}
                    </span>
                    <span className="font-bold text-white">
                      {formatCurrencyBDT(displayResult.leaveEncashmentAmount, language, 0)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-white/75">
                      {t('settlement.pendingSalaryLine', {
                        days: formatNumberLocalized(displayResult.pendingWorkedDays, language),
                      })}
                    </span>
                    <span className="font-bold text-white">
                      {formatCurrencyBDT(displayResult.pendingWagesAmount, language, 0)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-white/75">
                      {t('settlement.pendingOtLine', {
                        hours: formatNumberLocalized(displayResult.pendingOtHours, language, 1),
                      })}
                    </span>
                    <span className="font-bold text-white">
                      {formatCurrencyBDT(displayResult.pendingOtAmount, language, 0)}
                    </span>
                  </div>

                  {displayResult.pendingAllowances > 0 && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-white/75">{t('settlement.pendingBonusLabel')}</span>
                      <span className="font-bold text-white">
                        {formatCurrencyBDT(displayResult.pendingAllowances, language, 0)}
                      </span>
                    </div>
                  )}

                  {displayResult.resignationNoticeDeduction > 0 && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#FFA754]">
                        {t('settlement.noticeDeductionLine', {
                          days: formatNumberLocalized(
                            displayResult.resignationNoticeDeductionDays,
                            language
                          ),
                        })}
                      </span>
                      <span className="font-extrabold text-[#FF7B7B]">
                        -{formatCurrencyBDT(displayResult.resignationNoticeDeduction, language, 0)}
                      </span>
                    </div>
                  )}

                  {displayResult.advanceDeduction > 0 && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-white/75">{t('settlement.advanceDeductionLabel')}</span>
                      <span className="font-extrabold text-[#FF7B7B]">
                        -{formatCurrencyBDT(displayResult.advanceDeduction, language, 0)}
                      </span>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-1 print:hidden">
                  <button
                    type="button"
                    onClick={handleCopySummary}
                    className="min-h-[46px] rounded-2xl liquid-neon-btn px-3.5 py-2.5 text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5"
                  >
                    <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{t('settlement.copySummaryBtn')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="min-h-[46px] rounded-2xl border border-white/25 bg-white/10 hover:bg-white/18 px-3.5 py-2.5 text-xs sm:text-sm font-extrabold text-white flex items-center justify-center gap-1.5 active:scale-95 transition-all"
                  >
                    <Printer className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{t('settlement.printBtn')}</span>
                  </button>
                </div>
              </motion.div>
            )}
          </motion.section>

          {/* 30-Working-Day Legal Payment Deadline & Helpline Safeguard */}
          <section className="rounded-3xl glossy-card p-5 space-y-3 print:hidden">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#090D0A] text-[#B8FF35] border border-[#B8FF35]/30">
                <FileCheck2 className="w-4 h-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-extrabold text-[var(--text-primary)]">
                  {t('settlement.deadlineTitle', {
                    days: language === 'bn' ? toBengaliDigits(30) : '30',
                  })}
                </h2>
                <p className="mt-1 text-xs font-medium text-[var(--text-muted)] leading-relaxed">
                  {t('settlement.deadlineBody')}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <Link
                to="/info?tab=helplines"
                className="min-h-[42px] rounded-2xl glossy-subcard px-3 py-2 text-xs font-extrabold text-[var(--text-primary)] hover:border-[#75E900]/50 flex items-center justify-center gap-1.5 transition-colors"
              >
                <PhoneCall className="w-3.5 h-3.5 text-accent-neon shrink-0" aria-hidden="true" />
                <span className="truncate">{t('settlement.difeHelplineBtn')}</span>
              </Link>

              <Link
                to="/info?tab=laws"
                className="min-h-[42px] rounded-2xl glossy-subcard px-3 py-2 text-xs font-extrabold text-[var(--text-primary)] hover:border-[#75E900]/50 flex items-center justify-center gap-1.5 transition-colors"
              >
                <Scale className="w-3.5 h-3.5 text-accent-neon shrink-0" aria-hidden="true" />
                <span className="truncate">{t('settlement.readLawBtn')}</span>
              </Link>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
