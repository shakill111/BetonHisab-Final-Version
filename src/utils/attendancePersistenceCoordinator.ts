import type {
  AttendanceDutyType,
  AttendanceStatus,
  OvertimeDutyType,
  OvertimeEntryMethod,
  OvertimeRateProvenance,
} from '../types/rmg';
import { isValidIsoDateString } from './fridayDutyEngine';

export type AttendanceSaveStatus =
  | 'saved'
  | 'cancelled_account_changed'
  | 'partial_saved_reconcile_required'
  | 'failed';

export type AttendanceSaveStage =
  | 'validation'
  | 'holiday_conflict_update'
  | 'attendance_delete'
  | 'attendance_upsert'
  | 'attendance_fallback_upsert'
  | 'overtime_upsert'
  | 'overtime_fallback_upsert'
  | 'overtime_delete'
  | 'local_state_commit';

export type AttendanceSaveCode =
  | 'INVALID_DATE'
  | 'INVALID_OT_HOURS'
  | 'SESSION_CHANGED_BEFORE_SAVE'
  | 'SESSION_CHANGED_AFTER_HOLIDAY_CONFLICT_UPDATE'
  | 'SESSION_CHANGED_AFTER_ATTENDANCE_DELETE'
  | 'SESSION_CHANGED_BEFORE_ATTENDANCE_FALLBACK'
  | 'SESSION_CHANGED_AFTER_ATTENDANCE_UPSERT'
  | 'SESSION_CHANGED_AFTER_ATTENDANCE_FALLBACK'
  | 'SESSION_CHANGED_BEFORE_OVERTIME_FALLBACK'
  | 'SESSION_CHANGED_AFTER_OVERTIME_UPSERT'
  | 'SESSION_CHANGED_AFTER_OVERTIME_DELETE'
  | 'SESSION_CHANGED_BEFORE_LOCAL_COMMIT'
  | 'HOLIDAY_CONFLICT_UPDATE_FAILED'
  | 'ATTENDANCE_DELETE_FAILED'
  | 'ATTENDANCE_SAVE_FAILED'
  | 'ATTENDANCE_FALLBACK_FAILED'
  | 'OVERTIME_SAVE_FAILED'
  | 'OVERTIME_CLEAR_FAILED';

export interface AttendanceSaveCloudProgress {
  holidayConflictUpdated: boolean;
  attendanceDeleted?: boolean;
  attendancePersisted: boolean;
  attendanceFallbackPersisted?: boolean;
  overtimePersisted: boolean;
  overtimeCleared: boolean;
  localStateCommitted: boolean;
}

export interface AttendanceSaveResult {
  status: AttendanceSaveStatus;
  /** Strictly true ONLY when every requested cloud and local step succeeded under the same session. */
  ok: boolean;
  cloudProgress: AttendanceSaveCloudProgress;
  stage?: AttendanceSaveStage;
  code?: AttendanceSaveCode;
  /** Internal non-UI diagnostic context; never display verbatim to end users. */
  diagnostic?: string;
}

export interface AttendanceCloudErrorLike {
  message?: string | null;
}

export interface AttendanceCloudResult {
  error: AttendanceCloudErrorLike | null;
}

export interface OwnerScopedStateStore<TState> {
  /** Reads the authoritative synchronous current state snapshot. */
  getSnapshot: () => TState;
  /** Extracts the owner ID from the exact snapshot being committed. */
  getOwnerId: (snapshot: TState) => string;
  /** Synchronously updates both the ref snapshot and React state with a concrete next snapshot. */
  commitSnapshot: (nextState: TState) => void;
}

/**
 * Deterministically commits an owner-scoped local state transition against the authoritative
 * synchronous state snapshot. Unlike calling React `setState(updater)` and returning `true`
 * optimistically, this returns `true` ONLY when the transition was actually verified and
 * committed for `expectedUserId`.
 */
export function commitOwnerScopedState<TState>(params: {
  store: OwnerScopedStateStore<TState>;
  expectedUserId: string;
  isSameActiveSession: () => boolean;
  computeNext: (verifiedSnapshot: TState) => TState;
}): boolean {
  const { store, expectedUserId, isSameActiveSession, computeNext } = params;
  if (!isSameActiveSession()) {
    return false;
  }
  const snapshot = store.getSnapshot();
  if (store.getOwnerId(snapshot) !== expectedUserId) {
    return false;
  }
  const nextState = computeNext(snapshot);
  // Guard against any synchronous session/owner mutation occurring while computing nextState.
  if (!isSameActiveSession() || store.getOwnerId(store.getSnapshot()) !== expectedUserId) {
    return false;
  }
  if (nextState !== snapshot) {
    store.commitSnapshot(nextState);
  }
  return true;
}

export interface AttendanceCloudClient {
  updateHolidayConflict: (params: {
    userId: string;
    workDate: string;
  }) => Promise<AttendanceCloudResult>;
  upsertAttendance: (payload: Record<string, unknown>) => Promise<AttendanceCloudResult>;
  upsertOvertime: (payload: Record<string, unknown>) => Promise<AttendanceCloudResult>;
  deleteOvertime: (params: { userId: string; date: string }) => Promise<AttendanceCloudResult>;
}

export interface ExecuteAttendanceAndOtSaveParams {
  /** Authenticated or local owner ID captured once before any awaited boundary. */
  userId: string;
  /** Returns true only while the active session still belongs to `userId`. */
  isSameActiveSession: () => boolean;
  /** True when mutations should be persisted to Supabase before committing local state. */
  useCloud: boolean;
  cloud?: AttendanceCloudClient | null;
  onNetworkFailure?: () => void;
  input: {
    date: string;
    status: AttendanceStatus;
    note: string;
    isHolidayAdjustment: boolean;
    dutyType: AttendanceDutyType;
    alternativeHolidayDate: string | null;
    holidayReason: string;
    otHours: number;
    effectiveHours: number;
    effectiveSnack: boolean;
    effectiveNight: boolean;
    otTotal: number;
    overtimeDutyType: OvertimeDutyType;
    overtimeEntryMethod?: OvertimeEntryMethod;
    overtimeStartTime?: string | null;
    overtimeEndTime?: string | null;
    overtimeBreakDuration: number;
    replaceHolidayConflictWorkDate?: string | null;
    appliedHourlyOtRate?: number | null;
    appliedSnackRate?: number | null;
    appliedNightRate?: number | null;
    pureOtAmount?: number | null;
    snackAllowanceAmount?: number | null;
    nightAllowanceAmount?: number | null;
    compensationVersionId?: string | null;
    rateProvenance?: OvertimeRateProvenance | null;
    calculationVersion?: string | null;
  };
  /** Commits owner-scoped local React state. Returns true if committed, false if skipped due to session mismatch. */
  commitLocalState: () => boolean;
}

function isSchemaColumnError(error: AttendanceCloudErrorLike | null | undefined): boolean {
  const msg = typeof error?.message === 'string' ? error.message : '';
  return /column|schema cache/i.test(msg);
}

/**
 * Pure shared check: returns true if ANY cloud mutation already completed successfully.
 * Deliberately excludes `localStateCommitted` because local commit is not a cloud write.
 */
export function hasCompletedCloudMutation(
  cloudProgress: AttendanceSaveCloudProgress
): boolean {
  return Boolean(
    cloudProgress.holidayConflictUpdated ||
      cloudProgress.attendanceDeleted ||
      cloudProgress.attendancePersisted ||
      cloudProgress.attendanceFallbackPersisted ||
      cloudProgress.overtimePersisted ||
      cloudProgress.overtimeCleared
  );
}

/**
 * Classifies an account-switch interruption or rejected local commit strictly according to
 * whether any cloud mutation has already completed successfully.
 */
function classifyInterruptedSaveStatus(
  cloudProgress: AttendanceSaveCloudProgress
): 'partial_saved_reconcile_required' | 'cancelled_account_changed' {
  return hasCompletedCloudMutation(cloudProgress)
    ? 'partial_saved_reconcile_required'
    : 'cancelled_account_changed';
}

/**
 * Classifies a cloud error strictly according to whether an earlier cloud mutation already
 * completed successfully.
 */
function classifyCloudFailureStatus(
  cloudProgress: AttendanceSaveCloudProgress
): 'partial_saved_reconcile_required' | 'failed' {
  return hasCompletedCloudMutation(cloudProgress)
    ? 'partial_saved_reconcile_required'
    : 'failed';
}

/**
 * Executes an Attendance + Overtime save with strict session-identity checks across every
 * async boundary. Never silently resolves as successful when cancelled or partially persisted.
 *
 * - All cloud writes remain scoped strictly to the originally captured `userId`.
 * - If a session switch or rejected local commit occurs after ANY cloud write already
 *   succeeded, returns `partial_saved_reconcile_required` with accurate `cloudProgress`
 *   and NEVER writes into the newly active account's local state.
 * - Returns `cancelled_account_changed` ONLY when no cloud mutation completed.
 */
export async function executeAttendanceAndOtSave(
  params: ExecuteAttendanceAndOtSaveParams
): Promise<AttendanceSaveResult> {
  const { userId, isSameActiveSession, useCloud, cloud, onNetworkFailure, input, commitLocalState } =
    params;

  const cloudProgress: AttendanceSaveCloudProgress = {
    holidayConflictUpdated: false,
    attendancePersisted: false,
    overtimePersisted: false,
    overtimeCleared: false,
    localStateCommitted: false,
  };

  if (!isValidIsoDateString(input.date)) {
    return {
      status: 'failed',
      ok: false,
      stage: 'validation',
      code: 'INVALID_DATE',
      cloudProgress,
    };
  }

  if (!Number.isFinite(input.otHours) || input.otHours < 0 || input.otHours > 16) {
    return {
      status: 'failed',
      ok: false,
      stage: 'validation',
      code: 'INVALID_OT_HOURS',
      cloudProgress,
    };
  }

  if (!isSameActiveSession()) {
    return {
      status: 'cancelled_account_changed',
      ok: false,
      stage: input.replaceHolidayConflictWorkDate ? 'holiday_conflict_update' : 'attendance_upsert',
      code: 'SESSION_CHANGED_BEFORE_SAVE',
      cloudProgress,
    };
  }

  if (useCloud && cloud) {
    if (input.replaceHolidayConflictWorkDate) {
      let conflictErr: AttendanceCloudErrorLike | null = null;
      try {
        const res = await cloud.updateHolidayConflict({
          userId,
          workDate: input.replaceHolidayConflictWorkDate,
        });
        conflictErr = res?.error ?? null;
      } catch (err) {
        conflictErr = { message: err instanceof Error ? err.message : 'Network error' };
      }

      if (conflictErr) {
        onNetworkFailure?.();
        return {
          status: 'failed',
          ok: false,
          stage: 'holiday_conflict_update',
          code: 'HOLIDAY_CONFLICT_UPDATE_FAILED',
          diagnostic: conflictErr.message ?? undefined,
          cloudProgress,
        };
      }

      cloudProgress.holidayConflictUpdated = true;

      if (!isSameActiveSession()) {
        return {
          status: classifyInterruptedSaveStatus(cloudProgress),
          ok: false,
          stage: 'holiday_conflict_update',
          code: 'SESSION_CHANGED_AFTER_HOLIDAY_CONFLICT_UPDATE',
          cloudProgress,
        };
      }
    }

    const fullAttPayload: Record<string, unknown> = {
      user_id: userId,
      date: input.date,
      status: input.status,
      note: input.note,
      is_holiday_adjustment: input.isHolidayAdjustment,
      duty_type: input.dutyType,
      alternative_holiday_date: input.alternativeHolidayDate,
      holiday_reason: input.holidayReason,
    };

    let attErr: AttendanceCloudErrorLike | null = null;
    try {
      const attRes = await cloud.upsertAttendance(fullAttPayload);
      attErr = attRes?.error ?? null;
    } catch (err) {
      attErr = { message: err instanceof Error ? err.message : 'Network error' };
    }

    let finalAttErr = attErr;
    let attFailedStage: AttendanceSaveStage = 'attendance_upsert';
    if (attErr && isSchemaColumnError(attErr)) {
      if (!isSameActiveSession()) {
        return {
          status: classifyInterruptedSaveStatus(cloudProgress),
          ok: false,
          stage: 'attendance_fallback_upsert',
          code: 'SESSION_CHANGED_BEFORE_ATTENDANCE_FALLBACK',
          cloudProgress,
        };
      }
      attFailedStage = 'attendance_fallback_upsert';
      try {
        const fallbackRes = await cloud.upsertAttendance({
          user_id: userId,
          date: input.date,
          status: input.status,
          note: input.note,
          is_holiday_adjustment: input.isHolidayAdjustment,
        });
        finalAttErr = fallbackRes?.error ?? null;
      } catch (err) {
        finalAttErr = { message: err instanceof Error ? err.message : 'Network error' };
      }
    }

    if (finalAttErr) {
      onNetworkFailure?.();
      return {
        status: classifyCloudFailureStatus(cloudProgress),
        ok: false,
        stage: attFailedStage,
        code: 'ATTENDANCE_SAVE_FAILED',
        diagnostic: finalAttErr.message ?? undefined,
        cloudProgress,
      };
    }

    cloudProgress.attendancePersisted = true;

    if (!isSameActiveSession()) {
      return {
        status: classifyInterruptedSaveStatus(cloudProgress),
        ok: false,
        stage: 'attendance_upsert',
        code: 'SESSION_CHANGED_AFTER_ATTENDANCE_UPSERT',
        cloudProgress,
      };
    }

    const shouldPersistOt =
      input.effectiveHours > 0 || input.effectiveSnack || input.effectiveNight;

    if (shouldPersistOt) {
      const fullOtPayload: Record<string, unknown> = {
        user_id: userId,
        date: input.date,
        hours: input.effectiveHours,
        snack_bill: input.effectiveSnack,
        night_bill: input.effectiveNight,
        calculated_amount: input.otTotal,
        duty_type: input.overtimeDutyType,
        overtime_entry_method: input.overtimeEntryMethod ?? 'hours',
        overtime_start_time: input.overtimeStartTime ?? null,
        overtime_end_time: input.overtimeEndTime ?? null,
        overtime_break_duration: input.overtimeBreakDuration,
        ...(input.appliedHourlyOtRate !== undefined ? { applied_hourly_ot_rate: input.appliedHourlyOtRate } : {}),
        ...(input.appliedSnackRate !== undefined ? { applied_snack_rate: input.appliedSnackRate } : {}),
        ...(input.appliedNightRate !== undefined ? { applied_night_rate: input.appliedNightRate } : {}),
        ...(input.pureOtAmount !== undefined ? { pure_ot_amount: input.pureOtAmount } : {}),
        ...(input.snackAllowanceAmount !== undefined ? { snack_allowance_amount: input.snackAllowanceAmount } : {}),
        ...(input.nightAllowanceAmount !== undefined ? { night_allowance_amount: input.nightAllowanceAmount } : {}),
        ...(input.compensationVersionId !== undefined ? { compensation_version_id: input.compensationVersionId } : {}),
        ...(input.rateProvenance !== undefined ? { rate_provenance: input.rateProvenance } : {}),
        ...(input.calculationVersion !== undefined ? { calculation_version: input.calculationVersion } : {}),
      };

      let otErr: AttendanceCloudErrorLike | null = null;
      try {
        const otRes = await cloud.upsertOvertime(fullOtPayload);
        otErr = otRes?.error ?? null;
      } catch (err) {
        otErr = { message: err instanceof Error ? err.message : 'Network error' };
      }

      let finalOtErr = otErr;
      let otFailedStage: AttendanceSaveStage = 'overtime_upsert';
      if (otErr && isSchemaColumnError(otErr)) {
        if (!isSameActiveSession()) {
          return {
            status: classifyInterruptedSaveStatus(cloudProgress),
            ok: false,
            stage: 'overtime_fallback_upsert',
            code: 'SESSION_CHANGED_BEFORE_OVERTIME_FALLBACK',
            cloudProgress,
          };
        }
        otFailedStage = 'overtime_fallback_upsert';
        try {
          const fallbackRes = await cloud.upsertOvertime({
            user_id: userId,
            date: input.date,
            hours: input.effectiveHours,
            snack_bill: input.effectiveSnack,
            night_bill: input.effectiveNight,
            calculated_amount: input.otTotal,
          });
          finalOtErr = fallbackRes?.error ?? null;
        } catch (err) {
          finalOtErr = { message: err instanceof Error ? err.message : 'Network error' };
        }
      }

      if (finalOtErr) {
        onNetworkFailure?.();
        return {
          status: classifyCloudFailureStatus(cloudProgress),
          ok: false,
          stage: otFailedStage,
          code: 'OVERTIME_SAVE_FAILED',
          diagnostic: finalOtErr.message ?? undefined,
          cloudProgress,
        };
      }

      cloudProgress.overtimePersisted = true;

      if (!isSameActiveSession()) {
        return {
          status: classifyInterruptedSaveStatus(cloudProgress),
          ok: false,
          stage: 'overtime_upsert',
          code: 'SESSION_CHANGED_AFTER_OVERTIME_UPSERT',
          cloudProgress,
        };
      }
    } else {
      let otDelErr: AttendanceCloudErrorLike | null = null;
      try {
        const delRes = await cloud.deleteOvertime({ userId, date: input.date });
        otDelErr = delRes?.error ?? null;
      } catch (err) {
        otDelErr = { message: err instanceof Error ? err.message : 'Network error' };
      }

      if (otDelErr) {
        onNetworkFailure?.();
        return {
          status: classifyCloudFailureStatus(cloudProgress),
          ok: false,
          stage: 'overtime_delete',
          code: 'OVERTIME_CLEAR_FAILED',
          diagnostic: otDelErr.message ?? undefined,
          cloudProgress,
        };
      }

      cloudProgress.overtimeCleared = true;

      if (!isSameActiveSession()) {
        return {
          status: classifyInterruptedSaveStatus(cloudProgress),
          ok: false,
          stage: 'overtime_delete',
          code: 'SESSION_CHANGED_AFTER_OVERTIME_DELETE',
          cloudProgress,
        };
      }
    }
  }

  if (!isSameActiveSession()) {
    return {
      status: classifyInterruptedSaveStatus(cloudProgress),
      ok: false,
      stage: 'local_state_commit',
      code: 'SESSION_CHANGED_BEFORE_LOCAL_COMMIT',
      cloudProgress,
    };
  }

  const committed = commitLocalState();
  if (!committed) {
    return {
      status: classifyInterruptedSaveStatus(cloudProgress),
      ok: false,
      stage: 'local_state_commit',
      code: 'SESSION_CHANGED_BEFORE_LOCAL_COMMIT',
      cloudProgress,
    };
  }

  cloudProgress.localStateCommitted = true;
  return {
    status: 'saved',
    ok: true,
    cloudProgress,
  };
}

export interface OvertimeOnlyCloudClient {
  deleteAttendance: (params: { userId: string; date: string }) => Promise<AttendanceCloudResult>;
  upsertAttendance: (payload: Record<string, unknown>) => Promise<AttendanceCloudResult>;
  upsertOvertime: (payload: Record<string, unknown>) => Promise<AttendanceCloudResult>;
  deleteOvertime: (params: { userId: string; date: string }) => Promise<AttendanceCloudResult>;
}

export interface ExecuteOvertimeOnlySaveParams {
  /** Authenticated or local owner ID captured once before any awaited boundary. */
  userId: string;
  /** Returns true only while the active session still belongs to `userId`. */
  isSameActiveSession: () => boolean;
  /** True when mutations should be persisted to Supabase before committing local state. */
  useCloud: boolean;
  cloud?: OvertimeOnlyCloudClient | null;
  onNetworkFailure?: () => void;
  input: {
    date: string;
    rawHours: number;
    effectiveHours: number;
    snackBill: boolean;
    nightBill: boolean;
    otTotal: number;
    dutyType: OvertimeDutyType;
    overtimeEntryMethod?: OvertimeEntryMethod;
    overtimeStartTime?: string | null;
    overtimeEndTime?: string | null;
    overtimeBreakDuration: number;
    shouldRemoveAttendance: boolean;
    needsAttendanceFallback: boolean;
    appliedHourlyOtRate?: number | null;
    appliedSnackRate?: number | null;
    appliedNightRate?: number | null;
    pureOtAmount?: number | null;
    snackAllowanceAmount?: number | null;
    nightAllowanceAmount?: number | null;
    compensationVersionId?: string | null;
    rateProvenance?: OvertimeRateProvenance | null;
    calculationVersion?: string | null;
  };
  /** Deterministically commits owner-scoped local state. Returns true ONLY when actually committed. */
  commitLocalState: () => boolean;
}

/**
 * Executes an Overtime-Only save with strict session-identity checks across every async
 * boundary: optional Attendance deletion, Overtime upsert (with schema-column fallback) or
 * Overtime deletion, optional Attendance fallback upsert, and deterministic local commit.
 *
 * Never reports success when cancelled, partially persisted, or rejected by local state commit.
 */
export async function executeOvertimeOnlySave(
  params: ExecuteOvertimeOnlySaveParams
): Promise<AttendanceSaveResult> {
  const { userId, isSameActiveSession, useCloud, cloud, onNetworkFailure, input, commitLocalState } =
    params;

  const cloudProgress: AttendanceSaveCloudProgress = {
    holidayConflictUpdated: false,
    attendanceDeleted: false,
    attendancePersisted: false,
    attendanceFallbackPersisted: false,
    overtimePersisted: false,
    overtimeCleared: false,
    localStateCommitted: false,
  };

  if (!isValidIsoDateString(input.date)) {
    return {
      status: 'failed',
      ok: false,
      stage: 'validation',
      code: 'INVALID_DATE',
      cloudProgress,
    };
  }

  if (!Number.isFinite(input.rawHours) || input.rawHours < 0 || input.rawHours > 16) {
    return {
      status: 'failed',
      ok: false,
      stage: 'validation',
      code: 'INVALID_OT_HOURS',
      cloudProgress,
    };
  }

  const shouldPersistOt = input.effectiveHours > 0 || input.snackBill || input.nightBill;

  if (!isSameActiveSession()) {
    return {
      status: 'cancelled_account_changed',
      ok: false,
      stage: input.shouldRemoveAttendance
        ? 'attendance_delete'
        : shouldPersistOt
          ? 'overtime_upsert'
          : 'overtime_delete',
      code: 'SESSION_CHANGED_BEFORE_SAVE',
      cloudProgress,
    };
  }

  if (useCloud && cloud) {
    if (input.shouldRemoveAttendance) {
      let rmErr: AttendanceCloudErrorLike | null = null;
      try {
        const res = await cloud.deleteAttendance({ userId, date: input.date });
        rmErr = res?.error ?? null;
      } catch (err) {
        rmErr = { message: err instanceof Error ? err.message : 'Network error' };
      }

      if (rmErr) {
        onNetworkFailure?.();
        return {
          status: 'failed',
          ok: false,
          stage: 'attendance_delete',
          code: 'ATTENDANCE_DELETE_FAILED',
          diagnostic: rmErr.message ?? undefined,
          cloudProgress,
        };
      }

      cloudProgress.attendanceDeleted = true;

      if (!isSameActiveSession()) {
        return {
          status: classifyInterruptedSaveStatus(cloudProgress),
          ok: false,
          stage: 'attendance_delete',
          code: 'SESSION_CHANGED_AFTER_ATTENDANCE_DELETE',
          cloudProgress,
        };
      }
    }

    if (shouldPersistOt) {
      const fullOtPayload: Record<string, unknown> = {
        user_id: userId,
        date: input.date,
        hours: input.effectiveHours,
        snack_bill: input.snackBill,
        night_bill: input.nightBill,
        calculated_amount: input.otTotal,
        duty_type: input.dutyType,
        overtime_entry_method: input.overtimeEntryMethod ?? 'hours',
        overtime_start_time: input.overtimeStartTime ?? null,
        overtime_end_time: input.overtimeEndTime ?? null,
        overtime_break_duration: input.overtimeBreakDuration,
        ...(input.appliedHourlyOtRate !== undefined ? { applied_hourly_ot_rate: input.appliedHourlyOtRate } : {}),
        ...(input.appliedSnackRate !== undefined ? { applied_snack_rate: input.appliedSnackRate } : {}),
        ...(input.appliedNightRate !== undefined ? { applied_night_rate: input.appliedNightRate } : {}),
        ...(input.pureOtAmount !== undefined ? { pure_ot_amount: input.pureOtAmount } : {}),
        ...(input.snackAllowanceAmount !== undefined ? { snack_allowance_amount: input.snackAllowanceAmount } : {}),
        ...(input.nightAllowanceAmount !== undefined ? { night_allowance_amount: input.nightAllowanceAmount } : {}),
        ...(input.compensationVersionId !== undefined ? { compensation_version_id: input.compensationVersionId } : {}),
        ...(input.rateProvenance !== undefined ? { rate_provenance: input.rateProvenance } : {}),
        ...(input.calculationVersion !== undefined ? { calculation_version: input.calculationVersion } : {}),
      };

      let otErr: AttendanceCloudErrorLike | null = null;
      try {
        const otRes = await cloud.upsertOvertime(fullOtPayload);
        otErr = otRes?.error ?? null;
      } catch (err) {
        otErr = { message: err instanceof Error ? err.message : 'Network error' };
      }

      let finalOtErr = otErr;
      let otFailedStage: AttendanceSaveStage = 'overtime_upsert';
      if (otErr && isSchemaColumnError(otErr)) {
        if (!isSameActiveSession()) {
          return {
            status: classifyInterruptedSaveStatus(cloudProgress),
            ok: false,
            stage: 'overtime_fallback_upsert',
            code: 'SESSION_CHANGED_BEFORE_OVERTIME_FALLBACK',
            cloudProgress,
          };
        }
        otFailedStage = 'overtime_fallback_upsert';
        try {
          const fallbackRes = await cloud.upsertOvertime({
            user_id: userId,
            date: input.date,
            hours: input.effectiveHours,
            snack_bill: input.snackBill,
            night_bill: input.nightBill,
            calculated_amount: input.otTotal,
          });
          finalOtErr = fallbackRes?.error ?? null;
        } catch (err) {
          finalOtErr = { message: err instanceof Error ? err.message : 'Network error' };
        }
      }

      if (finalOtErr) {
        onNetworkFailure?.();
        return {
          status: classifyCloudFailureStatus(cloudProgress),
          ok: false,
          stage: otFailedStage,
          code: 'OVERTIME_SAVE_FAILED',
          diagnostic: finalOtErr.message ?? undefined,
          cloudProgress,
        };
      }

      cloudProgress.overtimePersisted = true;

      if (!isSameActiveSession()) {
        return {
          status: classifyInterruptedSaveStatus(cloudProgress),
          ok: false,
          stage: 'overtime_upsert',
          code: 'SESSION_CHANGED_AFTER_OVERTIME_UPSERT',
          cloudProgress,
        };
      }
    } else {
      let delOtErr: AttendanceCloudErrorLike | null = null;
      try {
        const delRes = await cloud.deleteOvertime({ userId, date: input.date });
        delOtErr = delRes?.error ?? null;
      } catch (err) {
        delOtErr = { message: err instanceof Error ? err.message : 'Network error' };
      }

      if (delOtErr) {
        onNetworkFailure?.();
        return {
          status: classifyCloudFailureStatus(cloudProgress),
          ok: false,
          stage: 'overtime_delete',
          code: 'OVERTIME_CLEAR_FAILED',
          diagnostic: delOtErr.message ?? undefined,
          cloudProgress,
        };
      }

      cloudProgress.overtimeCleared = true;

      if (!isSameActiveSession()) {
        return {
          status: classifyInterruptedSaveStatus(cloudProgress),
          ok: false,
          stage: 'overtime_delete',
          code: 'SESSION_CHANGED_AFTER_OVERTIME_DELETE',
          cloudProgress,
        };
      }
    }

    if (input.needsAttendanceFallback) {
      if (!isSameActiveSession()) {
        return {
          status: classifyInterruptedSaveStatus(cloudProgress),
          ok: false,
          stage: 'attendance_fallback_upsert',
          code: 'SESSION_CHANGED_BEFORE_ATTENDANCE_FALLBACK',
          cloudProgress,
        };
      }

      let fbAttErr: AttendanceCloudErrorLike | null = null;
      try {
        const fbRes = await cloud.upsertAttendance({
          user_id: userId,
          date: input.date,
          status: 'present',
          note: '',
          is_holiday_adjustment: false,
        });
        fbAttErr = fbRes?.error ?? null;
      } catch (err) {
        fbAttErr = { message: err instanceof Error ? err.message : 'Network error' };
      }

      if (fbAttErr) {
        onNetworkFailure?.();
        return {
          status: classifyCloudFailureStatus(cloudProgress),
          ok: false,
          stage: 'attendance_fallback_upsert',
          code: 'ATTENDANCE_FALLBACK_FAILED',
          diagnostic: fbAttErr.message ?? undefined,
          cloudProgress,
        };
      }

      cloudProgress.attendanceFallbackPersisted = true;

      if (!isSameActiveSession()) {
        return {
          status: classifyInterruptedSaveStatus(cloudProgress),
          ok: false,
          stage: 'attendance_fallback_upsert',
          code: 'SESSION_CHANGED_AFTER_ATTENDANCE_FALLBACK',
          cloudProgress,
        };
      }
    }
  }

  if (!isSameActiveSession()) {
    return {
      status: classifyInterruptedSaveStatus(cloudProgress),
      ok: false,
      stage: 'local_state_commit',
      code: 'SESSION_CHANGED_BEFORE_LOCAL_COMMIT',
      cloudProgress,
    };
  }

  const committed = commitLocalState();
  if (!committed) {
    return {
      status: classifyInterruptedSaveStatus(cloudProgress),
      ok: false,
      stage: 'local_state_commit',
      code: 'SESSION_CHANGED_BEFORE_LOCAL_COMMIT',
      cloudProgress,
    };
  }

  cloudProgress.localStateCommitted = true;
  return {
    status: 'saved',
    ok: true,
    cloudProgress,
  };
}
