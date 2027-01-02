import QRCode from 'qrcode';
import type { LanguagePref } from '../types/rmg';
import {
  formatCurrencyBDT,
  formatNumberLocalized,
  toBengaliDigits,
} from './dateHelpers';
import { roundCurrency } from './salaryCore';

export const PAYSLIP_SHARE_CANONICAL_ORIGIN = 'https://betonhisab.app';

export interface PaySlipQrSvgData {
  size: number;
  pathData: string;
}

/**
 * Resolves the canonical BetonHisab app URL encoded inside the shareable Pay Slip QR code.
 */
export function resolvePaySlipShareAppUrl(origin?: string): string {
  const cleanOrigin = (origin ?? '').trim().replace(/\/+$/, '');
  if (!cleanOrigin || /^https?:\/\/localhost(?::\d+)?$/i.test(cleanOrigin)) {
    return `${PAYSLIP_SHARE_CANONICAL_ORIGIN}/?source=payslip`;
  }
  return `${cleanOrigin}/?source=payslip`;
}

/**
 * Builds a real ISO-18004 vector QR matrix synchronously using QRCode.create
 * so screen preview, JPG export, and PDF export all show a razor-sharp scannable code.
 */
export function buildPaySlipQrSvgData(url: string): PaySlipQrSvgData {
  const qr = QRCode.create(url, { errorCorrectionLevel: 'M' });
  const size = qr.modules.size;
  const segments: string[] = [];

  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (qr.modules.get(row, col)) {
        segments.push(`M${col} ${row}h1v1h-1z`);
      }
    }
  }

  return {
    size,
    pathData: segments.join(''),
  };
}

/**
 * Generates a high-resolution PNG data URL for the Pay Slip QR code.
 * Guarantees crisp rendering inside html2canvas regardless of SVG quirks.
 */
export async function generatePaySlipQrDataUrl(url: string): Promise<string> {
  return QRCode.toDataURL(url, {
    width: 320,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0C0E12',
      light: '#FFFFFF',
    },
  });
}

/**
 * Formats a compact number cleanly (stripping trailing .00 / .0 zeros).
 */
export function formatCompactNumber(
  value: number,
  maxDecimals: number,
  language: LanguagePref
): string {
  const safe = Number.isFinite(value) ? value : 0;
  const fixed = safe.toFixed(maxDecimals);
  const trimmed = fixed.includes('.')
    ? fixed.replace(/0+$/, '').replace(/\.$/, '')
    : fixed;
  const finalStr = trimmed === '-0' ? '0' : trimmed;
  return language === 'bn' ? toBengaliDigits(finalStr) : finalStr;
}

/**
 * Formats a BDT amount on the Pay Slip with exact 2-decimal Poisha precision
 * whenever fractional Poisha is non-zero, so line items, totals, and Amount in Words match exactly.
 */
export function formatSlipCurrencyBDT(
  value: number,
  language: LanguagePref
): string {
  const safe = Number.isFinite(value) ? value : 0;
  const roundedPoisha = Math.round(Math.abs(safe) * 100);
  const hasPoisha = roundedPoisha % 100 !== 0;
  if (!hasPoisha) {
    return formatCurrencyBDT(Math.round(safe), language);
  }
  const sign = safe < 0 ? '-' : '';
  const absFixed = (roundedPoisha / 100).toFixed(2);
  const [intRaw, decPart] = absFixed.split('.');
  const formattedInt = new Intl.NumberFormat('en-IN').format(Number(intRaw));
  const combined = `${sign}৳${formattedInt}.${decPart}`;
  return language === 'bn' ? toBengaliDigits(combined) : combined;
}

/**
 * Computes effective unit rate matching DashboardPage logic:
 * When quantity > 0, derives unit rate from total / quantity and checks exact consistency.
 */
export function resolveEffectiveUnitRate(params: {
  quantity: number;
  amount: number;
  fallbackRate?: number;
  hasMixedRates?: boolean;
  tolerance?: number;
}): {
  effectiveRate: number | null;
  rateMatches: boolean;
} {
  const { quantity, amount, fallbackRate, hasMixedRates = false, tolerance = 0.05 } = params;
  if (hasMixedRates || quantity <= 0) {
    return {
      effectiveRate:
        fallbackRate !== undefined && Number.isFinite(fallbackRate) && fallbackRate >= 0
          ? roundCurrency(fallbackRate)
          : null,
      rateMatches: false,
    };
  }
  const derived = roundCurrency(amount / quantity);
  const matches = Math.abs(roundCurrency(derived * quantity) - roundCurrency(amount)) <= tolerance;
  if (matches) {
    return { effectiveRate: derived, rateMatches: true };
  }
  return {
    effectiveRate:
      fallbackRate !== undefined && Number.isFinite(fallbackRate) && fallbackRate >= 0
        ? roundCurrency(fallbackRate)
        : derived,
    rateMatches: false,
  };
}

/**
 * Formats a clear Dashboard-style breakdown expression such as "40 × ৳40 = ৳1,600"
 * or "18.5 hrs × ৳65.5" without fabricating rates when rates are mixed or missing.
 */
export function formatQtyRateFormula(params: {
  quantity: number;
  rate: number | null;
  amount: number;
  language: LanguagePref;
  unitLabel?: string;
  rateMatches?: boolean;
  includeEqualsTotal?: boolean;
  maxQtyDecimals?: number;
  maxRateDecimals?: number;
  mixedLabel?: string;
}): string {
  const {
    quantity,
    rate,
    amount,
    language,
    unitLabel = '',
    rateMatches = true,
    includeEqualsTotal = false,
    maxQtyDecimals = 0,
    maxRateDecimals = 2,
    mixedLabel,
  } = params;

  const qtyText = formatCompactNumber(quantity, maxQtyDecimals, language);
  const qtyPart = unitLabel ? `${qtyText} ${unitLabel}` : qtyText;

  if (!rateMatches || rate === null || !Number.isFinite(rate)) {
    const fallbackNote = mixedLabel ? ` (${mixedLabel})` : '';
    return `${qtyPart}${fallbackNote}`;
  }

  const rateText = formatCompactNumber(rate, maxRateDecimals, language);
  const expr = `${qtyPart} × ৳${rateText}`;
  if (includeEqualsTotal) {
    return `${expr} = ${formatCurrencyBDT(amount, language)}`;
  }
  return expr;
}

/**
 * Checks whether gross earnings minus total deductions matches net pay cleanly.
 */
export function checkPaySlipReconciliation(params: {
  grossEarnings: number;
  totalDeductions: number;
  netPay: number;
}): {
  expectedNet: number;
  difference: number;
  isBalanced: boolean;
} {
  const expectedNet = roundCurrency(Math.max(0, params.grossEarnings - params.totalDeductions));
  const difference = roundCurrency(params.netPay - expectedNet);
  return {
    expectedNet,
    difference,
    isBalanced: Math.abs(difference) <= 0.05,
  };
}

/**
 * Converts an integer BDT amount into authentic English payroll words (Crore/Lakh system).
 */
export function formatBdtAmountInWordsEn(amount: number): string {
  const safeFinite = Number.isFinite(amount) && amount > 0 ? amount : 0;
  const totalPoisha = Math.round(safeFinite * 100);
  const takaPart = Math.floor(totalPoisha / 100);
  const poishaPart = totalPoisha % 100;
  if (totalPoisha === 0) return 'Taka Zero Only';

  const ones = [
    '',
    'One',
    'Two',
    'Three',
    'Four',
    'Five',
    'Six',
    'Seven',
    'Eight',
    'Nine',
    'Ten',
    'Eleven',
    'Twelve',
    'Thirteen',
    'Fourteen',
    'Fifteen',
    'Sixteen',
    'Seventeen',
    'Eighteen',
    'Nineteen',
  ];
  const tens = [
    '',
    '',
    'Twenty',
    'Thirty',
    'Forty',
    'Fifty',
    'Sixty',
    'Seventy',
    'Eighty',
    'Ninety',
  ];

  const twoDigits = (n: number): string => {
    if (n < 20) return ones[n];
    const t = Math.floor(n / 10);
    const o = n % 10;
    return o > 0 ? `${tens[t]} ${ones[o]}` : tens[t];
  };

  const threeDigits = (n: number): string => {
    const h = Math.floor(n / 100);
    const rem = n % 100;
    const parts: string[] = [];
    if (h > 0) parts.push(`${ones[h]} Hundred`);
    if (rem > 0) parts.push(twoDigits(rem));
    return parts.join(' ');
  };

  let remaining = takaPart;
  const crore = Math.floor(remaining / 10_000_000);
  remaining %= 10_000_000;
  const lakh = Math.floor(remaining / 100_000);
  remaining %= 100_000;
  const thousand = Math.floor(remaining / 1_000);
  remaining %= 1_000;

  const chunks: string[] = [];
  if (crore > 0) chunks.push(`${threeDigits(crore)} Crore`);
  if (lakh > 0) chunks.push(`${twoDigits(lakh)} Lakh`);
  if (thousand > 0) chunks.push(`${twoDigits(thousand)} Thousand`);
  if (remaining > 0) chunks.push(threeDigits(remaining));

  const takaWords = chunks.length > 0 ? `Taka ${chunks.join(' ')}` : '';
  const poishaWords = poishaPart > 0 ? `${twoDigits(poishaPart)} Poisha` : '';

  if (takaWords && poishaWords) {
    return `${takaWords} and ${poishaWords} Only`;
  }
  if (takaWords) {
    return `${takaWords} Only`;
  }
  return `${poishaWords} Only`;
}

export interface PaySlipLineItemInput {
  baseSalary: number;
  otHours: number;
  hourlyOtRate?: number;
  otAmount: number;
  hasMixedOtRates?: boolean;
  /** Combined legacy allowance field (only used directly on legacy locked slips without split). */
  allowances: number;
  /** True when a locked historical slip only saved combined allowances with no snack/night split. */
  isLegacyCombinedAllowances?: boolean;
  snackBillCount?: number;
  snackRate?: number;
  snackAllowance?: number;
  hasMixedSnackRates?: boolean;
  nightBillCount?: number;
  nightRate?: number;
  nightAllowance?: number;
  hasMixedNightRates?: boolean;
  holidayDutyBonus?: number;
  unadjustedHolidayDutyDays?: number;
  dailyBasicRate?: number;
  festivalCompensationConfirmed?: number;
  attendanceBonus: number;
  attendanceBonusMinPresentDays?: number;
  attendanceBonusEligible?: boolean;
  presentDays: number;
  absentDays: number;
  targetBonus: number;
  festivalBonus: number;
  advanceDeduction: number;
  otherDeduction: number;
  absenceDeduction?: number;
  unpaidLeaveDeduction?: number;
  unpaidLeaveDays?: number;
  isLocked: boolean;
  calendarDaysInMonth?: number;
  basicWage?: number;
  houseRent?: number;
  medical?: number;
  conveyance?: number;
  food?: number;
  dearnessAllowance?: number;
  adhocInterimAllowance?: number;
}

export interface PaySlipLineItemRow {
  key: string;
  label: string;
  calculationText: string;
  amount: number;
  tone?: 'default' | 'ot' | 'snack' | 'night' | 'bonus' | 'deduction';
}

export interface WageStructureItem {
  key: string;
  label: string;
  amount: number;
}

/**
 * Formats a concise human-readable reference ID for a pay slip.
 */
export function buildPaySlipRefId(monthYear: string, workerId: string, isLocked: boolean): string {
  const ym = monthYear.replace('-', '');
  const cleanWid = (workerId || 'BH')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(-5)
    .toUpperCase() || '001';
  const tag = isLocked ? 'LK' : 'ES';
  return `BH-${ym}-${cleanWid}-${tag}`;
}

/**
 * Returns localized number with comma grouping (matching PaySlip numbers).
 */
export function formatSlipCount(value: number, language: LanguagePref): string {
  return formatNumberLocalized(value, language);
}
