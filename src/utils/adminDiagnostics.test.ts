import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  ADMIN_SECTION_CATALOG,
  BETONHISAB_SYSTEM_SPEC,
  compareSimpleVersions,
  evaluateAdminDiagnostics,
  formatDiagnosticsReportText,
  generateFindingFixPrompt,
  generateFullAuditFixPrompt,
  generateProjectContextPrompt,
  type AdminDiagnosticsInput,
} from './adminDiagnostics.ts';

const NOW = '2026-12-27T12:00:00.000Z';

function makeHealthyInput(): AdminDiagnosticsInput {
  return {
    nowIso: NOW,
    checkedDomains: ['overview', 'database', 'settings', 'support', 'users', 'payroll', 'content', 'security'],
    health: {
      supabaseConfigured: true,
      connected: true,
      authReachable: true,
      latencyMs: 120,
      checkedAt: NOW,
      tables: [{ table: 'users', exists: true, accessible: true, rowCount: 10 }],
    },
    settings: [
      { setting_key: 'general', value: { support_email: 'support@betonhisab.bd', timezone: 'Asia/Dhaka' }, is_public: true, updated_by: null, updated_at: NOW },
      { setting_key: 'branding', value: { primary_color: '#B8FF35', admin_accent_color: '#FF303B', logo_url: '' }, is_public: true, updated_by: null, updated_at: NOW },
      { setting_key: 'registration', value: { signup_enabled: true, restriction_mode: 'open' }, is_public: true, updated_by: null, updated_at: NOW },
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
    notifications: [],
    ads: [{ id: 'a1', image_url: 'https://example.com/ad.png', target_url: 'https://example.com', placement: 'dashboard', is_active: true }],
    helplines: [{ id: 'hl1', title: 'Help', number: '109', category: 'emergency' }],
    contentItems: [],
    errorLogs: [],
    auditLogs: [],
    adminRoles: [{ user_id: 'u1', admin_role: 'super_admin', is_active: true, assigned_by: null, notes: '', created_at: NOW, updated_at: NOW }],
    swSupported: true,
    swRegisteredCount: 1,
    runtime: {
      secureContext: true,
      localStorageOk: true,
      adminRadiusTokenOk: true,
      viewportWidth: 390,
      scrollWidth: 390,
      overflowOk: true,
      metaTitle: 'BetonHisab — RMG Worker Companion',
      metaTitleOk: true,
      metaDescOk: true,
    },
  };
}

describe('ADMIN_SECTION_CATALOG 32-section parity', () => {
  it('matches every route in AdminShell.tsx NAV_GROUPS exactly (32 sections)', () => {
    const shellSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/admin/AdminShell.tsx'),
      'utf8'
    );
    const navMatch = shellSrc.match(/const NAV_GROUPS[\s\S]*?\n\];/);
    assert.ok(navMatch, 'NAV_GROUPS not found in AdminShell.tsx');
    const navRoutes = [...navMatch[0].matchAll(/to:\s*'([^']+)'/g)].map((m) => m[1]);
    const catalogRoutes = ADMIN_SECTION_CATALOG.map((s) => s.route);

    assert.equal(ADMIN_SECTION_CATALOG.length, 32);
    assert.deepEqual(catalogRoutes, navRoutes);
  });
});

describe('compareSimpleVersions', () => {
  it('compares numeric semver segments accurately', () => {
    assert.equal(compareSimpleVersions('1.2.10', '1.2.3'), 1);
    assert.equal(compareSimpleVersions('2.0', '2.0.0'), 0);
    assert.equal(compareSimpleVersions('1.9.9', '2.0.0'), -1);
    assert.equal(compareSimpleVersions('invalid', '1.0.0'), null);
  });
});

describe('evaluateAdminDiagnostics', () => {
  it('reports 32/32 healthy sections when all live checks pass cleanly', () => {
    const report = evaluateAdminDiagnostics(makeHealthyInput());
    assert.equal(report.summary.overallStatus, 'healthy');
    assert.equal(report.summary.totalSections, 32);
    assert.equal(report.summary.healthySections, 32);
    assert.equal(report.summary.issueSections, 0);
    assert.equal(report.findings.length, 0);
  });

  it('catches branding, registration.signup_enabled, timezone, work rules, and runtime overflow', () => {
    const input = makeHealthyInput();
    input.settings = [
      { setting_key: 'general', value: { support_email: '', timezone: 'UTC' }, is_public: true, updated_by: null, updated_at: NOW },
      { setting_key: 'branding', value: { primary_color: 'not-hex', admin_accent_color: '#FF303B' }, is_public: true, updated_by: null, updated_at: NOW },
      { setting_key: 'registration', value: { signup_enabled: false }, is_public: true, updated_by: null, updated_at: NOW },
      { setting_key: 'maintenance', value: { enabled: true }, is_public: true, updated_by: null, updated_at: NOW },
      { setting_key: 'overtime_defaults', value: { statutory_divisor: 0, ot_multiplier: 2 }, is_public: true, updated_by: null, updated_at: NOW },
      {
        setting_key: 'app_version_policy',
        value: { enabled: true, latest_version: '1.5.0', min_supported_version: '2.0.0', force_update: true, message_en: '', message_bn: '', update_url: 'javascript:alert(1)' },
        is_public: true,
        updated_by: null,
        updated_at: NOW,
      },
    ];
    input.runtime = {
      ...input.runtime!,
      scrollWidth: 440,
      viewportWidth: 390,
      overflowOk: false,
      adminRadiusTokenOk: false,
    };

    const report = evaluateAdminDiagnostics(input);
    const ids = report.findings.map((f) => f.id);
    assert.ok(ids.includes('settings:general-email-missing'));
    assert.ok(ids.includes('settings:general-timezone'));
    assert.ok(ids.includes('settings:branding-invalid'));
    assert.ok(ids.includes('settings:registration-closed'));
    assert.ok(ids.includes('settings:maintenance-on'));
    assert.ok(ids.includes('settings:version-inverted'));
    assert.ok(ids.includes('settings:version-url'));
    assert.ok(ids.includes('payroll:work-rules-invalid'));
    assert.ok(ids.includes('ui:horizontal-overflow'));
    assert.ok(ids.includes('ui:design-tokens-missing'));
    assert.equal(report.summary.overallStatus, 'critical');
  });

  it('catches designations grade mismatch, ads master-switch off, notification missing BN, and helpline blank number', () => {
    const input = makeHealthyInput();
    input.designations = [{ id: 'd1', designation_code: 'OP', label_en: 'Operator', label_bn: 'অপারেটর', default_grade_id: 'NO_SUCH_GRADE', employment_category: 'worker', category_en: '', category_bn: '', is_active: true }];
    input.settings!.push({ setting_key: 'ads_config', value: { enabled: false }, is_public: true, updated_by: null, updated_at: NOW });
    input.notifications = [{ id: 'n1', title: 'Notice', title_bn: '', message: 'Hello', message_bn: '', type: 'general', is_read: false, is_global: true, created_at: NOW }];
    input.helplines = [{ id: 'hl1', title: 'Help', number: '', category: 'emergency' }];

    const report = evaluateAdminDiagnostics(input);
    const ids = report.findings.map((f) => f.id);
    assert.ok(ids.includes('payroll:designations-grade-mismatch'));
    assert.ok(ids.includes('content:ads-globally-off'));
    assert.ok(ids.includes('content:notifications-missing-bn'));
    assert.ok(ids.includes('content:helplines-invalid-number'));
  });

  it('generates structured EN and BN Fix Prompts embedding BetonHisab brand & admin design tokens', () => {
    const input = makeHealthyInput();
    input.grades = input.grades!.slice(0, 1);
    const report = evaluateAdminDiagnostics(input);
    const finding = report.findings[0];

    const enPrompt = generateFindingFixPrompt(finding, 'en');
    const bnPrompt = generateFindingFixPrompt(finding, 'bn');
    assert.ok(enPrompt.includes('#39FF14'));
    assert.ok(enPrompt.includes('#E5484D'));
    assert.ok(enPrompt.includes(finding.sourceFile!));
    assert.ok(bnPrompt.includes('#0B0D0E'));
    assert.ok(bnPrompt.includes('করণীয়'));

    const fullEn = generateFullAuditFixPrompt(report, 'en');
    const ctxBn = generateProjectContextPrompt('bn');
    assert.ok(fullEn.includes('Admin A-to-Z Audit Center'));
    assert.ok(ctxBn.includes('32') || ctxBn.includes('৩২'));
    assert.ok(BETONHISAB_SYSTEM_SPEC.workerBrandColors.some((c) => c.hex === '#39FF14'));

    const textReport = formatDiagnosticsReportText(report, true);
    assert.ok(textReport.includes('সেকশন কভারেজ'));
  });
});
