import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

import type {
  AttendanceRecord,
  LeaveRequest,
  OvertimeRecord,
  WorkerProfile,
} from '../types/rmg';
import { createBlankProfile } from './profileHydrationHelpers';
import {
  createProfileWriteCoordinator,
  persistProfileSnapshotToSupabase,
  type ProfilePersistenceClient,
  type ProfilePersistenceError,
} from './profilePersistenceQueue';
import { getEarliestHistoricalDate } from './profileValidation';

const ROOT = process.cwd();
const readSource = (relPath: string) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeProfile(uid: string, overrides: Partial<WorkerProfile> = {}): WorkerProfile {
  return {
    ...createBlankProfile(uid),
    full_name: 'Worker Initial',
    worker_id: 'W-100',
    join_date: '2024-01-15',
    ...overrides,
  };
}

describe('Phase 7.1 — Per-user profile persistence queue & concurrency', () => {
  it('serializes overlapping updateProfile writes so a delayed older write never overwrites a newer value', async () => {
    const coordinator = createProfileWriteCoordinator();
    const uid = 'user-a';
    const activeUser = () => true;

    const events: string[] = [];
    const writtenNames: string[] = [];
    const authMetaNames: string[] = [];
    let syncedCount = 0;

    const firstUpsertProfile = createDeferred<{ error: ProfilePersistenceError | null }>();
    let profileCallIndex = 0;

    const client: ProfilePersistenceClient = {
      getSessionUser: async () => ({ id: uid, email: 'a@example.com' }),
      upsertUser: async () => {
        events.push('upsertUser');
        return { error: null };
      },
      upsertProfile: async (payload) => {
        const call = ++profileCallIndex;
        const name = String(payload.full_name);
        events.push(`upsertProfile:start:${name}`);
        writtenNames.push(name);
        if (call === 1) {
          return firstUpsertProfile.promise;
        }
        events.push(`upsertProfile:end:${name}`);
        return { error: null };
      },
      updateAuthMetadata: async (data) => {
        authMetaNames.push(data.sm_profile_meta.full_name);
        events.push(`updateAuth:${data.sm_profile_meta.full_name}`);
        return { error: null };
      },
    };

    const p1 = coordinator.enqueue({
      userId: uid,
      isUserActive: activeUser,
      execute: (ctx) =>
        persistProfileSnapshotToSupabase({
          client,
          userId: uid,
          fallbackEmail: 'a@example.com',
          languagePref: 'en',
          profile: makeProfile(uid, { full_name: 'Older Name' }),
          ctx,
          onDbSynced: () => {
            syncedCount += 1;
          },
        }),
    });

    // Let mutation 1 reach upsertProfile and pause in flight.
    await new Promise((r) => setTimeout(r, 10));
    assert.deepEqual(writtenNames, ['Older Name']);

    const p2 = coordinator.enqueue({
      userId: uid,
      isUserActive: activeUser,
      execute: (ctx) =>
        persistProfileSnapshotToSupabase({
          client,
          userId: uid,
          fallbackEmail: 'a@example.com',
          languagePref: 'en',
          profile: makeProfile(uid, { full_name: 'Newer Name' }),
          ctx,
          onDbSynced: () => {
            syncedCount += 1;
          },
        }),
    });

    // While mutation 1 is still in flight, mutation 2 must NOT have written yet.
    await new Promise((r) => setTimeout(r, 10));
    assert.deepEqual(writtenNames, ['Older Name']);

    // Release delayed mutation 1; mutation 2 must execute strictly afterward.
    firstUpsertProfile.resolve({ error: null });
    const [r1, r2] = await Promise.all([p1, p2]);

    assert.equal(r1.ok, false);
    assert.equal(r1.status, 'superseded');
    assert.equal(r1.superseded, true);
    assert.equal(r1.dbSynced, false);
    assert.equal(r1.savedLocally, true);

    assert.equal(r2.ok, true);
    assert.equal(r2.status, 'synced');
    assert.equal(r2.dbSynced, true);
    assert.equal(r2.savedLocally, true);

    // Final persisted DB row and auth metadata MUST be the newer value.
    assert.deepEqual(writtenNames, ['Older Name', 'Newer Name']);
    assert.deepEqual(authMetaNames, ['Newer Name']);
    assert.equal(syncedCount, 1);
    assert.equal(coordinator.hasInFlight(uid), false);
  });

  it('skips queued older write completely if a newer write is enqueued before the older starts', async () => {
    const coordinator = createProfileWriteCoordinator();
    const uid = 'user-skip';
    const gate = createDeferred<{ error: ProfilePersistenceError | null }>();
    const persistedNames: string[] = [];

    const client: ProfilePersistenceClient = {
      getSessionUser: async () => ({ id: uid, email: 'skip@example.com' }),
      upsertUser: async () => ({ error: null }),
      upsertProfile: async (payload) => {
        const name = String(payload.full_name);
        persistedNames.push(name);
        if (name === 'V1') return gate.promise;
        return { error: null };
      },
      updateAuthMetadata: async () => ({ error: null }),
    };

    const p1 = coordinator.enqueue({
      userId: uid,
      isUserActive: () => true,
      execute: (ctx) =>
        persistProfileSnapshotToSupabase({
          client,
          userId: uid,
          fallbackEmail: 'skip@example.com',
          languagePref: 'en',
          profile: makeProfile(uid, { full_name: 'V1' }),
          ctx,
        }),
    });
    const p2 = coordinator.enqueue({
      userId: uid,
      isUserActive: () => true,
      execute: (ctx) =>
        persistProfileSnapshotToSupabase({
          client,
          userId: uid,
          fallbackEmail: 'skip@example.com',
          languagePref: 'en',
          profile: makeProfile(uid, { full_name: 'V2' }),
          ctx,
        }),
    });
    const p3 = coordinator.enqueue({
      userId: uid,
      isUserActive: () => true,
      execute: (ctx) =>
        persistProfileSnapshotToSupabase({
          client,
          userId: uid,
          fallbackEmail: 'skip@example.com',
          languagePref: 'en',
          profile: makeProfile(uid, { full_name: 'V3' }),
          ctx,
        }),
    });

    await new Promise((r) => setTimeout(r, 10));
    gate.resolve({ error: null });

    const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
    assert.equal(r1.status, 'superseded');
    assert.equal(r2.status, 'superseded');
    assert.equal(r3.status, 'synced');
    // V1 and V2 never even hit Supabase because V3 superseded them while queued in the same turn.
    assert.deepEqual(persistedNames, ['V3']);
  });

  it('orders updateProfile and completeOnboarding through the same per-user coordinator in both directions', async () => {
    const coordinator = createProfileWriteCoordinator();
    const uid = 'user-onboard';
    const order: string[] = [];
    const firstGate = createDeferred<{ error: ProfilePersistenceError | null }>();
    const metaPayloads: Array<{ name: string; salary: number }> = [];

    const client: ProfilePersistenceClient = {
      getSessionUser: async () => ({ id: uid, email: 'o@example.com' }),
      upsertUser: async () => ({ error: null }),
      upsertProfile: async (payload) => {
        const label = `${String(payload.full_name)}:${String(payload.base_salary)}`;
        order.push(`db:${label}`);
        if (label === 'ProfileEdit:14000') return firstGate.promise;
        return { error: null };
      },
      updateAuthMetadata: async (data) => {
        metaPayloads.push({
          name: data.sm_profile_meta.full_name,
          salary: data.sm_profile_meta.base_salary,
        });
        return { error: null };
      },
    };

    // Older updateProfile -> newer completeOnboarding
    const pEdit = coordinator.enqueue({
      userId: uid,
      isUserActive: () => true,
      execute: (ctx) =>
        persistProfileSnapshotToSupabase({
          client,
          userId: uid,
          fallbackEmail: 'o@example.com',
          languagePref: 'bn',
          profile: makeProfile(uid, { full_name: 'ProfileEdit', base_salary: 14000 }),
          ctx,
        }),
    });

    await new Promise((r) => setTimeout(r, 10));

    const pOnboard = coordinator.enqueue({
      userId: uid,
      isUserActive: () => true,
      execute: (ctx) =>
        persistProfileSnapshotToSupabase({
          client,
          userId: uid,
          fallbackEmail: 'o@example.com',
          languagePref: 'bn',
          profile: makeProfile(uid, { full_name: 'OnboardFinal', base_salary: 18000 }),
          ctx,
        }),
    });

    firstGate.resolve({ error: null });
    const [rEdit, rOnboard] = await Promise.all([pEdit, pOnboard]);

    assert.equal(rEdit.status, 'superseded');
    assert.equal(rOnboard.status, 'synced');
    assert.deepEqual(order, ['db:ProfileEdit:14000', 'db:OnboardFinal:18000']);
    assert.deepEqual(metaPayloads, [{ name: 'OnboardFinal', salary: 18000 }]);

    // Reverse direction: onboarding -> profile update
    const secondGate = createDeferred<{ error: ProfilePersistenceError | null }>();
    const reverseOrder: string[] = [];
    const reverseClient: ProfilePersistenceClient = {
      getSessionUser: async () => ({ id: uid, email: 'o@example.com' }),
      upsertUser: async () => ({ error: null }),
      upsertProfile: async (payload) => {
        const name = String(payload.full_name);
        reverseOrder.push(name);
        if (name === 'OnboardOld') return secondGate.promise;
        return { error: null };
      },
      updateAuthMetadata: async () => ({ error: null }),
    };

    const pOnboardOld = coordinator.enqueue({
      userId: uid,
      isUserActive: () => true,
      execute: (ctx) =>
        persistProfileSnapshotToSupabase({
          client: reverseClient,
          userId: uid,
          fallbackEmail: 'o@example.com',
          languagePref: 'bn',
          profile: makeProfile(uid, { full_name: 'OnboardOld' }),
          ctx,
        }),
    });
    await new Promise((r) => setTimeout(r, 10));
    const pProfileNew = coordinator.enqueue({
      userId: uid,
      isUserActive: () => true,
      execute: (ctx) =>
        persistProfileSnapshotToSupabase({
          client: reverseClient,
          userId: uid,
          fallbackEmail: 'o@example.com',
          languagePref: 'bn',
          profile: makeProfile(uid, { full_name: 'ProfileNew' }),
          ctx,
        }),
    });

    secondGate.resolve({ error: null });
    const [rOnboardOld, rProfileNew] = await Promise.all([pOnboardOld, pProfileNew]);
    assert.equal(rOnboardOld.status, 'superseded');
    assert.equal(rProfileNew.status, 'synced');
    assert.deepEqual(reverseOrder, ['OnboardOld', 'ProfileNew']);
  });

  it('recovers cleanly when an earlier request rejects or returns a cloud error without blocking later writes', async () => {
    const coordinator = createProfileWriteCoordinator();
    const uid = 'user-recover';

    const pRejected = coordinator.enqueue({
      userId: uid,
      isUserActive: () => true,
      execute: async () => {
        throw new Error('Network timeout');
      },
    });

    const pRecovered = coordinator.enqueue({
      userId: uid,
      isUserActive: () => true,
      execute: async () => ({
        ok: true,
        status: 'synced',
        dbSynced: true,
        savedLocally: true,
      }),
    });

    const [r1, r2] = await Promise.all([pRejected, pRecovered]);
    // p1 was superseded by p2 while queued or caught safely; in either case p2 MUST succeed and queue must drain.
    assert.ok(r1.status === 'superseded' || r1.status === 'cloud_failed');
    assert.equal(r2.ok, true);
    assert.equal(r2.status, 'synced');
    // Allow settledTail.finally cleanup microtasks to flush.
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(coordinator.hasInFlight(uid), false);

    // Sequential failure followed by success
    const rFail = await coordinator.enqueue({
      userId: uid,
      isUserActive: () => true,
      execute: async () => {
        throw new Error('Hard crash');
      },
    });
    assert.equal(rFail.ok, false);
    assert.equal(rFail.status, 'cloud_failed');
    assert.equal(rFail.savedLocally, true);
    assert.equal(rFail.errorMessage, 'Hard crash');

    const rAfter = await coordinator.enqueue({
      userId: uid,
      isUserActive: () => true,
      execute: async () => ({
        ok: true,
        status: 'synced',
        dbSynced: true,
        savedLocally: true,
      }),
    });
    assert.equal(rAfter.ok, true);
    assert.equal(rAfter.status, 'synced');
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(coordinator.hasInFlight(uid), false);
  });

  it('prevents subsequent DB/auth writes when signed out mid-flight and returns session_changed', async () => {
    const coordinator = createProfileWriteCoordinator();
    const uid = 'user-signout';
    let isSignedIn = true;
    const upsertUserGate = createDeferred<{ error: ProfilePersistenceError | null }>();
    let upsertProfileCalled = false;
    let updateAuthCalled = false;
    let syncedCalled = false;

    const client: ProfilePersistenceClient = {
      getSessionUser: async () => (isSignedIn ? { id: uid, email: 'so@example.com' } : null),
      upsertUser: async () => upsertUserGate.promise,
      upsertProfile: async () => {
        upsertProfileCalled = true;
        return { error: null };
      },
      updateAuthMetadata: async () => {
        updateAuthCalled = true;
        return { error: null };
      },
    };

    const pSave = coordinator.enqueue({
      userId: uid,
      isUserActive: (id) => isSignedIn && id === uid,
      execute: (ctx) =>
        persistProfileSnapshotToSupabase({
          client,
          userId: uid,
          fallbackEmail: 'so@example.com',
          languagePref: 'en',
          profile: makeProfile(uid, { full_name: 'Before SignOut' }),
          ctx,
          onDbSynced: () => {
            syncedCalled = true;
          },
        }),
    });

    await new Promise((r) => setTimeout(r, 10));
    // Simulate sign-out while upsertUser is in flight.
    isSignedIn = false;
    coordinator.invalidateAll();
    upsertUserGate.resolve({ error: null });

    const res = await pSave;
    assert.equal(res.ok, false);
    assert.equal(res.status, 'session_changed');
    assert.equal(res.sessionChanged, true);
    assert.equal(res.dbSynced, false);
    assert.equal(upsertProfileCalled, false);
    assert.equal(updateAuthCalled, false);
    assert.equal(syncedCalled, false);
  });

  it('isolates User A and User B queues so a delayed User A write cannot block User B or mutate User B state', async () => {
    const coordinator = createProfileWriteCoordinator();
    let currentUserId = 'user-a';
    const userAGate = createDeferred<{ error: ProfilePersistenceError | null }>();
    let userAMetaWritten = false;
    let userASynced = false;
    let userBSynced = false;
    let userBFinishedBeforeA = false;
    let userAResolved = false;

    const clientA: ProfilePersistenceClient = {
      getSessionUser: async () => ({ id: 'user-a', email: 'a@example.com' }),
      upsertUser: async () => userAGate.promise,
      upsertProfile: async () => ({ error: null }),
      updateAuthMetadata: async () => {
        userAMetaWritten = true;
        return { error: null };
      },
    };

    const clientB: ProfilePersistenceClient = {
      getSessionUser: async () => ({ id: 'user-b', email: 'b@example.com' }),
      upsertUser: async () => ({ error: null }),
      upsertProfile: async () => ({ error: null }),
      updateAuthMetadata: async () => ({ error: null }),
    };

    const pA = coordinator.enqueue({
      userId: 'user-a',
      isUserActive: (id) => currentUserId === id,
      execute: (ctx) =>
        persistProfileSnapshotToSupabase({
          client: clientA,
          userId: 'user-a',
          fallbackEmail: 'a@example.com',
          languagePref: 'en',
          profile: makeProfile('user-a', { full_name: 'Alice' }),
          ctx,
          onDbSynced: () => {
            userASynced = true;
          },
        }),
    });

    await new Promise((r) => setTimeout(r, 10));

    // Switch account from User A to User B while User A is stuck in flight.
    coordinator.invalidateUser('user-a');
    currentUserId = 'user-b';

    const rB = await coordinator.enqueue({
      userId: 'user-b',
      isUserActive: (id) => currentUserId === id,
      execute: (ctx) =>
        persistProfileSnapshotToSupabase({
          client: clientB,
          userId: 'user-b',
          fallbackEmail: 'b@example.com',
          languagePref: 'en',
          profile: makeProfile('user-b', { full_name: 'Bob' }),
          ctx,
          onDbSynced: () => {
            userBSynced = true;
          },
        }),
    });

    userBFinishedBeforeA = !userAResolved;
    assert.equal(userBFinishedBeforeA, true);
    assert.equal(rB.ok, true);
    assert.equal(rB.status, 'synced');
    assert.equal(userBSynced, true);

    // Now User A's delayed network response finally resolves.
    userAGate.resolve({ error: null });
    const rA = await pA;
    userAResolved = true;

    assert.equal(rA.ok, false);
    assert.equal(rA.status, 'session_changed');
    assert.equal(rA.sessionChanged, true);
    assert.equal(userAMetaWritten, false);
    assert.equal(userASynced, false);
  });

  it('preserves local edits, invokes onFailure, and supports gender schema-cache fallback retry', async () => {
    const coordinator = createProfileWriteCoordinator();
    const uid = 'user-cloud-fail';
    let syncedCalled = false;
    let failureCalled = false;

    const failClient: ProfilePersistenceClient = {
      getSessionUser: async () => ({ id: uid, email: 'cf@example.com' }),
      upsertUser: async () => ({ error: null }),
      upsertProfile: async () => ({ error: { message: 'RLS policy violation' } }),
      updateAuthMetadata: async () => ({ error: null }),
    };

    const failRes = await coordinator.enqueue({
      userId: uid,
      isUserActive: () => true,
      execute: (ctx) =>
        persistProfileSnapshotToSupabase({
          client: failClient,
          userId: uid,
          fallbackEmail: 'cf@example.com',
          languagePref: 'en',
          profile: makeProfile(uid),
          ctx,
          onDbSynced: () => {
            syncedCalled = true;
          },
          onFailure: () => {
            failureCalled = true;
          },
        }),
    });

    assert.equal(failRes.ok, false);
    assert.equal(failRes.status, 'cloud_failed');
    assert.equal(failRes.dbSynced, false);
    assert.equal(failRes.savedLocally, true);
    assert.equal(failRes.errorMessage, 'RLS policy violation');
    assert.equal(syncedCalled, false);
    assert.equal(failureCalled, true);

    // Gender column missing in schema cache -> retry without gender succeeds cleanly.
    const attempts: Array<Record<string, unknown>> = [];
    const retryClient: ProfilePersistenceClient = {
      getSessionUser: async () => ({ id: uid, email: 'cf@example.com' }),
      upsertUser: async () => ({ error: null }),
      upsertProfile: async (payload) => {
        attempts.push(payload);
        if ('gender' in payload) {
          return { error: { message: "Could not find the 'gender' column in schema cache" } };
        }
        return { error: null };
      },
      updateAuthMetadata: async () => ({ error: null }),
    };

    const retryRes = await coordinator.enqueue({
      userId: uid,
      isUserActive: () => true,
      execute: (ctx) =>
        persistProfileSnapshotToSupabase({
          client: retryClient,
          userId: uid,
          fallbackEmail: 'cf@example.com',
          languagePref: 'en',
          profile: makeProfile(uid, { gender: 'female' }),
          ctx,
          onDbSynced: () => {
            syncedCalled = true;
          },
        }),
    });

    assert.equal(retryRes.ok, true);
    assert.equal(retryRes.status, 'synced');
    assert.equal(syncedCalled, true);
    assert.equal(attempts.length, 2);
    assert.equal('gender' in attempts[0], true);
    assert.equal('gender' in attempts[1], false);
  });
});

describe('Phase 7.1 — Strict owner-scoped history & UI caller contracts', () => {
  it('excludes ownerless and foreign-user records in getEarliestHistoricalDate and fails closed without userId', () => {
    const attendance: AttendanceRecord[] = [
      {
        id: 'ownerless-empty',
        user_id: '',
        date: '2020-01-01',
        status: 'present',
        note: '',
        is_holiday_adjustment: false,
      },
      {
        id: 'ownerless-space',
        user_id: '   ',
        date: '2019-06-01',
        status: 'present',
        note: '',
        is_holiday_adjustment: false,
      },
      {
        id: 'foreign',
        user_id: 'u2',
        date: '2021-01-01',
        status: 'present',
        note: '',
        is_holiday_adjustment: false,
      },
      {
        id: 'owned',
        user_id: 'u1',
        date: '2025-03-10',
        status: 'present',
        note: '',
        is_holiday_adjustment: false,
      },
    ];
    const ownerlessUndefAttendance = [
      {
        id: 'ownerless-undef',
        user_id: undefined as unknown as string,
        date: '2018-01-01',
        status: 'present' as const,
        note: '',
        is_holiday_adjustment: false,
      },
      ...attendance,
    ];
    const overtime: OvertimeRecord[] = [
      {
        id: 'ot-foreign',
        user_id: 'u2',
        date: '2022-05-05',
        hours: 2,
        snack_bill: false,
        night_bill: false,
        calculated_amount: 100,
      },
    ];
    const leaves: LeaveRequest[] = [
      {
        id: 'lv-ownerless',
        user_id: '',
        leave_type: 'casual',
        start_date: '2021-02-02',
        end_date: '2021-02-03',
        status: 'approved',
        reason: 'Personal',
      },
    ];

    assert.equal(
      getEarliestHistoricalDate({ attendance: ownerlessUndefAttendance, overtime, leaves, userId: 'u1' }),
      '2025-03-10'
    );
    assert.equal(
      getEarliestHistoricalDate({ attendance: ownerlessUndefAttendance, overtime, leaves, userId: '' }),
      null
    );
    assert.equal(
      getEarliestHistoricalDate({ attendance: ownerlessUndefAttendance, overtime, leaves, userId: '   ' }),
      null
    );
    assert.equal(
      getEarliestHistoricalDate({ attendance: ownerlessUndefAttendance, overtime, leaves, userId: undefined }),
      null
    );
  });

  it('wires AppContext invalidation, honest company/branch persistence, and silent superseded/session_changed UI handling', () => {
    const appCtx = readSource('src/context/AppContext.tsx');
    // Both updateProfile and completeOnboarding enqueue through the shared coordinator + helper.
    const enqueueMatches = appCtx.match(/profileWriteCoordinatorRef\.current\.enqueue\(/g) ?? [];
    const helperMatches = appCtx.match(/persistProfileSnapshotToSupabase\(/g) ?? [];
    assert.equal(enqueueMatches.length >= 2, true);
    assert.equal(helperMatches.length >= 2, true);
    assert.match(appCtx, /profileWriteCoordinatorRef\.current\.invalidateAll\(\)/);
    assert.match(appCtx, /profileWriteCoordinatorRef\.current\.invalidateUser\(/);
    assert.match(
      appCtx,
      /addCustomCompany:\s*\(params:\s*\{[\s\S]*?\}\)\s*=>\s*Promise<CompanyPersistResult>/
    );
    assert.match(
      appCtx,
      /addCompanyBranch:\s*\(companyId: string, branchName: string\)\s*=>\s*Promise<BranchPersistResult>/
    );

    const profilePage = readSource('src/pages/ProfilePage.tsx');
    assert.match(profilePage, /profile\.companyCloudFailedError/);
    assert.match(profilePage, /profile\.branchCloudFailedError/);
    assert.match(profilePage, /result\.status === 'superseded' \|\| result\.status === 'session_changed'/);

    const onboardingPage = readSource('src/pages/OnboardingPage.tsx');
    assert.match(onboardingPage, /profile\.companyCloudFailedError/);
    assert.match(onboardingPage, /profile\.branchCloudFailedError/);
    assert.match(onboardingPage, /saveRes\.status === 'superseded' \|\| saveRes\.status === 'session_changed'/);

    const digitalIdCard = readSource('src/components/DigitalIdCard.tsx');
    assert.match(digitalIdCard, /res\.status === 'superseded' \|\| res\.status === 'session_changed'/);

    const workplaceSettings = readSource('src/components/WorkplaceSettingsSection.tsx');
    assert.match(workplaceSettings, /res\.status === 'superseded' \|\| res\.status === 'session_changed'/);
  });
});
