import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  calculateFinalSettlement,
  formatSettlementShareText,
  normalizeNonNegativeCurrency,
  resolveStatutoryEarnedLeaveEligibility,
  type FinalSettlementInput,
} from './finalSettlementEngine';

function flattenKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      keys.push(...flattenKeys(v as Record<string, unknown>, full));
    } else {
      keys.push(full);
    }
  }
  return keys.sort();
}

const baseInput: FinalSettlementInput = {
  joinDate: '2026-03-01',
  separationDate: '2026-11-30',
  basicWage: 9000,
  dearnessAllowance: 0,
  grossSalary: 18000,
  hourlyOtRate: 86.54,
  separationReason: 'resignation',
  workerCategory: 'permanent_monthly',
  noticeServedOrGiven: true,
  gratuityPolicy: 'statutory',
  unavailedEarnedLeaveDays: 10,
  pendingWorkedDays: 10,
  pendingOtHours: 5,
  advanceDeduction: 500,
};

test('P4.1.1-01: Under-one-year service with manually supplied statutory EL days yields 0 statutory EL payout', () => {
  const elCheck = resolveStatutoryEarnedLeaveEligibility({
    joinDate: '2026-01-01',
    separationDate: '2026-12-30', // 11 months, 29 days (< 12 completed months)
  });
  assert.equal(elCheck.status, 'under_tenure');
  assert.equal(elCheck.isEligible, false);

  const res = calculateFinalSettlement({
    ...baseInput,
    joinDate: '2026-01-01',
    separationDate: '2026-12-30',
    unavailedEarnedLeaveDays: 25,
  });
  assert.equal(res.statutoryEarnedLeaveEligibility, 'under_tenure');
  assert.equal(res.statutoryEarnedLeaveEligible, false);
  assert.equal(res.leaveEncashmentDays, 0);
  assert.equal(res.leaveEncashmentAmount, 0);
});

test('P4.1.1-02: Missing join date with manually supplied statutory EL days yields 0 statutory EL payout', () => {
  const res = calculateFinalSettlement({
    ...baseInput,
    joinDate: '',
    separationDate: '2026-12-15',
    unavailedEarnedLeaveDays: 15,
  });
  assert.equal(res.isValidRange, false);
  assert.equal(res.statutoryEarnedLeaveEligibility, 'unverified_join_date');
  assert.equal(res.statutoryEarnedLeaveEligible, false);
  assert.equal(res.leaveEncashmentDays, 0);
  assert.equal(res.leaveEncashmentAmount, 0);
});

test('P4.1.1-03: Invalid join date yields 0 statutory EL payout', () => {
  const res = calculateFinalSettlement({
    ...baseInput,
    joinDate: '2026-13-45',
    separationDate: '2026-12-15',
    unavailedEarnedLeaveDays: 18,
  });
  assert.equal(res.isValidRange, false);
  assert.equal(res.statutoryEarnedLeaveEligibility, 'unverified_join_date');
  assert.equal(res.statutoryEarnedLeaveEligible, false);
  assert.equal(res.leaveEncashmentDays, 0);
  assert.equal(res.leaveEncashmentAmount, 0);

  const reversed = calculateFinalSettlement({
    ...baseInput,
    joinDate: '2027-01-01',
    separationDate: '2026-12-15',
    unavailedEarnedLeaveDays: 10,
  });
  assert.equal(reversed.statutoryEarnedLeaveEligibility, 'unverified_join_date');
  assert.equal(reversed.leaveEncashmentDays, 0);
  assert.equal(reversed.leaveEncashmentAmount, 0);
});

test('P4.1.1-04: Valid 12+ month service preserves existing statutory EL calculation behavior', () => {
  const res = calculateFinalSettlement({
    ...baseInput,
    joinDate: '2025-12-01',
    separationDate: '2026-12-01', // exactly 12 completed months
    leaveEncashmentWageBase: 'gross', // 18000 / 30 = 600/day
    unavailedEarnedLeaveDays: 12,
  });
  assert.equal(res.statutoryEarnedLeaveEligibility, 'eligible');
  assert.equal(res.statutoryEarnedLeaveEligible, true);
  assert.equal(res.leaveEncashmentDays, 12);
  assert.equal(res.leaveEncashmentAmount, 7200);

  const basicDaRes = calculateFinalSettlement({
    ...baseInput,
    joinDate: '2024-01-01',
    separationDate: '2026-01-01',
    basicWage: 9000,
    dearnessAllowance: 3000, // 12000 / 30 = 400/day
    leaveEncashmentWageBase: 'basic_da',
    unavailedEarnedLeaveDays: 10,
  });
  assert.equal(basicDaRes.statutoryEarnedLeaveEligible, true);
  assert.equal(basicDaRes.leaveEncashmentDays, 10);
  assert.equal(basicDaRes.leaveEncashmentAmount, 4000);
});

test('P4.1.1-05: Voluntary company benefit amount of 0 adds nothing and omits voluntary share text line', () => {
  const withoutVol = calculateFinalSettlement({
    ...baseInput,
    voluntaryCompanyLeaveBenefitAmount: undefined,
  });
  const withZeroVol = calculateFinalSettlement({
    ...baseInput,
    voluntaryCompanyLeaveBenefitAmount: 0,
  });
  assert.equal(withZeroVol.voluntaryCompanyLeaveBenefitAmount, 0);
  assert.equal(withZeroVol.totalEarnings, withoutVol.totalEarnings);
  assert.equal(withZeroVol.netSettlement, withoutVol.netSettlement);

  const shareEn = formatSettlementShareText({
    workerName: 'Amina',
    workerId: 'W-1',
    companyName: 'Test Knit',
    joinDate: baseInput.joinDate,
    separationDate: baseInput.separationDate,
    reasonLabel: 'Resignation',
    result: withZeroVol,
    language: 'en',
  });
  assert.ok(!shareEn.includes('Voluntary Company / Contractual Leave Benefit'));

  const shareBn = formatSettlementShareText({
    workerName: 'আমিনা',
    workerId: 'W-1',
    companyName: 'টেস্ট নিট',
    joinDate: baseInput.joinDate,
    separationDate: baseInput.separationDate,
    reasonLabel: 'ইস্তফা',
    result: withZeroVol,
    language: 'bn',
  });
  assert.ok(!shareBn.includes('ঐচ্ছিক কোম্পানি / চুক্তিভিত্তিক ছুটির সুবিধা'));
});

test('P4.1.1-06..09: Positive voluntary benefit appears separately, adds to totalEarnings and netSettlement exactly once, and never alters statutory EL days', () => {
  const baseline = calculateFinalSettlement({
    ...baseInput,
    unavailedEarnedLeaveDays: 14,
    voluntaryCompanyLeaveBenefitAmount: 0,
  });
  const voluntaryAmount = 2500.5;
  const withVol = calculateFinalSettlement({
    ...baseInput,
    unavailedEarnedLeaveDays: 14,
    voluntaryCompanyLeaveBenefitAmount: voluntaryAmount,
  });

  // Statutory EL stays 0 under 1 year regardless of voluntary benefit
  assert.equal(withVol.leaveEncashmentDays, 0);
  assert.equal(withVol.leaveEncashmentAmount, 0);
  // Voluntary amount is stored separately
  assert.equal(withVol.voluntaryCompanyLeaveBenefitAmount, voluntaryAmount);
  // Included in totalEarnings and netSettlement EXACTLY ONCE
  assert.equal(
    withVol.totalEarnings,
    Math.round((baseline.totalEarnings + voluntaryAmount) * 100) / 100
  );
  assert.equal(
    withVol.netSettlement,
    Math.round((baseline.netSettlement + voluntaryAmount) * 100) / 100
  );
  assert.equal(withVol.totalDeductions, baseline.totalDeductions);

  // Share summaries show separate lines (never merged into statutory EL)
  const shareEn = formatSettlementShareText({
    workerName: 'Amina',
    workerId: 'W-1',
    companyName: 'Test Knit',
    joinDate: baseInput.joinDate,
    separationDate: baseInput.separationDate,
    reasonLabel: 'Resignation',
    result: withVol,
    language: 'en',
  });
  assert.ok(shareEn.includes('Statutory Earned Leave Encashment (0 days):'));
  assert.ok(shareEn.includes('Voluntary Company / Contractual Leave Benefit (Policy):'));

  const shareBn = formatSettlementShareText({
    workerName: 'আমিনা',
    workerId: 'W-1',
    companyName: 'টেস্ট নিট',
    joinDate: baseInput.joinDate,
    separationDate: baseInput.separationDate,
    reasonLabel: 'ইস্তফা',
    result: withVol,
    language: 'bn',
  });
  assert.ok(shareBn.includes('আইনগত অব্যবহৃত অর্জিত ছুটি নগদায়ন'));
  assert.ok(shareBn.includes('ঐচ্ছিক কোম্পানি / চুক্তিভিত্তিক ছুটির সুবিধা (নীতিভিত্তিক):'));
});

test('P4.1.1-10: Negative, NaN, and infinite voluntary benefit values normalize safely to 0', () => {
  assert.equal(normalizeNonNegativeCurrency(-100), 0);
  assert.equal(normalizeNonNegativeCurrency(Number.NaN), 0);
  assert.equal(normalizeNonNegativeCurrency(Number.POSITIVE_INFINITY), 0);
  assert.equal(normalizeNonNegativeCurrency(Number.NEGATIVE_INFINITY), 0);
  assert.equal(normalizeNonNegativeCurrency(undefined), 0);

  for (const badVal of [-500, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    const res = calculateFinalSettlement({
      ...baseInput,
      voluntaryCompanyLeaveBenefitAmount: badVal,
    });
    assert.equal(res.voluntaryCompanyLeaveBenefitAmount, 0);
    assert.ok(Number.isFinite(res.totalEarnings));
    assert.ok(Number.isFinite(res.netSettlement));
  }
});

test('P4.1.1-11: Existing gratuity, notice pay, OT, pending wages, and deduction calculations remain unchanged', () => {
  const withoutVol = calculateFinalSettlement({
    joinDate: '2021-01-01',
    separationDate: '2026-01-01',
    basicWage: 9000,
    dearnessAllowance: 3000,
    grossSalary: 18000,
    hourlyOtRate: 115.38,
    separationReason: 'retrenchment',
    workerCategory: 'permanent_monthly',
    noticeServedOrGiven: false,
    noticeServedDays: 10,
    noticePayWageBase: 'basic_da',
    leaveEncashmentWageBase: 'basic_da',
    gratuityPolicy: 'gratuity_auto',
    unavailedEarnedLeaveDays: 10,
    pendingWorkedDays: 15,
    pendingOtHours: 8,
    pendingAllowances: 400,
    festivalBonusDue: 4500,
    providentFundDue: 6000,
    advanceDeduction: 1000,
    otherDeduction: 250,
    voluntaryCompanyLeaveBenefitAmount: 0,
  });

  const withVol = calculateFinalSettlement({
    joinDate: '2021-01-01',
    separationDate: '2026-01-01',
    basicWage: 9000,
    dearnessAllowance: 3000,
    grossSalary: 18000,
    hourlyOtRate: 115.38,
    separationReason: 'retrenchment',
    workerCategory: 'permanent_monthly',
    noticeServedOrGiven: false,
    noticeServedDays: 10,
    noticePayWageBase: 'basic_da',
    leaveEncashmentWageBase: 'basic_da',
    gratuityPolicy: 'gratuity_auto',
    unavailedEarnedLeaveDays: 10,
    pendingWorkedDays: 15,
    pendingOtHours: 8,
    pendingAllowances: 400,
    festivalBonusDue: 4500,
    providentFundDue: 6000,
    advanceDeduction: 1000,
    otherDeduction: 250,
    voluntaryCompanyLeaveBenefitAmount: 1500,
  });

  // 5 yrs * 30d * 400/d = 60000
  assert.equal(withVol.serviceBenefitAmount, 60000);
  // 20 shortfall notice days * 400/d = 8000
  assert.equal(withVol.noticePayAmount, 8000);
  // 10 statutory EL days * 400/d = 4000 (unchanged by voluntary amount)
  assert.equal(withVol.leaveEncashmentDays, 10);
  assert.equal(withVol.leaveEncashmentAmount, 4000);
  // Pending wages 15 * 600 = 9000, OT 8 * 115.38 = 923.04
  assert.equal(withVol.pendingWagesAmount, 9000);
  assert.equal(withVol.pendingOtAmount, 923.04);
  assert.equal(withVol.totalDeductions, 1250);
  assert.equal(withVol.totalEarnings, Math.round((withoutVol.totalEarnings + 1500) * 100) / 100);
  assert.equal(withVol.netSettlement, Math.round((withoutVol.netSettlement + 1500) * 100) / 100);
});

test('P4.1.1-12: EN/BN translations have matching keys, separate statutory/voluntary labels, and UI never feeds voluntary state into unavailedEarnedLeaveDays', () => {
  const en = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'src/i18n/en.json'), 'utf8'));
  const bn = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'src/i18n/bn.json'), 'utf8'));

  assert.deepEqual(flattenKeys(en), flattenKeys(bn));
  assert.ok(String(en.settlement.leaveEncashmentLine).includes('Statutory'));
  assert.ok(String(bn.settlement.leaveEncashmentLine).includes('আইনগত'));
  assert.ok(String(en.settlement.voluntaryLeaveBenefitLine).includes('Voluntary'));
  assert.ok(String(bn.settlement.voluntaryLeaveBenefitLine).includes('ঐচ্ছিক'));
  assert.notEqual(en.settlement.leaveEncashmentLine, en.settlement.voluntaryLeaveBenefitLine);
  assert.notEqual(bn.settlement.leaveEncashmentLine, bn.settlement.voluntaryLeaveBenefitLine);
  assert.ok(String(en.settlement.earnedLeaveLockedUnder1YearHint).includes('0'));
  assert.ok(String(bn.settlement.earnedLeaveLockedUnder1YearHint).includes('০'));

  const pageSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/pages/FinalSettlementPage.tsx'),
    'utf8'
  );
  assert.ok(!pageSrc.includes('allowVoluntaryUnder1YearEl'));
  assert.ok(pageSrc.includes('voluntaryCompanyLeaveBenefitAmount'));
  assert.ok(pageSrc.includes('resolveStatutoryEarnedLeaveEligibility'));
  assert.ok(pageSrc.includes('disabled={!isStatutoryElEligible}'));

  const cardSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/SettlementResultCard.tsx'),
    'utf8'
  );
  assert.ok(cardSrc.includes("t('settlement.voluntaryLeaveBenefitLine')"));
  assert.ok(cardSrc.includes('visible: result.voluntaryCompanyLeaveBenefitAmount > 0'));
});
