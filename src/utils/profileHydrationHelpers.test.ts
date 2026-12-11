import assert from 'node:assert/strict';
import test from 'node:test';
import { createBlankProfile, mergeHydratedProfile } from './profileHydrationHelpers';

test('mergeHydratedProfile preserves edited 2024 join_date when DB row is stale or unsynced', () => {
  const uid = '11111111-1111-4111-8111-111111111111';
  const localProfile = {
    ...createBlankProfile(uid),
    full_name: 'Rahima Akter',
    worker_id: 'DKL-2024-101',
    join_date: '2024-03-15',
  };

  // Simulate USER_UPDATED hydration where DB row still contains old signup default today date
  const mergedWhenPending = mergeHydratedProfile({
    uid,
    dbProfile: {
      id: uid,
      full_name: 'Rahima Akter',
      join_date: '2026-12-11',
      worker_id: 'DKL-2024-101',
    },
    meta: {
      completed: true,
      db_synced: false,
      join_date: '2024-03-15',
    },
    localProfile,
  });

  assert.equal(mergedWhenPending.join_date, '2024-03-15');
});

test('mergeHydratedProfile prefers synced DB join_date on fresh device sign-in', () => {
  const uid = '11111111-1111-4111-8111-111111111111';
  const mergedFreshDevice = mergeHydratedProfile({
    uid,
    dbProfile: {
      id: uid,
      full_name: 'Karim Mia',
      join_date: '2022-08-01',
      worker_id: 'RMG-2022-55',
      grade_code: 'grade-3',
    },
    meta: {
      completed: true,
      db_synced: true,
      join_date: '2022-08-01',
    },
    localProfile: null,
  });

  assert.equal(mergedFreshDevice.join_date, '2022-08-01');
  assert.equal(mergedFreshDevice.grade_id, 'grade-3');
});

test('mergeHydratedProfile prefers local profile when preferLocalOrMeta flag is active', () => {
  const uid = '11111111-1111-4111-8111-111111111111';
  const localProfile = {
    ...createBlankProfile(uid),
    join_date: '2024-01-10',
  };

  const merged = mergeHydratedProfile({
    uid,
    dbProfile: {
      id: uid,
      join_date: '2026-12-11',
    },
    meta: {
      completed: true,
      join_date: '2026-12-11',
    },
    localProfile,
    preferLocalOrMeta: true,
  });

  assert.equal(merged.join_date, '2024-01-10');
});
