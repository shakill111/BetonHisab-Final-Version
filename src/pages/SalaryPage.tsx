import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  BarChart3,
  Calculator,
  ChevronLeft,
  ChevronRight,
  FileText,
  Lock,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { InfoHintButton } from '../components/InfoHintButton';
import { NativeAdBanner } from '../components/NativeAdBanner';
import { PaySlipView, type PaySlipDisplayData } from '../components/PaySlipView';
import { SkeletonLoader } from '../components/SkeletonLoader';
import { useApp } from '../context/AppContext';
import { resolveDesignationLabel } from '../data/rmgReference';
import { calculateMonthSalary } from '../utils/salaryEngine';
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
    paySlips,
    savePaySlip,
  } = useApp();

  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const currentMonthYear = getCurrentMonthYear();
  const [currentYearNum, currentMonthNum] = currentMonthYear.split('-').map(Number);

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
  const [targetBonusInput, setTargetBonusInput] = useState<string>(
    String(profile.target_bonus ?? 0)
  );
  const [advanceInput, setAdvanceInput] = useState<string>('0');
  const [otherDeductionInput, setOtherDeductionInput] = useState<string>('0');
  const [includeFestivalBonus, setIncludeFestivalBonus] = useState<boolean>(false);

  const activeUserId = user?.id ?? profile.id;

  const companyName = useMemo(() => {
    return (
      companies.find((c) => c.id === profile.company_id)?.name ?? 'Desh Knitwear & Apparels Ltd.'
    );
  }, [companies, profile.company_id]);

  const gradeName = useMemo(() => {
    return language === 'bn' && activeGrade.grade_name_bn
      ? activeGrade.grade_name_bn
      : activeGrade.grade_name;
  }, [activeGrade.grade_name, activeGrade.grade_name_bn, language]);

  const designationLabel = useMemo(
    () => resolveDesignationLabel(profile.designation, profile.grade_id, language),
    [language, profile.designation, profile.grade_id]
  );

  const slipByMonth = useMemo(() => {
    const map = new Map<string, (typeof paySlips)[number]>();
    for (const s of paySlips) {
      map.set(s.month_year, s);
    }
    return map;
  }, [paySlips]);

  // Reset manual inputs cleanly whenever opening another month
  useEffect(() => {
    if (!activeMonthYear) return;
    const existing = slipByMonth.get(activeMonthYear);
    if (existing) {
      setTargetBonusInput(String(existing.target_bonus ?? 0));
      setAdvanceInput(String(existing.advance_deduction ?? 0));
      setOtherDeductionInput(String(existing.other_deduction ?? 0));
      setIncludeFestivalBonus((existing.festival_bonus ?? 0) > 0);
    } else {
      setTargetBonusInput(String(profile.target_bonus ?? 0));
      setAdvanceInput('0');
      setOtherDeductionInput('0');
      setIncludeFestivalBonus(false);
    }
  }, [activeMonthYear, profile.target_bonus, slipByMonth]);

  // Build 12 months for selectedYear (ordered newest-first so current & recent months appear first)
  const monthRows = useMemo(() => {
    const months: Array<{
      monthYear: string;
      monthNumber: number;
      yearNumber: number;
      isCurrent: boolean;
      isPast: boolean;
      isFuture: boolean;
      savedSlip?: (typeof paySlips)[number];
      estimatedNet: number;
      otHours: number;
    }> = [];

    for (let m = 12; m >= 1; m--) {
      const monthYear = `${selectedYear}-${String(m).padStart(2, '0')}`;
      const isCurrent = monthYear === currentMonthYear;
      const isPast =
        selectedYear < currentYearNum || (selectedYear === currentYearNum && m < currentMonthNum);
      const isFuture =
        selectedYear > currentYearNum || (selectedYear === currentYearNum && m > currentMonthNum);

      const savedSlip = slipByMonth.get(monthYear);
      const liveCalc = calculateMonthSalary(activeUserId, m, selectedYear, {
        profile,
        grade: activeGrade,
        attendance,
        overtime,
        manualTargetBonus: profile.target_bonus ?? 0,
      });

      months.push({
        monthYear,
        monthNumber: m,
        yearNumber: selectedYear,
        isCurrent,
        isPast,
        isFuture,
        savedSlip,
        estimatedNet: savedSlip ? savedSlip.net_salary : liveCalc.netPay,
        otHours: savedSlip ? (savedSlip.ot_hours ?? liveCalc.otHours) : liveCalc.otHours,
      });
    }
    return months;
  }, [
    activeGrade,
    activeUserId,
    attendance,
    currentMonthNum,
    currentMonthYear,
    currentYearNum,
    overtime,
    profile,
    selectedYear,
    slipByMonth,
  ]);

  // Build detailed data for <PaySlipView /> when a month is selected
  const activeSlipData = useMemo<PaySlipDisplayData | null>(() => {
    if (!activeMonthYear) return null;
    const [yr, mo] = activeMonthYear.split('-').map(Number);
    const saved = slipByMonth.get(activeMonthYear);

    if (saved && saved.locked !== false) {
      const targetBonus = saved.target_bonus ?? 0;
      const adv = saved.advance_deduction ?? saved.deductions;
      const oth = saved.other_deduction ?? 0;
      const grossEarnings =
        saved.basic_salary +
        saved.ot_amount +
        saved.allowances +
        saved.attendance_bonus +
        targetBonus +
        saved.festival_bonus;

      return {
        monthYear: activeMonthYear,
        monthNumber: mo,
        yearNumber: yr,
        companyName: saved.company_name ?? companyName,
        branchName: profile.branch,
        workerName: saved.worker_name ?? profile.full_name,
        workerId: saved.worker_id ?? profile.worker_id,
        gradeName: saved.designation
          ? `${saved.designation} · ${saved.grade_name ?? gradeName}`
          : (saved.grade_name ?? gradeName),
        joinDate: saved.join_date ?? profile.join_date,
        baseSalary: saved.basic_salary,
        otHours: saved.ot_hours ?? 0,
        otAmount: saved.ot_amount,
        allowances: saved.allowances,
        attendanceBonus: saved.attendance_bonus,
        targetBonus,
        festivalBonus: saved.festival_bonus,
        advanceDeduction: adv,
        otherDeduction: oth,
        totalDeductions: saved.deductions,
        grossEarnings,
        netPay: saved.net_salary,
        isLocked: true,
        isCurrentMonth: activeMonthYear === currentMonthYear,
        presentDays: saved.present_days ?? 26,
        absentDays: saved.absent_days ?? 0,
      };
    }

    const calc = calculateMonthSalary(activeUserId, mo, yr, {
      profile,
      grade: activeGrade,
      attendance,
      overtime,
      manualTargetBonus: Math.max(0, Number(targetBonusInput) || 0),
      advanceDeduction: Math.max(0, Number(advanceInput) || 0),
      otherDeduction: Math.max(0, Number(otherDeductionInput) || 0),
      includeFestivalBonus,
    });

    return {
      monthYear: activeMonthYear,
      monthNumber: mo,
      yearNumber: yr,
      companyName,
      branchName: profile.branch,
      workerName: profile.full_name,
      workerId: profile.worker_id,
      gradeName: `${designationLabel} · ${gradeName}`,
      joinDate: profile.join_date,
      baseSalary: calc.baseSalary,
      otHours: calc.otHours,
      otAmount: calc.otAmount,
      allowances: calc.allowances,
      attendanceBonus: calc.attendanceBonus,
      targetBonus: calc.targetBonus,
      festivalBonus: calc.festivalBonus,
      advanceDeduction: calc.advanceDeduction,
      otherDeduction: calc.otherDeduction,
      totalDeductions: calc.deductions,
      grossEarnings: calc.grossEarnings,
      netPay: calc.netPay,
      isLocked: false,
      isCurrentMonth: activeMonthYear === currentMonthYear,
      presentDays: calc.presentDays,
      absentDays: calc.absentDays,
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
    includeFestivalBonus,
    otherDeductionInput,
    overtime,
    profile,
    slipByMonth,
    targetBonusInput,
  ]);

  const handleGenerateAndLock = async () => {
    if (!activeSlipData) return;
    await savePaySlip({
      month_year: activeSlipData.monthYear,
      basic_salary: activeSlipData.baseSalary,
      ot_amount: activeSlipData.otAmount,
      allowances: activeSlipData.allowances,
      festival_bonus: activeSlipData.festivalBonus,
      attendance_bonus: activeSlipData.attendanceBonus,
      target_bonus: activeSlipData.targetBonus,
      advance_deduction: activeSlipData.advanceDeduction,
      other_deduction: activeSlipData.otherDeduction,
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

  if (activeSlipData) {
    return (
      <div className="space-y-4">
        <div className="px-1">
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--text-primary)] leading-tight">
            {formatMonthYearLocalized(activeSlipData.monthYear, language)}
          </h1>
          <p className="text-xs sm:text-[13px] font-medium text-[var(--text-muted)] mt-0.5 leading-relaxed">
            {t('salary.subtitle')}
          </p>
        </div>

        <PaySlipView
          data={activeSlipData}
          language={language}
          targetBonusInput={targetBonusInput}
          advanceInput={advanceInput}
          otherDeductionInput={otherDeductionInput}
          includeFestivalBonus={includeFestivalBonus}
          festivalBonusPreview={profile.festival_bonus}
          onTargetBonusChange={setTargetBonusInput}
          onAdvanceChange={setAdvanceInput}
          onOtherDeductionChange={setOtherDeductionInput}
          onIncludeFestivalChange={setIncludeFestivalBonus}
          onGenerateAndLock={handleGenerateAndLock}
          onBack={handleCloseMonth}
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
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--text-primary)] leading-tight">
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

        <div className="flex items-center gap-0.5 rounded-2xl glossy-card p-1 shrink-0">
          <button
            type="button"
            onClick={() => setSelectedYear((y) => y - 1)}
            aria-label="Previous year"
            className="min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] active:scale-95 transition-transform"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="px-1.5 text-xs font-extrabold text-[var(--text-primary)] tabular-nums">
            {language === 'bn' ? toBengaliDigits(selectedYear) : String(selectedYear)}
          </span>
          <button
            type="button"
            onClick={() => setSelectedYear((y) => y + 1)}
            aria-label="Next year"
            className="min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] active:scale-95 transition-transform"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Shortcuts to OT Calculator & Yearly Financial Reports */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <Link
          to="/calculator"
          className="w-full min-h-[48px] rounded-2xl glossy-card px-4 py-2.5 flex items-center justify-between gap-3 hover:border-[#75E900]/50 active:scale-[0.99] transition-all"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <span className="h-8 w-8 rounded-xl bg-[#090D0A] text-[#B8FF35] border border-[#B8FF35]/30 flex items-center justify-center shrink-0">
              <Calculator className="w-4 h-4" aria-hidden="true" />
            </span>
            <span className="text-[13px] sm:text-sm font-extrabold text-[var(--text-primary)] truncate">
              {t('salary.openEstimatorBtn')}
            </span>
          </span>
          <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
        </Link>

        <Link
          to="/reports"
          className="w-full min-h-[48px] rounded-2xl glossy-card px-4 py-2.5 flex items-center justify-between gap-3 hover:border-[#75E900]/50 active:scale-[0.99] transition-all"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <span className="h-8 w-8 rounded-xl bg-[#090D0A] text-[#B8FF35] border border-[#B8FF35]/30 flex items-center justify-center shrink-0">
              <BarChart3 className="w-4 h-4" aria-hidden="true" />
            </span>
            <span className="text-[13px] sm:text-sm font-extrabold text-[var(--text-primary)] truncate">
              {t('profile.reportsLink')}
            </span>
          </span>
          <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
        </Link>
      </div>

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
            const isLocked = Boolean(row.savedSlip && row.savedSlip.locked !== false);
            const monthLabel = formatMonthYearLocalized(row.monthYear, language);

            if (row.isCurrent) {
              return (
                <motion.button
                  key={row.monthYear}
                  type="button"
                  variants={{ hidden: { opacity: 0, y: 6 }, visible: { opacity: 1, y: 0 } }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => handleOpenMonth(row.monthYear)}
                  className="w-full rounded-3xl glossy-hero p-5 text-left"
                >
                  <div className="relative z-10 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#B8FF35]">
                        <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {isLocked ? t('salary.lockedSlipBadge') : t('salary.estimatedSalaryBadge')}
                        </span>
                      </span>
                      <h2 className="mt-1 text-lg font-extrabold text-white">{monthLabel}</h2>
                      <p className="mt-0.5 text-xs text-white/70 tabular-nums">
                        {formatNumberLocalized(row.otHours, language, 1)} {t('attendance.hoursSuffix')}{' '}
                        {t('dashboard.otShort')}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <p className="text-2xl font-extrabold text-[#B8FF35] tabular-nums">
                        {formatCurrencyBDT(row.estimatedNet, language, 2)}
                      </p>
                      <p className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-white/90">
                        <Wallet className="w-3.5 h-3.5 text-[#B8FF35]" aria-hidden="true" />
                        <span>{t('nav.payslip')}</span>
                      </p>
                    </div>
                  </div>
                </motion.button>
              );
            }

            return (
              <motion.button
                key={row.monthYear}
                type="button"
                variants={{ hidden: { opacity: 0, y: 6 }, visible: { opacity: 1, y: 0 } }}
                whileTap={{ scale: 0.98 }}
                onClick={() => handleOpenMonth(row.monthYear)}
                className="w-full rounded-3xl glossy-card p-4 text-left hover:border-[#75E900]/45 transition-all flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`h-10 w-10 rounded-2xl flex items-center justify-center shrink-0 ${
                      isLocked
                        ? 'bg-[#75E900]/16 dark:bg-[#B8FF35]/16 text-accent-neon'
                        : 'glossy-subcard text-[var(--text-muted)]'
                    }`}
                  >
                    {isLocked ? (
                      <Lock className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <FileText className="w-4 h-4" aria-hidden="true" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[var(--text-primary)] truncate">{monthLabel}</p>
                    <p className="text-xs text-[var(--text-muted)] truncate">
                      {isLocked ? t('salary.lockedSlipBadge') : t('salary.notGeneratedBadge')}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`text-sm font-extrabold tabular-nums ${
                      isLocked ? 'text-accent-neon' : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {formatCurrencyBDT(row.estimatedNet, language, 2)}
                  </span>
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
