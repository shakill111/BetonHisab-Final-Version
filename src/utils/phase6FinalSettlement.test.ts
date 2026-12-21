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

  // Act 43/2026: 3 yrs 8 mos pure resignation stays 3 completed yrs (7d/yr), no auto round-up
  const amended3y8m = calculateFinalSettlement({
    joinDate: '2023-01-01',
    separationDate: '2026-09-10',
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
  assert.equal(amended3y8m.lawRegime, 'amended_2026');
  assert.equal(amended3y8m.statutoryCompletedYears, 3);
  assert.equal(amended3y8m.roundedUpBySixMonthRule, false);
  assert.equal(amended3y8m.serviceBenefitDaysPerYear, 7);
  assert.equal(amended3y8m.serviceBenefitAmount, 6300);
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
    adhocInterimWage: 1500,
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
