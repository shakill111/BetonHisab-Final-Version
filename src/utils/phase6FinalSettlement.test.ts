import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BLA_2025_ORDINANCE_EFFECTIVE_DATE,
  BLA_2026_ACT_EFFECTIVE_DATE,
  calculateFinalSettlement,
  formatSettlementShareText,
  reconcileAppDataForSettlement,
  resolveRequiredNoticeDays,
  resolveSettlementLawRegime,
} from './finalSettlementEngine';

test('Phase 6: date-effective law regime resolution covers legacy_2006, ordinance_2025, and amended_2026', () => {
  assert.equal(resolveSettlementLawRegime('2025-11-16').regime, 'legacy_2006');
  assert.equal(resolveSettlementLawRegime(BLA_2025_ORDINANCE_EFFECTIVE_DATE).regime, 'ordinance_2025');
  assert.equal(resolveSettlementLawRegime('2026-04-09').regime, 'ordinance_2025');
  assert.equal(resolveSettlementLawRegime(BLA_2026_ACT_EFFECTIVE_DATE).regime, 'amended_2026');
  assert.equal(resolveSettlementLawRegime('2026-12-20').regime, 'amended_2026');
  assert.equal(resolveSettlementLawRegime('2026-12-20', 'legacy_2006').regime, 'legacy_2006');
});

test('Phase 6: resignation tiers respect date-effective law and do not auto-round-up pure Sec. 27(4)', () => {
  // Legacy BLA 2006 (< 2025-11-17): <5 yrs = 0, 5-<10 yrs = 14d/yr, 10+ yrs = 30d/yr
  const legacy3yr = calculateFinalSettlement({
    joinDate: '2022-01-01',
    separationDate: '2025-08-10',
    basicWage: 9000,
    grossSalary: 17000,
    hourlyOtRate: 86.54,
    separationReason: 'resignation',
    noticeServedOrGiven: true,
    gratuityPolicy: 'statutory',
    unavailedEarnedLeaveDays: 0,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  });
  assert.equal(legacy3yr.lawRegime, 'legacy_2006');
  assert.equal(legacy3yr.serviceBenefitEligible, false);
  assert.equal(legacy3yr.serviceBenefitAmount, 0);

  const legacy5yr = calculateFinalSettlement({
    joinDate: '2020-01-01',
    separationDate: '2025-08-10',
    basicWage: 9000,
    grossSalary: 17000,
    hourlyOtRate: 86.54,
    separationReason: 'resignation',
    noticeServedOrGiven: true,
    gratuityPolicy: 'statutory',
    unavailedEarnedLeaveDays: 0,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  });
  assert.equal(legacy5yr.lawRegime, 'legacy_2006');
  assert.equal(legacy5yr.serviceBenefitEligible, true);
  assert.equal(legacy5yr.statutoryCompletedYears, 5);
  assert.equal(legacy5yr.roundedUpBySixMonthRule, false);
  assert.equal(legacy5yr.serviceBenefitDaysPerYear, 14);
  assert.equal(legacy5yr.serviceBenefitAmount, 21000);

  // Act 43/2026: 3 yrs 8 mos pure resignation uses continuous service (>3 yrs => 15d/yr) on 3 completed yrs (no auto round-up)
  const amended3y8m = calculateFinalSettlement({
    joinDate: '2023-01-01',
    separationDate: '2026-09-10',
    basicWage: 9000,
    dearnessAllowanceStatus: 'confirmed_zero',
    adhocInterimWageStatus: 'confirmed_zero',
    grossSalary: 17000,
    hourlyOtRate: 86.54,
    separationReason: 'resignation',
    noticeServedOrGiven: true,
    gratuityPolicy: 'statutory',
    unavailedEarnedLeaveDays: 0,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  });
  assert.equal(amended3y8m.lawRegime, 'amended_2026');
  assert.equal(amended3y8m.statutoryCompletedYears, 3);
  assert.equal(amended3y8m.roundedUpBySixMonthRule, false);
  assert.equal(amended3y8m.serviceBenefitDaysPerYear, 15);
  assert.equal(amended3y8m.serviceBenefitAmount, 13500);
});

test('Phase 6: strict >6 months boundary (6m 0d does NOT round up; 6m 1d DOES round up)', () => {
  // 2022-01-01 to 2026-07-01 => exactly 4y 6m 0d
  const exactSixMonths = calculateFinalSettlement({
    joinDate: '2022-01-01',
    separationDate: '2026-07-01',
    basicWage: 9000,
    grossSalary: 17000,
    hourlyOtRate: 86.54,
    separationReason: 'retrenchment',
    noticeServedOrGiven: true,
    gratuityPolicy: 'statutory',
    unavailedEarnedLeaveDays: 0,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  });
  assert.equal(exactSixMonths.roundedUpBySixMonthRule, false);
  assert.equal(exactSixMonths.statutoryCompletedYears, 4);

  // 2022-01-01 to 2026-07-02 => 4y 6m 1d (strictly exceeding 6 months)
  const sixMonthsOneDay = calculateFinalSettlement({
    joinDate: '2022-01-01',
    separationDate: '2026-07-02',
    basicWage: 9000,
    grossSalary: 17000,
    hourlyOtRate: 86.54,
    separationReason: 'retrenchment',
    noticeServedOrGiven: true,
    gratuityPolicy: 'statutory',
    unavailedEarnedLeaveDays: 0,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  });
  assert.equal(sixMonthsOneDay.roundedUpBySixMonthRule, true);
  assert.equal(sixMonthsOneDay.statutoryCompletedYears, 5);
  assert.equal(sixMonthsOneDay.serviceBenefitAmount, 45000);
});

test('Phase 6: retrenchment (Sec. 20) covers temporary workers >= 1 yr and supports Sec. 16(7) exception', () => {
  assert.equal(
    resolveRequiredNoticeDays('retrenchment', 'temporary_monthly', { tenureYears: 2 }),
    30
  );
  assert.equal(
    resolveRequiredNoticeDays('retrenchment', 'temporary_monthly', { tenureYears: 0 }),
    0
  );
  assert.equal(
    resolveRequiredNoticeDays('retrenchment', 'permanent_monthly', {
      tenureYears: 2,
      noticeExceptionSec16_7: true,
    }),
    0
  );

  const tempRetrenched = calculateFinalSettlement({
    joinDate: '2024-01-01',
    separationDate: '2026-05-01',
    basicWage: 9000,
    grossSalary: 17000,
    hourlyOtRate: 86.54,
    separationReason: 'retrenchment',
    workerCategory: 'temporary_monthly',
    noticeServedOrGiven: false,
    gratuityPolicy: 'statutory',
    unavailedEarnedLeaveDays: 0,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  });
  assert.equal(tempRetrenched.serviceBenefitEligible, true);
  assert.equal(tempRetrenched.serviceBenefitDaysPerYear, 30);
  assert.equal(tempRetrenched.serviceBenefitAmount, 18000);
  assert.equal(tempRetrenched.noticePayDays, 30);
  assert.equal(tempRetrenched.noticePayAmount, 9000);

  const sec16_7 = calculateFinalSettlement({
    joinDate: '2024-01-01',
    separationDate: '2026-05-01',
    basicWage: 9000,
    grossSalary: 17000,
    hourlyOtRate: 86.54,
    separationReason: 'retrenchment',
    noticeExceptionSec16_7: true,
    noticeServedOrGiven: false,
    gratuityPolicy: 'statutory',
    unavailedEarnedLeaveDays: 0,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  });
  assert.equal(sec16_7.requiredNoticeDays, 0);
  assert.equal(sec16_7.noticePayAmount, 0);
  assert.equal(sec16_7.sec16_7ExtraPayDays, 15);
  assert.equal(sec16_7.sec16_7ExtraPayAmount, 4500);
});

test('Phase 6: discharge (Sec. 22), dismissal (Sec. 23(3)), and death (Sec. 19) rules', () => {
  // Discharge covers temporary workers >= 1 yr with 0 notice
  const discharge = calculateFinalSettlement({
    joinDate: '2024-01-01',
    separationDate: '2026-05-01',
    basicWage: 9000,
    grossSalary: 17000,
    hourlyOtRate: 86.54,
    separationReason: 'discharge',
    workerCategory: 'temporary_other',
    noticeServedOrGiven: false,
    gratuityPolicy: 'statutory',
    unavailedEarnedLeaveDays: 0,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  });
  assert.equal(discharge.requiredNoticeDays, 0);
  assert.equal(discharge.serviceBenefitEligible, true);
  assert.equal(discharge.serviceBenefitAmount, 18000);

  // Dismissal under Act 43/2026: tri-state misconduct gate
  const dismissalPending = calculateFinalSettlement({
    joinDate: '2024-01-01',
    separationDate: '2026-05-01',
    basicWage: 9000,
    grossSalary: 17000,
    hourlyOtRate: 86.54,
    separationReason: 'dismissal',
    noticeServedOrGiven: false,
    gratuityPolicy: 'statutory',
    unavailedEarnedLeaveDays: 0,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  });
  assert.equal(dismissalPending.serviceBenefitStatus, 'pending_confirmation');
  assert.equal(dismissalPending.serviceBenefitDaysPerYear, 15);
  assert.equal(dismissalPending.confirmedNetSettlement, 0);
  assert.equal(dismissalPending.pendingEarnings, 9000);

  const dismissalEligible = calculateFinalSettlement({
    joinDate: '2024-01-01',
    separationDate: '2026-05-01',
    basicWage: 9000,
    dearnessAllowanceStatus: 'confirmed_zero',
    adhocInterimWageStatus: 'confirmed_zero',
    grossSalary: 17000,
    hourlyOtRate: 86.54,
    separationReason: 'dismissal',
    dismissalGrossMisconductExcluded: false,
    noticeServedOrGiven: false,
    gratuityPolicy: 'statutory',
    unavailedEarnedLeaveDays: 0,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  });
  assert.equal(dismissalEligible.serviceBenefitStatus, 'confirmed');
  assert.equal(dismissalEligible.serviceBenefitAmount, 9000);

  const dismissalExcluded = calculateFinalSettlement({
    joinDate: '2024-01-01',
    separationDate: '2026-05-01',
    basicWage: 9000,
    grossSalary: 17000,
    hourlyOtRate: 86.54,
    separationReason: 'dismissal',
    dismissalGrossMisconductExcluded: true,
    noticeServedOrGiven: false,
    gratuityPolicy: 'statutory',
    unavailedEarnedLeaveDays: 0,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  });
  assert.equal(dismissalExcluded.serviceBenefitEligible, false);
  assert.equal(dismissalExcluded.serviceBenefitAmount, 0);

  // Death: 2026 Act lowers threshold to 1 yr (30d normal, 45d on duty); legacy requires 2 yrs
  const deathLegacy1yr = calculateFinalSettlement({
    joinDate: '2024-01-01',
    separationDate: '2025-06-01',
    basicWage: 9000,
    grossSalary: 17000,
    hourlyOtRate: 86.54,
    separationReason: 'death',
    noticeServedOrGiven: true,
    gratuityPolicy: 'statutory',
    unavailedEarnedLeaveDays: 0,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  });
  assert.equal(deathLegacy1yr.serviceBenefitEligible, false);

  const death2026OnDuty = calculateFinalSettlement({
    joinDate: '2025-01-01',
    separationDate: '2026-06-01',
    basicWage: 9000,
    grossSalary: 17000,
    hourlyOtRate: 86.54,
    separationReason: 'death',
    deathOnDuty: true,
    noticeServedOrGiven: true,
    gratuityPolicy: 'statutory',
    unavailedEarnedLeaveDays: 0,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  });
  assert.equal(death2026OnDuty.serviceBenefitEligible, true);
  assert.equal(death2026OnDuty.serviceBenefitDaysPerYear, 45);
  assert.equal(death2026OnDuty.serviceBenefitAmount, 13500);
});

test('Phase 6: gratuity comparison never sums with statutory severance, and legalCoverage protects staff', () => {
  const compared = calculateFinalSettlement({
    joinDate: '2016-01-01',
    separationDate: '2026-05-01',
    basicWage: 12000,
    grossSalary: 22000,
    hourlyOtRate: 115.38,
    separationReason: 'retrenchment',
    noticeServedOrGiven: true,
    gratuityPolicy: 'gratuity_auto',
    unavailedEarnedLeaveDays: 0,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  });
  assert.equal(compared.serviceBenefitBasis, 'gratuity_comparison');
  assert.equal(compared.statutoryOnlyBenefitAmount, 120000);
  assert.equal(compared.statutoryGratuityAmount, 180000);
  assert.equal(compared.serviceBenefitAmount, 180000); // higher wins, NOT 300000

  const contractStaff = calculateFinalSettlement({
    joinDate: '2022-01-01',
    separationDate: '2026-05-01',
    basicWage: 30000,
    grossSalary: 50000,
    hourlyOtRate: 0,
    separationReason: 'resignation',
    legalCoverage: 'contract_employee',
    contractualServiceBenefitAmount: 40000,
    noticeServedOrGiven: false,
    gratuityPolicy: 'statutory',
    unavailedEarnedLeaveDays: 10,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  });
  assert.equal(contractStaff.requiredNoticeDays, 0);
  assert.equal(contractStaff.resignationNoticeDeduction, 0);
  assert.equal(contractStaff.leaveEncashmentAmount, 0);
  assert.equal(contractStaff.serviceBenefitBasis, 'contractual');
  assert.equal(contractStaff.serviceBenefitAmount, 40000);

  const unverifiedStaff = calculateFinalSettlement({
    joinDate: '2022-01-01',
    separationDate: '2026-05-01',
    basicWage: 30000,
    grossSalary: 50000,
    hourlyOtRate: 0,
    separationReason: 'resignation',
    legalCoverage: 'unverified',
    noticeServedOrGiven: true,
    gratuityPolicy: 'statutory',
    unavailedEarnedLeaveDays: 5,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  });
  assert.equal(unverifiedStaff.serviceBenefitStatus, 'pending_confirmation');
  assert.equal(unverifiedStaff.leaveEncashmentStatus, 'pending_confirmation');
  assert.equal(unverifiedStaff.serviceBenefitAmount, 0);
});

test('Phase 6: ad-hoc interim wage inclusion & unknown wage status warning', () => {
  const withAdhoc = calculateFinalSettlement({
    joinDate: '2024-01-01',
    separationDate: '2026-05-01',
    basicWage: 9000,
    dearnessAllowance: 1500,
    dearnessAllowanceStatus: 'amount_entered',
    adhocInterimWage: 1500,
    adhocInterimWageStatus: 'amount_entered',
    grossSalary: 20000,
    hourlyOtRate: 100,
    separationReason: 'retrenchment',
    noticeServedOrGiven: true,
    gratuityPolicy: 'statutory',
    unavailedEarnedLeaveDays: 0,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  });
  assert.equal(withAdhoc.statutoryBasicBase, 12000);
  assert.equal(withAdhoc.statutoryWageBasisVerified, true);
  assert.equal(withAdhoc.serviceBenefitAmount, 24000);

  const unknownDa = calculateFinalSettlement({
    joinDate: '2024-01-01',
    separationDate: '2026-05-01',
    basicWage: 9000,
    dearnessAllowanceStatus: 'unknown',
    adhocInterimWageStatus: 'confirmed_zero',
    grossSalary: 20000,
    hourlyOtRate: 100,
    separationReason: 'retrenchment',
    noticeServedOrGiven: true,
    gratuityPolicy: 'statutory',
    unavailedEarnedLeaveDays: 0,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  });
  assert.equal(unknownDa.statutoryWageBasisVerified, false);
  assert.equal(unknownDa.serviceBenefitStatus, 'pending_confirmation');
  assert.ok(unknownDa.wageBasisWarnings.includes('dearness_allowance_unknown'));
});

test('Phase 6: Sec. 119(1) leave encashment reuses festivalHolidayEngine and refuses incomplete inputs', () => {
  const incomplete = calculateFinalSettlement({
    joinDate: '2024-01-01',
    separationDate: '2026-05-01',
    basicWage: 9000,
    grossSalary: 17000,
    hourlyOtRate: 86.54,
    separationReason: 'resignation',
    noticeServedOrGiven: true,
    leaveEncashmentWageMode: 'sec119',
    sec119LeaveWageInput: {
      fullTimeWagesPaid: 13000,
      actualWorkedDaysInPrecedingMonth: 26,
      sourceVerified: true,
      // daStatus / adhocStatus / foodGrainApplicabilityStatus omitted => unknown!
    },
    gratuityPolicy: 'statutory',
    unavailedEarnedLeaveDays: 10,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  });
  assert.equal(incomplete.leaveEncashmentStatus, 'insufficient_data');
  assert.equal(incomplete.leaveEncashmentAmount, 0);
  assert.equal(incomplete.leaveEncashmentDailyRate, null);

  const verified = calculateFinalSettlement({
    joinDate: '2024-01-01',
    separationDate: '2026-05-01',
    basicWage: 9000,
    grossSalary: 17000,
    hourlyOtRate: 86.54,
    separationReason: 'resignation',
    noticeServedOrGiven: true,
    leaveEncashmentWageMode: 'sec119',
    sec119LeaveWageInput: {
      fullTimeWagesPaid: 12000,
      dearnessAllowancePaid: 1000,
      daStatus: 'amount_entered',
      adhocInterimWagePaid: 0,
      adhocStatus: 'confirmed_zero',
      foodGrainApplicable: false,
      foodGrainApplicabilityStatus: 'not_applicable',
      actualWorkedDaysInPrecedingMonth: 26,
      sourceVerified: true,
    },
    gratuityPolicy: 'statutory',
    unavailedEarnedLeaveDays: 10,
    alreadyEncashedLeaveDays: 2,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  });
  assert.equal(verified.leaveEncashmentStatus, 'confirmed');
  assert.equal(verified.leaveEncashmentSource, 'sec119_verified');
  assert.equal(verified.leaveEncashmentDenominatorDays, 26);
  assert.equal(verified.leaveEncashmentDailyRate, 500);
  assert.equal(verified.leaveEncashmentDays, 8);
  assert.equal(verified.leaveEncashmentAmount, 4000);
});

test('Phase 6: offsets, PF split, excess deduction preservation, future projection, and share text parity', () => {
  const res = calculateFinalSettlement({
    joinDate: '2025-06-01',
    separationDate: '2027-01-10',
    todayIso: '2026-12-20',
    basicWage: 9000,
    grossSalary: 17000,
    hourlyOtRate: 86.54,
    separationReason: 'resignation',
    noticeServedOrGiven: false,
    gratuityPolicy: 'statutory',
    unavailedEarnedLeaveDays: 10,
    alreadyEncashedLeaveDays: 4,
    festivalBonusDue: 5000,
    alreadyPaidFestivalBonus: 5000,
    confirmedOtherDues: 2000,
    pfEmployeeContribution: 1000,
    pfEmployerContribution: 1000,
    advanceDeduction: 5000,
    outstandingLoanDeduction: 10000,
    otherDeduction: 3000,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  });

  assert.equal(res.isFutureProjection, true);
  assert.equal(res.festivalBonusDue, 0);
  assert.equal(res.providentFundDue, 2000);
  assert.equal(res.confirmedOtherDues, 2000);
  assert.equal(res.outstandingLoanDeduction, 10000);
  assert.equal(res.hasExcessDeduction, true);
  assert.ok(res.rawNetSettlement < 0);
  assert.equal(res.excessDeductionAmount, Math.abs(res.rawNetSettlement));
  assert.equal(res.netSettlement, 0);

  const shareEn = formatSettlementShareText({
    workerName: 'Amina',
    workerId: 'W-1',
    companyName: 'Factory',
    joinDate: '2025-06-01',
    separationDate: '2027-01-10',
    reasonLabel: 'Resignation',
    result: res,
    language: 'en',
  });
  const shareBn = formatSettlementShareText({
    workerName: 'আমিনা',
    workerId: 'W-1',
    companyName: 'কারখানা',
    joinDate: '2025-06-01',
    separationDate: '2027-01-10',
    reasonLabel: 'পদত্যাগ',
    result: res,
    language: 'bn',
  });
  assert.ok(shareEn.includes('Future-dated projection'));
  assert.ok(shareEn.includes('Deductions exceed earnings'));
  assert.ok(shareEn.includes('Other Confirmed Dues'));
  assert.ok(shareEn.includes('Outstanding Loan'));
  assert.ok(shareBn.includes('ভবিষ্যৎ তারিখের প্রাক্কলন'));
  assert.ok(shareBn.includes('মোট কর্তন মোট প্রাপ্যের চেয়ে'));
  assert.ok(shareBn.includes('অন্যান্য নিশ্চিত প্রাপ্য'));
  assert.ok(shareBn.includes('ঋণ কর্তন'));
});

test('Phase 6: reconcileAppDataForSettlement strictly isolates records by owner userId', () => {
  const recon = reconcileAppDataForSettlement({
    userId: 'user-a',
    joinDate: '2026-01-01',
    separationDate: '2026-06-30',
    profile: {
      id: 'user-a',
      full_name: 'Worker A',
      worker_id: 'A-1',
      company_id: 'c1',
      branch: '',
      designation: 'op',
      grade_id: 'g4',
      base_salary: 17000,
      custom_ot_rate: null,
      attendance_bonus: 0,
      target_bonus: 0,
      festival_bonus: 0,
      snack_bill_rate: 50,
      night_bill_rate: 120,
      join_date: '2026-01-01',
    },
    grade: { basic_wage: 9000, house_rent: 4500, medical: 900, conveyance: 600, food: 1000 },
    attendance: [
      { id: '1', user_id: 'user-a', date: '2026-05-02', status: 'present', note: '', is_holiday_adjustment: false },
      { id: '2', user_id: 'user-b', date: '2026-05-03', status: 'present', note: '', is_holiday_adjustment: false },
    ],
    overtime: [
      { id: 'o1', user_id: 'user-a', date: '2026-05-02', hours: 2, snack_bill: false, night_bill: false, calculated_amount: 0 },
      { id: 'o2', user_id: 'user-b', date: '2026-05-03', hours: 8, snack_bill: true, night_bill: true, calculated_amount: 0 },
    ],
    leaves: [],
    paySlips: [],
  });
  assert.equal(recon.lifetimeStats.presentDays, 1);
  assert.equal(recon.lifetimeStats.totalOtHours, 2);
});

// ============================================================================
// PHASE 6.1 REGRESSION TESTS
// ============================================================================

test('Phase 6.1-A: Sec. 27(4) resignation tier uses exact continuous service duration across all boundaries', () => {
  const base = {
    basicWage: 9000,
    grossSalary: 17000,
    hourlyOtRate: 86.54,
    separationReason: 'resignation' as const,
    dearnessAllowanceStatus: 'confirmed_zero' as const,
    adhocInterimWageStatus: 'confirmed_zero' as const,
    noticeServedOrGiven: true,
    gratuityPolicy: 'statutory' as const,
    unavailedEarnedLeaveDays: 0,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  };

  // 2y 11m => 7d/yr × 2 completed yrs = 4,200
  const y2m11 = calculateFinalSettlement({ ...base, joinDate: '2024-01-01', separationDate: '2026-12-01' });
  assert.equal(y2m11.serviceBenefitDaysPerYear, 7);
  assert.equal(y2m11.statutoryCompletedYears, 2);
  assert.equal(y2m11.serviceBenefitAmount, 4200);

  // Exact 3y 0m 0d => NOT more than 3 years => 7d/yr × 3 = 6,300
  const exact3y = calculateFinalSettlement({ ...base, joinDate: '2023-05-01', separationDate: '2026-05-01' });
  assert.equal(exact3y.tenure.years, 3);
  assert.equal(exact3y.tenure.months, 0);
  assert.equal(exact3y.tenure.days, 0);
  assert.equal(exact3y.serviceBenefitDaysPerYear, 7);
  assert.equal(exact3y.statutoryCompletedYears, 3);
  assert.equal(exact3y.serviceBenefitAmount, 6300);

  // 3y 0m 1d => STRICTLY more than 3 years => 15d/yr × 3 completed yrs = 13,500
  const y3d1 = calculateFinalSettlement({ ...base, joinDate: '2023-05-01', separationDate: '2026-05-02' });
  assert.equal(y3d1.tenure.years, 3);
  assert.equal(y3d1.tenure.months, 0);
  assert.equal(y3d1.tenure.days, 1);
  assert.equal(y3d1.serviceBenefitDaysPerYear, 15);
  assert.equal(y3d1.statutoryCompletedYears, 3);
  assert.equal(y3d1.serviceBenefitAmount, 13500);

  // 3y 8m => 15d/yr × 3 completed yrs = 13,500 (no auto >6m round-up)
  const y3m8 = calculateFinalSettlement({ ...base, joinDate: '2023-01-01', separationDate: '2026-09-10' });
  assert.equal(y3m8.serviceBenefitDaysPerYear, 15);
  assert.equal(y3m8.statutoryCompletedYears, 3);
  assert.equal(y3m8.roundedUpBySixMonthRule, false);
  assert.equal(y3m8.serviceBenefitAmount, 13500);

  // Ordinance 2025 regime also applies exact >3y rule
  const ord3y8m = calculateFinalSettlement({ ...base, joinDate: '2022-05-01', separationDate: '2026-01-10' });
  assert.equal(ord3y8m.lawRegime, 'ordinance_2025');
  assert.equal(ord3y8m.serviceBenefitDaysPerYear, 15);
  assert.equal(ord3y8m.statutoryCompletedYears, 3);
  assert.equal(ord3y8m.serviceBenefitAmount, 13500);

  // 9y 11m => 15d/yr × 9 completed yrs = 40,500
  const y9m11 = calculateFinalSettlement({ ...base, joinDate: '2017-01-01', separationDate: '2026-12-01' });
  assert.equal(y9m11.serviceBenefitDaysPerYear, 15);
  assert.equal(y9m11.statutoryCompletedYears, 9);
  assert.equal(y9m11.serviceBenefitAmount, 40500);

  // Exact 10y 0m 0d => 30d/yr × 10 = 90,000
  const exact10y = calculateFinalSettlement({ ...base, joinDate: '2016-05-01', separationDate: '2026-05-01' });
  assert.equal(exact10y.serviceBenefitDaysPerYear, 30);
  assert.equal(exact10y.statutoryCompletedYears, 10);
  assert.equal(exact10y.serviceBenefitAmount, 90000);

  // 10y 6m => 30d/yr × 10 = 90,000
  const y10m6 = calculateFinalSettlement({ ...base, joinDate: '2016-01-01', separationDate: '2026-07-01' });
  assert.equal(y10m6.serviceBenefitDaysPerYear, 30);
  assert.equal(y10m6.statutoryCompletedYears, 10);
  assert.equal(y10m6.serviceBenefitAmount, 90000);

  // Legacy BLA 2006 unchanged: 3y 8m => ineligible (0); 5y => 14d/yr
  const legacy3y8m = calculateFinalSettlement({ ...base, joinDate: '2021-10-01', separationDate: '2025-06-10' });
  assert.equal(legacy3y8m.lawRegime, 'legacy_2006');
  assert.equal(legacy3y8m.serviceBenefitEligible, false);
  assert.equal(legacy3y8m.serviceBenefitAmount, 0);

  // Temporary worker still excluded from Sec. 27(4) resignation
  const tempResign = calculateFinalSettlement({
    ...base,
    joinDate: '2022-01-01',
    separationDate: '2026-09-10',
    workerCategory: 'temporary_monthly',
  });
  assert.equal(tempResign.serviceBenefitEligible, false);
  assert.equal(tempResign.serviceBenefitAmount, 0);
});

test('Phase 6.1-B: DA and ad-hoc wage statuses default to unknown and block confirmed statutory totals on missing or contradictory input', () => {
  const base = {
    joinDate: '2024-01-01',
    separationDate: '2026-05-01',
    basicWage: 9000,
    grossSalary: 18000,
    hourlyOtRate: 90,
    separationReason: 'retrenchment' as const,
    noticeServedOrGiven: false,
    gratuityPolicy: 'statutory' as const,
    unavailedEarnedLeaveDays: 0,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  };

  // Omitted statuses default to 'unknown' (never silently assumed confirmed zero)
  const omitted = calculateFinalSettlement(base);
  assert.equal(omitted.dearnessAllowanceStatus, 'unknown');
  assert.equal(omitted.adhocInterimWageStatus, 'unknown');
  assert.equal(omitted.statutoryWageBasisVerified, false);
  assert.ok(omitted.wageBasisWarnings.includes('dearness_allowance_unknown'));
  assert.ok(omitted.wageBasisWarnings.includes('adhoc_interim_wage_unknown'));
  assert.equal(omitted.serviceBenefitStatus, 'pending_confirmation');
  assert.equal(omitted.confirmedNetSettlement, 0);
  assert.equal(omitted.lineItems.find((i) => i.key === 'notice_pay')?.status, 'pending_confirmation');

  // DA unknown, ad-hoc confirmed zero
  const daUnknownOnly = calculateFinalSettlement({
    ...base,
    dearnessAllowanceStatus: 'unknown',
    adhocInterimWageStatus: 'confirmed_zero',
  });
  assert.equal(daUnknownOnly.statutoryWageBasisVerified, false);
  assert.deepEqual(daUnknownOnly.wageBasisWarnings, ['dearness_allowance_unknown']);

  // DA confirmed zero, ad-hoc entered => verified
  const daZeroAdhocEntered = calculateFinalSettlement({
    ...base,
    dearnessAllowanceStatus: 'confirmed_zero',
    adhocInterimWageStatus: 'amount_entered',
    adhocInterimWage: 1500,
  });
  assert.equal(daZeroAdhocEntered.statutoryWageBasisVerified, true);
  assert.equal(daZeroAdhocEntered.statutoryBasicBase, 10500);
  assert.equal(daZeroAdhocEntered.serviceBenefitStatus, 'confirmed');
  assert.equal(daZeroAdhocEntered.confirmedNetSettlement, 21000 + 10500);

  // Both confirmed zero => verified
  const bothZero = calculateFinalSettlement({
    ...base,
    dearnessAllowanceStatus: 'confirmed_zero',
    adhocInterimWageStatus: 'confirmed_zero',
  });
  assert.equal(bothZero.statutoryWageBasisVerified, true);
  assert.equal(bothZero.wageBasisWarnings.length, 0);
  assert.equal(bothZero.serviceBenefitStatus, 'confirmed');

  // Positive amount contradicts confirmed_zero
  const contradiction = calculateFinalSettlement({
    ...base,
    dearnessAllowance: 1000,
    dearnessAllowanceStatus: 'confirmed_zero',
    adhocInterimWage: 500,
    adhocInterimWageStatus: 'confirmed_zero',
  });
  assert.equal(contradiction.statutoryWageBasisVerified, false);
  assert.ok(contradiction.wageBasisWarnings.includes('dearness_allowance_contradicts_confirmed_zero'));
  assert.ok(contradiction.wageBasisWarnings.includes('adhoc_interim_contradicts_confirmed_zero'));
  assert.equal(contradiction.serviceBenefitStatus, 'pending_confirmation');
  assert.equal(contradiction.confirmedNetSettlement, 0);

  // amount_entered with 0 warns and blocks confirmation
  const missingAmount = calculateFinalSettlement({
    ...base,
    dearnessAllowance: 0,
    dearnessAllowanceStatus: 'amount_entered',
    adhocInterimWage: 0,
    adhocInterimWageStatus: 'confirmed_zero',
  });
  assert.equal(missingAmount.statutoryWageBasisVerified, false);
  assert.ok(missingAmount.wageBasisWarnings.includes('dearness_allowance_amount_missing'));
  assert.equal(missingAmount.confirmedNetSettlement, 0);
});

test('Phase 6.1-C: Sec. 19 death compensation and additional retirement benefit remain strictly separate with 3-state tracking', () => {
  const base = {
    basicWage: 9000,
    grossSalary: 17000,
    hourlyOtRate: 86.54,
    separationReason: 'death' as const,
    dearnessAllowanceStatus: 'confirmed_zero' as const,
    adhocInterimWageStatus: 'confirmed_zero' as const,
    noticeServedOrGiven: true,
    gratuityPolicy: 'statutory' as const,
    unavailedEarnedLeaveDays: 0,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
    providentFundDue: 5000,
  };

  // Ordinary death (30d/yr) with unknown additional retirement benefit => pending, NOT assumed zero
  const deathUnknownRet = calculateFinalSettlement({
    ...base,
    joinDate: '2024-01-01',
    separationDate: '2026-06-01',
  });
  assert.equal(deathUnknownRet.serviceBenefitDaysPerYear, 30);
  assert.equal(deathUnknownRet.serviceBenefitAmount, 18000);
  assert.equal(deathUnknownRet.deathRetirementBenefitStatus, 'pending_confirmation');
  assert.equal(deathUnknownRet.deathRetirementBenefitAmount, 0);
  assert.equal(deathUnknownRet.hasPendingDeathRetirementBenefit, true);
  assert.equal(deathUnknownRet.totalEarnings, 18000 + 5000); // PF NOT duplicated into retirement benefit
  assert.equal(deathUnknownRet.confirmedNetSettlement, 18000 + 5000);
  assert.ok(deathUnknownRet.lineItems.some((i) => i.key === 'death_retirement_benefit' && i.status === 'pending_confirmation'));

  const sharePendingEn = formatSettlementShareText({
    workerName: 'Rahim',
    workerId: 'W-9',
    companyName: 'Factory',
    joinDate: '2024-01-01',
    separationDate: '2026-06-01',
    reasonLabel: 'Death',
    result: deathUnknownRet,
    language: 'en',
  });
  const sharePendingBn = formatSettlementShareText({
    workerName: 'রহিম',
    workerId: 'W-9',
    companyName: 'কারখানা',
    joinDate: '2024-01-01',
    separationDate: '2026-06-01',
    reasonLabel: 'মৃত্যু',
    result: deathUnknownRet,
    language: 'bn',
  });
  assert.ok(sharePendingEn.includes('Additional Retirement Benefit (Sec. 19): Awaiting documentation'));
  assert.ok(sharePendingBn.includes('অতিরিক্ত অবসরজনিত সুবিধা (ধারা ১৯): নথি যাচাই বাকি'));

  // On-duty death (45d/yr) with entered additional retirement benefit => included ONCE separately
  const deathWithRet = calculateFinalSettlement({
    ...base,
    joinDate: '2024-01-01',
    separationDate: '2026-06-01',
    deathOnDuty: true,
    deathRetirementBenefitStatus: 'amount_entered',
    deathRetirementBenefitAmount: 25000,
  });
  assert.equal(deathWithRet.serviceBenefitDaysPerYear, 45);
  assert.equal(deathWithRet.serviceBenefitAmount, 27000);
  assert.equal(deathWithRet.deathRetirementBenefitStatus, 'confirmed');
  assert.equal(deathWithRet.deathRetirementBenefitAmount, 25000);
  assert.equal(deathWithRet.hasPendingDeathRetirementBenefit, false);
  assert.equal(deathWithRet.totalEarnings, 27000 + 25000 + 5000); // death comp + ret benefit + PF, no duplication
  assert.equal(deathWithRet.confirmedNetSettlement, 57000);

  // Privacy masking hides additional retirement benefit in share text
  const maskedShareEn = formatSettlementShareText({
    workerName: 'Rahim',
    workerId: 'W-9',
    companyName: 'Factory',
    joinDate: '2024-01-01',
    separationDate: '2026-06-01',
    reasonLabel: 'Death',
    result: deathWithRet,
    language: 'en',
    hiddenFields: { breakdown: true },
  });
  assert.ok(!maskedShareEn.includes('25,000'));
  assert.ok(maskedShareEn.includes('Additional Retirement Benefit (Sec. 19):'));

  // Confirmed zero is distinct from unknown
  const deathConfirmedZero = calculateFinalSettlement({
    ...base,
    joinDate: '2024-01-01',
    separationDate: '2026-06-01',
    deathRetirementBenefitStatus: 'confirmed_zero',
    deathRetirementBenefitAmount: 0,
  });
  assert.equal(deathConfirmedZero.deathRetirementBenefitStatus, 'confirmed');
  assert.equal(deathConfirmedZero.hasPendingDeathRetirementBenefit, false);
  assert.equal(deathConfirmedZero.deathRetirementBenefitWarning, null);

  // Contradiction: confirmed_zero with amount > 0
  const deathContradiction = calculateFinalSettlement({
    ...base,
    joinDate: '2024-01-01',
    separationDate: '2026-06-01',
    deathRetirementBenefitStatus: 'confirmed_zero',
    deathRetirementBenefitAmount: 10000,
  });
  assert.equal(deathContradiction.deathRetirementBenefitStatus, 'pending_confirmation');
  assert.equal(deathContradiction.deathRetirementBenefitAmount, 0);
  assert.equal(deathContradiction.hasPendingDeathRetirementBenefit, true);
  assert.equal(
    deathContradiction.deathRetirementBenefitWarning,
    'death_retirement_benefit_contradicts_confirmed_zero'
  );

  // Non-death separation hides retirement benefit line completely
  const resign = calculateFinalSettlement({
    ...base,
    separationReason: 'resignation',
    joinDate: '2024-01-01',
    separationDate: '2026-06-01',
    deathRetirementBenefitStatus: 'amount_entered',
    deathRetirementBenefitAmount: 50000,
  });
  assert.equal(resign.deathRetirementBenefitStatus, 'not_applicable');
  assert.equal(resign.deathRetirementBenefitAmount, 0);
  assert.ok(!resign.lineItems.some((i) => i.key === 'death_retirement_benefit'));

  // Legacy threshold: <2y ineligible vs exact 2y eligible
  const legacyUnder2 = calculateFinalSettlement({ ...base, joinDate: '2023-06-02', separationDate: '2025-06-01' });
  const legacyExact2 = calculateFinalSettlement({ ...base, joinDate: '2023-06-01', separationDate: '2025-06-01' });
  assert.equal(legacyUnder2.serviceBenefitEligible, false);
  assert.equal(legacyExact2.serviceBenefitEligible, true);

  // 2026 Act threshold: <1y ineligible vs exact 1y eligible
  const actUnder1 = calculateFinalSettlement({ ...base, joinDate: '2025-06-02', separationDate: '2026-06-01' });
  const actExact1 = calculateFinalSettlement({ ...base, joinDate: '2025-06-01', separationDate: '2026-06-01' });
  assert.equal(actUnder1.serviceBenefitEligible, false);
  assert.equal(actExact1.serviceBenefitEligible, true);
});

