import type { LanguagePref } from '../types/rmg';
import { roundCurrency } from './calculations';
import {
  calculateServiceTenure,
  formatCurrencyBDT,
  formatDateLocalized,
  formatNumberLocalized,
  formatServiceTenure,
  type ServiceTenure,
} from './dateHelpers';

export type SeparationReason = 'resignation' | 'retrenchment' | 'termination' | 'retirement';
export type GratuityPolicy = 'statutory' | 'gratuity_auto' | 'gratuity_30' | 'gratuity_45';
export type EarnedLeaveDivisor = 18 | 14;

export const MAX_EARNED_LEAVE_ACCUMULATION_DAYS = 60; // BLA Sec. 117 carry-forward cap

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
 * - Standard / Commercial / Legacy factory rule: 1 day per 18 days worked
 * - 2026 Amended Factory rule (Act No. 43 of 2026): 1 day per 14 days worked
 * Unused leave accumulation is capped at 60 days (Sec. 117).
 */
export function calculateEarnedLeaveFromAttendance(
  params: EarnedLeaveCalcParams
): EarnedLeaveCalcResult {
  const safePresent = Math.max(0, Math.floor(Number.isFinite(params.presentDays) ? params.presentDays : 0));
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

export interface FinalSettlementInput {
  joinDate: string;
  separationDate: string;
  basicWage: number;
  grossSalary: number;
  hourlyOtRate: number;
  separationReason: SeparationReason;
  noticeServedOrGiven: boolean;
  gratuityPolicy: GratuityPolicy;
  unavailedEarnedLeaveDays: number;
  pendingWorkedDays: number;
  pendingOtHours: number;
  pendingAllowances?: number;
  festivalBonusDue?: number;
  advanceDeduction?: number;
}

export interface FinalSettlementResult {
  isValidRange: boolean;
  tenure: ServiceTenure;
  statutoryCompletedYears: number;
  roundedUpBySixMonthRule: boolean;
  serviceBenefitEligible: boolean;
  serviceBenefitDaysPerYear: number;
  serviceBenefitAmount: number;
  noticePayDays: number;
  noticePayAmount: number;
  resignationNoticeDeductionDays: number;
  resignationNoticeDeduction: number;
  leaveEncashmentDays: number;
  leaveEncashmentAmount: number;
  pendingWorkedDays: number;
  pendingWagesAmount: number;
  pendingOtHours: number;
  pendingOtAmount: number;
  pendingAllowances: number;
  festivalBonusDue: number;
  advanceDeduction: number;
  totalEarnings: number;
  totalDeductions: number;
  netSettlement: number;
  paymentDeadlineWorkingDays: number;
  legalSectionRef: string;
}

const LEGAL_SECTIONS: Record<SeparationReason, string> = {
  resignation: 'BLA (2026) Sec. 27(4), 117 & 123(2)',
  retrenchment: 'BLA Sec. 20, 117 & 123(2)',
  termination: 'BLA Sec. 26, 117 & 123(2)',
  retirement: 'BLA Sec. 28, 117 & 123(2)',
};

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
  const safeGross = Math.max(0, Number.isFinite(input.grossSalary) ? input.grossSalary : 0);
  const safeOtRate = Math.max(0, Number.isFinite(input.hourlyOtRate) ? input.hourlyOtRate : 0);
  const safeLeaveDays = Math.max(
    0,
    Math.min(120, Number.isFinite(input.unavailedEarnedLeaveDays) ? input.unavailedEarnedLeaveDays : 0)
  );
  const safeWorkedDays = Math.max(
    0,
    Math.min(31, Number.isFinite(input.pendingWorkedDays) ? input.pendingWorkedDays : 0)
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
  const safeAdvance = Math.max(
    0,
    Number.isFinite(input.advanceDeduction ?? 0) ? (input.advanceDeduction ?? 0) : 0
  );

  const tenure = calculateServiceTenure(input.joinDate, input.separationDate);
  const isValidRange = tenure.isValid;

  // Under Bangladesh Labour (Amendment) Ordinance 2025 / Act 2026, 1+ year triggers statutory exit benefit / gratuity.
  const serviceBenefitEligible = isValidRange && tenure.years >= 1;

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

  const dailyBasic = safeBasic / 30;
  const dailyGross = safeGross / 30;

  const serviceBenefitAmount = serviceBenefitEligible
    ? roundCurrency(dailyBasic * serviceBenefitDaysPerYear * statutoryCompletedYears)
    : 0;

  let noticePayDays = 0;
  let noticePayAmount = 0;
  if (isValidRange && !input.noticeServedOrGiven) {
    if (input.separationReason === 'retrenchment') {
      noticePayDays = 30;
      noticePayAmount = roundCurrency(safeGross);
    } else if (input.separationReason === 'termination') {
      noticePayDays = 120;
      noticePayAmount = roundCurrency(dailyGross * 120);
    }
  }

  let resignationNoticeDeductionDays = 0;
  let resignationNoticeDeduction = 0;
  if (isValidRange && input.separationReason === 'resignation' && !input.noticeServedOrGiven) {
    resignationNoticeDeductionDays = 60;
    resignationNoticeDeduction = roundCurrency(dailyBasic * 60);
  }

  const leaveEncashmentAmount = roundCurrency(dailyGross * safeLeaveDays);
  const pendingWagesAmount = roundCurrency(dailyGross * safeWorkedDays);
  const pendingOtAmount = roundCurrency(safeOtHours * safeOtRate);

  const totalEarnings = roundCurrency(
    serviceBenefitAmount +
      noticePayAmount +
      leaveEncashmentAmount +
      pendingWagesAmount +
      pendingOtAmount +
      safeAllowances +
      safeFestivalDue
  );

  const totalDeductions = roundCurrency(safeAdvance + resignationNoticeDeduction);
  const netSettlement = roundCurrency(Math.max(0, totalEarnings - totalDeductions));

  return {
    isValidRange,
    tenure,
    statutoryCompletedYears,
    roundedUpBySixMonthRule,
    serviceBenefitEligible,
    serviceBenefitDaysPerYear,
    serviceBenefitAmount,
    noticePayDays,
    noticePayAmount,
    resignationNoticeDeductionDays,
    resignationNoticeDeduction,
    leaveEncashmentDays: safeLeaveDays,
    leaveEncashmentAmount,
    pendingWorkedDays: safeWorkedDays,
    pendingWagesAmount,
    pendingOtHours: safeOtHours,
    pendingOtAmount,
    pendingAllowances: roundCurrency(safeAllowances),
    festivalBonusDue: roundCurrency(safeFestivalDue),
    advanceDeduction: roundCurrency(safeAdvance),
    totalEarnings,
    totalDeductions,
    netSettlement,
    paymentDeadlineWorkingDays: 30,
    legalSectionRef: LEGAL_SECTIONS[input.separationReason],
  };
}

export function formatSettlementShareText(params: {
  workerName: string;
  workerId: string;
  companyName: string;
  joinDate: string;
  separationDate: string;
  reasonLabel: string;
  result: FinalSettlementResult;
  language: LanguagePref;
}): string {
  const { workerName, workerId, companyName, joinDate, separationDate, reasonLabel, result, language } =
    params;
  const tenureText =
    formatServiceTenure(joinDate, language, separationDate) ||
    (language === 'bn' ? '০ দিন' : '0 days');

  if (language === 'bn') {
    const lines = [
      `BetonHisab — চূড়ান্ত পাওনা হিসাব (সংশোধিত শ্রম আইন ২০২৬)`,
      `নাম: ${workerName} (${workerId})`,
      `কারখানা: ${companyName}`,
      `যোগদান: ${formatDateLocalized(joinDate, 'bn')} | বিদায়: ${formatDateLocalized(separationDate, 'bn')}`,
      `মোট চাকরিকাল: ${tenureText} (গণ্য বছর: ${formatNumberLocalized(result.statutoryCompletedYears, 'bn')} বছর)`,
      `ধরন: ${reasonLabel}`,
      `----------------------------`,
      `সার্ভিস বেনিফিট / গ্র্যাচুইটি (${formatNumberLocalized(result.serviceBenefitDaysPerYear, 'bn')} দিন/বছর): ${formatCurrencyBDT(result.serviceBenefitAmount, 'bn', 0)}`,
      ...(result.noticePayAmount > 0
        ? [`নোটিশ পে (${formatNumberLocalized(result.noticePayDays, 'bn')} দিন): ${formatCurrencyBDT(result.noticePayAmount, 'bn', 0)}`]
        : []),
      `অব্যবহৃত ছুটি নগদায়ন (${formatNumberLocalized(result.leaveEncashmentDays, 'bn')} দিন): ${formatCurrencyBDT(result.leaveEncashmentAmount, 'bn', 0)}`,
      `চলতি মাসের বকেয়া মজুরি ও ওটি: ${formatCurrencyBDT(result.pendingWagesAmount + result.pendingOtAmount + result.pendingAllowances + result.festivalBonusDue, 'bn', 0)}`,
      ...(result.totalDeductions > 0
        ? [`মোট কর্তন: -${formatCurrencyBDT(result.totalDeductions, 'bn', 0)}`]
        : []),
      `----------------------------`,
      `সর্বমোট প্রাপ্য (নিট): ${formatCurrencyBDT(result.netSettlement, 'bn', 0)}`,
      `আইনগত সময়সীমা: চাকরি অবসানের ৩০ কর্মদিবসের মধ্যে পরিশোধ বাধ্যতামূলক (ধারা ১২৩(২))।`,
    ];
    return lines.join('\n');
  }

  const lines = [
    `BetonHisab — Final Settlement Estimate (Bangladesh Labour Act, Amended 2026)`,
    `Worker: ${workerName} (${workerId})`,
    `Factory: ${companyName}`,
    `Joined: ${formatDateLocalized(joinDate, 'en')} | Separation: ${formatDateLocalized(separationDate, 'en')}`,
    `Tenure: ${tenureText} (Counted Years: ${result.statutoryCompletedYears} yrs)`,
    `Reason: ${reasonLabel}`,
    `----------------------------`,
    `Service Benefit / Gratuity (${result.serviceBenefitDaysPerYear}d/yr): ${formatCurrencyBDT(result.serviceBenefitAmount, 'en', 0)}`,
    ...(result.noticePayAmount > 0
      ? [`Notice Pay (${result.noticePayDays} days): ${formatCurrencyBDT(result.noticePayAmount, 'en', 0)}`]
      : []),
    `Earned Leave Encashment (${result.leaveEncashmentDays} days): ${formatCurrencyBDT(result.leaveEncashmentAmount, 'en', 0)}`,
    `Pending Salary, OT & Allowances: ${formatCurrencyBDT(result.pendingWagesAmount + result.pendingOtAmount + result.pendingAllowances + result.festivalBonusDue, 'en', 0)}`,
    ...(result.totalDeductions > 0
      ? [`Total Deductions: -${formatCurrencyBDT(result.totalDeductions, 'en', 0)}`]
      : []),
    `----------------------------`,
    `Net Payable Settlement: ${formatCurrencyBDT(result.netSettlement, 'en', 0)}`,
    `Legal Deadline: Payable within 30 working days (Sec. 123(2)).`,
  ];
  return lines.join('\n');
}
