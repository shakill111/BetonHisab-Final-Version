import type {
  AttendanceDutyType,
  AttendanceStatus,
  OvertimeDutyType,
  OvertimeEntryMethod,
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
  | 'SESSION_CHANGED_BEFORE_ATTENDANCE_FALLBACK'
  | 'SESSION_CHANGED_AFTER_ATTENDANCE_UPSERT'
  | 'SESSION_CHANGED_BEFORE_OVERTIME_FALLBACK'
  | 'SESSION_CHANGED_AFTER_OVERTIME_UPSERT'
  | 'SESSION_CHANGED_AFTER_OVERTIME_DELETE'
  | 'SESSION_CHANGED_BEFORE_LOCAL_COMMIT'
  | 'HOLIDAY_CONFLICT_UPDATE_FAILED'
  | 'ATTENDANCE_SAVE_FAILED'
  | 'OVERTIME_SAVE_FAILED'
  | 'OVERTIME_CLEAR_FAILED';

export interface AttendanceSaveCloudProgress {
  holidayConflictUpdated: boolean;
  attendancePersisted: boolean;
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
  };
  /** Commits owner-scoped local React state. Returns true if committed, false if skipped due to session mismatch. */
  commitLocalState: () => boolean;
}

function isSchemaColumnError(error: AttendanceCloudErrorLike | null | undefined): boolean {
  const msg = typeof error?.message === 'string' ? error.message : '';
  return /column|schema cache/i.test(msg);
}

/**
 * Executes an Attendance + Overtime save with strict session-identity checks across every
 * async boundary. Never silently resolves as successful when cancelled or partially persisted.
 *
 * - All cloud writes remain scoped strictly to the originally captured `userId`.
 * - If a session switch occurs after a cloud write already succeeded, returns
 *   `partial_saved_reconcile_required` (or `cancelled_account_changed` with accurate
 *   `cloudProgress` if all cloud writes had already completed) and NEVER writes into
 *   the newly active account's local state.
 * - Never masks a partial Attendance-only cloud commit as a full success.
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

  const hasAnyCompletedCloudWrite = () =>
    cloudProgress.holidayConflictUpdated ||
    cloudProgress.attendancePersisted ||
    cloudProgress.overtimePersisted ||
    cloudProgress.overtimeCleared;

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
          status: 'partial_saved_reconcile_required',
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
          status: hasAnyCompletedCloudWrite()
            ? 'partial_saved_reconcile_required'
            : 'cancelled_account_changed',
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
        status: hasAnyCompletedCloudWrite() ? 'partial_saved_reconcile_required' : 'failed',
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
        status: 'partial_saved_reconcile_required',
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
            status: 'partial_saved_reconcile_required',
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
          status: 'partial_saved_reconcile_required',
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
          status: 'cancelled_account_changed',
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
          status: 'partial_saved_reconcile_required',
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
          status: 'cancelled_account_changed',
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
      status: 'cancelled_account_changed',
      ok: false,
      stage: 'local_state_commit',
      code: 'SESSION_CHANGED_BEFORE_LOCAL_COMMIT',
      cloudProgress,
    };
  }

  const committed = commitLocalState();
  if (!committed) {
    return {
      status: 'cancelled_account_changed',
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
