import type {
  FestivalCompLoadErrorKind,
  FestivalCompensationInputRecord,
  FestivalCompensationLoadStatus,
  FestivalCompensationVerificationProvenance,
  FestivalFoodGrainStatus,
  FestivalWageComponentStatus,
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
  | 'da_confirmation_required_for_verification'
  | 'da_amount_required_for_status'
  | 'da_contradicts_confirmed_zero'
  | 'negative_or_invalid_adhoc'
  | 'adhoc_confirmation_required_for_verification'
  | 'adhoc_amount_required_for_status'
  | 'adhoc_contradicts_confirmed_zero'
  | 'negative_or_invalid_food_grain'
  | 'food_grain_not_applicable'
  | 'food_grain_status_required_for_verification'
  | 'food_grain_amount_required_when_applicable'
  | 'contradictory_food_grain_status'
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
  da_status: FestivalWageComponentStatus;
  adhoc_interim_wage_paid: number | null;
  adhoc_status: FestivalWageComponentStatus;
  food_grain_applicable: boolean;
  food_grain_status: FestivalFoodGrainStatus;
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

export interface ClassifiedFestivalCompLoadError {
  loadStatus: 'migration_pending' | 'load_failed';
  errorKind: FestivalCompLoadErrorKind;
  message: string;
}

export interface FestivalCompHydrationResult {
  records: FestivalCompensationInputRecord[];
  loadStatus: FestivalCompensationLoadStatus;
  errorKind: FestivalCompLoadErrorKind | null;
  errorMessage: string | null;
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

function normalizeWageComponentStatus(val: unknown): FestivalWageComponentStatus {
  if (val === 'confirmed_zero' || val === 'amount_entered') return val;
  return 'unknown';
}

function normalizeFoodGrainStatus(val: unknown): FestivalFoodGrainStatus {
  if (val === 'applicable' || val === 'not_applicable') return val;
  return 'unknown';
}

/**
 * Classifies a Supabase query error on `public.festival_compensation_inputs`.
 * Distinguishes a genuinely missing table (migration not applied yet) from
 * permission/RLS errors, expired auth/JWT sessions, network failures, and
 * generic query errors so non-missing-table errors are NEVER disguised as empty success.
 */
export function classifyFestivalCompLoadError(error: unknown): ClassifiedFestivalCompLoadError {
  const errObj = (error && typeof error === 'object' ? error : {}) as {
    code?: unknown;
    status?: unknown;
    statusCode?: unknown;
    message?: unknown;
    details?: unknown;
    name?: unknown;
  };
  const errCode = String(errObj.code ?? '').trim().toUpperCase();
  const statusRaw = Number(errObj.status ?? errObj.statusCode ?? NaN);
  const rawMessage =
    typeof error === 'string'
      ? error
      : String(errObj.message ?? errObj.details ?? '').trim();
  const msgLower = rawMessage.toLowerCase();
  const errName = String(errObj.name ?? '').toLowerCase();

  // 1. Missing table / migration pending
  if (
    errCode === '42P01' ||
    errCode === 'PGRST205' ||
    msgLower.includes('does not exist') ||
    msgLower.includes('could not find the table') ||
    (msgLower.includes('relation') && msgLower.includes('festival_compensation_inputs'))
  ) {
    return {
      loadStatus: 'migration_pending',
      errorKind: 'missing_table',
      message: rawMessage || 'Table festival_compensation_inputs does not exist.',
    };
  }

  // 2. Expired or invalid JWT / session
  if (
    errCode === 'PGRST301' ||
    errCode === 'PGRST302' ||
    errCode === 'PGRST303' ||
    statusRaw === 401 ||
    msgLower.includes('jwt') ||
    msgLower.includes('token expired') ||
    msgLower.includes('session expired') ||
    msgLower.includes('invalid token') ||
    msgLower.includes('not authenticated')
  ) {
    return {
      loadStatus: 'load_failed',
      errorKind: 'auth_expired',
      message: rawMessage || 'Authentication session expired.',
    };
  }

  // 3. Permission / RLS denied
  if (
    errCode === '42501' ||
    statusRaw === 403 ||
    msgLower.includes('permission denied') ||
    msgLower.includes('row-level security') ||
    msgLower.includes('not authorized') ||
    msgLower.includes('forbidden')
  ) {
    return {
      loadStatus: 'load_failed',
      errorKind: 'permission_rls',
      message: rawMessage || 'Permission denied while reading festival compensation inputs.',
    };
  }

  // 4. Network / connectivity failure
  if (
    errName === 'typeerror' ||
    msgLower.includes('failed to fetch') ||
    msgLower.includes('networkerror') ||
    msgLower.includes('network request failed') ||
    msgLower.includes('offline') ||
    msgLower.includes('timed out') ||
    msgLower.includes('timeout') ||
    msgLower.includes('econn') ||
    msgLower.includes('enotfound')
  ) {
    return {
      loadStatus: 'load_failed',
      errorKind: 'network',
      message: rawMessage || 'Network error while loading festival compensation inputs.',
    };
  }

  // 5. Generic database / query error
  return {
    loadStatus: 'load_failed',
    errorKind: 'query_error',
    message: rawMessage || 'Failed to load festival compensation inputs.',
  };
}

/**
 * Pure hydration state resolver for `public.festival_compensation_inputs`.
 * Guarantees:
 * - Missing table -> `migration_pending` (empty in-memory list, no crash).
 * - Any other error -> `load_failed` with classified `errorKind` & `errorMessage`,
 *   NEVER falsely marked as `available` empty success.
 * - Success -> strictly filters rows to `userId` (`r.user_id === userId`).
 */
export function resolveFestivalCompHydrationResult(params: {
  userId: string;
  data: unknown;
  error: unknown;
}): FestivalCompHydrationResult {
  const { userId, data, error } = params;
  if (!userId) {
    return {
      records: [],
      loadStatus: 'idle',
      errorKind: null,
      errorMessage: null,
    };
  }

  if (error) {
    const classified = classifyFestivalCompLoadError(error);
    return {
      records: [],
      loadStatus: classified.loadStatus,
      errorKind: classified.errorKind,
      errorMessage: classified.message,
    };
  }

  // A successful PostgREST SELECT on this table always returns an array (empty [] when no rows).
  // Treat null or non-array data with no error as a malformed response instead of empty success.
  if (!Array.isArray(data)) {
    return {
      records: [],
      loadStatus: 'load_failed',
      errorKind: 'query_error',
      errorMessage:
        'Malformed response received while loading festival compensation inputs (expected an array).',
    };
  }

  const hydratedComp = data
    .map((row) => mapSupabaseRowToCompensationRecord(row as Record<string, unknown>))
    .filter(
      (r): r is FestivalCompensationInputRecord => r !== null && r.user_id === userId
    );

  return {
    records: hydratedComp,
    loadStatus: 'available',
    errorKind: null,
    errorMessage: null,
  };
}

/**
 * Pure state-transition helper shared by session hydration and manual retry.
 * Guarantees:
 * - Stale epoch, signed-out state, or mismatched user NEVER modifies state or restores old rows.
 * - `available`: replaces records with strictly owner-filtered hydrated records.
 * - `migration_pending`: clears records cleanly without retaining another account's rows.
 * - `load_failed`: preserves existing in-memory records ONLY when they belong to the same
 *   currently authenticated user and current hydration epoch (NEVER inherits a prior account's rows).
 */
export function applyFestivalCompHydrationToRecords(params: {
  hydration: FestivalCompHydrationResult;
  existingRecords: FestivalCompensationInputRecord[];
  activeUserId: string;
  requestUserId: string;
  isCurrentEpoch: boolean;
  isAccountSwitch?: boolean;
}): { shouldApply: boolean; nextRecords: FestivalCompensationInputRecord[] } {
  const {
    hydration,
    existingRecords,
    activeUserId,
    requestUserId,
    isCurrentEpoch,
    isAccountSwitch = false,
  } = params;

  if (!isCurrentEpoch || !activeUserId || !requestUserId || activeUserId !== requestUserId) {
    return { shouldApply: false, nextRecords: existingRecords };
  }

  if (hydration.loadStatus === 'available') {
    return {
      shouldApply: true,
      nextRecords: hydration.records.filter((r) => r.user_id === requestUserId),
    };
  }

  if (hydration.loadStatus === 'migration_pending') {
    return { shouldApply: true, nextRecords: [] };
  }

  if (hydration.loadStatus === 'load_failed') {
    if (isAccountSwitch) {
      return { shouldApply: true, nextRecords: [] };
    }
    return {
      shouldApply: true,
      nextRecords: existingRecords.filter((r) => r.user_id === requestUserId),
    };
  }

  return {
    shouldApply: true,
    nextRecords: existingRecords.filter((r) => r.user_id === requestUserId),
  };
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
 * Never estimates missing values, never assumes /26 or /30, never treats blank DA/ad-hoc
 * or default unchecked food-grain status as verified zero/non-applicable, and blocks
 * statutory verification whenever required confirmations are missing or contradicted.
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
  if (isInvalidOptionalNonNegative(draft.manual_confirmed_amount)) {
    errors.push('negative_or_invalid_manual_amount');
  }

  const daStatus = normalizeWageComponentStatus(draft.da_status);
  if (
    daStatus === 'confirmed_zero' &&
    typeof draft.dearness_allowance_paid === 'number' &&
    Number.isFinite(draft.dearness_allowance_paid) &&
    draft.dearness_allowance_paid > 0
  ) {
    errors.push('da_contradicts_confirmed_zero');
  }
  if (
    daStatus === 'amount_entered' &&
    (draft.dearness_allowance_paid === null ||
      draft.dearness_allowance_paid === undefined ||
      typeof draft.dearness_allowance_paid !== 'number' ||
      !Number.isFinite(draft.dearness_allowance_paid) ||
      draft.dearness_allowance_paid < 0)
  ) {
    errors.push('da_amount_required_for_status');
  }

  const adhocStatus = normalizeWageComponentStatus(draft.adhoc_status);
  if (
    adhocStatus === 'confirmed_zero' &&
    typeof draft.adhoc_interim_wage_paid === 'number' &&
    Number.isFinite(draft.adhoc_interim_wage_paid) &&
    draft.adhoc_interim_wage_paid > 0
  ) {
    errors.push('adhoc_contradicts_confirmed_zero');
  }
  if (
    adhocStatus === 'amount_entered' &&
    (draft.adhoc_interim_wage_paid === null ||
      draft.adhoc_interim_wage_paid === undefined ||
      typeof draft.adhoc_interim_wage_paid !== 'number' ||
      !Number.isFinite(draft.adhoc_interim_wage_paid) ||
      draft.adhoc_interim_wage_paid < 0)
  ) {
    errors.push('adhoc_amount_required_for_status');
  }

  const foodGrainStatus = normalizeFoodGrainStatus(draft.food_grain_status);
  if (
    foodGrainStatus === 'not_applicable' &&
    (draft.food_grain_applicable === true ||
      (typeof draft.food_grain_cash_equivalent === 'number' &&
        Number.isFinite(draft.food_grain_cash_equivalent) &&
        draft.food_grain_cash_equivalent > 0))
  ) {
    errors.push('food_grain_not_applicable');
  }
  if (
    foodGrainStatus === 'unknown' &&
    typeof draft.food_grain_cash_equivalent === 'number' &&
    Number.isFinite(draft.food_grain_cash_equivalent) &&
    draft.food_grain_cash_equivalent > 0 &&
    !draft.food_grain_applicable
  ) {
    errors.push('food_grain_not_applicable');
  }
  if (foodGrainStatus === 'applicable') {
    if (draft.food_grain_applicable === false) {
      errors.push('contradictory_food_grain_status');
    }
    if (
      draft.food_grain_cash_equivalent === null ||
      draft.food_grain_cash_equivalent === undefined ||
      typeof draft.food_grain_cash_equivalent !== 'number' ||
      !Number.isFinite(draft.food_grain_cash_equivalent) ||
      draft.food_grain_cash_equivalent <= 0
    ) {
      errors.push('food_grain_amount_required_when_applicable');
    }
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
    if (daStatus === 'unknown') {
      errors.push('da_confirmation_required_for_verification');
    }
    if (adhocStatus === 'unknown') {
      errors.push('adhoc_confirmation_required_for_verification');
    }
    if (foodGrainStatus === 'unknown') {
      errors.push('food_grain_status_required_for_verification');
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
 * Missing legacy confirmation flags are mapped strictly to `'unknown'`.
 */
export function mapCompensationRecordToEngineInput(
  record: FestivalCompensationInputRecord
): FestivalSec119WageBasisInput {
  const isUserAttested =
    record.source_verified === true &&
    record.verification_provenance === 'user_attested_payroll_record';

  const daStatus = normalizeWageComponentStatus(record.da_status);
  const adhocStatus = normalizeWageComponentStatus(record.adhoc_status);
  const foodGrainStatus = normalizeFoodGrainStatus(record.food_grain_status);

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
    daStatus,
    adhocInterimWagePaid:
      typeof record.adhoc_interim_wage_paid === 'number' && Number.isFinite(record.adhoc_interim_wage_paid)
        ? record.adhoc_interim_wage_paid
        : undefined,
    adhocStatus,
    foodGrainApplicable:
      foodGrainStatus === 'applicable'
        ? true
        : foodGrainStatus === 'not_applicable'
          ? false
          : undefined,
    foodGrainApplicabilityStatus: foodGrainStatus,
    foodGrainCashEquivalent:
      foodGrainStatus === 'applicable' &&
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
 * BACKWARD COMPATIBILITY: Missing or legacy `da_status`, `adhoc_status`, or `food_grain_status`
 * columns ALWAYS default to `'unknown'` — never silently upgraded to confirmed zero or not-applicable.
 */
export function mapSupabaseRowToCompensationRecord(
  row: Record<string, unknown>
): FestivalCompensationInputRecord | null {
  if (!row || typeof row !== 'object') return null;
  const id = typeof row.id === 'string' ? row.id : '';
  const userId = typeof row.user_id === 'string' ? row.user_id : '';
  const festivalDate = typeof row.festival_date === 'string' ? row.festival_date.slice(0, 10) : '';
  if (!id || !userId || !isValidIsoDateString(festivalDate)) return null;

  const daStatus = normalizeWageComponentStatus(row.da_status);
  const adhocStatus = normalizeWageComponentStatus(row.adhoc_status);
  const foodGrainStatus = normalizeFoodGrainStatus(row.food_grain_status);
  const foodGrainApplicable = foodGrainStatus === 'applicable' || row.food_grain_applicable === true;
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
    da_status: daStatus,
    adhoc_interim_wage_paid: toNullableNonNegative(row.adhoc_interim_wage_paid),
    adhoc_status: adhocStatus,
    food_grain_applicable: foodGrainApplicable,
    food_grain_status: foodGrainStatus,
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
  const daStatus = normalizeWageComponentStatus(draft.da_status);
  const adhocStatus = normalizeWageComponentStatus(draft.adhoc_status);
  const foodGrainStatus = normalizeFoodGrainStatus(draft.food_grain_status);
  const foodGrainApplicable = foodGrainStatus === 'applicable';
  const sourceVerified = draft.source_verified === true;
  const verificationProvenance: FestivalCompensationVerificationProvenance = sourceVerified
    ? 'user_attested_payroll_record'
    : 'unverified';

  return {
    user_id: userId,
    festival_date: festivalDate,
    preceding_month_year: precedingMonthYear,
    full_time_wages_paid: draft.full_time_wages_paid,
    dearness_allowance_paid:
      daStatus === 'confirmed_zero'
        ? 0
        : daStatus === 'amount_entered'
          ? draft.dearness_allowance_paid
          : draft.dearness_allowance_paid,
    da_status: daStatus,
    adhoc_interim_wage_paid:
      adhocStatus === 'confirmed_zero'
        ? 0
        : adhocStatus === 'amount_entered'
          ? draft.adhoc_interim_wage_paid
          : draft.adhoc_interim_wage_paid,
    adhoc_status: adhocStatus,
    food_grain_applicable: foodGrainApplicable,
    food_grain_status: foodGrainStatus,
    food_grain_cash_equivalent: foodGrainApplicable ? draft.food_grain_cash_equivalent : null,
    actual_worked_days_in_preceding_month: draft.actual_worked_days_in_preceding_month,
    source_verified: sourceVerified,
    verification_provenance: verificationProvenance,
    source_note: (draft.source_note ?? '').trim(),
    manual_confirmed_amount: draft.manual_confirmed_amount,
    manual_confirmation_note: (draft.manual_confirmation_note ?? '').trim(),
  };
}
