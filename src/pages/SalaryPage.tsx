import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'motion/react';
import { AlertTriangle, CalendarPlus, BarChart3, Calculator, ChevronLeft, ChevronRight, FileText, Info, Lock, Wallet } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FestivalCompensationSheet } from '../components/FestivalCompensationSheet';
import { InfoHintButton } from '../components/InfoHintButton';
import { NativeAdBanner } from '../components/NativeAdBanner';
import { PaySlipView, type PaySlipDisplayData } from '../components/PaySlipView';
import { SkeletonLoader } from '../components/SkeletonLoader';
import { useApp } from '../context/AppContext';
import { resolveDesignationLabel } from '../data/rmgReference';
import { evaluateFestivalHolidayDutyMonth } from '../utils/festivalHolidayEngine';
import {
  DEFAULT_NIGHT_BILL_BDT,
  DEFAULT_SNACK_BILL_BDT,
  matchesScopedUser,
  reconcileMonthlyPaySlips,
  roundCurrency,
  toFiniteNumberOrNull,
  toNonNegativeFinite,
} from '../utils/salaryCore';
import { buildPaySlipRefId } from '../utils/paySlipHelpers';
import { buildPaySlipMonthSummaries, calculateMonthSalary } from '../utils/salaryEngine';
import { resolveAllowanceRatesForDate } from '../utils/workplaceSettingsResolver';
import {
  formatCurrencyBDT,
  formatMonthYearLocalized,
  formatNumberLocalized,
  getCurrentMonthYear,
  toBengaliDigits,
} from '../utils/dateHelpers';

export const SalaryPage: React.FC = () => {
  const { t } = useTranslation();
  const {
    authLoading,
    user,
    language,
    profile,
    activeGrade,
    companies,
    attendance,
    overtime,
    leaves,
    leaveRules,
    holidayEvents,
    festivalCompensationInputsByDate,
    festivalCompensationLoadStatus,
    festivalCompensationLoadErrorKind,
    retryLoadFestivalCompensationInputs,
    leavePolicy,
    workplaceSettingsVersions,
    paySlips,
    savePaySlip,
  } = useApp();

  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const currentMonthYear = getCurrentMonthYear();
  const currentYearNum = Number(currentMonthYear.slice(0, 4));

  const rawMonthParam = searchParams.get('month');
  const activeMonthYear =
    rawMonthParam && /^\d{4}-(0[1-9]|1[0-2])$/.test(rawMonthParam) ? rawMonthParam : null;

  const [selectedYear, setSelectedYear] = useState(() => {
    if (activeMonthYear) {
      return Number(activeMonthYear.slice(0, 4));
    }
    return currentYearNum;
  });

  const openedMonthFromListRef = useRef(false);

  const handleOpenMonth = (monthYear: string) => {
    openedMonthFromListRef.current = true;
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('month', monthYear);
      return next;
    });
  };

  const handleCloseMonth = () => {
    if (openedMonthFromListRef.current) {
      openedMonthFromListRef.current = false;
      navigate(-1);
      return;
    }
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('month');
      return next;
    });
  };

  // Manual inputs for editable/un-locked pay slips
  const [targetBonusInput, setTargetBonusInput] = useState<string>('0');
  const [hasManualTargetBonusEdit, setHasManualTargetBonusEdit] = useState<boolean>(false);
  const [advanceInput, setAdvanceInput] = useState<string>('0');
  const [otherDeductionInput, setOtherDeductionInput] = useState<string>('0');
  const [includeFestivalBonus, setIncludeFestivalBonus] = useState<boolean>(false);
  const [compSheetOpen, setCompSheetOpen] = useState<boolean>(false);
  const [compSheetDate, setCompSheetDate] = useState<string | undefined>(undefined);

  const activeUserId = user?.id ?? profile.id;

  const companyName = useMemo(() => {
    return (
      companies.find((c) => c.id === profile.company_id)?.name ??
      profile.custom_company_name ??
      'Desh Knitwear & Apparels Ltd.'
    );
  }, [companies, profile.company_id, profile.custom_company_name]);

  const gradeName = useMemo(() => {
    return language === 'bn' && activeGrade.grade_name_bn
      ? activeGrade.grade_name_bn
      : activeGrade.grade_name;
  }, [activeGrade.grade_name, activeGrade.grade_name_bn, language]);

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

  const slipRecon = useMemo(
    () => reconcileMonthlyPaySlips(paySlips, activeUserId),
    [paySlips, activeUserId]
  );
  const slipByMonth = slipRecon.resolvedByMonth;
  const conflictMonthSet = useMemo(
    () => new Set(slipRecon.conflictingMonths),
    [slipRecon.conflictingMonths]
  );

  const activeMonthHasLogs = useMemo(() => {
    if (!activeMonthYear) return false;
    return (
      attendance.some(
        (a) => matchesScopedUser(a.user_id, activeUserId) && a.date.startsWith(activeMonthYear)
      ) ||
      overtime.some(
        (o) => matchesScopedUser(o.user_id, activeUserId) && o.date.startsWith(activeMonthYear)
      )
    );
  }, [activeMonthYear, activeUserId, attendance, overtime]);

  // Reset manual inputs cleanly whenever opening another month
  useEffect(() => {
    if (!activeMonthYear) return;
    const existing = slipByMonth.get(activeMonthYear);
    setHasManualTargetBonusEdit(false);
    if (existing) {
      setTargetBonusInput(String(existing.target_bonus ?? 0));
      setAdvanceInput(String(existing.advance_deduction ?? 0));
      setOtherDeductionInput(String(existing.other_deduction ?? 0));
      setIncludeFestivalBonus((existing.festival_bonus ?? 0) > 0);
    } else {
      // Do not pre-fill unverified profile.target_bonus into confirmed PaySlip totals
      setTargetBonusInput('0');
      setAdvanceInput('0');
      setOtherDeductionInput('0');
      setIncludeFestivalBonus(false);
    }
  }, [activeMonthYear, slipByMonth]);

  // Build 12 months for selectedYear (ordered newest-first so current & recent months appear first)
  const monthRows = useMemo(() => {
    return buildPaySlipMonthSummaries({
      userId: activeUserId,
      selectedYear,
      currentMonthYear,
      profile,
      grade: activeGrade,
      attendance,
      overtime,
      leaves,
      leaveRules,
      holidayEvents,
      weeklyOffDay: leavePolicy.weekly_off_day,
      paySlips,
      workplaceSettingsVersions,
      festivalCompensationInputsByDate,
    });
  }, [
    activeGrade,
    activeUserId,
    attendance,
    currentMonthYear,
    festivalCompensationInputsByDate,
    holidayEvents,
    leavePolicy.weekly_off_day,
    leaveRules,
    leaves,
    overtime,
    paySlips,
    profile,
    selectedYear,
    workplaceSettingsVersions,
  ]);

  const activeMonthFestivalEval = useMemo(() => {
    if (!activeMonthYear) return null;
    return evaluateFestivalHolidayDutyMonth({
      userId: activeUserId,
      monthYear: activeMonthYear,
      attendance,
      overtime,
      holidayEvents,
      paySlips,
      precedingMonthInputsByDate: festivalCompensationInputsByDate,
    });
  }, [activeMonthYear, activeUserId, attendance, overtime, holidayEvents, paySlips, festivalCompensationInputsByDate]);

  // Build detailed data for <PaySlipView /> when a month is selected
  const activeSlipData = useMemo<PaySlipDisplayData | null>(() => {
    if (!activeMonthYear) return null;
    if (conflictMonthSet.has(activeMonthYear)) return null;
    const [yr, mo] = activeMonthYear.split('-').map(Number);
    const saved = slipByMonth.get(activeMonthYear);

    if (saved && saved.locked !== false) {
      const basicSalary = toNonNegativeFinite(saved.basic_salary, 0);
      const otAmount = toNonNegativeFinite(saved.ot_amount, 0);
      const allowances = toNonNegativeFinite(saved.allowances, 0);
      const attendanceBonus = toNonNegativeFinite(saved.attendance_bonus, 0);
      const targetBonus = toNonNegativeFinite(saved.target_bonus, 0);
      const festivalBonus = toNonNegativeFinite(saved.festival_bonus, 0);
      const deductions = toNonNegativeFinite(saved.deductions, 0);
      const adv =
        toFiniteNumberOrNull(saved.advance_deduction) !== null
          ? toNonNegativeFinite(saved.advance_deduction, 0)
          : deductions;
      const oth = toNonNegativeFinite(saved.other_deduction, 0);
      const grossEarnings = roundCurrency(
        basicSalary +
          otAmount +
          allowances +
          attendanceBonus +
          targetBonus +
          festivalBonus
      );

      return {
        monthYear: activeMonthYear,
        monthNumber: mo,
        yearNumber: yr,
        companyName: saved.company_name ?? companyName,
        branchName:
          !saved.company_name || saved.company_name === companyName ? profile.branch : '',
        workerName: saved.worker_name ?? profile.full_name,
        workerId: saved.worker_id ?? profile.worker_id,
        gradeName: saved.designation
          ? `${saved.designation} · ${saved.grade_name ?? gradeName}`
          : (saved.grade_name ?? gradeName),
        joinDate: saved.join_date ?? profile.join_date,
        baseSalary: basicSalary,
        otHours: toNonNegativeFinite(saved.ot_hours, 0),
        otAmount,
        allowances,
        isLegacyCombinedAllowances: true,
        attendanceBonus,
        targetBonus,
        festivalBonus,
        advanceDeduction: adv,
        otherDeduction: oth,
        totalDeductions: deductions,
        grossEarnings,
        netPay: toNonNegativeFinite(saved.net_salary, 0),
        isLocked: true,
        isCurrentMonth: activeMonthYear === currentMonthYear,
        presentDays: toNonNegativeFinite(saved.present_days, 26),
        absentDays: toNonNegativeFinite(saved.absent_days, 0),
        generatedAt: saved.generated_at,
        slipRefId: buildPaySlipRefId(
          activeMonthYear,
          saved.worker_id ?? profile.worker_id,
          true
        ),
      };
    }

    const manualTargetBonusAmount = Math.max(0, Number(targetBonusInput) || 0);
    const hasSavedUnlockedTargetBonus =
      saved !== undefined &&
      saved.locked === false &&
      toFiniteNumberOrNull(saved.target_bonus) !== null;
    const calc = calculateMonthSalary(activeUserId, mo, yr, {
      profile,
      grade: activeGrade,
      attendance,
      overtime,
      leaves,
      leaveRules,
      holidayEvents,
      weeklyOffDay: leavePolicy.weekly_off_day,
      manualTargetBonus: manualTargetBonusAmount,
      targetBonusEligible:
        hasManualTargetBonusEdit || hasSavedUnlockedTargetBonus
          ? manualTargetBonusAmount > 0
          : undefined,
      advanceDeduction: Math.max(0, Number(advanceInput) || 0),
      otherDeduction: Math.max(0, Number(otherDeductionInput) || 0),
      includeFestivalBonus,
      workplaceSettingsVersions,
      paySlips,
      festivalCompensationInputsByDate,
    });

    const profileSnackRate =
      toFiniteNumberOrNull(profile.snack_bill_rate) ?? DEFAULT_SNACK_BILL_BDT;
    const profileNightRate =
      toFiniteNumberOrNull(profile.night_bill_rate) ?? DEFAULT_NIGHT_BILL_BDT;
    const monthAllowanceRates = resolveAllowanceRatesForDate({
      versions: workplaceSettingsVersions,
      referenceDate: `${activeMonthYear}-01`,
      profileSnackRate: Math.max(0, profileSnackRate),
      profileNightRate: Math.max(0, profileNightRate),
      defaultSnackRate: DEFAULT_SNACK_BILL_BDT,
      defaultNightRate: DEFAULT_NIGHT_BILL_BDT,
    });
    const dailyBasicRate = roundCurrency(
      (calc.basicWage + calc.dearnessAllowance) / 30
    );

    return {
      monthYear: activeMonthYear,
      monthNumber: mo,
      yearNumber: yr,
      companyName,
      branchName: profile.branch,
      workerName: profile.full_name,
      workerId: profile.worker_id,
      gradeName: designationLabel ? `${designationLabel} · ${gradeName}` : gradeName,
      joinDate: profile.join_date,
      baseSalary: calc.baseSalary,
      basicWage: calc.basicWage,
      houseRent: calc.houseRent,
      medical: calc.medical,
      conveyance: calc.conveyance,
      food: calc.food,
      dearnessAllowance: calc.dearnessAllowance,
      adhocInterimAllowance: calc.adhocInterimAllowance ?? 0,
      dailyBasicRate,
      otHours: calc.otHours,
      hourlyOtRate: calc.hourlyOtRate,
      otAmount: calc.otAmount,
      hasMixedOtRates: calc.hasMixedOtRates,
      snackBillCount: calc.snackBillCount,
      snackRate: monthAllowanceRates.snackRate,
      snackAllowance: calc.snackAllowance,
      hasMixedSnackRates: calc.hasMixedSnackRates,
      nightBillCount: calc.nightBillCount,
      nightRate: monthAllowanceRates.nightRate,
      nightAllowance: calc.nightAllowance,
      hasMixedNightRates: calc.hasMixedNightRates,
      allowances: calc.snackAndNightAllowances,
      isLegacyCombinedAllowances: false,
      holidayDutyBonus: calc.holidayDutyBonus,
      unadjustedHolidayDutyDays: calc.unadjustedHolidayDutyDays,
      festivalCompensationConfirmed: calc.festivalCompensationConfirmed,
      attendanceBonus: calc.attendanceBonus,
      attendanceBonusMinPresentDays: calc.attendanceBonusMinPresentDays,
      attendanceBonusEligible: calc.attendanceBonusEligible,
      targetBonus: calc.targetBonus,
      festivalBonus: calc.festivalBonus,
      advanceDeduction: calc.advanceDeduction,
      otherDeduction: calc.otherDeduction,
      absenceDeduction: calc.absenceDeduction,
      unpaidLeaveDeduction: calc.unpaidLeaveDeduction,
      unpaidLeaveDays: calc.unpaidLeaveDays,
      paidLeaveDays: calc.paidLeaveDays,
      totalDeductions: calc.deductions,
      grossEarnings: calc.grossEarnings,
      netPay: calc.netPay,
      isLocked: false,
      isCurrentMonth: activeMonthYear === currentMonthYear,
      calendarDaysInMonth: calc.calendarDaysInMonth,
      presentDays: calc.presentDays,
      normalPresentDays: calc.normalPresentDays,
      generalDutyDays: calc.generalDutyDays,
      fridayDutyDays: calc.fridayDutyDays,
      holidayDutyDays: calc.holidayDutyDays,
      absentDays: calc.absentDays,
      generatedAt: saved?.generated_at ?? new Date().toISOString(),
      slipRefId: buildPaySlipRefId(activeMonthYear, profile.worker_id, false),
    };
  }, [
    activeGrade,
    activeMonthYear,
    activeUserId,
    advanceInput,
    attendance,
    companyName,
    currentMonthYear,
    designationLabel,
    gradeName,
    hasManualTargetBonusEdit,
    holidayEvents,
    includeFestivalBonus,
    leavePolicy.weekly_off_day,
    leaveRules,
    leaves,
    otherDeductionInput,
    overtime,
    profile,
    slipByMonth,
    targetBonusInput,
    workplaceSettingsVersions,
    paySlips,
    festivalCompensationInputsByDate,
  ]);

  const handleGenerateAndLock = async () => {
    if (!activeSlipData) return;
    await savePaySlip({
      month_year: activeSlipData.monthYear,
      basic_salary: activeSlipData.baseSalary,
      ot_amount: activeSlipData.otAmount,
      allowances:
        activeSlipData.allowances +
        (activeSlipData.holidayDutyBonus ?? 0) +
        (activeSlipData.festivalCompensationConfirmed ?? 0),
      festival_bonus: activeSlipData.festivalBonus,
      attendance_bonus: activeSlipData.attendanceBonus,
      target_bonus: activeSlipData.targetBonus,
      advance_deduction: activeSlipData.advanceDeduction,
      other_deduction:
        activeSlipData.otherDeduction +
        (activeSlipData.absenceDeduction ?? 0) +
        (activeSlipData.unpaidLeaveDeduction ?? 0),
      deductions: activeSlipData.totalDeductions,
      net_salary: activeSlipData.netPay,
      ot_hours: activeSlipData.otHours,
      present_days: activeSlipData.presentDays,
      absent_days: activeSlipData.absentDays,
      company_name: activeSlipData.companyName,
      worker_name: activeSlipData.workerName,
      worker_id: activeSlipData.workerId,
      grade_name: gradeName,
      designation: designationLabel,
      join_date: activeSlipData.joinDate,
      locked: true,
      generated_at: new Date().toISOString(),
    });
  };

  if (authLoading) {
    return <SkeletonLoader variant="payslip" />;
  }

  if (activeMonthYear && conflictMonthSet.has(activeMonthYear)) {
    const monthLabelLocalized = formatMonthYearLocalized(activeMonthYear, language);
    return (
      <div className="space-y-4">
        <div className="px-1">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)] leading-tight">
            {monthLabelLocalized}
          </h1>
          <p className="text-xs sm:text-[13px] font-medium text-[var(--text-muted)] mt-0.5 leading-relaxed">
            {t('salary.subtitle')}
          </p>
        </div>

        <div
          role="alert"
          className="rounded-card glossy-card border-l-[3px] border-l-[#FF8A24] p-4 flex items-start gap-2.5 text-xs leading-relaxed"
        >
          <AlertTriangle className="w-4 h-4 text-[#C85A00] dark:text-[#FF9E44] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="min-w-0 space-y-1">
            <p className="font-bold text-[#C85A00] dark:text-[#FFB36B]">
              {t('payslipConflict.bannerTitle', {
                count: formatNumberLocalized(1, language),
              })}
            </p>
            <p className="text-[var(--text-secondary)]">
              {t('payslipConflict.bannerDesc', {
                months: monthLabelLocalized,
              })}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleCloseMonth}
          className="btn-sm px-4 rounded-control glossy-card text-[var(--text-primary)] inline-flex items-center gap-1.5"
        >
          <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          <span>{t('common.back')}</span>
        </button>
      </div>
    );
  }

  if (activeSlipData) {
    const isEmptyMonthPreview = !activeSlipData.isLocked && !activeMonthHasLogs;
    const monthLabelLocalized = formatMonthYearLocalized(activeSlipData.monthYear, language);

    return (
      <div className="space-y-4">
        <div className="px-1">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)] leading-tight">
            {monthLabelLocalized}
          </h1>
          <p className="text-xs sm:text-[13px] font-medium text-[var(--text-muted)] mt-0.5 leading-relaxed">
            {t('salary.subtitle')}
          </p>
        </div>

        {isEmptyMonthPreview && (
          <div className="rounded-card glossy-card p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <Info className="w-4 h-4 text-accent-neon shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-xs font-medium text-[var(--text-secondary)] leading-relaxed">
                {t('salary.emptyMonthNotice', { monthYear: monthLabelLocalized })}
              </p>
            </div>
            <Link
              to="/history"
              className="btn-sm app-btn-dark px-3 inline-flex items-center justify-center gap-1.5 shrink-0"
            >
              <CalendarPlus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t('salary.logAttendanceLink')}</span>
            </Link>
          </div>
        )}

        {!activeSlipData.isLocked && activeMonthFestivalEval && activeMonthFestivalEval.records.length > 0 && (
          <div
            className={`rounded-card glossy-card p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
              festivalCompensationLoadStatus === 'load_failed'
                ? 'border border-[#FF4545]/45'
                : 'border border-[var(--border-subtle)]'
            }`}
          >
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs font-bold text-[var(--text-primary)]">
                {festivalCompensationLoadStatus === 'load_failed'
                  ? t('festivalComp.loadFailedTitle')
                  : t('festivalComp.salaryBannerTitle')}
              </p>
              <p className="text-[11px] font-medium text-[var(--text-muted)]">
                {festivalCompensationLoadStatus === 'load_failed'
                  ? t(
                      festivalCompensationLoadErrorKind === 'permission_rls'
                        ? 'festivalComp.loadFailedPermission'
                        : festivalCompensationLoadErrorKind === 'auth_expired'
                          ? 'festivalComp.loadFailedAuth'
                          : festivalCompensationLoadErrorKind === 'network'
                            ? 'festivalComp.loadFailedNetwork'
                            : 'festivalComp.loadFailedGeneric'
                    )
                  : festivalCompensationLoadStatus === 'migration_pending'
                    ? t('festivalComp.migrationPendingNotice')
                    : activeMonthFestivalEval.conflictingAttendanceDates.length > 0
                      ? t('festivalComp.attendanceConflictTitle')
                      : activeMonthFestivalEval.festivalCompensationPendingDays > 0
                        ? t('festivalComp.salaryBannerPending', {
                            count: formatNumberLocalized(
                              activeMonthFestivalEval.festivalCompensationPendingDays,
                              language
                            ),
                          })
                        : t('festivalComp.salaryBannerConfirmed', {
                            amount: formatCurrencyBDT(
                              activeMonthFestivalEval.festivalCompensationConfirmed,
                              language
                            ),
                          })}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {festivalCompensationLoadStatus === 'load_failed' && (
                <button
                  type="button"
                  onClick={() => void retryLoadFestivalCompensationInputs()}
                  className="btn-sm liquid-red-btn px-3 shrink-0"
                >
                  {t('festivalComp.retryLoadBtn')}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setCompSheetDate(activeMonthFestivalEval.records[0]?.date);
                  setCompSheetOpen(true);
                }}
                className="btn-sm px-3.5 rounded-control bg-[#0C0E12] text-[#B8FF35] border border-[#B8FF35]/40 shrink-0 hover:border-[#B8FF35] active:scale-[0.98] transition-[transform,opacity,background-color,color,border-color]"
              >
                {t('festivalComp.openEditorBtn')}
              </button>
            </div>
          </div>
        )}

        <PaySlipView
          data={activeSlipData}
          language={language}
          targetBonusInput={targetBonusInput}
          advanceInput={advanceInput}
          otherDeductionInput={otherDeductionInput}
          includeFestivalBonus={includeFestivalBonus}
          festivalBonusPreview={profile.festival_bonus}
          onTargetBonusChange={(val) => {
            setHasManualTargetBonusEdit(true);
            setTargetBonusInput(val);
          }}
          onAdvanceChange={setAdvanceInput}
          onOtherDeductionChange={setOtherDeductionInput}
          onIncludeFestivalChange={setIncludeFestivalBonus}
          onGenerateAndLock={handleGenerateAndLock}
          onBack={handleCloseMonth}
        />

        <FestivalCompensationSheet
          isOpen={compSheetOpen}
          onClose={() => setCompSheetOpen(false)}
          initialFestivalDate={compSheetDate}
          historyId="salary-festival-comp-sheet"
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header + Year Switcher */}
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)] leading-tight">
              {t('salary.title')}
            </h1>
            <InfoHintButton
              title={t('salary.slipInfoTitle')}
              body={t('salary.slipInfoBody')}
              ariaLabel={t('salary.slipInfoTitle')}
            />
          </div>
          <p className="text-xs sm:text-[13px] font-medium text-[var(--text-muted)] mt-0.5 leading-relaxed">
            {t('salary.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-0.5 rounded-card glossy-card p-1 shrink-0">
          <button
            type="button"
            onClick={() => setSelectedYear((y) => y - 1)}
            aria-label="Previous year"
            className="min-h-[36px] min-w-[36px] rounded-control flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] active:scale-[0.98] transition-transform"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="px-1.5 text-xs font-bold text-[var(--text-primary)] tabular-nums">
            {language === 'bn' ? toBengaliDigits(selectedYear) : String(selectedYear)}
          </span>
          <button
            type="button"
            onClick={() => setSelectedYear((y) => y + 1)}
            aria-label="Next year"
            className="min-h-[36px] min-w-[36px] rounded-control flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] active:scale-[0.98] transition-transform"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Shortcuts to OT Calculator & Yearly Financial Reports */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <Link
          to="/calculator"
          className="btn-md w-full rounded-control glossy-card px-4 py-2.5 flex items-center justify-between gap-3 hover:border-[var(--border-strong)] active:scale-[0.99] transition-[transform,opacity,background-color,color,border-color]"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <span className="h-8 w-8 rounded-chip bg-[#0C0E12] text-[#B8FF35] flex items-center justify-center shrink-0">
              <Calculator className="w-4 h-4" aria-hidden="true" />
            </span>
            <span className="text-[13px] sm:text-sm font-bold text-[var(--text-primary)] truncate">
              {t('salary.openEstimatorBtn')}
            </span>
          </span>
          <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
        </Link>

        <Link
          to="/reports"
          className="btn-md w-full rounded-control glossy-card px-4 py-2.5 flex items-center justify-between gap-3 hover:border-[var(--border-strong)] active:scale-[0.99] transition-[transform,opacity,background-color,color,border-color]"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <span className="h-8 w-8 rounded-chip bg-[#0C0E12] text-[#B8FF35] flex items-center justify-center shrink-0">
              <BarChart3 className="w-4 h-4" aria-hidden="true" />
            </span>
            <span className="text-[13px] sm:text-sm font-bold text-[var(--text-primary)] truncate">
              {t('profile.reportsLink')}
            </span>
          </span>
          <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
        </Link>
      </div>

      {slipRecon.hasConflict && (
        <div
          role="alert"
          className="rounded-card glossy-card border-l-[3px] border-l-[#FF8A24] p-3.5 flex items-start gap-2.5 text-xs leading-relaxed"
        >
          <AlertTriangle className="w-4 h-4 text-[#C85A00] dark:text-[#FF9E44] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="min-w-0 space-y-0.5">
            <p className="font-bold text-[#C85A00] dark:text-[#FF9E44]">
              {t('payslipConflict.bannerTitle', {
                count: formatNumberLocalized(slipRecon.conflictingMonths.length, language),
              })}
            </p>
            <p className="text-[var(--text-secondary)]">
              {t('payslipConflict.bannerDesc', {
                months: slipRecon.conflictingMonths
                  .map((ym) => formatMonthYearLocalized(ym, language))
                  .join(', '),
              })}
            </p>
          </div>
        </div>
      )}

      {/* Annual Months Pay Slip Grid */}
      <motion.div
        initial="hidden"
        animate="visible"
        variants={{ visible: { transition: { staggerChildren: 0.03 } } }}
        className="space-y-3"
      >
        {monthRows
          .filter((row) => !row.isFuture)
          .map((row) => {
            const monthLabel = formatMonthYearLocalized(row.monthYear, language);

            if (row.isCurrent) {
              const hasNet = row.estimatedNet !== null;

              return (
                <motion.button
                  key={row.monthYear}
                  type="button"
                  variants={{ hidden: { opacity: 0, y: 6 }, visible: { opacity: 1, y: 0 } }}
                  onClick={() => handleOpenMonth(row.monthYear)}
                  className="app-press w-full rounded-card glossy-hero p-5 text-left"
                >
                  <div className="relative z-10 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-bold ${
                          row.hasConflict ? 'text-[#FFB36B]' : 'text-[#B8FF35]'
                        }`}
                      >
                        {row.hasConflict ? (
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        ) : row.isLocked ? (
                          <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <Calculator className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        )}
                        <span>
                          {row.hasConflict
                            ? t('payslipConflict.badge')
                            : row.isLocked
                              ? t('salary.lockedSlipBadge')
                              : hasNet
                                ? t('salary.estimatedSalaryBadge')
                                : t('salary.noDataCurrentTitle')}
                        </span>
                      </span>
                      <h2 className="mt-1 text-lg font-bold text-white">{monthLabel}</h2>
                      <p className="mt-0.5 text-xs text-white/70 tabular-nums">
                        {row.hasConflict ? (
                          t('payslipConflict.bannerDesc', { months: monthLabel })
                        ) : hasNet ? (
                          <>
                            {formatNumberLocalized(row.otHours, language, 1)}{' '}
                            {t('attendance.hoursSuffix')} {t('dashboard.otShort')}
                          </>
                        ) : (
                          t('salary.noDataCurrentDesc')
                        )}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      {row.hasConflict ? (
                        <p className="text-base sm:text-lg font-bold text-[#FFB36B]">
                          {t('payslipConflict.badge')}
                        </p>
                      ) : hasNet ? (
                        <p className="text-2xl font-bold text-[#B8FF35] tabular-nums">
                          {formatCurrencyBDT(row.estimatedNet!, language, 2)}
                        </p>
                      ) : (
                        <p className="text-base sm:text-lg font-bold text-white/75">
                          {t('salary.noDataBadge')}
                        </p>
                      )}
                      <p className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-white/90">
                        <Wallet className="w-3.5 h-3.5 text-[#B8FF35]" aria-hidden="true" />
                        <span>{t('nav.payslip')}</span>
                      </p>
                    </div>
                  </div>
                </motion.button>
              );
            }

            const hasNet = row.estimatedNet !== null;

            return (
              <motion.button
                key={row.monthYear}
                type="button"
                variants={{ hidden: { opacity: 0, y: 6 }, visible: { opacity: 1, y: 0 } }}
                onClick={() => handleOpenMonth(row.monthYear)}
                className="app-press w-full rounded-card glossy-card p-4 text-left hover:border-[var(--border-strong)] flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`h-10 w-10 rounded-chip flex items-center justify-center shrink-0 ${
                      row.hasConflict
                        ? 'bg-[#FF8A24] text-[#0C0E12]'
                        : row.isLocked || hasNet
                          ? 'bg-[#0C0E12] text-[#B8FF35]'
                          : 'bg-[var(--bg-surface-2)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {row.hasConflict ? (
                      <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                    ) : row.isLocked ? (
                      <Lock className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <FileText className="w-4 h-4" aria-hidden="true" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[var(--text-primary)] truncate">{monthLabel}</p>
                    <p className="text-xs text-[var(--text-muted)] truncate">
                      {row.hasConflict
                        ? t('payslipConflict.badge')
                        : row.isLocked
                          ? t('salary.lockedSlipBadge')
                          : hasNet
                            ? t('salary.notGeneratedBadge')
                            : t('salary.noLogsHint')}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {row.hasConflict ? (
                    <span className="text-xs font-bold text-[#C85A00] dark:text-[#FFB36B]">
                      {t('payslipConflict.badge')}
                    </span>
                  ) : hasNet ? (
                    <span
                      className={`text-sm font-bold tabular-nums ${
                        row.isLocked ? 'text-accent-neon' : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {formatCurrencyBDT(row.estimatedNet!, language, 2)}
                    </span>
                  ) : (
                    <span className="text-xs font-bold text-[var(--text-secondary)]">
                      {t('salary.noDataBadge')}
                    </span>
                  )}
                  <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
                </div>
              </motion.button>
            );
          })}
      </motion.div>

      <NativeAdBanner placement="payslip" />
    </div>
  );
};
