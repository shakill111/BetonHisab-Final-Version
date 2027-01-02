import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPaySlipQrSvgData,
  buildPaySlipRefId,
  checkPaySlipReconciliation,
  formatBdtAmountInWordsEn,
  formatCompactNumber,
  formatQtyRateFormula,
  formatSlipCurrencyBDT,
  resolveEffectiveUnitRate,
  resolvePaySlipShareAppUrl,
} from './paySlipHelpers';

test('resolvePaySlipShareAppUrl falls back to canonical URL on localhost or empty origin', () => {
  assert.equal(resolvePaySlipShareAppUrl(''), 'https://betonhisab.app/?source=payslip');
  assert.equal(
    resolvePaySlipShareAppUrl('http://localhost:3000'),
    'https://betonhisab.app/?source=payslip'
  );
  assert.equal(
    resolvePaySlipShareAppUrl('https://betonhisab.com/'),
    'https://betonhisab.com/?source=payslip'
  );
});

test('buildPaySlipQrSvgData creates a valid non-empty ISO-18004 QR path matrix', () => {
  const url = 'https://betonhisab.app/?source=payslip';
  const qr = buildPaySlipQrSvgData(url);
  assert.ok(qr.size >= 21 && qr.size <= 177);
  assert.ok(qr.pathData.startsWith('M'));
  assert.ok(qr.pathData.length > 100);
});

test('formatQtyRateFormula formats snack/night/OT expressions matching Dashboard style', () => {
  // Snack: 40 × ৳40 = ৳1,600
  const snackEn = formatQtyRateFormula({
    quantity: 40,
    rate: 40,
    amount: 1600,
    language: 'en',
    includeEqualsTotal: true,
    maxQtyDecimals: 0,
    maxRateDecimals: 2,
  });
  assert.equal(snackEn, '40 × ৳40 = ৳1,600');

  // Night BN
  const nightBn = formatQtyRateFormula({
    quantity: 5,
    rate: 120,
    amount: 600,
    language: 'bn',
    includeEqualsTotal: false,
    maxQtyDecimals: 0,
    maxRateDecimals: 2,
  });
  assert.equal(nightBn, '৫ × ৳১২০');

  // OT with decimal hours & rate
  const otEn = formatQtyRateFormula({
    quantity: 18.5,
    rate: 65.5,
    amount: 1211.75,
    language: 'en',
    unitLabel: 'hrs',
    maxQtyDecimals: 1,
    maxRateDecimals: 2,
  });
  assert.equal(otEn, '18.5 hrs × ৳65.5');

  // Mixed rate guard: never fabricates a fake unit rate
  const mixed = formatQtyRateFormula({
    quantity: 10,
    rate: 40,
    amount: 460,
    language: 'en',
    rateMatches: false,
    mixedLabel: 'Mixed rates',
  });
  assert.equal(mixed, '10 (Mixed rates)');
});

test('resolveEffectiveUnitRate verifies exact match and detects mixed rates', () => {
  const exact = resolveEffectiveUnitRate({ quantity: 40, amount: 1600, fallbackRate: 40 });
  assert.equal(exact.effectiveRate, 40);
  assert.equal(exact.rateMatches, true);

  const mixed = resolveEffectiveUnitRate({
    quantity: 4,
    amount: 180,
    fallbackRate: 40,
    hasMixedRates: true,
  });
  assert.equal(mixed.rateMatches, false);
  assert.equal(mixed.effectiveRate, 40);
});

test('checkPaySlipReconciliation verifies gross - deductions = netPay', () => {
  const balanced = checkPaySlipReconciliation({
    grossEarnings: 18500,
    totalDeductions: 1200,
    netPay: 17300,
  });
  assert.equal(balanced.isBalanced, true);
  assert.equal(balanced.difference, 0);

  const mismatch = checkPaySlipReconciliation({
    grossEarnings: 18500,
    totalDeductions: 1200,
    netPay: 17000,
  });
  assert.equal(mismatch.isBalanced, false);
  assert.equal(mismatch.difference, -300);
});

test('formatBdtAmountInWordsEn follows Bangladesh Crore/Lakh system including exact poisha', () => {
  assert.equal(formatBdtAmountInWordsEn(0), 'Taka Zero Only');
  assert.equal(formatBdtAmountInWordsEn(15600), 'Taka Fifteen Thousand Six Hundred Only');
  assert.equal(
    formatBdtAmountInWordsEn(17216.54),
    'Taka Seventeen Thousand Two Hundred Sixteen and Fifty Four Poisha Only'
  );
  assert.equal(
    formatBdtAmountInWordsEn(19351.94),
    'Taka Nineteen Thousand Three Hundred Fifty One and Ninety Four Poisha Only'
  );
  assert.equal(formatBdtAmountInWordsEn(0.5), 'Fifty Poisha Only');
  assert.equal(
    formatBdtAmountInWordsEn(125450),
    'Taka One Lakh Twenty Five Thousand Four Hundred Fifty Only'
  );
  assert.equal(formatBdtAmountInWordsEn(10000000), 'Taka One Crore Only');
});

test('formatCompactNumber and buildPaySlipRefId behave deterministically', () => {
  assert.equal(formatCompactNumber(40.0, 2, 'en'), '40');
  assert.equal(formatCompactNumber(40, 0, 'en'), '40');
  assert.equal(formatCompactNumber(100, 0, 'en'), '100');
  assert.equal(formatCompactNumber(0, 0, 'en'), '0');
  assert.equal(formatCompactNumber(120.5, 2, 'en'), '120.5');
  assert.equal(formatCompactNumber(65.5, 2, 'bn'), '৬৫.৫');
  assert.equal(formatCompactNumber(100, 0, 'bn'), '১০০');
  assert.equal(buildPaySlipRefId('2026-12', 'emp-0042', false), 'BH-202612-P0042-ES');
  assert.equal(buildPaySlipRefId('2026-12', 'emp-0042', true), 'BH-202612-P0042-LK');
});

test('formatSlipCurrencyBDT preserves exact poisha when non-zero and omits .00 for whole Taka', () => {
  assert.equal(formatSlipCurrencyBDT(17000, 'en'), '৳17,000');
  assert.equal(formatSlipCurrencyBDT(17216.54, 'en'), '৳17,216.54');
  assert.equal(formatSlipCurrencyBDT(17216.54, 'bn'), '৳১৭,২১৬.৫৪');
  assert.equal(formatSlipCurrencyBDT(176.54, 'bn'), '৳১৭৬.৫৪');
  assert.equal(formatSlipCurrencyBDT(19351.94, 'en'), '৳19,351.94');
  assert.equal(formatSlipCurrencyBDT(0, 'bn'), '৳০');
});
