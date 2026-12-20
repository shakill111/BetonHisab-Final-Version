import type {
  AttendanceRecord,
  EstablishmentType,
  HolidayEvent,
  LanguagePref,
  LeaveBalanceAdjustment,
  LeaveCategoryRule,
  LeaveRequest,
  OvertimeRecord,
  PaySlip,
  WageGrade,
  WorkerAgeClassification,
  WorkerProfile,
  WorkplaceSettingsVersion,
} from '../types/rmg';
import {
  DEFAULT_ATTENDANCE_BONUS_MIN_PRESENT_DAYS,
  DEFAULT_NIGHT_BILL_BDT,
  DEFAULT_SNACK_BILL_BDT,
  type AttendanceBonusEligibilityStatus,
  type MonthlyPaySlipConflictDetail,
  type OtBreakdownWarning,
  type TargetBonusEligibilityStatus,
  calculateGrossFromGrade,
  calculateHolidayDutyBonus,
  deduplicateAttendanceByDate,
  deduplicateOvertimeByDate,
  evaluateAttendanceBonus,
  evaluateTargetBonus,
  matchesScopedUser,
  reconcileMonthlyPaySlips,
  resolveAttendanceBonusMinPresentDays,
  resolveEffectiveHourlyOtRate,
  resolveOvertimeEntryBreakdown,
  roundCurrency,
  toNonNegativeFinite,
} from './salaryCore';
import {
  calculateServiceTenure,
  compareIsoDates,
  countInclusiveDays,
  formatCurrencyBDT,
  formatDateLocalized,
  formatNumberLocalized,
  formatServiceTenure,
  getDaysInMonth,
  parseIsoDateParts,
  type ServiceTenure,
} from './dateHelpers';
import {
  isExtraWageHolidayDutyRecord,
  isGeneralDutyRecord,
  isOvertimeOnlyDutyRecord,
} from './fridayDutyEngine';
import {
  type FestivalHolidayWarningCode,
  type FestivalSec119WageBasisInput,
  evaluateFestivalHolidayDutyMonth,
} from './festivalHolidayEngine';
import {
  ACTIVE_LEAVE_STATUSES,
  DEFAULT_WEEKLY_OFF_DAY,
  buildEarnedLeaveWorkedDateWeights,
  calculateAuthoritativeEarnedLeave,
  classifyWorkerAgeForDate,
  getEligibleWorkedDatesForEarnedLeave,
  getRelevantEarnedLeaveTransitionDates,
  isConfiguredWeeklyOffDate,
  reconcileEarnedLeaveWorkedSources,
  reconcileLeaveDaysByDate,
  resolveSection117EarnedLeaveRule,
  type AuthoritativeEarnedLeaveResult,
  type DuplicateMonthConflictDetail,
  type EarnedLeaveCalculationStatus,
  type EarnedLeaveWorkedDaysSource,
  type MixedOverlapMonthDetail,
  type Section117RuleResolution,
  type SegmentedEarnedLeaveSegment,
} from './leaveHolidayEngine';
import {
  resolveAllowanceRatesForDate,
  resolveWeeklyOffDayForDate,
} from './workplaceSettingsResolver';
import { maskCardValue, type HiddenSettlementFields } from './settlementCardExport';

export type SeparationReason = 'resignation' | 'retrenchment' | 'termination' | 'retirement';
export type GratuityPolicy = 'statutory' | 'gratuity_auto' | 'gratuity_30' | 'gratuity_45';
export type EarnedLeaveDivisor = 18 | 14;
export type EarnedLeaveMaxCap = 40 | 60;
export type WorkerCategory =
  | 'permanent_monthly'
  | 'permanent_other'
  | 'temporary_monthly'
  | 'temporary_other'
  | 'temporary';
export type SettlementWageBase = 'basic_da' | 'gross';
export type EarnedLeaveSourceMode = 'hybrid' | 'tenure' | 'logs';

export function isTemporaryWorkerCategory(category: WorkerCategory): boolean {
  return (
    category === 'temporary' ||
    category === 'temporary_monthly' ||
    category === 'temporary_other'
  );
}

export const FACTORY_EARNED_LEAVE_CAP_DAYS = 40; // BLA Sec. 117(5)(a) factory adult worker ceiling
export const EXTENDED_EARNED_LEAVE_CAP_DAYS = 60; // BLA Sec. 117(5)(b) / commercial / refused-leave cap
export const MAX_EARNED_LEAVE_ACCUMULATION_DAYS = EXTENDED_EARNED_LEAVE_CAP_DAYS; // backward-compatible alias

export function getDefaultEarnedLeaveDivisor(): EarnedLeaveDivisor {
  return 18; // BLA Sec. 117(1)(a) adult factory baseline (Sec. 117(2)(a) 1:14 applies to adolescents)
}

export function getDefaultEarnedLeaveCap(): EarnedLeaveMaxCap {
  return FACTORY_EARNED_LEAVE_CAP_DAYS; // Sec. 117(5)(a) factory adult statutory ceiling
}

export const SETTLEMENT_PREFS_VERSION = 2;
export type SettlementPrefSource = 'default' | 'explicit' | 'legacy_unconfirmed';

export interface PersistedSettlementPrefs {
  prefsVersion?: number;
  workerCategory?: WorkerCategory;
  gratuityPolicy?: GratuityPolicy;
  noticePayWageBase?: SettlementWageBase;
  leaveEncashmentWageBase?: SettlementWageBase;
  leaveDivisor?: EarnedLeaveDivisor;
  leaveDivisorSource?: SettlementPrefSource;
  leaveMaxCap?: EarnedLeaveMaxCap;
  leaveMaxCapSource?: SettlementPrefSource;
}

export interface ResolvedSettlementPrefsState {
  prefs: PersistedSettlementPrefs;
  leaveDivisor: EarnedLeaveDivisor;
  leaveDivisorSource: SettlementPrefSource;
  leaveMaxCap: EarnedLeaveMaxCap;
  leaveMaxCapSource: SettlementPrefSource;
  needsLegacyDivisorConfirmation: boolean;
  needsLegacyCapConfirmation: boolean;
}

function normalizeValidDivisor(value: unknown): EarnedLeaveDivisor | null {
  return value === 14 || value === 18 ? value : null;
}

function normalizeValidCap(value: unknown): EarnedLeaveMaxCap | null {
  return value === 40 || value === 60 ? value : null;
}

/**
 * Resolves persisted Final Settlement preferences with non-destructive v1 -> v2 provenance handling.
 * - Never deletes or overwrites legacy v1 values silently.
 * - Treats legacy v1 `leaveDivisor` without `prefsVersion: 2` as `legacy_unconfirmed`.
 * - Flags `needsLegacyDivisorConfirmation` when a legacy v1 value is 14 (ambiguous auto-saved old default vs explicit).
 * - Flags `needsLegacyCapConfirmation` when a legacy v1 cap differs from the current Leave Policy cap.
 */
export function resolveSettlementPrefs(params: {
  rawPrefs: Record<string, unknown> | null | undefined;
  policyDivisor?: number | null;
  policyMaxCap?: number | null;
}): ResolvedSettlementPrefsState {
  const defaultDivisor: EarnedLeaveDivisor =
    params.policyDivisor === 14 || params.policyDivisor === 18
      ? params.policyDivisor
      : getDefaultEarnedLeaveDivisor();
  const defaultCap: EarnedLeaveMaxCap =
    params.policyMaxCap === 40 || params.policyMaxCap === 60
      ? params.policyMaxCap
      : getDefaultEarnedLeaveCap();

  const parsed = params.rawPrefs ?? {};
  const prefs: PersistedSettlementPrefs = {};
  const isV2 = parsed.prefsVersion === SETTLEMENT_PREFS_VERSION;
  if (isV2) {
    prefs.prefsVersion = SETTLEMENT_PREFS_VERSION;
  }

  if (
    parsed.workerCategory === 'permanent_monthly' ||
    parsed.workerCategory === 'permanent_other' ||
    parsed.workerCategory === 'temporary_monthly' ||
    parsed.workerCategory === 'temporary_other'
  ) {
    prefs.workerCategory = parsed.workerCategory;
  } else if (parsed.workerCategory === 'temporary') {
    prefs.workerCategory = 'temporary_monthly';
  }
  if (
    parsed.gratuityPolicy === 'statutory' ||
    parsed.gratuityPolicy === 'gratuity_auto' ||
    parsed.gratuityPolicy === 'gratuity_30' ||
    parsed.gratuityPolicy === 'gratuity_45'
  ) {
    prefs.gratuityPolicy = parsed.gratuityPolicy;
  }
  if (parsed.noticePayWageBase === 'basic_da' || parsed.noticePayWageBase === 'gross') {
    prefs.noticePayWageBase = parsed.noticePayWageBase;
  }
  if (
    parsed.leaveEncashmentWageBase === 'basic_da' ||
    parsed.leaveEncashmentWageBase === 'gross'
  ) {
    prefs.leaveEncashmentWageBase = parsed.leaveEncashmentWageBase;
  }

  const parsedDiv = normalizeValidDivisor(parsed.leaveDivisor);
  const parsedDivSrc =
    parsed.leaveDivisorSource === 'default' ||
    parsed.leaveDivisorSource === 'explicit' ||
    parsed.leaveDivisorSource === 'legacy_unconfirmed'
      ? parsed.leaveDivisorSource
      : null;

  let leaveDivisor: EarnedLeaveDivisor = defaultDivisor;
  let leaveDivisorSource: SettlementPrefSource = 'default';

  if (parsedDiv !== null) {
    if (isV2 && parsedDivSrc === 'explicit') {
      leaveDivisor = parsedDiv;
      leaveDivisorSource = 'explicit';
      prefs.leaveDivisor = parsedDiv;
      prefs.leaveDivisorSource = 'explicit';
    } else if (isV2 && parsedDivSrc === 'legacy_unconfirmed') {
      leaveDivisor = parsedDiv;
      leaveDivisorSource = 'legacy_unconfirmed';
      prefs.leaveDivisor = parsedDiv;
      prefs.leaveDivisorSource = 'legacy_unconfirmed';
    } else if (!isV2) {
      // Legacy v1 value lacks provenance: preserve it without assuming explicit intent
      leaveDivisor = parsedDiv;
      leaveDivisorSource = 'legacy_unconfirmed';
      prefs.leaveDivisor = parsedDiv;
      prefs.leaveDivisorSource = 'legacy_unconfirmed';
    }
  }

  const parsedCap = normalizeValidCap(parsed.leaveMaxCap);
  const parsedCapSrc =
    parsed.leaveMaxCapSource === 'default' ||
    parsed.leaveMaxCapSource === 'explicit' ||
    parsed.leaveMaxCapSource === 'legacy_unconfirmed'
      ? parsed.leaveMaxCapSource
      : null;

  let leaveMaxCap: EarnedLeaveMaxCap = defaultCap;
  let leaveMaxCapSource: SettlementPrefSource = 'default';

  if (parsedCap !== null) {
    if (isV2 && parsedCapSrc === 'explicit') {
      leaveMaxCap = parsedCap;
      leaveMaxCapSource = 'explicit';
      prefs.leaveMaxCap = parsedCap;
      prefs.leaveMaxCapSource = 'explicit';
    } else if (isV2 && parsedCapSrc === 'legacy_unconfirmed') {
      leaveMaxCap = parsedCap;
      leaveMaxCapSource = 'legacy_unconfirmed';
      prefs.leaveMaxCap = parsedCap;
      prefs.leaveMaxCapSource = 'legacy_unconfirmed';
    } else if (!isV2) {
      leaveMaxCap = parsedCap;
      leaveMaxCapSource = 'legacy_unconfirmed';
      prefs.leaveMaxCap = parsedCap;
      prefs.leaveMaxCapSource = 'legacy_unconfirmed';
    }
  }

  const needsLegacyDivisorConfirmation =
    leaveDivisorSource === 'legacy_unconfirmed' && leaveDivisor === 14;
  const needsLegacyCapConfirmation =
    leaveMaxCapSource === 'legacy_unconfirmed' && leaveMaxCap !== defaultCap;

  return {
    prefs,
    leaveDivisor,
    leaveDivisorSource,
    leaveMaxCap,
    leaveMaxCapSource,
    needsLegacyDivisorConfirmation,
    needsLegacyCapConfirmation,
  };
}

export interface EarnedLeaveCalcParams {
  presentDays: number;
  takenAnnualLeaveDays?: number;
  divisor?: EarnedLeaveDivisor;
  maxCapDays?: number;
}

export interface EarnedLeaveCalcResult {
  presentDays: number;
  divisor: EarnedLeaveDivisor;
  grossEarnedDays: number;
  takenDays: number;
  uncappedRemainingDays: number;
  remainingDays: number;
  cappedAtLimit: boolean;
  maxCapDays: number;
}

/**
 * Calculates Earned (Annual) Leave days from present workdays under Bangladesh Labour Act Sec. 117:
 * - 2025/2026 Amended Factory rule: 1 day per 14 days worked
 * - Pre-2026 / Commercial establishment rule: 1 day per 18 days worked
 * - Statutory accumulation cap under Sec. 117(5): 40 days (Factory) or 60 days (Commercial / Refused Leave Sec. 117(7))
 */
export function calculateEarnedLeaveFromAttendance(
  params: EarnedLeaveCalcParams
): EarnedLeaveCalcResult {
  const safePresent = Math.max(
    0,
    Math.floor(Number.isFinite(params.presentDays) ? params.presentDays : 0)
  );
  const safeTaken = Math.max(
    0,
    Number.isFinite(params.takenAnnualLeaveDays ?? 0) ? (params.takenAnnualLeaveDays ?? 0) : 0
  );
  const divisor: EarnedLeaveDivisor = params.divisor === 14 ? 14 : 18;
  const maxCapDays = Math.max(1, params.maxCapDays ?? MAX_EARNED_LEAVE_ACCUMULATION_DAYS);

  const grossEarnedDays = Math.floor(safePresent / divisor);
  const uncappedRemainingDays = Math.max(0, roundCurrency(grossEarnedDays - safeTaken));
  const cappedAtLimit = uncappedRemainingDays > maxCapDays;
  const remainingDays = Math.min(maxCapDays, uncappedRemainingDays);

  return {
    presentDays: safePresent,
    divisor,
    grossEarnedDays,
    takenDays: safeTaken,
    uncappedRemainingDays,
    remainingDays,
    cappedAtLimit,
    maxCapDays,
  };
}

export function estimateWorkedDaysFromTenure(joinDate: string, separationDate: string): number {
  const tenure = calculateServiceTenure(joinDate, separationDate);
  if (!tenure.isValid) return 0;
  // Standard RMG 26 working days/month (312/year) excluding weekly Fridays
  const fromYearsAndMonths = tenure.years * 312 + tenure.months * 26;
  const fromRemainderDays = Math.min(26, Math.round((tenure.days * 26) / 30));
  return Math.max(0, fromYearsAndMonths + fromRemainderDays);
}

export type StatutoryEarnedLeaveEligibilityStatus =
  | 'eligible'
  | 'under_tenure'
  | 'unverified_join_date';

export interface StatutoryEarnedLeaveEligibility {
  status: StatutoryEarnedLeaveEligibilityStatus;
  isEligible: boolean;
  completedMonths: number;
  tenure: ServiceTenure;
}

/**
 * Pure reusable validator verifying BLA Sec. 117(1) statutory Earned Leave eligibility
 * strictly from actual joinDate and separationDate (never infers or fabricates a join date).
 */
export function resolveStatutoryEarnedLeaveEligibility(params: {
  joinDate: string;
  separationDate: string;
}): StatutoryEarnedLeaveEligibility {
  const hasValidDateInputs = Boolean(
    params.joinDate &&
      parseIsoDateParts(params.joinDate) &&
      params.separationDate &&
      parseIsoDateParts(params.separationDate)
  );
  const tenure = calculateServiceTenure(params.joinDate, params.separationDate);
  if (!hasValidDateInputs || !tenure.isValid) {
    return {
      status: 'unverified_join_date',
      isEligible: false,
      completedMonths: 0,
      tenure,
    };
  }
  const completedMonths = tenure.years * 12 + tenure.months;
  if (completedMonths < 12) {
    return {
      status: 'under_tenure',
      isEligible: false,
      completedMonths,
      tenure,
    };
  }
  return {
    status: 'eligible',
    isEligible: true,
    completedMonths,
    tenure,
  };
}

/**
 * Pure helper validating manual BDT currency inputs as finite, non-negative values.
 * Rejects negative, NaN, Infinity, -Infinity, and non-numeric values by returning 0.
 */
export function normalizeNonNegativeCurrency(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return roundCurrency(value);
}

export interface FinalSettlementInput {
  joinDate: string;
  separationDate: string;
  basicWage: number;
  dearnessAllowance?: number;
  grossSalary: number;
  hourlyOtRate: number;
  separationReason: SeparationReason;
  workerCategory?: WorkerCategory;
  noticeServedOrGiven: boolean;
  noticeServedDays?: number;
  noticePayWageBase?: SettlementWageBase;
  leaveEncashmentWageBase?: SettlementWageBase;
  gratuityPolicy: GratuityPolicy;
  unavailedEarnedLeaveDays: number;
  voluntaryCompanyLeaveBenefitAmount?: number;
  pendingWorkedDays: number;
  pendingOtHours: number;
  /** Optional authoritative recognized pure OT pay from reconcileAppDataForSettlement(). When provided, avoids recalculating stored/historical OT using the current hourly rate. */
  pendingOtAmount?: number;
  pendingAllowances?: number;
  uncertainOtDates?: string[];
  festivalBonusDue?: number;
  providentFundDue?: number;
  advanceDeduction?: number;
  otherDeduction?: number;
}

export interface FinalSettlementResult {
  isValidRange: boolean;
  tenure: ServiceTenure;
  statutoryCompletedYears: number;
  roundedUpBySixMonthRule: boolean;
  workerCategory: WorkerCategory;
  serviceBenefitEligible: boolean;
  serviceBenefitDaysPerYear: number;
  serviceBenefitAmount: number;
  dearnessAllowance: number;
  statutoryBasicBase: number;
  requiredNoticeDays: number;
  noticeServedDays: number;
  noticeShortfallDays: number;
  noticePayWageBase: SettlementWageBase;
  noticePayDays: number;
  noticePayAmount: number;
  resignationNoticeDeductionDays: number;
  resignationNoticeDeduction: number;
  statutoryEarnedLeaveEligibility: StatutoryEarnedLeaveEligibilityStatus;
  statutoryEarnedLeaveEligible: boolean;
  leaveEncashmentWageBase: SettlementWageBase;
  leaveEncashmentDays: number;
  leaveEncashmentAmount: number;
  voluntaryCompanyLeaveBenefitAmount: number;
  pendingWorkedDays: number;
  pendingWagesAmount: number;
  pendingOtHours: number;
  pendingOtAmount: number;
  pendingOtAmountSource: 'authoritative_resolved' | 'estimated_from_hours';
  pendingAllowances: number;
  uncertainOtDates: string[];
  festivalBonusDue: number;
  providentFundDue: number;
  advanceDeduction: number;
  otherDeduction: number;
  totalEarnings: number;
  totalDeductions: number;
  netSettlement: number;
  paymentDeadlineWorkingDays: number;
  wagesPaymentDeadlineWorkingDays: number;
  legalSectionRef: string;
}

const LEGAL_SECTIONS: Record<SeparationReason, string> = {
  resignation: 'BLA (2026) Sec. 27(4), 30, 117 & 123(2)',
  retrenchment: 'BLA Sec. 20, 30, 117 & 123(2)',
  termination: 'BLA Sec. 26, 30, 117 & 123(2)',
  retirement: 'BLA Sec. 28, 30, 117 & 123(2)',
};

export function resolveRequiredNoticeDays(
  reason: SeparationReason,
  workerCategory: WorkerCategory = 'permanent_monthly'
): number {
  if (reason === 'retirement') return 0;
  if (reason === 'resignation') {
    if (workerCategory === 'temporary_other') return 14;
    if (workerCategory === 'temporary_monthly' || workerCategory === 'temporary') return 30;
    return 60;
  }
  if (reason === 'retrenchment') {
    return isTemporaryWorkerCategory(workerCategory) ? 0 : 30;
  }
  // Employer termination (Sec. 26)
  if (workerCategory === 'temporary_other') return 14;
  if (workerCategory === 'temporary_monthly' || workerCategory === 'temporary') return 30;
  if (workerCategory === 'permanent_other') return 60;
  return 120;
}

/**
 * Computes separation compensation / gratuity days per completed year:
 * - Statutory 2025/2026 Amended Sec. 27(4) (Resignation, min 1 year):
 *   1–3 yrs = 7 days/yr; >3–9 yrs = 15 days/yr; 10+ yrs = 30 days/yr
 * - Statutory Sec. 20 / 26 / 28 (Retrenchment, Termination, Retirement, min 1 year):
 *   30 days/yr
 * - Gratuity Auto (Sec. 2(10), min 1 year):
 *   <10 yrs = 30 days/yr; 10+ yrs = 45 days/yr (whichever is higher than statutory)
 */
function resolveDaysPerYear(params: {
  reason: SeparationReason;
  policy: GratuityPolicy;
  completedYears: number;
}): number {
  const { reason, policy, completedYears } = params;

  const statutoryDays =
    reason === 'resignation'
      ? completedYears >= 10
        ? 30
        : completedYears > 3
          ? 15
          : 7
      : 30;

  if (policy === 'gratuity_auto') {
    const gratuityDays = completedYears >= 10 ? 45 : 30;
    return Math.max(statutoryDays, gratuityDays);
  }
  if (policy === 'gratuity_45') {
    return Math.max(statutoryDays, 45);
  }
  if (policy === 'gratuity_30') {
    return Math.max(statutoryDays, 30);
  }
  return statutoryDays;
}

export function calculateFinalSettlement(input: FinalSettlementInput): FinalSettlementResult {
  const safeBasic = Math.max(0, Number.isFinite(input.basicWage) ? input.basicWage : 0);
  const safeDearness = Math.max(
    0,
    Number.isFinite(input.dearnessAllowance ?? 0) ? (input.dearnessAllowance ?? 0) : 0
  );
  const statutoryBasicBase = roundCurrency(safeBasic + safeDearness);

  const safeGross = Math.max(0, Number.isFinite(input.grossSalary) ? input.grossSalary : 0);
  const safeOtRate = Math.max(0, Number.isFinite(input.hourlyOtRate) ? input.hourlyOtRate : 0);
  const elEligibility = resolveStatutoryEarnedLeaveEligibility({
    joinDate: input.joinDate,
    separationDate: input.separationDate,
  });
  const requestedLeaveDays = Math.max(
    0,
    Math.min(120, Number.isFinite(input.unavailedEarnedLeaveDays) ? input.unavailedEarnedLeaveDays : 0)
  );
  // BLA Sec. 117(1): Statutory Earned Leave encashment requires valid join date and 12+ completed months.
  const safeLeaveDays = elEligibility.isEligible ? requestedLeaveDays : 0;
  // Separate voluntary company/contractual benefit (user-entered BDT amount; never feeds into statutory EL days).
  const safeVoluntaryLeaveBenefit = normalizeNonNegativeCurrency(
    input.voluntaryCompanyLeaveBenefitAmount
  );
  const safeWorkedDays = Math.max(
    0,
    Math.min(365, Number.isFinite(input.pendingWorkedDays) ? input.pendingWorkedDays : 0)
  );
  const safeOtHours = Math.max(0, Number.isFinite(input.pendingOtHours) ? input.pendingOtHours : 0);
  const safeAllowances = Math.max(
    0,
    Number.isFinite(input.pendingAllowances ?? 0) ? (input.pendingAllowances ?? 0) : 0
  );
  const safeFestivalDue = Math.max(
    0,
    Number.isFinite(input.festivalBonusDue ?? 0) ? (input.festivalBonusDue ?? 0) : 0
  );
  const safeProvidentFund = Math.max(
    0,
    Number.isFinite(input.providentFundDue ?? 0) ? (input.providentFundDue ?? 0) : 0
  );
  const safeAdvance = Math.max(
    0,
    Number.isFinite(input.advanceDeduction ?? 0) ? (input.advanceDeduction ?? 0) : 0
  );
  const safeOtherDeduction = Math.max(
    0,
    Number.isFinite(input.otherDeduction ?? 0) ? (input.otherDeduction ?? 0) : 0
  );

  const workerCategory: WorkerCategory = input.workerCategory ?? 'permanent_monthly';
  const noticePayWageBase: SettlementWageBase =
    input.noticePayWageBase === 'gross' ? 'gross' : 'basic_da';
  const leaveEncashmentWageBase: SettlementWageBase =
    input.leaveEncashmentWageBase === 'basic_da' ? 'basic_da' : 'gross';

  const tenure = elEligibility.tenure;
  const isValidRange = tenure.isValid;

  // Under Bangladesh Labour Act (including 2025/2026 Amendments), 1+ year of permanent continuous service
  // triggers statutory exit benefit / gratuity.
  const serviceBenefitEligible =
    isValidRange && !isTemporaryWorkerCategory(workerCategory) && tenure.years >= 1;

  // Under BLA Sec. 2(65), once eligible, 6+ months in the final partial year counts as 1 full completed year.
  const roundedUpBySixMonthRule = serviceBenefitEligible && tenure.months >= 6;
  const statutoryCompletedYears = serviceBenefitEligible
    ? tenure.years + (roundedUpBySixMonthRule ? 1 : 0)
    : 0;

  const serviceBenefitDaysPerYear = serviceBenefitEligible
    ? resolveDaysPerYear({
        reason: input.separationReason,
        policy: input.gratuityPolicy,
        completedYears: statutoryCompletedYears,
      })
    : 0;

  const dailyBasic = statutoryBasicBase / 30;
  const dailyGross = safeGross / 30;

  const serviceBenefitAmount = serviceBenefitEligible
    ? roundCurrency(dailyBasic * serviceBenefitDaysPerYear * statutoryCompletedYears)
    : 0;

  const requiredNoticeDays = resolveRequiredNoticeDays(input.separationReason, workerCategory);
  const noticeServedDays = input.noticeServedOrGiven
    ? requiredNoticeDays
    : Math.max(
        0,
        Math.min(
          requiredNoticeDays,
          Math.round(Number.isFinite(input.noticeServedDays ?? 0) ? (input.noticeServedDays ?? 0) : 0)
        )
      );
  const noticeShortfallDays = Math.max(0, requiredNoticeDays - noticeServedDays);

  let noticePayDays = 0;
  let noticePayAmount = 0;
  let resignationNoticeDeductionDays = 0;
  let resignationNoticeDeduction = 0;

  if (isValidRange && noticeShortfallDays > 0) {
    if (input.separationReason === 'retrenchment' || input.separationReason === 'termination') {
      noticePayDays = noticeShortfallDays;
      const noticeRate = noticePayWageBase === 'gross' ? dailyGross : dailyBasic;
      noticePayAmount =
        noticePayDays === 30 && noticePayWageBase === 'gross'
          ? roundCurrency(safeGross)
          : roundCurrency(noticeRate * noticePayDays);
    } else if (input.separationReason === 'resignation') {
      resignationNoticeDeductionDays = noticeShortfallDays;
      // Under BLA Sec. 27, worker notice shortfall deduction is calculated on Basic + Dearness Allowance.
      resignationNoticeDeduction = roundCurrency(dailyBasic * resignationNoticeDeductionDays);
    }
  }

  // BLA Sec. 119 mandates full-time wages (excluding OT & bonus) for Earned Leave encashment;
  // factories paying Basic+DA only can toggle leaveEncashmentWageBase to 'basic_da'.
  const leaveDailyRate = leaveEncashmentWageBase === 'basic_da' ? dailyBasic : dailyGross;
  const leaveEncashmentAmount = roundCurrency(leaveDailyRate * safeLeaveDays);
  const pendingWagesAmount = roundCurrency(dailyGross * safeWorkedDays);
  const hasExplicitPendingOtAmount =
    typeof input.pendingOtAmount === 'number' &&
    Number.isFinite(input.pendingOtAmount) &&
    input.pendingOtAmount >= 0;
  const pendingOtAmount = hasExplicitPendingOtAmount
    ? roundCurrency(input.pendingOtAmount as number)
    : roundCurrency(safeOtHours * safeOtRate);
  const pendingOtAmountSource: FinalSettlementResult['pendingOtAmountSource'] =
    hasExplicitPendingOtAmount ? 'authoritative_resolved' : 'estimated_from_hours';
  const uncertainOtDates = Array.isArray(input.uncertainOtDates)
    ? Array.from(new Set(input.uncertainOtDates.filter((d) => typeof d === 'string' && d.trim()))).sort()
    : [];

  const totalEarnings = roundCurrency(
    serviceBenefitAmount +
      noticePayAmount +
      leaveEncashmentAmount +
      safeVoluntaryLeaveBenefit +
      pendingWagesAmount +
      pendingOtAmount +
      safeAllowances +
      safeFestivalDue +
      safeProvidentFund
  );

  const totalDeductions = roundCurrency(
    safeAdvance + safeOtherDeduction + resignationNoticeDeduction
  );
  const netSettlement = roundCurrency(Math.max(0, totalEarnings - totalDeductions));

  return {
    isValidRange,
    tenure,
    statutoryCompletedYears,
    roundedUpBySixMonthRule,
    workerCategory,
    serviceBenefitEligible,
    serviceBenefitDaysPerYear,
    serviceBenefitAmount,
    dearnessAllowance: roundCurrency(safeDearness),
    statutoryBasicBase,
    requiredNoticeDays,
    noticeServedDays,
    noticeShortfallDays,
    noticePayWageBase,
    noticePayDays,
    noticePayAmount,
    resignationNoticeDeductionDays,
    resignationNoticeDeduction,
    statutoryEarnedLeaveEligibility: elEligibility.status,
    statutoryEarnedLeaveEligible: elEligibility.isEligible,
    leaveEncashmentWageBase,
    leaveEncashmentDays: safeLeaveDays,
    leaveEncashmentAmount,
    voluntaryCompanyLeaveBenefitAmount: safeVoluntaryLeaveBenefit,
    pendingWorkedDays: safeWorkedDays,
    pendingWagesAmount,
    pendingOtHours: safeOtHours,
    pendingOtAmount,
    pendingOtAmountSource,
    pendingAllowances: roundCurrency(safeAllowances),
    uncertainOtDates,
    festivalBonusDue: roundCurrency(safeFestivalDue),
    providentFundDue: roundCurrency(safeProvidentFund),
    advanceDeduction: roundCurrency(safeAdvance),
    otherDeduction: roundCurrency(safeOtherDeduction),
    totalEarnings,
    totalDeductions,
    netSettlement,
    paymentDeadlineWorkingDays: 30, // BLA Sec. 30 & Sec. 123(2) final F&F settlement & exit wages ceiling
    wagesPaymentDeadlineWorkingDays: 30, // BLA Sec. 123(2) post-termination unpaid wages ceiling (Sec. 123(1) is 7d for regular cycles)
    legalSectionRef: LEGAL_SECTIONS[input.separationReason],
  };
}

export interface UnpaidMonthReconciliation {
  monthYear: string;
  spanStart: string;
  spanEnd: string;
  spanCalendarDays: number;
  loggedWorkingDays: number;
  paidApprovedLeaveDays: number;
  paidWeeklyFridays: number;
  absentDays: number;
  payableDays: number;
  rawOtHours: number;
  otHours: number;
  otAmount: number;
  snackAllowance: number;
  nightAllowance: number;
  snackNightPay: number;
  finalRecognizedOtAmount: number;
  uncertainOtDates: string[];
  otWarnings: OtBreakdownWarning[];
  holidayDutyBonus: number;
  festivalCompensationConfirmed: number;
  festivalCompensationPendingDays: number;
  festivalSubstituteHolidaysPending: number;
  festivalCompensationWarnings: FestivalHolidayWarningCode[];
  attendanceBonusMinPresentDays: number;
  attendanceBonusStatus: AttendanceBonusEligibilityStatus;
  attendanceBonus: number;
  targetBonusStatus: TargetBonusEligibilityStatus;
  targetBonusPolicyVerified: boolean;
  /** Configured or per-month Target Bonus amount preserved regardless of eligibility. */
  targetBonusConfigured: number;
  /** Confirmed payable Target Bonus amount ONLY (0 when unverified or ineligible). */
  targetBonus: number;
  /** Potential Target Bonus excluded from confirmed totals because eligibility is unverified. */
  targetBonusUnverifiedAmount: number;
  festivalBonus: number;
  advanceDeduction: number;
  otherDeduction: number;
  deductions: number;
}

export interface AppSettlementReconciliation {
  isValidRange: boolean;
  basicWage: number;
  dearnessAllowance: number;
  grossSalary: number;
  hourlyOtRate: number;
  lifetimeStats: {
    presentDays: number;
    rawTotalOtHours: number;
    totalOtHours: number;
    nightCount: number;
    snackCount: number;
    totalOtAndBillPay: number;
    uncertainOtDates: string[];
  };
  earnedLeave: {
    tenureEstimatedWorkedDays: number;
    appLoggedWorkedDays: number;
    hybridWorkedDays: number;
    approvedAnnualLeaveTakenDays: number;
    firstLoggedDate: string | null;
    ageClassification?: WorkerAgeClassification;
    section117Rule?: Section117RuleResolution;
    eligibleWorkedDates?: string[];
    calculationStatus?: EarnedLeaveCalculationStatus;
    divisor?: number | null;
    normalCapDays?: number | null;
    grossAccruedDays?: number;
    remainingDays?: number;
    usedSegmentedAccrual?: boolean;
    segments?: SegmentedEarnedLeaveSegment[];
    workedDaysSource?: EarnedLeaveWorkedDaysSource;
    payslipAggregateWorkedDays?: number;
    payslipAggregateMonths?: string[];
    mixedOverlapMonths?: string[];
    mixedOverlapPayslipWorkedDays?: number;
    mixedOverlapDetails?: MixedOverlapMonthDetail[];
    hasUnresolvedOverlap?: boolean;
    duplicateConflictMonths?: string[];
    duplicateConflictDetails?: DuplicateMonthConflictDetail[];
    hasDuplicateMonthConflict?: boolean;
    warnings?: string[];
    authoritativeResult?: AuthoritativeEarnedLeaveResult;
  };
  unpaid: {
    unpaidMonths: UnpaidMonthReconciliation[];
    unpaidMonthCount: number;
    paidMonthsExcludedCount: number;
    separationMonthLocked: boolean;
    pendingWorkedDays: number;
    pendingPaidFridaysIncluded: number;
    pendingRawOtHours: number;
    pendingOtHours: number;
    pendingOtAmount: number;
    pendingSnackAllowance: number;
    pendingNightAllowance: number;
    pendingSnackNightPay: number;
    pendingFinalRecognizedOtAmount: number;
    uncertainOtDates: string[];
    otWarnings: OtBreakdownWarning[];
    pendingAllowances: number;
    pendingFestivalBonus: number;
    pendingAdvanceDeduction: number;
    pendingOtherDeduction: number;
    pendingDeductions: number;
    attendanceBonusIncluded: number;
    /** Confirmed payable Target Bonus ONLY (never includes unverified amounts). */
    targetBonusIncluded: number;
    /** Preserved total unverified Target Bonus excluded from pendingAllowances/totalEarnings/netSettlement. */
    targetBonusUnverifiedTotal: number;
    hasUnverifiedTargetBonusPolicy: boolean;
    unverifiedTargetBonusMonths: string[];
    holidayDutyBonusIncluded: number;
    festivalCompensationConfirmedIncluded: number;
    festivalCompensationPendingDays: number;
    festivalSubstituteHolidaysPending: number;
  };
  hasPaySlipConflict: boolean;
  paySlipConflictMonths: string[];
  paySlipConflictDetails: MonthlyPaySlipConflictDetail[];
}

function isoMonthListBetween(startIso: string, endIso: string): string[] {
  const start = parseIsoDateParts(startIso);
  const end = parseIsoDateParts(endIso);
  if (!start || !end) return [];
  if (compareIsoDates(endIso, startIso) < 0) return [];

  const result: string[] = [];
  let y = start.year;
  let m = start.month;
  while (y < end.year || (y === end.year && m <= end.month)) {
    result.push(`${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    if (result.length > 600) break;
  }
  return result;
}

function shiftIsoDateByDays(isoDate: string, deltaDays: number): string | null {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) return null;
  const dt = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + deltaDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

/**
 * Reconciles ALL BetonHisab app data (profile, wage grade, attendance, Friday duties,
 * overtime & snack/night bills, approved/taken leaves, holiday events, and locked/unlocked paySlips)
 * strictly within [joinDate .. separationDate] for Final Settlement calculation.
 *
 * Key guarantees:
 * - Excludes `is_holiday_adjustment` compensatory off-days and OT-only duties from present day counts
 * - Excludes unpaid leaves (LWP) from paid leave days in unpaid-month reconciliation
 * - Excludes already-locked (paid) `paySlips` from unpaid arrears so paid salaries are never double-counted
 * - Supports multi-month unpaid arrears if prior months have logs without a locked PaySlip
 * - Includes earned Weekly Paid Off-days (configurable, default Friday) when active work is logged
 * - Computes hybrid pre-app tenure + exact app log worked days for Sec. 117 Earned Leave
 */
export function reconcileAppDataForSettlement(params: {
  userId?: string;
  joinDate: string;
  separationDate: string;
  profile: WorkerProfile;
  grade: Pick<WageGrade, 'basic_wage' | 'house_rent' | 'medical' | 'conveyance' | 'food' | 'is_contractual_unverified'>;
  attendance: AttendanceRecord[];
  overtime: OvertimeRecord[];
  leaves: LeaveRequest[];
  /** Optional owner-scoped leaveRules (system presets preserved, foreign user rules excluded). */
  leaveRules?: LeaveCategoryRule[];
  paySlips: PaySlip[];
  holidayEvents?: HolidayEvent[];
  leaveAdjustments?: LeaveBalanceAdjustment[];
  weeklyOffDay?: number;
  establishmentType?: EstablishmentType;
  dateOfBirth?: string | null;
  workplaceSettingsVersions?: WorkplaceSettingsVersion[];
  /** Optional configurable minimum present days for Attendance Bonus (default: 26). */
  attendanceBonusMinPresentDays?: number;
  /** Optional per-month override for Attendance Bonus threshold keyed by YYYY-MM. */
  attendanceBonusMinPresentDaysByMonth?: Record<string, number>;
  /** Optional per-month override for configured Attendance Bonus amount keyed by YYYY-MM. */
  attendanceBonusAmountByMonth?: Record<string, number>;
  /** Optional explicit per-month Target Bonus eligibility keyed by YYYY-MM (decoupled from attendance). */
  targetBonusEligibleByMonth?: Record<string, boolean>;
  /** Optional per-month override for configured Target Bonus amount keyed by YYYY-MM. */
  targetBonusAmountByMonth?: Record<string, number>;
  /** Optional verified preceding-month Sec. 119(1) wage inputs keyed by festival duty date (YYYY-MM-DD). */
  festivalCompensationInputsByDate?: Record<string, FestivalSec119WageBasisInput>;
  /** Optional ISO reference date for substitute-holiday scheduled vs. pending_confirmation status. */
  todayIso?: string;
}): AppSettlementReconciliation {
  const {
    userId = '',
    joinDate,
    separationDate,
    profile,
    grade,
    attendance,
    overtime,
    leaves,
    leaveRules,
    paySlips,
    holidayEvents = [],
    leaveAdjustments = [],
    weeklyOffDay = DEFAULT_WEEKLY_OFF_DAY,
    establishmentType = 'factory',
    dateOfBirth = profile.date_of_birth ?? null,
    workplaceSettingsVersions = [],
    attendanceBonusMinPresentDays = DEFAULT_ATTENDANCE_BONUS_MIN_PRESENT_DAYS,
    attendanceBonusMinPresentDaysByMonth,
    attendanceBonusAmountByMonth,
    targetBonusEligibleByMonth,
    targetBonusAmountByMonth,
    festivalCompensationInputsByDate,
    todayIso,
  } = params;

  const tenure = calculateServiceTenure(joinDate, separationDate);
  const isValidRange = tenure.isValid;

  const basicWage = Math.max(0, roundCurrency(grade.basic_wage));
  const dearnessAllowance = Math.max(0, roundCurrency(profile.dearness_allowance ?? 0));
  const gradeGross = calculateGrossFromGrade(grade);
  const grossSalary =
    typeof profile.base_salary === 'number' && profile.base_salary > 0
      ? roundCurrency(profile.base_salary)
      : gradeGross;
  const hourlyOtRate = resolveEffectiveHourlyOtRate({
    basicWage,
    customOtRate: profile.custom_ot_rate,
    dearnessAllowance,
    isContractualUnverified: grade.is_contractual_unverified,
  });
  const snackRate =
    typeof profile.snack_bill_rate === 'number' &&
    Number.isFinite(profile.snack_bill_rate) &&
    profile.snack_bill_rate >= 0
      ? profile.snack_bill_rate
      : DEFAULT_SNACK_BILL_BDT;
  const nightRate =
    typeof profile.night_bill_rate === 'number' &&
    Number.isFinite(profile.night_bill_rate) &&
    profile.night_bill_rate >= 0
      ? profile.night_bill_rate
      : DEFAULT_NIGHT_BILL_BDT;

  const inRange = (isoDate: string): boolean => {
    if (!parseIsoDateParts(isoDate)) return false;
    if (!isValidRange) return true;
    return compareIsoDates(isoDate, joinDate) >= 0 && compareIsoDates(isoDate, separationDate) <= 0;
  };

  const scopedUserId = userId || profile.id || '';
  const userAttRaw = attendance.filter((a) => matchesScopedUser(a.user_id, scopedUserId) && inRange(a.date));
  const attByDateAll = deduplicateAttendanceByDate(userAttRaw);
  const userAtt = Array.from(attByDateAll.values());
  const userOtRaw = overtime.filter((o) => matchesScopedUser(o.user_id, scopedUserId) && inRange(o.date));
  const otByDateAll = deduplicateOvertimeByDate(userOtRaw);
  const userOt = Array.from(otByDateAll.values());
  const userSlips = paySlips.filter((s) => matchesScopedUser(s.user_id, scopedUserId));

  const attByMonth = new Map<string, AttendanceRecord[]>();
  const attDatesByMonth = new Set<string>();
  for (const a of userAtt) {
    const ym = a.date.slice(0, 7);
    const arr = attByMonth.get(ym) ?? [];
    arr.push(a);
    attByMonth.set(ym, arr);
    attDatesByMonth.add(ym);
  }

  const otByMonth = new Map<string, OvertimeRecord[]>();
  const otMonthsSet = new Set<string>();
  for (const o of userOt) {
    const ym = o.date.slice(0, 7);
    const arr = otByMonth.get(ym) ?? [];
    arr.push(o);
    otByMonth.set(ym, arr);
    otMonthsSet.add(ym);
  }

  const joinYm = joinDate.slice(0, 7);
  const sepYm = separationDate.slice(0, 7);
  const slipRecon = reconcileMonthlyPaySlips(
    userSlips,
    scopedUserId || undefined,
    isValidRange ? { minMonthYear: joinYm, maxMonthYear: sepYm } : undefined
  );
  const slipByMonth = slipRecon.resolvedByMonth;
  const lockedMonths = slipRecon.lockedMonths;
  const paySlipConflictMonthSet = new Set(slipRecon.conflictingMonths);

  // 1. Lifetime stats strictly inside tenure [joinDate .. separationDate]
  const workingDateSet = new Set<string>();
  for (const a of userAtt) {
    const dateWeeklyOffDay = resolveWeeklyOffDayForDate({
      versions: workplaceSettingsVersions,
      referenceDate: a.date,
      defaultWeeklyOffDay: weeklyOffDay,
    });
    if (
      a.status !== 'absent' &&
      !a.is_holiday_adjustment &&
      !isOvertimeOnlyDutyRecord(otByDateAll.get(a.date), a, dateWeeklyOffDay)
    ) {
      workingDateSet.add(a.date);
    }
  }
  let extraSlipPresentDays = 0;
  const extraSlipMonths: string[] = [];
  let extraSlipOtHours = 0;
  let extraSlipOtPay = 0;
  for (const s of slipByMonth.values()) {
    if (
      !attDatesByMonth.has(s.month_year) &&
      typeof s.present_days === 'number' &&
      Number.isFinite(s.present_days) &&
      s.present_days > 0
    ) {
      extraSlipPresentDays += s.present_days;
      extraSlipMonths.push(s.month_year);
    }
    if (!otMonthsSet.has(s.month_year) && (s.ot_hours ?? 0) > 0) {
      extraSlipOtHours += Math.max(0, s.ot_hours ?? 0);
      extraSlipOtPay += Math.max(0, (s.ot_amount ?? 0) + (s.allowances ?? 0));
    }
  }
  extraSlipMonths.sort();

  let rawOtHoursTotal = 0;
  let otHoursTotal = 0;
  let otCombinedPay = 0;
  let snackCount = 0;
  let nightCount = 0;
  const uncertainOtDates: string[] = [];
  const hasVerifiedGrade = !grade.is_contractual_unverified;
  for (const o of userOt) {
    const entryRates =
      workplaceSettingsVersions.length > 0
        ? resolveAllowanceRatesForDate({
            versions: workplaceSettingsVersions,
            referenceDate: o.date,
            profileSnackRate: snackRate,
            profileNightRate: nightRate,
            defaultSnackRate: DEFAULT_SNACK_BILL_BDT,
            defaultNightRate: DEFAULT_NIGHT_BILL_BDT,
          })
        : { snackRate, nightRate };
    const resolved = resolveOvertimeEntryBreakdown({
      entry: o,
      hourlyOtRate,
      snackRate: entryRates.snackRate,
      nightRate: entryRates.nightRate,
      mode: 'auto',
      hasGrade: hasVerifiedGrade,
    });
    rawOtHoursTotal += resolved.rawHours;
    otHoursTotal += resolved.payableHours;
    if (resolved.storedAmountProvenance !== 'unknown_legacy') {
      if (o.snack_bill) snackCount += 1;
      if (o.night_bill) nightCount += 1;
    } else if (o.date) {
      uncertainOtDates.push(o.date);
    }
    otCombinedPay += resolved.finalRecognizedOtAmount;
  }

  const lifetimeStats = {
    presentDays: workingDateSet.size + extraSlipPresentDays,
    rawTotalOtHours: roundCurrency(rawOtHoursTotal + extraSlipOtHours),
    totalOtHours: roundCurrency(otHoursTotal + extraSlipOtHours),
    nightCount,
    snackCount,
    totalOtAndBillPay: roundCurrency(otCombinedPay + extraSlipOtPay),
    uncertainOtDates: uncertainOtDates.sort(),
  };

  // 2. Earned Leave Reconciliation (within tenure)
  const tenureEstimatedWorkedDays = isValidRange
    ? estimateWorkedDaysFromTenure(joinDate, separationDate)
    : 0;
  const appLoggedWorkedDays = workingDateSet.size + extraSlipPresentDays;

  const annualLeaveByDate = isValidRange
    ? reconcileLeaveDaysByDate({
        leaves,
        leaveRules,
        userId: scopedUserId,
        rangeStart: joinDate,
        rangeEnd: separationDate,
        filterType: 'annual',
        strictUserScope: true,
      })
    : new Map();
  let approvedAnnualLeaveTakenDays = 0;
  for (const info of annualLeaveByDate.values()) {
    approvedAnnualLeaveTakenDays += info.total;
  }
  approvedAnnualLeaveTakenDays = roundCurrency(approvedAnnualLeaveTakenDays);

  const candidateFirstDates: string[] = [];
  for (const a of userAtt) candidateFirstDates.push(a.date);
  for (const o of userOt) candidateFirstDates.push(o.date);
  for (const s of slipByMonth.values()) candidateFirstDates.push(`${s.month_year}-01`);
  candidateFirstDates.sort(compareIsoDates);
  const firstLoggedDate = candidateFirstDates[0] ?? null;

  let hybridWorkedDays = tenureEstimatedWorkedDays;
  if (isValidRange && appLoggedWorkedDays > 0 && firstLoggedDate) {
    const firstLogMonthStart = `${firstLoggedDate.slice(0, 7)}-01`;
    if (compareIsoDates(firstLogMonthStart, joinDate) <= 0) {
      hybridWorkedDays = appLoggedWorkedDays;
    } else {
      const dayBeforeFirstMonth = shiftIsoDateByDays(firstLogMonthStart, -1);
      const preAppEstimated =
        dayBeforeFirstMonth && compareIsoDates(dayBeforeFirstMonth, joinDate) >= 0
          ? estimateWorkedDaysFromTenure(joinDate, dayBeforeFirstMonth)
          : 0;
      hybridWorkedDays = preAppEstimated + appLoggedWorkedDays;
    }
  }

  // 3. Reconcile unpaid months inside [joinDate .. separationDate] (skipping locked PaySlips)
  // Uses the shared authoritative per-date leave reconciler so custom unpaid rules, effective dates,
  // complementary half-days, duplicate idempotency, and paid+unpaid <= 1.0 match payroll & EL.
  const tenureLeaveByDate = isValidRange
    ? reconcileLeaveDaysByDate({
        leaves,
        leaveRules,
        userId: scopedUserId,
        rangeStart: joinDate,
        rangeEnd: separationDate,
        strictUserScope: true,
      })
    : new Map();

  const monthsInTenure = isValidRange ? isoMonthListBetween(joinDate, separationDate) : [];
  const unpaidMonths: UnpaidMonthReconciliation[] = [];
  let paidMonthsExcludedCount = 0;
  const separationMonthLocked = isValidRange ? lockedMonths.has(sepYm) : false;

  for (const ym of monthsInTenure) {
    if (paySlipConflictMonthSet.has(ym)) {
      // Never treat conflicting duplicate monthly PaySlips as paid/locked or fabricate unpaid totals by picking/summing/averaging.
      continue;
    }
    const slip = slipByMonth.get(ym);
    if (lockedMonths.has(ym)) {
      paidMonthsExcludedCount += 1;
      continue;
    }

    const mAtt = attByMonth.get(ym) ?? [];
    const mOt = otByMonth.get(ym) ?? [];
    const hasActivityOrUnlockedSlip =
      mAtt.length > 0 || mOt.length > 0 || (slip && slip.locked === false);
    if (!hasActivityOrUnlockedSlip) continue;

    const [yrNum, moNum] = ym.split('-').map(Number);
    const monthStart = `${ym}-01`;
    const monthEnd = `${ym}-${String(getDaysInMonth(yrNum, moNum)).padStart(2, '0')}`;
    const spanStart = compareIsoDates(joinDate, monthStart) > 0 ? joinDate : monthStart;
    const spanEnd = compareIsoDates(separationDate, monthEnd) < 0 ? separationDate : monthEnd;
    const isFullMonthSpan = spanStart === monthStart && spanEnd === monthEnd;
    const spanCalendarDays = isFullMonthSpan ? 30 : Math.min(30, countInclusiveDays(spanStart, spanEnd));

    const attByDate = deduplicateAttendanceByDate(mAtt);
    const uniqueMAtt = Array.from(attByDate.values());

    const absentDays = uniqueMAtt.filter((a) => a.status === 'absent').length;
    const loggedWorkingDays = uniqueMAtt.filter(
      (a) => a.status !== 'absent' && !a.is_holiday_adjustment
    ).length;

    let paidApprovedLeaveDays = 0;
    for (const [lvDate, info] of tenureLeaveByDate.entries()) {
      if (
        info.paid > 0 &&
        lvDate.startsWith(ym) &&
        compareIsoDates(lvDate, spanStart) >= 0 &&
        compareIsoDates(lvDate, spanEnd) <= 0 &&
        !attByDate.has(lvDate)
      ) {
        paidApprovedLeaveDays += info.paid;
      }
    }
    paidApprovedLeaveDays = roundCurrency(paidApprovedLeaveDays);

    // Paid weekly off-days (default Friday) inside active work span [spanStart .. spanEnd]
    let paidWeeklyFridays = 0;
    const totalRawDays = countInclusiveDays(spanStart, spanEnd);
    const hasWorkDaysOrLeave = loggedWorkingDays + paidApprovedLeaveDays > 0;
    if (hasWorkDaysOrLeave) {
      for (let i = 0; i < totalRawDays; i++) {
        const dIso = shiftIsoDateByDays(spanStart, i);
        if (!dIso) continue;
        const dateWeeklyOffDay = resolveWeeklyOffDayForDate({
          versions: workplaceSettingsVersions,
          referenceDate: dIso,
          defaultWeeklyOffDay: weeklyOffDay,
        });
        if (!isConfiguredWeeklyOffDate(dIso, dateWeeklyOffDay)) continue;
        if (attByDate.has(dIso) || tenureLeaveByDate.has(dIso)) continue;
        paidWeeklyFridays += 1;
      }
    }

    let payableDays = 0;
    if (loggedWorkingDays + paidApprovedLeaveDays > 0) {
      const maxAllowableInSpan = Math.max(0, spanCalendarDays - absentDays);
      payableDays = roundCurrency(
        Math.min(maxAllowableInSpan, loggedWorkingDays + paidApprovedLeaveDays + paidWeeklyFridays)
      );
      paidWeeklyFridays = roundCurrency(
        Math.max(0, payableDays - loggedWorkingDays - paidApprovedLeaveDays)
      );
    } else if (slip && slip.locked === false && (slip.present_days ?? 0) > 0) {
      payableDays = Math.min(30, Math.max(0, slip.present_days ?? 0));
    }

    // Overtime hours + authoritative recognized pure OT + snack/night bills (aligned with shared OT breakdown)
    let mRawOtHours = 0;
    let mOtHours = 0;
    let mOtAmount = 0;
    let mSnackAllowance = 0;
    let mNightAllowance = 0;
    let mSnackNightPay = 0;
    let mFinalRecognizedOtAmount = 0;
    const mUncertainOtDates: string[] = [];
    const mOtWarnings: OtBreakdownWarning[] = [];
    if (mOt.length > 0) {
      for (const o of mOt) {
        const entryRates =
          workplaceSettingsVersions.length > 0
            ? resolveAllowanceRatesForDate({
                versions: workplaceSettingsVersions,
                referenceDate: o.date,
                profileSnackRate: snackRate,
                profileNightRate: nightRate,
                defaultSnackRate: DEFAULT_SNACK_BILL_BDT,
                defaultNightRate: DEFAULT_NIGHT_BILL_BDT,
              })
            : { snackRate, nightRate };
        const resolved = resolveOvertimeEntryBreakdown({
          entry: o,
          hourlyOtRate,
          snackRate: entryRates.snackRate,
          nightRate: entryRates.nightRate,
          mode: 'auto',
          hasGrade: hasVerifiedGrade,
        });
        mRawOtHours += resolved.rawHours;
        mOtHours += resolved.payableHours;
        mOtAmount += resolved.pureOtPay;
        mSnackAllowance += resolved.snackAllowance;
        mNightAllowance += resolved.nightAllowance;
        mSnackNightPay += resolved.allowancePay;
        mFinalRecognizedOtAmount += resolved.finalRecognizedOtAmount;
        if (resolved.storedAmountProvenance === 'unknown_legacy' && o.date) {
          mUncertainOtDates.push(o.date);
        }
        for (const w of resolved.warnings) {
          if (!mOtWarnings.includes(w)) {
            mOtWarnings.push(w);
          }
        }
      }
    } else if (slip && slip.locked === false) {
      mRawOtHours = Math.max(0, slip.ot_hours ?? 0);
      mOtHours = Math.max(0, slip.ot_hours ?? 0);
      mOtAmount = Math.max(0, slip.ot_amount ?? 0);
      mSnackNightPay = Math.max(0, slip.allowances ?? 0);
      mFinalRecognizedOtAmount = roundCurrency(mOtAmount + mSnackNightPay);
    }

    const festivalEval = evaluateFestivalHolidayDutyMonth({
      userId: scopedUserId,
      monthYear: ym,
      attendance: userAtt,
      overtime: userOt,
      holidayEvents,
      paySlips: userSlips,
      precedingMonthInputsByDate: festivalCompensationInputsByDate,
      todayIso,
    });
    const suppressedFestivalDates = new Set(festivalEval.suppressedLegacyHolidayDutyDates);
    const mFestivalWarnings: FestivalHolidayWarningCode[] = [...festivalEval.warnings];
    let festivalCompensationConfirmed = festivalEval.festivalCompensationConfirmed;
    // Prevent double-counting when a saved unlocked PaySlip already bundles allowances.
    if (
      slip &&
      slip.locked === false &&
      toNonNegativeFinite(slip.allowances) > 0 &&
      festivalCompensationConfirmed > 0
    ) {
      festivalCompensationConfirmed = 0;
      if (!mFestivalWarnings.includes('saved_unlocked_payslip_festival_review')) {
        mFestivalWarnings.push('saved_unlocked_payslip_festival_review');
      }
    }

    const unadjustedHolidayDays = uniqueMAtt.filter(
      (a) => isExtraWageHolidayDutyRecord(a) && !suppressedFestivalDates.has(a.date)
    ).length;
    const holidayDutyBonus = calculateHolidayDutyBonus(
      basicWage,
      dearnessAllowance,
      unadjustedHolidayDays
    );

    const loggedPresentForBonus = uniqueMAtt.filter(
      (a) =>
        !a.is_holiday_adjustment &&
        (isGeneralDutyRecord(a) ||
          a.status === 'present' ||
          a.status === 'friday_duty' ||
          a.status === 'holiday_duty')
    ).length;
    const attendanceBonusCount =
      loggedPresentForBonus > 0
        ? loggedPresentForBonus
        : uniqueMAtt.length === 0 && slip && slip.locked === false
          ? Math.round(toNonNegativeFinite(slip.present_days))
          : 0;

    const monthMinPresentDays = resolveAttendanceBonusMinPresentDays(
      attendanceBonusMinPresentDaysByMonth && ym in attendanceBonusMinPresentDaysByMonth
        ? attendanceBonusMinPresentDaysByMonth[ym]
        : attendanceBonusMinPresentDays
    );
    const monthAttendanceBonusConfigured =
      attendanceBonusAmountByMonth && ym in attendanceBonusAmountByMonth
        ? attendanceBonusAmountByMonth[ym]
        : profile.attendance_bonus;
    const savedUnlockedAttendanceBonus =
      slip &&
      slip.locked === false &&
      typeof slip.attendance_bonus === 'number' &&
      Number.isFinite(slip.attendance_bonus)
        ? slip.attendance_bonus
        : undefined;
    const attendanceBonusEval = evaluateAttendanceBonus({
      configuredAmount: monthAttendanceBonusConfigured,
      qualifyingPresentDays: attendanceBonusCount,
      absentDays,
      minPresentDays: monthMinPresentDays,
      savedUnlockedSlipAmount: savedUnlockedAttendanceBonus,
    });
    const attendanceBonus = attendanceBonusEval.amount;

    const monthTargetBonusConfigured =
      targetBonusAmountByMonth && ym in targetBonusAmountByMonth
        ? targetBonusAmountByMonth[ym]
        : profile.target_bonus;
    const savedUnlockedTargetBonus =
      slip && slip.locked === false
        ? typeof slip.target_bonus === 'number' && Number.isFinite(slip.target_bonus)
          ? slip.target_bonus
          : 0
        : undefined;
    const monthTargetBonusExplicitEligible =
      targetBonusEligibleByMonth && ym in targetBonusEligibleByMonth
        ? targetBonusEligibleByMonth[ym]
        : undefined;
    const targetBonusEval = evaluateTargetBonus({
      configuredAmount: monthTargetBonusConfigured,
      explicitEligible: monthTargetBonusExplicitEligible,
      savedUnlockedSlipAmount: savedUnlockedTargetBonus,
    });
    const targetBonus = targetBonusEval.amount;

    const festivalBonus =
      slip && slip.locked === false ? roundCurrency(toNonNegativeFinite(slip.festival_bonus)) : 0;

    let advanceDeduction = 0;
    let otherDeduction = 0;
    if (slip && slip.locked === false) {
      const hasSplit =
        typeof slip.advance_deduction === 'number' || typeof slip.other_deduction === 'number';
      if (hasSplit) {
        advanceDeduction = roundCurrency(toNonNegativeFinite(slip.advance_deduction));
        otherDeduction = roundCurrency(toNonNegativeFinite(slip.other_deduction));
        const remainder = Math.max(
          0,
          roundCurrency(toNonNegativeFinite(slip.deductions)) - (advanceDeduction + otherDeduction)
        );
        otherDeduction = roundCurrency(otherDeduction + remainder);
      } else {
        otherDeduction = roundCurrency(toNonNegativeFinite(slip.deductions));
      }
    }
    const deductions = roundCurrency(advanceDeduction + otherDeduction);

    unpaidMonths.push({
      monthYear: ym,
      spanStart,
      spanEnd,
      spanCalendarDays,
      loggedWorkingDays,
      paidApprovedLeaveDays,
      paidWeeklyFridays,
      absentDays,
      payableDays: roundCurrency(payableDays),
      rawOtHours: roundCurrency(mRawOtHours),
      otHours: roundCurrency(mOtHours),
      otAmount: roundCurrency(mOtAmount),
      snackAllowance: roundCurrency(mSnackAllowance),
      nightAllowance: roundCurrency(mNightAllowance),
      snackNightPay: roundCurrency(mSnackNightPay),
      finalRecognizedOtAmount: roundCurrency(mFinalRecognizedOtAmount),
      uncertainOtDates: mUncertainOtDates.sort(),
      otWarnings: mOtWarnings,
      holidayDutyBonus,
      festivalCompensationConfirmed,
      festivalCompensationPendingDays: festivalEval.festivalCompensationPendingDays,
      festivalSubstituteHolidaysPending: festivalEval.substituteHolidaysPendingCount,
      festivalCompensationWarnings: mFestivalWarnings,
      attendanceBonusMinPresentDays: attendanceBonusEval.minPresentDays,
      attendanceBonusStatus: attendanceBonusEval.status,
      attendanceBonus,
      targetBonusStatus: targetBonusEval.status,
      targetBonusPolicyVerified: targetBonusEval.policyVerified,
      targetBonusConfigured: targetBonusEval.configuredAmount,
      targetBonus,
      targetBonusUnverifiedAmount: targetBonusEval.unverifiedAmount,
      festivalBonus,
      advanceDeduction: roundCurrency(advanceDeduction),
      otherDeduction: roundCurrency(otherDeduction),
      deductions,
    });
  }

  const pendingWorkedDays = roundCurrency(
    unpaidMonths.reduce((sum, u) => sum + u.payableDays, 0)
  );
  const pendingPaidFridaysIncluded = unpaidMonths.reduce((sum, u) => sum + u.paidWeeklyFridays, 0);
  const pendingRawOtHours = roundCurrency(
    unpaidMonths.reduce((sum, u) => sum + u.rawOtHours, 0)
  );
  const pendingOtHours = roundCurrency(unpaidMonths.reduce((sum, u) => sum + u.otHours, 0));
  const pendingOtAmount = roundCurrency(unpaidMonths.reduce((sum, u) => sum + u.otAmount, 0));
  const pendingSnackAllowance = roundCurrency(
    unpaidMonths.reduce((sum, u) => sum + u.snackAllowance, 0)
  );
  const pendingNightAllowance = roundCurrency(
    unpaidMonths.reduce((sum, u) => sum + u.nightAllowance, 0)
  );
  const pendingSnackNightPay = roundCurrency(
    unpaidMonths.reduce((sum, u) => sum + u.snackNightPay, 0)
  );
  const pendingFinalRecognizedOtAmount = roundCurrency(
    unpaidMonths.reduce((sum, u) => sum + u.finalRecognizedOtAmount, 0)
  );
  const unpaidUncertainOtDates = Array.from(
    new Set(unpaidMonths.flatMap((u) => u.uncertainOtDates))
  ).sort();
  const unpaidOtWarnings = Array.from(new Set(unpaidMonths.flatMap((u) => u.otWarnings)));
  const attendanceBonusIncluded = roundCurrency(
    unpaidMonths.reduce((sum, u) => sum + u.attendanceBonus, 0)
  );
  const targetBonusIncluded = roundCurrency(
    unpaidMonths.reduce((sum, u) => sum + u.targetBonus, 0)
  );
  const targetBonusUnverifiedTotal = roundCurrency(
    unpaidMonths.reduce((sum, u) => sum + u.targetBonusUnverifiedAmount, 0)
  );
  const unverifiedTargetBonusMonths = unpaidMonths
    .filter((u) => !u.targetBonusPolicyVerified && u.targetBonusUnverifiedAmount > 0)
    .map((u) => u.monthYear);
  const hasUnverifiedTargetBonusPolicy = unverifiedTargetBonusMonths.length > 0;
  const holidayDutyBonusIncluded = roundCurrency(
    unpaidMonths.reduce((sum, u) => sum + u.holidayDutyBonus, 0)
  );
  const festivalCompensationConfirmedIncluded = roundCurrency(
    unpaidMonths.reduce((sum, u) => sum + u.festivalCompensationConfirmed, 0)
  );
  const festivalCompensationPendingDays = unpaidMonths.reduce(
    (sum, u) => sum + u.festivalCompensationPendingDays,
    0
  );
  const festivalSubstituteHolidaysPending = unpaidMonths.reduce(
    (sum, u) => sum + u.festivalSubstituteHolidaysPending,
    0
  );
  const pendingAllowances = roundCurrency(
    pendingSnackNightPay +
      holidayDutyBonusIncluded +
      festivalCompensationConfirmedIncluded +
      attendanceBonusIncluded +
      targetBonusIncluded
  );
  const pendingFestivalBonus = roundCurrency(
    unpaidMonths.reduce((sum, u) => sum + u.festivalBonus, 0)
  );
  const pendingAdvanceDeduction = roundCurrency(
    unpaidMonths.reduce((sum, u) => sum + u.advanceDeduction, 0)
  );
  const pendingOtherDeduction = roundCurrency(
    unpaidMonths.reduce((sum, u) => sum + u.otherDeduction, 0)
  );
  const pendingDeductions = roundCurrency(pendingAdvanceDeduction + pendingOtherDeduction);

  const scopedLeaves = leaves.filter((l) => matchesScopedUser(l.user_id, scopedUserId));
  const eligibleWorkedDates = isValidRange
    ? getEligibleWorkedDatesForEarnedLeave({
        attendance: userAtt,
        overtime: userOt,
        leaves: scopedLeaves,
        leaveRules,
        userId: scopedUserId,
        holidayEvents: holidayEvents.filter((h) => matchesScopedUser(h.user_id, scopedUserId)),
        joinDate,
        asOfDate: separationDate,
        weeklyOffDay,
        workplaceSettingsVersions,
      })
    : [];
  const elWorkedDateWeights = isValidRange
    ? buildEarnedLeaveWorkedDateWeights({
        leaves: scopedLeaves,
        leaveRules,
        userId: scopedUserId,
        joinDate,
        asOfDate: separationDate,
      })
    : new Map<string, number>();
  let weightedEligibleWorkedDays = 0;
  for (const d of eligibleWorkedDates) {
    const w = elWorkedDateWeights.get(d);
    weightedEligibleWorkedDays +=
      typeof w === 'number' && Number.isFinite(w) ? Math.max(0, Math.min(1, w)) : 1;
  }
  weightedEligibleWorkedDays = roundCurrency(weightedEligibleWorkedDays);

  const annualAdjustments = leaveAdjustments.filter(
    (a) => matchesScopedUser(a.user_id, scopedUserId) && a.leave_type === 'annual'
  );
  const openingBalance = annualAdjustments
    .filter((a) => a.adjustment_type === 'opening_balance')
    .reduce((sum, a) => sum + a.days, 0);
  const carryForwardDays = annualAdjustments
    .filter((a) => a.adjustment_type === 'carry_forward')
    .reduce((sum, a) => sum + a.days, 0);
  const manualAdjustments = annualAdjustments
    .filter((a) => a.adjustment_type === 'manual_adjustment')
    .reduce((sum, a) => sum + a.days, 0);
  const refusedLeaveAdjustments = annualAdjustments
    .filter((a) => a.adjustment_type === 'refused_leave_adjustment')
    .reduce((sum, a) => sum + Math.max(0, a.days), 0);

  const sourceRecon = reconcileEarnedLeaveWorkedSources({
    eligibleWorkedDates,
    attendanceDatesInRange: userAtt.map((a) => a.date),
    paySlips: userSlips,
    joinDate,
    asOfDate: separationDate,
    userId: scopedUserId || undefined,
  });

  const hasPayslipAggregateDays = sourceRecon.payslipAggregateWorkedDays > 0;
  const hasUnresolvedOverlap = sourceRecon.hasUnresolvedOverlap;
  const hasDuplicateMonthConflict = sourceRecon.hasDuplicateMonthConflict;
  const transitionsInTenure = isValidRange
    ? getRelevantEarnedLeaveTransitionDates({
        joinDate,
        asOfDate: separationDate,
        dateOfBirth,
        establishmentType,
      })
    : [];

  const sourceWarnings: string[] = [...sourceRecon.warnings];
  if (hasUnresolvedOverlap && transitionsInTenure.length > 0) {
    sourceWarnings.push(
      `payslip_overlap_across_transition:${sourceRecon.mixedOverlapMonths.join(',')}`
    );
  }
  if (!hasDuplicateMonthConflict && !hasUnresolvedOverlap && hasPayslipAggregateDays) {
    if (transitionsInTenure.length > 0) {
      sourceWarnings.push(
        `payslip_aggregate_across_transition:${sourceRecon.payslipAggregateMonths.join(',')}`
      );
    } else {
      sourceWarnings.push(
        `non_segmented_payslip_aggregate_included:${sourceRecon.payslipAggregateWorkedDays}`
      );
    }
  }

  // Never fabricate exact worked dates from monthly PaySlip aggregate `present_days`:
  // - If conflicting duplicate monthly PaySlips exist (Phase 4.4.4), pass hasDuplicateMonthConflict: true so
  //   calculateAuthoritativeEarnedLeave() returns INSUFFICIENT_DATA / UNVERIFIED even under explicit overrides.
  // - If mixed attendance/payslip overlap exists (Rule C/D/E), pass hasUnresolvedOverlap: true so
  //   calculateAuthoritativeEarnedLeave() returns INSUFFICIENT_DATA / UNVERIFIED without discarding
  //   or blindly adding the payslip aggregate.
  // - If payslip-only aggregate days exist and a legal transition boundary exists, pass workedDates: undefined
  //   so calculateAuthoritativeEarnedLeave() returns INSUFFICIENT_DATA rather than pretending segmented accuracy.
  // - If payslip-only aggregate days exist and NO legal transition boundary exists, pass workedDates: undefined
  //   so the safe non-segmented statutory path includes BOTH attendance-derived days and disjoint payslip aggregate days.
  // - If attendance-only (no conflict, no overlap, no aggregate-only payslip months), pass exact deduplicated dates for segmented accrual.
  const authoritativeEl = calculateAuthoritativeEarnedLeave({
    joinDate,
    asOfDate: separationDate,
    dateOfBirth,
    establishmentType,
    eligibleWorkedDays: weightedEligibleWorkedDays + sourceRecon.payslipAggregateWorkedDays,
    workedDates:
      hasPayslipAggregateDays || hasUnresolvedOverlap || hasDuplicateMonthConflict
        ? undefined
        : eligibleWorkedDates,
    workedDateWeights:
      hasPayslipAggregateDays || hasUnresolvedOverlap || hasDuplicateMonthConflict
        ? undefined
        : elWorkedDateWeights,
    openingBalance,
    carryForwardDays,
    manualAdjustments,
    refusedLeaveAdjustments,
    usedDays: approvedAnnualLeaveTakenDays,
    hasUnresolvedOverlap,
    hasDuplicateMonthConflict,
    extraWarnings: sourceWarnings,
  });

  const authoritativeElWithProvenance: AuthoritativeEarnedLeaveResult = {
    ...authoritativeEl,
    warnings: Array.from(new Set([...authoritativeEl.warnings, ...sourceWarnings])),
  };

  const ageRes = classifyWorkerAgeForDate({
    dateOfBirth,
    referenceDate: separationDate,
  });
  const section117Rule = resolveSection117EarnedLeaveRule({
    establishmentType,
    ageClassification: ageRes.classification,
    referenceDate: separationDate,
  });

  return {
    isValidRange,
    basicWage,
    dearnessAllowance,
    grossSalary,
    hourlyOtRate,
    lifetimeStats,
    earnedLeave: {
      tenureEstimatedWorkedDays,
      appLoggedWorkedDays,
      hybridWorkedDays,
      approvedAnnualLeaveTakenDays,
      firstLoggedDate,
      ageClassification: ageRes.classification,
      section117Rule,
      eligibleWorkedDates,
      calculationStatus: authoritativeElWithProvenance.calculationStatus,
      divisor: authoritativeElWithProvenance.divisor,
      normalCapDays: authoritativeElWithProvenance.normalCapDays,
      grossAccruedDays: authoritativeElWithProvenance.grossAccruedDays,
      remainingDays: authoritativeElWithProvenance.remainingDays,
      usedSegmentedAccrual: authoritativeElWithProvenance.usedSegmentedAccrual,
      segments: authoritativeElWithProvenance.segments,
      workedDaysSource: sourceRecon.workedDaysSource,
      payslipAggregateWorkedDays: sourceRecon.payslipAggregateWorkedDays,
      payslipAggregateMonths: sourceRecon.payslipAggregateMonths,
      mixedOverlapMonths: sourceRecon.mixedOverlapMonths,
      mixedOverlapPayslipWorkedDays: sourceRecon.mixedOverlapPayslipWorkedDays,
      mixedOverlapDetails: sourceRecon.mixedOverlapDetails,
      hasUnresolvedOverlap,
      duplicateConflictMonths: sourceRecon.duplicateConflictMonths,
      duplicateConflictDetails: sourceRecon.duplicateConflictDetails,
      hasDuplicateMonthConflict,
      warnings: authoritativeElWithProvenance.warnings,
      authoritativeResult: authoritativeElWithProvenance,
    },
    unpaid: {
      unpaidMonths,
      unpaidMonthCount: unpaidMonths.length,
      paidMonthsExcludedCount,
      separationMonthLocked,
      pendingWorkedDays,
      pendingPaidFridaysIncluded,
      pendingRawOtHours,
      pendingOtHours,
      pendingOtAmount,
      pendingSnackAllowance,
      pendingNightAllowance,
      pendingSnackNightPay,
      pendingFinalRecognizedOtAmount,
      uncertainOtDates: unpaidUncertainOtDates,
      otWarnings: unpaidOtWarnings,
      pendingAllowances,
      pendingFestivalBonus,
      pendingAdvanceDeduction,
      pendingOtherDeduction,
      pendingDeductions,
      attendanceBonusIncluded,
      targetBonusIncluded,
      targetBonusUnverifiedTotal,
      hasUnverifiedTargetBonusPolicy,
      unverifiedTargetBonusMonths,
      holidayDutyBonusIncluded,
      festivalCompensationConfirmedIncluded,
      festivalCompensationPendingDays,
      festivalSubstituteHolidaysPending,
    },
    hasPaySlipConflict: slipRecon.hasConflict,
    paySlipConflictMonths: slipRecon.conflictingMonths,
    paySlipConflictDetails: slipRecon.conflictDetails,
  };
}

export function formatSettlementShareText(params: {
  workerName: string;
  workerId: string;
  companyName: string;
  roleLabel?: string;
  genderLabel?: string;
  bloodGroup?: string;
  joinDate: string;
  separationDate: string;
  reasonLabel: string;
  result: FinalSettlementResult;
  language: LanguagePref;
  hiddenFields?: HiddenSettlementFields;
  lifetimeStats?: {
    presentDays: number;
    totalOtHours: number;
    nightCount: number;
    totalOtAndBillPay: number;
  };
}): string {
  const {
    workerName,
    workerId,
    companyName,
    roleLabel,
    genderLabel,
    bloodGroup,
    joinDate,
    separationDate,
    reasonLabel,
    result,
    language,
    hiddenFields = {},
    lifetimeStats,
  } = params;
  const tenureText =
    formatServiceTenure(joinDate, language, separationDate) ||
    (language === 'bn' ? '০ দিন' : '0 days');

  const safeName = maskCardValue(workerName, hiddenFields.name);
  const safeId = maskCardValue(workerId, hiddenFields.workerId);
  const safeFactory = maskCardValue(companyName, hiddenFields.factory);
  const safeJoin = maskCardValue(formatDateLocalized(joinDate, language), hiddenFields.joinDate);
  const safeExit = maskCardValue(
    formatDateLocalized(separationDate, language),
    hiddenFields.separationDate
  );
  const safeRole = roleLabel ? maskCardValue(roleLabel, hiddenFields.role) : null;
  const safeGender = genderLabel ? maskCardValue(genderLabel, hiddenFields.gender) : null;
  const safeBlood = bloodGroup ? maskCardValue(bloodGroup, hiddenFields.bloodGroup) : null;
  const maskBreak = (val: string) => maskCardValue(val, hiddenFields.breakdown);
  const safeNet = maskCardValue(
    formatCurrencyBDT(result.netSettlement, language, 0),
    hiddenFields.netSettlement
  );

  if (language === 'bn') {
    const lines = [
      `BetonHisab (বেতন হিসাব) — চূড়ান্ত পাওনা হিসাব (সংশোধিত শ্রম আইন ২০২৬)`,
      `নাম: ${safeName} (আইডি: ${safeId})`,
      `কারখানা: ${safeFactory}`,
      ...(safeRole ? [`পদবি / রোল: ${safeRole}`] : []),
      ...(safeGender || safeBlood
        ? [
            [
              safeGender ? `লিঙ্গ: ${safeGender}` : '',
              safeBlood ? `রক্তের গ্রুপ: ${safeBlood}` : '',
            ]
              .filter(Boolean)
              .join(' | '),
          ]
        : []),
      `যোগদান: ${safeJoin} | বিদায়: ${safeExit}`,
      `মোট চাকরিকাল: ${tenureText} (গণ্য বছর: ${formatNumberLocalized(result.statutoryCompletedYears, 'bn')} বছর)`,
      `ধরন: ${reasonLabel}`,
      ...(lifetimeStats
        ? [
            `লাইফটাইম রেকর্ড: উপস্থিতি ${maskCardValue(`${formatNumberLocalized(lifetimeStats.presentDays, 'bn')} দিন`, hiddenFields.lifetimePresent)} | ওটি ${maskCardValue(`${formatNumberLocalized(lifetimeStats.totalOtHours, 'bn', 1)} ঘণ্টা`, hiddenFields.lifetimeOtHours)} | নাইট ${maskCardValue(`${formatNumberLocalized(lifetimeStats.nightCount, 'bn')} টি`, hiddenFields.lifetimeNights)} | ওটি ও বিল আয় ${maskCardValue(formatCurrencyBDT(lifetimeStats.totalOtAndBillPay, 'bn', 0), hiddenFields.lifetimeOtPay)}`,
          ]
        : []),
      `----------------------------`,
      `সার্ভিস বেনিফিট / গ্র্যাচুইটি (${formatNumberLocalized(result.serviceBenefitDaysPerYear, 'bn')} দিন/বছর): ${maskBreak(formatCurrencyBDT(result.serviceBenefitAmount, 'bn', 0))}`,
      ...(result.noticePayAmount > 0
        ? [
            `নোটিশ পে (${formatNumberLocalized(result.noticePayDays, 'bn')} দিন): ${maskBreak(formatCurrencyBDT(result.noticePayAmount, 'bn', 0))}`,
          ]
        : []),
      `আইনগত অব্যবহৃত অর্জিত ছুটি নগদায়ন (${formatNumberLocalized(result.leaveEncashmentDays, 'bn', 1)} দিন): ${maskBreak(formatCurrencyBDT(result.leaveEncashmentAmount, 'bn', 0))}`,
      ...(result.voluntaryCompanyLeaveBenefitAmount > 0
        ? [
            `ঐচ্ছিক কোম্পানি / চুক্তিভিত্তিক ছুটির সুবিধা (নীতিভিত্তিক): ${maskBreak(formatCurrencyBDT(result.voluntaryCompanyLeaveBenefitAmount, 'bn', 0))}`,
          ]
        : []),
      `বকেয়া মজুরি (${formatNumberLocalized(result.pendingWorkedDays, 'bn')} দিন): ${maskBreak(formatCurrencyBDT(result.pendingWagesAmount, 'bn', 0))}`,
      `বকেয়া ওভারটাইম (${formatNumberLocalized(result.pendingOtHours, 'bn', 1)} ঘণ্টা): ${maskBreak(formatCurrencyBDT(result.pendingOtAmount, 'bn', 0))}`,
      ...(result.pendingAllowances > 0
        ? [
            `বকেয়া টিফিন/নাইট ও বোনাস: ${maskBreak(formatCurrencyBDT(result.pendingAllowances, 'bn', 0))}`,
          ]
        : []),
      ...(result.festivalBonusDue > 0
        ? [`বকেয়া উৎসব বোনাস: ${maskBreak(formatCurrencyBDT(result.festivalBonusDue, 'bn', 0))}`]
        : []),
      ...(result.providentFundDue > 0
        ? [
            `প্রভিডেন্ট ফান্ড (নিজ + মালিক): ${maskBreak(formatCurrencyBDT(result.providentFundDue, 'bn', 0))}`,
          ]
        : []),
      ...(result.totalDeductions > 0
        ? [`মোট কর্তন: ${maskBreak(`-${formatCurrencyBDT(result.totalDeductions, 'bn', 0)}`)}`]
        : []),
      `----------------------------`,
      `সর্বমোট প্রাপ্য (নিট): ${safeNet}`,
      `আইনগত সময়সীমা: চাকরি অবসানে বকেয়া মজুরি ও সকল চূড়ান্ত পাওনা ৩০ কর্মদিবসের মধ্যে পরিশোধ বাধ্যতামূলক (ধারা ৩০ ও ধারা ১২৩(২); নিয়মিত মাসিক মজুরি ৭ কর্মদিবস — ধারা ১২৩(১))।`,
    ];
    return lines.join('\n');
  }

  const lines = [
    `BetonHisab — Final Settlement Estimate (Bangladesh Labour Act, Amended 2026)`,
    `Worker: ${safeName} (ID: ${safeId})`,
    `Factory: ${safeFactory}`,
    ...(safeRole ? [`Role: ${safeRole}`] : []),
    ...(safeGender || safeBlood
      ? [
          [safeGender ? `Gender: ${safeGender}` : '', safeBlood ? `Blood Group: ${safeBlood}` : '']
            .filter(Boolean)
            .join(' | '),
        ]
      : []),
    `Joined: ${safeJoin} | Separation: ${safeExit}`,
    `Tenure: ${tenureText} (Counted Years: ${result.statutoryCompletedYears} yrs)`,
    `Reason: ${reasonLabel}`,
    ...(lifetimeStats
      ? [
          `Lifetime Summary: Present ${maskCardValue(`${lifetimeStats.presentDays}d`, hiddenFields.lifetimePresent)} | OT ${maskCardValue(`${lifetimeStats.totalOtHours}h`, hiddenFields.lifetimeOtHours)} | Nights ${maskCardValue(`${lifetimeStats.nightCount}`, hiddenFields.lifetimeNights)} | OT & Bills ${maskCardValue(formatCurrencyBDT(lifetimeStats.totalOtAndBillPay, 'en', 0), hiddenFields.lifetimeOtPay)}`,
        ]
      : []),
    `----------------------------`,
    `Service Benefit / Gratuity (${result.serviceBenefitDaysPerYear}d/yr): ${maskBreak(formatCurrencyBDT(result.serviceBenefitAmount, 'en', 0))}`,
    ...(result.noticePayAmount > 0
      ? [
          `Notice Pay (${result.noticePayDays} days): ${maskBreak(formatCurrencyBDT(result.noticePayAmount, 'en', 0))}`,
        ]
      : []),
    `Statutory Earned Leave Encashment (${result.leaveEncashmentDays} days): ${maskBreak(formatCurrencyBDT(result.leaveEncashmentAmount, 'en', 0))}`,
    ...(result.voluntaryCompanyLeaveBenefitAmount > 0
      ? [
          `Voluntary Company / Contractual Leave Benefit (Policy): ${maskBreak(formatCurrencyBDT(result.voluntaryCompanyLeaveBenefitAmount, 'en', 0))}`,
        ]
      : []),
    `Pending Salary (${result.pendingWorkedDays} days): ${maskBreak(formatCurrencyBDT(result.pendingWagesAmount, 'en', 0))}`,
    `Pending Overtime (${result.pendingOtHours} hrs): ${maskBreak(formatCurrencyBDT(result.pendingOtAmount, 'en', 0))}`,
    ...(result.pendingAllowances > 0
      ? [
          `Unpaid Snack/Night & Bonus: ${maskBreak(formatCurrencyBDT(result.pendingAllowances, 'en', 0))}`,
        ]
      : []),
    ...(result.festivalBonusDue > 0
      ? [`Due Festival Bonus: ${maskBreak(formatCurrencyBDT(result.festivalBonusDue, 'en', 0))}`]
      : []),
    ...(result.providentFundDue > 0
      ? [
          `Provident Fund (Own + Employer): ${maskBreak(formatCurrencyBDT(result.providentFundDue, 'en', 0))}`,
        ]
      : []),
    ...(result.totalDeductions > 0
      ? [`Total Deductions: ${maskBreak(`-${formatCurrencyBDT(result.totalDeductions, 'en', 0)}`)}`]
      : []),
    `----------------------------`,
    `Net Payable Settlement: ${safeNet}`,
    `Legal Deadline: All post-separation wages & final settlement dues are payable within 30 working days (Sec. 30 & Sec. 123(2); regular monthly wage cycle is 7 working days under Sec. 123(1)).`,
  ];
  return lines.join('\n');
}
