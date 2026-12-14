import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  Calculator,
  CheckCircle2,
  ChevronRight,
  Clock,
  Coffee,
  Moon,
  Scale,
  Sparkles,
  Wallet,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { BrandMiniLoader } from '../components/BrandLogo';
import { InfoHintButton } from '../components/InfoHintButton';
import { ModernSelect, type ModernSelectOption } from '../components/ModernSelect';
import { useApp } from '../context/AppContext';
import { WAGE_SCHEDULES_METADATA, getGradesForSchedule } from '../data/rmgReference';
import type { AttendanceStatus } from '../types/rmg';
import {
  DEFAULT_NIGHT_BILL_BDT,
  DEFAULT_SNACK_BILL_BDT,
  RMG_MONTHLY_OT_DIVISOR,
  calculateDailyOtAmount,
  calculateGrossFromGrade,
  calculateHourlyOtRate,
  getSmartAllowancesForOt,
  roundCurrency,
} from '../utils/calculations';
import {
  formatCurrencyBDT,
  formatNumberLocalized,
  getTodayIsoDate,
  toBengaliDigits,
} from '../utils/dateHelpers';

type CalcMode = 'daily' | 'monthly';

const QUICK_OT_HOURS = [0, 1, 2, 3, 4, 5, 6, 7, 8];

export const CalculatorPage: React.FC = () => {
  const { t } = useTranslation();
  const {
    language,
    profile,
    activeGrade,
    upsertAttendanceAndOt,
  } = useApp();

  const snackRate = profile.snack_bill_rate ?? DEFAULT_SNACK_BILL_BDT;
  const nightRate = profile.night_bill_rate ?? DEFAULT_NIGHT_BILL_BDT;
  const dearnessAllowance = profile.dearness_allowance ?? 0;

  const [searchParams, setSearchParams] = useSearchParams();
  const modeParam = searchParams.get('mode');
  const mode: CalcMode = modeParam === 'monthly' ? 'monthly' : 'daily';

  const handleSelectMode = (nextMode: CalcMode) => {
    if (nextMode === mode) return;
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('mode', nextMode);
      return next;
    });
  };

  const scheduleId = 'rmg-2026' as const;
  const scheduleGrades = useMemo(() => getGradesForSchedule(scheduleId), []);

  const [gradeId, setGradeId] = useState<string>(() =>
    scheduleGrades.some((g) => g.id === activeGrade.id)
      ? activeGrade.id
      : scheduleGrades[scheduleGrades.length - 1]?.id ?? activeGrade.id
  );
  const resolvedDefaultBasic =
    scheduleGrades.find((g) => g.id === gradeId)?.basic_wage ?? activeGrade.basic_wage;
  const [basicWageInput, setBasicWageInput] = useState<string>(String(resolvedDefaultBasic));
  const [useCustomOtRate, setUseCustomOtRate] = useState<boolean>(
    typeof profile.custom_ot_rate === 'number' && profile.custom_ot_rate > 0
  );
  const [customOtInput, setCustomOtInput] = useState<string>(
    profile.custom_ot_rate != null
      ? String(profile.custom_ot_rate)
      : String(calculateHourlyOtRate(activeGrade.basic_wage, null, dearnessAllowance))
  );

  // Daily mode state
  const [dutyType, setDutyType] = useState<Exclude<AttendanceStatus, 'absent'>>('present');
  const [dailyOtHours, setDailyOtHours] = useState<string>('2');
  const [dailySnackBill, setDailySnackBill] = useState<boolean>(false);
  const [dailyNightBill, setDailyNightBill] = useState<boolean>(false);
  const [savingToday, setSavingToday] = useState<boolean>(false);

  // Monthly mode state
  const [workDaysInput, setWorkDaysInput] = useState<string>('26');
  const [absentDaysInput, setAbsentDaysInput] = useState<string>('0');
  const [fridayDaysInput, setFridayDaysInput] = useState<string>('0');
  const [monthlyOtInput, setMonthlyOtInput] = useState<string>('52');
  const [snackCountInput, setSnackCountInput] = useState<string>('10');
  const [nightCountInput, setNightCountInput] = useState<string>('0');
  const [extraBonusInput, setExtraBonusInput] = useState<string>(String(profile.target_bonus ?? 0));
  const [advanceInput, setAdvanceInput] = useState<string>('0');

  const selectedGrade = useMemo(
    () => scheduleGrades.find((g) => g.id === gradeId) ?? scheduleGrades[scheduleGrades.length - 1] ?? activeGrade,
    [activeGrade, gradeId, scheduleGrades]
  );

  useEffect(() => {
    setBasicWageInput(String(selectedGrade.basic_wage));
    if (!useCustomOtRate) {
      setCustomOtInput(
        String(calculateHourlyOtRate(selectedGrade.basic_wage, null, dearnessAllowance))
      );
    }
  }, [dearnessAllowance, selectedGrade, useCustomOtRate]);

  const gradeOptions = useMemo<ModernSelectOption[]>(
    () =>
      scheduleGrades.map((g) => ({
        value: g.id,
        label: language === 'bn' && g.grade_name_bn ? g.grade_name_bn : g.grade_name,
        hint: `${t('infoHub.wageColumns.basic')}: ${formatCurrencyBDT(g.basic_wage, language)}`,
        badge: formatCurrencyBDT(calculateGrossFromGrade(g), language),
      })),
    [language, scheduleGrades, t]
  );

  const numericBasicWage = Math.max(0, Number(basicWageInput) || 0);
  const numericGrossSalary = useMemo(() => {
    const nonBasic =
      selectedGrade.house_rent +
      selectedGrade.medical +
      selectedGrade.conveyance +
      selectedGrade.food;
    return roundCurrency(numericBasicWage + nonBasic);
  }, [numericBasicWage, selectedGrade]);

  const effectiveHourlyOtRate = useMemo(() => {
    const customVal = useCustomOtRate ? Math.max(0, Number(customOtInput) || 0) : null;
    return calculateHourlyOtRate(numericBasicWage, customVal, dearnessAllowance);
  }, [customOtInput, dearnessAllowance, numericBasicWage, useCustomOtRate]);

  const handleDailyHoursChange = (nextHoursStr: string) => {
    setDailyOtHours(nextHoursStr);
    const hrs = Math.max(0, Number(nextHoursStr) || 0);
    const smart = getSmartAllowancesForOt({ mode: 'hours', hours: hrs });
    setDailySnackBill(smart.snackBill);
    setDailyNightBill(smart.nightBill);
  };

  const dailySummary = useMemo(() => {
    const hrs = Math.max(0, Math.min(16, Number(dailyOtHours) || 0));
    const otCalc = calculateDailyOtAmount({
      hours: hrs,
      hourlyOtRate: effectiveHourlyOtRate,
      snackBill: dailySnackBill,
      nightBill: dailyNightBill,
      snackAmount: snackRate,
      nightAmount: nightRate,
    });
    const holidayShare =
      dutyType === 'friday_duty' || dutyType === 'holiday_duty'
        ? roundCurrency(numericBasicWage / 30)
        : 0;
    const totalExtra = roundCurrency(otCalc.total + holidayShare);
    return {
      hours: hrs,
      otPay: otCalc.otPay,
      allowancePay: otCalc.allowancePay,
      holidayShare,
      totalExtra,
    };
  }, [
    dailyNightBill,
    dailyOtHours,
    dailySnackBill,
    dutyType,
    effectiveHourlyOtRate,
    nightRate,
    numericBasicWage,
    snackRate,
  ]);

  const monthlySummary = useMemo(() => {
    const presentDays = Math.max(0, Math.min(31, Math.round(Number(workDaysInput) || 0)));
    const absentDays = Math.max(0, Math.min(31, Math.round(Number(absentDaysInput) || 0)));
    const fridayDays = Math.max(0, Math.min(10, Math.round(Number(fridayDaysInput) || 0)));
    const totalOtHours = Math.max(0, Number(monthlyOtInput) || 0);
    const snackCount = Math.max(0, Math.round(Number(snackCountInput) || 0));
    const nightCount = Math.max(0, Math.round(Number(nightCountInput) || 0));
    const extraBonus = Math.max(0, Number(extraBonusInput) || 0);
    const advanceDeduction = Math.max(0, Number(advanceInput) || 0);

    const otPay = roundCurrency(totalOtHours * effectiveHourlyOtRate);
    const snackNightPay = roundCurrency(snackCount * snackRate + nightCount * nightRate);
    const holidayDutyPay = roundCurrency((numericBasicWage / 30) * fridayDays);
    const totalAllowances = roundCurrency(snackNightPay + holidayDutyPay);

    const attendanceBonus =
      absentDays === 0 && presentDays >= 26 ? Math.max(0, profile.attendance_bonus) : 0;
    const absenceDeduction = roundCurrency((numericBasicWage / 30) * absentDays);
    const totalDeductions = roundCurrency(absenceDeduction + advanceDeduction);

    const netSalary = roundCurrency(
      Math.max(
        0,
        numericGrossSalary +
          otPay +
          totalAllowances +
          attendanceBonus +
          extraBonus -
          totalDeductions
      )
    );

    return {
      presentDays,
      absentDays,
      otPay,
      totalAllowances,
      attendanceBonus,
      extraBonus,
      totalDeductions,
      netSalary,
    };
  }, [
    absentDaysInput,
    advanceInput,
    effectiveHourlyOtRate,
    extraBonusInput,
    fridayDaysInput,
    monthlyOtInput,
    nightCountInput,
    nightRate,
    numericBasicWage,
    numericGrossSalary,
    profile.attendance_bonus,
    snackCountInput,
    snackRate,
    workDaysInput,
  ]);

  const handleSaveToday = async () => {
    setSavingToday(true);
    try {
      await Promise.all([
        upsertAttendanceAndOt({
          date: getTodayIsoDate(),
          status: dutyType,
          note: '',
          isHolidayAdjustment: false,
          otHours: dailySummary.hours,
          snackBill: dailySnackBill,
          nightBill: dailyNightBill,
        }),
        new Promise<void>((resolve) => window.setTimeout(resolve, 320)),
      ]);
      toast.success(t('calculator.savedTodayToast'));
    } finally {
      setSavingToday(false);
    }
  };

  const activeScheduleMeta = WAGE_SCHEDULES_METADATA[scheduleId];

  return (
    <div className="space-y-4 pb-4">
      {/* Header */}
      <header className="flex flex-col gap-2 px-1 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#090D0A] text-[#B8FF35] border border-[#B8FF35]/30 shadow-xs"
            aria-hidden="true"
          >
            <Calculator className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--text-primary)] leading-tight">
                {t('calculator.title')}
              </h1>
              <InfoHintButton
                title={t('calculator.guideInfoTitle')}
                body={t('calculator.guideInfoBody')}
                ariaLabel={t('calculator.guideInfoTitle')}
              />
            </div>
            <p className="mt-0.5 text-xs sm:text-[13px] font-medium text-[var(--text-muted)] leading-relaxed">
              {t('calculator.subtitle')}
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-xl border border-[#75E900]/35 bg-[#75E900]/12 dark:bg-[#B8FF35]/12 px-3 py-1.5 text-[11px] font-extrabold text-accent-neon shrink-0">
          <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{t('calculator.ruleBadge')}</span>
        </span>
      </header>

      {/* Mode Switcher */}
      <div
        role="tablist"
        aria-label={t('calculator.title')}
        className="grid grid-cols-2 gap-1 rounded-2xl glossy-subcard p-1"
      >
        {(['daily', 'monthly'] as CalcMode[]).map((item) => {
          const active = mode === item;
          return (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleSelectMode(item)}
              className={`relative min-h-[44px] rounded-xl px-3 py-2 text-[13px] sm:text-sm font-extrabold transition-colors flex items-center justify-center gap-2 ${
                active
                  ? 'text-[#B8FF35] dark:text-[#090D0A]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="calculator-mode-tab"
                  transition={{ type: 'spring', stiffness: 620, damping: 38, mass: 0.7 }}
                  className="absolute inset-0 rounded-xl bg-[#090D0A] dark:bg-[#B8FF35] shadow-sm"
                  aria-hidden="true"
                />
              )}
              {item === 'daily' ? (
                <Clock className="relative z-10 w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <Wallet className="relative z-10 w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span className="relative z-10 truncate">
                {item === 'daily' ? t('calculator.dailyMode') : t('calculator.monthlyMode')}
              </span>
            </button>
          );
        })}
      </div>

      {/* Main Responsive Calculator Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Wage & Inputs Card */}
        <section className="lg:col-span-7 rounded-3xl glossy-card p-5 space-y-4">
          {/* Active 2026 Wage Board Reference */}
          <div className="rounded-2xl glossy-subcard px-3.5 py-2.5 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                {t('calculator.schedulePreset')}
              </p>
              <p className="mt-0.5 text-xs sm:text-[13px] font-extrabold text-[var(--text-primary)] truncate">
                {language === 'bn' ? activeScheduleMeta.label_bn : activeScheduleMeta.label_en}
              </p>
              <p className="mt-0.5 text-[11px] font-medium text-[var(--text-muted)] leading-snug">
                {language === 'bn' ? activeScheduleMeta.source_bn : activeScheduleMeta.source_en}
              </p>
            </div>
            <span className="shrink-0 rounded-lg border border-[#75E900]/45 bg-[#75E900]/14 dark:bg-[#B8FF35]/14 px-2 py-0.5 text-[11px] font-extrabold text-accent-neon tabular-nums">
              {language === 'bn' ? '২০২৬' : '2026'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="calc-grade"
                className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5"
              >
                {t('calculator.gradePreset')}
              </label>
              <ModernSelect
                id="calc-grade"
                value={gradeId}
                onChange={setGradeId}
                options={gradeOptions}
                ariaLabel={t('calculator.gradePreset')}
              />
            </div>

            <div>
              <div className="flex items-center gap-1.5 mb-1.5">
                <label
                  htmlFor="calc-basic"
                  className="text-xs font-bold text-[var(--text-secondary)]"
                >
                  {t('calculator.basicWageLabel')}
                </label>
                <InfoHintButton
                  title={t('calculator.basicInfoTitle')}
                  body={t('calculator.basicInfoBody')}
                  ariaLabel={t('calculator.basicInfoTitle')}
                />
              </div>
              <input
                id="calc-basic"
                type="number"
                min="0"
                value={basicWageInput}
                onChange={(e) => setBasicWageInput(e.target.value)}
                className="app-input font-extrabold tabular-nums"
              />
            </div>
          </div>

          {/* Hourly OT Rate Bar */}
          <div className="rounded-2xl glossy-subcard p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5">
                  <p className="text-xs font-bold text-[var(--text-secondary)]">
                    {t('calculator.otRateLabel')}
                  </p>
                  <InfoHintButton
                    title={t('calculator.otFormulaInfoTitle')}
                    body={t('calculator.otFormulaInfoBody')}
                    ariaLabel={t('calculator.otFormulaInfoTitle')}
                  />
                </div>
                <p className="text-base font-extrabold text-accent-neon tabular-nums">
                  {formatCurrencyBDT(effectiveHourlyOtRate, language, 2)}/{t('attendance.hoursSuffix')}
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-bold text-[var(--text-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={useCustomOtRate}
                  onChange={(e) => setUseCustomOtRate(e.target.checked)}
                  className="h-4 w-4 accent-[#75E900] rounded"
                />
                <span>{t('calculator.customRateToggle')}</span>
              </label>
            </div>

            {useCustomOtRate ? (
              <input
                type="number"
                step="0.5"
                min="0"
                aria-label={t('calculator.otRateLabel')}
                value={customOtInput}
                onChange={(e) => setCustomOtInput(e.target.value)}
                className="app-input font-extrabold tabular-nums"
              />
            ) : (
              <p className="text-[11px] font-medium text-[var(--text-muted)] tabular-nums">
                ({formatCurrencyBDT(numericBasicWage + dearnessAllowance, language)} ÷{' '}
                {formatNumberLocalized(RMG_MONTHLY_OT_DIVISOR, language)}) ×{' '}
                {formatNumberLocalized(2, language)} · {t('calculator.grossSalaryLabel')}:{' '}
                <span className="font-extrabold text-[var(--text-primary)]">
                  {formatCurrencyBDT(numericGrossSalary, language)}
                </span>
              </p>
            )}
          </div>

          {mode === 'daily' ? (
            <div className="space-y-4">
              {/* Duty Type Selector */}
              <div>
                <span className="block text-xs font-bold text-[var(--text-secondary)] mb-2">
                  {t('calculator.dutyTypeLabel')}
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(['present', 'friday_duty', 'holiday_duty'] as const).map((dt) => {
                    const selected = dutyType === dt;
                    return (
                      <button
                        key={dt}
                        type="button"
                        onClick={() => setDutyType(dt)}
                        className={`min-h-[44px] rounded-2xl border px-2.5 py-2 text-xs sm:text-[13px] font-extrabold transition-all active:scale-95 ${
                          selected
                            ? 'liquid-neon-btn'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-primary)]'
                        }`}
                      >
                        {t(`attendance.${dt}`)}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* OT Hours Quick Chips + Input */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <label
                    htmlFor="calc-daily-ot"
                    className="text-xs font-bold text-[var(--text-secondary)]"
                  >
                    {t('calculator.otHoursLabel')}
                  </label>
                  <span className="text-xs font-extrabold text-accent-neon tabular-nums">
                    {formatNumberLocalized(dailySummary.hours, language, 1)} {t('attendance.hoursSuffix')}
                  </span>
                </div>

                <div className="grid grid-cols-5 sm:grid-cols-9 gap-1.5 mb-2.5">
                  {QUICK_OT_HOURS.map((hr) => {
                    const isActive = Math.abs(dailySummary.hours - hr) < 0.01;
                    return (
                      <button
                        key={hr}
                        type="button"
                        onClick={() => handleDailyHoursChange(String(hr))}
                        className={`min-h-[40px] rounded-xl border text-xs sm:text-[13px] font-extrabold tabular-nums transition-all active:scale-95 ${
                          isActive
                            ? 'liquid-neon-btn'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-primary)]'
                        }`}
                      >
                        {language === 'bn' ? toBengaliDigits(hr) : hr}
                      </button>
                    );
                  })}
                </div>

                <input
                  id="calc-daily-ot"
                  type="number"
                  step="0.5"
                  min="0"
                  max="16"
                  value={dailyOtHours}
                  onChange={(e) => handleDailyHoursChange(e.target.value)}
                  className="app-input font-extrabold tabular-nums"
                />
              </div>

              {/* Snack & Night Bill Toggles */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setDailySnackBill((v) => !v)}
                  className={`min-h-[48px] rounded-2xl border px-3.5 py-2.5 text-left flex items-center justify-between gap-2 transition-all active:scale-[0.98] ${
                    dailySnackBill
                      ? 'border-[#75E900]/60 bg-[#75E900]/14 dark:bg-[#B8FF35]/14 text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-muted)]'
                  }`}
                >
                  <span className="flex items-center gap-2 text-xs sm:text-[13px] font-extrabold">
                    <Coffee className="w-4 h-4 text-accent-neon shrink-0" aria-hidden="true" />
                    <span>
                      {t('dailyLog.snacksLabel', { amount: formatCurrencyBDT(snackRate, language) })}
                    </span>
                  </span>
                  <CheckCircle2
                    className={`w-4 h-4 shrink-0 ${
                      dailySnackBill ? 'text-accent-neon' : 'opacity-30'
                    }`}
                    aria-hidden="true"
                  />
                </button>

                <button
                  type="button"
                  onClick={() => setDailyNightBill((v) => !v)}
                  className={`min-h-[48px] rounded-2xl border px-3.5 py-2.5 text-left flex items-center justify-between gap-2 transition-all active:scale-[0.98] ${
                    dailyNightBill
                      ? 'border-[#FF8A24]/60 bg-[#FF8A24]/14 text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-muted)]'
                  }`}
                >
                  <span className="flex items-center gap-2 text-xs sm:text-[13px] font-extrabold">
                    <Moon className="w-4 h-4 text-[#C85A00] dark:text-[#FF8A24] shrink-0" aria-hidden="true" />
                    <span>
                      {t('dailyLog.nightLabel', { amount: formatCurrencyBDT(nightRate, language) })}
                    </span>
                  </span>
                  <CheckCircle2
                    className={`w-4 h-4 shrink-0 ${
                      dailyNightBill ? 'text-[#C85A00] dark:text-[#FF8A24]' : 'opacity-30'
                    }`}
                    aria-hidden="true"
                  />
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="calc-workdays"
                  className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
                >
                  {t('calculator.workDaysLabel')}
                </label>
                <input
                  id="calc-workdays"
                  type="number"
                  min="0"
                  max="31"
                  value={workDaysInput}
                  onChange={(e) => setWorkDaysInput(e.target.value)}
                  className="app-input font-extrabold tabular-nums"
                />
              </div>

              <div>
                <div className="flex items-center gap-1.5 mb-1">
                  <label
                    htmlFor="calc-absentdays"
                    className="text-xs font-bold text-[var(--text-secondary)]"
                  >
                    {t('calculator.absentDaysLabel')}
                  </label>
                  <InfoHintButton
                    title={t('calculator.absentRuleInfoTitle')}
                    body={t('calculator.absentRuleInfoBody')}
                    ariaLabel={t('calculator.absentRuleInfoTitle')}
                  />
                </div>
                <input
                  id="calc-absentdays"
                  type="number"
                  min="0"
                  max="31"
                  value={absentDaysInput}
                  onChange={(e) => setAbsentDaysInput(e.target.value)}
                  className="app-input font-extrabold tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="calc-monthly-ot"
                  className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
                >
                  {t('calculator.totalMonthlyOtLabel')}
                </label>
                <input
                  id="calc-monthly-ot"
                  type="number"
                  min="0"
                  step="0.5"
                  value={monthlyOtInput}
                  onChange={(e) => setMonthlyOtInput(e.target.value)}
                  className="app-input font-extrabold tabular-nums"
                />
              </div>

              <div>
                <div className="flex items-center gap-1.5 mb-1">
                  <label
                    htmlFor="calc-friday-days"
                    className="text-xs font-bold text-[var(--text-secondary)]"
                  >
                    {t('calculator.fridayDaysLabel')}
                  </label>
                  <InfoHintButton
                    title={t('calculator.fridayInfoTitle')}
                    body={t('calculator.fridayInfoBody')}
                    ariaLabel={t('calculator.fridayInfoTitle')}
                  />
                </div>
                <input
                  id="calc-friday-days"
                  type="number"
                  min="0"
                  max="10"
                  value={fridayDaysInput}
                  onChange={(e) => setFridayDaysInput(e.target.value)}
                  className="app-input font-extrabold tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="calc-snack-count"
                  className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
                >
                  {t('calculator.snackCountLabel', {
                    rate: formatCurrencyBDT(snackRate, language),
                  })}
                </label>
                <input
                  id="calc-snack-count"
                  type="number"
                  min="0"
                  max="31"
                  value={snackCountInput}
                  onChange={(e) => setSnackCountInput(e.target.value)}
                  className="app-input font-extrabold tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="calc-night-count"
                  className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
                >
                  {t('calculator.nightCountLabel', {
                    rate: formatCurrencyBDT(nightRate, language),
                  })}
                </label>
                <input
                  id="calc-night-count"
                  type="number"
                  min="0"
                  max="31"
                  value={nightCountInput}
                  onChange={(e) => setNightCountInput(e.target.value)}
                  className="app-input font-extrabold tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="calc-extra-bonus"
                  className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
                >
                  {t('calculator.extraBonusLabel')}
                </label>
                <input
                  id="calc-extra-bonus"
                  type="number"
                  min="0"
                  value={extraBonusInput}
                  onChange={(e) => setExtraBonusInput(e.target.value)}
                  className="app-input font-extrabold tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="calc-advance"
                  className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
                >
                  {t('calculator.advanceLabel')}
                </label>
                <input
                  id="calc-advance"
                  type="number"
                  min="0"
                  value={advanceInput}
                  onChange={(e) => setAdvanceInput(e.target.value)}
                  className="app-input font-extrabold tabular-nums"
                />
              </div>
            </div>
          )}
        </section>

        {/* Right: Live Result Hero Card */}
        <section className="lg:col-span-5 rounded-3xl glossy-hero text-white p-5 space-y-4">
          {mode === 'daily' ? (
            <>
              <div className="relative z-10">
                <p className="text-xs font-bold uppercase tracking-wider text-[#B8FF35]">
                  {t('calculator.dailyResultTitle')}
                </p>
                <p className="mt-1.5 text-3xl font-extrabold text-white tabular-nums">
                  {formatCurrencyBDT(dailySummary.totalExtra, language, 2)}
                </p>
                <p className="mt-0.5 text-xs font-medium text-white/70">
                  {t('calculator.dailyTotalLabel')}
                </p>
              </div>

              <div className="relative z-10 space-y-2 border-t border-white/15 pt-3 text-xs sm:text-[13px] tabular-nums">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-white/75">{t('calculator.dailyOtEarned')}</span>
                  <span className="font-extrabold text-[#B8FF35]">
                    {formatCurrencyBDT(dailySummary.otPay, language, 2)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-white/75">{t('calculator.dailyAllowances')}</span>
                  <span className="font-bold text-white">
                    {formatCurrencyBDT(dailySummary.allowancePay, language)}
                  </span>
                </div>
                {dailySummary.holidayShare > 0 && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-white/75">{t('calculator.dailyHolidayShare')}</span>
                    <span className="font-bold text-[#FFA754]">
                      {formatCurrencyBDT(dailySummary.holidayShare, language, 2)}
                    </span>
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={savingToday}
                onClick={handleSaveToday}
                className="relative z-10 w-full min-h-[48px] rounded-2xl liquid-neon-btn px-4 py-3 text-sm font-extrabold flex items-center justify-center gap-2 disabled:opacity-80"
              >
                {savingToday ? (
                  <>
                    <BrandMiniLoader size={20} variant="on-neon" />
                    <span>{t('common.saving')}</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{t('calculator.saveTodayBtn')}</span>
                  </>
                )}
              </button>
            </>
          ) : (
            <>
              <div className="relative z-10">
                <p className="text-xs font-bold uppercase tracking-wider text-[#B8FF35]">
                  {t('calculator.monthlyResultTitle')}
                </p>
                <p className="mt-1.5 text-3xl font-extrabold text-white tabular-nums">
                  {formatCurrencyBDT(monthlySummary.netSalary, language, 0)}
                </p>
                <p className="mt-1 text-[11px] font-medium text-white/75 leading-relaxed">
                  {t('salary.attendanceBonusRule', {
                    present: formatNumberLocalized(monthlySummary.presentDays, language),
                    absent: formatNumberLocalized(monthlySummary.absentDays, language),
                  })}
                </p>
              </div>

              <div className="relative z-10 space-y-2 border-t border-white/15 pt-3 text-xs sm:text-[13px] tabular-nums">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-white/75">{t('calculator.monthlyGrossBase')}</span>
                  <span className="font-bold text-white">
                    {formatCurrencyBDT(numericGrossSalary, language)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-white/75">{t('calculator.monthlyOtPay')}</span>
                  <span className="font-extrabold text-[#B8FF35]">
                    {formatCurrencyBDT(monthlySummary.otPay, language, 0)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-white/75">{t('calculator.monthlyAllowances')}</span>
                  <span className="font-bold text-white">
                    {formatCurrencyBDT(monthlySummary.totalAllowances, language, 0)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-white/75">{t('calculator.monthlyAttendanceBonus')}</span>
                  <span className="font-bold text-[#B8FF35]">
                    {formatCurrencyBDT(monthlySummary.attendanceBonus, language)}
                  </span>
                </div>
                {monthlySummary.extraBonus > 0 && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-white/75">{t('calculator.extraBonusLabel')}</span>
                    <span className="font-bold text-[#FFA754]">
                      {formatCurrencyBDT(monthlySummary.extraBonus, language)}
                    </span>
                  </div>
                )}
                {monthlySummary.totalDeductions > 0 && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-white/75">{t('calculator.monthlyDeductions')}</span>
                    <span className="font-extrabold text-[#FF7B7B]">
                      -{formatCurrencyBDT(monthlySummary.totalDeductions, language, 0)}
                    </span>
                  </div>
                )}
              </div>

              <Link
                to="/payslip"
                className="relative z-10 w-full min-h-[48px] rounded-2xl border border-[#B8FF35]/45 bg-[#B8FF35]/18 hover:bg-[#B8FF35]/28 px-4 py-3 text-sm font-extrabold text-[#B8FF35] flex items-center justify-center gap-2 transition-colors"
              >
                <Wallet className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{t('reports.openPaySlipBtn')}</span>
              </Link>
            </>
          )}
        </section>
      </div>

      {/* Shortcut to Final Settlement & Gratuity Calculator */}
      <Link
        to="/settlement"
        className="w-full min-h-[52px] rounded-2xl glossy-card px-4 py-3 flex items-center justify-between gap-3 hover:border-[#75E900]/50 active:scale-[0.99] transition-all"
      >
        <span className="flex items-center gap-3 min-w-0">
          <span className="h-9 w-9 rounded-xl bg-[#090D0A] text-[#B8FF35] border border-[#B8FF35]/30 flex items-center justify-center shrink-0">
            <Scale className="w-4 h-4" aria-hidden="true" />
          </span>
          <span className="text-xs sm:text-sm font-extrabold text-[var(--text-primary)] truncate">
            {t('settlement.openFromCalcBtn')}
          </span>
        </span>
        <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
      </Link>
    </div>
  );
};
