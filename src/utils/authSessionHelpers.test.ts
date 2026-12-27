import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEMO_WORKER_EMAIL,
  DEMO_WORKER_ID,
  USER_CACHE_PREFIX,
  buildCleanSignedOutState,
  buildDemoSessionState,
  createDefaultPersistedState,
  extractScopedUserCache,
  getUserCacheKey,
  hasEmailPasswordIdentity,
  hasUrlPasswordRecoverySignal,
  isDemoUserId,
  isSupabaseSameUser,
  clearPendingAuthLanguage,
  isTransientAuthError,
  markPendingAuthLanguage,
  normalizeLanguagePref,
  PENDING_AUTH_LANGUAGE_TTL_MS,
  readNonSensitiveLanguage,
  readPendingAuthLanguage,
  resolveHydratedLanguagePref,
  sanitizeAndMigrateLegacyState,
  shouldClearOnSupabaseSignedOut,
  shouldSkipDuplicateHydration,
  writeNonSensitiveLanguagePref,
} from './authSessionHelpers';

test('default persisted state contains no hardcoded plaintext password or demo credentials', () => {
  const base = createDefaultPersistedState();
  const serialized = JSON.stringify(base);
  assert.equal(base.registeredAccounts.length, 0);
  assert.equal(serialized.includes('password123'), false);
  assert.equal(serialized.includes('"password"'), false);
});

test('sanitizeAndMigrateLegacyState strips plaintext passwords while preserving all user records', () => {
  const legacyUserId = '11111111-1111-4111-8111-111111111111';
  const legacyRaw = {
    user: {
      id: legacyUserId,
      email: 'legacy@factory.bd',
      role: 'worker',
      language_pref: 'bn',
    },
    hasCompletedProfile: true,
    registeredAccounts: [
      {
        email: DEMO_WORKER_EMAIL,
        password: 'password123',
        role: 'worker',
        hasCompletedProfile: true,
        userId: DEMO_WORKER_ID,
      },
      {
        email: 'legacy@factory.bd',
        password: 'my-secret-password',
        role: 'worker',
        hasCompletedProfile: true,
        userId: legacyUserId,
        gender: 'female',
      },
    ],
    profile: {
      id: legacyUserId,
      full_name: 'Legacy Worker',
      worker_id: 'LW-101',
      base_salary: 17000,
    },
    attendance: [
      {
        id: 'att-1',
        user_id: legacyUserId,
        date: '2026-12-01',
        status: 'present',
        note: 'Preserved',
        is_holiday_adjustment: false,
      },
    ],
    overtime: [
      {
        id: 'ot-1',
        user_id: legacyUserId,
        date: '2026-12-01',
        hours: 2,
        snack_bill: true,
        night_bill: false,
        calculated_amount: 200,
      },
    ],
    leaves: [
      {
        id: 'lv-1',
        user_id: legacyUserId,
        leave_type: 'casual',
        start_date: '2026-12-04',
        end_date: '2026-12-04',
        status: 'approved',
        reason: 'Family',
      },
    ],
    paySlips: [
      {
        id: 'ps-1',
        user_id: legacyUserId,
        month_year: '2026-11',
        basic_salary: 17000,
        ot_amount: 1000,
        allowances: 0,
        festival_bonus: 0,
        attendance_bonus: 500,
        deductions: 0,
        net_salary: 18500,
      },
    ],
  };

  const result = sanitizeAndMigrateLegacyState(legacyRaw);
  assert.equal(result.strippedPasswordCount, 2);
  assert.equal(result.nonSensitiveLanguage, 'bn');
  assert.equal(result.migratedAccounts.length, 2);
  assert.equal(JSON.stringify(result.migratedAccounts).includes('password'), false);
  assert.equal(JSON.stringify(result.migratedAccounts).includes('my-secret-password'), false);
  assert.ok(result.migratedUserCache);
  assert.equal(result.migratedUserCache.userId, legacyUserId);
  assert.equal(result.migratedUserCache.state.profile.full_name, 'Legacy Worker');
  assert.equal(result.migratedUserCache.state.attendance.length, 1);
  assert.equal(result.migratedUserCache.state.overtime.length, 1);
  assert.equal(result.migratedUserCache.state.leaves.length, 1);
  assert.equal(result.migratedUserCache.state.paySlips.length, 1);
  assert.equal(JSON.stringify(result.migratedUserCache.state).includes('my-secret-password'), false);
});

test('user-scoped cache keys isolate Account A and Account B and omit registeredAccounts', () => {
  const userA = '11111111-1111-4111-8111-111111111111';
  const userB = '22222222-2222-4222-8222-222222222222';
  const keyA = getUserCacheKey(userA);
  const keyB = getUserCacheKey(userB);

  assert.equal(keyA.startsWith(USER_CACHE_PREFIX), true);
  assert.notEqual(keyA, keyB);

  const state = createDefaultPersistedState();
  const scoped = extractScopedUserCache({
    ...state,
    registeredAccounts: [
      { email: 'a@example.com', role: 'worker', hasCompletedProfile: true, userId: userA },
    ],
  });
  assert.equal('registeredAccounts' in scoped, false);
});

test('isSupabaseSameUser requires both user.id and profile.id to match target uid', () => {
  const userA = '11111111-1111-4111-8111-111111111111';
  const userB = '22222222-2222-4222-8222-222222222222';

  assert.equal(isSupabaseSameUser(userA, userA, userA), true);
  assert.equal(isSupabaseSameUser(null, userA, userA), false);
  assert.equal(isSupabaseSameUser(userA, userB, userA), false);
  assert.equal(isSupabaseSameUser(userB, userB, userA), false);
});

test('hasUrlPasswordRecoverySignal detects query and hash recovery tokens', () => {
  assert.equal(hasUrlPasswordRecoverySignal('?mode=recovery', ''), true);
  assert.equal(hasUrlPasswordRecoverySignal('?type=recovery', ''), true);
  assert.equal(hasUrlPasswordRecoverySignal('', '#access_token=abc&type=recovery&expires_in=3600'), true);
  assert.equal(hasUrlPasswordRecoverySignal('?mode=signup', ''), false);
  assert.equal(hasUrlPasswordRecoverySignal('', '#access_token=abc&type=signup'), false);
});

test('hasEmailPasswordIdentity distinguishes email/password users from Google OAuth-only users', () => {
  assert.equal(hasEmailPasswordIdentity([{ provider: 'email' }]), true);
  assert.equal(hasEmailPasswordIdentity([{ provider: 'google' }, { provider: 'email' }]), true);
  assert.equal(hasEmailPasswordIdentity([{ provider: 'google' }]), false);
  assert.equal(hasEmailPasswordIdentity([]), false);
  assert.equal(hasEmailPasswordIdentity(null), false);
});

test('buildCleanSignedOutState wipes real user profile, logs, notifications, and custom companies', () => {
  const realUserId = '11111111-1111-4111-8111-111111111111';
  const base = createDefaultPersistedState();
  const realUserState = {
    ...base,
    user: {
      id: realUserId,
      email: 'real.worker@factory.bd',
      role: 'worker' as const,
      language_pref: 'bn' as const,
    },
    hasCompletedProfile: true,
    profile: {
      ...base.profile,
      id: realUserId,
      full_name: 'Real Worker Name',
      worker_id: 'REAL-999',
      company_id: '22222222-2222-4222-8222-222222222222',
      base_salary: 21500,
    },
    attendance: [
      {
        id: 'att-real-1',
        user_id: realUserId,
        date: '2026-12-05',
        status: 'present' as const,
        note: 'Real line',
        is_holiday_adjustment: false,
      },
    ],
    overtime: [
      {
        id: 'ot-real-1',
        user_id: realUserId,
        date: '2026-12-05',
        hours: 4,
        snack_bill: true,
        night_bill: false,
        calculated_amount: 500,
      },
    ],
    leaves: [
      {
        id: 'lv-real-1',
        user_id: realUserId,
        leave_type: 'sick' as const,
        start_date: '2026-12-02',
        end_date: '2026-12-02',
        status: 'approved' as const,
        reason: 'Fever',
      },
    ],
    paySlips: [
      {
        id: 'ps-real-1',
        user_id: realUserId,
        month_year: '2026-11',
        basic_salary: 21500,
        ot_amount: 2000,
        allowances: 200,
        festival_bonus: 0,
        attendance_bonus: 300,
        deductions: 0,
        net_salary: 24000,
      },
    ],
    companies: [
      {
        id: '22222222-2222-4222-8222-222222222222',
        name: 'Real Secret Factory Ltd.',
        branches: ['Unit A'],
        min_wage_grade: 'Grade 1',
      },
    ],
    notifications: [
      {
        id: 'notif-real-1',
        user_id: realUserId,
        title: 'Private Alert',
        message: 'Real user alert',
        type: 'general' as const,
        is_read: false,
        created_at: '2026-12-10T10:00:00.000Z',
      },
    ],
    dismissedNotificationIds: ['notif-x'],
    readGlobalNotificationIds: ['notif-g'],
    holidayCompensationTarget: 5,
  };

  const signedOut = buildCleanSignedOutState(realUserState);

  assert.equal(signedOut.user, null);
  assert.equal(signedOut.hasCompletedProfile, false);
  assert.equal(signedOut.profile.id, '');
  assert.equal(signedOut.profile.full_name, '');
  assert.equal(signedOut.attendance.length, 0);
  assert.equal(signedOut.overtime.length, 0);
  assert.equal(signedOut.leaves.length, 0);
  assert.equal(signedOut.paySlips.length, 0);
  assert.equal(signedOut.notifications.length, 0);
  assert.equal(signedOut.dismissedNotificationIds.length, 0);
  assert.equal(signedOut.readGlobalNotificationIds.length, 0);
  assert.equal(signedOut.companies[0].id, 'comp-1');
  assert.equal(signedOut.holidayCompensationTarget, 2);
});

test('buildDemoSessionState isolates Demo Worker from prior real account even without intermediate signOut reset', () => {
  const realUserId = '11111111-1111-4111-8111-111111111111';
  const base = createDefaultPersistedState();
  const realUserState = {
    ...base,
    user: null,
    hasCompletedProfile: true,
    profile: {
      ...base.profile,
      id: realUserId,
      full_name: 'Karim Uddin',
      worker_id: 'KU-888',
      company_id: '22222222-2222-4222-8222-222222222222',
      base_salary: 21500,
    },
    attendance: [
      {
        id: 'att-real-1',
        user_id: realUserId,
        date: '2026-12-09',
        status: 'absent' as const,
        note: 'Should never appear in demo',
        is_holiday_adjustment: false,
      },
    ],
    overtime: [
      {
        id: 'ot-real-1',
        user_id: realUserId,
        date: '2026-12-09',
        hours: 6,
        snack_bill: true,
        night_bill: true,
        calculated_amount: 999,
      },
    ],
    notifications: [
      {
        id: 'notif-real',
        user_id: realUserId,
        title: 'Real User Notification',
        message: 'Leaked message',
        type: 'salary' as const,
        is_read: false,
        created_at: '2026-12-10T00:00:00.000Z',
      },
    ],
  };

  const demo = buildDemoSessionState(realUserState, 'bn', '2026-12', '2026-12-11');

  assert.equal(demo.user?.id, DEMO_WORKER_ID);
  assert.equal(demo.user?.email, DEMO_WORKER_EMAIL);
  assert.equal(demo.hasCompletedProfile, true);
  assert.equal(demo.profile.id, DEMO_WORKER_ID);
  assert.equal(demo.profile.worker_id, 'DKL-2024-4082');
  assert.equal(demo.profile.full_name, 'রহিমা আক্তার / Rahima Akter');
  assert.equal(demo.profile.base_salary, 17000);
  assert.equal(demo.companies[0].id, 'comp-1');
  assert.equal(
    demo.attendance.some((a) => a.user_id === realUserId || a.note.includes('never appear')),
    false
  );
  assert.equal(
    demo.overtime.some((o) => o.user_id === realUserId || o.calculated_amount === 999),
    false
  );
  assert.equal(
    demo.notifications.some((n) => n.id === 'notif-real'),
    false
  );
  assert.equal(demo.notifications.length, 3);
  assert.equal(demo.paySlips[0].basic_salary, 17000);
  assert.equal(demo.paySlips[0].net_salary, 19351.94);
  assert.equal(
    demo.attendance.every((a) => a.date < '2026-12-11'),
    true
  );
});

test('shouldClearOnSupabaseSignedOut protects active Demo Worker session and clears invalid/non-demo sessions', () => {
  assert.equal(isDemoUserId(DEMO_WORKER_ID), true);
  assert.equal(shouldClearOnSupabaseSignedOut(DEMO_WORKER_ID), false);
  assert.equal(shouldClearOnSupabaseSignedOut('11111111-1111-4111-8111-111111111111'), true);
  assert.equal(shouldClearOnSupabaseSignedOut('worker-corrupted-id'), true);
  assert.equal(shouldClearOnSupabaseSignedOut(null), true);
});

test('readNonSensitiveLanguage restores persisted en/bn and ignores corrupt or invalid values', () => {
  const mkStorage = (value: string | null, shouldThrow = false) => ({
    getItem: () => {
      if (shouldThrow) throw new Error('blocked');
      return value;
    },
  });

  assert.equal(readNonSensitiveLanguage(mkStorage(JSON.stringify({ language: 'en' }))), 'en');
  assert.equal(readNonSensitiveLanguage(mkStorage(JSON.stringify({ language: 'bn' }))), 'bn');
  assert.equal(readNonSensitiveLanguage(mkStorage(JSON.stringify({ language: 'fr' }))), null);
  assert.equal(readNonSensitiveLanguage(mkStorage('{bad json')), null);
  assert.equal(readNonSensitiveLanguage(mkStorage(null)), null);
  assert.equal(readNonSensitiveLanguage(mkStorage(null, true)), null);
  assert.equal(readNonSensitiveLanguage(null), null);
  assert.equal(normalizeLanguagePref('en'), 'en');
  assert.equal(normalizeLanguagePref('de'), null);
});

test('resolveHydratedLanguagePref preserves explicit user toggle during in-flight hydration', () => {
  assert.equal(
    resolveHydratedLanguagePref({
      dbLanguage: 'bn',
      cachedLanguage: 'bn',
      persistedPrefLanguage: 'bn',
      fallbackLanguage: 'bn',
      mutatedDuringFetch: true,
      currentLanguage: 'en',
    }),
    'en'
  );
  assert.equal(
    resolveHydratedLanguagePref({
      dbLanguage: 'en',
      cachedLanguage: 'bn',
      persistedPrefLanguage: 'bn',
      fallbackLanguage: 'bn',
      mutatedDuringFetch: false,
      currentLanguage: 'bn',
    }),
    'en'
  );
  assert.equal(
    resolveHydratedLanguagePref({
      dbLanguage: null,
      cachedLanguage: 'en',
      persistedPrefLanguage: 'bn',
      fallbackLanguage: 'bn',
      mutatedDuringFetch: false,
      currentLanguage: 'bn',
    }),
    'en'
  );
  assert.equal(
    resolveHydratedLanguagePref({
      dbLanguage: 'invalid',
      cachedLanguage: null,
      persistedPrefLanguage: 'en',
      fallbackLanguage: 'bn',
      mutatedDuringFetch: false,
      currentLanguage: 'bn',
    }),
    'en'
  );
  // New/unprofiled user signing up in English must NOT be flipped to DB default 'bn'
  assert.equal(
    resolveHydratedLanguagePref({
      dbLanguage: 'bn',
      cachedLanguage: null,
      persistedPrefLanguage: 'en',
      pendingAuthLanguage: 'en',
      isNewOrUnprofiledUser: true,
      fallbackLanguage: 'bn',
      mutatedDuringFetch: false,
      currentLanguage: 'en',
    }),
    'en'
  );
  // Active signup force-flag protects chosen language regardless of DB state
  assert.equal(
    resolveHydratedLanguagePref({
      dbLanguage: 'bn',
      cachedLanguage: 'bn',
      persistedPrefLanguage: 'bn',
      pendingAuthLanguage: 'en',
      forcePendingAuth: true,
      fallbackLanguage: 'bn',
      mutatedDuringFetch: false,
      currentLanguage: 'bn',
    }),
    'en'
  );
  // Established returning user keeps DB language when not unprofiled or forced
  assert.equal(
    resolveHydratedLanguagePref({
      dbLanguage: 'bn',
      cachedLanguage: null,
      persistedPrefLanguage: 'en',
      pendingAuthLanguage: 'en',
      isNewOrUnprofiledUser: false,
      forcePendingAuth: false,
      fallbackLanguage: 'bn',
      mutatedDuringFetch: false,
      currentLanguage: 'en',
    }),
    'bn'
  );
});

test('pendingAuthLanguage marks, preserves regular language, expires after TTL, and clears cleanly', () => {
  const store = new Map<string, string>();
  const storage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };

  const t0 = 1_700_000_000_000;
  markPendingAuthLanguage(storage, 'en', t0);
  assert.equal(readNonSensitiveLanguage(storage), 'en');
  assert.equal(readPendingAuthLanguage(storage, t0 + 1000), 'en');

  // writeNonSensitiveLanguagePref preserves pending marker
  writeNonSensitiveLanguagePref(storage, 'en');
  assert.equal(readPendingAuthLanguage(storage, t0 + 2000), 'en');

  // Expires cleanly after TTL
  assert.equal(readPendingAuthLanguage(storage, t0 + PENDING_AUTH_LANGUAGE_TTL_MS + 1), null);

  // Clearing removes pending marker while keeping regular language preference
  clearPendingAuthLanguage(storage);
  assert.equal(readPendingAuthLanguage(storage, t0 + 1000), null);
  assert.equal(readNonSensitiveLanguage(storage), 'en');
});

test('shouldSkipDuplicateHydration blocks overlapping same-user hydrations and permits real account switches', () => {
  const userA = '11111111-1111-4111-8111-111111111111';
  const userB = '22222222-2222-4222-8222-222222222222';

  // Overlapping INITIAL_SESSION while bootstrapSession is already hydrating userA
  assert.equal(
    shouldSkipDuplicateHydration({
      event: 'INITIAL_SESSION',
      sessionUid: userA,
      lastHydratedUid: null,
      currentUserId: null,
      inFlightUid: userA,
    }),
    true
  );

  // Overlapping SIGNED_IN while userA is already hydrated
  assert.equal(
    shouldSkipDuplicateHydration({
      event: 'SIGNED_IN',
      sessionUid: userA,
      lastHydratedUid: userA,
      currentUserId: userA,
      inFlightUid: null,
    }),
    true
  );

  // Routine USER_UPDATED after profile metadata sync for already-hydrated userA
  assert.equal(
    shouldSkipDuplicateHydration({
      event: 'USER_UPDATED',
      sessionUid: userA,
      lastHydratedUid: userA,
      currentUserId: userA,
      inFlightUid: null,
    }),
    true
  );

  // Routine TOKEN_REFRESHED for already-hydrated userA
  assert.equal(
    shouldSkipDuplicateHydration({
      event: 'TOKEN_REFRESHED',
      sessionUid: userA,
      lastHydratedUid: userA,
      currentUserId: userA,
      inFlightUid: null,
    }),
    true
  );

  // Account switch from userA -> userB MUST hydrate
  assert.equal(
    shouldSkipDuplicateHydration({
      event: 'SIGNED_IN',
      sessionUid: userB,
      lastHydratedUid: userA,
      currentUserId: userA,
      inFlightUid: userA,
    }),
    false
  );

  // Cold start with no in-flight hydration MUST hydrate
  assert.equal(
    shouldSkipDuplicateHydration({
      event: 'INITIAL_SESSION',
      sessionUid: userA,
      lastHydratedUid: null,
      currentUserId: null,
      inFlightUid: null,
    }),
    false
  );
});

test('isTransientAuthError separates network/server failures from revoked/invalid credentials', () => {
  assert.equal(isTransientAuthError(new Error('Failed to fetch')), true);
  assert.equal(isTransientAuthError({ message: 'Request timed out', status: 408 }), true);
  assert.equal(isTransientAuthError({ message: 'Service unavailable', status: 503 }), true);
  assert.equal(isTransientAuthError({ message: 'Invalid Refresh Token', status: 400 }), false);
  assert.equal(isTransientAuthError({ message: 'JWT expired', status: 401 }), false);
  assert.equal(isTransientAuthError(null), false);
});
