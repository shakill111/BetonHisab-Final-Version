import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateEarnedLeaveFromAttendance,
  calculateFinalSettlement,
  estimateWorkedDaysFromTenure,
  formatSettlementShareText,
} from './finalSettlementEngine';

test('Resignation under 1 year yields 0 service benefit but includes leave encashment and pending wages/OT', () => {
  const res = calculateFinalSettlement({
    joinDate: '2026-01-01',
    separationDate: '2026-09-15',
    basicWage: 9180,
    grossSalary: 17000,
    hourlyOtRate: 88.27,
    separationReason: 'resignation',
    noticeServedOrGiven: true,
    gratuityPolicy: 'statutory',
    unavailedEarnedLeaveDays: 12,
    pendingWorkedDays: 15,
    pendingOtHours: 10,
    advanceDeduction: 500,
  });

  assert.equal(res.isValidRange, true);
  assert.equal(res.serviceBenefitEligible, false);
  assert.equal(res.statutoryCompletedYears, 0);
  assert.equal(res.serviceBenefitAmount, 0);
  assert.equal(res.resignationNoticeDeduction, 0);
  assert.equal(res.leaveEncashmentAmount, Math.round(((17000 / 30) * 12) * 100) / 100);
  assert.equal(res.pendingWagesAmount, Math.round(((17000 / 30) * 15) * 100) / 100);
  assert.equal(res.pendingOtAmount, 882.7);
  assert.equal(
    res.netSettlement,
    Math.round((res.leaveEncashmentAmount + res.pendingWagesAmount + res.pendingOtAmount - 500) * 100) / 100
  );
});

test('Amended 2026 Sec. 27(4) resignation tiers: 1–3 yrs = 7d/yr, >3–9 yrs = 15d/yr, 10+ yrs = 30d/yr', () => {
  const threeYears = calculateFinalSettlement({
    joinDate: '2023-06-01',
    separationDate: '2026-06-10',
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
  assert.equal(threeYears.statutoryCompletedYears, 3);
  assert.equal(threeYears.serviceBenefitDaysPerYear, 7);
  // (9000/30) * 7 * 3 = 6300
  assert.equal(threeYears.serviceBenefitAmount, 6300);

  const sixYears = calculateFinalSettlement({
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
  assert.equal(sixYears.roundedUpBySixMonthRule, true);
  assert.equal(sixYears.statutoryCompletedYears, 6);
  assert.equal(sixYears.serviceBenefitDaysPerYear, 15);
  // (9000/30) * 15 * 6 = 27000
  assert.equal(sixYears.serviceBenefitAmount, 27000);
});

test('Auto Gratuity (Sec. 2(10)) gives 30 days/yr under 10 yrs and automatically steps up to 45 days/yr at 10+ yrs', () => {
  const sevenYears = calculateFinalSettlement({
    joinDate: '2019-01-01',
    separationDate: '2026-01-15',
    basicWage: 9000,
    grossSalary: 17000,
    hourlyOtRate: 86.54,
    separationReason: 'resignation',
    noticeServedOrGiven: true,
    gratuityPolicy: 'gratuity_auto',
    unavailedEarnedLeaveDays: 0,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  });
  assert.equal(sevenYears.statutoryCompletedYears, 7);
  assert.equal(sevenYears.serviceBenefitDaysPerYear, 30);
  // (9000/30) * 30 * 7 = 63,000
  assert.equal(sevenYears.serviceBenefitAmount, 63000);

  const tenYears = calculateFinalSettlement({
    joinDate: '2016-01-01',
    separationDate: '2026-02-01',
    basicWage: 12000,
    grossSalary: 21500,
    hourlyOtRate: 115.38,
    separationReason: 'resignation',
    noticeServedOrGiven: true,
    gratuityPolicy: 'gratuity_auto',
    unavailedEarnedLeaveDays: 0,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  });
  assert.equal(tenYears.statutoryCompletedYears, 10);
  assert.equal(tenYears.serviceBenefitDaysPerYear, 45);
  // (12000/30) * 45 * 10 = 180,000
  assert.equal(tenYears.serviceBenefitAmount, 180000);
});

test('Resignation at 10+ years deducts 60 days basic if notice not served', () => {
  const withoutNotice = calculateFinalSettlement({
    joinDate: '2016-01-01',
    separationDate: '2026-02-01',
    basicWage: 12000,
    grossSalary: 21500,
    hourlyOtRate: 115.38,
    separationReason: 'resignation',
    noticeServedOrGiven: false,
    gratuityPolicy: 'statutory',
    unavailedEarnedLeaveDays: 0,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  });

  assert.equal(withoutNotice.serviceBenefitDaysPerYear, 30);
  assert.equal(withoutNotice.serviceBenefitAmount, 120000);
  assert.equal(withoutNotice.resignationNoticeDeductionDays, 60);
  assert.equal(withoutNotice.resignationNoticeDeduction, 24000);
  assert.equal(withoutNotice.netSettlement, 96000);
});

test('Retrenchment (Sec 20) and Termination (Sec 26) grant notice pay and 30d/yr compensation', () => {
  const retrenched = calculateFinalSettlement({
    joinDate: '2023-05-01',
    separationDate: '2026-05-01',
    basicWage: 9000,
    grossSalary: 17000,
    hourlyOtRate: 86.54,
    separationReason: 'retrenchment',
    noticeServedOrGiven: false,
    gratuityPolicy: 'statutory',
    unavailedEarnedLeaveDays: 0,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  });
  assert.equal(retrenched.statutoryCompletedYears, 3);
  assert.equal(retrenched.serviceBenefitAmount, 27000);
  assert.equal(retrenched.noticePayDays, 30);
  assert.equal(retrenched.noticePayAmount, 17000);
  assert.equal(retrenched.netSettlement, 44000);

  const terminated = calculateFinalSettlement({
    joinDate: '2024-01-01',
    separationDate: '2026-01-10',
    basicWage: 9000,
    grossSalary: 18000,
    hourlyOtRate: 86.54,
    separationReason: 'termination',
    noticeServedOrGiven: false,
    gratuityPolicy: 'statutory',
    unavailedEarnedLeaveDays: 0,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  });
  assert.equal(terminated.noticePayDays, 120);
  assert.equal(terminated.noticePayAmount, 72000);
  assert.equal(terminated.netSettlement, 90000);
});

test('Earned Leave calculator computes 1 day per 18 or 14 worked days with 60-day statutory cap', () => {
  const std18 = calculateEarnedLeaveFromAttendance({
    presentDays: 360,
    takenAnnualLeaveDays: 5,
    divisor: 18,
  });
  assert.equal(std18.grossEarnedDays, 20);
  assert.equal(std18.remainingDays, 15);
  assert.equal(std18.cappedAtLimit, false);

  const amended14 = calculateEarnedLeaveFromAttendance({
    presentDays: 1120,
    takenAnnualLeaveDays: 5,
    divisor: 14,
  });
  // 1120 / 14 = 80; 80 - 5 = 75 -> capped at 60 days (Sec. 117)
  assert.equal(amended14.grossEarnedDays, 80);
  assert.equal(amended14.uncappedRemainingDays, 75);
  assert.equal(amended14.cappedAtLimit, true);
  assert.equal(amended14.remainingDays, 60);

  const estimatedDays = estimateWorkedDaysFromTenure('2025-01-01', '2026-01-01');
  assert.equal(estimatedDays, 312);
});

test('Localized Bengali share summary formats cleanly with 2026 reference', () => {
  const res = calculateFinalSettlement({
    joinDate: '2022-01-01',
    separationDate: '2026-01-01',
    basicWage: 9000,
    grossSalary: 17000,
    hourlyOtRate: 86.54,
    separationReason: 'retirement',
    noticeServedOrGiven: true,
    gratuityPolicy: 'gratuity_auto',
    unavailedEarnedLeaveDays: 10,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  });

  const textBn = formatSettlementShareText({
    workerName: 'রহিমা আক্তার',
    workerId: 'DKL-4082',
    companyName: 'Desh Knitwear',
    joinDate: '2022-01-01',
    separationDate: '2026-01-01',
    reasonLabel: 'অবসর',
    result: res,
    language: 'bn',
  });
  assert.ok(textBn.includes('২০২৬'));
  assert.ok(textBn.includes('৩০ কর্মদিবসের'));
});

test('Sec. 2(65) 6-month rounding at 9 yrs 6 mos steps up Auto Gratuity to 45d/yr and invalid range safely zeros severance', () => {
  const nineHalf = calculateFinalSettlement({
    joinDate: '2016-01-01',
    separationDate: '2025-07-10',
    basicWage: 12000,
    grossSalary: 21500,
    hourlyOtRate: 115.38,
    separationReason: 'resignation',
    noticeServedOrGiven: true,
    gratuityPolicy: 'gratuity_auto',
    unavailedEarnedLeaveDays: 0,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  });
  assert.equal(nineHalf.roundedUpBySixMonthRule, true);
  assert.equal(nineHalf.statutoryCompletedYears, 10);
  assert.equal(nineHalf.serviceBenefitDaysPerYear, 45);
  assert.equal(nineHalf.serviceBenefitAmount, 180000);

  const invalid = calculateFinalSettlement({
    joinDate: '2026-06-01',
    separationDate: '2026-01-01',
    basicWage: 9180,
    grossSalary: 17000,
    hourlyOtRate: 88.27,
    separationReason: 'resignation',
    noticeServedOrGiven: false,
    gratuityPolicy: 'statutory',
    unavailedEarnedLeaveDays: 0,
    pendingWorkedDays: 0,
    pendingOtHours: 0,
  });
  assert.equal(invalid.isValidRange, false);
  assert.equal(invalid.serviceBenefitAmount, 0);
  assert.equal(invalid.resignationNoticeDeduction, 0);
});

