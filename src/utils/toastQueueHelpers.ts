export interface ToastQueueItem {
  id: string;
  visible: boolean;
  createdAt: number;
}

export interface ToastQueuePlan {
  dismissIds: string[];
  removeIds: string[];
}

export const MAX_VISIBLE_TOASTS = 4;
export const MAX_EXITING_TOASTS = 4;

/**
 * Computes FIFO eviction actions for react-hot-toast store snapshots.
 * In react-hot-toast, newest items sit at the front (index 0) and oldest items at the tail.
 * Iterating from the tail while sorting ascending by `createdAt` preserves exact oldest-first order
 * even when rapid clicks occur within the same millisecond.
 */
export function getOverflowToastActions(
  toasts: ReadonlyArray<ToastQueueItem>,
  maxVisible: number = MAX_VISIBLE_TOASTS,
  maxExiting: number = MAX_EXITING_TOASTS
): ToastQueuePlan {
  const oldestFirst = [...toasts].reverse().sort((a, b) => a.createdAt - b.createdAt);

  const visible = oldestFirst.filter((t) => t.visible);
  const excessVisible = Math.max(0, visible.length - Math.max(0, maxVisible));
  const dismissIds = visible.slice(0, excessVisible).map((t) => t.id);

  const exiting = oldestFirst.filter((t) => !t.visible);
  const excessExiting = Math.max(0, exiting.length - Math.max(0, maxExiting));
  const removeIds = exiting.slice(0, excessExiting).map((t) => t.id);

  return { dismissIds, removeIds };
}
