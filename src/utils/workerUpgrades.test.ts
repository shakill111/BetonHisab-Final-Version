import assert from 'node:assert/strict';
import test from 'node:test';
import {
  coalesceOfflineQueue,
  enqueueOfflineSyncOp,
  isLikelyNetworkError,
  readOfflineSyncQueue,
  recordOfflineSyncOpFailure,
  removeOfflineSyncOp,
  summarizeOfflineSyncQueue,
  type OfflineSyncOp,
} from './offlineSyncQueue';
import {
  composeDisputeSupportTicket,
  computeLoanLedgerSummary,
  computeSalaryDifference,
  computeSalaryDisputeSummary,
  type LoanLedgerEntry,
  type SalaryDisputeRecord,
} from './workerFinanceHelpers';
import { calculateRmgCareerMilestones } from './rmgMilestones';

function makeMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
}

// ---------------------------------------------------------------------------
// Offline Sync Queue tests
// ---------------------------------------------------------------------------
test('offlineSyncQueue coalesces duplicate dedupeKeys and preserves owner isolation', () => {
  const storage = makeMemoryStorage();
  enqueueOfflineSyncOp(
    {
      userId: 'user-a',
      type: 'upsert_attendance',
      dedupeKey: 'att:2026-12-10',
      payload: { date: '2026-12-10', status: 'present' },
      nowMs: 1000,
    },
    storage
  );
  enqueueOfflineSyncOp(
    {
      userId: 'user-a',
      type: 'upsert_attendance',
      dedupeKey: 'att:2026-12-10',
      payload: { date: '2026-12-10', status: 'absent' },
      nowMs: 2000,
    },
    storage
  );
  enqueueOfflineSyncOp(
    {
      userId: 'user-b',
      type: 'upsert_attendance',
      dedupeKey: 'att:2026-12-10',
      payload: { date: '2026-12-10', status: 'friday_duty' },
      nowMs: 3000,
    },
    storage
  );

  const qA = readOfflineSyncQueue('user-a', storage);
  const qB = readOfflineSyncQueue('user-b', storage);
  assert.equal(qA.length, 1);
  assert.equal(qA[0].payload.status, 'absent');
  assert.equal(qB.length, 1);
  assert.equal(qB[0].payload.status, 'friday_duty');
});

test('delete_day_log collapses pending attendance and overtime ops on same date', () => {
  const base: OfflineSyncOp[] = [
    {
      id: '1',
      userId: 'u1',
      type: 'upsert_attendance',
      dedupeKey: 'att:2026-12-12',
      payload: { date: '2026-12-12', status: 'present' },
      createdAt: 100,
      updatedAt: 100,
      retries: 0,
    },
    {
      id: '2',
      userId: 'u1',
      type: 'upsert_overtime',
      dedupeKey: 'ot:2026-12-12',
      payload: { date: '2026-12-12', hours: 3 },
      createdAt: 200,
      updatedAt: 200,
      retries: 0,
    },
    {
      id: '3',
      userId: 'u1',
      type: 'upsert_attendance',
      dedupeKey: 'att:2026-12-13',
      payload: { date: '2026-12-13', status: 'present' },
      createdAt: 250,
      updatedAt: 250,
      retries: 0,
    },
  ];
  const next = coalesceOfflineQueue(base, {
    id: '4',
    userId: 'u1',
    type: 'delete_day_log',
    dedupeKey: 'del_day:2026-12-12',
    payload: { date: '2026-12-12' },
    createdAt: 300,
    updatedAt: 300,
    retries: 0,
  });

  assert.equal(next.length, 2);
  assert.equal(next[0].type, 'upsert_attendance');
  assert.equal(next[0].payload.date, '2026-12-13');
  assert.equal(next[1].type, 'delete_day_log');
});

test('upsert_attendance after delete_day_log clears the delete for that date', () => {
  const base: OfflineSyncOp[] = [
    {
      id: '1',
      userId: 'u1',
      type: 'delete_day_log',
      dedupeKey: 'del_day:2026-12-12',
      payload: { date: '2026-12-12' },
      createdAt: 100,
      updatedAt: 100,
      retries: 0,
    },
  ];
  const next = coalesceOfflineQueue(base, {
    id: '2',
    userId: 'u1',
    type: 'upsert_attendance',
    dedupeKey: 'att:2026-12-12',
    payload: { date: '2026-12-12', status: 'present' },
    createdAt: 200,
    updatedAt: 200,
    retries: 0,
  });
  assert.equal(next.length, 1);
  assert.equal(next[0].type, 'upsert_attendance');
});

test('offlineSyncQueue tracks failures, retries, removals, and network error classification', () => {
  const storage = makeMemoryStorage();
  enqueueOfflineSyncOp(
    {
      userId: 'u1',
      type: 'upsert_payslip',
      dedupeKey: 'payslip:2026-12',
      payload: { month_year: '2026-12', net_salary: 14500 },
      nowMs: 500,
    },
    storage
  );
  const initial = readOfflineSyncQueue('u1', storage);
  recordOfflineSyncOpFailure('u1', initial[0].id, 'Failed to fetch', 800, storage);
  const afterFail = readOfflineSyncQueue('u1', storage);
  const summary = summarizeOfflineSyncQueue(afterFail);
  assert.equal(summary.pendingCount, 1);
  assert.equal(summary.failedCount, 1);
  assert.equal(afterFail[0].retries, 1);

  removeOfflineSyncOp('u1', initial[0].id, storage);
  assert.equal(readOfflineSyncQueue('u1', storage).length, 0);

  assert.equal(isLikelyNetworkError(new Error('Failed to fetch')), true);
  assert.equal(isLikelyNetworkError({ message: 'ERR_INTERNET_DISCONNECTED' }), true);
  assert.equal(isLikelyNetworkError(new Error('permission denied for table attendance')), false);
});

// ---------------------------------------------------------------------------
// Loan Ledger & Salary Dispute tests
// ---------------------------------------------------------------------------
test('computeLoanLedgerSummary calculates running balance and estimated months left', () => {
  const entries: LoanLedgerEntry[] = [
    {
      id: '1',
      user_id: 'u1',
      entry_type: 'loan_taken',
      amount: 10000,
      entry_date: '2026-09-01',
      monthly_installment: 2000,
      title: 'Medical Loan',
      created_at: '2026-09-01T00:00:00Z',
    },
    {
      id: '2',
      user_id: 'u1',
      entry_type: 'installment_paid',
      amount: 2000,
      entry_date: '2026-10-07',
      title: 'Oct Installment',
      created_at: '2026-10-07T00:00:00Z',
    },
    {
      id: '3',
      user_id: 'u1',
      entry_type: 'installment_paid',
      amount: 3000,
      entry_date: '2026-11-07',
      title: 'Nov Installment',
      created_at: '2026-11-07T00:00:00Z',
    },
  ];
  const s = computeLoanLedgerSummary(entries);
  assert.equal(s.totalTaken, 10000);
  assert.equal(s.totalRepaid, 5000);
  assert.equal(s.remainingBalance, 5000);
  assert.equal(s.repaidPercent, 50);
  assert.equal(s.estimatedMonthsLeft, 3);
});

test('salary dispute difference, summary, and bilingual ticket composer', () => {
  assert.equal(computeSalaryDifference(15000, 14250), 750);
  assert.equal(computeSalaryDifference(14000, 14500), -500);

  const records: SalaryDisputeRecord[] = [
    {
      id: 'd1',
      user_id: 'u1',
      month_year: '2026-11',
      expected_amount: 15000,
      paid_amount: 14200,
      difference_amount: 800,
      reason_category: 'ot_shortfall',
      status: 'open',
      factory_note: 'Missing 8 OT hours',
      proof_doc_title: 'Nov Paper PaySlip',
      created_at: '2026-12-08T00:00:00Z',
      updated_at: '2026-12-08T00:00:00Z',
    },
    {
      id: 'd2',
      user_id: 'u1',
      month_year: '2026-10',
      expected_amount: 14000,
      paid_amount: 13500,
      difference_amount: 500,
      reason_category: 'extra_deduction',
      status: 'resolved',
      factory_note: 'Resolved next month',
      created_at: '2026-11-08T00:00:00Z',
      updated_at: '2026-11-20T00:00:00Z',
    },
  ];
  const sum = computeSalaryDisputeSummary(records);
  assert.equal(sum.openCount, 1);
  assert.equal(sum.resolvedCount, 1);
  assert.equal(sum.openShortfall, 800);
  assert.equal(sum.totalShortfall, 1300);

  const bnTicket = composeDisputeSupportTicket(records[0], 'bn');
  assert.ok(bnTicket.subject.includes('2026-11'));
  assert.ok(bnTicket.message.includes('Nov Paper PaySlip'));

  const enTicket = composeDisputeSupportTicket(records[0], 'en');
  assert.ok(enTicket.subject.includes('Salary Mismatch'));
  assert.ok(enTicket.message.includes('Shortfall: ৳800'));
});

// ---------------------------------------------------------------------------
// RMG Career Milestones tests
// ---------------------------------------------------------------------------
test('calculateRmgCareerMilestones computes tenure, 5% increment, payday, gratuity, and Eid bonus', () => {
  const res = calculateRmgCareerMilestones({
    joinDate: '2021-06-15',
    basicWage: 10000,
    paydayDayOfMonth: 7,
    incrementRatePercent: 5,
    referenceDate: new Date(2026, 11, 20), // 2026-12-20
  });
  assert.equal(res.hasValidJoinDate, true);
  assert.equal(res.serviceYears, 5);
  assert.equal(res.serviceMonths, 6);
  assert.equal(res.nextIncrementDateIso, '2027-06-15');
  assert.equal(res.estimatedMonthlyRaiseBdt, 500);
  assert.equal(res.estimatedNewBasicBdt, 10500);
  assert.equal(res.nextPaydayDateIso, '2027-01-07');
  assert.equal(res.daysUntilPayday, 18);
  assert.equal(res.gratuityEligibleTier, '5_year');
  assert.equal(res.gratuity5yrProgressPercent, 100);
  assert.equal(res.eidBonusTier, 'full');
  assert.equal(res.estimatedEidBonusBdt, 10000);
});

test('calculateRmgCareerMilestones handles partial Eid bonus and missing join date', () => {
  const partial = calculateRmgCareerMilestones({
    joinDate: '2026-04-01',
    basicWage: 8000,
    referenceDate: new Date(2026, 11, 20),
  });
  assert.equal(partial.eidBonusTier, 'partial');
  assert.equal(partial.eidBonusPercentOfBasic, 50);
  assert.equal(partial.estimatedEidBonusBdt, 4000);

  const missing = calculateRmgCareerMilestones({
    joinDate: '',
    basicWage: 8000,
    referenceDate: new Date(2026, 11, 20),
  });
  assert.equal(missing.hasValidJoinDate, false);
  assert.equal(missing.nextPaydayDateIso, '2027-01-07');
});
