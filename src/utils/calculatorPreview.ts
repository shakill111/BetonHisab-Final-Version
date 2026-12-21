import type {
  AttendanceRecord,
  OvertimeRecord,
  WageGrade,
  WageScheduleId,
  WorkerProfile,
  WorkplaceSettingsVersion,
} from '../types/rmg';
import {
  MAX_DAILY_OT_HOURS,
  getDaysInCalendarMonth,
  roundCurrency,
} from './salaryCore';
import { calculateMonthSalary, type CalculatedMonthSalary } from './salaryEngine';

export type MonthlyPreviewValidationError =
  | 'invalid_month'
  | 'invalid_number'
  | 'negative_value'
  | 'non_integer_days'
  | 'friday_exceeds_present'
  | 'days_exceed_calendar_month'
  | 'snack_exceeds_month_days'
  | 'night_exceeds_month_days'
  | 'ot_exceeds_month_capacity'
  | 'invalid_basic_wage'
  | 'invalid_custom_ot_rate'
  | 'invalid_daily_ot_hours';

export interface DailyCalculatorValidationResult {
  valid: boolean;
  errors: MonthlyPreviewValidationError[];
  basicWage: number;
  dailyOtHours: number;
  customOtRate: number | null;
}

export interface MonthlyPreviewInput {
  /** Target preview month (`YYYY-MM`). Defaults to `'2026-01'` when omitted. */
  previewMonthYear?: string;
  presentDaysInput: string | number;
  absentDaysInput: string | number;
  fridayDaysInput: string | number;
  monthlyOtInput: string | number;
  snackCountInput: string | number;
  nightCountInput: string | number;
  extraBonusInput: string | number;
  advanceInput: string | number;
  includeFestivalBonus: boolean;
  profile: WorkerProfile;
  grade: WageGrade;
  basicWage: number;
  grossSalary: number;
  dearnessAllowance: number;
  customOtRate?: number | null;
  snackRate: number;
  nightRate: number;
  festivalBonus: number;
  wageScheduleId?: WageScheduleId;
  workplaceSettingsVersions?: WorkplaceSettingsVersion[];
  weeklyOffDay?: number;
  /** Optional raw strings so UI can detect invalid/negative basic wage or custom OT rate explicitly. */
  basicWageInput?: string | number;
  useCustomOtRate?: boolean;
  customOtInput?: string | number;
}

export interface MonthlyPreviewResult {
  valid: boolean;
  errors: MonthlyPreviewValidationError[];
  previewMonthYear: string;
  calendarDaysInMonth: number;
  /** Strictly null when input is invalid so UI never renders a misleading salary estimate. */
  calculation: CalculatedMonthSalary | null;
  summary: {
    presentDays: number;
    absentDays: number;
    otHours: number;
    otPay: number;
    snackNightPay: number;
    holidayDutyPay: number;
    totalAllowances: number;
    attendanceBonus: number;
    extraBonus: number;
    festivalBonus: number;
    totalDeductions: number;
    netSalary: number;
  } | null;
}

const MONTH_YEAR_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

function parseStrictFiniteNumber(raw: string | number): { ok: boolean; value: number } {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? { ok: true, value: raw } : { ok: false, value: 0 };
  }
  const trimmed = raw.trim();
  if (trimmed === '') return { ok: true, value: 0 };
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(trimmed)) {
    return { ok: false, value: 0 };
  }
  const num = Number(trimmed);
  return Number.isFinite(num) ? { ok: true, value: num } : { ok: false, value: 0 };
}

/**
 * Validates Daily Calculator inputs strictly before computing or saving to Today's log.
 * Rejects NaN, Infinity, malformed strings, negative basic wage, invalid custom OT rate, or OT outside [0, 16].
 */
export function validateDailyCalculatorInput(input: {
  basicWageInput: string | number;
  dailyOtHoursInput: string | number;
  useCustomOtRate: boolean;
  customOtInput: string | number;
}): DailyCalculatorValidationResult {
  const errors: MonthlyPreviewValidationError[] = [];
  const addError = (code: MonthlyPreviewValidationError) => {
    if (!errors.includes(code)) errors.push(code);
  };

  const basicParsed = parseStrictFiniteNumber(input.basicWageInput);
  if (!basicParsed.ok || basicParsed.value < 0) {
    addError('invalid_basic_wage');
  }

  const otParsed = parseStrictFiniteNumber(input.dailyOtHoursInput);
  if (!otParsed.ok || otParsed.value < 0 || otParsed.value > MAX_DAILY_OT_HOURS) {
    addError('invalid_daily_ot_hours');
  }

  let customOtRate: number | null = null;
  if (input.useCustomOtRate) {
    const rawStr = typeof input.customOtInput === 'string' ? input.customOtInput.trim() : String(input.customOtInput);
    const customParsed = parseStrictFiniteNumber(input.customOtInput);
    if (!rawStr || !customParsed.ok || customParsed.value <= 0) {
      addError('invalid_custom_ot_rate');
    } else {
      customOtRate = customParsed.value;
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    basicWage: basicParsed.ok && basicParsed.value >= 0 ? basicParsed.value : 0,
    dailyOtHours:
      otParsed.ok && otParsed.value >= 0 && otParsed.value <= MAX_DAILY_OT_HOURS
        ? otParsed.value
        : 0,
    customOtRate,
  };
}

/**
 * Validates Monthly Calculator inputs strictly against the exact calendar days of `previewMonthYear`
 * and delegates 100% of salary computation to the authoritative `calculateMonthSalary()` engine
 * using strictly valid ISO `YYYY-MM-DD` dates.
 */
export function validateAndBuildMonthlyPreview(
  input: MonthlyPreviewInput
): MonthlyPreviewResult {
  const monthStr = (input.previewMonthYear ?? '2026-01').trim();
  const match = MONTH_YEAR_RE.exec(monthStr);
  if (!match) {
    return {
      valid: false,
      errors: ['invalid_month'],
      previewMonthYear: monthStr,
      calendarDaysInMonth: 0,
      calculation: null,
      summary: null,
    };
  }

  const previewYear = Number(match[1]);
  const previewMonth = Number(match[2]);
  const calendarDaysInMonth = getDaysInCalendarMonth(previewMonth, previewYear);

  const errors: MonthlyPreviewValidationError[] = [];
  const addError = (code: MonthlyPreviewValidationError) => {
    if (!errors.includes(code)) errors.push(code);
  };

  const pDays = parseStrictFiniteNumber(input.presentDaysInput);
  const aDays = parseStrictFiniteNumber(input.absentDaysInput);
  const fDays = parseStrictFiniteNumber(input.fridayDaysInput);
  const otHrs = parseStrictFiniteNumber(input.monthlyOtInput);
  const sCount = parseStrictFiniteNumber(input.snackCountInput);
  const nCount = parseStrictFiniteNumber(input.nightCountInput);
  const eBonus = parseStrictFiniteNumber(input.extraBonusInput);
  const adv = parseStrictFiniteNumber(input.advanceInput);

  const allParsed = [pDays, aDays, fDays, otHrs, sCount, nCount, eBonus, adv];
  if (allParsed.some((p) => !p.ok)) {
    addError('invalid_number');
  }
  if (allParsed.some((p) => p.ok && p.value < 0)) {
    addError('negative_value');
  }

  if (input.basicWageInput !== undefined) {
    const bParsed = parseStrictFiniteNumber(input.basicWageInput);
    if (!bParsed.ok || bParsed.value < 0) {
      addError('invalid_basic_wage');
    }
  } else if (!Number.isFinite(input.basicWage) || input.basicWage < 0) {
    addError('invalid_basic_wage');
  }

  if (input.useCustomOtRate) {
    if (input.customOtInput !== undefined) {
      const rawCustom =
        typeof input.customOtInput === 'string'
          ? input.customOtInput.trim()
          : String(input.customOtInput);
      const cParsed = parseStrictFiniteNumber(input.customOtInput);
      if (!rawCustom || !cParsed.ok || cParsed.value <= 0) {
        addError('invalid_custom_ot_rate');
      }
    } else if (
      typeof input.customOtRate !== 'number' ||
      !Number.isFinite(input.customOtRate) ||
      input.customOtRate <= 0
    ) {
      addError('invalid_custom_ot_rate');
    }
  }

  const intFields = [pDays, aDays, fDays, sCount, nCount];
  if (intFields.some((p) => p.ok && p.value >= 0 && !Number.isInteger(p.value))) {
    addError('non_integer_days');
  }

  const presentDays = pDays.ok ? pDays.value : 0;
  const absentDays = aDays.ok ? aDays.value : 0;
  const fridayDays = fDays.ok ? fDays.value : 0;
  const totalOtHours = otHrs.ok ? otHrs.value : 0;
  const snackCount = sCount.ok ? sCount.value : 0;
  const nightCount = nCount.ok ? nCount.value : 0;
  const extraBonus = eBonus.ok ? eBonus.value : 0;
  const advanceDeduction = adv.ok ? adv.value : 0;

  if (errors.length === 0) {
    if (fridayDays > presentDays) {
      addError('friday_exceeds_present');
    }
    if (presentDays + absentDays > calendarDaysInMonth) {
      addError('days_exceed_calendar_month');
    }
    if (snackCount > calendarDaysInMonth) {
      addError('snack_exceeds_month_days');
    }
    if (nightCount > calendarDaysInMonth) {
      addError('night_exceeds_month_days');
    }
    const maxMonthlyOt = calendarDaysInMonth * MAX_DAILY_OT_HOURS;
    if (totalOtHours > maxMonthlyOt) {
      addError('ot_exceeds_month_capacity');
    }
  }

  if (errors.length > 0) {
    return {
      valid: false,
      errors,
      previewMonthYear: monthStr,
      calendarDaysInMonth,
      calculation: null,
      summary: null,
    };
  }

  const previewUserId = 'calc-preview';
  const previewGrade: WageGrade = {
    ...input.grade,
    basic_wage: Math.max(0, Number.isFinite(input.basicWage) ? input.basicWage : 0),
  };
  const previewProfile: WorkerProfile = {
    ...input.profile,
    id: previewUserId,
    base_salary: Math.max(0, Number.isFinite(input.grossSalary) ? input.grossSalary : 0),
    dearness_allowance: Math.max(
      0,
      Number.isFinite(input.dearnessAllowance) ? input.dearnessAllowance : 0
    ),
    custom_ot_rate:
      typeof input.customOtRate === 'number' &&
      Number.isFinite(input.customOtRate) &&
      input.customOtRate > 0
        ? input.customOtRate
        : null,
    snack_bill_rate: Math.max(0, Number.isFinite(input.snackRate) ? input.snackRate : 0),
    night_bill_rate: Math.max(0, Number.isFinite(input.nightRate) ? input.nightRate : 0),
    attendance_bonus: Math.max(0, Number(input.profile.attendance_bonus) || 0),
    target_bonus: extraBonus,
    festival_bonus: Math.max(0, Number.isFinite(input.festivalBonus) ? input.festivalBonus : 0),
  };

  const makeValidIso = (day: number) => `${monthStr}-${String(day).padStart(2, '0')}`;

  // Build strictly valid ISO-dated synthetic attendance records within [1 .. calendarDaysInMonth]
  const previewAttendance: AttendanceRecord[] = [];
  let dayCursor = 1;
  const regularCount = presentDays - fridayDays;
  for (let i = 0; i < regularCount; i += 1, dayCursor += 1) {
    previewAttendance.push({
      id: `p-att-${dayCursor}`,
      user_id: previewUserId,
      date: makeValidIso(dayCursor),
      status: 'present',
      note: '',
      is_holiday_adjustment: false,
    });
  }
  for (let i = 0; i < fridayDays; i += 1, dayCursor += 1) {
    previewAttendance.push({
      id: `p-fri-${dayCursor}`,
      user_id: previewUserId,
      date: makeValidIso(dayCursor),
      status: 'friday_duty',
      note: '',
      is_holiday_adjustment: false,
    });
  }
  for (let i = 0; i < absentDays; i += 1, dayCursor += 1) {
    previewAttendance.push({
      id: `p-abs-${dayCursor}`,
      user_id: previewUserId,
      date: makeValidIso(dayCursor),
      status: 'absent',
      note: '',
      is_holiday_adjustment: false,
    });
  }

  // Split monthly OT > 16h across valid calendar ISO dates [1 .. calendarDaysInMonth]
  const previewOvertime: OvertimeRecord[] = [];
  let remainingOt = totalOtHours;
  let remainingSnack = snackCount;
  let remainingNight = nightCount;
  const otSlots = Math.max(
    Math.ceil(remainingOt / MAX_DAILY_OT_HOURS),
    remainingSnack,
    remainingNight
  );

  for (let i = 0; i < otSlots; i += 1) {
    const chunkHrs = Math.min(MAX_DAILY_OT_HOURS, Math.max(0, remainingOt));
    remainingOt = roundCurrency(Math.max(0, remainingOt - chunkHrs));
    const hasSnack = remainingSnack > 0;
    const hasNight = remainingNight > 0;
    if (hasSnack) remainingSnack -= 1;
    if (hasNight) remainingNight -= 1;
    previewOvertime.push({
      id: `p-ot-${i + 1}`,
      user_id: previewUserId,
      date: makeValidIso(i + 1),
      hours: chunkHrs,
      snack_bill: hasSnack,
      night_bill: hasNight,
      calculated_amount: 0,
    });
  }

  const calc = calculateMonthSalary(previewUserId, previewMonth, previewYear, {
    profile: previewProfile,
    grade: previewGrade,
    wageScheduleId: input.wageScheduleId,
    attendance: previewAttendance,
    overtime: previewOvertime,
    weeklyOffDay: input.weeklyOffDay,
    workplaceSettingsVersions: input.workplaceSettingsVersions,
    manualTargetBonus: extraBonus,
    targetBonusEligible: extraBonus > 0 ? true : undefined,
    advanceDeduction,
    otherDeduction: 0,
    includeFestivalBonus: input.includeFestivalBonus,
    otCalculationMode: 'live',
  });

  return {
    valid: true,
    errors: [],
    previewMonthYear: monthStr,
    calendarDaysInMonth,
    calculation: calc,
    summary: {
      presentDays: calc.presentDays,
      absentDays: calc.absentDays,
      otHours: calc.otHours,
      otPay: calc.otAmount,
      snackNightPay: calc.snackAndNightAllowances,
      holidayDutyPay: calc.holidayDutyBonus,
      totalAllowances: calc.allowances,
      attendanceBonus: calc.attendanceBonus,
      extraBonus: calc.targetBonus,
      festivalBonus: calc.festivalBonus,
      totalDeductions: calc.deductions,
      netSalary: calc.netPay,
    },
  };
}
