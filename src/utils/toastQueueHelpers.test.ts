import assert from 'node:assert/strict';
import test from 'node:test';
import { getOverflowToastActions } from './toastQueueHelpers';

test('getOverflowToastActions allows up to 4 visible toasts without dismissing any', () => {
  const toasts = [
    { id: 't4', visible: true, createdAt: 400 },
    { id: 't3', visible: true, createdAt: 300 },
    { id: 't2', visible: true, createdAt: 200 },
    { id: 't1', visible: true, createdAt: 100 },
  ];

  assert.deepEqual(getOverflowToastActions(toasts), {
    dismissIds: [],
    removeIds: [],
  });
});

test('getOverflowToastActions dismisses oldest visible toasts FIFO beyond 4', () => {
  // Simulates react-hot-toast store order (newest at index 0, oldest at tail)
  const toasts = [
    { id: 't6', visible: true, createdAt: 600 },
    { id: 't5', visible: true, createdAt: 500 },
    { id: 't4', visible: true, createdAt: 400 },
    { id: 't3', visible: true, createdAt: 300 },
    { id: 't2', visible: true, createdAt: 200 },
    { id: 't1', visible: true, createdAt: 100 },
  ];

  assert.deepEqual(getOverflowToastActions(toasts), {
    dismissIds: ['t1', 't2'],
    removeIds: [],
  });
});

test('getOverflowToastActions preserves FIFO order when multiple clicks share the same millisecond', () => {
  const sameMs = 1700000000000;
  // In react-hot-toast, newest is prepended at index 0 -> 't5' newest, 't1' oldest
  const toasts = [
    { id: 't5', visible: true, createdAt: sameMs },
    { id: 't4', visible: true, createdAt: sameMs },
    { id: 't3', visible: true, createdAt: sameMs },
    { id: 't2', visible: true, createdAt: sameMs },
    { id: 't1', visible: true, createdAt: sameMs },
  ];

  assert.deepEqual(getOverflowToastActions(toasts), {
    dismissIds: ['t1'],
    removeIds: [],
  });
});

test('getOverflowToastActions prunes stale exiting toasts while leaving visible cap untouched', () => {
  const toasts = [
    { id: 'v4', visible: true, createdAt: 900 },
    { id: 'v3', visible: true, createdAt: 800 },
    { id: 'v2', visible: true, createdAt: 700 },
    { id: 'v1', visible: true, createdAt: 600 },
    { id: 'e5', visible: false, createdAt: 500 },
    { id: 'e4', visible: false, createdAt: 400 },
    { id: 'e3', visible: false, createdAt: 300 },
    { id: 'e2', visible: false, createdAt: 200 },
    { id: 'e1', visible: false, createdAt: 100 },
  ];

  assert.deepEqual(getOverflowToastActions(toasts), {
    dismissIds: [],
    removeIds: ['e1'],
  });
});
