import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion } from 'motion/react';
import { APP_BADGE_COMPACT_BASE, APP_BADGE_TONES } from '../utils/badgeStyles';
import {
  AlertTriangle,
  Calculator,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Coffee,
  Flame,
  Gift,
  Moon,
  Scale,
  Wallet,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import {
  FilledCheckBadge,
  hasFilledValue,
  NO_SPINNER_INPUT_CLASS,
} from '../components/FilledCheckBadge';
import { InfoHintButton } from '../components/InfoHintButton';
import { ModernSelect, type ModernSelectOption } from '../components/ModernSelect';
import { useApp } from '../context/AppContext';
import {
  WAGE_SCHEDULES_METADATA,
  getGradesForSchedule,
  isCustomGradeId,
} from '../data/rmgReference';
import type { AttendanceStatus, WageScheduleId } from '../types/rmg';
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
import { calculateHolidayDutyBonus } from '../utils/salaryCore';
import {
  validateAndBuildMonthlyPreview,
  validateDailyCalculatorInput,
  type MonthlyPreviewValidationError,
} from '../utils/calculatorPreview';
import {
  resolveAllowanceRatesForDate,
  resolveCompensationForDate,
  resolveWorkplaceSettingsForDate,
} from '../utils/workplaceSettingsResolver';
import {
  formatCurrencyBDT,
  formatNumberLocalized,
  formatShiftTimeLabel,
  getCurrentMonthYear,
  getTodayIsoDate,
  toBengaliDigits,
} from '../utils/dateHelpers';
import { getWageGradeRankTheme } from '../utils/wageGradeRank';
import {
  DEFAULT_LEGAL_WAGE_SCHEDULE_ID,
  isDraftWageScheduleId,
  normalizeWageScheduleId,
} from '../utils/wageScheduleResolver';

type CalcMode = 'daily' | 'monthly';

const QUICK_OT_HOURS = [0, 1, 2, 3, 4, 5, 6, 7, 8];

export const CalculatorPage: React.FC = () => {
  const { t } = useTranslation();
  const {
    language,
    profile,
    activeGrade,
    workplaceSettingsVersions,
    leavePolicy,
    upsertAttendanceAndOt,
  } = useApp();

  const todayIso = useMemo(() => getTodayIsoDate(), []);
  const resolvedTodayWorkplace = useMemo(
    () =>
      resolveWorkplaceSettingsForDate({
        versions: workplaceSettingsVersions,
        referenceDate: todayIso,
        profileFallback: profile,
        defaultWeeklyOffDay: leavePolicy.weekly_off_day,
      }),
    [leavePolicy.weekly_off_day, profile, todayIso, workplaceSettingsVersions]
  );
  const resolvedTodayRates = useMemo(
    () =>
      resolveAllowanceRatesForDate({
        versions: workplaceSettingsVersions,
        referenceDate: todayIso,
        profileSnackRate: profile.snack_bill_rate,
        profileNightRate: profile.night_bill_rate,
        defaultSnackRate: DEFAULT_SNACK_BILL_BDT,
        defaultNightRate: DEFAULT_NIGHT_BILL_BDT,
      }),
    [profile.night_bill_rate, profile.snack_bill_rate, todayIso, workplaceSettingsVersions]
  );

  const shiftEndMinutes = useMemo(() => {
    if (resolvedTodayWorkplace.shiftEnd) {
      const [h, m] = resolvedTodayWorkplace.shiftEnd.split(':').map(Number);
      if (Number.isFinite(h) && Number.isFinite(m)) {
        return h * 60 + m;
      }
    }
    return 17 * 60;
  }, [resolvedTodayWorkplace.shiftEnd]);

  const resolvedTodayComp = useMemo(
    () =>
      resolveCompensationForDate({
        versions: workplaceSettingsVersions,
        referenceDate: todayIso,
        userId: profile.id,
        profileFallback: profile,
        gradeFallback: activeGrade,
        defaultSnackRate: DEFAULT_SNACK_BILL_BDT,
        defaultNightRate: DEFAULT_NIGHT_BILL_BDT,
      }),
    [activeGrade, profile, todayIso, workplaceSettingsVersions]
  );
  const hasCompleteTodayComp = resolvedTodayComp.snapshotCompleteness === 'complete_snapshot';

  const snackRate = hasCompleteTodayComp
    ? resolvedTodayComp.snackRate
    : resolvedTodayRates.snackRate;
  const nightRate = hasCompleteTodayComp
    ? resolvedTodayComp.nightRate
    : resolvedTodayRates.nightRate;
  const effectiveTodayCustomOtRate =
    hasCompleteTodayComp &&
    typeof resolvedTodayComp.customOtRate === 'number' &&
    Number.isFinite(resolvedTodayComp.customOtRate) &&
    resolvedTodayComp.customOtRate > 0
      ? resolvedTodayComp.customOtRate
      : typeof profile.custom_ot_rate === 'number' &&
          Number.isFinite(profile.custom_ot_rate) &&
          profile.custom_ot_rate > 0
        ? profile.custom_ot_rate
        : null;
  const effectiveTodayDa = hasCompleteTodayComp
    ? resolvedTodayComp.dearnessAllowance
    : profile.dearness_allowance;
  const effectiveTodayFestivalBonus =
    hasCompleteTodayComp && resolvedTodayComp.festivalBonus !== null
      ? resolvedTodayComp.festivalBonus
      : profile.festival_bonus;
  const dearnessAllowance =
    typeof effectiveTodayDa === 'number' &&
    Number.isFinite(effectiveTodayDa) &&
    effectiveTodayDa > 0
      ? effectiveTodayDa
      : 0;
  const profileFestivalBonus =
    typeof effectiveTodayFestivalBonus === 'number' &&
    Number.isFinite(effectiveTodayFestivalBonus) &&
    effectiveTodayFestivalBonus > 0
      ? effectiveTodayFestivalBonus
      : 0;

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

  const [scheduleId, setScheduleId] = useState<WageScheduleId>(
    () => normalizeWageScheduleId(profile.wage_schedule_id) ?? DEFAULT_LEGAL_WAGE_SCHEDULE_ID
  );
  const scheduleGrades = useMemo(() => {
    const baseGrades = getGradesForSchedule(scheduleId);
    if (isCustomGradeId(activeGrade.id)) {
      return [activeGrade, ...baseGrades];
    }
    return baseGrades;
  }, [activeGrade, scheduleId]);

  const scheduleOptions = useMemo<ModernSelectOption[]>(
    () => [
      {
        value: 'rmg-2023',
        label:
          language === 'bn'
            ? WAGE_SCHEDULES_METADATA['rmg-2023'].label_bn
            : WAGE_SCHEDULES_METADATA['rmg-2023'].label_en,
        hint:
          language === 'bn'
            ? 'যাচাইকৃত গেজেট · ১ ডিসেম্বর ২০২৩ থেকে কার্যকর'
            : 'Verified Gazette · Effective Dec 1, 2023',
        badge: language === 'bn' ? '২০২৩' : '2023',
      },
      {
        value: 'rmg-2026',
        label:
          language === 'bn'
            ? WAGE_SCHEDULES_METADATA['rmg-2026'].label_bn
            : WAGE_SCHEDULES_METADATA['rmg-2026'].label_en,
        hint:
          language === 'bn'
            ? 'খসড়া প্রস্তাব · চূড়ান্ত গেজেট নয়'
            : 'Draft Proposal · Not Yet Enacted',
        badge: language === 'bn' ? 'খসড়া' : 'Draft',
      },
    ],
    [language]
  );

  const handleScheduleSelect = (nextValue: string) => {
    const nextSched = normalizeWageScheduleId(nextValue) ?? DEFAULT_LEGAL_WAGE_SCHEDULE_ID;
    setScheduleId(nextSched);
    const nextGrades = getGradesForSchedule(nextSched);
    if (!isCustomGradeId(gradeId) && !nextGrades.some((g) => g.id === gradeId)) {
      const fallback = nextGrades[nextGrades.length - 1];
      if (fallback) setGradeId(fallback.id);
    }
  };

  const [gradeId, setGradeId] = useState<string>(() =>
    scheduleGrades.some((g) => g.id === activeGrade.id)
      ? activeGrade.id
      : scheduleGrades[scheduleGrades.length - 1]?.id ?? activeGrade.id
  );
  const resolvedDefaultBasic =
    scheduleGrades.find((g) => g.id === gradeId)?.basic_wage ?? activeGrade.basic_wage;
  const [basicWageInput, setBasicWageInput] = useState<string>(String(resolvedDefaultBasic));
  const [useCustomOtRate, setUseCustomOtRate] = useState<boolean>(
    effectiveTodayCustomOtRate !== null && effectiveTodayCustomOtRate > 0
  );
  const [customOtInput, setCustomOtInput] = useState<string>(
    effectiveTodayCustomOtRate != null
      ? String(effectiveTodayCustomOtRate)
      : activeGrade.is_contractual_unverified
        ? ''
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
  const [extraBonusInput, setExtraBonusInput] = useState<string>('0');
  const [includeFestivalBonus, setIncludeFestivalBonus] = useState<boolean>(false);
  const [advanceInput, setAdvanceInput] = useState<string>('0');

  const selectedGrade = useMemo(
    () => scheduleGrades.find((g) => g.id === gradeId) ?? scheduleGrades[scheduleGrades.length - 1] ?? activeGrade,
    [activeGrade, gradeId, scheduleGrades]
  );

  useEffect(() => {
    setBasicWageInput(String(selectedGrade.basic_wage));
    if (!useCustomOtRate) {
      setCustomOtInput(
        selectedGrade.is_contractual_unverified
          ? ''
          : String(calculateHourlyOtRate(selectedGrade.basic_wage, null, dearnessAllowance))
      );
    }
  }, [dearnessAllowance, selectedGrade, useCustomOtRate]);

  const gradeOptions = useMemo<ModernSelectOption[]>(
    () =>
      scheduleGrades.map((g) => ({
        value: g.id,
        label: language === 'bn' && g.grade_name_bn ? g.grade_name_bn : g.grade_name,
        badge: isCustomGradeId(g.id)
          ? t('profile.customTag')
          : formatCurrencyBDT(calculateGrossFromGrade(g), language),
        hint: `${t('infoHub.wageColumns.basic')}: ${formatCurrencyBDT(g.basic_wage, language)}`,
        accent: getWageGradeRankTheme(g.id, language),
      })),
    [language, scheduleGrades, t]
  );

  const dailyValidation = useMemo(
    () =>
      validateDailyCalculatorInput({
        basicWageInput,
        dailyOtHoursInput: dailyOtHours,
        useCustomOtRate,
        customOtInput,
      }),
    [basicWageInput, customOtInput, dailyOtHours, useCustomOtRate]
  );

  const numericBasicWage = dailyValidation.basicWage;
  const numericGrossSalary = useMemo(() => {
    const nonBasic =
      selectedGrade.house_rent +
      selectedGrade.medical +
      selectedGrade.conveyance +
      selectedGrade.food;
    return roundCurrency(numericBasicWage + nonBasic);
  }, [numericBasicWage, selectedGrade]);

  const effectiveHourlyOtRate = useMemo(() => {
    const customVal = useCustomOtRate ? dailyValidation.customOtRate : null;
    if (selectedGrade.is_contractual_unverified) {
      return customVal != null && customVal > 0 ? roundCurrency(customVal) : 0;
    }
    return calculateHourlyOtRate(numericBasicWage, customVal, dearnessAllowance);
  }, [
    dailyValidation.customOtRate,
    dearnessAllowance,
    numericBasicWage,
    selectedGrade.is_contractual_unverified,
    useCustomOtRate,
  ]);

  const handleDailyHoursChange = (nextHoursStr: string) => {
    setDailyOtHours(nextHoursStr);
    const hrs = Math.max(0, Number(nextHoursStr) || 0);
    const smart = getSmartAllowancesForOt({ mode: 'hours', hours: hrs });
    setDailySnackBill(smart.snackBill);
    setDailyNightBill(smart.nightBill);
  };

  const dailySummary = useMemo(() => {
    const hrs = dailyValidation.dailyOtHours;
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
        ? calculateHolidayDutyBonus(numericBasicWage, dearnessAllowance, 1)
        : 0;
    const totalExtra = roundCurrency(otCalc.total + holidayShare);
    const shiftEndTimeLabel = formatShiftTimeLabel(shiftEndMinutes + hrs * 60, language);
    return {
      hours: hrs,
      otPay: otCalc.otPay,
      allowancePay: otCalc.allowancePay,
      holidayShare,
      totalExtra,
      shiftEndTimeLabel,
      isAutoSnack: hrs >= 3 && dailySnackBill,
      isAutoNight: hrs >= 7 && dailyNightBill,
    };
  }, [
    dailyNightBill,
    dailySnackBill,
    dailyValidation.dailyOtHours,
    dearnessAllowance,
    dutyType,
    effectiveHourlyOtRate,
    language,
    nightRate,
    numericBasicWage,
    shiftEndMinutes,
    snackRate,
  ]);

  const previewMonthYear = useMemo(() => getCurrentMonthYear(), []);

  const monthlyPreview = useMemo(() => {
    return validateAndBuildMonthlyPreview({
      previewMonthYear,
      presentDaysInput: workDaysInput,
      absentDaysInput: absentDaysInput,
      fridayDaysInput: fridayDaysInput,
      monthlyOtInput: monthlyOtInput,
      snackCountInput: snackCountInput,
      nightCountInput: nightCountInput,
      extraBonusInput: extraBonusInput,
      advanceInput: advanceInput,
      includeFestivalBonus,
      profile,
      grade: selectedGrade,
      wageScheduleId: scheduleId,
      workplaceSettingsVersions,
      weeklyOffDay: leavePolicy.weekly_off_day,
      basicWage: numericBasicWage,
      basicWageInput,
      grossSalary: numericGrossSalary,
      dearnessAllowance,
      useCustomOtRate,
      customOtInput,
      customOtRate: useCustomOtRate ? dailyValidation.customOtRate : null,
      snackRate,
      nightRate,
      festivalBonus: profileFestivalBonus,
    });
  }, [
    absentDaysInput,
    advanceInput,
    basicWageInput,
    customOtInput,
    dailyValidation.customOtRate,
    dearnessAllowance,
    extraBonusInput,
    fridayDaysInput,
    includeFestivalBonus,
    leavePolicy.weekly_off_day,
    monthlyOtInput,
    nightCountInput,
    nightRate,
    numericBasicWage,
    numericGrossSalary,
    previewMonthYear,
    profile,
    profileFestivalBonus,
    scheduleId,
    selectedGrade,
    snackCountInput,
    snackRate,
    useCustomOtRate,
    workDaysInput,
    workplaceSettingsVersions,
  ]);

  const mapValidationError = useMemo(() => {
    const daysText = formatNumberLocalized(monthlyPreview.calendarDaysInMonth, language);
    const maxOtText = formatNumberLocalized(monthlyPreview.calendarDaysInMonth * 16, language);
    return (code: MonthlyPreviewValidationError): string => {
      switch (code) {
        case 'invalid_month':
          return t('calculator.validation.invalidMonth');
        case 'invalid_number':
          return t('calculator.validation.invalidNumber');
        case 'negative_value':
          return t('calculator.validation.negativeValue');
        case 'non_integer_days':
          return t('calculator.validation.nonIntegerDays');
        case 'friday_exceeds_present':
          return t('calculator.validation.fridayExceedsPresent');
        case 'days_exceed_calendar_month':
          return t('calculator.validation.daysExceedMonth', { days: daysText });
        case 'snack_exceeds_month_days':
          return t('calculator.validation.snackExceedsMonth', { days: daysText });
        case 'night_exceeds_month_days':
          return t('calculator.validation.nightExceedsMonth', { days: daysText });
        case 'ot_exceeds_month_capacity':
          return t('calculator.validation.otExceedsCapacity', { maxOt: maxOtText });
        case 'invalid_basic_wage':
          return t('calculator.validation.invalidBasicWage');
        case 'invalid_custom_ot_rate':
          return t('calculator.validation.invalidCustomOtRate');
        case 'invalid_daily_ot_hours':
          return t('calculator.validation.invalidDailyOtHours');
      }
    };
  }, [language, monthlyPreview.calendarDaysInMonth, t]);

  const monthlyValidationMessages = useMemo(
    () => monthlyPreview.errors.map(mapValidationError),
    [mapValidationError, monthlyPreview.errors]
  );

  const dailyValidationMessages = useMemo(
    () => dailyValidation.errors.map(mapValidationError),
    [dailyValidation.errors, mapValidationError]
  );

  const handleSaveToday = async () => {
    if (savingToday) return;
    if (!dailyValidation.valid) {
      toast.error(dailyValidationMessages[0] ?? t('calculator.saveTodayFailedToast'));
      return;
    }
    setSavingToday(true);
    try {
      const result = await upsertAttendanceAndOt({
        date: getTodayIsoDate(),
        status: dutyType,
        note: '',
        isHolidayAdjustment: false,
        dutyType: dutyType === 'holiday_duty' ? 'holiday_duty' : 'normal',
        otHours: dailyValidation.dailyOtHours,
        snackBill: dailySnackBill,
        nightBill: dailyNightBill,
        overtimeDutyType: dailyValidation.dailyOtHours > 0 ? 'regular_ot' : undefined,
        overtimeEntryMethod: dailyValidation.dailyOtHours > 0 ? 'hours' : undefined,
      });
      if (result.status === 'saved' && result.ok) {
        toast.success(t('calculator.savedTodayToast'));
      } else if (result.status === 'cancelled_account_changed') {
        toast.error(t('attendanceSave.cancelledAccountChanged'));
      } else if (result.status === 'partial_saved_reconcile_required') {
        toast.error(t('attendanceSave.partialSavedWarning'));
      } else {
        toast.error(t('calculator.saveTodayFailedToast'));
      }
    } catch {
      toast.error(t('calculator.saveTodayFailedToast'));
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
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-chip bg-[#0C0E12] text-[#B8FF35] shadow-xs"
            aria-hidden="true"
          >
            <Calculator className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)] leading-tight">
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
        <p className="inline-flex items-center gap-1.5 self-start sm:self-auto text-xs font-semibold text-accent-neon shrink-0">
          <Scale className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{t('calculator.ruleBadge')}</span>
        </p>
      </header>

      {/* Mode Switcher */}
      <div
        role="tablist"
        aria-label={t('calculator.title')}
        className="grid grid-cols-2 gap-1 rounded-control bg-[var(--bg-surface-2)] p-1"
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
              className={`relative min-h-[var(--btn-h-md)] rounded-[calc(var(--radius-control)-4px)] px-3 py-2 text-[length:var(--btn-text-md)] font-bold transition-colors flex items-center justify-center gap-2 ${
                active
                  ? 'text-[#B8FF35]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="calculator-mode-tab"
                  transition={{ type: 'spring', stiffness: 620, damping: 38, mass: 0.7 }}
                  className="app-btn-selected absolute inset-0 rounded-[calc(var(--radius-control)-4px)]"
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
        <section className="lg:col-span-7 rounded-card glossy-card p-4 sm:p-5 space-y-4">
          {/* Wage Schedule Reference & Switcher */}
          <div className="pb-4 border-b border-[var(--border-subtle)] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[var(--text-muted)]">
                {t('calculator.schedulePreset')}
              </p>
              <span
                className={
                  isDraftWageScheduleId(scheduleId)
                    ? 'shrink-0 rounded-control bg-[#FF8A24] px-2 py-0.5 text-[11px] font-bold text-[#0C0E12] tabular-nums'
                    : 'shrink-0 rounded-control bg-[#0C0E12] dark:bg-[#B8FF35] px-2 py-0.5 text-[11px] font-bold text-[#B8FF35] dark:text-[#0C0E12] tabular-nums'
                }
              >
                {isDraftWageScheduleId(scheduleId)
                  ? language === 'bn'
                    ? 'খসড়া'
                    : 'Draft'
                  : language === 'bn'
                    ? '২০২৩ কার্যকর'
                    : '2023 Active'}
              </span>
            </div>
            <ModernSelect
              id="calc-schedule"
              value={scheduleId}
              onChange={handleScheduleSelect}
              options={scheduleOptions}
              ariaLabel={t('calculator.schedulePreset')}
            />
            <p className="text-[11px] font-medium text-[var(--text-muted)] leading-snug">
              {language === 'bn' ? activeScheduleMeta.source_bn : activeScheduleMeta.source_en}
            </p>
            {isDraftWageScheduleId(scheduleId) && (
              <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 leading-snug">
                {language === 'bn'
                  ? 'সতর্কতা: এটি খসড়া গেজেট প্রস্তাব (প্রকাশ: ১২ ডিসেম্বর ২০২৬)। চূড়ান্ত গেজেট না হওয়া পর্যন্ত ২০২৩ সালের মজুরি কাঠামোই আইনগতভাবে কার্যকর।'
                  : 'Notice: Draft gazette proposal (published Dec 12, 2026). The 2023 Gazette remains legally effective until final enactment.'}
              </p>
            )}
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
              <div className="relative">
                <input
                  id="calc-basic"
                  type="number"
                  min="0"
                  value={basicWageInput}
                  onChange={(e) => setBasicWageInput(e.target.value)}
                  className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                />
                {hasFilledValue(basicWageInput) && <FilledCheckBadge />}
              </div>
            </div>
          </div>

          {/* Hourly OT Rate Bar */}
          <div className="pt-4 border-t border-[var(--border-subtle)] space-y-2.5">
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
                <p className="text-base font-bold text-accent-neon tabular-nums">
                  {formatCurrencyBDT(effectiveHourlyOtRate, language, 2)}/{t('attendance.hoursSuffix')}
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-bold text-[var(--text-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={useCustomOtRate}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    if (checked) {
                      setCustomOtInput(
                        selectedGrade.is_contractual_unverified
                          ? ''
                          : String(calculateHourlyOtRate(numericBasicWage, null, dearnessAllowance))
                      );
                    }
                    setUseCustomOtRate(checked);
                  }}
                  className="h-4 w-4 accent-[#75E900] rounded"
                />
                <span>{t('calculator.customRateToggle')}</span>
              </label>
            </div>

            {useCustomOtRate ? (
              <div className="relative">
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  aria-label={t('calculator.otRateLabel')}
                  value={customOtInput}
                  onChange={(e) => setCustomOtInput(e.target.value)}
                  className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                />
                {hasFilledValue(customOtInput) && <FilledCheckBadge />}
              </div>
            ) : (
              <p className="text-[11px] font-medium text-[var(--text-muted)] tabular-nums">
                ({formatCurrencyBDT(numericBasicWage + dearnessAllowance, language)} ÷{' '}
                {formatNumberLocalized(RMG_MONTHLY_OT_DIVISOR, language)}) ×{' '}
                {formatNumberLocalized(2, language)} · {t('calculator.grossSalaryLabel')}:{' '}
                <span className="font-bold text-[var(--text-primary)]">
                  {formatCurrencyBDT(numericGrossSalary, language)}
                </span>
              </p>
            )}
            {selectedGrade.is_contractual_unverified && !useCustomOtRate && (
              <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 leading-snug">
                {t('calculator.employeeCustomOtNotice')}
              </p>
            )}
          </div>

          {mode === 'daily' ? (
            <div className="space-y-4">
              {/* Duty Type Selector — Category-distinct BetonHisab design tokens */}
              <div>
                <span className="block text-xs font-bold text-[var(--text-secondary)] mb-2">
                  {t('calculator.dutyTypeLabel')}
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(['present', 'friday_duty', 'holiday_duty'] as const).map((dt) => {
                    const selected = dutyType === dt;
                    const activeClass =
                      dt === 'friday_duty'
                        ? 'liquid-orange-btn'
                        : dt === 'holiday_duty'
                          ? 'bg-[#0EA5E9] dark:bg-[#38BDF8] text-white dark:text-[#04141D] border-[#0284C7] dark:border-[#38BDF8]'
                          : 'liquid-neon-btn';
                    const idleClass =
                      dt === 'friday_duty'
                        ? 'border-[#FF8A24]/30 bg-[#FF8A24]/[0.07] text-[#A64700] dark:text-[#FFA754] hover:border-[#FF8A24]/60'
                        : dt === 'holiday_duty'
                          ? 'border-[#0EA5E9]/30 bg-[#0EA5E9]/[0.07] text-[#0369A1] dark:text-[#38BDF8] hover:border-[#38BDF8]/60'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-primary)] hover:border-[var(--border-strong)]';
                    return (
                      <button
                        key={dt}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setDutyType(dt)}
                        className={`btn-sm rounded-control border px-2 py-2 leading-tight transition-colors active:scale-[0.985] ${
                          selected ? activeClass : idleClass
                        }`}
                      >
                        {t(`attendance.${dt}`)}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* OT Hours Quick Chips + Input (matches DailyLogBottomSheet 5+ Flame ramp) */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <label
                    htmlFor="calc-daily-ot"
                    className="text-xs font-bold text-[var(--text-secondary)]"
                  >
                    {t('calculator.otHoursLabel')}
                  </label>
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-bold tabular-nums ${
                      dailySummary.hours >= 5
                        ? 'text-[#C85A00] dark:text-[#FF9E44]'
                        : 'text-accent-neon'
                    }`}
                  >
                    {dailySummary.hours >= 5 && (
                      <Flame className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>
                      {formatNumberLocalized(dailySummary.hours, language, 1)}{' '}
                      {t('attendance.hoursSuffix')}
                    </span>
                  </span>
                </div>

                <div className="grid grid-cols-5 sm:grid-cols-9 gap-1.5 mb-2.5">
                  {QUICK_OT_HOURS.map((hr) => {
                    const isActive = Math.abs(dailySummary.hours - hr) < 0.01;
                    const isHighOt = hr >= 5;
                    return (
                      <button
                        key={hr}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => handleDailyHoursChange(String(hr))}
                        className={`btn-sm rounded-control border tabular-nums transition-colors active:scale-[0.98] inline-flex items-center justify-center gap-0.5 ${
                          isActive
                            ? isHighOt
                              ? 'border-[#C2410C] bg-[#EA580C] text-white'
                              : 'liquid-neon-btn font-bold'
                            : isHighOt
                              ? 'border-[#FF8A24]/35 bg-[#FF8A24]/[0.07] text-[#A64700] dark:text-[#FF9E44] hover:border-[#FF8A24]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {isHighOt && (
                          <Flame className="w-3 h-3 shrink-0" aria-hidden="true" />
                        )}
                        <span>{language === 'bn' ? toBengaliDigits(hr) : hr}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="relative">
                  <input
                    id="calc-daily-ot"
                    type="number"
                    step="0.5"
                    min="0"
                    max="16"
                    value={dailyOtHours}
                    onChange={(e) => handleDailyHoursChange(e.target.value)}
                    className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(dailyOtHours) && <FilledCheckBadge />}
                </div>

                {/* Duty window readout synced with Daily Log */}
                <div className="mt-2 rounded-control border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-3 py-1.5 flex items-center gap-2 text-[11px] font-semibold text-[var(--text-primary)] tabular-nums">
                  <Clock className="w-3.5 h-3.5 text-accent-neon shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {t('dailyLog.shiftScheduleLine', { endTime: dailySummary.shiftEndTimeLabel })}
                  </span>
                </div>
              </div>

              {/* Snack & Night Bill Toggles — Neutral card container matching GenderSelector / DailyLogBottomSheet */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  aria-pressed={dailySnackBill}
                  onClick={() => setDailySnackBill((v) => !v)}
                  className={`min-h-[var(--btn-h-lg)] rounded-control border px-2.5 sm:px-3.5 py-2 text-left flex items-center justify-between gap-2 transition-colors active:scale-[0.985] ${
                    dailySnackBill
                      ? 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className={`h-8 w-8 rounded-chip flex items-center justify-center shrink-0 transition-colors ${
                        dailySnackBill
                          ? 'bg-[#0C0E12] dark:bg-[#B8FF35] text-[#B8FF35] dark:text-[#0C0E12]'
                          : 'bg-[var(--bg-surface-2)] text-accent-neon'
                      }`}
                    >
                      <Coffee className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-1 min-w-0">
                        <span className="text-[13px] sm:text-[13.5px] font-bold truncate text-[var(--text-primary)]">
                          {t('calculator.snackShortLabel')}
                        </span>
                      </span>
                      <span className="flex items-center gap-1 text-xs font-semibold text-accent-neon tabular-nums">
                        <span>{formatCurrencyBDT(snackRate, language)}</span>
                        {dailySummary.isAutoSnack && (
                          <span className={`${APP_BADGE_COMPACT_BASE} text-[9.5px] uppercase ${APP_BADGE_TONES.verified}`}>
                            {t('dailyLog.autoBadge')}
                          </span>
                        )}
                      </span>
                    </span>
                  </span>
                  <span
                    className={`h-5 w-5 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                      dailySnackBill
                        ? 'bg-[#7CE600] dark:bg-[#B8FF35] text-[#0C0E12]'
                        : 'border-[1.5px] border-[var(--border-strong)] bg-[var(--bg-surface-2)]/50'
                    }`}
                    aria-hidden="true"
                  >
                    {dailySnackBill && <Check className="w-3 h-3 stroke-[3]" />}
                  </span>
                </button>

                <button
                  type="button"
                  aria-pressed={dailyNightBill}
                  onClick={() => setDailyNightBill((v) => !v)}
                  className={`min-h-[var(--btn-h-lg)] rounded-control border px-2.5 sm:px-3.5 py-2 text-left flex items-center justify-between gap-2 transition-colors active:scale-[0.985] ${
                    dailyNightBill
                      ? 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className={`h-8 w-8 rounded-chip flex items-center justify-center shrink-0 transition-colors ${
                        dailyNightBill
                          ? 'bg-[#FF8A24] text-[#0C0E12]'
                          : 'bg-[var(--bg-surface-2)] text-[#A64700] dark:text-[#FF9E44]'
                      }`}
                    >
                      <Moon className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-1 min-w-0">
                        <span className="text-[13px] sm:text-[13.5px] font-bold truncate text-[var(--text-primary)]">
                          {t('calculator.nightShortLabel')}
                        </span>
                      </span>
                      <span className="flex items-center gap-1 text-xs font-semibold text-[#C85A00] dark:text-[#FFA754] tabular-nums">
                        <span>{formatCurrencyBDT(nightRate, language)}</span>
                        {dailySummary.isAutoNight && (
                          <span className={`${APP_BADGE_COMPACT_BASE} text-[9.5px] uppercase ${APP_BADGE_TONES.caution}`}>
                            {t('dailyLog.autoBadge')}
                          </span>
                        )}
                      </span>
                    </span>
                  </span>
                  <span
                    className={`h-5 w-5 rounded-full flex items-center justify-center shrink-0 transition-[transform,opacity,background-color,color,border-color] ${
                      dailyNightBill
                        ? 'bg-[#FF8A24] text-[#0C0E12] border border-[#E37412]'
                        : 'border-[1.5px] border-[var(--border-strong)] bg-[var(--bg-surface-2)]/50'
                    }`}
                    aria-hidden="true"
                  >
                    {dailyNightBill && <Check className="w-3 h-3 stroke-[3]" />}
                  </span>
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col justify-end">
                <label
                  htmlFor="calc-workdays"
                  className="block text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                >
                  {t('calculator.workDaysLabel')}
                </label>
                <div className="relative">
                  <input
                    id="calc-workdays"
                    type="number"
                    min="0"
                    max="31"
                    value={workDaysInput}
                    onChange={(e) => setWorkDaysInput(e.target.value)}
                    className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(workDaysInput) && <FilledCheckBadge />}
                </div>
              </div>

              <div className="flex flex-col justify-end">
                <div className="flex items-center gap-1.5 mb-1">
                  <label
                    htmlFor="calc-absentdays"
                    className="text-xs font-bold text-[var(--text-secondary)] leading-snug"
                  >
                    {t('calculator.absentDaysLabel')}
                  </label>
                  <InfoHintButton
                    title={t('calculator.absentRuleInfoTitle')}
                    body={t('calculator.absentRuleInfoBody')}
                    ariaLabel={t('calculator.absentRuleInfoTitle')}
                  />
                </div>
                <div className="relative">
                  <input
                    id="calc-absentdays"
                    type="number"
                    min="0"
                    max="31"
                    value={absentDaysInput}
                    onChange={(e) => setAbsentDaysInput(e.target.value)}
                    className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(absentDaysInput) && <FilledCheckBadge />}
                </div>
              </div>

              <div className="flex flex-col justify-end">
                <label
                  htmlFor="calc-monthly-ot"
                  className="block text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                >
                  {t('calculator.totalMonthlyOtLabel')}
                </label>
                <div className="relative">
                  <input
                    id="calc-monthly-ot"
                    type="number"
                    min="0"
                    step="0.5"
                    value={monthlyOtInput}
                    onChange={(e) => setMonthlyOtInput(e.target.value)}
                    className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(monthlyOtInput) && <FilledCheckBadge />}
                </div>
              </div>

              <div className="flex flex-col justify-end">
                <div className="flex items-center gap-1.5 mb-1">
                  <label
                    htmlFor="calc-friday-days"
                    className="text-xs font-bold text-[var(--text-secondary)] leading-snug"
                  >
                    {t('calculator.fridayDaysLabel')}
                  </label>
                  <InfoHintButton
                    title={t('calculator.fridayInfoTitle')}
                    body={t('calculator.fridayInfoBody')}
                    ariaLabel={t('calculator.fridayInfoTitle')}
                  />
                </div>
                <div className="relative">
                  <input
                    id="calc-friday-days"
                    type="number"
                    min="0"
                    max="10"
                    value={fridayDaysInput}
                    onChange={(e) => setFridayDaysInput(e.target.value)}
                    className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(fridayDaysInput) && <FilledCheckBadge />}
                </div>
              </div>

              <div className="flex flex-col justify-end">
                <label
                  htmlFor="calc-snack-count"
                  className="block text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                >
                  {t('calculator.snackCountLabel', {
                    rate: formatCurrencyBDT(snackRate, language),
                  })}
                </label>
                <div className="relative">
                  <input
                    id="calc-snack-count"
                    type="number"
                    min="0"
                    max="31"
                    value={snackCountInput}
                    onChange={(e) => setSnackCountInput(e.target.value)}
                    className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(snackCountInput) && <FilledCheckBadge />}
                </div>
              </div>

              <div className="flex flex-col justify-end">
                <label
                  htmlFor="calc-night-count"
                  className="block text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                >
                  {t('calculator.nightCountLabel', {
                    rate: formatCurrencyBDT(nightRate, language),
                  })}
                </label>
                <div className="relative">
                  <input
                    id="calc-night-count"
                    type="number"
                    min="0"
                    max="31"
                    value={nightCountInput}
                    onChange={(e) => setNightCountInput(e.target.value)}
                    className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(nightCountInput) && <FilledCheckBadge />}
                </div>
              </div>

              <div className="flex flex-col justify-end">
                <label
                  htmlFor="calc-extra-bonus"
                  className="block text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                >
                  {t('calculator.extraBonusLabel')}
                </label>
                <div className="relative">
                  <input
                    id="calc-extra-bonus"
                    type="number"
                    min="0"
                    value={extraBonusInput}
                    onChange={(e) => setExtraBonusInput(e.target.value)}
                    className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(extraBonusInput) && <FilledCheckBadge />}
                </div>
              </div>

              <div className="flex flex-col justify-end">
                <label
                  htmlFor="calc-advance"
                  className="block text-xs font-bold text-[var(--text-secondary)] mb-1 leading-snug"
                >
                  {t('calculator.advanceLabel')}
                </label>
                <div className="relative">
                  <input
                    id="calc-advance"
                    type="number"
                    min="0"
                    value={advanceInput}
                    onChange={(e) => setAdvanceInput(e.target.value)}
                    className={`app-input pr-9 font-bold tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                  />
                  {hasFilledValue(advanceInput) && <FilledCheckBadge />}
                </div>
              </div>

              {profileFestivalBonus > 0 && (
                <button
                  type="button"
                  aria-pressed={includeFestivalBonus}
                  onClick={() => setIncludeFestivalBonus((prev) => !prev)}
                  className={`btn-md col-span-2 rounded-control border px-3.5 py-2 flex items-center justify-between gap-2 transition-colors active:scale-[0.99] ${
                    includeFestivalBonus
                      ? 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Gift
                      className={`w-4 h-4 shrink-0 ${
                        includeFestivalBonus
                          ? 'text-[#C85A00] dark:text-[#FFA754]'
                          : 'text-[var(--text-muted)]'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="truncate tabular-nums">
                      {t('calculator.includeFestivalBonusToggle', {
                        amount: formatCurrencyBDT(profileFestivalBonus, language, 0),
                      })}
                    </span>
                  </span>
                  <span
                    className={`h-5 w-5 rounded-full flex items-center justify-center shrink-0 transition-[transform,opacity,background-color,color,border-color] ${
                      includeFestivalBonus
                        ? 'bg-[#FF8A24] text-[#0C0E12]'
                        : 'border-[1.5px] border-[var(--border-strong)] bg-[var(--bg-surface-2)]/50'
                    }`}
                    aria-hidden="true"
                  >
                    {includeFestivalBonus && <Check className="w-3 h-3 stroke-[3]" />}
                  </span>
                </button>
              )}

              {!monthlyPreview.valid && monthlyValidationMessages.length > 0 && (
                <div
                  role="alert"
                  className="col-span-2 rounded-card border border-[#FF5C5C]/45 bg-[#FF5C5C]/12 px-3.5 py-2.5 text-xs text-[#C62828] dark:text-[#FF8F8F] flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="space-y-0.5">
                    {monthlyValidationMessages.map((msg, idx) => (
                      <p key={idx} className="font-bold leading-snug">
                        {msg}
                      </p>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Right: Live Result Hero Card */}
        <section className="lg:col-span-5 rounded-card glossy-hero text-white p-5 space-y-4">
          {mode === 'daily' ? (
            <>
              <div className="relative z-10">
                <p className="text-xs font-semibold text-[#B8FF35]">
                  {t('calculator.dailyResultTitle')}
                </p>
                <p className="mt-1.5 text-3xl font-bold text-white tabular-nums">
                  {formatCurrencyBDT(dailySummary.totalExtra, language, 2)}
                </p>
                <p className="mt-0.5 text-xs font-medium text-white/70">
                  {t('calculator.dailyTotalLabel')}
                </p>
              </div>

              <div className="relative z-10 space-y-2 border-t border-white/15 pt-3 text-xs sm:text-[13px] tabular-nums">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-white/75">{t('calculator.dailyOtEarned')}</span>
                  <span className="font-bold text-[#B8FF35]">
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

              {!dailyValidation.valid && dailyValidationMessages.length > 0 && (
                <div
                  role="alert"
                  className="relative z-10 rounded-card border border-[#FF5C5C]/45 bg-[#FF5C5C]/20 px-3.5 py-2.5 text-xs text-[#FFD1D1] flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="space-y-0.5">
                    {dailyValidationMessages.map((msg, idx) => (
                      <p key={idx} className="font-bold leading-snug">
                        {msg}
                      </p>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={savingToday || !dailyValidation.valid}
                onClick={handleSaveToday}
                className="btn-md relative z-10 w-full liquid-neon-btn px-4 py-3 flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{t('calculator.saveTodayBtn')}</span>
              </button>
            </>
          ) : (
            <>
              <div className="relative z-10">
                <p className="text-xs font-semibold text-[#B8FF35]">
                  {t('calculator.monthlyResultTitle')}
                </p>
                {monthlyPreview.valid && monthlyPreview.summary ? (
                  <>
                    <p className="mt-1.5 text-3xl font-bold text-white tabular-nums">
                      {formatCurrencyBDT(monthlyPreview.summary.netSalary, language, 0)}
                    </p>
                    <p className="mt-1 text-[11px] font-medium text-white/75 leading-relaxed">
                      {t('salary.attendanceBonusRule', {
                        present: formatNumberLocalized(monthlyPreview.summary.presentDays, language),
                        absent: formatNumberLocalized(monthlyPreview.summary.absentDays, language),
                      })}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="mt-1.5 text-3xl font-bold text-white/60 tabular-nums">—</p>
                    <p className="mt-1 text-[11px] font-semibold text-[#FF9B9B] leading-relaxed">
                      {monthlyValidationMessages[0] ?? t('calculator.validation.invalidNumber')}
                    </p>
                  </>
                )}
              </div>

              {monthlyPreview.valid && monthlyPreview.summary && (
                <div className="relative z-10 space-y-2 border-t border-white/15 pt-3 text-xs sm:text-[13px] tabular-nums">
                  <p className="text-[11px] font-medium text-white/65 leading-snug">
                    {t('calculator.hypotheticalEstimateBadge')}
                  </p>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-white/75">{t('calculator.monthlyGrossBase')}</span>
                    <span className="font-bold text-white">
                      {formatCurrencyBDT(
                        monthlyPreview.calculation?.baseSalary ?? numericGrossSalary,
                        language
                      )}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-white/75">{t('calculator.monthlyOtPay')}</span>
                    <span className="font-bold text-[#B8FF35]">
                      {formatCurrencyBDT(monthlyPreview.summary.otPay, language, 0)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-white/75">{t('calculator.monthlySnackNightLine')}</span>
                    <span className="font-bold text-white">
                      {formatCurrencyBDT(monthlyPreview.summary.snackNightPay, language, 0)}
                    </span>
                  </div>
                  {monthlyPreview.summary.holidayDutyPay > 0 && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-white/75">{t('salary.holidayDutyPay')}</span>
                      <span className="font-bold text-[#38BDF8]">
                        {formatCurrencyBDT(monthlyPreview.summary.holidayDutyPay, language, 0)}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-white/75">{t('calculator.monthlyAttendanceBonus')}</span>
                    <span className="font-bold text-[#B8FF35]">
                      {formatCurrencyBDT(monthlyPreview.summary.attendanceBonus, language)}
                    </span>
                  </div>
                  {monthlyPreview.summary.extraBonus > 0 && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-white/75">{t('calculator.extraBonusLabel')}</span>
                      <span className="font-bold text-[#FFA754]">
                        {formatCurrencyBDT(monthlyPreview.summary.extraBonus, language)}
                      </span>
                    </div>
                  )}
                  {monthlyPreview.summary.festivalBonus > 0 && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-white/75">{t('salary.festivalBonus')}</span>
                      <span className="font-bold text-[#FFA754]">
                        {formatCurrencyBDT(monthlyPreview.summary.festivalBonus, language)}
                      </span>
                    </div>
                  )}
                  {monthlyPreview.summary.totalDeductions > 0 && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-white/75">{t('calculator.monthlyDeductions')}</span>
                      <span className="font-bold text-[#FF7B7B]">
                        -{formatCurrencyBDT(monthlyPreview.summary.totalDeductions, language, 0)}
                      </span>
                    </div>
                  )}
                </div>
              )}

              <Link
                to="/payslip"
                className="btn-md relative z-10 w-full liquid-neon-btn px-4 py-3 flex items-center justify-center gap-2"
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
        className="btn-lg w-full rounded-control glossy-card px-4 py-3 flex items-center justify-between gap-3 hover:border-[var(--border-strong)] active:scale-[0.99] transition-[transform,opacity,background-color,color,border-color]"
      >
        <span className="flex items-center gap-3 min-w-0">
          <span className="h-9 w-9 rounded-chip bg-[#0C0E12] text-[#B8FF35] flex items-center justify-center shrink-0">
            <Scale className="w-4 h-4" aria-hidden="true" />
          </span>
          <span className="text-[13px] sm:text-sm font-bold text-[var(--text-primary)] truncate">
            {t('settlement.openFromCalcBtn')}
          </span>
        </span>
        <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
      </Link>
    </div>
  );
};
