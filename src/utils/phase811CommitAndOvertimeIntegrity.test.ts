import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  type AttendanceSaveCloudProgress,
  type AttendanceSaveResult,
  type OvertimeOnlyCloudClient,
  commitOwnerScopedState,
  executeAttendanceAndOtSave,
  executeOvertimeOnlySave,
  hasCompletedCloudMutation,
} from './attendancePersistenceCoordinator';
import { matchesScopedUser } from './salaryCore';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const DATE_1 = '2026-12-20';
const DATE_2 = '2026-12-21';

interface SimState {
  user: { id: string } | null;
  profile: { id: string };
  attendance: Array<{ id: string; user_id: string; date: string; status: string }>;
  overtime: Array<{ id: string; user_id: string; date: string; hours: number; snack_bill: boolean; night_bill: boolean }>;
  unreadNote?: string;
}

interface FakeDb {
  attendance: Array<Record<string, unknown>>;
  overtime: Array<Record<string, unknown>>;
  calls: string[];
}

function createSynchronousStore(initial: SimState) {
  const stateRef = { current: initial };
  let renderedSnapshot = initial;
  let commitCount = 0;

  const setState = (action: SimState | ((prev: SimState) => SimState)) => {
    const prev = stateRef.current;
    const next = typeof action === 'function' ? action(prev) : action;
    if (next === prev) return;
    stateRef.current = next;
    renderedSnapshot = next;
    commitCount += 1;
  };

  return {
    stateRef,
    setState,
    getRendered: () => renderedSnapshot,
    getCommitCount: () => commitCount,
    store: {
      getSnapshot: () => stateRef.current,
      getOwnerId: (snap: SimState) => snap.user?.id ?? snap.profile.id,
      commitSnapshot: (nextState: SimState) => {
        stateRef.current = nextState;
        renderedSnapshot = nextState;
        commitCount += 1;
      },
    },
  };
}

function createOtHarness(initial?: {
  activeUser?: string;
  db?: FakeDb;
  attendance?: SimState['attendance'];
  overtime?: SimState['overtime'];
  overrides?: Partial<OvertimeOnlyCloudClient>;
}) {
  const startUser = initial?.activeUser ?? USER_A;
  const db: FakeDb = initial?.db ?? { attendance: [], overtime: [], calls: [] };
  const sim = createSynchronousStore({
    user: { id: startUser },
    profile: { id: startUser },
    attendance: initial?.attendance ? [...initial.attendance] : [],
    overtime: initial?.overtime ? [...initial.overtime] : [],
  });
  let networkFailures = 0;
  let externalSessionUser = startUser;

  const upsertByOwnerDate = (
    list: Array<Record<string, unknown>>,
    row: Record<string, unknown>
  ) => {
    const idx = list.findIndex((item) => item.user_id === row.user_id && item.date === row.date);
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...row };
    } else {
      list.push({ ...row });
    }
  };

  const overrides = initial?.overrides;
  const cloud: OvertimeOnlyCloudClient = {
    deleteAttendance: async ({ userId, date }) => {
      db.calls.push(`deleteAttendance:${userId}:${date}`);
      if (overrides?.deleteAttendance) {
        return overrides.deleteAttendance({ userId, date });
      }
      db.attendance = db.attendance.filter((r) => !(r.user_id === userId && r.date === date));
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
      db.overtime = db.overtime.filter((r) => !(r.user_id === userId && r.date === date));
      return { error: null };
    },
  };

  const isSameActiveSession = (userId: string) =>
    externalSessionUser === userId &&
    (sim.stateRef.current.user?.id ?? sim.stateRef.current.profile.id) === userId;

  const runOtSave = (opts?: {
    userId?: string;
    date?: string;
    hours?: number;
    snackBill?: boolean;
    nightBill?: boolean;
    dutyType?: 'overtime_duty' | 'regular_ot' | 'general_duty_ot';
    shouldRemoveAttendance?: boolean;
    needsAttendanceFallback?: boolean;
    useCloud?: boolean;
  }) => {
    const userId = opts?.userId ?? USER_A;
    const date = opts?.date ?? DATE_1;
    const hours = opts?.hours ?? 3;
    const snackBill = opts?.snackBill ?? false;
    const nightBill = opts?.nightBill ?? false;
    const shouldRemoveAttendance = opts?.shouldRemoveAttendance ?? false;
    const dutyType = opts?.dutyType ?? 'overtime_duty';
    const needsAttendanceFallback =
      opts?.needsAttendanceFallback ??
      (dutyType !== 'overtime_duty' &&
        !shouldRemoveAttendance &&
        !sim.stateRef.current.attendance.some(
          (a) => matchesScopedUser(a.user_id, userId) && a.date === date
        ) &&
        (hours > 0 || snackBill || nightBill));

    return executeOvertimeOnlySave({
      userId,
      isSameActiveSession: () => isSameActiveSession(userId),
      useCloud: opts?.useCloud ?? true,
      cloud,
      onNetworkFailure: () => {
        networkFailures += 1;
      },
      input: {
        date,
        rawHours: hours,
        effectiveHours: hours,
        snackBill,
        nightBill,
        otTotal: hours * 64.42,
        dutyType,
        overtimeBreakDuration: 0,
        shouldRemoveAttendance,
        needsAttendanceFallback,
      },
      commitLocalState: () =>
        commitOwnerScopedState({
          store: sim.store,
          expectedUserId: userId,
          isSameActiveSession: () => isSameActiveSession(userId),
          computeNext: (prev) => {
            const existingOtIdx = prev.overtime.findIndex(
              (o) => matchesScopedUser(o.user_id, userId) && o.date === date
            );
            let nextOvertime = prev.overtime;
            if (hours > 0 || snackBill || nightBill) {
              const record = {
                id: existingOtIdx >= 0 ? prev.overtime[existingOtIdx].id : `ot-${date}`,
                user_id: userId,
                date,
                hours,
                snack_bill: snackBill,
                night_bill: nightBill,
              };
              nextOvertime =
                existingOtIdx >= 0
                  ? prev.overtime.map((o, idx) => (idx === existingOtIdx ? record : o))
                  : [record, ...prev.overtime];
            } else if (existingOtIdx >= 0) {
              nextOvertime = prev.overtime.filter((_, idx) => idx !== existingOtIdx);
            }

            let nextAttendance = prev.attendance;
            if (shouldRemoveAttendance) {
              nextAttendance = prev.attendance.filter(
                (a) => !(matchesScopedUser(a.user_id, userId) && a.date === date)
              );
            } else if (
              needsAttendanceFallback &&
              !prev.attendance.some(
                (a) => matchesScopedUser(a.user_id, userId) && a.date === date
              )
            ) {
              nextAttendance = [
                { id: `att-${date}`, user_id: userId, date, status: 'present' },
                ...prev.attendance,
              ];
            }

            return {
              ...prev,
              attendance: nextAttendance,
              overtime: nextOvertime,
            };
          },
        }),
    });
  };

  return {
    db,
    sim,
    getNetworkFailures: () => networkFailures,
    switchUser: (nextUser: string) => {
      externalSessionUser = nextUser;
      sim.setState({
        user: { id: nextUser },
        profile: { id: nextUser },
        attendance: [],
        overtime: [],
      });
    },
    switchSessionOnly: (nextUser: string) => {
      externalSessionUser = nextUser;
    },
    runOtSave,
  };
}

function simulateDailyLogBottomSheetOutcome(result: AttendanceSaveResult) {
  let closed = false;
  let toastType: 'success' | 'error' | null = null;
  let toastMessage = '';

  const t = (key: string) => {
    const map: Record<string, string> = {
      'dailyLog.savedToast': 'Saved',
      'attendanceSave.cancelledAccountChanged': 'Account changed, save cancelled',
      'attendanceSave.partialSavedWarning': 'Partially saved, please refresh',
      'attendanceSave.saveFailed': 'Save failed, please retry',
    };
    return map[key] ?? key;
  };

  if (result.status === 'saved' && result.ok) {
    toastType = 'success';
    toastMessage = t('dailyLog.savedToast');
    closed = true;
  } else if (result.status === 'cancelled_account_changed') {
    toastType = 'error';
    toastMessage = t('attendanceSave.cancelledAccountChanged');
  } else if (result.status === 'partial_saved_reconcile_required') {
    toastType = 'error';
    toastMessage = t('attendanceSave.partialSavedWarning');
  } else {
    toastType = 'error';
    toastMessage = t('attendanceSave.saveFailed');
  }

  return { closed, toastType, toastMessage };
}

// ===================================================================
// React state commit integrity (1 - 6)
// ===================================================================

test('Phase 8.1.1 (1): Normal state commit returns true only after committing verified snapshot', () => {
  const sim = createSynchronousStore({
    user: { id: USER_A },
    profile: { id: USER_A },
    attendance: [],
    overtime: [],
  });
  const accepted = commitOwnerScopedState({
    store: sim.store,
    expectedUserId: USER_A,
    isSameActiveSession: () => sim.stateRef.current.user?.id === USER_A,
    computeNext: (prev) => ({
      ...prev,
      attendance: [{ id: 'a1', user_id: USER_A, date: DATE_1, status: 'present' }],
    }),
  });
  assert.equal(accepted, true);
  assert.equal(sim.getCommitCount(), 1);
  assert.equal(sim.stateRef.current.attendance.length, 1);
  assert.equal(sim.getRendered().attendance.length, 1);
  assert.equal(sim.stateRef.current, sim.getRendered());
});

test('Phase 8.1.1 (2): Account switch immediately before local commit returns false with zero writes', () => {
  const sim = createSynchronousStore({
    user: { id: USER_B },
    profile: { id: USER_B },
    attendance: [],
    overtime: [],
  });
  const accepted = commitOwnerScopedState({
    store: sim.store,
    expectedUserId: USER_A,
    isSameActiveSession: () => sim.stateRef.current.user?.id === USER_A,
    computeNext: (prev) => ({
      ...prev,
      attendance: [{ id: 'a1', user_id: USER_A, date: DATE_1, status: 'present' }],
    }),
  });
  assert.equal(accepted, false);
  assert.equal(sim.getCommitCount(), 0);
  assert.equal(sim.stateRef.current.attendance.length, 0);
});

test('Phase 8.1.1 (3): Re-entrant account switch between initial check and commit rejects cleanly', () => {
  const sim = createSynchronousStore({
    user: { id: USER_A },
    profile: { id: USER_A },
    attendance: [],
    overtime: [],
  });
  const accepted = commitOwnerScopedState({
    store: sim.store,
    expectedUserId: USER_A,
    isSameActiveSession: () => sim.stateRef.current.user?.id === USER_A,
    computeNext: (prev) => {
      // Simulate synchronous account switch occurring mid-computation
      sim.setState({
        user: { id: USER_B },
        profile: { id: USER_B },
        attendance: [{ id: 'b1', user_id: USER_B, date: DATE_2, status: 'present' }],
        overtime: [],
      });
      return {
        ...prev,
        attendance: [{ id: 'a1', user_id: USER_A, date: DATE_1, status: 'present' }],
      };
    },
  });
  assert.equal(accepted, false);
  assert.equal(sim.stateRef.current.user?.id, USER_B);
  assert.deepEqual(sim.stateRef.current.attendance, [
    { id: 'b1', user_id: USER_B, date: DATE_2, status: 'present' },
  ]);
});

test('Phase 8.1.1 (4): Stale state commit cannot overwrite new user state even if session check drifts', () => {
  const sim = createSynchronousStore({
    user: { id: USER_B },
    profile: { id: USER_B },
    attendance: [{ id: 'b-keep', user_id: USER_B, date: DATE_1, status: 'present' }],
    overtime: [],
  });
  const accepted = commitOwnerScopedState({
    store: sim.store,
    expectedUserId: USER_A,
    // Deliberately true to prove owner verification on the exact snapshot still blocks the write
    isSameActiveSession: () => true,
    computeNext: (prev) => ({ ...prev, attendance: [] }),
  });
  assert.equal(accepted, false);
  assert.equal(sim.stateRef.current.attendance.length, 1);
  assert.equal(sim.stateRef.current.attendance[0].user_id, USER_B);
});

test('Phase 8.1.1 (5): Concurrent unrelated state updates are never lost under synchronous dispatcher', () => {
  const sim = createSynchronousStore({
    user: { id: USER_A },
    profile: { id: USER_A },
    attendance: [],
    overtime: [],
    unreadNote: 'initial',
  });
  sim.setState((prev) => ({ ...prev, unreadNote: 'updated-concurrently' }));
  const accepted = commitOwnerScopedState({
    store: sim.store,
    expectedUserId: USER_A,
    isSameActiveSession: () => sim.stateRef.current.user?.id === USER_A,
    computeNext: (prev) => ({
      ...prev,
      attendance: [{ id: 'a1', user_id: USER_A, date: DATE_1, status: 'present' }],
    }),
  });
  assert.equal(accepted, true);
  assert.equal(sim.getRendered().unreadNote, 'updated-concurrently');
  assert.equal(sim.getRendered().attendance.length, 1);
});

test('Phase 8.1.1 (6): executeAttendanceAndOtSave never reports saved when local commit is rejected', async () => {
  const sim = createSynchronousStore({
    user: { id: USER_A },
    profile: { id: USER_A },
    attendance: [],
    overtime: [],
  });
  let sessionFlag = true;
  const res = await executeAttendanceAndOtSave({
    userId: USER_A,
    isSameActiveSession: () => sessionFlag,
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
    commitLocalState: () =>
      commitOwnerScopedState({
        store: sim.store,
        expectedUserId: USER_A,
        isSameActiveSession: () => sessionFlag,
        computeNext: (prev) => {
          // Owner flips right before snapshot commit
          sim.setState({
            user: { id: USER_B },
            profile: { id: USER_B },
            attendance: [],
            overtime: [],
          });
          return {
            ...prev,
            attendance: [{ id: 'a1', user_id: USER_A, date: DATE_1, status: 'present' }],
          };
        },
      }),
  });
  sessionFlag = true; // unused post-call
  assert.equal(res.status, 'cancelled_account_changed');
  assert.equal(res.ok, false);
  assert.equal(res.code, 'SESSION_CHANGED_BEFORE_LOCAL_COMMIT');
  assert.equal(res.cloudProgress.localStateCommitted, false);
  assert.equal(sim.stateRef.current.user?.id, USER_B);
  assert.equal(sim.stateRef.current.attendance.length, 0);
});

// ===================================================================
// Overtime-only persistence (7 - 22)
// ===================================================================

test('Phase 8.1.1 (7): Normal overtime-only save succeeds in cloud and local state', async () => {
  const h = createOtHarness();
  const res = await h.runOtSave({ hours: 4, snackBill: true });
  assert.equal(res.status, 'saved');
  assert.equal(res.ok, true);
  assert.equal(res.cloudProgress.overtimePersisted, true);
  assert.equal(res.cloudProgress.localStateCommitted, true);
  assert.equal(h.db.overtime.length, 1);
  assert.equal(h.sim.stateRef.current.overtime.length, 1);
  assert.equal(h.sim.stateRef.current.overtime[0].hours, 4);
  const ui = simulateDailyLogBottomSheetOutcome(res);
  assert.equal(ui.closed, true);
  assert.equal(ui.toastType, 'success');
});

test('Phase 8.1.1 (8): Overtime-only save with existing Attendance removal deletes only owner record', async () => {
  const h = createOtHarness({
    db: {
      attendance: [
        { user_id: USER_A, date: DATE_1, status: 'present' },
        { user_id: USER_B, date: DATE_1, status: 'present' },
      ],
      overtime: [],
      calls: [],
    },
    attendance: [
      { id: 'att-a', user_id: USER_A, date: DATE_1, status: 'present' },
      { id: 'att-b', user_id: USER_B, date: DATE_1, status: 'present' },
    ],
  });
  const res = await h.runOtSave({ hours: 3, shouldRemoveAttendance: true });
  assert.equal(res.status, 'saved');
  assert.equal(res.cloudProgress.attendanceDeleted, true);
  assert.equal(res.cloudProgress.overtimePersisted, true);
  assert.deepEqual(
    h.db.attendance.map((r) => r.user_id),
    [USER_B]
  );
  assert.deepEqual(
    h.sim.stateRef.current.attendance.map((r) => r.user_id),
    [USER_B]
  );
});

test('Phase 8.1.1 (9): Account switch before first cloud mutation cancels with zero writes', async () => {
  const h = createOtHarness();
  h.switchUser(USER_B);
  const res = await h.runOtSave({ userId: USER_A, shouldRemoveAttendance: true, hours: 3 });
  assert.equal(res.status, 'cancelled_account_changed');
  assert.equal(res.ok, false);
  assert.equal(res.code, 'SESSION_CHANGED_BEFORE_SAVE');
  assert.equal(h.db.calls.length, 0);
  const ui = simulateDailyLogBottomSheetOutcome(res);
  assert.equal(ui.closed, false);
  assert.equal(ui.toastType, 'error');
});

test('Phase 8.1.1 (10 & 11): Account switch during/after Attendance deletion reports partial persistence and stops', async () => {
  const h = createOtHarness({
    db: { attendance: [{ user_id: USER_A, date: DATE_1, status: 'present' }], overtime: [], calls: [] },
    overrides: {
      deleteAttendance: async ({ userId, date }) => {
        h.db.attendance = h.db.attendance.filter((r) => !(r.user_id === userId && r.date === date));
        h.switchUser(USER_B);
        return { error: null };
      },
    },
  });
  const res = await h.runOtSave({ shouldRemoveAttendance: true, hours: 3 });
  assert.equal(res.status, 'partial_saved_reconcile_required');
  assert.equal(res.ok, false);
  assert.equal(res.code, 'SESSION_CHANGED_AFTER_ATTENDANCE_DELETE');
  assert.equal(res.cloudProgress.attendanceDeleted, true);
  assert.equal(res.cloudProgress.overtimePersisted, false);
  assert.equal(h.db.calls.filter((c) => c.startsWith('upsertOvertime')).length, 0);
  assert.equal(h.sim.stateRef.current.user?.id, USER_B);
});

test('Phase 8.1.1 (12): Account switch during Overtime upsert returns partial_saved_reconcile_required without touching new user local state', async () => {
  const h = createOtHarness({
    overrides: {
      upsertOvertime: async (payload) => {
        h.db.overtime.push(payload);
        h.switchUser(USER_B);
        return { error: null };
      },
    },
  });
  const res = await h.runOtSave({ hours: 2.5, dutyType: 'overtime_duty', needsAttendanceFallback: false });
  assert.equal(res.status, 'partial_saved_reconcile_required');
  assert.equal(res.ok, false);
  assert.equal(res.code, 'SESSION_CHANGED_AFTER_OVERTIME_UPSERT');
  assert.equal(res.cloudProgress.overtimePersisted, true);
  assert.equal(res.cloudProgress.localStateCommitted, false);
  assert.equal(h.sim.stateRef.current.overtime.length, 0);
  const ui = simulateDailyLogBottomSheetOutcome(res);
  assert.equal(ui.closed, false);
  assert.equal(ui.toastType, 'error');
});

test('Phase 8.1.1 (13): Account switch before Overtime compatibility fallback never runs fallback', async () => {
  let otCalls = 0;
  const h = createOtHarness({
    overrides: {
      upsertOvertime: async () => {
        otCalls += 1;
        h.switchUser(USER_B);
        return { error: { message: 'column "duty_type" does not exist in schema cache' } };
      },
    },
  });
  const res = await h.runOtSave({ hours: 2 });
  assert.equal(otCalls, 1);
  assert.equal(res.status, 'cancelled_account_changed');
  assert.equal(res.ok, false);
  assert.equal(res.code, 'SESSION_CHANGED_BEFORE_OVERTIME_FALLBACK');
});

test('Phase 8.1.1 (14): Account switch before optional Attendance fallback skips fallback and reports partial', async () => {
  let attUpserts = 0;
  const h = createOtHarness({
    overrides: {
      upsertOvertime: async (payload) => {
        h.db.overtime.push(payload);
        h.switchUser(USER_B);
        return { error: null };
      },
      upsertAttendance: async () => {
        attUpserts += 1;
        return { error: null };
      },
    },
  });
  const res = await h.runOtSave({
    hours: 2,
    dutyType: 'regular_ot',
    needsAttendanceFallback: true,
  });
  assert.equal(attUpserts, 0);
  assert.equal(res.status, 'partial_saved_reconcile_required');
  assert.equal(res.ok, false);
  assert.equal(res.code, 'SESSION_CHANGED_AFTER_OVERTIME_UPSERT');
  assert.equal(res.cloudProgress.overtimePersisted, true);
  assert.equal(res.cloudProgress.attendanceFallbackPersisted, false);
});

test('Phase 8.1.1 (15): Account switch right before local commit in local-only mode cancels cleanly', async () => {
  const h = createOtHarness();
  const res = await executeOvertimeOnlySave({
    userId: USER_A,
    isSameActiveSession: () => (h.sim.stateRef.current.user?.id ?? '') === USER_A,
    useCloud: false,
    input: {
      date: DATE_1,
      rawHours: 3,
      effectiveHours: 3,
      snackBill: false,
      nightBill: false,
      otTotal: 193.26,
      dutyType: 'overtime_duty',
      overtimeBreakDuration: 0,
      shouldRemoveAttendance: false,
      needsAttendanceFallback: false,
    },
    commitLocalState: () => {
      h.switchUser(USER_B);
      return commitOwnerScopedState({
        store: h.sim.store,
        expectedUserId: USER_A,
        isSameActiveSession: () => (h.sim.stateRef.current.user?.id ?? '') === USER_A,
        computeNext: (prev) => ({
          ...prev,
          overtime: [
            { id: 'ot-a', user_id: USER_A, date: DATE_1, hours: 3, snack_bill: false, night_bill: false },
          ],
        }),
      });
    },
  });
  assert.equal(res.status, 'cancelled_account_changed');
  assert.equal(res.ok, false);
  assert.equal(res.code, 'SESSION_CHANGED_BEFORE_LOCAL_COMMIT');
  assert.equal(h.sim.stateRef.current.overtime.length, 0);
});

test('Phase 8.1.1 (16): Overtime cloud failure after Attendance deletion reports partial persistence', async () => {
  const h = createOtHarness({
    db: { attendance: [{ user_id: USER_A, date: DATE_1, status: 'present' }], overtime: [], calls: [] },
    overrides: {
      upsertOvertime: async () => ({
        error: { message: 'ERROR: 42501 permission denied for relation overtime' },
      }),
    },
  });
  const res = await h.runOtSave({ shouldRemoveAttendance: true, hours: 3 });
  assert.equal(res.status, 'partial_saved_reconcile_required');
  assert.equal(res.ok, false);
  assert.equal(res.code, 'OVERTIME_SAVE_FAILED');
  assert.equal(res.cloudProgress.attendanceDeleted, true);
  assert.equal(res.cloudProgress.overtimePersisted, false);
  assert.equal(h.getNetworkFailures(), 1);
  // Raw SQL error must never reach user notification
  const ui = simulateDailyLogBottomSheetOutcome(res);
  assert.equal(ui.closed, false);
  assert.equal(ui.toastMessage.includes('42501'), false);
  assert.equal(ui.toastMessage.includes('permission denied'), false);
});

test('Phase 8.1.1 (17): Attendance fallback failure reports partial persistence', async () => {
  const h = createOtHarness({
    overrides: {
      upsertAttendance: async () => ({
        error: { message: 'simulated RLS failure on attendance' },
      }),
    },
  });
  const res = await h.runOtSave({
    hours: 2,
    dutyType: 'regular_ot',
    needsAttendanceFallback: true,
  });
  assert.equal(res.status, 'partial_saved_reconcile_required');
  assert.equal(res.ok, false);
  assert.equal(res.stage, 'attendance_fallback_upsert');
  assert.equal(res.code, 'ATTENDANCE_FALLBACK_FAILED');
  assert.equal(res.cloudProgress.overtimePersisted, true);
  assert.equal(res.cloudProgress.attendanceFallbackPersisted, false);
  assert.equal(h.getNetworkFailures(), 1);
});

test('Phase 8.1.1 (18 & 19): Foreign-user records remain untouched and same-user updates avoid duplicates', async () => {
  const h = createOtHarness({
    db: {
      attendance: [{ user_id: USER_B, date: DATE_1, status: 'present' }],
      overtime: [
        { user_id: USER_A, date: DATE_1, hours: 1 },
        { user_id: USER_B, date: DATE_1, hours: 5 },
      ],
      calls: [],
    },
    attendance: [{ id: 'att-b', user_id: USER_B, date: DATE_1, status: 'present' }],
    overtime: [
      { id: 'ot-a', user_id: USER_A, date: DATE_1, hours: 1, snack_bill: false, night_bill: false },
      { id: 'ot-b', user_id: USER_B, date: DATE_1, hours: 5, snack_bill: false, night_bill: false },
    ],
  });
  const res = await h.runOtSave({
    hours: 4,
    dutyType: 'regular_ot',
    shouldRemoveAttendance: false,
  });
  assert.equal(res.status, 'saved');
  // Foreign user attendance did NOT block USER_A fallback check
  assert.equal(
    h.db.attendance.filter((a) => a.user_id === USER_A && a.date === DATE_1).length,
    1
  );
  assert.equal(
    h.db.attendance.filter((a) => a.user_id === USER_B && a.date === DATE_1).length,
    1
  );
  // USER_A overtime updated in place without duplicates; USER_B untouched
  assert.equal(h.db.overtime.filter((o) => o.user_id === USER_A).length, 1);
  assert.equal(h.db.overtime.find((o) => o.user_id === USER_A)?.hours, 4);
  assert.equal(h.db.overtime.find((o) => o.user_id === USER_B)?.hours, 5);
  assert.equal(h.sim.stateRef.current.overtime.filter((o) => o.user_id === USER_A).length, 1);
  assert.equal(h.sim.stateRef.current.overtime.find((o) => o.user_id === USER_B)?.hours, 5);
});

test('Phase 8.1.1 (20 & 22): DailyLogBottomSheet routes upsertOvertimeOnly through handleAttendanceSaveResult and hides raw DB errors', () => {
  const sheetSrc = fs.readFileSync('src/components/DailyLogBottomSheet.tsx', 'utf8');
  assert.ok(sheetSrc.includes('const result = await upsertOvertimeOnly({'));
  assert.ok(sheetSrc.includes('handleAttendanceSaveResult(result);'));
  const cancelledUi = simulateDailyLogBottomSheetOutcome({
    status: 'cancelled_account_changed',
    ok: false,
    diagnostic: 'secret postgres error',
    cloudProgress: {
      holidayConflictUpdated: false,
      attendancePersisted: false,
      overtimePersisted: false,
      overtimeCleared: false,
      localStateCommitted: false,
    },
  });
  assert.equal(cancelledUi.closed, false);
  assert.equal(cancelledUi.toastType, 'error');
  assert.equal(cancelledUi.toastMessage.includes('postgres'), false);
});

test('Phase 8.1.1 (21): Retry after partial persistence succeeds without duplicate Attendance or Overtime records', async () => {
  let failOnce = true;
  const h = createOtHarness({
    overrides: {
      upsertAttendance: async (payload) => {
        if (failOnce) {
          failOnce = false;
          return { error: { message: 'temporary timeout' } };
        }
        const idx = h.db.attendance.findIndex(
          (r) => r.user_id === payload.user_id && r.date === payload.date
        );
        if (idx >= 0) h.db.attendance[idx] = payload;
        else h.db.attendance.push(payload);
        return { error: null };
      },
    },
  });
  const first = await h.runOtSave({ hours: 2, dutyType: 'regular_ot', needsAttendanceFallback: true });
  assert.equal(first.status, 'partial_saved_reconcile_required');

  const retry = await h.runOtSave({ hours: 2, dutyType: 'regular_ot', needsAttendanceFallback: true });
  assert.equal(retry.status, 'saved');
  assert.equal(h.db.overtime.length, 1);
  assert.equal(h.db.attendance.length, 1);
  assert.equal(h.sim.stateRef.current.overtime.length, 1);
  assert.equal(h.sim.stateRef.current.attendance.length, 1);
});

// ===================================================================
// Phase 8.1.2 — Partial-Persistence Classification Contract
// ===================================================================

test('Phase 8.1.2 (helper): hasCompletedCloudMutation distinguishes zero vs completed cloud writes and ignores localStateCommitted', () => {
  const base: AttendanceSaveCloudProgress = {
    holidayConflictUpdated: false,
    attendanceDeleted: false,
    attendancePersisted: false,
    attendanceFallbackPersisted: false,
    overtimePersisted: false,
    overtimeCleared: false,
    localStateCommitted: false,
  };
  assert.equal(hasCompletedCloudMutation(base), false);
  assert.equal(hasCompletedCloudMutation({ ...base, localStateCommitted: true }), false);

  const cloudFlags: Array<keyof AttendanceSaveCloudProgress> = [
    'holidayConflictUpdated',
    'attendanceDeleted',
    'attendancePersisted',
    'attendanceFallbackPersisted',
    'overtimePersisted',
    'overtimeCleared',
  ];
  for (const flag of cloudFlags) {
    assert.equal(
      hasCompletedCloudMutation({ ...base, [flag]: true }),
      true,
      `Expected ${flag}=true to count as completed cloud mutation`
    );
  }
});

test('Phase 8.1.2 (OT-only delete + switch): Overtime deletion succeeds then session changes -> partial_saved_reconcile_required', async () => {
  const h = createOtHarness({
    db: { attendance: [], overtime: [{ user_id: USER_A, date: DATE_1, hours: 3 }], calls: [] },
    overrides: {
      deleteOvertime: async ({ userId, date }) => {
        h.db.overtime = h.db.overtime.filter((r) => !(r.user_id === userId && r.date === date));
        h.switchUser(USER_B);
        return { error: null };
      },
    },
  });
  const res = await h.runOtSave({ hours: 0, snackBill: false, nightBill: false, needsAttendanceFallback: false });
  assert.equal(res.status, 'partial_saved_reconcile_required');
  assert.equal(res.ok, false);
  assert.equal(res.code, 'SESSION_CHANGED_AFTER_OVERTIME_DELETE');
  assert.equal(res.cloudProgress.overtimeCleared, true);
  assert.equal(res.cloudProgress.localStateCommitted, false);
  assert.equal(h.sim.stateRef.current.user?.id, USER_B);
  assert.equal(simulateDailyLogBottomSheetOutcome(res).closed, false);
});

test('Phase 8.1.2 (OT-only fallback + switch): Attendance fallback succeeds then session changes -> partial_saved_reconcile_required', async () => {
  const h = createOtHarness({
    overrides: {
      upsertAttendance: async (payload) => {
        h.db.attendance.push(payload);
        h.switchUser(USER_B);
        return { error: null };
      },
    },
  });
  const res = await h.runOtSave({ hours: 2, dutyType: 'regular_ot', needsAttendanceFallback: true });
  assert.equal(res.status, 'partial_saved_reconcile_required');
  assert.equal(res.ok, false);
  assert.equal(res.code, 'SESSION_CHANGED_AFTER_ATTENDANCE_FALLBACK');
  assert.equal(res.cloudProgress.overtimePersisted, true);
  assert.equal(res.cloudProgress.attendanceFallbackPersisted, true);
  assert.equal(res.cloudProgress.localStateCommitted, false);
  assert.equal(simulateDailyLogBottomSheetOutcome(res).closed, false);
});

test('Phase 8.1.2 (OT-only local reject): Overtime upsert succeeds then commitLocalState returns false -> partial_saved_reconcile_required', async () => {
  const h = createOtHarness();
  const res = await executeOvertimeOnlySave({
    userId: USER_A,
    isSameActiveSession: () => (h.sim.stateRef.current.user?.id ?? '') === USER_A,
    useCloud: true,
    cloud: {
      deleteAttendance: async () => ({ error: null }),
      upsertAttendance: async (payload) => {
        h.db.attendance.push(payload);
        return { error: null };
      },
      upsertOvertime: async (payload) => {
        h.db.overtime.push(payload);
        return { error: null };
      },
      deleteOvertime: async () => ({ error: null }),
    },
    input: {
      date: DATE_1,
      rawHours: 2,
      effectiveHours: 2,
      snackBill: false,
      nightBill: false,
      otTotal: 128.84,
      dutyType: 'overtime_duty',
      overtimeBreakDuration: 0,
      shouldRemoveAttendance: false,
      needsAttendanceFallback: false,
    },
    commitLocalState: () => {
      h.switchUser(USER_B);
      return commitOwnerScopedState({
        store: h.sim.store,
        expectedUserId: USER_A,
        isSameActiveSession: () => (h.sim.stateRef.current.user?.id ?? '') === USER_A,
        computeNext: (prev) => ({
          ...prev,
          overtime: [
            { id: 'ot-a', user_id: USER_A, date: DATE_1, hours: 2, snack_bill: false, night_bill: false },
          ],
        }),
      });
    },
  });
  assert.equal(res.status, 'partial_saved_reconcile_required');
  assert.equal(res.ok, false);
  assert.equal(res.code, 'SESSION_CHANGED_BEFORE_LOCAL_COMMIT');
  assert.equal(res.cloudProgress.overtimePersisted, true);
  assert.equal(res.cloudProgress.localStateCommitted, false);
  assert.equal(h.sim.stateRef.current.user?.id, USER_B);
  assert.equal(h.sim.stateRef.current.overtime.length, 0);
});

test('Phase 8.1.2 (Attendance+OT post-delete & rejected commit): Cloud writes succeeded then session switch / rejected local commit -> partial_saved_reconcile_required', async () => {
  // Case A: Attendance + OT delete succeed, then session changes after deleteOvertime
  const hDel = createOtHarness();
  const resDel = await executeAttendanceAndOtSave({
    userId: USER_A,
    isSameActiveSession: () => (hDel.sim.stateRef.current.user?.id ?? '') === USER_A,
    useCloud: true,
    cloud: {
      updateHolidayConflict: async () => ({ error: null }),
      upsertAttendance: async (payload) => {
        hDel.db.attendance.push(payload);
        return { error: null };
      },
      upsertOvertime: async () => ({ error: null }),
      deleteOvertime: async () => {
        hDel.switchUser(USER_B);
        return { error: null };
      },
    },
    input: {
      date: DATE_1,
      status: 'present',
      note: '',
      isHolidayAdjustment: false,
      dutyType: 'normal',
      alternativeHolidayDate: null,
      holidayReason: '',
      otHours: 0,
      effectiveHours: 0,
      effectiveSnack: false,
      effectiveNight: false,
      otTotal: 0,
      overtimeDutyType: 'regular_ot',
      overtimeBreakDuration: 0,
    },
    commitLocalState: () => {
      throw new Error('Must not commit local state after session switch');
    },
  });
  assert.equal(resDel.status, 'partial_saved_reconcile_required');
  assert.equal(resDel.code, 'SESSION_CHANGED_AFTER_OVERTIME_DELETE');
  assert.equal(resDel.cloudProgress.attendancePersisted, true);
  assert.equal(resDel.cloudProgress.overtimeCleared, true);
  assert.equal(resDel.cloudProgress.localStateCommitted, false);

  // Case B: Attendance + OT upsert succeed, then commitLocalState rejects commit
  const hCommit = createOtHarness();
  const resCommit = await executeAttendanceAndOtSave({
    userId: USER_A,
    isSameActiveSession: () => (hCommit.sim.stateRef.current.user?.id ?? '') === USER_A,
    useCloud: true,
    cloud: {
      updateHolidayConflict: async () => ({ error: null }),
      upsertAttendance: async (payload) => {
        hCommit.db.attendance.push(payload);
        return { error: null };
      },
      upsertOvertime: async (payload) => {
        hCommit.db.overtime.push(payload);
        return { error: null };
      },
      deleteOvertime: async () => ({ error: null }),
    },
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
      hCommit.switchUser(USER_B);
      return commitOwnerScopedState({
        store: hCommit.sim.store,
        expectedUserId: USER_A,
        isSameActiveSession: () => (hCommit.sim.stateRef.current.user?.id ?? '') === USER_A,
        computeNext: (prev) => ({
          ...prev,
          attendance: [{ id: 'att-a', user_id: USER_A, date: DATE_1, status: 'present' }],
        }),
      });
    },
  });
  assert.equal(resCommit.status, 'partial_saved_reconcile_required');
  assert.equal(resCommit.code, 'SESSION_CHANGED_BEFORE_LOCAL_COMMIT');
  assert.equal(resCommit.cloudProgress.attendancePersisted, true);
  assert.equal(resCommit.cloudProgress.overtimePersisted, true);
  assert.equal(resCommit.cloudProgress.localStateCommitted, false);
  assert.equal(hCommit.sim.stateRef.current.attendance.length, 0);
  assert.equal(hCommit.sim.stateRef.current.overtime.length, 0);

  // Case C: Attendance schema compatibility fallback succeeds, then session changes
  let attCalls = 0;
  const hFb = createOtHarness();
  const resFb = await executeAttendanceAndOtSave({
    userId: USER_A,
    isSameActiveSession: () => (hFb.sim.stateRef.current.user?.id ?? '') === USER_A,
    useCloud: true,
    cloud: {
      updateHolidayConflict: async () => ({ error: null }),
      upsertAttendance: async (payload) => {
        attCalls += 1;
        if (attCalls === 1) {
          return { error: { message: 'column "duty_type" not in schema cache' } };
        }
        hFb.db.attendance.push(payload);
        hFb.switchUser(USER_B);
        return { error: null };
      },
      upsertOvertime: async () => {
        throw new Error('Must not run OT upsert after session switch');
      },
      deleteOvertime: async () => ({ error: null }),
    },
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
  assert.equal(attCalls, 2);
  assert.equal(resFb.status, 'partial_saved_reconcile_required');
  assert.equal(resFb.code, 'SESSION_CHANGED_AFTER_ATTENDANCE_UPSERT');
  assert.equal(resFb.cloudProgress.attendancePersisted, true);
  assert.equal(resFb.cloudProgress.overtimePersisted, false);
  assert.equal(resFb.cloudProgress.localStateCommitted, false);
});
