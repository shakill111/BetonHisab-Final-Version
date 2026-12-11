import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTO_RELOCK_SECONDS,
  HOLD_TO_UNLOCK_MS,
  canInteractWithHistoryDate,
  computeHoldProgress,
  isPreviousHistoryDate,
  shouldAutoLockTick,
} from './historyLockHelpers.ts';

test('isPreviousHistoryDate marks only dates strictly before today as previous', () => {
  assert.equal(isPreviousHistoryDate('2026-12-10', '2026-12-11'), true);
  assert.equal(isPreviousHistoryDate('2026-11-30', '2026-12-11'), true);
  assert.equal(isPreviousHistoryDate('2026-12-11', '2026-12-11'), false);
  assert.equal(isPreviousHistoryDate('2026-12-12', '2026-12-11'), false);
});

test('canInteractWithHistoryDate locks past days until unlocked while keeping today unlocked', () => {
  assert.equal(
    canInteractWithHistoryDate({
      isoDate: '2026-12-10',
      todayIsoDate: '2026-12-11',
      isPastUnlocked: false,
    }),
    false
  );
  assert.equal(
    canInteractWithHistoryDate({
      isoDate: '2026-12-10',
      todayIsoDate: '2026-12-11',
      isPastUnlocked: true,
    }),
    true
  );
  assert.equal(
    canInteractWithHistoryDate({
      isoDate: '2026-12-11',
      todayIsoDate: '2026-12-11',
      isPastUnlocked: false,
    }),
    true
  );
});

test('computeHoldProgress clamps 2-second hold progress cleanly between 0 and 100', () => {
  assert.equal(HOLD_TO_UNLOCK_MS, 2000);
  assert.equal(computeHoldProgress(-100), 0);
  assert.equal(computeHoldProgress(0), 0);
  assert.equal(computeHoldProgress(1000), 50);
  assert.equal(computeHoldProgress(2000), 100);
  assert.equal(computeHoldProgress(2600), 100);
});

test('shouldAutoLockTick pauses during edit/inspect and locks 10 seconds after exiting', () => {
  assert.equal(AUTO_RELOCK_SECONDS, 10);

  // Locked -> inert
  assert.deepEqual(
    shouldAutoLockTick({
      isPastUnlocked: false,
      isEditingOrInspecting: false,
      remainingSeconds: 0,
    }),
    { nextRemainingSeconds: 0, shouldLockNow: false }
  );

  // While editing/inspecting -> stays reset at 10s
  assert.deepEqual(
    shouldAutoLockTick({
      isPastUnlocked: true,
      isEditingOrInspecting: true,
      remainingSeconds: 4,
    }),
    { nextRemainingSeconds: 10, shouldLockNow: false }
  );

  // Counting down after exiting edit
  assert.deepEqual(
    shouldAutoLockTick({
      isPastUnlocked: true,
      isEditingOrInspecting: false,
      remainingSeconds: 10,
    }),
    { nextRemainingSeconds: 9, shouldLockNow: false }
  );

  // Final second locks automatically
  assert.deepEqual(
    shouldAutoLockTick({
      isPastUnlocked: true,
      isEditingOrInspecting: false,
      remainingSeconds: 1,
    }),
    { nextRemainingSeconds: 0, shouldLockNow: true }
  );
});
