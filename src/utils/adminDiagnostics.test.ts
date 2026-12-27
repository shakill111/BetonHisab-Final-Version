import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  compareSimpleVersions,
  evaluateAdminDiagnostics,
  formatDiagnosticsReportText,
  type AdminDiagnosticsInput,
} from './adminDiagnostics.ts';

const NOW = '2026-12-27T12:00:00.000Z';

function makeHealthyInput(): AdminDiagnosticsInput {
  return {
    nowIso: NOW,
    checkedDomains: ['database', 'settings', 'support', 'users', 'payroll', 'content', 'security'],
    health: {
      supabaseConfigured: true,
      connected: true,
      authReachable: true,
      latencyMs: 120,
      checkedAt: NOW,
      tables: [{ table: 'users', exists: true, accessible: true, rowCount: 10 }],
    },
    settings: [
      { setting_key: 'general', value: {}, is_public: true, updated_by: null, updated_at: NOW },
      { setting_key: 'maintenance', value: { enabled: false }, is_public: true, updated_by: null, updated_at: NOW },
      {
        setting_key: 'app_version_policy',
        value: { enabled: true, latest_version: '2.1.0', min_supported_version: '2.0.0', force_update: false, message_en: '', message_bn: '', update_url: 'https://example.com' },
        is_public: true,
        updated_by: null,
        updated_at: NOW,
      },
    ],
    featureFlags: [
      { feature_key: 'calc', label_en: 'Calculator', label_bn: 'ক্যালকুলেটর', description_en: '', description_bn: '', is_enabled: true, sort_order: 1, updated_by: null, updated_at: NOW },
    ],
    supportTickets: [],
    deletionRequests: [],
    grades: [
      { id: '1', schedule_id: 'rmg-2023', grade_code: 'G1', grade_name: 'G1', grade_name_bn: 'G1', basic_wage: 8000, house_rent: 4000, medical: 750, conveyance: 450, food: 1250, default_ot_rate: 76 },
      { id: '2', schedule_id: 'rmg-2023', grade_code: 'G2', grade_name: 'G2', grade_name_bn: 'G2', basic_wage: 7000, house_rent: 3500, medical: 750, conveyance: 450, food: 1250, default_ot_rate: 67 },
      { id: '3', schedule_id: 'rmg-2023', grade_code: 'G3', grade_name: 'G3', grade_name_bn: 'G3', basic_wage: 6700, house_rent: 3350, medical: 750, conveyance: 450, food: 1250, default_ot_rate: 64 },
      { id: '4', schedule_id: 'rmg-2023', grade_code: 'G4', grade_name: 'G4', grade_name_bn: 'G4', basic_wage: 6500, house_rent: 3250, medical: 750, conveyance: 450, food: 1250, default_ot_rate: 62 },
      { id: '5', schedule_id: 'rmg-2026', grade_code: 'G1', grade_name: 'G1', grade_name_bn: 'G1', basic_wage: 9000, house_rent: 4500, medical: 800, conveyance: 500, food: 1300, default_ot_rate: 86 },
      { id: '6', schedule_id: 'rmg-2026', grade_code: 'G2', grade_name: 'G2', grade_name_bn: 'G2', basic_wage: 8000, house_rent: 4000, medical: 800, conveyance: 500, food: 1300, default_ot_rate: 76 },
      { id: '7', schedule_id: 'rmg-2026', grade_code: 'G3', grade_name: 'G3', grade_name_bn: 'G3', basic_wage: 7500, house_rent: 3750, medical: 800, conveyance: 500, food: 1300, default_ot_rate: 72 },
      { id: '8', schedule_id: 'rmg-2026', grade_code: 'G4', grade_name: 'G4', grade_name_bn: 'G4', basic_wage: 7000, house_rent: 3500, medical: 800, conveyance: 500, food: 1300, default_ot_rate: 67 },
    ],
    holidays: [
      { id: 'h1', holiday_date: '2026-12-16', name_en: 'Victory Day', name_bn: 'বিজয় দিবস', holiday_type: 'government_holiday', is_paid: true, effective_year: 2026, source_ref: '', is_active: true },
    ],
    companies: [{ id: 'c1', name: 'Test Mill', branches: ['Gazipur'], min_wage_grade: 'G4' }],
    designations: [{ id: 'd1', designation_code: 'OP', label_en: 'Operator', label_bn: 'অপারেটর', default_grade_id: 'G3', employment_category: 'worker', category_en: 'Sewing', category_bn: 'সুইং', is_active: true }],
    ads: [{ id: 'a1', image_url: 'https://example.com/ad.png', target_url: 'https://example.com', placement: 'dashboard', is_active: true }],
    helplines: [{ id: 'hl1', title: 'Help', number: '109', category: 'emergency' }],
    contentItems: [],
    errorLogs: [],
    auditLogs: [],
    adminRoles: [{ user_id: 'u1', admin_role: 'super_admin', is_active: true, assigned_by: null, notes: '', created_at: NOW, updated_at: NOW }],
    swSupported: true,
    swRegisteredCount: 1,
  };
}

describe('compareSimpleVersions', () => {
  it('compares numeric semver segments accurately', () => {
    assert.equal(compareSimpleVersions('1.2.10', '1.2.3'), 1);
    assert.equal(compareSimpleVersions('2.0', '2.0.0'), 0);
    assert.equal(compareSimpleVersions('1.9.9', '2.0.0'), -1);
    assert.equal(compareSimpleVersions('invalid', '1.0.0'), null);
  });
});

describe('evaluateAdminDiagnostics', () => {
  it('reports healthy when all live checks pass cleanly', () => {
    const report = evaluateAdminDiagnostics(makeHealthyInput());
    assert.equal(report.summary.overallStatus, 'healthy');
    assert.equal(report.summary.critical, 0);
    assert.equal(report.summary.warning, 0);
    assert.equal(report.findings.length, 0);
  });

  it('flags maintenance mode, inverted version policy, and invalid force update URL', () => {
    const input = makeHealthyInput();
    input.settings = [
      { setting_key: 'general', value: {}, is_public: true, updated_by: null, updated_at: NOW },
      { setting_key: 'maintenance', value: { enabled: true }, is_public: true, updated_by: null, updated_at: NOW },
      {
        setting_key: 'app_version_policy',
        value: { enabled: true, latest_version: '1.5.0', min_supported_version: '2.0.0', force_update: true, message_en: '', message_bn: '', update_url: 'javascript:alert(1)' },
        is_public: true,
        updated_by: null,
        updated_at: NOW,
      },
    ];
    const report = evaluateAdminDiagnostics(input);
    const ids = report.findings.map((f) => f.id);
    assert.ok(ids.includes('settings:maintenance-on'));
    assert.ok(ids.includes('settings:version-inverted'));
    assert.ok(ids.includes('settings:version-url'));
    assert.equal(report.summary.overallStatus, 'critical');
  });

  it('flags SLA breached tickets, unassigned urgent tickets, and overdue deletion requests', () => {
    const input = makeHealthyInput();
    input.supportTickets = [
      {
        id: 't1',
        user_id: 'u1',
        public_id: 'BH1',
        user_email: 'a@b.com',
        category: 'bug_report',
        subject: 'Crash',
        message: 'App crashed',
        status: 'new',
        priority: 'urgent',
        admin_response: '',
        resolved_by: null,
        resolved_at: null,
        assigned_to: null,
        first_responded_at: null,
        sla_target_hours: 12,
        created_at: '2026-12-25T00:00:00.000Z',
        updated_at: '2026-12-25T00:00:00.000Z',
      },
    ];
    input.deletionRequests = [
      {
        id: 'dr1',
        user_id: 'u2',
        public_id: 'BH2',
        user_email: 'c@d.com',
        reason: 'Done',
        status: 'pending',
        created_at: '2026-12-10T00:00:00.000Z',
        updated_at: '2026-12-10T00:00:00.000Z',
      },
    ];
    const report = evaluateAdminDiagnostics(input);
    const ids = report.findings.map((f) => f.id);
    assert.ok(ids.includes('support:sla-breached'));
    assert.ok(ids.includes('support:unassigned-urgent'));
    assert.ok(ids.includes('support:open-bugs'));
    assert.ok(ids.includes('users:deletions-overdue'));
  });

  it('flags payroll grade errors, broken ads, recent fatal logs, audit anomalies, and missing super admin', () => {
    const input = makeHealthyInput();
    input.grades = input.grades!.slice(0, 2);
    input.grades[0] = { ...input.grades[0], basic_wage: 0 };
    input.holidays = [];
    input.ads = [{ id: 'a2', image_url: '', target_url: 'http://example.com', placement: 'dashboard', is_active: true }];
    input.helplines = [];
    input.errorLogs = [{ id: 'e1', user_id: null, level: 'fatal', source: 'react', message: 'Boom', route: '/salary', app_version: '1.0.0', created_at: '2026-12-27T10:00:00.000Z' }];
    input.auditLogs = [{ id: 'au1', admin_id: 'u1', admin_email: 'a@b.com', admin_role: 'admin', action: 'x', target_table: 't', target_id: '1', previous_value: null, new_value: null, reason: '', result: 'denied', metadata: {}, created_at: '2026-12-26T10:00:00.000Z' }];
    input.adminRoles = [];

    const report = evaluateAdminDiagnostics(input);
    const ids = report.findings.map((f) => f.id);
    assert.ok(ids.includes('payroll:grades-incomplete'));
    assert.ok(ids.includes('payroll:grades-invalid-wage'));
    assert.ok(ids.includes('payroll:holidays-empty'));
    assert.ok(ids.includes('content:broken-ads'));
    assert.ok(ids.includes('content:helplines-empty'));
    assert.ok(ids.includes('security:fatal-errors-24h'));
    assert.ok(ids.includes('security:audit-anomalies-7d'));
    assert.ok(ids.includes('security:no-super-admin'));
    assert.equal(report.findings[0].severity, 'critical');
  });

  it('surfaces probe failures honestly and formats bilingual report text', () => {
    const input = makeHealthyInput();
    input.probeFailures = [
      { domain: 'support', labelBn: 'সাপোর্ট টিকেট', labelEn: 'Support Tickets', message: 'Network timeout', route: '/admin/support' },
    ];
    const report = evaluateAdminDiagnostics(input);
    assert.equal(report.summary.warning, 1);
    const bnText = formatDiagnosticsReportText(report, true);
    const enText = formatDiagnosticsReportText(report, false);
    assert.ok(bnText.includes('সাপোর্ট টিকেট'));
    assert.ok(bnText.includes('Network timeout'));
    assert.ok(enText.includes('Support Tickets'));
  });
});
