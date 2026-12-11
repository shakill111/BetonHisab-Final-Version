export const HOLD_TO_UNLOCK_MS = 2000;
export const AUTO_RELOCK_SECONDS = 10;

/**
 * Returns true if `isoDate` (YYYY-MM-DD) is strictly earlier than `todayIsoDate`.
 */
export function isPreviousHistoryDate(isoDate: string, todayIsoDate: string): boolean {
  if (!isoDate || !todayIsoDate) return false;
  return isoDate < todayIsoDate;
}

/**
 * Past dates are locked by default and only interactive once `isPastUnlocked` is active.
 * Today and future dates remain unlocked.
 */
export function canInteractWithHistoryDate(params: {
  isoDate: string;
  todayIsoDate: string;
  isPastUnlocked: boolean;
}): boolean {
  if (!isPreviousHistoryDate(params.isoDate, params.todayIsoDate)) {
    return true;
  }
  return params.isPastUnlocked;
}

/**
 * Clamped 0..100 percentage progress for press-and-hold unlock UI.
 */
export function computeHoldProgress(
  elapsedMs: number,
  thresholdMs: number = HOLD_TO_UNLOCK_MS
): number {
  if (!Number.isFinite(elapsedMs) || !Number.isFinite(thresholdMs) || thresholdMs <= 0) {
    return 0;
  }
  const pct = (elapsedMs / thresholdMs) * 100;
  return Math.max(0, Math.min(100, Math.round(pct)));
}

/**
 * Evaluates a 1-second tick for the auto-relock timer.
 * While inspecting or editing a day, countdown is paused and reset to AUTO_RELOCK_SECONDS
 * so the full 10-second window starts only after exiting.
 */
export function shouldAutoLockTick(params: {
  isPastUnlocked: boolean;
  isEditingOrInspecting: boolean;
  remainingSeconds: number;
}): {
  nextRemainingSeconds: number;
  shouldLockNow: boolean;
} {
  if (!params.isPastUnlocked) {
    return { nextRemainingSeconds: 0, shouldLockNow: false };
  }
  if (params.isEditingOrInspecting) {
    return { nextRemainingSeconds: AUTO_RELOCK_SECONDS, shouldLockNow: false };
  }
  if (params.remainingSeconds <= 1) {
    return { nextRemainingSeconds: 0, shouldLockNow: true };
  }
  return {
    nextRemainingSeconds: params.remainingSeconds - 1,
    shouldLockNow: false,
  };
}
