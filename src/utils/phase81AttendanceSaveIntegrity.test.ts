import test from 'node:test';
import assert from 'node:assert/strict';
import {
  type AttendanceCloudClient,
  type AttendanceSaveResult,
  executeAttendanceAndOtSave,
} from './attendancePersistenceCoordinator';
import { matchesScopedUser } from './salaryCore';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const DATE_1 = '2026-12-20';
const CONFLICT_DATE = '2026-12-18';

interface FakeDb {
  attendance: Array<Record<string, unknown>>;
  overtime: Array<Record<string, unknown>>;
  calls: string[];
}

function createHarness(initial?: {
  activeUser?: string;
  db?: FakeDb;
  overrides?: Partial<AttendanceCloudClient>;
}) {
  let activeUser = initial?.activeUser ?? USER_A;
  const db: FakeDb = initial?.db ?? { attendance: [], overtime: [], calls: [] };
  let localState = {
    activeUserId: activeUser,
    attendance: [] as Array<{ user_id: string; date: string; status: string }>,
    overtime: [] as Array<{ user_id: string; date: string; hours: number }>,
  };
  let networkFailures = 0;

  const upsertByOwnerDate = (
    list: Array<Record<string, unknown>>,
    row: Record<string, unknown>
  ) => {
    const idx = list.findIndex(
      (item) => item.user_id === row.user_id && item.date === row.date
    );
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...row };
    } else {
      list.push({ ...row });
    }
  };

  const cloud: AttendanceCloudClient = {
    updateHolidayConflict: async ({ userId, workDate }) => {
      db.calls.push(`updateHolidayConflict:${userId}:${workDate}`);
      if (overrides?.updateHolidayConflict) {
        return overrides.updateHolidayConflict({ userId, workDate });
      }
      const row = db.attendance.find(
        (r) => r.user_id === userId && r.date === workDate
      );
      if (row) {
        row.duty_type = 'normal';
        row.alternative_holiday_date = null;
        row.holiday_reason = '';
      }
      return { error: null };
    },
    upsertAttendance: async (payload) => {
      db.calls.push(`upsertAttendance:${String(payload.user_id)}:${String(payload.date)}`);
      if (overrides?.upsertAttendance) {
        return overrides.upsertAttendance(payload);
      }
      upsertByOwnerDate(db.attendance, payload);
      return { error: null };
    },
    upsertOvertime: async (payload) => {
      db.calls.push(`upsertOvertime:${String(payload.user_id)}:${String(payload.date)}`);
      if (overrides?.upsertOvertime) {
        return overrides.upsertOvertime(payload);
      }
      upsertByOwnerDate(db.overtime, payload);
      return { error: null };
    },
    deleteOvertime: async ({ userId, date }) => {
      db.calls.push(`deleteOvertime:${userId}:${date}`);
      if (overrides?.deleteOvertime) {
        return overrides.deleteOvertime({ userId, date });
      }
      db.overtime = db.overtime.filter(
        (r) => !(r.user_id === userId && r.date === date)
      );
      return { error: null };
    },
  };
  const overrides = initial?.overrides;

  const commitLocal = (
    userId: string,
    date: string,
    status: string,
    hours: number,
    snack: boolean,
    night: boolean
  ) => {
    if (activeUser !== userId) return false;
    if (localState.activeUserId !== userId) return false;
    const attIdx = localState.attendance.findIndex(
      (a) => matchesScopedUser(a.user_id, userId) && a.date === date
    );
    const nextAtt = { user_id: userId, date, status };
    if (attIdx >= 0) {
      localState.attendance[attIdx] = nextAtt;
    } else {
      localState.attendance.push(nextAtt);
    }

    const otIdx = localState.overtime.findIndex(
      (o) => matchesScopedUser(o.user_id, userId) && o.date === date
    );
    if (hours > 0 || snack || night) {
      const nextOt = { user_id: userId, date, hours };
      if (otIdx >= 0) {
        localState.overtime[otIdx] = nextOt;
      } else {
        localState.overtime.push(nextOt);
      }
    } else if (otIdx >= 0) {
      localState.overtime.splice(otIdx, 1);
    }
    return true;
  };

  const runSave = (inputOverrides?: {
    userId?: string;
    date?: string;
    status?: 'present' | 'absent' | 'holiday_duty' | 'friday_duty';
    otHours?: number;
    effectiveHours?: number;
    effectiveSnack?: boolean;
    effectiveNight?: boolean;
    replaceHolidayConflictWorkDate?: string | null;
    useCloud?: boolean;
  }) => {
    const userId = inputOverrides?.userId ?? USER_A;
    const status = inputOverrides?.status ?? 'present';
    const otHours = inputOverrides?.otHours ?? 0;
    const effectiveHours = inputOverrides?.effectiveHours ?? (status === 'absent' ? 0 : otHours);
    const effectiveSnack = inputOverrides?.effectiveSnack ?? false;
    const effectiveNight = inputOverrides?.effectiveNight ?? false;
    const date = inputOverrides?.date ?? DATE_1;
    return executeAttendanceAndOtSave({
      userId,
      isSameActiveSession: () => activeUser === userId,
      useCloud: inputOverrides?.useCloud ?? true,
      cloud,
      onNetworkFailure: () => {
        networkFailures += 1;
      },
      input: {
        date,
        status,
        note: '',
        isHolidayAdjustment: false,
        dutyType: 'normal',
        alternativeHolidayDate: null,
        holidayReason: '',
        otHours,
        effectiveHours,
        effectiveSnack,
        effectiveNight,
        otTotal: effectiveHours * 64.42,
        overtimeDutyType: 'regular_ot',
        overtimeBreakDuration: 0,
        replaceHolidayConflictWorkDate: inputOverrides?.replaceHolidayConflictWorkDate ?? null,
      },
      commitLocalState: () =>
        commitLocal(userId, date, status, effectiveHours, effectiveSnack, effectiveNight),
    });
  };

  return {
    db,
    cloud,
    getLocalState: () => localState,
    getNetworkFailures: () => networkFailures,
    switchUser: (nextUser: string) => {
      activeUser = nextUser;
      localState = { activeUserId: nextUser, attendance: [], overtime: [] };
    },
    switchActiveUserRefOnly: (nextUser: string) => {
      activeUser = nextUser;
    },
    runSave,
  };
}

function classifyToastOutcome(result: AttendanceSaveResult): 'success' | 'cancelled' | 'partial' | 'failed' {
  if (result.status === 'saved' && result.ok) return 'success';
  if (result.status === 'cancelled_account_changed') return 'cancelled';
  if (result.status === 'partial_saved_reconcile_required') return 'partial';
  return 'failed';
}

test('Phase 8.1 (1): Normal Attendance-only save succeeds and clears zero OT', async () => {
  const h = createHarness();
  const res = await h.runSave({ status: 'present', otHours: 0 });
  assert.equal(res.status, 'saved');
  assert.equal(res.ok, true);
  assert.equal(res.cloudProgress.attendancePersisted, true);
  assert.equal(res.cloudProgress.overtimeCleared, true);
  assert.equal(res.cloudProgress.localStateCommitted, true);
  assert.equal(h.db.attendance.length, 1);
  assert.equal(h.db.overtime.length, 0);
  assert.equal(classifyToastOutcome(res), 'success');
});

test('Phase 8.1 (2): Normal Attendance + OT save persists both cloud & local records', async () => {
  const h = createHarness();
  const res = await h.runSave({ status: 'present', otHours: 3, effectiveSnack: true });
  assert.equal(res.status, 'saved');
  assert.equal(res.ok, true);
  assert.equal(res.cloudProgress.attendancePersisted, true);
  assert.equal(res.cloudProgress.overtimePersisted, true);
  assert.equal(res.cloudProgress.localStateCommitted, true);
  assert.equal(h.db.attendance.length, 1);
  assert.equal(h.db.overtime.length, 1);
  assert.equal(h.getLocalState().overtime[0].hours, 3);
});

test('Phase 8.1 (3): Zero-OT save removes existing OT scoped strictly to same user & date', async () => {
  const db: FakeDb = {
    attendance: [
      { user_id: USER_A, date: DATE_1, status: 'present' },
      { user_id: USER_B, date: DATE_1, status: 'present' },
    ],
    overtime: [
      { user_id: USER_A, date: DATE_1, hours: 4 },
      { user_id: USER_B, date: DATE_1, hours: 5 },
    ],
    calls: [],
  };
  const h = createHarness({ db });
  const res = await h.runSave({ status: 'present', otHours: 0 });
  assert.equal(res.status, 'saved');
  assert.equal(h.db.overtime.length, 1);
  assert.equal(h.db.overtime[0].user_id, USER_B);
  assert.equal(h.db.overtime[0].hours, 5);
});

test('Phase 8.1 (4): Absent-day save forces OT & allowances to 0 and clears same-user OT', async () => {
  const db: FakeDb = {
    attendance: [],
    overtime: [{ user_id: USER_A, date: DATE_1, hours: 2 }],
    calls: [],
  };
  const h = createHarness({ db });
  const res = await h.runSave({ status: 'absent', otHours: 2, effectiveSnack: false, effectiveNight: false });
  assert.equal(res.status, 'saved');
  assert.equal(res.cloudProgress.overtimeCleared, true);
  assert.equal(h.db.overtime.length, 0);
  assert.equal(h.db.attendance[0].status, 'absent');
});

test('Phase 8.1 (5): Account switch before first cloud mutation cancels cleanly with zero writes', async () => {
  const h = createHarness();
  h.switchUser(USER_B);
  const res = await h.runSave({ userId: USER_A, status: 'present', otHours: 2 });
  assert.equal(res.status, 'cancelled_account_changed');
  assert.equal(res.ok, false);
  assert.equal(res.code, 'SESSION_CHANGED_BEFORE_SAVE');
  assert.equal(h.db.calls.length, 0);
  assert.equal(h.getLocalState().attendance.length, 0);
  assert.equal(classifyToastOutcome(res), 'cancelled');
});

test('Phase 8.1 (6): Account switch during Attendance upsert reports partial persistence and skips OT', async () => {
  let hRef!: ReturnType<typeof createHarness>;
  const h = createHarness({
    overrides: {
      upsertAttendance: async (payload) => {
        hRef.db.attendance.push({ ...payload });
        hRef.switchUser(USER_B);
        return { error: null };
      },
    },
  });
  hRef = h;
  const res = await h.runSave({ userId: USER_A, status: 'present', otHours: 3 });
  assert.equal(res.status, 'partial_saved_reconcile_required');
  assert.equal(res.ok, false);
  assert.equal(res.code, 'SESSION_CHANGED_AFTER_ATTENDANCE_UPSERT');
  assert.equal(res.cloudProgress.attendancePersisted, true);
  assert.equal(res.cloudProgress.overtimePersisted, false);
  assert.equal(res.cloudProgress.localStateCommitted, false);
  assert.equal(h.db.overtime.length, 0);
  assert.equal(h.getLocalState().attendance.length, 0);
  assert.equal(classifyToastOutcome(res), 'partial');
});

test('Phase 8.1 (7): Account switch after Attendance before OT compatibility fallback never runs fallback', async () => {
  let hRef!: ReturnType<typeof createHarness>;
  let otCalls = 0;
  const h = createHarness({
    overrides: {
      upsertOvertime: async () => {
        otCalls += 1;
        hRef.switchUser(USER_B);
        return { error: { message: 'column "duty_type" does not exist in schema cache' } };
      },
    },
  });
  hRef = h;
  const res = await h.runSave({ userId: USER_A, status: 'present', otHours: 2 });
  assert.equal(res.status, 'partial_saved_reconcile_required');
  assert.equal(res.code, 'SESSION_CHANGED_BEFORE_OVERTIME_FALLBACK');
  assert.equal(otCalls, 1);
  assert.equal(h.getLocalState().attendance.length, 0);
});

test('Phase 8.1 (8): Account switch during OT upsert returns partial_saved_reconcile_required without touching new user local state', async () => {
  let hRef!: ReturnType<typeof createHarness>;
  const h = createHarness({
    overrides: {
      upsertOvertime: async (payload) => {
        hRef.db.overtime.push({ ...payload });
        hRef.switchUser(USER_B);
        return { error: null };
      },
    },
  });
  hRef = h;
  const res = await h.runSave({ userId: USER_A, status: 'present', otHours: 4 });
  assert.equal(res.status, 'partial_saved_reconcile_required');
  assert.equal(res.ok, false);
  assert.equal(res.code, 'SESSION_CHANGED_AFTER_OVERTIME_UPSERT');
  assert.equal(res.cloudProgress.attendancePersisted, true);
  assert.equal(res.cloudProgress.overtimePersisted, true);
  assert.equal(res.cloudProgress.localStateCommitted, false);
  assert.equal(h.getLocalState().activeUserId, USER_B);
  assert.equal(h.getLocalState().attendance.length, 0);
  assert.equal(h.getLocalState().overtime.length, 0);
  assert.equal(classifyToastOutcome(res), 'partial');
});

test('Phase 8.1 (9): Account switch right before local state commit in local-only mode cancels cleanly', async () => {
  const h = createHarness();
  const res = await executeAttendanceAndOtSave({
    userId: USER_A,
    isSameActiveSession: (() => {
      let checks = 0;
      return () => {
        checks += 1;
        return checks < 2; // passes initial check, fails right before local commit
      };
    })(),
    useCloud: false,
    input: {
      date: DATE_1,
      status: 'present',
      note: '',
      isHolidayAdjustment: false,
      dutyType: 'normal',
      alternativeHolidayDate: null,
      holidayReason: '',
      otHours: 2,
      effectiveHours: 2,
      effectiveSnack: false,
      effectiveNight: false,
      otTotal: 128.84,
      overtimeDutyType: 'regular_ot',
      overtimeBreakDuration: 0,
    },
    commitLocalState: () => {
      throw new Error('Must not commit local state after session switch');
    },
  });
  assert.equal(res.status, 'cancelled_account_changed');
  assert.equal(res.code, 'SESSION_CHANGED_BEFORE_LOCAL_COMMIT');
  assert.equal(res.cloudProgress.localStateCommitted, false);
});

test('Phase 8.1 (10): Cloud Attendance failure returns failed with network callback and no OT write', async () => {
  const h = createHarness({
    overrides: {
      upsertAttendance: async () => ({ error: { message: 'connection reset' } }),
    },
  });
  const res = await h.runSave({ status: 'present', otHours: 2 });
  assert.equal(res.status, 'failed');
  assert.equal(res.ok, false);
  assert.equal(res.code, 'ATTENDANCE_SAVE_FAILED');
  assert.equal(res.cloudProgress.attendancePersisted, false);
  assert.equal(res.cloudProgress.overtimePersisted, false);
  assert.equal(h.getNetworkFailures(), 1);
  assert.equal(h.db.overtime.length, 0);
});

test('Phase 8.1 (11): Cloud OT failure after Attendance success reports partial_saved_reconcile_required', async () => {
  const h = createHarness({
    overrides: {
      upsertOvertime: async () => ({ error: { message: 'timeout writing overtime' } }),
    },
  });
  const res = await h.runSave({ status: 'present', otHours: 3 });
  assert.equal(res.status, 'partial_saved_reconcile_required');
  assert.equal(res.ok, false);
  assert.equal(res.code, 'OVERTIME_SAVE_FAILED');
  assert.equal(res.cloudProgress.attendancePersisted, true);
  assert.equal(res.cloudProgress.overtimePersisted, false);
  assert.equal(res.cloudProgress.localStateCommitted, false);
  assert.equal(h.getNetworkFailures(), 1);
  assert.equal(classifyToastOutcome(res), 'partial');
});

test('Phase 8.1 (12): Compatibility fallback failure on Attendance returns failed cleanly', async () => {
  let attempt = 0;
  const h = createHarness({
    overrides: {
      upsertAttendance: async () => {
        attempt += 1;
        if (attempt === 1) {
          return { error: { message: 'column "duty_type" not in schema cache' } };
        }
        return { error: { message: 'RLS violation on fallback' } };
      },
    },
  });
  const res = await h.runSave({ status: 'present', otHours: 1 });
  assert.equal(attempt, 2);
  assert.equal(res.status, 'failed');
  assert.equal(res.stage, 'attendance_fallback_upsert');
  assert.equal(res.code, 'ATTENDANCE_SAVE_FAILED');
  assert.equal(h.getNetworkFailures(), 1);
});

test('Phase 8.1 (13): Holiday-conflict replacement followed by session change reports partial persistence and stops', async () => {
  let hRef!: ReturnType<typeof createHarness>;
  const db: FakeDb = {
    attendance: [{ user_id: USER_A, date: CONFLICT_DATE, status: 'present', duty_type: 'general_duty', alternative_holiday_date: DATE_1 }],
    overtime: [],
    calls: [],
  };
  const h = createHarness({
    db,
    overrides: {
      updateHolidayConflict: async ({ userId, workDate }) => {
        const row = hRef.db.attendance.find((r) => r.user_id === userId && r.date === workDate);
        if (row) {
          row.duty_type = 'normal';
          row.alternative_holiday_date = null;
        }
        hRef.switchUser(USER_B);
        return { error: null };
      },
    },
  });
  hRef = h;
  const res = await h.runSave({
    userId: USER_A,
    status: 'present',
    otHours: 2,
    replaceHolidayConflictWorkDate: CONFLICT_DATE,
  });
  assert.equal(res.status, 'partial_saved_reconcile_required');
  assert.equal(res.code, 'SESSION_CHANGED_AFTER_HOLIDAY_CONFLICT_UPDATE');
  assert.equal(res.cloudProgress.holidayConflictUpdated, true);
  assert.equal(res.cloudProgress.attendancePersisted, false);
  assert.equal(h.db.calls.filter((c) => c.startsWith('upsertAttendance')).length, 0);
});

test('Phase 8.1 (14 & 15): Foreign-user records remain untouched and stale local commit never happens', async () => {
  const db: FakeDb = {
    attendance: [{ user_id: USER_B, date: DATE_1, status: 'holiday_duty' }],
    overtime: [{ user_id: USER_B, date: DATE_1, hours: 6 }],
    calls: [],
  };
  const h = createHarness({ db });
  const res = await h.runSave({ userId: USER_A, status: 'present', otHours: 2 });
  assert.equal(res.status, 'saved');
  const foreignAtt = h.db.attendance.find((a) => a.user_id === USER_B && a.date === DATE_1);
  const foreignOt = h.db.overtime.find((o) => o.user_id === USER_B && o.date === DATE_1);
  assert.equal(foreignAtt?.status, 'holiday_duty');
  assert.equal(foreignOt?.hours, 6);

  // Stale session ref flip right before commit
  h.switchActiveUserRefOnly(USER_B);
  const res2 = await h.runSave({ userId: USER_A, status: 'absent', otHours: 0 });
  assert.equal(res2.status, 'cancelled_account_changed');
  assert.equal(res2.cloudProgress.localStateCommitted, false);
});

test('Phase 8.1 (16, 17 & 18): Invalid input rejected, retry after partial save creates zero duplicates, callers enforce strict status checks', async () => {
  const h = createHarness();

  // Invalid date / OT rejected before any cloud call
  const badDate = await h.runSave({ date: '2026-99-99', otHours: 2 });
  const badOt = await h.runSave({ date: DATE_1, otHours: 20 });
  assert.equal(badDate.status, 'failed');
  assert.equal(badDate.code, 'INVALID_DATE');
  assert.equal(badOt.status, 'failed');
  assert.equal(badOt.code, 'INVALID_OT_HOURS');
  assert.equal(h.db.calls.length, 0);

  // Retry after Attendance-only partial save yields zero duplicate rows
  let failOtOnce = true;
  const retryHarness = createHarness({
    overrides: {
      upsertOvertime: async (payload) => {
        if (failOtOnce) {
          failOtOnce = false;
          return { error: { message: 'transient network drop' } };
        }
        const idx = retryHarness.db.overtime.findIndex(
          (r) => r.user_id === payload.user_id && r.date === payload.date
        );
        if (idx >= 0) retryHarness.db.overtime[idx] = { ...payload };
        else retryHarness.db.overtime.push({ ...payload });
        return { error: null };
      },
    },
  });

  const firstAttempt = await retryHarness.runSave({ status: 'present', otHours: 3 });
  assert.equal(firstAttempt.status, 'partial_saved_reconcile_required');
  assert.equal(retryHarness.db.attendance.length, 1);
  assert.equal(retryHarness.db.overtime.length, 0);

  const secondAttempt = await retryHarness.runSave({ status: 'present', otHours: 3 });
  assert.equal(secondAttempt.status, 'saved');
  assert.equal(secondAttempt.ok, true);
  assert.equal(retryHarness.db.attendance.length, 1); // no duplicate!
  assert.equal(retryHarness.db.overtime.length, 1); // no duplicate!
});
