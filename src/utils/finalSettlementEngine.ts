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
  toFiniteNumberOrNull,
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
  type FestivalSec119WageBreakdown,
  evaluateFestivalHolidayDutyMonth,
  resolveSec119TwoDayCompensatoryWage,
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
  resolveCompensationForDate,
  resolveWeeklyOffDayForDate,
} from './workplaceSettingsResolver';
import { maskCardValue, type HiddenSettlementFields } from './settlementCardExport';

export type SeparationReason =
  | 'resignation'
  | 'retrenchment'
  | 'termination'
  | 'retirement'
  | 'discharge'
  | 'dismissal'
  | 'death';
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
export type LeaveEncashmentWageMode = SettlementWageBase | 'sec119';
export type EarnedLeaveSourceMode = 'hybrid' | 'tenure' | 'logs';
export type SettlementLawRegime = 'legacy_2006' | 'ordinance_2025' | 'amended_2026';
export type SettlementLawRegimeOverride = 'auto_by_date' | SettlementLawRegime;
export type SettlementLegalCoverage = 'labour_act_worker' | 'contract_employee' | 'unverified';
export type SettlementItemStatus =
  | 'confirmed'
  | 'estimated'
  | 'pending_confirmation'
  | 'insufficient_data'
  | 'not_applicable';
export type SettlementWageComponentStatus = 'confirmed_zero' | 'amount_entered' | 'unknown';
export type SettlementLineProvenance =
  | 'statutory'
  | 'gratuity_comparison'
  | 'contractual'
  | 'company_policy'
  | 'app_record'
  | 'user_entered'
  | 'estimated';

export interface SettlementLineItemSummary {
  key: string;
  direction: 'earning' | 'deduction';
  amount: number;
  status: SettlementItemStatus;
  provenance: SettlementLineProvenance;
  legalRef?: string;
}

/** Official statutory commencement dates for BLA 2006 reforms. */
export const BLA_2025_ORDINANCE_EFFECTIVE_DATE = '2025-11-17'; // Ordinance No. 65 of 2025
export const BLA_2026_ACT_EFFECTIVE_DATE = '2026-04-10'; // Act No. 43 of 2026

export function resolveSettlementLawRegime(
  separationDate: string,
  override: SettlementLawRegimeOverride = 'auto_by_date'
): { regime: SettlementLawRegime; effectiveDate: string } {
  if (override === 'legacy_2006') {
    return { regime: 'legacy_2006', effectiveDate: '2006-10-11' };
  }
  if (override === 'ordinance_2025') {
    return { regime: 'ordinance_2025', effectiveDate: BLA_2025_ORDINANCE_EFFECTIVE_DATE };
  }
  if (override === 'amended_2026') {
    return { regime: 'amended_2026', effectiveDate: BLA_2026_ACT_EFFECTIVE_DATE };
  }
  const clean = (separationDate ?? '').trim();
  if (!parseIsoDateParts(clean)) {
    return { regime: 'amended_2026', effectiveDate: BLA_2026_ACT_EFFECTIVE_DATE };
  }
  if (compareIsoDates(clean, BLA_2026_ACT_EFFECTIVE_DATE) >= 0) {
    return { regime: 'amended_2026', effectiveDate: BLA_2026_ACT_EFFECTIVE_DATE };
  }
  if (compareIsoDates(clean, BLA_2025_ORDINANCE_EFFECTIVE_DATE) >= 0) {
    return { regime: 'ordinance_2025', effectiveDate: BLA_2025_ORDINANCE_EFFECTIVE_DATE };
  }
  return { regime: 'legacy_2006', effectiveDate: '2006-10-11' };
}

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
  /** Optional ISO reference date to detect future-dated settlement projections. */
  todayIso?: string;
  basicWage: number;
  dearnessAllowance?: number;
  dearnessAllowanceStatus?: SettlementWageComponentStatus;
  /** BLA Sec. 2(45) & Sec. 119(1): optional ad-hoc or interim wage component. */
  adhocInterimWage?: number;
  adhocInterimWageStatus?: SettlementWageComponentStatus;
  grossSalary: number;
  hourlyOtRate: number;
  separationReason: SeparationReason;
  workerCategory?: WorkerCategory;
  /** Legal applicability under BLA Sec. 2(65). Defaults to 'labour_act_worker' for backward compatibility. */
  legalCoverage?: SettlementLegalCoverage;
  /** Optional law regime override; defaults to date-effective resolution from separationDate. */
  lawRegimeOverride?: SettlementLawRegimeOverride;
  /** BLA Sec. 20(3)/16(7): when retrenchment skips notice under Sec. 16(7), +15 days' additional wages apply. */
  noticeExceptionSec16_7?: boolean;
  /** BLA Sec. 23(3) vs Sec. 23(4)(b)/(g): true if excluded gross misconduct, false if confirmed eligible, undefined if pending review. */
  dismissalGrossMisconductExcluded?: boolean;
  /** BLA Sec. 19: true when death occurred due to workplace accident / on duty (45d/yr vs 30d/yr). */
  deathOnDuty?: boolean;
  /** BLA Sec. 19: additional retirement benefit status (separate from death compensation). Defaults to 'unknown' when separationReason === 'death'. */
  deathRetirementBenefitStatus?: SettlementWageComponentStatus;
  /** BLA Sec. 19: user-entered additional retirement benefit amount (BDT). Never fabricated or duplicated from PF/gratuity. */
  deathRetirementBenefitAmount?: number;
  noticeServedOrGiven: boolean;
  noticeServedDays?: number;
  noticePayWageBase?: SettlementWageBase;
  leaveEncashmentWageBase?: SettlementWageBase;
  /** Optional Sec. 119(1) mode using preceding-month actual worked-day average wage. */
  leaveEncashmentWageMode?: LeaveEncashmentWageMode;
  sec119LeaveWageInput?: FestivalSec119WageBasisInput | null;
  gratuityPolicy: GratuityPolicy;
  /** Explicit contractual / company-policy service benefit (used for staff or higher company policy). */
  contractualServiceBenefitAmount?: number;
  unavailedEarnedLeaveDays: number;
  /** Previously encashed earned leave days deducted to prevent double-counting. */
  alreadyEncashedLeaveDays?: number;
  voluntaryCompanyLeaveBenefitAmount?: number;
  pendingWorkedDays: number;
  pendingOtHours: number;
  /** Optional authoritative recognized pure OT pay from reconcileAppDataForSettlement(). When provided, avoids recalculating stored/historical OT using the current hourly rate. */
  pendingOtAmount?: number;
  pendingAllowances?: number;
  uncertainOtDates?: string[];
  festivalBonusDue?: number;
  /** Previously paid festival bonus deducted to prevent double-counting. */
  alreadyPaidFestivalBonus?: number;
  /** Other explicitly confirmed statutory or contractual dues. */
  confirmedOtherDues?: number;
  providentFundDue?: number;
  pfEmployeeContribution?: number;
  pfEmployerContribution?: number;
  advanceDeduction?: number;
  outstandingLoanDeduction?: number;
  otherDeduction?: number;
}

export interface FinalSettlementResult {
  isValidRange: boolean;
  isFutureProjection: boolean;
  lawRegime: SettlementLawRegime;
  lawEffectiveDate: string;
  legalCoverage: SettlementLegalCoverage;
  tenure: ServiceTenure;
  /** Completed full years of continuous service used for tier/band selection (before >6m rounding). */
  serviceYearsForBand: number;
  /** True ONLY when the applicable statutory provision or Sec. 2(10) gratuity counts >6 months as a full year. */
  sixMonthRuleApplies: boolean;
  statutoryCompletedYears: number;
  roundedUpBySixMonthRule: boolean;
  workerCategory: WorkerCategory;
  serviceBenefitEligible: boolean;
  serviceBenefitStatus: SettlementItemStatus;
  serviceBenefitBasis: 'statutory' | 'gratuity_comparison' | 'contractual' | 'none';
  serviceBenefitDaysPerYear: number;
  statutoryOnlyBenefitAmount: number;
  statutoryGratuityAmount: number;
  contractualServiceBenefitAmount: number;
  serviceBenefitAmount: number;
  dearnessAllowance: number;
  dearnessAllowanceStatus: SettlementWageComponentStatus;
  adhocInterimWage: number;
  adhocInterimWageStatus: SettlementWageComponentStatus;
  statutoryBasicBase: number;
  statutoryWageBasisVerified: boolean;
  wageBasisWarnings: string[];
  /** BLA Sec. 19 additional retirement benefit (separate from death compensation). */
  deathRetirementBenefitInputStatus: SettlementWageComponentStatus;
  deathRetirementBenefitStatus: SettlementItemStatus;
  deathRetirementBenefitAmount: number;
  hasPendingDeathRetirementBenefit: boolean;
  deathRetirementBenefitWarning: string | null;
  requiredNoticeDays: number;
  noticeServedDays: number;
  noticeShortfallDays: number;
  noticeExceptionSec16_7: boolean;
  sec16_7ExtraPayDays: number;
  sec16_7ExtraPayAmount: number;
  noticePayWageBase: SettlementWageBase;
  noticePayDays: number;
  noticePayAmount: number;
  resignationNoticeDeductionDays: number;
  resignationNoticeDeduction: number;
  statutoryEarnedLeaveEligibility: StatutoryEarnedLeaveEligibilityStatus;
  statutoryEarnedLeaveEligible: boolean;
  leaveEncashmentWageBase: SettlementWageBase;
  leaveEncashmentWageMode: LeaveEncashmentWageMode;
  leaveEncashmentStatus: SettlementItemStatus;
  leaveEncashmentDailyRate: number | null;
  leaveEncashmentDenominatorDays: number | null;
  leaveEncashmentSource: 'sec119_verified' | 'policy_gross_30' | 'policy_basic_da_30' | 'insufficient_data' | 'not_applicable';
  alreadyEncashedLeaveDays: number;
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
  alreadyPaidFestivalBonus: number;
  confirmedOtherDues: number;
  pfEmployeeContribution: number;
  pfEmployerContribution: number;
  providentFundDue: number;
  advanceDeduction: number;
  outstandingLoanDeduction: number;
  otherDeduction: number;
  totalEarnings: number;
  totalDeductions: number;
  /** Exact signed difference (totalEarnings - totalDeductions), preserved even when negative. */
  rawNetSettlement: number;
  /** Excess deduction amount when totalDeductions > totalEarnings (0 otherwise). */
  excessDeductionAmount: number;
  hasExcessDeduction: boolean;
  /** Clamped payable amount (Math.max(0, rawNetSettlement)) for backward compatibility. */
  netSettlement: number;
  confirmedEarnings: number;
  estimatedEarnings: number;
  pendingEarnings: number;
  confirmedDeductions: number;
  estimatedDeductions: number;
  /** Net confirmed amount ONLY — never silently includes estimated or pending_confirmation amounts. */
  confirmedNetSettlement: number;
  lineItems: SettlementLineItemSummary[];
  paymentDeadlineWorkingDays: number;
  wagesPaymentDeadlineWorkingDays: number;
  legalSectionRef: string;
}

const LEGAL_SECTIONS_BY_REGIME: Record<
  SettlementLawRegime,
  Record<SeparationReason, string>
> = {
  legacy_2006: {
    resignation: 'BLA 2006 Sec. 27(4), 30, 117 & 123(2)',
    retrenchment: 'BLA 2006 Sec. 20, 30, 117 & 123(2)',
    termination: 'BLA 2006 Sec. 26, 30, 117 & 123(2)',
    retirement: 'BLA 2006 Sec. 28, 30, 117 & 123(2)',
    discharge: 'BLA 2006 Sec. 22, 30, 117 & 123(2)',
    dismissal: 'BLA 2006 Sec. 23, 24, 30 & 123(2)',
    death: 'BLA 2006 Sec. 19, 30, 117 & 123(2)',
  },
  ordinance_2025: {
    resignation: 'BLA (Ord. 2025) Sec. 27(4), 30, 117 & 123(2)',
    retrenchment: 'BLA (Ord. 2025) Sec. 20, 30, 117 & 123(2)',
    termination: 'BLA (Ord. 2025) Sec. 26, 30, 117 & 123(2)',
    retirement: 'BLA (Ord. 2025) Sec. 28, 30, 117 & 123(2)',
    discharge: 'BLA (Ord. 2025) Sec. 22, 30, 117 & 123(2)',
    dismissal: 'BLA (Ord. 2025) Sec. 23, 24, 30 & 123(2)',
    death: 'BLA (Ord. 2025) Sec. 19, 30, 117 & 123(2)',
  },
  amended_2026: {
    resignation: 'BLA (Act 43/2026) Sec. 27(4), 30, 117 & 123(2)',
    retrenchment: 'BLA (Act 43/2026) Sec. 20, 30, 117 & 123(2)',
    termination: 'BLA (Act 43/2026) Sec. 26, 30, 117 & 123(2)',
    retirement: 'BLA (Act 43/2026) Sec. 28, 30, 117 & 123(2)',
    discharge: 'BLA (Act 43/2026) Sec. 22, 30, 117 & 123(2)',
    dismissal: 'BLA (Act 43/2026) Sec. 23(3), 24, 30 & 123(2)',
    death: 'BLA (Act 43/2026) Sec. 19, 30, 117 & 123(2)',
  },
};

/**
 * Reason-specific notice resolver under Bangladesh Labour Act 2006 (as amended 2025/2026):
 * - Retirement (Sec. 28), Discharge (Sec. 22), Dismissal (Sec. 23), Death (Sec. 19): 0 notice days.
 * - Resignation (Sec. 27): Permanent = 60d, Temporary monthly = 30d, Temporary other = 14d.
 * - Retrenchment (Sec. 20): 30d for ANY worker with 1+ yr continuous service (temporary included!);
 *   0 notice if Sec. 20(3)/16(7) exception applies (replaced by 15d extra wages).
 * - Termination simpliciter (Sec. 26): Permanent monthly = 120d, Permanent other = 60d,
 *   Temporary monthly = 30d, Temporary other = 14d.
 * - Contract employees outside verified Labour Act worker coverage: 0 statutory notice days.
 */
export function resolveRequiredNoticeDays(
  reason: SeparationReason,
  workerCategory: WorkerCategory = 'permanent_monthly',
  options?: {
    tenureYears?: number;
    noticeExceptionSec16_7?: boolean;
    legalCoverage?: SettlementLegalCoverage;
  }
): number {
  if (options?.legalCoverage === 'contract_employee') return 0;
  if (
    reason === 'retirement' ||
    reason === 'discharge' ||
    reason === 'dismissal' ||
    reason === 'death'
  ) {
    return 0;
  }
  if (reason === 'resignation') {
    if (workerCategory === 'temporary_other') return 14;
    if (workerCategory === 'temporary_monthly' || workerCategory === 'temporary') return 30;
    return 60;
  }
  if (reason === 'retrenchment') {
    if (options?.noticeExceptionSec16_7) return 0;
    // BLA Sec. 20(2)(a): applies to any worker with >= 1 year continuous service
    if (typeof options?.tenureYears === 'number' && options.tenureYears < 1) {
      return 0;
    }
    return 30;
  }
  // Employer termination (Sec. 26)
  if (workerCategory === 'temporary_other') return 14;
  if (workerCategory === 'temporary_monthly' || workerCategory === 'temporary') return 30;
  if (workerCategory === 'permanent_other') return 60;
  return 120;
}

/**
 * Reason-specific service-benefit eligibility resolver.
 * Never applies a blanket temporary-worker exclusion to Sec. 20 retrenchment, Sec. 22 discharge,
 * or Sec. 19 death compensation.
 */
export function resolveServiceBenefitEligibility(params: {
  isValidRange: boolean;
  reason: SeparationReason;
  workerCategory: WorkerCategory;
  tenureYears: number;
  lawRegime: SettlementLawRegime;
  legalCoverage: SettlementLegalCoverage;
  dismissalGrossMisconductExcluded?: boolean;
}): {
  eligible: boolean;
  status: SettlementItemStatus;
  reasonCode: string;
} {
  const {
    isValidRange,
    reason,
    workerCategory,
    tenureYears,
    lawRegime,
    legalCoverage,
    dismissalGrossMisconductExcluded,
  } = params;
  if (!isValidRange) {
    return { eligible: false, status: 'insufficient_data', reasonCode: 'invalid_date_range' };
  }
  if (legalCoverage === 'contract_employee') {
    return { eligible: false, status: 'not_applicable', reasonCode: 'contract_employee_non_statutory' };
  }
  if (legalCoverage === 'unverified') {
    return { eligible: false, status: 'pending_confirmation', reasonCode: 'unverified_legal_coverage' };
  }

  const isTemp = isTemporaryWorkerCategory(workerCategory);

  if (reason === 'retrenchment' || reason === 'discharge') {
    if (tenureYears < 1) {
      return { eligible: false, status: 'not_applicable', reasonCode: 'under_1_year' };
    }
    return { eligible: true, status: 'confirmed', reasonCode: 'eligible_any_worker_1yr' };
  }

  if (reason === 'death') {
    const minYears = lawRegime === 'legacy_2006' ? 2 : 1;
    if (tenureYears < minYears) {
      return { eligible: false, status: 'not_applicable', reasonCode: `under_${minYears}_year` };
    }
    return { eligible: true, status: 'confirmed', reasonCode: 'eligible_sec19_death' };
  }

  if (reason === 'dismissal') {
    if (lawRegime === 'legacy_2006') {
      return { eligible: false, status: 'not_applicable', reasonCode: 'legacy_dismissal_no_severance' };
    }
    if (tenureYears < 1) {
      return { eligible: false, status: 'not_applicable', reasonCode: 'under_1_year' };
    }
    if (dismissalGrossMisconductExcluded === true) {
      return { eligible: false, status: 'not_applicable', reasonCode: 'gross_misconduct_excluded' };
    }
    if (dismissalGrossMisconductExcluded === false) {
      return { eligible: true, status: 'confirmed', reasonCode: 'eligible_sec23_3_dismissal' };
    }
    return {
      eligible: true,
      status: 'pending_confirmation',
      reasonCode: 'dismissal_misconduct_review_required',
    };
  }

  // Resignation (Sec. 27(4)), Termination simpliciter (Sec. 26(4)), Retirement (Sec. 28)
  if (isTemp) {
    return { eligible: false, status: 'not_applicable', reasonCode: 'temporary_worker_excluded' };
  }
  if (tenureYears < 1) {
    return { eligible: false, status: 'not_applicable', reasonCode: 'under_1_year' };
  }
  if (reason === 'resignation' && lawRegime === 'legacy_2006' && tenureYears < 5) {
    return { eligible: false, status: 'not_applicable', reasonCode: 'legacy_resignation_under_5_years' };
  }
  return { eligible: true, status: 'confirmed', reasonCode: 'eligible_permanent' };
}

/**
 * Computes statutory days per year for a given separation reason and law regime.
 * Sec. 27(4) resignation tier (Ordinance 2025 & Act 43/2026) evaluates total continuous service
 * duration (including months & days), NOT floored completed years, while payable years remain
 * completed full years only unless Sec. 2(10) gratuity comparison applies.
 * Gratuity comparison (Sec. 2(10)) is evaluated separately so the two alternatives are NEVER summed.
 */
function resolveStatutoryDaysPerYear(params: {
  reason: SeparationReason;
  lawRegime: SettlementLawRegime;
  tenure: ServiceTenure;
  deathOnDuty?: boolean;
}): number {
  const { reason, lawRegime, tenure, deathOnDuty } = params;
  if (reason === 'resignation') {
    if (lawRegime === 'legacy_2006') {
      if (tenure.years >= 10) return 30;
      if (tenure.years >= 5) return 14;
      return 0;
    }
    // Ordinance 2025 & Act No. 43 of 2026 Sec. 27(4):
    // <= 3 yrs (incl. exact 3y 0m 0d) => 7d/yr; > 3 yrs (even 3y 0m 1d) and < 10 yrs => 15d/yr; >= 10 yrs => 30d/yr
    const strictlyMoreThanThreeYears =
      tenure.years > 3 || (tenure.years === 3 && (tenure.months > 0 || tenure.days > 0));
    if (tenure.years >= 10) return 30;
    if (strictlyMoreThanThreeYears) return 15;
    return 7;
  }
  if (reason === 'dismissal') {
    return lawRegime === 'legacy_2006' ? 0 : 15;
  }
  if (reason === 'death') {
    return deathOnDuty ? 45 : 30;
  }
  // Retrenchment (Sec. 20), Discharge (Sec. 22), Termination (Sec. 26), Retirement (Sec. 28)
  return 30;
}

function resolveGratuityDaysPerYear(policy: GratuityPolicy, gratuityYears: number): number {
  if (policy === 'gratuity_45') return 45;
  if (policy === 'gratuity_30') return 30;
  if (policy === 'gratuity_auto') return gratuityYears >= 10 ? 45 : 30;
  return 0;
}

export function calculateFinalSettlement(input: FinalSettlementInput): FinalSettlementResult {
  const safeBasic = Math.max(0, Number.isFinite(input.basicWage) ? input.basicWage : 0);
  const safeDearness = Math.max(
    0,
    Number.isFinite(input.dearnessAllowance ?? 0) ? (input.dearnessAllowance ?? 0) : 0
  );
  const safeAdhoc = Math.max(
    0,
    Number.isFinite(input.adhocInterimWage ?? 0) ? (input.adhocInterimWage ?? 0) : 0
  );
  const statutoryBasicBase = roundCurrency(safeBasic + safeDearness + safeAdhoc);

  const dearnessAllowanceStatus: SettlementWageComponentStatus =
    input.dearnessAllowanceStatus ?? 'unknown';
  const adhocInterimWageStatus: SettlementWageComponentStatus =
    input.adhocInterimWageStatus ?? 'unknown';

  const wageBasisWarnings: string[] = [];
  if (dearnessAllowanceStatus === 'unknown') {
    wageBasisWarnings.push('dearness_allowance_unknown');
  }
  if (adhocInterimWageStatus === 'unknown') {
    wageBasisWarnings.push('adhoc_interim_wage_unknown');
  }
  if (dearnessAllowanceStatus === 'confirmed_zero' && safeDearness > 0) {
    wageBasisWarnings.push('dearness_allowance_contradicts_confirmed_zero');
  }
  if (adhocInterimWageStatus === 'confirmed_zero' && safeAdhoc > 0) {
    wageBasisWarnings.push('adhoc_interim_contradicts_confirmed_zero');
  }
  if (dearnessAllowanceStatus === 'amount_entered' && safeDearness <= 0) {
    wageBasisWarnings.push('dearness_allowance_amount_missing');
  }
  if (adhocInterimWageStatus === 'amount_entered' && safeAdhoc <= 0) {
    wageBasisWarnings.push('adhoc_interim_wage_amount_missing');
  }
  const statutoryWageBasisVerified =
    safeBasic > 0 && wageBasisWarnings.length === 0;

  const safeGross = Math.max(0, Number.isFinite(input.grossSalary) ? input.grossSalary : 0);
  const safeOtRate = Math.max(0, Number.isFinite(input.hourlyOtRate) ? input.hourlyOtRate : 0);
  const { regime: lawRegime, effectiveDate: lawEffectiveDate } = resolveSettlementLawRegime(
    input.separationDate,
    input.lawRegimeOverride ?? 'auto_by_date'
  );
  const legalCoverage: SettlementLegalCoverage = input.legalCoverage ?? 'labour_act_worker';
  const isFutureProjection = Boolean(
    input.todayIso &&
      parseIsoDateParts(input.todayIso) &&
      parseIsoDateParts(input.separationDate) &&
      compareIsoDates(input.separationDate, input.todayIso) > 0
  );

  const elEligibility = resolveStatutoryEarnedLeaveEligibility({
    joinDate: input.joinDate,
    separationDate: input.separationDate,
  });
  const alreadyEncashedLeaveDays = Math.max(
    0,
    Number.isFinite(input.alreadyEncashedLeaveDays ?? 0)
      ? (input.alreadyEncashedLeaveDays ?? 0)
      : 0
  );
  const requestedLeaveDays = Math.max(
    0,
    Math.min(120, Number.isFinite(input.unavailedEarnedLeaveDays) ? input.unavailedEarnedLeaveDays : 0)
  );
  // BLA Sec. 117(1): Statutory Earned Leave encashment requires valid join date, 12+ completed months, and Labour Act worker coverage.
  const statutoryElAllowed =
    elEligibility.isEligible && legalCoverage === 'labour_act_worker';
  const safeLeaveDays = statutoryElAllowed
    ? roundCurrency(Math.max(0, requestedLeaveDays - alreadyEncashedLeaveDays))
    : 0;
  // Separate voluntary company/contractual benefit (user-entered BDT amount; never feeds into statutory EL days).
  const safeVoluntaryLeaveBenefit = normalizeNonNegativeCurrency(
    input.voluntaryCompanyLeaveBenefitAmount
  );
  const safeContractualBenefit = normalizeNonNegativeCurrency(
    input.contractualServiceBenefitAmount
  );
  const safeWorkedDays = Math.max(
    0,
    Math.min(365, Number.isFinite(input.pendingWorkedDays) ? input.pendingWorkedDays : 0)
  );
  const safeOtHours = Math.max(0, Number.isFinite(input.pendingOtHours) ? input.pendingOtHours : 0);
  const safeAllowances = normalizeNonNegativeCurrency(input.pendingAllowances);
  const safeAlreadyPaidFestival = normalizeNonNegativeCurrency(input.alreadyPaidFestivalBonus);
  const safeFestivalDue = roundCurrency(
    Math.max(0, normalizeNonNegativeCurrency(input.festivalBonusDue) - safeAlreadyPaidFestival)
  );
  const safeConfirmedOtherDues = normalizeNonNegativeCurrency(input.confirmedOtherDues);

  const hasPfSplit =
    typeof input.pfEmployeeContribution === 'number' ||
    typeof input.pfEmployerContribution === 'number';
  const pfEmployeeContribution = normalizeNonNegativeCurrency(input.pfEmployeeContribution);
  const pfEmployerContribution = normalizeNonNegativeCurrency(input.pfEmployerContribution);
  const safeProvidentFund = hasPfSplit
    ? roundCurrency(pfEmployeeContribution + pfEmployerContribution)
    : normalizeNonNegativeCurrency(input.providentFundDue);

  const safeAdvance = normalizeNonNegativeCurrency(input.advanceDeduction);
  const safeOutstandingLoan = normalizeNonNegativeCurrency(input.outstandingLoanDeduction);
  const safeOtherDeduction = normalizeNonNegativeCurrency(input.otherDeduction);

  const workerCategory: WorkerCategory = input.workerCategory ?? 'permanent_monthly';
  const noticePayWageBase: SettlementWageBase =
    input.noticePayWageBase === 'gross' ? 'gross' : 'basic_da';
  const leaveEncashmentWageMode: LeaveEncashmentWageMode =
    input.leaveEncashmentWageMode ??
    (input.leaveEncashmentWageBase === 'basic_da' ? 'basic_da' : 'gross');
  const leaveEncashmentWageBase: SettlementWageBase =
    leaveEncashmentWageMode === 'basic_da' ? 'basic_da' : 'gross';

  const tenure = elEligibility.tenure;
  const isValidRange = tenure.isValid;

  const eligibility = resolveServiceBenefitEligibility({
    isValidRange,
    reason: input.separationReason,
    workerCategory,
    tenureYears: tenure.years,
    lawRegime,
    legalCoverage,
    dismissalGrossMisconductExcluded: input.dismissalGrossMisconductExcluded,
  });

  // Strict statutory "part thereof exceeding six months" rule (Sec. 2(10), 19, 20(2)(c), 22, 26(4), 28).
  // Sec. 27(4) resignation wording refers to "each completed year of continuous service" (no auto round-up unless gratuity comparison applies).
  const strictlyExceedsSixMonths =
    tenure.months > 6 || (tenure.months === 6 && tenure.days > 0);
  const sixMonthAppliesToStatutoryReason =
    input.separationReason !== 'resignation' && input.separationReason !== 'dismissal';
  const serviceYearsForBand = isValidRange ? tenure.years : 0;
  const statutoryYearsCount = eligibility.eligible
    ? tenure.years + (sixMonthAppliesToStatutoryReason && strictlyExceedsSixMonths ? 1 : 0)
    : 0;
  // Sec. 2(10) gratuity ALWAYS rounds up strictly exceeding six months.
  const gratuityYearsCount = eligibility.eligible
    ? tenure.years + (strictlyExceedsSixMonths ? 1 : 0)
    : 0;

  const dailyBasic = statutoryBasicBase / 30;
  const dailyGross = safeGross / 30;

  const statutoryDaysPerYear = eligibility.eligible
    ? resolveStatutoryDaysPerYear({
        reason: input.separationReason,
        lawRegime,
        tenure,
        deathOnDuty: input.deathOnDuty,
      })
    : 0;
  const statutoryOnlyBenefitAmount = eligibility.eligible
    ? roundCurrency(dailyBasic * statutoryDaysPerYear * statutoryYearsCount)
    : 0;

  // Evaluate gratuity separately (NEVER sum statutory compensation + gratuity together).
  const gratuityDaysPerYear = eligibility.eligible
    ? resolveGratuityDaysPerYear(input.gratuityPolicy, gratuityYearsCount)
    : 0;
  const statutoryGratuityAmount = eligibility.eligible
    ? roundCurrency(dailyBasic * gratuityDaysPerYear * gratuityYearsCount)
    : 0;

  const useGratuityWinner =
    eligibility.eligible &&
    input.gratuityPolicy !== 'statutory' &&
    statutoryGratuityAmount > statutoryOnlyBenefitAmount;

  const serviceBenefitEligible = eligibility.eligible;
  const roundedUpBySixMonthRule = useGratuityWinner
    ? strictlyExceedsSixMonths
    : eligibility.eligible && sixMonthAppliesToStatutoryReason && strictlyExceedsSixMonths;
  const sixMonthRuleApplies = useGratuityWinner
    ? true
    : sixMonthAppliesToStatutoryReason;
  const statutoryCompletedYears = useGratuityWinner ? gratuityYearsCount : statutoryYearsCount;
  const serviceBenefitDaysPerYear = useGratuityWinner ? gratuityDaysPerYear : statutoryDaysPerYear;
  const statutoryWinnerAmount = useGratuityWinner
    ? statutoryGratuityAmount
    : statutoryOnlyBenefitAmount;

  let serviceBenefitAmount = statutoryWinnerAmount;
  let serviceBenefitBasis: FinalSettlementResult['serviceBenefitBasis'] = useGratuityWinner
    ? 'gratuity_comparison'
    : eligibility.eligible
      ? 'statutory'
      : 'none';
  let serviceBenefitStatus: SettlementItemStatus = eligibility.status;

  if (safeContractualBenefit > 0 && legalCoverage !== 'labour_act_worker') {
    serviceBenefitAmount = safeContractualBenefit;
    serviceBenefitBasis = 'contractual';
    serviceBenefitStatus = 'confirmed';
  } else if (
    safeContractualBenefit > statutoryWinnerAmount &&
    legalCoverage === 'labour_act_worker'
  ) {
    // Explicit contractual/company policy better than statutory minimum
    serviceBenefitAmount = safeContractualBenefit;
    serviceBenefitBasis = 'contractual';
    serviceBenefitStatus = 'confirmed';
  } else if (serviceBenefitAmount > 0 && !statutoryWageBasisVerified && serviceBenefitStatus === 'confirmed') {
    serviceBenefitStatus = 'pending_confirmation';
  }

  const noticeExceptionSec16_7 =
    input.separationReason === 'retrenchment' && Boolean(input.noticeExceptionSec16_7);
  const requiredNoticeDays = resolveRequiredNoticeDays(input.separationReason, workerCategory, {
    tenureYears: tenure.years,
    noticeExceptionSec16_7,
    legalCoverage,
  });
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

  let sec16_7ExtraPayDays = 0;
  let sec16_7ExtraPayAmount = 0;
  if (
    isValidRange &&
    noticeExceptionSec16_7 &&
    legalCoverage === 'labour_act_worker' &&
    tenure.years >= 1
  ) {
    // BLA Sec. 20(3) proviso: when retrenchment follows Sec. 16(7), pay 15 days' additional wages instead of 30d notice.
    sec16_7ExtraPayDays = 15;
    sec16_7ExtraPayAmount = roundCurrency(
      (noticePayWageBase === 'gross' ? dailyGross : dailyBasic) * 15
    );
  }

  let noticePayDays = 0;
  let noticePayAmount = 0;
  let resignationNoticeDeductionDays = 0;
  let resignationNoticeDeduction = 0;

  if (isValidRange && noticeShortfallDays > 0 && legalCoverage === 'labour_act_worker') {
    if (input.separationReason === 'retrenchment' || input.separationReason === 'termination') {
      noticePayDays = noticeShortfallDays;
      const noticeRate = noticePayWageBase === 'gross' ? dailyGross : dailyBasic;
      noticePayAmount =
        noticePayDays === 30 && noticePayWageBase === 'gross'
          ? roundCurrency(safeGross)
          : roundCurrency(noticeRate * noticePayDays);
    } else if (input.separationReason === 'resignation') {
      resignationNoticeDeductionDays = noticeShortfallDays;
      // Under BLA Sec. 27, worker notice shortfall deduction is calculated on statutory basic wage base.
      resignationNoticeDeduction = roundCurrency(dailyBasic * resignationNoticeDeductionDays);
    }
  }

  // Earned Leave encashment — reuse Sec. 119(1) calculator from festivalHolidayEngine when selected
  let leaveEncashmentAmount = 0;
  let leaveEncashmentStatus: SettlementItemStatus = statutoryElAllowed
    ? 'estimated'
    : legalCoverage === 'unverified'
      ? 'pending_confirmation'
      : 'not_applicable';
  let leaveEncashmentDailyRate: number | null = null;
  let leaveEncashmentDenominatorDays: number | null = null;
  let leaveEncashmentSource: FinalSettlementResult['leaveEncashmentSource'] = 'not_applicable';

  if (statutoryElAllowed && safeLeaveDays > 0) {
    if (leaveEncashmentWageMode === 'sec119') {
      const sec119Res: FestivalSec119WageBreakdown = resolveSec119TwoDayCompensatoryWage({
        festivalDate: input.separationDate,
        input: input.sec119LeaveWageInput ?? null,
      });
      if (sec119Res.status === 'verified_statutory' && sec119Res.dailyAverageWage !== null) {
        leaveEncashmentDailyRate = sec119Res.dailyAverageWage;
        leaveEncashmentDenominatorDays = sec119Res.denominatorActualWorkedDays;
        leaveEncashmentAmount = roundCurrency(sec119Res.dailyAverageWage * safeLeaveDays);
        leaveEncashmentStatus = 'confirmed';
        leaveEncashmentSource = 'sec119_verified';
      } else {
        leaveEncashmentAmount = 0;
        leaveEncashmentStatus = 'insufficient_data';
        leaveEncashmentSource = 'insufficient_data';
      }
    } else if (leaveEncashmentWageMode === 'basic_da') {
      leaveEncashmentDailyRate = roundCurrency(dailyBasic);
      leaveEncashmentDenominatorDays = 30;
      leaveEncashmentAmount = roundCurrency(dailyBasic * safeLeaveDays);
      leaveEncashmentStatus = 'estimated';
      leaveEncashmentSource = 'policy_basic_da_30';
    } else {
      leaveEncashmentDailyRate = roundCurrency(dailyGross);
      leaveEncashmentDenominatorDays = 30;
      leaveEncashmentAmount = roundCurrency(dailyGross * safeLeaveDays);
      leaveEncashmentStatus = 'estimated';
      leaveEncashmentSource = 'policy_gross_30';
    }
  } else if (statutoryElAllowed && safeLeaveDays === 0) {
    leaveEncashmentStatus = 'not_applicable';
    leaveEncashmentSource = 'not_applicable';
  }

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

  // BLA Sec. 19: Death compensation is payable IN ADDITION to the retirement benefit the deceased
  // would have received had they retired from service. Keep strictly separate — never fabricate
  // or duplicate PF/gratuity/other dues.
  const deathRetirementBenefitInputStatus: SettlementWageComponentStatus =
    input.deathRetirementBenefitStatus ?? 'unknown';
  const rawDeathRetirementAmt = normalizeNonNegativeCurrency(input.deathRetirementBenefitAmount);
  let deathRetirementBenefitStatus: SettlementItemStatus = 'not_applicable';
  let deathRetirementBenefitAmount = 0;
  let hasPendingDeathRetirementBenefit = false;
  let deathRetirementBenefitWarning: string | null = null;

  if (input.separationReason === 'death') {
    if (deathRetirementBenefitInputStatus === 'confirmed_zero') {
      if (rawDeathRetirementAmt > 0) {
        deathRetirementBenefitStatus = 'pending_confirmation';
        deathRetirementBenefitAmount = 0;
        hasPendingDeathRetirementBenefit = true;
        deathRetirementBenefitWarning = 'death_retirement_benefit_contradicts_confirmed_zero';
      } else {
        deathRetirementBenefitStatus = 'confirmed';
        deathRetirementBenefitAmount = 0;
        hasPendingDeathRetirementBenefit = false;
      }
    } else if (deathRetirementBenefitInputStatus === 'amount_entered') {
      if (rawDeathRetirementAmt > 0) {
        deathRetirementBenefitStatus = 'confirmed';
        deathRetirementBenefitAmount = rawDeathRetirementAmt;
        hasPendingDeathRetirementBenefit = false;
      } else {
        deathRetirementBenefitStatus = 'pending_confirmation';
        deathRetirementBenefitAmount = 0;
        hasPendingDeathRetirementBenefit = true;
        deathRetirementBenefitWarning = 'death_retirement_benefit_amount_missing';
      }
    } else {
      deathRetirementBenefitStatus = 'pending_confirmation';
      deathRetirementBenefitAmount = 0;
      hasPendingDeathRetirementBenefit = true;
    }
  }

  // Build typed line-item summary separating confirmed / estimated / pending_confirmation / insufficient_data
  const lineItems: SettlementLineItemSummary[] = [
    {
      key: 'service_benefit',
      direction: 'earning',
      amount: serviceBenefitAmount,
      status: serviceBenefitStatus,
      provenance:
        serviceBenefitBasis === 'contractual'
          ? 'contractual'
          : serviceBenefitBasis === 'gratuity_comparison'
            ? 'gratuity_comparison'
            : 'statutory',
      legalRef: LEGAL_SECTIONS_BY_REGIME[lawRegime][input.separationReason],
    },
  ];
  if (input.separationReason === 'death') {
    lineItems.push({
      key: 'death_retirement_benefit',
      direction: 'earning',
      amount: deathRetirementBenefitAmount,
      status: deathRetirementBenefitStatus,
      provenance:
        deathRetirementBenefitStatus === 'pending_confirmation' ? 'statutory' : 'user_entered',
      legalRef: 'BLA Sec. 19',
    });
  }
  if (noticePayAmount > 0) {
    lineItems.push({
      key: 'notice_pay',
      direction: 'earning',
      amount: noticePayAmount,
      status: statutoryWageBasisVerified ? 'confirmed' : 'pending_confirmation',
      provenance: 'statutory',
    });
  }
  if (sec16_7ExtraPayAmount > 0) {
    lineItems.push({
      key: 'sec16_7_extra_pay',
      direction: 'earning',
      amount: sec16_7ExtraPayAmount,
      status: statutoryWageBasisVerified ? 'confirmed' : 'pending_confirmation',
      provenance: 'statutory',
      legalRef: 'BLA Sec. 20(3) / Sec. 16(7)',
    });
  }
  lineItems.push({
    key: 'leave_encashment',
    direction: 'earning',
    amount: leaveEncashmentAmount,
    status: leaveEncashmentStatus,
    provenance:
      leaveEncashmentSource === 'sec119_verified' ||
      leaveEncashmentSource === 'insufficient_data'
        ? 'statutory'
        : 'estimated',
    legalRef: 'BLA Sec. 117 & Sec. 119(1)',
  });
  if (safeVoluntaryLeaveBenefit > 0) {
    lineItems.push({
      key: 'voluntary_leave_benefit',
      direction: 'earning',
      amount: safeVoluntaryLeaveBenefit,
      status: 'confirmed',
      provenance: 'company_policy',
    });
  }
  if (pendingWagesAmount > 0) {
    lineItems.push({
      key: 'pending_wages',
      direction: 'earning',
      amount: pendingWagesAmount,
      status: 'estimated',
      provenance: 'app_record',
    });
  }
  if (pendingOtAmount > 0) {
    const otStatus: SettlementItemStatus =
      pendingOtAmountSource === 'authoritative_resolved' && uncertainOtDates.length === 0
        ? 'confirmed'
        : uncertainOtDates.length > 0
          ? 'pending_confirmation'
          : 'estimated';
    const otProvenance: SettlementLineProvenance =
      pendingOtAmountSource === 'authoritative_resolved' ? 'app_record' : 'estimated';
    lineItems.push({
      key: 'pending_ot',
      direction: 'earning',
      amount: pendingOtAmount,
      status: otStatus,
      provenance: otProvenance,
    });
  }
  if (safeAllowances > 0) {
    lineItems.push({
      key: 'pending_allowances',
      direction: 'earning',
      amount: safeAllowances,
      status: 'confirmed',
      provenance: 'app_record',
    });
  }
  if (safeFestivalDue > 0) {
    lineItems.push({
      key: 'festival_bonus',
      direction: 'earning',
      amount: safeFestivalDue,
      status: 'confirmed',
      provenance: 'user_entered',
    });
  }
  if (safeConfirmedOtherDues > 0) {
    lineItems.push({
      key: 'confirmed_other_dues',
      direction: 'earning',
      amount: safeConfirmedOtherDues,
      status: 'confirmed',
      provenance: 'contractual',
    });
  }
  if (safeProvidentFund > 0) {
    lineItems.push({
      key: 'provident_fund',
      direction: 'earning',
      amount: safeProvidentFund,
      status: 'confirmed',
      provenance: 'user_entered',
    });
  }
  if (resignationNoticeDeduction > 0) {
    lineItems.push({
      key: 'resignation_notice_deduction',
      direction: 'deduction',
      amount: resignationNoticeDeduction,
      status: statutoryWageBasisVerified ? 'confirmed' : 'pending_confirmation',
      provenance: 'statutory',
      legalRef: 'BLA Sec. 27',
    });
  }
  if (safeAdvance > 0) {
    lineItems.push({
      key: 'advance_deduction',
      direction: 'deduction',
      amount: safeAdvance,
      status: 'confirmed',
      provenance: 'user_entered',
    });
  }
  if (safeOutstandingLoan > 0) {
    lineItems.push({
      key: 'outstanding_loan_deduction',
      direction: 'deduction',
      amount: safeOutstandingLoan,
      status: 'confirmed',
      provenance: 'user_entered',
    });
  }
  if (safeOtherDeduction > 0) {
    lineItems.push({
      key: 'other_deduction',
      direction: 'deduction',
      amount: safeOtherDeduction,
      status: 'confirmed',
      provenance: 'user_entered',
    });
  }

  const confirmedEarnings = roundCurrency(
    lineItems
      .filter((i) => i.direction === 'earning' && i.status === 'confirmed')
      .reduce((s, i) => s + i.amount, 0)
  );
  const estimatedEarnings = roundCurrency(
    lineItems
      .filter((i) => i.direction === 'earning' && i.status === 'estimated')
      .reduce((s, i) => s + i.amount, 0)
  );
  const pendingEarnings = roundCurrency(
    lineItems
      .filter(
        (i) =>
          i.direction === 'earning' &&
          (i.status === 'pending_confirmation' || i.status === 'insufficient_data')
      )
      .reduce((s, i) => s + i.amount, 0)
  );
  const confirmedDeductions = roundCurrency(
    lineItems
      .filter((i) => i.direction === 'deduction' && i.status === 'confirmed')
      .reduce((s, i) => s + i.amount, 0)
  );
  const estimatedDeductions = roundCurrency(
    lineItems
      .filter((i) => i.direction === 'deduction' && i.status !== 'confirmed')
      .reduce((s, i) => s + i.amount, 0)
  );
  const confirmedNetSettlement = roundCurrency(confirmedEarnings - confirmedDeductions);

  const totalEarnings = roundCurrency(
    serviceBenefitAmount +
      deathRetirementBenefitAmount +
      noticePayAmount +
      sec16_7ExtraPayAmount +
      leaveEncashmentAmount +
      safeVoluntaryLeaveBenefit +
      pendingWagesAmount +
      pendingOtAmount +
      safeAllowances +
      safeFestivalDue +
      safeConfirmedOtherDues +
      safeProvidentFund
  );

  const totalDeductions = roundCurrency(
    safeAdvance + safeOutstandingLoan + safeOtherDeduction + resignationNoticeDeduction
  );
  const rawNetSettlement = roundCurrency(totalEarnings - totalDeductions);
  const excessDeductionAmount = rawNetSettlement < 0 ? roundCurrency(Math.abs(rawNetSettlement)) : 0;
  const hasExcessDeduction = excessDeductionAmount > 0;
  const netSettlement = roundCurrency(Math.max(0, rawNetSettlement));

  return {
    isValidRange,
    isFutureProjection,
    lawRegime,
    lawEffectiveDate,
    legalCoverage,
    tenure,
    serviceYearsForBand,
    sixMonthRuleApplies,
    statutoryCompletedYears,
    roundedUpBySixMonthRule,
    workerCategory,
    serviceBenefitEligible,
    serviceBenefitStatus,
    serviceBenefitBasis,
    serviceBenefitDaysPerYear,
    statutoryOnlyBenefitAmount,
    statutoryGratuityAmount,
    contractualServiceBenefitAmount: safeContractualBenefit,
    serviceBenefitAmount,
    dearnessAllowance: roundCurrency(safeDearness),
    dearnessAllowanceStatus,
    adhocInterimWage: roundCurrency(safeAdhoc),
    adhocInterimWageStatus,
    statutoryBasicBase,
    statutoryWageBasisVerified,
    wageBasisWarnings,
    deathRetirementBenefitInputStatus,
    deathRetirementBenefitStatus,
    deathRetirementBenefitAmount,
    hasPendingDeathRetirementBenefit,
    deathRetirementBenefitWarning,
    requiredNoticeDays,
    noticeServedDays,
    noticeShortfallDays,
    noticeExceptionSec16_7,
    sec16_7ExtraPayDays,
    sec16_7ExtraPayAmount,
    noticePayWageBase,
    noticePayDays,
    noticePayAmount,
    resignationNoticeDeductionDays,
    resignationNoticeDeduction,
    statutoryEarnedLeaveEligibility: elEligibility.status,
    statutoryEarnedLeaveEligible: statutoryElAllowed,
    leaveEncashmentWageBase,
    leaveEncashmentWageMode,
    leaveEncashmentStatus,
    leaveEncashmentDailyRate,
    leaveEncashmentDenominatorDays,
    leaveEncashmentSource,
    alreadyEncashedLeaveDays,
    leaveEncashmentDays: safeLeaveDays,
    leaveEncashmentAmount,
    voluntaryCompanyLeaveBenefitAmount: safeVoluntaryLeaveBenefit,
    pendingWorkedDays: safeWorkedDays,
    pendingWagesAmount,
    pendingOtHours: safeOtHours,
    pendingOtAmount,
    pendingOtAmountSource,
    pendingAllowances: safeAllowances,
    uncertainOtDates,
    festivalBonusDue: safeFestivalDue,
    alreadyPaidFestivalBonus: safeAlreadyPaidFestival,
    confirmedOtherDues: safeConfirmedOtherDues,
    pfEmployeeContribution,
    pfEmployerContribution,
    providentFundDue: safeProvidentFund,
    advanceDeduction: safeAdvance,
    outstandingLoanDeduction: safeOutstandingLoan,
    otherDeduction: safeOtherDeduction,
    totalEarnings,
    totalDeductions,
    rawNetSettlement,
    excessDeductionAmount,
    hasExcessDeduction,
    netSettlement,
    confirmedEarnings,
    estimatedEarnings,
    pendingEarnings,
    confirmedDeductions,
    estimatedDeductions,
    confirmedNetSettlement,
    lineItems,
    paymentDeadlineWorkingDays: 30, // BLA Sec. 30 & Sec. 123(2) final F&F settlement & exit wages ceiling
    wagesPaymentDeadlineWorkingDays: 30, // BLA Sec. 123(2) post-termination unpaid wages ceiling (Sec. 123(1) is 7d for regular cycles)
    legalSectionRef: LEGAL_SECTIONS_BY_REGIME[lawRegime][input.separationReason],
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
  const rawBaseSalary = toFiniteNumberOrNull(profile.base_salary);
  const rawCustomOtRate = toFiniteNumberOrNull(profile.custom_ot_rate);
  const rawSnackRate = toFiniteNumberOrNull(profile.snack_bill_rate);
  const rawNightRate = toFiniteNumberOrNull(profile.night_bill_rate);
  const grossSalary =
    rawBaseSalary !== null && rawBaseSalary > 0
      ? roundCurrency(rawBaseSalary)
      : gradeGross;
  const hourlyOtRate = resolveEffectiveHourlyOtRate({
    basicWage,
    customOtRate: rawCustomOtRate,
    dearnessAllowance,
    isContractualUnverified: grade.is_contractual_unverified,
  });
  const snackRate =
    rawSnackRate !== null && rawSnackRate >= 0
      ? rawSnackRate
      : DEFAULT_SNACK_BILL_BDT;
  const nightRate =
    rawNightRate !== null && rawNightRate >= 0
      ? rawNightRate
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
    const entryComp =
      workplaceSettingsVersions.length > 0
        ? resolveCompensationForDate({
            versions: workplaceSettingsVersions,
            referenceDate: o.date,
            userId: scopedUserId || undefined,
            profileFallback: profile,
            gradeFallback: grade,
            defaultSnackRate: DEFAULT_SNACK_BILL_BDT,
            defaultNightRate: DEFAULT_NIGHT_BILL_BDT,
          })
        : null;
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
      hourlyOtRate: entryComp?.hourlyOtRate ?? hourlyOtRate,
      snackRate: entryComp?.snackRate ?? entryRates.snackRate,
      nightRate: entryComp?.nightRate ?? entryRates.nightRate,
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
        const entryComp =
          workplaceSettingsVersions.length > 0
            ? resolveCompensationForDate({
                versions: workplaceSettingsVersions,
                referenceDate: o.date,
                userId: scopedUserId || undefined,
                profileFallback: profile,
                gradeFallback: grade,
                defaultSnackRate: DEFAULT_SNACK_BILL_BDT,
                defaultNightRate: DEFAULT_NIGHT_BILL_BDT,
              })
            : null;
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
          hourlyOtRate: entryComp?.hourlyOtRate ?? hourlyOtRate,
          snackRate: entryComp?.snackRate ?? entryRates.snackRate,
          nightRate: entryComp?.nightRate ?? entryRates.nightRate,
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

    const monthRefComp =
      workplaceSettingsVersions.length > 0
        ? resolveCompensationForDate({
            versions: workplaceSettingsVersions,
            referenceDate: monthEnd,
            userId: scopedUserId || undefined,
            profileFallback: profile,
            gradeFallback: grade,
            defaultSnackRate: DEFAULT_SNACK_BILL_BDT,
            defaultNightRate: DEFAULT_NIGHT_BILL_BDT,
          })
        : null;
    const hasCompleteMonthRefComp = monthRefComp?.snapshotCompleteness === 'complete_snapshot';
    const monthBasicWage =
      hasCompleteMonthRefComp && monthRefComp.basicWage !== null
        ? Math.max(0, roundCurrency(monthRefComp.basicWage))
        : basicWage;
    const monthDearnessAllowance =
      hasCompleteMonthRefComp && monthRefComp.dearnessAllowance !== null
        ? Math.max(0, roundCurrency(monthRefComp.dearnessAllowance))
        : dearnessAllowance;

    const unadjustedHolidayDays = uniqueMAtt.filter(
      (a) => isExtraWageHolidayDutyRecord(a) && !suppressedFestivalDates.has(a.date)
    ).length;
    const holidayDutyBonus = calculateHolidayDutyBonus(
      monthBasicWage,
      monthDearnessAllowance,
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
        : hasCompleteMonthRefComp && monthRefComp.attendanceBonus !== null
          ? monthRefComp.attendanceBonus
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
        : hasCompleteMonthRefComp && monthRefComp.targetBonus !== null
          ? monthRefComp.targetBonus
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
    const regimeTitleBn =
      result.lawRegime === 'amended_2026'
        ? 'সংশোধিত শ্রম আইন ২০২৬'
        : result.lawRegime === 'ordinance_2025'
          ? 'শ্রম (সংশোধন) অধ্যাদেশ ২০২৫'
          : 'বাংলাদেশ শ্রম আইন ২০০৬';
    const lines = [
      `BetonHisab (বেতন হিসাব) — চূড়ান্ত পাওনা হিসাব (${regimeTitleBn})`,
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
      ...(result.deathRetirementBenefitStatus !== 'not_applicable'
        ? [
            result.deathRetirementBenefitAmount > 0
              ? `অতিরিক্ত অবসরজনিত সুবিধা (ধারা ১৯): ${maskBreak(formatCurrencyBDT(result.deathRetirementBenefitAmount, 'bn', 0))}`
              : result.hasPendingDeathRetirementBenefit
                ? `অতিরিক্ত অবসরজনিত সুবিধা (ধারা ১৯): ${maskBreak('নথি যাচাই বাকি (অপেক্ষমাণ)')}`
                : `অতিরিক্ত অবসরজনিত সুবিধা (ধারা ১৯): ${maskBreak(formatCurrencyBDT(0, 'bn', 0))} (নিশ্চিত ০)`,
          ]
        : []),
      ...(result.noticePayAmount > 0
        ? [
            `নোটিশ পে (${formatNumberLocalized(result.noticePayDays, 'bn')} দিন): ${maskBreak(formatCurrencyBDT(result.noticePayAmount, 'bn', 0))}`,
          ]
        : []),
      ...(result.sec16_7ExtraPayAmount > 0
        ? [
            `অতিরিক্ত ১৫ দিনের মজুরি (ধারা ২০(৩)/১৬(৭)): ${maskBreak(formatCurrencyBDT(result.sec16_7ExtraPayAmount, 'bn', 0))}`,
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
      ...(result.confirmedOtherDues > 0
        ? [
            `অন্যান্য নিশ্চিত প্রাপ্য: ${maskBreak(formatCurrencyBDT(result.confirmedOtherDues, 'bn', 0))}`,
          ]
        : []),
      ...(result.providentFundDue > 0
        ? [
            `প্রভিডেন্ট ফান্ড (নিজ + মালিক): ${maskBreak(formatCurrencyBDT(result.providentFundDue, 'bn', 0))}`,
          ]
        : []),
      ...(result.outstandingLoanDeduction > 0
        ? [
            `ঋণ কর্তন: ${maskBreak(`-${formatCurrencyBDT(result.outstandingLoanDeduction, 'bn', 0)}`)}`,
          ]
        : []),
      ...(result.totalDeductions > 0
        ? [`মোট কর্তন: ${maskBreak(`-${formatCurrencyBDT(result.totalDeductions, 'bn', 0)}`)}`]
        : []),
      `----------------------------`,
      `সর্বমোট প্রাপ্য (নিট): ${safeNet}`,
      ...(result.estimatedEarnings > 0 || result.pendingEarnings > 0
        ? [
            `নিশ্চিত নিট: ${maskBreak(formatCurrencyBDT(result.confirmedNetSettlement, 'bn', 0))} | আনুমানিক: ${maskBreak(formatCurrencyBDT(result.estimatedEarnings, 'bn', 0))} | অনিশ্চিত/অপেক্ষমাণ: ${maskBreak(formatCurrencyBDT(result.pendingEarnings, 'bn', 0))}`,
          ]
        : []),
      ...(result.hasExcessDeduction
        ? [
            `সতর্কতা: মোট কর্তন মোট প্রাপ্যের চেয়ে ${maskBreak(formatCurrencyBDT(result.excessDeductionAmount, 'bn', 0))} বেশি (প্রকৃত নিট: ${maskBreak(formatCurrencyBDT(result.rawNetSettlement, 'bn', 0))})।`,
          ]
        : []),
      ...(result.isFutureProjection
        ? [`দ্রষ্টব্য: এটি ভবিষ্যৎ তারিখের প্রাক্কলন (সম্পন্ন হিসাব নয়)।`]
        : []),
      `আইনগত রেফারেন্স: ${result.legalSectionRef}`,
      `আইনগত সময়সীমা: চাকরি অবসানে বকেয়া মজুরি ও সকল চূড়ান্ত পাওনা ৩০ কর্মদিবসের মধ্যে পরিশোধ বাধ্যতামূলক (ধারা ৩০ ও ধারা ১২৩(২); নিয়মিত মাসিক মজুরি ৭ কর্মদিবস — ধারা ১২৩(১))।`,
    ];
    return lines.join('\n');
  }

  const lines = [
    `BetonHisab — Final Settlement Estimate (${result.lawRegime === 'amended_2026' ? 'Bangladesh Labour Act, Amended 2026' : result.lawRegime === 'ordinance_2025' ? 'Bangladesh Labour Act, Ordinance 2025' : 'Bangladesh Labour Act, 2006'})`,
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
    ...(result.deathRetirementBenefitStatus !== 'not_applicable'
      ? [
          result.deathRetirementBenefitAmount > 0
            ? `Additional Retirement Benefit (Sec. 19): ${maskBreak(formatCurrencyBDT(result.deathRetirementBenefitAmount, 'en', 0))}`
            : result.hasPendingDeathRetirementBenefit
              ? `Additional Retirement Benefit (Sec. 19): ${maskBreak('Awaiting documentation (pending)')}`
              : `Additional Retirement Benefit (Sec. 19): ${maskBreak(formatCurrencyBDT(0, 'en', 0))} (confirmed 0)`,
        ]
      : []),
    ...(result.noticePayAmount > 0
      ? [
          `Notice Pay (${result.noticePayDays} days): ${maskBreak(formatCurrencyBDT(result.noticePayAmount, 'en', 0))}`,
        ]
      : []),
    ...(result.sec16_7ExtraPayAmount > 0
      ? [
          `Additional 15 Days Wages (Sec. 20(3)/16(7)): ${maskBreak(formatCurrencyBDT(result.sec16_7ExtraPayAmount, 'en', 0))}`,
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
    ...(result.confirmedOtherDues > 0
      ? [
          `Other Confirmed Dues: ${maskBreak(formatCurrencyBDT(result.confirmedOtherDues, 'en', 0))}`,
        ]
      : []),
    ...(result.providentFundDue > 0
      ? [
          `Provident Fund (Own + Employer): ${maskBreak(formatCurrencyBDT(result.providentFundDue, 'en', 0))}`,
        ]
      : []),
    ...(result.outstandingLoanDeduction > 0
      ? [
          `Outstanding Loan: ${maskBreak(`-${formatCurrencyBDT(result.outstandingLoanDeduction, 'en', 0)}`)}`,
        ]
      : []),
    ...(result.totalDeductions > 0
      ? [`Total Deductions: ${maskBreak(`-${formatCurrencyBDT(result.totalDeductions, 'en', 0)}`)}`]
      : []),
    `----------------------------`,
    `Net Payable Settlement: ${safeNet}`,
    ...(result.estimatedEarnings > 0 || result.pendingEarnings > 0
      ? [
          `Confirmed Net: ${maskBreak(formatCurrencyBDT(result.confirmedNetSettlement, 'en', 0))} | Estimated: ${maskBreak(formatCurrencyBDT(result.estimatedEarnings, 'en', 0))} | Pending/Unverified: ${maskBreak(formatCurrencyBDT(result.pendingEarnings, 'en', 0))}`,
        ]
      : []),
    ...(result.hasExcessDeduction
      ? [
          `Warning: Deductions exceed earnings by ${maskBreak(formatCurrencyBDT(result.excessDeductionAmount, 'en', 0))} (Raw Net: ${maskBreak(formatCurrencyBDT(result.rawNetSettlement, 'en', 0))}).`,
        ]
      : []),
    ...(result.isFutureProjection
      ? [`Note: Future-dated projection (not a completed settlement).`]
      : []),
    `Legal Reference: ${result.legalSectionRef}`,
    `Legal Deadline: All post-separation wages & final settlement dues are payable within 30 working days (Sec. 30 & Sec. 123(2); regular monthly wage cycle is 7 working days under Sec. 123(1)).`,
  ];
  return lines.join('\n');
}
