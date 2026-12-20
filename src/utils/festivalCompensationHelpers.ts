import type {
  FestivalCompensationInputRecord,
  FestivalCompensationVerificationProvenance,
  PaySlip,
} from '../types/rmg';
import {
  type FestivalSec119WageBasisInput,
  getPrecedingMonthYear,
} from './festivalHolidayEngine';
import { isValidIsoDateString } from './fridayDutyEngine';
import {
  getDaysInCalendarMonth,
  matchesScopedUser,
  reconcileMonthlyPaySlips,
} from './salaryCore';

export type FestivalCompensationValidationErrorCode =
  | 'invalid_festival_date'
  | 'invalid_preceding_month'
  | 'negative_or_invalid_full_time_wages'
  | 'negative_or_invalid_da'
  | 'negative_or_invalid_adhoc'
  | 'negative_or_invalid_food_grain'
  | 'food_grain_not_applicable'
  | 'invalid_actual_worked_days'
  | 'actual_worked_days_exceeds_month'
  | 'full_time_wages_required_for_verification'
  | 'actual_worked_days_required_for_verification'
  | 'contradictory_verification_provenance'
  | 'conflicting_preceding_month_payslip'
  | 'negative_or_invalid_manual_amount';

export interface FestivalCompensationDraftInput {
  id?: string;
  festival_date: string;
  preceding_month_year?: string;
  full_time_wages_paid: number | null;
  dearness_allowance_paid: number | null;
  adhoc_interim_wage_paid: number | null;
  food_grain_applicable: boolean;
  food_grain_cash_equivalent: number | null;
  actual_worked_days_in_preceding_month: number | null;
  source_verified: boolean;
  verification_provenance?: FestivalCompensationVerificationProvenance;
  source_note?: string;
  manual_confirmed_amount: number | null;
  manual_confirmation_note?: string;
}

export interface FestivalCompensationValidationResult {
  isValid: boolean;
  errors: FestivalCompensationValidationErrorCode[];
  normalizedPrecedingMonth: string;
  hasPrecedingMonthPaySlipConflict: boolean;
}

function isInvalidOptionalNonNegative(val: number | null | undefined): boolean {
  if (val === null || val === undefined) return false;
  return typeof val !== 'number' || !Number.isFinite(val) || val < 0;
}

function toNullableNonNegative(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

/**
 * Checks whether the immediately preceding calendar month for `festivalDate`
 * has duplicate/conflicting PaySlips owned by `userId`.
 */
export function hasPrecedingMonthPaySlipConflict(
  paySlips: PaySlip[],
  userId: string,
  festivalDate: string
): boolean {
  if (!isValidIsoDateString(festivalDate)) return false;
  const prevMonth = getPrecedingMonthYear(festivalDate);
  if (!prevMonth) return false;
  const recon = reconcileMonthlyPaySlips(paySlips, userId, { yearPrefix: prevMonth });
  return recon.conflictingMonths.includes(prevMonth);
}

/**
 * Validates a Section 119(1) festival-duty compensation input record BEFORE saving.
 * Never estimates missing values, never assumes /26 or /30, and blocks statutory
 * verification whenever required values are missing, invalid, or contradicted by
 * duplicate preceding-month PaySlips.
 */
export function validateFestivalCompensationInput(params: {
  draft: FestivalCompensationDraftInput;
  userId: string;
  paySlips?: PaySlip[];
}): FestivalCompensationValidationResult {
  const { draft, userId, paySlips = [] } = params;
  const errors: FestivalCompensationValidationErrorCode[] = [];

  const festivalDate = (draft.festival_date ?? '').trim();
  const dateValid = isValidIsoDateString(festivalDate);
  if (!dateValid) {
    errors.push('invalid_festival_date');
  }

  const expectedPrevMonth = dateValid ? getPrecedingMonthYear(festivalDate) : '';
  const providedPrevMonth = (draft.preceding_month_year ?? '').trim();
  if (providedPrevMonth && expectedPrevMonth && providedPrevMonth !== expectedPrevMonth) {
    errors.push('invalid_preceding_month');
  }
  const normalizedPrecedingMonth = expectedPrevMonth || providedPrevMonth;

  if (isInvalidOptionalNonNegative(draft.full_time_wages_paid)) {
    errors.push('negative_or_invalid_full_time_wages');
  }
  if (isInvalidOptionalNonNegative(draft.dearness_allowance_paid)) {
    errors.push('negative_or_invalid_da');
  }
  if (isInvalidOptionalNonNegative(draft.adhoc_interim_wage_paid)) {
    errors.push('negative_or_invalid_adhoc');
  }
  if (isInvalidOptionalNonNegative(draft.food_grain_cash_equivalent)) {
    errors.push('negative_or_invalid_food_grain');
  }
  if (
    !draft.food_grain_applicable &&
    typeof draft.food_grain_cash_equivalent === 'number' &&
    Number.isFinite(draft.food_grain_cash_equivalent) &&
    draft.food_grain_cash_equivalent > 0
  ) {
    errors.push('food_grain_not_applicable');
  }
  if (isInvalidOptionalNonNegative(draft.manual_confirmed_amount)) {
    errors.push('negative_or_invalid_manual_amount');
  }

  if (draft.actual_worked_days_in_preceding_month !== null && draft.actual_worked_days_in_preceding_month !== undefined) {
    const days = draft.actual_worked_days_in_preceding_month;
    if (typeof days !== 'number' || !Number.isFinite(days) || days <= 0) {
      errors.push('invalid_actual_worked_days');
    } else if (expectedPrevMonth) {
      const [py, pm] = expectedPrevMonth.split('-').map(Number);
      const maxDays = getDaysInCalendarMonth(pm, py);
      if (days > maxDays) {
        errors.push('actual_worked_days_exceeds_month');
      }
    } else if (days > 31) {
      errors.push('actual_worked_days_exceeds_month');
    }
  }

  const prevConflict = dateValid
    ? hasPrecedingMonthPaySlipConflict(paySlips, userId, festivalDate)
    : false;

  if (draft.source_verified) {
    if (
      draft.verification_provenance &&
      draft.verification_provenance !== 'user_attested_payroll_record'
    ) {
      errors.push('contradictory_verification_provenance');
    }
    if (
      typeof draft.full_time_wages_paid !== 'number' ||
      !Number.isFinite(draft.full_time_wages_paid) ||
      draft.full_time_wages_paid <= 0
    ) {
      errors.push('full_time_wages_required_for_verification');
    }
    if (
      typeof draft.actual_worked_days_in_preceding_month !== 'number' ||
      !Number.isFinite(draft.actual_worked_days_in_preceding_month) ||
      draft.actual_worked_days_in_preceding_month <= 0
    ) {
      errors.push('actual_worked_days_required_for_verification');
    }
    if (prevConflict) {
      errors.push('conflicting_preceding_month_payslip');
    }
  }

  return {
    isValid: errors.length === 0,
    errors: Array.from(new Set(errors)),
    normalizedPrecedingMonth,
    hasPrecedingMonthPaySlipConflict: prevConflict,
  };
}

/**
 * Converts a persisted `FestivalCompensationInputRecord` into the calculation engine's
 * `FestivalSec119WageBasisInput` format without altering or estimating unknown values.
 */
export function mapCompensationRecordToEngineInput(
  record: FestivalCompensationInputRecord
): FestivalSec119WageBasisInput {
  const isUserAttested =
    record.source_verified === true &&
    record.verification_provenance === 'user_attested_payroll_record';

  const manualAmount =
    typeof record.manual_confirmed_amount === 'number' &&
    Number.isFinite(record.manual_confirmed_amount) &&
    record.manual_confirmed_amount > 0
      ? record.manual_confirmed_amount
      : undefined;

  const noteText =
    manualAmount !== undefined
      ? record.manual_confirmation_note.trim() || record.source_note.trim() || 'manual_company_confirmed_payout'
      : record.source_note.trim() || undefined;

  return {
    fullTimeWagesPaid:
      typeof record.full_time_wages_paid === 'number' && Number.isFinite(record.full_time_wages_paid)
        ? record.full_time_wages_paid
        : undefined,
    dearnessAllowancePaid:
      typeof record.dearness_allowance_paid === 'number' && Number.isFinite(record.dearness_allowance_paid)
        ? record.dearness_allowance_paid
        : undefined,
    adhocInterimWagePaid:
      typeof record.adhoc_interim_wage_paid === 'number' && Number.isFinite(record.adhoc_interim_wage_paid)
        ? record.adhoc_interim_wage_paid
        : undefined,
    foodGrainApplicable: record.food_grain_applicable === true,
    foodGrainCashEquivalent:
      record.food_grain_applicable === true &&
      typeof record.food_grain_cash_equivalent === 'number' &&
      Number.isFinite(record.food_grain_cash_equivalent)
        ? record.food_grain_cash_equivalent
        : undefined,
    actualWorkedDaysInPrecedingMonth:
      typeof record.actual_worked_days_in_preceding_month === 'number' &&
      Number.isFinite(record.actual_worked_days_in_preceding_month) &&
      record.actual_worked_days_in_preceding_month > 0
        ? record.actual_worked_days_in_preceding_month
        : undefined,
    sourceVerified: isUserAttested,
    manualConfirmedAmount: manualAmount,
    note: noteText,
  };
}

/**
 * Strictly owner-scoped map of festival dates -> engine `FestivalSec119WageBasisInput`.
 * Foreign users' records are always excluded.
 */
export function buildFestivalCompensationInputsByDate(
  records: FestivalCompensationInputRecord[],
  userId: string
): Record<string, FestivalSec119WageBasisInput> {
  const map: Record<string, FestivalSec119WageBasisInput> = {};
  if (!userId) return map;
  for (const r of records) {
    if (!matchesScopedUser(r.user_id, userId)) continue;
    if (!isValidIsoDateString(r.festival_date)) continue;
    map[r.festival_date] = mapCompensationRecordToEngineInput(r);
  }
  return map;
}

/**
 * Maps a raw Supabase row from `public.festival_compensation_inputs` into the typed client record.
 */
export function mapSupabaseRowToCompensationRecord(
  row: Record<string, unknown>
): FestivalCompensationInputRecord | null {
  const id = typeof row.id === 'string' ? row.id : '';
  const userId = typeof row.user_id === 'string' ? row.user_id : '';
  const festivalDate = typeof row.festival_date === 'string' ? row.festival_date.slice(0, 10) : '';
  if (!id || !userId || !isValidIsoDateString(festivalDate)) return null;

  const foodGrainApplicable = row.food_grain_applicable === true;
  const sourceVerified = row.source_verified === true;
  const rawProv = typeof row.verification_provenance === 'string' ? row.verification_provenance : 'unverified';
  const verificationProvenance: FestivalCompensationVerificationProvenance =
    sourceVerified && rawProv === 'user_attested_payroll_record'
      ? 'user_attested_payroll_record'
      : 'unverified';

  const expectedPrevMonth = getPrecedingMonthYear(festivalDate);
  const rawPrevMonth = typeof row.preceding_month_year === 'string' ? row.preceding_month_year : '';

  return {
    id,
    user_id: userId,
    festival_date: festivalDate,
    preceding_month_year: /^\d{4}-(0[1-9]|1[0-2])$/.test(rawPrevMonth)
      ? rawPrevMonth
      : expectedPrevMonth,
    full_time_wages_paid: toNullableNonNegative(row.full_time_wages_paid),
    dearness_allowance_paid: toNullableNonNegative(row.dearness_allowance_paid),
    adhoc_interim_wage_paid: toNullableNonNegative(row.adhoc_interim_wage_paid),
    food_grain_applicable: foodGrainApplicable,
    food_grain_cash_equivalent: foodGrainApplicable
      ? toNullableNonNegative(row.food_grain_cash_equivalent)
      : null,
    actual_worked_days_in_preceding_month: (() => {
      const n = toNullableNonNegative(row.actual_worked_days_in_preceding_month);
      return n !== null && n > 0 ? n : null;
    })(),
    source_verified: sourceVerified && verificationProvenance === 'user_attested_payroll_record',
    verification_provenance: verificationProvenance,
    source_note: typeof row.source_note === 'string' ? row.source_note : '',
    manual_confirmed_amount: toNullableNonNegative(row.manual_confirmed_amount),
    manual_confirmation_note:
      typeof row.manual_confirmation_note === 'string' ? row.manual_confirmation_note : '',
    created_at: typeof row.created_at === 'string' ? row.created_at : undefined,
    updated_at: typeof row.updated_at === 'string' ? row.updated_at : undefined,
  };
}

/**
 * Builds the sanitized Supabase insert/upsert payload tied strictly to `userId`.
 */
export function mapCompensationRecordToSupabasePayload(params: {
  userId: string;
  draft: FestivalCompensationDraftInput;
}): Record<string, unknown> {
  const { userId, draft } = params;
  const festivalDate = draft.festival_date.trim();
  const precedingMonthYear = getPrecedingMonthYear(festivalDate);
  const foodGrainApplicable = draft.food_grain_applicable === true;
  const sourceVerified = draft.source_verified === true;
  const verificationProvenance: FestivalCompensationVerificationProvenance = sourceVerified
    ? 'user_attested_payroll_record'
    : 'unverified';

  return {
    user_id: userId,
    festival_date: festivalDate,
    preceding_month_year: precedingMonthYear,
    full_time_wages_paid: draft.full_time_wages_paid,
    dearness_allowance_paid: draft.dearness_allowance_paid,
    adhoc_interim_wage_paid: draft.adhoc_interim_wage_paid,
    food_grain_applicable: foodGrainApplicable,
    food_grain_cash_equivalent: foodGrainApplicable ? draft.food_grain_cash_equivalent : null,
    actual_worked_days_in_preceding_month: draft.actual_worked_days_in_preceding_month,
    source_verified: sourceVerified,
    verification_provenance: verificationProvenance,
    source_note: (draft.source_note ?? '').trim(),
    manual_confirmed_amount: draft.manual_confirmed_amount,
    manual_confirmation_note: (draft.manual_confirmation_note ?? '').trim(),
  };
}
