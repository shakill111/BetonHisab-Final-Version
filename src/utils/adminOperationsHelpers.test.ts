import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAdminUsersCsv,
  compareSemver,
  computeAdCtr,
  computeSupportSlaSummary,
  computeTicketSlaStatus,
  evaluateAppVersionPolicy,
  filterBulkEligibleUserIds,
  formatNotificationTargetLabel,
  matchesNotificationTarget,
  normalizeAppVersionPolicy,
  summarizeAdAnalytics,
} from './adminOperationsHelpers';
import type { AdminUserSummary, SupportTicket } from '../types/admin';

test('compareSemver compares standard and prefixed versions safely', () => {
  assert.equal(compareSemver('1.0.0', '1.0.0'), 0);
  assert.equal(compareSemver('1.0.0', '1.0.1'), -1);
  assert.equal(compareSemver('v2.1.0', '1.9.9'), 1);
  assert.equal(compareSemver('1.10.0', '1.2.0'), 1);
  assert.equal(compareSemver('invalid', '1.0.0'), null);
});

test('evaluateAppVersionPolicy blocks only below min_supported when force_update is enabled and exempts admin/login routes', () => {
  const policy = normalizeAppVersionPolicy({
    enabled: true,
    latest_version: '1.3.0',
    min_supported_version: '1.2.0',
    force_update: true,
  });

  assert.equal(evaluateAppVersionPolicy({ currentVersion: '1.1.9', policy, pathname: '/' }), 'force_update');
  assert.equal(evaluateAppVersionPolicy({ currentVersion: '1.2.0', policy, pathname: '/' }), 'optional_update');
  assert.equal(evaluateAppVersionPolicy({ currentVersion: '1.3.0', policy, pathname: '/' }), 'ok');
  assert.equal(evaluateAppVersionPolicy({ currentVersion: '1.0.0', policy, pathname: '/admin/settings' }), 'ok');
  assert.equal(evaluateAppVersionPolicy({ currentVersion: '1.0.0', policy, pathname: '/login' }), 'ok');
  assert.equal(
    evaluateAppVersionPolicy({ currentVersion: '1.0.0', policy: { ...policy, enabled: false }, pathname: '/' }),
    'ok'
  );
});

test('computeAdCtr and summarizeAdAnalytics calculate accurate CTR and totals', () => {
  assert.equal(computeAdCtr(0, 5), 0);
  assert.equal(computeAdCtr(200, 10), 5);
  assert.equal(computeAdCtr(300, 1), 0.33);

  const summary = summarizeAdAnalytics([
    { ad_id: 'a1', impressions: 100, clicks: 4, ctr: 0 },
    { ad_id: 'a2', impressions: 300, clicks: 12, ctr: 0 },
  ]);
  assert.equal(summary.totals.impressions, 400);
  assert.equal(summary.totals.clicks, 16);
  assert.equal(summary.totals.ctr, 4);
  assert.equal(summary.byAdMap.a1.ctr, 4);
  assert.equal(summary.byAdMap.a2.ctr, 4);
});

test('computeTicketSlaStatus and computeSupportSlaSummary accurately identify met, at_risk, and breached tickets', () => {
  const baseMs = Date.parse('2026-12-26T12:00:00.000Z');
  const makeTicket = (overrides: Partial<SupportTicket>): SupportTicket => ({
    id: 't1',
    user_id: 'u1',
    public_id: '123456789',
    user_email: 'worker@example.com',
    category: 'support',
    subject: 'Test',
    message: 'Help',
    status: 'open',
    priority: 'normal',
    admin_response: '',
    resolved_by: null,
    resolved_at: null,
    created_at: '2026-12-26T00:00:00.000Z',
    updated_at: '2026-12-26T00:00:00.000Z',
    sla_target_hours: 24,
    ...overrides,
  });

  // 12h elapsed on 24h SLA => on_track
  assert.equal(computeTicketSlaStatus(makeTicket({}), baseMs).state, 'on_track');
  // 20h elapsed on 24h SLA => at_risk (>= 75%)
  assert.equal(
    computeTicketSlaStatus(makeTicket({ created_at: '2026-12-25T16:00:00.000Z' }), baseMs).state,
    'at_risk'
  );
  // 30h elapsed on 24h SLA => breached
  assert.equal(
    computeTicketSlaStatus(makeTicket({ created_at: '2026-12-25T06:00:00.000Z' }), baseMs).state,
    'breached'
  );
  // Responded in 2h => met
  assert.equal(
    computeTicketSlaStatus(makeTicket({ first_responded_at: '2026-12-26T02:00:00.000Z' }), baseMs).state,
    'met'
  );

  const summary = computeSupportSlaSummary(
    [
      makeTicket({ id: '1', first_responded_at: '2026-12-26T02:00:00.000Z', assigned_to: 'adm1' }),
      makeTicket({ id: '2', created_at: '2026-12-25T06:00:00.000Z', assigned_to: null }),
      makeTicket({ id: '3', created_at: '2026-12-25T16:00:00.000Z', assigned_to: null }),
      makeTicket({ id: '4', first_responded_at: '2026-12-26T06:00:00.000Z', status: 'resolved', assigned_to: 'adm1' }),
    ],
    baseMs
  );
  assert.equal(summary.respondedCount, 2);
  assert.equal(summary.avgFirstResponseHours, 4);
  assert.equal(summary.breachedOpenCount, 1);
  assert.equal(summary.atRiskOpenCount, 1);
  assert.equal(summary.unassignedOpenCount, 2);
});

test('matchesNotificationTarget filters global, user, company, grade, and area notifications accurately', () => {
  const worker = {
    userId: 'u-1',
    companyId: 'c-10',
    companyName: 'Apex Knitwear Ltd',
    gradeCode: 'grade-4',
    branch: 'Gazipur Unit 2',
    address: 'Konabari, Gazipur',
  };

  assert.equal(matchesNotificationTarget({ target_scope: 'global', is_global: true }, worker), true);
  assert.equal(matchesNotificationTarget({ target_scope: 'user', user_id: 'u-1', is_global: false }, worker), true);
  assert.equal(matchesNotificationTarget({ target_scope: 'user', user_id: 'u-2', is_global: false }, worker), false);
  assert.equal(
    matchesNotificationTarget({ target_scope: 'company', is_global: true, target_filter: { company_id: 'c-10' } }, worker),
    true
  );
  assert.equal(
    matchesNotificationTarget({ target_scope: 'company', is_global: true, target_filter: { company_name: 'apex' } }, worker),
    true
  );
  assert.equal(
    matchesNotificationTarget({ target_scope: 'company', is_global: true, target_filter: { company_id: 'c-99' } }, worker),
    false
  );
  assert.equal(
    matchesNotificationTarget({ target_scope: 'grade', is_global: true, target_filter: { grade_code: 'GRADE-4' } }, worker),
    true
  );
  assert.equal(
    matchesNotificationTarget({ target_scope: 'area', is_global: true, target_filter: { area: 'konabari' } }, worker),
    true
  );
  assert.equal(
    matchesNotificationTarget({ target_scope: 'area', is_global: true, target_filter: { area: 'narayanganj' } }, worker),
    false
  );
  assert.equal(
    formatNotificationTargetLabel('area', { area: 'Gazipur' }, true),
    'এলাকা: Gazipur'
  );
});

test('filterBulkEligibleUserIds skips super_admin and self while deduplicating', () => {
  const users = [
    { id: 'me', admin_role: 'admin' as const },
    { id: 'sa', admin_role: 'super_admin' as const },
    { id: 'w1', admin_role: null },
    { id: 'w2', admin_role: null },
  ];
  const res = filterBulkEligibleUserIds(users, ['me', 'sa', 'w1', 'w1', 'w2'], 'me');
  assert.deepEqual(res.eligibleIds, ['w1', 'w2']);
  assert.equal(res.skippedProtectedCount, 2);
});

test('buildAdminUsersCsv neutralizes spreadsheet formula prefixes', () => {
  const sample: AdminUserSummary[] = [
    {
      id: 'u1',
      email: 'worker@example.com',
      public_id: '100200300',
      role: 'worker',
      admin_role: null,
      language_pref: 'bn',
      is_banned: false,
      created_at: '2026-12-01T00:00:00.000Z',
      updated_at: '2026-12-01T00:00:00.000Z',
      full_name: '=CMD|calc!A0',
      branch: '+Gazipur',
      designation: '@Operator',
      profile_completed: true,
    },
  ];
  const csv = buildAdminUsersCsv(sample);
  assert.ok(csv.includes('"\'=CMD|calc!A0"'));
  assert.ok(csv.includes('"\'+Gazipur"'));
  assert.ok(csv.includes('"\'@Operator"'));
});
