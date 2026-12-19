import assert from 'node:assert/strict';
import test from 'node:test';
import { OFFICIAL_2023_GRADES } from '../data/rmgReference';
import type {
  AttendanceRecord,
  HolidayEvent,
  LeaveBalanceAdjustment,
  LeaveCategoryRule,
  LeaveRequest,
  OvertimeRecord,
  PaySlip,
  WorkerProfile,
} from '../types/rmg';
import {
  DEMO_WORKER_ID,
  LEGACY_ACCOUNTS_KEY,
  LEGACY_STORAGE_KEY_V1,
  LEGACY_STORAGE_KEY_V2,
  QUARANTINE_STORAGE_KEY,
  type StorageLike,
  executeLegacyStorageMigration,
  getUserCacheKey,
  readQuarantinedLegacyRecords,
  sanitizeAndMigrateLegacyState,
} from './authSessionHelpers';
import {
  calculateLifetimeOtHours,
  calculateLifetimeOtSummary,
  calculatePresentDaysForMonth,
  countCompletedHolidayAdjustments,
} from './calculations';
import { reconcileAppDataForSettlement } from './finalSettlementEngine';
import {
  scopeRecordsByOwner,
  scopeRulesAllowingSystemPresets,
} from './salaryCore';
import {
  buildPaySlipMonthSummaries,
  calculateMonthSalary,
} from './salaryEngine';
import { buildYearlyReportData } from './yearlyReportEngine';

interface MockStorageOptions {
  failSetKeys?: Set<string>;
  failReadbackKeys?: Set<string>;
  throwQuotaOnSetKey?: string;
}

function createMemoryStorage(
  initial: Record<string, string> = {},
  options: MockStorageOptions = {}
): StorageLike & { dump(): Record<string, string> } {
  const map = new Map<string, string>(Object.entries(initial));
  const readCounts = new Map<string, number>();

  return {
    getItem(key: string): string | null {
      if (options.failReadbackKeys?.has(key)) {
        const count = (readCounts.get(key) ?? 0) + 1;
        readCounts.set(key, count);
        // Simulate corrupt/truncated readback after write
        if (count >= 1 && map.has(key)) {
          return '{"corrupt":';
        }
      }
      return map.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      if (options.throwQuotaOnSetKey === key) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      if (options.failSetKeys?.has(key)) {
        throw new Error(`Simulated write failure for ${key}`);
      }
      map.set(key, value);
    },
    removeItem(key: string): void {
      map.delete(key);
    },
    dump(): Record<string, string> {
      return Object.fromEntries(map.entries());
    },
  };
}

const grade4 = OFFICIAL_2023_GRADES[3];

function makeProfile(id: string): WorkerProfile {
  return {
    id,
    full_name: `Worker ${id}`,
    company_id: 'comp-1',
    custom_company_name: 'Test Factory',
    branch: 'Main',
    worker_id: `W-${id}`,
    join_date: '2024-01-01',
    wage_schedule_id: 'rmg-2023',
    grade_id: grade4.id,
    designation: 'Helper',
    gender: 'female',
    base_salary: 12500,
    custom_ot_rate: null,
    dearness_allowance: 0,
    snack_bill_rate: 40,
    night_bill_rate: 100,
    attendance_bonus: 500,
    target_bonus: 0,
    festival_bonus: 6700,
  };
}

function makeCustomRule(id: string, userId: string | null): LeaveCategoryRule {
  return {
    id,
    user_id: userId,
    leave_type: 'custom',
    label_en: userId ? `Custom ${userId}` : 'System Default',
    label_bn: userId ? `কাস্টম ${userId}` : 'সিস্টেম ডিফল্ট',
    source_type: userId ? 'company_policy' : 'statutory',
    is_paid: true,
    annual_entitlement: userId ? 15 : 10,
    accrual_method: 'fixed_annual',
    accrual_rate: 0,
    min_service_months: 0,
    carry_forward_allowed: false,
    max_accumulation: 15,
    encashment_eligible: false,
    requires_medical_doc: false,
    partial_day_allowed: false,
    effective_from: '2026-01-01',
    is_active: true,
    establishment_types: ['factory'],
    legal_source: 'test',
    legal_section: 'test',
    verification_status: 'verified_gazetted',
    verification_note_en: '',
    verification_note_bn: '',
  };
}

const ownAtt: AttendanceRecord = {
  id: 'att-own-1',
  user_id: 'user-a',
  date: '2026-12-01',
  status: 'present',
  note: 'own',
  is_holiday_adjustment: false,
};
const missingOwnerAtt: AttendanceRecord = {
  id: 'att-missing-1',
  user_id: '',
  date: '2026-12-02',
  status: 'present',
  note: 'legacy missing owner',
  is_holiday_adjustment: true,
};
const foreignAtt: AttendanceRecord = {
  id: 'att-foreign-1',
  user_id: 'user-b',
  date: '2026-12-03',
  status: 'present',
  note: 'foreign',
  is_holiday_adjustment: true,
};

const ownOt: OvertimeRecord = {
  id: 'ot-own-1',
  user_id: 'user-a',
  date: '2026-12-01',
  hours: 2,
  snack_bill: false,
  night_bill: false,
  calculated_amount: 128.84,
};
const foreignOt: OvertimeRecord = {
  id: 'ot-foreign-1',
  user_id: 'user-b',
  date: '2026-12-03',
  hours: 6,
  snack_bill: true,
  night_bill: true,
  calculated_amount: 526.52,
};

const foreignLeave: LeaveRequest = {
  id: 'lv-foreign-1',
  user_id: 'user-b',
  leave_type: 'casual',
  start_date: '2026-12-05',
  end_date: '2026-12-06',
  status: 'approved',
  reason: 'foreign leave',
};
const foreignHoliday: HolidayEvent = {
  id: 'hol-foreign-1',
  user_id: 'user-b',
  date: '2026-12-16',
  name_en: 'Victory Day',
  name_bn: 'বিজয় দিবস',
  event_type: 'festival_holiday',
  is_paid: true,
  effective_year: 2026,
  status: 'scheduled',
};
const foreignAdjustment: LeaveBalanceAdjustment = {
  id: 'adj-foreign-1',
  user_id: 'user-b',
  leave_type: 'annual',
  leave_year: 2026,
  adjustment_type: 'opening_balance',
  days: 5,
  reason: 'foreign opening',
  effective_date: '2026-01-01',
};
const foreignPaySlip: PaySlip = {
  id: 'ps-foreign-1',
  user_id: 'user-b',
  month_year: '2026-11',
  basic_salary: 6700,
  ot_amount: 500,
  allowances: 100,
  festival_bonus: 0,
  attendance_bonus: 500,
  deductions: 0,
  net_salary: 13100,
  locked: true,
};
const systemDefaultRule = makeCustomRule('rule-sys-1', null);
const ownCustomRule = makeCustomRule('rule-own-1', 'user-a');
const foreignCustomRule = makeCustomRule('rule-foreign-1', 'user-b');

function makeMixedLegacyPayload(ownerId = 'user-a') {
  return {
    user: { id: ownerId, email: `${ownerId}@example.com`, role: 'worker' },
    language: 'bn',
    hasCompletedProfile: true,
    registeredAccounts: [
      {
        email: `${ownerId}@example.com`,
        password: 'SuperSecretPassword123!',
        role: 'worker',
        hasCompletedProfile: true,
        userId: ownerId,
      },
    ],
    profile: { ...makeProfile(ownerId), password: 'ShouldBeStrippedProfilePassword!' },
    attendance: [ownAtt, missingOwnerAtt, foreignAtt],
    overtime: [ownOt, foreignOt],
    leaves: [foreignLeave],
    holidayEvents: [foreignHoliday],
    leaveRules: [systemDefaultRule, ownCustomRule, foreignCustomRule],
    leaveAdjustments: [foreignAdjustment],
    paySlips: [foreignPaySlip],
    token: 'raw-access-token-should-not-persist',
  };
}

test('1-3: Migrates owned & missing-owner records, preserves system rules, and durably quarantines all foreign record types', () => {
  const storage = createMemoryStorage({
    [LEGACY_STORAGE_KEY_V2]: JSON.stringify(makeMixedLegacyPayload('user-a')),
  });

  const result = executeLegacyStorageMigration(storage, { nowIso: '2026-12-19T12:00:00.000Z' });
  assert.deepEqual(result.migratedKeys, [LEGACY_STORAGE_KEY_V2]);
  assert.deepEqual(result.failedKeys, []);
  assert.equal(result.quarantinedRecordCount, 7);

  // Original legacy key removed ONLY after verified writes
  assert.equal(storage.getItem(LEGACY_STORAGE_KEY_V2), null);

  // Owned cache contains ONLY user-a records (missing owner bound to user-a) + system/own leaveRules
  const ownedRaw = storage.getItem(getUserCacheKey('user-a'));
  assert.ok(ownedRaw);
  const owned = JSON.parse(ownedRaw);
  assert.equal(owned.attendance.length, 2);
  assert.ok(owned.attendance.every((r: AttendanceRecord) => r.user_id === 'user-a'));
  assert.equal(owned.overtime.length, 1);
  assert.equal(owned.overtime[0].id, 'ot-own-1');
  assert.equal(owned.leaves.length, 0);
  assert.equal(owned.holidayEvents.length, 0);
  assert.equal(owned.leaveAdjustments.length, 0);
  assert.equal(owned.paySlips.length, 0);
  assert.equal(owned.leaveRules.length, 2);
  assert.ok(owned.leaveRules.some((r: LeaveCategoryRule) => r.id === 'rule-sys-1'));
  assert.ok(owned.leaveRules.some((r: LeaveCategoryRule) => r.id === 'rule-own-1'));

  // Quarantine store preserves ALL 7 foreign records
  const qStore = readQuarantinedLegacyRecords(storage);
  assert.ok(qStore);
  assert.equal(qStore.version, 1);
  assert.deepEqual(qStore.sources, [LEGACY_STORAGE_KEY_V2]);
  assert.equal(qStore.records.attendance.length, 1);
  assert.equal(qStore.records.attendance[0].id, 'att-foreign-1');
  assert.equal(qStore.records.overtime.length, 1);
  assert.equal(qStore.records.overtime[0].id, 'ot-foreign-1');
  assert.equal(qStore.records.leaves.length, 1);
  assert.equal(qStore.records.leaves[0].id, 'lv-foreign-1');
  assert.equal(qStore.records.holidayEvents.length, 1);
  assert.equal(qStore.records.holidayEvents[0].id, 'hol-foreign-1');
  assert.equal(qStore.records.leaveRules.length, 1);
  assert.equal(qStore.records.leaveRules[0].id, 'rule-foreign-1');
  assert.equal(qStore.records.leaveAdjustments.length, 1);
  assert.equal(qStore.records.leaveAdjustments[0].id, 'adj-foreign-1');
  assert.equal(qStore.records.paySlips.length, 1);
  assert.equal(qStore.records.paySlips[0].id, 'ps-foreign-1');
});

test('4: Quarantined foreign records never enter active salary, payslip, yearly report, settlement, or lifetime OT calculations', () => {
  const storage = createMemoryStorage({
    [LEGACY_STORAGE_KEY_V2]: JSON.stringify(makeMixedLegacyPayload('user-a')),
  });
  executeLegacyStorageMigration(storage);

  const owned = JSON.parse(storage.getItem(getUserCacheKey('user-a'))!);
  const profile = makeProfile('user-a');

  const salary = calculateMonthSalary('user-a', 12, 2026, {
    profile,
    grade: grade4,
    attendance: owned.attendance,
    overtime: owned.overtime,
    leaves: owned.leaves,
    holidayEvents: owned.holidayEvents,
  });
  // ownAtt is normal present; missingOwnerAtt (recovered for user-a) has is_holiday_adjustment: true (excluded from presentDays in Phase 4.1)
  assert.equal(salary.presentDays, 1);
  assert.equal(salary.otHours, 2);

  const slips = buildPaySlipMonthSummaries({
    userId: 'user-a',
    selectedYear: 2026,
    currentMonthYear: '2026-12',
    profile,
    grade: grade4,
    attendance: owned.attendance,
    overtime: owned.overtime,
    leaves: owned.leaves,
    holidayEvents: owned.holidayEvents,
    paySlips: owned.paySlips,
  });
  assert.ok(slips.every((s) => s.savedSlip?.id !== 'ps-foreign-1'));

  const yearly = buildYearlyReportData({
    userId: 'user-a',
    year: 2026,
    language: 'en',
    profile,
    grade: grade4,
    attendance: owned.attendance,
    overtime: owned.overtime,
    leaves: owned.leaves,
    holidayEvents: owned.holidayEvents,
    paySlips: owned.paySlips,
  });
  assert.equal(yearly.totalOtHours, 2);

  const settlement = reconcileAppDataForSettlement({
    userId: 'user-a',
    joinDate: '2024-01-01',
    separationDate: '2026-12-31',
    profile,
    grade: grade4,
    attendance: owned.attendance,
    overtime: owned.overtime,
    leaves: owned.leaves,
    paySlips: owned.paySlips,
    holidayEvents: owned.holidayEvents,
  });
  assert.equal(settlement.lifetimeStats.totalOtHours, 2);

  const lifetimeOt = calculateLifetimeOtSummary({
    overtime: owned.overtime,
    userId: 'user-a',
    hourlyOtRate: 64.42,
  });
  assert.equal(lifetimeOt.totalHours, 2);
  assert.equal(lifetimeOt.snackCount, 0);
  assert.equal(lifetimeOt.nightCount, 0);
});

test('5: Both LEGACY_STORAGE_KEY_V2 and LEGACY_STORAGE_KEY_V1 are processed independently without dropping V1', () => {
  const v2Payload = {
    user: { id: 'user-v2', email: 'v2@example.com', role: 'worker' },
    attendance: [{ ...ownAtt, id: 'v2-att', user_id: 'user-v2' }],
    overtime: [{ ...foreignOt, id: 'v2-q-ot', user_id: 'other-1' }],
  };
  const v1Payload = {
    user: { id: 'user-v1', email: 'v1@example.com', role: 'worker' },
    attendance: [{ ...ownAtt, id: 'v1-att', user_id: 'user-v1', date: '2026-11-10' }],
    overtime: [{ ...foreignOt, id: 'v1-q-ot', user_id: 'other-2', date: '2026-11-12' }],
  };

  const storage = createMemoryStorage({
    [LEGACY_STORAGE_KEY_V2]: JSON.stringify(v2Payload),
    [LEGACY_STORAGE_KEY_V1]: JSON.stringify(v1Payload),
  });

  const result = executeLegacyStorageMigration(storage);
  assert.deepEqual(result.migratedKeys, [LEGACY_STORAGE_KEY_V2, LEGACY_STORAGE_KEY_V1]);
  assert.deepEqual(result.failedKeys, []);
  assert.equal(storage.getItem(LEGACY_STORAGE_KEY_V2), null);
  assert.equal(storage.getItem(LEGACY_STORAGE_KEY_V1), null);

  assert.equal(JSON.parse(storage.getItem(getUserCacheKey('user-v2'))!).attendance[0].id, 'v2-att');
  assert.equal(JSON.parse(storage.getItem(getUserCacheKey('user-v1'))!).attendance[0].id, 'v1-att');

  const qStore = readQuarantinedLegacyRecords(storage);
  assert.ok(qStore);
  assert.equal(qStore.records.overtime.length, 2);
  assert.ok(qStore.sources.includes(LEGACY_STORAGE_KEY_V2));
  assert.ok(qStore.sources.includes(LEGACY_STORAGE_KEY_V1));
});

test('6: Original legacy key remains intact if LEGACY_ACCOUNTS_KEY write fails', () => {
  const original = JSON.stringify(makeMixedLegacyPayload('user-a'));
  const storage = createMemoryStorage(
    { [LEGACY_STORAGE_KEY_V2]: original },
    { throwQuotaOnSetKey: LEGACY_ACCOUNTS_KEY }
  );

  const result = executeLegacyStorageMigration(storage);
  assert.deepEqual(result.migratedKeys, []);
  assert.deepEqual(result.failedKeys, [LEGACY_STORAGE_KEY_V2]);
  assert.equal(storage.getItem(LEGACY_STORAGE_KEY_V2), original);
  assert.equal(storage.getItem(QUARANTINE_STORAGE_KEY), null);
  assert.equal(storage.getItem(getUserCacheKey('user-a')), null);
});

test('7: Original legacy key remains intact if QUARANTINE_STORAGE_KEY write fails or existing quarantine store is corrupt', () => {
  const original = JSON.stringify(makeMixedLegacyPayload('user-a'));

  const quotaStorage = createMemoryStorage(
    { [LEGACY_STORAGE_KEY_V2]: original },
    { throwQuotaOnSetKey: QUARANTINE_STORAGE_KEY }
  );
  const quotaRes = executeLegacyStorageMigration(quotaStorage);
  assert.deepEqual(quotaRes.migratedKeys, []);
  assert.deepEqual(quotaRes.failedKeys, [LEGACY_STORAGE_KEY_V2]);
  assert.equal(quotaStorage.getItem(LEGACY_STORAGE_KEY_V2), original);

  const corruptStorage = createMemoryStorage({
    [LEGACY_STORAGE_KEY_V2]: original,
    [QUARANTINE_STORAGE_KEY]: '{not-valid-json',
  });
  const corruptRes = executeLegacyStorageMigration(corruptStorage);
  assert.deepEqual(corruptRes.migratedKeys, []);
  assert.deepEqual(corruptRes.failedKeys, [LEGACY_STORAGE_KEY_V2]);
  assert.equal(corruptStorage.getItem(LEGACY_STORAGE_KEY_V2), original);
  // Corrupt existing quarantine store was NOT overwritten
  assert.equal(corruptStorage.getItem(QUARANTINE_STORAGE_KEY), '{not-valid-json');
});

test('8: Original legacy key remains intact if user cache write or readback verification fails', () => {
  const original = JSON.stringify(makeMixedLegacyPayload('user-a'));
  const cacheKey = getUserCacheKey('user-a');

  const writeFailStorage = createMemoryStorage(
    { [LEGACY_STORAGE_KEY_V2]: original },
    { throwQuotaOnSetKey: cacheKey }
  );
  const writeFailRes = executeLegacyStorageMigration(writeFailStorage);
  assert.deepEqual(writeFailRes.migratedKeys, []);
  assert.deepEqual(writeFailRes.failedKeys, [LEGACY_STORAGE_KEY_V2]);
  assert.equal(writeFailStorage.getItem(LEGACY_STORAGE_KEY_V2), original);

  const verifyFailStorage = createMemoryStorage(
    { [LEGACY_STORAGE_KEY_V2]: original },
    { failReadbackKeys: new Set([cacheKey]) }
  );
  const verifyFailRes = executeLegacyStorageMigration(verifyFailStorage);
  assert.deepEqual(verifyFailRes.migratedKeys, []);
  assert.deepEqual(verifyFailRes.failedKeys, [LEGACY_STORAGE_KEY_V2]);
  assert.equal(verifyFailStorage.getItem(LEGACY_STORAGE_KEY_V2), original);
});

test('9-10: Retry after failed write and repeated migration of same payload are idempotent with zero duplicates', () => {
  const original = JSON.stringify(makeMixedLegacyPayload('user-a'));
  const backing: Record<string, string> = { [LEGACY_STORAGE_KEY_V2]: original };

  // First run fails on quarantine quota
  const failingStorage = createMemoryStorage(backing, {
    throwQuotaOnSetKey: QUARANTINE_STORAGE_KEY,
  });
  const failRes = executeLegacyStorageMigration(failingStorage);
  assert.deepEqual(failRes.failedKeys, [LEGACY_STORAGE_KEY_V2]);

  // Retry succeeds on healthy storage
  const healthyStorage = createMemoryStorage(failingStorage.dump());
  const okRes = executeLegacyStorageMigration(healthyStorage);
  assert.deepEqual(okRes.migratedKeys, [LEGACY_STORAGE_KEY_V2]);
  assert.equal(okRes.quarantinedRecordCount, 7);

  // Re-inject same legacy payload and run again — zero duplicates in cache or quarantine
  const afterRetryDump = healthyStorage.dump();
  afterRetryDump[LEGACY_STORAGE_KEY_V2] = original;
  const repeatStorage = createMemoryStorage(afterRetryDump);
  const repeatRes = executeLegacyStorageMigration(repeatStorage);
  assert.deepEqual(repeatRes.migratedKeys, [LEGACY_STORAGE_KEY_V2]);
  assert.equal(repeatRes.quarantinedRecordCount, 7);

  const qStore = readQuarantinedLegacyRecords(repeatStorage);
  assert.ok(qStore);
  assert.equal(qStore.records.attendance.length, 1);
  assert.equal(qStore.records.overtime.length, 1);
  assert.equal(qStore.records.leaves.length, 1);
  assert.equal(qStore.records.holidayEvents.length, 1);
  assert.equal(qStore.records.leaveRules.length, 1);
  assert.equal(qStore.records.leaveAdjustments.length, 1);
  assert.equal(qStore.records.paySlips.length, 1);

  const owned = JSON.parse(repeatStorage.getItem(getUserCacheKey('user-a'))!);
  assert.equal(owned.attendance.length, 2);
});

test('11: Passwords and secret fields are stripped from accounts, user cache, and quarantine store', () => {
  const payload = makeMixedLegacyPayload('user-a');
  const payloadWithSecretForeign = {
    ...payload,
    attendance: [
      ...payload.attendance,
      { ...foreignAtt, id: 'att-foreign-secret', date: '2026-12-09', password: 'LeakedForeignPassword!', token: 'secret-tok' },
    ],
  };

  const storage = createMemoryStorage({
    [LEGACY_STORAGE_KEY_V2]: JSON.stringify(payloadWithSecretForeign),
  });
  const res = executeLegacyStorageMigration(storage);
  assert.deepEqual(res.migratedKeys, [LEGACY_STORAGE_KEY_V2]);

  const dumpStr = JSON.stringify(storage.dump());
  assert.equal(dumpStr.includes('SuperSecretPassword123!'), false);
  assert.equal(dumpStr.includes('ShouldBeStrippedProfilePassword!'), false);
  assert.equal(dumpStr.includes('raw-access-token-should-not-persist'), false);
  assert.equal(dumpStr.includes('LeakedForeignPassword!'), false);
  assert.equal(dumpStr.includes('secret-tok'), false);

  const sanitisedDirect = sanitizeAndMigrateLegacyState(payloadWithSecretForeign);
  assert.equal(sanitisedDirect.strippedPasswordCount >= 1, true);
});

test('12: Helpers fail closed on missing/empty/null/whitespace/invalid userId and opt in explicitly via allowUnscoped', () => {
  const otRecords: OvertimeRecord[] = [
    { ...ownOt, id: 'o1', user_id: 'user-a', hours: 3, snack_bill: true, night_bill: false },
    { ...foreignOt, id: 'o2', user_id: 'user-b', hours: 5, snack_bill: true, night_bill: true },
  ];
  const attRecords: AttendanceRecord[] = [
    { ...ownAtt, id: 'a1', user_id: 'user-a', is_holiday_adjustment: true },
    { ...foreignAtt, id: 'a2', user_id: 'user-b', is_holiday_adjustment: true },
  ];
  const normalPresentRecords: AttendanceRecord[] = [
    { ...ownAtt, id: 'p1', user_id: 'user-a', is_holiday_adjustment: false },
    { ...foreignAtt, id: 'p2', user_id: 'user-b', is_holiday_adjustment: false },
  ];

  const badIds: unknown[] = [undefined, null, '', '   ', 'null', 'undefined'];
  for (const badId of badIds) {
    assert.deepEqual(scopeRecordsByOwner(attRecords, badId), []);
    assert.equal(calculateLifetimeOtHours(otRecords, badId as string | undefined), 0);
    assert.equal(calculatePresentDaysForMonth(normalPresentRecords, '2026-12', badId as string | undefined), 0);
    assert.equal(countCompletedHolidayAdjustments(attRecords, '2026-12', badId as string | undefined), 0);
    assert.equal(
      calculateLifetimeOtSummary({
        overtime: otRecords,
        userId: badId as string | undefined,
        hourlyOtRate: 100,
      }).totalHours,
      0
    );
  }

  // Explicit isolated test opt-in works ONLY when userId is undefined
  assert.equal(calculateLifetimeOtHours(otRecords, undefined, { allowUnscoped: true }), 8);
  assert.equal(calculatePresentDaysForMonth(normalPresentRecords, '2026-12', undefined, { allowUnscoped: true }), 2);
  assert.equal(calculatePresentDaysForMonth(attRecords, '2026-12', undefined, { allowUnscoped: true }), 0);
  assert.equal(countCompletedHolidayAdjustments(attRecords, '2026-12', undefined, { allowUnscoped: true }), 2);
  assert.equal(
    calculateLifetimeOtSummary({
      overtime: otRecords,
      allowUnscoped: true,
      hourlyOtRate: 100,
    }).totalHours,
    8
  );

  // Explicit owner scoping excludes foreign records strictly
  assert.equal(calculateLifetimeOtHours(otRecords, 'user-a'), 3);
  assert.equal(calculatePresentDaysForMonth(normalPresentRecords, '2026-12', 'user-a'), 1);
  assert.equal(calculatePresentDaysForMonth(attRecords, '2026-12', 'user-a'), 0);
  assert.equal(countCompletedHolidayAdjustments(attRecords, '2026-12', 'user-a'), 1);

  // System preset rules remain visible while foreign custom rules are strictly excluded
  const scopedRules = scopeRulesAllowingSystemPresets(
    [systemDefaultRule, ownCustomRule, foreignCustomRule],
    'user-a'
  );
  assert.deepEqual(scopedRules.map((r) => r.id), ['rule-sys-1', 'rule-own-1']);

  const unauthRules = scopeRulesAllowingSystemPresets(
    [systemDefaultRule, ownCustomRule, foreignCustomRule],
    ''
  );
  assert.deepEqual(unauthRules.map((r) => r.id), ['rule-sys-1']);
});

test('13: Demo worker records stay isolated from real users during migration and calculations', () => {
  const demoAtt: AttendanceRecord = {
    id: 'demo-att-1',
    user_id: DEMO_WORKER_ID,
    date: '2026-12-01',
    status: 'present',
    note: 'demo',
    is_holiday_adjustment: false,
  };
  const realAtt: AttendanceRecord = {
    id: 'real-att-1',
    user_id: 'real-user-123',
    date: '2026-12-02',
    status: 'present',
    note: 'real',
    is_holiday_adjustment: false,
  };

  const storage = createMemoryStorage({
    [LEGACY_STORAGE_KEY_V2]: JSON.stringify({
      user: { id: DEMO_WORKER_ID, email: 'rahima.worker@betonhisab.bd', role: 'worker' },
      attendance: [demoAtt, realAtt],
    }),
  });

  const res = executeLegacyStorageMigration(storage);
  assert.deepEqual(res.migratedKeys, [LEGACY_STORAGE_KEY_V2]);
  assert.equal(res.quarantinedRecordCount, 1);

  const demoCache = JSON.parse(storage.getItem(getUserCacheKey(DEMO_WORKER_ID))!);
  assert.deepEqual(demoCache.attendance.map((a: AttendanceRecord) => a.id), ['demo-att-1']);

  const qStore = readQuarantinedLegacyRecords(storage);
  assert.ok(qStore);
  assert.deepEqual(qStore.records.attendance.map((a) => a.id), ['real-att-1']);

  assert.equal(calculatePresentDaysForMonth([demoAtt, realAtt], '2026-12', DEMO_WORKER_ID), 1);
  assert.equal(calculatePresentDaysForMonth([demoAtt, realAtt], '2026-12', 'real-user-123'), 1);
});
