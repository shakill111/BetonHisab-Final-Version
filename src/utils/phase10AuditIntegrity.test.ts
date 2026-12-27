import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  buildAccountBackupPayload,
  isValidPublicUserId,
  parseAndNormalizeBackupPayload,
} from './accountSecurityHelpers';
import {
  DEMO_WORKER_ID,
  buildCleanSignedOutState,
  buildDemoSessionState,
  createDefaultPersistedState,
  sanitizeAndMigrateLegacyState,
} from './authSessionHelpers';
import type {
  Company,
  FestivalCompensationInputRecord,
  HolidayEvent,
  LeaveBalanceAdjustment,
  LeaveCategoryRule,
  LeavePolicySettings,
  PaySlip,
  WorkerProfile,
} from '../types/rmg';

function readMigration(name: string): string {
  return fs.readFileSync(path.join('supabase/migrations', name), 'utf8');
}

function stripSqlComments(sql: string): string {
  return sql
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');
}

interface ParsedPolicy {
  table: string;
  name: string;
  command: string;
  roles: string[];
  usingExpr: string;
  withCheckExpr: string;
  sourceFile: string;
}

function readBalancedParens(str: string, openIdx: number): { expr: string; end: number } | null {
  let depth = 0;
  let inSingle = false;
  for (let i = openIdx; i < str.length; i++) {
    const ch = str[i];
    if (inSingle) {
      if (ch === "'" && str[i + 1] === "'") {
        i++;
        continue;
      }
      if (ch === "'") inSingle = false;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      continue;
    }
    if (ch === '(') depth++;
    else if (ch === ')') {
      depth--;
      if (depth === 0) return { expr: str.slice(openIdx + 1, i), end: i + 1 };
    }
  }
  return null;
}

function replaySqlPolicies(): {
  activePolicies: Map<string, ParsedPolicy>;
  migrationFiles: string[];
  combinedExecutableSql: string;
} {
  const migrationFiles = fs
    .readdirSync('supabase/migrations')
    .filter((f) => f.endsWith('.sql'))
    .sort();
  const activePolicies = new Map<string, ParsedPolicy>();
  const executableChunks: string[] = [];

  for (const file of migrationFiles) {
    const clean = stripSqlComments(readMigration(file));
    executableChunks.push(clean);

    // Unwrap dynamic SQL strings inside DO $$ blocks (execute '...') in order
    const unwrapped = clean.replace(/execute\s+'((?:[^']|'')*)'/gi, (_m, inner: string) =>
      inner.replace(/''/g, "'")
    );

    const statements = unwrapped.split(';');
    for (const raw of statements) {
      // Handle leading PL/pgSQL keywords like `if ... then drop policy ...`
      const dropMatch = raw.match(
        /drop\s+policy\s+(?:if\s+exists\s+)?"([^"]+)"\s+on\s+([a-z0-9_."]+)/i
      );
      if (dropMatch && !/create\s+policy/i.test(raw)) {
        const table = dropMatch[2].replace(/"/g, '').toLowerCase();
        activePolicies.delete(`${table}::${dropMatch[1]}`);
        continue;
      }

      const createMatch = raw.match(
        /create\s+policy\s+"([^"]+)"\s+on\s+([a-z0-9_."]+)\s+for\s+(select|insert|update|delete|all)\b/i
      );
      if (createMatch) {
        let rest = raw.slice((createMatch.index ?? 0) + createMatch[0].length);
        let roles = ['public'];
        const roleMatch = rest.match(
          /^\s+to\s+([a-z0-9_,\s]+?)(?=\s+using\b|\s+with\s+check\b|$)/i
        );
        if (roleMatch) {
          roles = roleMatch[1]
            .split(',')
            .map((r) => r.trim().toLowerCase())
            .filter(Boolean);
          rest = rest.slice(roleMatch[0].length);
        }

        let usingExpr = '';
        const usingMatch = rest.match(/^\s+using\s*\(/i);
        if (usingMatch) {
          const balanced = readBalancedParens(rest, usingMatch[0].length - 1);
          if (balanced) {
            usingExpr = balanced.expr.trim();
            rest = rest.slice(balanced.end);
          }
        }

        let withCheckExpr = '';
        const withCheckMatch = rest.match(/^\s+with\s+check\s*\(/i);
        if (withCheckMatch) {
          const balanced = readBalancedParens(rest, withCheckMatch[0].length - 1);
          if (balanced) {
            withCheckExpr = balanced.expr.trim();
          }
        }

        const table = createMatch[2].replace(/"/g, '').toLowerCase();
        const name = createMatch[1];
        activePolicies.set(`${table}::${name}`, {
          table,
          name,
          command: createMatch[3].toUpperCase(),
          roles,
          usingExpr,
          withCheckExpr,
          sourceFile: file,
        });
      }
    }
  }

  return {
    activePolicies,
    migrationFiles,
    combinedExecutableSql: executableChunks.join('\n'),
  };
}

function makeSampleProfile(userId: string): WorkerProfile {
  return {
    id: userId,
    full_name: 'Test Worker',
    company_id: 'starter-co-1',
    branch: 'Unit 1',
    worker_id: 'W-101',
    join_date: '2024-01-01',
    wage_schedule_id: 'rmg-2023',
    employment_category: 'worker',
    grade_id: 'g4',
    designation: 'Operator',
    base_salary: 15000,
    custom_ot_rate: null,
    dearness_allowance: 0,
    snack_bill_rate: 40,
    night_bill_rate: 100,
    attendance_bonus: 500,
    target_bonus: 0,
    festival_bonus: 0,
  };
}

test('Phase 10 (1): Every table queried by the client exists in supabase/migrations with RLS enabled', () => {
  const migrationFiles = fs
    .readdirSync('supabase/migrations')
    .filter((f) => f.endsWith('.sql'))
    .sort();
  assert.ok(migrationFiles.length >= 13, 'Expected at least 13 SQL migrations including 014');

  const combinedSql = migrationFiles.map((f) => readMigration(f)).join('\n');
  const appCtx = fs.readFileSync('src/context/AppContext.tsx', 'utf8');

  // Extract all table names referenced via .from('...')
  const tableSet = new Set<string>();
  const re = /\.from\(['"]([a-z0-9_]+)['"]\)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(appCtx)) !== null) {
    tableSet.add(match[1]);
  }
  assert.ok(tableSet.size >= 17, `Expected >= 17 referenced tables, got ${tableSet.size}`);

  for (const table of tableSet) {
    assert.ok(
      new RegExp(`create table if not exists public\\.${table}\\b`, 'i').test(combinedSql),
      `Missing table definition for public.${table}`
    );
    assert.ok(
      new RegExp(`alter table public\\.${table} enable row level security`, 'i').test(combinedSql),
      `Missing ENABLE ROW LEVEL SECURITY for public.${table}`
    );
  }
});

test('Phase 10 (2): Migrations 012 and 013 preserve legacy rows and distinguish unknown vs explicit zero', () => {
  const m12 = readMigration('20261220_012_phase481_festival_compensation_inputs.sql');
  const m13 = readMigration('20261220_013_phase482_festival_comp_explicit_confirmations.sql');

  // Migration 012: strict owner-only RLS, revoked from public & anon, no admin bypass
  assert.ok(/revoke all on table public\.festival_compensation_inputs from public, anon/i.test(m12));
  assert.ok(/grant select, insert, update, delete on table public\.festival_compensation_inputs to authenticated/i.test(m12));
  assert.equal(/is_admin\(\)/i.test(m12), false, 'Personal wage attestation records must not allow is_admin() bypass');
  assert.ok(/unique \(user_id, festival_date\)/i.test(m12));
  assert.ok(/on delete cascade/i.test(m12));

  // Migration 013: defaults to 'unknown' and uses NOT VALID so Migration 012 rows remain intact
  assert.ok(/da_status text not null default 'unknown'/i.test(m13));
  assert.ok(/adhoc_status text not null default 'unknown'/i.test(m13));
  assert.ok(/food_grain_status text not null default 'unknown'/i.test(m13));
  const notValidCount = (m13.match(/\bnot valid;/gi) ?? []).length;
  assert.equal(notValidCount, 4, 'All 4 Migration 013 check constraints must be NOT VALID');
  assert.equal(/\bupdate\s+public\.festival_compensation_inputs\b/i.test(m13), false);
});

test('Phase 10 (3): Migration 014 is purely additive and eliminates anon evaluation of revoked is_admin()', () => {
  const m14 = readMigration('20261221_014_phase10_rls_anon_is_admin_fix.sql');

  // Zero destructive operations in executable SQL (ignore comment lines)
  const executableSql = stripSqlComments(m14);
  assert.equal(/\bdrop\s+table\b/i.test(executableSql), false);
  assert.equal(/\btruncate\b/i.test(executableSql), false);
  assert.equal(/\bdelete\s+from\b/i.test(executableSql), false);

  // Separates anon read from authenticated policies that call public.is_admin()
  assert.ok(/create policy "Anon reads public starter companies"[\s\S]*?to anon[\s\S]*?using \(created_by is null\)/i.test(m14));
  assert.ok(/create policy "Authenticated reads public or own companies"[\s\S]*?to authenticated[\s\S]*?public\.is_admin\(\)/i.test(m14));
  assert.ok(/create policy "Anon reads active ads"[\s\S]*?to anon[\s\S]*?using \(is_active = true\)/i.test(m14));
  assert.ok(/create policy "Authenticated reads active ads or admins read all"[\s\S]*?to authenticated[\s\S]*?public\.is_admin\(\)/i.test(m14));
  assert.ok(/create policy "Admins insert ads images"[\s\S]*?on storage\.objects for insert[\s\S]*?to authenticated/i.test(m14));
  assert.ok(/create policy "Admins update ads images"[\s\S]*?on storage\.objects for update[\s\S]*?to authenticated/i.test(m14));
  assert.ok(/create policy "Admins delete ads images"[\s\S]*?on storage\.objects for delete[\s\S]*?to authenticated/i.test(m14));

  // Additive NOT VALID format check on pay_slips.month_year
  assert.ok(/pay_slips_month_year_format_check/i.test(m14));
  assert.ok(/not valid;/i.test(m14));
});

test('Phase 10 (4): AppContext enforces session/epoch guards on async mutations and direct account switches', () => {
  const appCtx = fs.readFileSync('src/context/AppContext.tsx', 'utf8');

  assert.ok(appCtx.includes('const isSessionEpochActive = useCallback('));

  // Count how many guarded local commit sites exist across mutations
  const guardCalls = appCtx.match(/isSessionEpochActive\(userId, startEpoch\)/g) ?? [];
  assert.ok(
    guardCalls.length >= 16,
    `Expected >= 16 isSessionEpochActive(userId, startEpoch) guards, found ${guardCalls.length}`
  );

  // Confirm direct Account A->B switch and quick-demo switch bump hydrationEpochRef
  const epochBumps = appCtx.match(/hydrationEpochRef\.current \+= 1;/g) ?? [];
  assert.ok(epochBumps.length >= 3, `Expected >= 3 hydrationEpochRef bumps (signIn, demo, signOut), got ${epochBumps.length}`);

  // Behavioral simulation: Account A async mutation completing after Account B switch must NOT mutate B's state
  let activeUser = 'user-a';
  let epoch = 1;
  const isActive = (expectedUser: string, expectedEpoch: number) =>
    epoch === expectedEpoch && activeUser === expectedUser;

  let payslips: Array<{ user_id: string; month_year: string; net: number }> = [
    { user_id: 'user-a', month_year: '2026-12', net: 15000 },
  ];

  // User A initiates async save
  const reqUser = activeUser;
  const reqEpoch = epoch;
  // User switches to Account B before A's write resolves
  activeUser = 'user-b';
  epoch += 1;
  payslips = [{ user_id: 'user-b', month_year: '2026-12', net: 21000 }];

  // User A's cloud write finishes late and attempts local commit
  if (isActive(reqUser, reqEpoch)) {
    payslips = [{ user_id: reqUser, month_year: '2026-12', net: 99999 }];
  }

  assert.deepEqual(payslips, [{ user_id: 'user-b', month_year: '2026-12', net: 21000 }]);
});

test('Phase 10 (5): Deployment config, env template, and source tree contain no leaked secrets or unsafe sinks', () => {
  const vercel = JSON.parse(fs.readFileSync('vercel.json', 'utf8')) as {
    rewrites?: Array<{ source: string; destination: string }>;
  };
  assert.ok(vercel.rewrites?.some((r) => r.destination === '/index.html'));

  const envExample = fs.readFileSync('.env.example', 'utf8');
  for (const line of envExample.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    assert.ok(eq > 0, `Invalid .env.example line: ${trimmed}`);
    assert.equal(trimmed.slice(eq + 1), '', `.env.example must not contain secret values: ${trimmed}`);
  }

  const capConfig = fs.readFileSync('capacitor.config.ts', 'utf8');
  assert.ok(capConfig.includes("androidScheme: 'https'"));

  // Check src/ (excluding tests) for forbidden secret references & unsafe DOM sinks
  const walk = (dir: string): string[] => {
    const out: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walk(full));
      else if (/\.(ts|tsx|js|jsx)$/.test(entry.name) && !entry.name.endsWith('.test.ts')) {
        out.push(full);
      }
    }
    return out;
  };
  const forbidden =
    /service_role|SUPABASE_SERVICE|GEMINI_API_KEY|dangerouslySetInnerHTML|\binnerHTML\b|\bouterHTML\b|document\.write|\beval\(|new Function\(/;
  for (const file of walk('src')) {
    const text = fs.readFileSync(file, 'utf8');
    assert.equal(forbidden.test(text), false, `Forbidden pattern found in ${file}`);
  }
});

test('Phase 10 (6): Full SQL migration replay produces 125 clean policies across 35 tables with zero anon is_admin() exposure', () => {
  const { activePolicies, migrationFiles, combinedExecutableSql } = replaySqlPolicies();
  assert.equal(
    migrationFiles.length,
    22,
    'Expected exact 22 migrations (001-005, 007-023 including worker upgrades, signup language, admin RLS hardening, admin operations upgrade, and read-only migration inspector RPC)'
  );
  assert.equal(activePolicies.size, 125, `Expected 125 final active RLS policies, got ${activePolicies.size}`);

  const tables = new Set<string>();
  for (const policy of activePolicies.values()) {
    tables.add(policy.table);
    const expr = `${policy.usingExpr} ${policy.withCheckExpr}`;
    const callsIsAdmin = /\b(?:is_admin|has_admin_role|is_super_admin)\s*\(/i.test(expr);
    const appliesToAnonOrPublic = policy.roles.includes('anon') || policy.roles.includes('public');

    // Never allow anon/public policies to call revoked admin helper functions
    if (callsIsAdmin) {
      assert.equal(
        appliesToAnonOrPublic,
        false,
        `Policy "${policy.name}" on ${policy.table} calls admin helper without restricting TO authenticated (roles=${policy.roles.join(',')})`
      );
      assert.ok(
        policy.roles.every((r) => r === 'authenticated' || r === 'service_role'),
        `Policy "${policy.name}" on ${policy.table} has unexpected roles: ${policy.roles.join(',')}`
      );
    }

    // Never allow anon/public to write
    if (appliesToAnonOrPublic) {
      assert.equal(
        policy.command,
        'SELECT',
        `Anon/public policy "${policy.name}" on ${policy.table} must be read-only SELECT, got ${policy.command}`
      );
    }

    // Every UPDATE policy must include WITH CHECK ownership protection
    if (policy.command === 'UPDATE') {
      assert.ok(
        policy.withCheckExpr.length > 0,
        `UPDATE policy "${policy.name}" on ${policy.table} is missing WITH CHECK clause`
      );
    }
  }

  const expectedTables = [
    'public.users',
    'public.profiles',
    'public.worker_preferences',
    'public.companies',
    'public.grades',
    'public.attendance',
    'public.overtime',
    'public.pay_slips',
    'public.leaves',
    'public.notifications',
    'public.helplines',
    'public.ads',
    'public.holiday_events',
    'public.leave_category_rules',
    'public.leave_balance_adjustments',
    'public.leave_policy_settings',
    'public.festival_compensation_inputs',
    'public.workplace_settings_versions',
    'public.admin_roles',
    'public.admin_audit_logs',
    'public.app_settings',
    'public.app_feature_flags',
    'public.content_items',
    'public.support_tickets',
    'public.support_ticket_notes',
    'public.admin_user_notes',
    'public.platform_holidays',
    'public.platform_designations',
    'public.system_error_logs',
    'public.worker_loan_ledger',
    'public.salary_disputes',
    'public.push_subscriptions',
    'public.account_deletion_requests',
    'public.ad_events',
    'storage.objects',
  ];
  assert.equal(tables.size, expectedTables.length, `Expected ${expectedTables.length} tables with policies, got ${tables.size}`);
  for (const t of expectedTables) {
    assert.ok(tables.has(t), `Missing final active RLS policies for ${t}`);
  }

  // Conflicting legacy policies must be gone after Migration 014
  assert.equal(activePolicies.has('public.companies::Anyone reads public or own companies'), false);
  assert.equal(activePolicies.has('public.ads::Public read active ads'), false);
  assert.equal(activePolicies.has('storage.objects::Admins upload or delete ads images'), false);

  // Strict owner-only enforcement for festival_compensation_inputs
  const festPolicies = [...activePolicies.values()].filter(
    (p) => p.table === 'public.festival_compensation_inputs'
  );
  assert.equal(festPolicies.length, 4, 'Expected 4 owner-only policies on festival_compensation_inputs');

  // Strict owner-only enforcement for workplace_settings_versions (Migration 017)
  const wpsvPolicies = [...activePolicies.values()].filter(
    (p) => p.table === 'public.workplace_settings_versions'
  );
  assert.equal(wpsvPolicies.length, 4, 'Expected 4 owner-only policies on workplace_settings_versions');
  for (const p of wpsvPolicies) {
    assert.deepEqual(p.roles, ['authenticated'], `Policy "${p.name}" must be scoped strictly TO authenticated`);
  }
  for (const fp of festPolicies) {
    assert.deepEqual(fp.roles, ['authenticated']);
    assert.equal(/\bis_admin\s*\(/i.test(`${fp.usingExpr} ${fp.withCheckExpr}`), false);
    assert.ok(/auth\.uid\(\)\s*=\s*user_id/i.test(`${fp.usingExpr} ${fp.withCheckExpr}`));
  }

  // Admin audit logs must remain strictly append-only (no UPDATE/DELETE policies)
  const auditPolicies = [...activePolicies.values()].filter(
    (p) => p.table === 'public.admin_audit_logs'
  );
  assert.equal(auditPolicies.length, 2, 'Expected 2 policies (SELECT + INSERT) on admin_audit_logs');
  for (const ap of auditPolicies) {
    assert.ok(ap.command === 'SELECT' || ap.command === 'INSERT', `Unexpected mutable policy ${ap.command} on admin_audit_logs`);
    assert.deepEqual(ap.roles, ['authenticated']);
  }

  // Migration 021: account_deletion_requests & support-attachments admin RLS enforcement
  const delReqPolicies = [...activePolicies.values()].filter(
    (p) => p.table === 'public.account_deletion_requests'
  );
  assert.equal(delReqPolicies.length, 4, 'Expected 4 policies (owner insert/select + admin select/update) on account_deletion_requests');
  assert.ok(activePolicies.has('public.account_deletion_requests::account_deletion_requests_admin_select'));
  assert.ok(activePolicies.has('public.account_deletion_requests::account_deletion_requests_admin_update'));
  assert.ok(activePolicies.has('storage.objects::support_attachments_admin_read'));
  for (const dp of delReqPolicies) {
    assert.deepEqual(dp.roles, ['authenticated']);
  }

  // Migration 022: ad_events authenticated insert + admin read RLS enforcement
  const adEventPolicies = [...activePolicies.values()].filter(
    (p) => p.table === 'public.ad_events'
  );
  assert.equal(adEventPolicies.length, 2, 'Expected 2 policies (insert own + admin select) on ad_events');
  assert.ok(activePolicies.has('public.ad_events::Authenticated inserts own ad event'));
  assert.ok(activePolicies.has('public.ad_events::Admins read ad events'));
  for (const aep of adEventPolicies) {
    assert.deepEqual(aep.roles, ['authenticated']);
  }

  // Migration 022: app_settings CHECK constraint must allow 'app_version_policy' before seeding
  const m22 = stripSqlComments(readMigration('20261226_022_admin_operations_upgrade.sql'));
  const constraintIdx = m22.search(/add\s+constraint\s+app_settings_setting_key_check[\s\S]*?'app_version_policy'/i);
  const seedIdx = m22.search(/insert\s+into\s+public\.app_settings[\s\S]*?'app_version_policy'/i);
  assert.ok(constraintIdx !== -1, 'Migration 022 must recreate app_settings_setting_key_check including app_version_policy');
  assert.ok(seedIdx !== -1, 'Migration 022 must seed app_version_policy');
  assert.ok(constraintIdx < seedIdx, 'app_settings_setting_key_check must be updated BEFORE inserting app_version_policy');
  assert.ok(
    /coalesce\(nullif\(trim\(branch\),\s*''\),\s*nullif\(trim\(address\),\s*''\),\s*'unspecified'\)/i.test(m22),
    'Migration 022 area_breakdown must fall back from branch to address'
  );

  // All SECURITY DEFINER functions must lock search_path = public
  for (const fnName of [
    'handle_new_auth_user',
    'is_admin',
    'has_admin_role',
    'is_super_admin',
    'get_my_admin_context',
    'admin_get_platform_stats',
    'admin_set_user_status',
    'prevent_user_privilege_escalation',
    'record_ad_event',
    'admin_get_ad_analytics',
    'admin_get_analytics_summary',
    'handle_support_ticket_first_response',
  ]) {
    const fnRe = new RegExp(
      `create\\s+or\\s+replace\\s+function\\s+public\\.${fnName}\\b[\\s\\S]*?security\\s+definer[\\s\\S]*?set\\s+search_path\\s*=\\s*public`,
      'i'
    );
    assert.ok(fnRe.test(combinedExecutableSql), `SECURITY DEFINER function public.${fnName} must set search_path = public`);
  }

  // Migrations 010-015 and 018 must contain zero destructive DDL/DML
  for (const file of migrationFiles.filter((f) => /_01[0-58]_/.test(f))) {
    const exec = stripSqlComments(readMigration(file));
    assert.equal(/\bdrop\s+table\b/i.test(exec), false, `Unexpected DROP TABLE in ${file}`);
    assert.equal(/\btruncate\b/i.test(exec), false, `Unexpected TRUNCATE in ${file}`);
    assert.equal(/\bdelete\s+from\b/i.test(exec), false, `Unexpected DELETE FROM in ${file}`);
  }
});

test('Phase 10 (7): Account backup v2 exports all user-owned categories with deep clones and strict owner filtering', () => {
  const ownerId = '11111111-1111-4111-8111-111111111111';
  const otherId = '22222222-2222-4222-8222-222222222222';

  const paySlips: PaySlip[] = [
    {
      id: 'ps-own',
      user_id: ownerId,
      month_year: '2026-11',
      basic_salary: 9000,
      ot_amount: 1200,
      allowances: 6600,
      festival_bonus: 0,
      attendance_bonus: 500,
      deductions: 0,
      net_salary: 17300,
      locked: true,
    },
    {
      id: 'ps-other',
      user_id: otherId,
      month_year: '2026-11',
      basic_salary: 12000,
      ot_amount: 0,
      allowances: 0,
      festival_bonus: 0,
      attendance_bonus: 0,
      deductions: 0,
      net_salary: 12000,
      locked: true,
    },
  ];

  const festivalInputs: FestivalCompensationInputRecord[] = [
    {
      id: 'fi-1',
      user_id: ownerId,
      festival_date: '2026-03-20',
      preceding_month_year: '2026-02',
      full_time_wages_paid: 15000,
      dearness_allowance_paid: 0,
      da_status: 'confirmed_zero',
      adhoc_interim_wage_paid: null,
      adhoc_status: 'unknown',
      food_grain_applicable: false,
      food_grain_status: 'not_applicable',
      food_grain_cash_equivalent: null,
      actual_worked_days_in_preceding_month: 26,
      source_verified: true,
      verification_provenance: 'user_attested_payroll_record',
      source_note: 'Checked against Feb 2026 payslip',
      manual_confirmed_amount: 1250,
      manual_confirmation_note: 'Confirmed from payslip',
      updated_at: '2026-03-21T00:00:00.000Z',
    },
    {
      id: 'fi-2',
      user_id: ownerId,
      festival_date: '2026-05-27',
      preceding_month_year: '2026-04',
      full_time_wages_paid: 15200,
      dearness_allowance_paid: 400,
      da_status: 'amount_entered',
      adhoc_interim_wage_paid: 200,
      adhoc_status: 'amount_entered',
      food_grain_applicable: true,
      food_grain_status: 'applicable',
      food_grain_cash_equivalent: 300,
      actual_worked_days_in_preceding_month: 25,
      source_verified: false,
      verification_provenance: 'unverified',
      source_note: 'Pending company sheet',
      manual_confirmed_amount: null,
      manual_confirmation_note: '',
      updated_at: '2026-05-28T00:00:00.000Z',
    },
    {
      id: 'fi-other',
      user_id: otherId,
      festival_date: '2026-03-20',
      preceding_month_year: '2026-02',
      full_time_wages_paid: 99999,
      dearness_allowance_paid: null,
      adhoc_interim_wage_paid: null,
      food_grain_applicable: false,
      food_grain_cash_equivalent: null,
      actual_worked_days_in_preceding_month: 26,
      source_verified: false,
      verification_provenance: 'unverified',
      source_note: 'Should be excluded',
      manual_confirmed_amount: null,
      manual_confirmation_note: '',
    },
  ];

  const holidayEvents: HolidayEvent[] = [
    {
      id: 'he-own',
      user_id: ownerId,
      date: '2026-03-20',
      name_en: 'Eid-ul-Fitr',
      name_bn: 'ঈদুল ফিতর',
      event_type: 'festival_holiday',
      is_paid: true,
      effective_year: 2026,
      status: 'active',
    },
    {
      id: 'he-other',
      user_id: otherId,
      date: '2026-03-21',
      name_en: 'Other',
      name_bn: 'অন্য',
      event_type: 'festival_holiday',
      is_paid: true,
      effective_year: 2026,
      status: 'active',
    },
  ];

  const leaveRules: LeaveCategoryRule[] = [
    {
      id: 'lr-own',
      user_id: ownerId,
      leave_type: 'casual',
      label_en: 'Casual',
      label_bn: 'নৈমিত্তিক',
      source_type: 'statutory',
      is_paid: true,
      annual_entitlement: 10,
      accrual_method: 'fixed_annual',
      accrual_rate: 10,
      min_service_months: 0,
      carry_forward_allowed: false,
      max_accumulation: 10,
      encashment_eligible: false,
      requires_medical_doc: false,
      partial_day_allowed: false,
      effective_from: '2026-01-01',
      is_active: true,
      establishment_types: ['factory'],
      legal_source: 'BLA 2006',
      legal_section: 's.115',
      verification_status: 'verified_gazetted',
      verification_note_en: 'Verified statutory rule',
      verification_note_bn: 'যাচাইকৃত আইনি নিয়ম',
    },
    {
      id: 'lr-global',
      user_id: null,
      leave_type: 'sick',
      label_en: 'System Sick',
      label_bn: 'সিস্টেম অসুস্থতা',
      source_type: 'statutory',
      is_paid: true,
      annual_entitlement: 14,
      accrual_method: 'fixed_annual',
      accrual_rate: 14,
      min_service_months: 0,
      carry_forward_allowed: false,
      max_accumulation: 14,
      encashment_eligible: false,
      requires_medical_doc: true,
      partial_day_allowed: false,
      effective_from: '2026-01-01',
      is_active: true,
      establishment_types: ['factory'],
      legal_source: 'BLA 2006',
      legal_section: 's.116',
      verification_status: 'verified_gazetted',
      verification_note_en: 'Verified statutory rule',
      verification_note_bn: 'যাচাইকৃত আইনি নিয়ম',
    },
  ];

  const leaveAdjustments: LeaveBalanceAdjustment[] = [
    {
      id: 'la-own',
      user_id: ownerId,
      leave_type: 'annual',
      leave_year: 2026,
      adjustment_type: 'opening_balance',
      days: 4,
      reason: 'Carried from 2025',
      effective_date: '2026-01-01',
    },
    {
      id: 'la-other',
      user_id: otherId,
      leave_type: 'annual',
      leave_year: 2026,
      adjustment_type: 'opening_balance',
      days: 99,
      reason: 'Other user',
      effective_date: '2026-01-01',
    },
  ];

  const leavePolicy: LeavePolicySettings = {
    establishment_type: 'factory',
    weekly_off_day: 5,
    earned_leave_divisor: 18,
    earned_leave_max_cap: 40,
    maternity_entitlement_days: 112,
    festival_holiday_entitlement_days: 11,
    reserve_pending_balance: true,
    allow_intentional_overlap: false,
  };

  const companies: Array<Company & { created_by?: string | null }> = [
    { id: 'co-starter', name: 'Starter Public Co', branches: ['Main'], min_wage_grade: 'g4', created_by: null },
    { id: 'co-own', name: 'My Custom Factory', branches: ['Unit A'], min_wage_grade: 'g4', created_by: ownerId },
    { id: 'co-other', name: 'Other User Factory', branches: ['Unit B'], min_wage_grade: 'g4', created_by: otherId },
  ];

  const payload = buildAccountBackupPayload({
    userId: ownerId,
    email: 'worker@example.com',
    language: 'bn',
    profile: makeSampleProfile(ownerId),
    attendance: [],
    overtime: [],
    leaves: [],
    paySlips,
    holidayCompensationTarget: 1500,
    notificationPrefs: {
      pushEnabled: true,
      dailyLogReminder: true,
      paydayAlert: true,
      holidayCompAlert: true,
    },
    workplaceSettingsVersions: [
      {
        id: 'ws-1',
        effective_from: '2026-01-01',
        shift_start: '08:00',
        shift_end: '17:00',
        normal_daily_working_hours: 8,
        break_duration_minutes: 60,
        break_intervals: [],
        is_break_paid: false,
        weekly_off_day: 5,
        shift_provenance: 'user_entered',
        allowances: {
          snack_bill_amount: 50,
          snack_bill_provenance: 'user_entered',
          snack_trigger_condition: 'OT >= 2h',
          night_bill_amount: 120,
          night_bill_provenance: 'user_entered',
          night_trigger_condition: 'After 22:00',
        },
        compensation: {
          wage_basis: 'statutory_schedule',
          wage_basis_provenance: 'user_entered',
          basic_component: 9000,
          basic_provenance: 'user_entered',
          da_component: 0,
          da_provenance: 'user_entered',
          adhoc_interim_allowance: null,
          adhoc_interim_label: '',
          adhoc_interim_provenance: 'unverified',
          source_note: '2026 policy',
          verification_status: 'unverified',
        },
      },
    ],
    festivalCompensationInputs: festivalInputs,
    festivalCompensationLoadStatus: 'available',
    holidayEvents,
    leaveRules,
    leaveAdjustments,
    leavePolicy,
    companies,
    exportedAt: '2026-12-21T12:00:00.000Z',
  });

  // Top-level schema v2 contract
  assert.equal(payload.version, 2);
  assert.equal(payload.metadata.schemaVersion, 2);
  assert.equal(payload.metadata.festivalCompensationLoadStatus, 'available');
  assert.equal(payload.metadata.complete, true);
  assert.equal(payload.account.language, 'bn');

  // Strict owner isolation
  assert.equal(payload.paySlips.length, 1);
  assert.equal(payload.paySlips[0].id, 'ps-own');
  assert.equal(payload.festivalCompensationInputs.length, 2);
  assert.equal(payload.holidayEvents.length, 1);
  assert.equal(payload.leaveRules.length, 1);
  assert.equal(payload.leaveRules[0].id, 'lr-own');
  assert.equal(payload.leaveAdjustments.length, 1);
  assert.equal(payload.personalCompanies.length, 1);
  assert.equal(payload.personalCompanies[0].id, 'co-own');
  assert.deepEqual(payload.leavePolicy, leavePolicy);
  assert.equal(payload.workplaceSettingsVersions.length, 1);

  // Exact preservation of null vs 0 vs tri-state/status/provenance/manual amount
  const fi1 = payload.festivalCompensationInputs[0];
  assert.equal(fi1.dearness_allowance_paid, 0);
  assert.equal(fi1.da_status, 'confirmed_zero');
  assert.equal(fi1.adhoc_interim_wage_paid, null);
  assert.equal(fi1.adhoc_status, 'unknown');
  assert.equal(fi1.food_grain_status, 'not_applicable');
  assert.equal(fi1.verification_provenance, 'user_attested_payroll_record');
  assert.equal(fi1.source_note, 'Checked against Feb 2026 payslip');
  assert.equal(fi1.manual_confirmed_amount, 1250);

  const fi2 = payload.festivalCompensationInputs[1];
  assert.equal(fi2.da_status, 'amount_entered');
  assert.equal(fi2.adhoc_status, 'amount_entered');
  assert.equal(fi2.food_grain_status, 'applicable');
  assert.equal(fi2.verification_provenance, 'unverified');
  assert.equal(fi2.manual_confirmed_amount, null);

  // Deep-clone isolation (mutating source objects must not alter exported payload)
  paySlips[0].basic_salary = 999999;
  festivalInputs[0].source_note = 'MUTATED';
  assert.equal(payload.paySlips[0].basic_salary, 9000);
  assert.equal(payload.festivalCompensationInputs[0].source_note, 'Checked against Feb 2026 payslip');

  // Zero secret keys anywhere in serialized payload
  const json = JSON.stringify(payload);
  assert.equal(/password|access_token|refresh_token|service_role|registeredAccounts/i.test(json), false);
});

test('Phase 10 (8): Incomplete festival load status flags backup complete=false and missing leavePolicy stays null', () => {
  const ownerId = '11111111-1111-4111-8111-111111111111';
  const failed = buildAccountBackupPayload({
    userId: ownerId,
    email: 'w@example.com',
    profile: makeSampleProfile(ownerId),
    attendance: [],
    overtime: [],
    leaves: [],
    paySlips: [],
    holidayCompensationTarget: 0,
    notificationPrefs: {
      pushEnabled: false,
      dailyLogReminder: false,
      paydayAlert: false,
      holidayCompAlert: false,
    },
    festivalCompensationLoadStatus: 'load_failed',
  });

  assert.equal(failed.metadata.festivalCompensationLoadStatus, 'load_failed');
  assert.equal(failed.metadata.complete, false);
  assert.equal(failed.leavePolicy, null);
  assert.deepEqual(failed.workplaceSettingsVersions, []);
  assert.deepEqual(failed.festivalCompensationInputs, []);
  assert.deepEqual(failed.holidayEvents, []);
  assert.deepEqual(failed.leaveRules, []);
  assert.deepEqual(failed.leaveAdjustments, []);
  assert.deepEqual(failed.personalCompanies, []);
});

test('Phase 10 (9): parseAndNormalizeBackupPayload supports legacy v1 safely and rejects invalid/unsupported versions', () => {
  const ownerId = '11111111-1111-4111-8111-111111111111';
  const legacyV1 = {
    app: 'BetonHisab',
    version: 1,
    exportedAt: '2026-10-01T00:00:00.000Z',
    account: { id: ownerId, email: 'legacy@example.com', role: 'worker' },
    profile: makeSampleProfile(ownerId),
    attendance: [],
    overtime: [],
    leaves: [],
    paySlips: [],
    holidayCompensationTarget: 500,
    notificationPrefs: {
      pushEnabled: true,
      dailyReminderEnabled: false,
      dailyReminderTime: '20:00',
      bonusAlertEnabled: true,
      leaveStatusAlertEnabled: true,
      salaryDayAlertEnabled: true,
    },
  };

  const normalized = parseAndNormalizeBackupPayload(legacyV1);
  assert.equal(normalized.version, 2);
  assert.equal(normalized.sourceVersion, 1);
  assert.equal(normalized.metadata.complete, false);
  assert.equal(normalized.leavePolicy, null);
  assert.deepEqual(normalized.festivalCompensationInputs, []);
  assert.deepEqual(normalized.holidayEvents, []);
  assert.deepEqual(normalized.leaveRules, []);
  assert.deepEqual(normalized.leaveAdjustments, []);
  assert.deepEqual(normalized.workplaceSettingsVersions, []);
  assert.deepEqual(normalized.personalCompanies, []);

  assert.throws(() => parseAndNormalizeBackupPayload(null), /INVALID_BACKUP_FORMAT/);
  assert.throws(() => parseAndNormalizeBackupPayload({ app: 'OtherApp', version: 2 }), /INVALID_BACKUP_FORMAT/);
  assert.throws(
    () => parseAndNormalizeBackupPayload({ ...legacyV1, version: 99 }),
    /UNSUPPORTED_BACKUP_VERSION/
  );
});

test('Phase 10 (10): ProfilePage passes all user-owned financial and leave state into backup export', () => {
  const profilePage = fs.readFileSync('src/pages/ProfilePage.tsx', 'utf8');
  for (const field of [
    'festivalCompensationInputs',
    'festivalCompensationLoadStatus',
    'backupCategoryLoadStatus',
    'holidayEvents',
    'leaveRules',
    'leaveAdjustments',
    'leavePolicy',
    'workplaceSettingsVersions',
    'companies',
    'language',
    'publicId',
    'backupIncompleteWarningToast',
    'backupContentsHint',
  ]) {
    assert.ok(profilePage.includes(field), `ProfilePage.tsx backup export must wire ${field}`);
  }
});

test('Phase 10 (11): Backup v2 completeness catches missing/failed/unavailable categories and missing holidayCompensationTarget', () => {
  const ownerId = '11111111-1111-4111-8111-111111111111';
  const baseValid = buildAccountBackupPayload({
    userId: ownerId,
    email: 'worker@example.com',
    publicId: '482910375',
    profile: makeSampleProfile(ownerId),
    attendance: [],
    overtime: [],
    leaves: [],
    paySlips: [],
    holidayCompensationTarget: 0, // explicit zero is valid!
    notificationPrefs: {
      pushEnabled: false,
      dailyLogReminder: false,
      paydayAlert: false,
      holidayCompAlert: false,
    },
    workplaceSettingsVersions: [],
    festivalCompensationInputs: [],
    festivalCompensationLoadStatus: 'available',
    holidayEvents: [],
    leaveRules: [],
    leaveAdjustments: [],
    leavePolicy: null,
    companies: [],
    categoryLoadStatus: {
      attendance: 'loaded',
      overtime: 'loaded',
      leaves: 'loaded',
      paySlips: 'loaded',
      workplaceSettingsVersions: 'loaded',
      holidayEvents: 'loaded',
      leaveRules: 'loaded',
      leaveAdjustments: 'loaded',
      leavePolicy: 'loaded',
      personalCompanies: 'loaded',
    },
  });

  // Confirmed empty arrays with explicit loaded status MUST be complete=true and status='empty'
  assert.equal(baseValid.metadata.complete, true);
  assert.deepEqual(baseValid.metadata.incompleteCategories, []);
  assert.equal(baseValid.metadata.categoryStatus.attendance, 'empty');
  assert.equal(baseValid.metadata.categoryStatus.festivalCompensationInputs, 'empty');
  assert.equal(baseValid.metadata.categoryStatus.leavePolicy, 'empty');
  assert.equal(baseValid.holidayCompensationTarget, 0);
  assert.equal(baseValid.account.publicId, '482910375');

  // Round-trip valid v2 backup through parser stays complete=true
  const reparsed = parseAndNormalizeBackupPayload(JSON.parse(JSON.stringify(baseValid)));
  assert.equal(reparsed.metadata.complete, true);
  assert.equal(reparsed.sourceVersion, 2);
  assert.equal(reparsed.holidayCompensationTarget, 0);
  assert.equal(reparsed.account.publicId, '482910375');

  // Removing EACH required v2 category MUST force metadata.complete=false even when raw metadata lies complete=true
  const requiredV2Categories = [
    'workplaceSettingsVersions',
    'festivalCompensationInputs',
    'holidayEvents',
    'leaveRules',
    'leaveAdjustments',
    'leavePolicy',
    'personalCompanies',
  ] as const;

  for (const key of requiredV2Categories) {
    const tampered = JSON.parse(JSON.stringify(baseValid)) as Record<string, unknown>;
    delete tampered[key];
    (tampered.metadata as Record<string, unknown>).complete = true;
    const normalized = parseAndNormalizeBackupPayload(tampered);
    assert.equal(normalized.metadata.complete, false, `Missing ${key} must force complete=false`);
    assert.ok(
      normalized.metadata.incompleteCategories.includes(key),
      `incompleteCategories must include ${key}`
    );
    assert.equal(normalized.metadata.categoryStatus[key], 'unavailable');
  }

  // Missing holidayCompensationTarget MUST stay null (never silently 0) and mark complete=false
  const noTarget = JSON.parse(JSON.stringify(baseValid)) as Record<string, unknown>;
  delete noTarget.holidayCompensationTarget;
  const noTargetNorm = parseAndNormalizeBackupPayload(noTarget);
  assert.equal(noTargetNorm.holidayCompensationTarget, null);
  assert.equal(noTargetNorm.metadata.complete, false);
  assert.ok(noTargetNorm.metadata.incompleteCategories.includes('holidayCompensationTarget'));

  // Explicit metadata.complete=false preserved
  const explicitIncomplete = JSON.parse(JSON.stringify(baseValid)) as Record<string, unknown>;
  (explicitIncomplete.metadata as Record<string, unknown>).complete = false;
  assert.equal(parseAndNormalizeBackupPayload(explicitIncomplete).metadata.complete, false);

  // Festival loading & migration_pending states both force incomplete
  for (const st of ['loading', 'migration_pending', 'load_failed'] as const) {
    const res = buildAccountBackupPayload({
      userId: ownerId,
      email: 'w@example.com',
      profile: makeSampleProfile(ownerId),
      attendance: [],
      overtime: [],
      leaves: [],
      paySlips: [],
      holidayCompensationTarget: 2,
      notificationPrefs: {
        pushEnabled: false,
        dailyLogReminder: false,
        paydayAlert: false,
        holidayCompAlert: false,
      },
      workplaceSettingsVersions: [],
      festivalCompensationInputs: [],
      festivalCompensationLoadStatus: st,
      holidayEvents: [],
      leaveRules: [],
      leaveAdjustments: [],
      leavePolicy: null,
      companies: [],
    });
    assert.equal(res.metadata.complete, false, `festival status ${st} must be incomplete`);
    assert.equal(
      res.metadata.categoryStatus.festivalCompensationInputs,
      st === 'load_failed' ? 'failed' : 'unavailable'
    );
  }

  // Category load failure hides unverified array and marks failed + incomplete
  const failedLeaves = buildAccountBackupPayload({
    userId: ownerId,
    email: 'w@example.com',
    profile: makeSampleProfile(ownerId),
    attendance: [],
    overtime: [],
    leaves: [],
    paySlips: [],
    holidayCompensationTarget: 1,
    notificationPrefs: {
      pushEnabled: false,
      dailyLogReminder: false,
      paydayAlert: false,
      holidayCompAlert: false,
    },
    workplaceSettingsVersions: [],
    festivalCompensationInputs: [],
    festivalCompensationLoadStatus: 'available',
    holidayEvents: [],
    leaveRules: [],
    leaveAdjustments: [],
    leavePolicy: null,
    companies: [],
    categoryLoadStatus: { leaves: 'failed' },
  });
  assert.equal(failedLeaves.metadata.complete, false);
  assert.equal(failedLeaves.metadata.categoryStatus.leaves, 'failed');
  assert.ok(failedLeaves.metadata.incompleteCategories.includes('leaves'));
});

test('Phase 10 (12): v1 backup without holidayCompensationTarget stays null and always reports incomplete', () => {
  const ownerId = '11111111-1111-4111-8111-111111111111';
  const legacyV1NoTarget = {
    app: 'BetonHisab',
    version: 1,
    exportedAt: '2026-09-01T00:00:00.000Z',
    account: { id: ownerId, email: 'old@example.com', role: 'worker' },
    profile: makeSampleProfile(ownerId),
    attendance: [],
    overtime: [],
    leaves: [],
    paySlips: [],
    notificationPrefs: {
      pushEnabled: false,
      dailyLogReminder: false,
      paydayAlert: false,
      holidayCompAlert: false,
    },
  };
  const normalized = parseAndNormalizeBackupPayload(legacyV1NoTarget);
  assert.equal(normalized.sourceVersion, 1);
  assert.equal(normalized.metadata.complete, false);
  assert.equal(normalized.holidayCompensationTarget, null);
  assert.equal(normalized.metadata.categoryStatus.holidayEvents, 'unavailable');
  assert.equal(normalized.metadata.categoryStatus.festivalCompensationInputs, 'unavailable');
  assert.ok(normalized.metadata.incompleteCategories.includes('holidayCompensationTarget'));
});

test('Phase 10 (13): Migration 015 enforces cryptographically secure, immutable, non-reusable 9-digit Public ID', () => {
  const m15 = readMigration('20261222_015_betonhisab_public_user_id.sql');
  const exec = stripSqlComments(m15);

  // Additive & non-destructive
  assert.equal(/\bdrop\s+table\b/i.test(exec), false);
  assert.equal(/\btruncate\b/i.test(exec), false);
  assert.equal(/\bdelete\s+from\b/i.test(exec), false);
  assert.equal(/\bmath\.random\b|\brandom\s*\(/i.test(exec), false, 'Must never use weak random()');

  // pgcrypto rejection sampling over [100000000, 999999999]
  assert.ok(/create extension if not exists "pgcrypto"/i.test(exec));
  assert.ok(/gen_random_bytes\(4\)/i.test(exec));
  assert.ok(/900000000/.test(exec));
  assert.ok(/3600000000/.test(exec));
  assert.ok(/100000000/.test(exec));
  assert.ok(/v_max_tries\s+constant\s+integer\s*:=\s*64/i.test(exec));
  assert.ok(/raise exception 'Unable to allocate unique BetonHisab Public ID/i.test(exec));

  // Permanent non-reuse reservation registry with NO foreign key cascade & zero client access
  assert.ok(/create table if not exists public\.allocated_public_ids/i.test(exec));
  assert.equal(/on delete cascade/i.test(exec), false, 'Reservation registry must NEVER cascade delete');
  assert.ok(/alter table public\.allocated_public_ids enable row level security/i.test(exec));
  assert.ok(/revoke all on table public\.allocated_public_ids from public, anon, authenticated/i.test(exec));

  // Format, uniqueness, and NOT NULL after idempotent backfill
  assert.ok(/check\s*\(\s*public_id\s*~\s*'\^\[1-9\]\[0-9\]\{8\}\$'\s*\)/i.test(exec));
  assert.ok(/alter column public_id set not null/i.test(exec));
  assert.ok(/add constraint users_public_id_key\s+unique\s*\(public_id\)/i.test(exec));
  assert.ok(/where public_id is null/i.test(exec));

  // Trigger provisioning & strict immutability
  assert.ok(/create trigger trg_assign_betonhisab_public_id\s+before insert on public\.users/i.test(exec));
  assert.ok(/Cannot modify permanent BetonHisab Public ID/i.test(exec));
  assert.ok(/Cannot manually assign BetonHisab Public ID/i.test(exec));
  assert.ok(/revoke all on function public\.allocate_unique_betonhisab_public_id\(\) from public, anon, authenticated/i.test(exec));
  assert.ok(/revoke all on function public\.assign_betonhisab_public_id\(\) from public, anon, authenticated/i.test(exec));
  assert.ok(/create or replace function public\.handle_new_auth_user\(\)/i.test(exec));
  assert.ok(/on conflict \(id\) do update\s+set email = excluded\.email/i.test(exec));

  // Must NOT introduce anon/public access to public.users
  assert.equal(/create policy/i.test(exec), false, 'Migration 015 must not add permissive client policies');
});

test('Phase 10 (14): Public ID validator, collision-retry/non-reuse model, demo isolation, and backup read-only metadata', () => {
  // Format & range checks
  assert.equal(isValidPublicUserId('100000000'), true);
  assert.equal(isValidPublicUserId('999999999'), true);
  assert.equal(isValidPublicUserId('482910375'), true);
  assert.equal(isValidPublicUserId('099999999'), false);
  assert.equal(isValidPublicUserId('99999999'), false);
  assert.equal(isValidPublicUserId('1000000000'), false);
  assert.equal(isValidPublicUserId('12345678a'), false);
  assert.equal(isValidPublicUserId(123456789), false);
  assert.equal(isValidPublicUserId(null), false);

  // Simulate allocator collision retry + permanent non-reuse after account deletion
  const reserved = new Set<string>(['123456789']); // already allocated (even if user deleted)
  const seq = ['123456789', '123456789', '987654321'];
  let idx = 0;
  const allocate = (): string => {
    for (let attempt = 0; attempt < 64; attempt++) {
      const candidate = seq[idx++] ?? '';
      if (!isValidPublicUserId(candidate)) continue;
      if (reserved.has(candidate)) continue;
      reserved.add(candidate);
      return candidate;
    }
    throw new Error('EXHAUSTED');
  };
  const assigned = allocate();
  assert.equal(assigned, '987654321');
  assert.equal(idx, 3, 'Should retry past colliding tombstoned IDs');

  // Demo mode must NEVER get a fake permanent Public ID
  const demoState = buildDemoSessionState(createDefaultPersistedState(), 'bn', '2026-12', '2026-12-21');
  assert.equal(demoState.user?.id, DEMO_WORKER_ID);
  assert.equal(demoState.user?.public_id ?? null, null);

  // Backup builder strips publicId for demo accounts and invalid IDs
  const demoBackup = buildAccountBackupPayload({
    userId: DEMO_WORKER_ID,
    email: 'demo@betonhisab.local',
    publicId: '482910375',
    profile: makeSampleProfile(DEMO_WORKER_ID),
    attendance: [],
    overtime: [],
    leaves: [],
    paySlips: [],
    holidayCompensationTarget: 0,
    notificationPrefs: {
      pushEnabled: false,
      dailyLogReminder: false,
      paydayAlert: false,
      holidayCompAlert: false,
    },
  });
  assert.equal(demoBackup.account.publicId, undefined);

  // Cache hydration preserves valid 9-digit public_id for real accounts, drops for demo/invalid
  const realUid = '11111111-1111-4111-8111-111111111111';
  const hydratedReal = sanitizeAndMigrateLegacyState({
    user: { id: realUid, email: 'a@b.com', role: 'worker', language_pref: 'bn', public_id: '555666777' },
    profile: makeSampleProfile(realUid),
  }).migratedUserCache?.state;
  assert.ok(hydratedReal);
  assert.equal(hydratedReal.user?.public_id, '555666777');

  const hydratedBad = sanitizeAndMigrateLegacyState({
    user: { id: realUid, email: 'a@b.com', role: 'worker', language_pref: 'bn', public_id: '012345' },
    profile: makeSampleProfile(realUid),
  }).migratedUserCache?.state;
  assert.ok(hydratedBad);
  assert.equal(hydratedBad.user?.public_id, undefined);

  const hydratedDemoSpoof = sanitizeAndMigrateLegacyState({
    user: { id: DEMO_WORKER_ID, email: 'demo@betonhisab.local', role: 'worker', language_pref: 'bn', public_id: '999888777' },
    profile: makeSampleProfile(DEMO_WORKER_ID),
  }).migratedUserCache?.state;
  assert.ok(hydratedDemoSpoof);
  assert.equal(hydratedDemoSpoof.user?.public_id, undefined);

  // Sign-out wipes active user (including public_id) cleanly
  const signedOut = buildCleanSignedOutState(hydratedReal);
  assert.equal(signedOut.user, null);
});

test('Phase 10 (15): AppContext never writes public_id from client and DigitalIdCard renders honest ID states', () => {
  const appCtx = fs.readFileSync('src/context/AppContext.tsx', 'utf8');
  assert.ok(appCtx.includes("select('role, is_banned, language_pref, public_id')"));
  assert.ok(appCtx.includes("select('public_id')"));

  // Confirm zero client write payloads to users contain public_id
  assert.equal(/\.update\(\{[^}]*public_id/i.test(appCtx), false);
  assert.equal(/\.upsert\(\s*\{[^}]*public_id/i.test(appCtx), false);

  const card = fs.readFileSync('src/components/DigitalIdCard.tsx', 'utf8');
  assert.ok(card.includes('betonhisab-public-id'));
  assert.ok(card.includes('profile.publicIdLabel'));
  assert.ok(card.includes('profile.publicIdDemoLabel'));
  assert.ok(card.includes('profile.publicIdPendingLabel'));
  assert.ok(card.includes('profile.publicIdCopyAria'));
  assert.equal(/Math\.random/.test(card), false, 'DigitalIdCard must never fabricate random IDs');
});

test('Phase 10 (16): parseAndNormalizeBackupPayload strictly requires valid v2 metadata while keeping v1 compatible', () => {
  const ownerId = '11111111-1111-4111-8111-111111111111';
  const makeValidV2 = () =>
    buildAccountBackupPayload({
      userId: ownerId,
      email: 'worker@example.com',
      publicId: '482910375',
      profile: makeSampleProfile(ownerId),
      attendance: [],
      overtime: [],
      leaves: [],
      paySlips: [],
      holidayCompensationTarget: 0,
      notificationPrefs: {
        pushEnabled: false,
        dailyLogReminder: false,
        paydayAlert: false,
        holidayCompAlert: false,
      },
      workplaceSettingsVersions: [],
      festivalCompensationInputs: [],
      festivalCompensationLoadStatus: 'available',
      holidayEvents: [],
      leaveRules: [],
      leaveAdjustments: [],
      leavePolicy: null,
      companies: [],
      categoryLoadStatus: {
        attendance: 'loaded',
        overtime: 'loaded',
        leaves: 'loaded',
        paySlips: 'loaded',
        workplaceSettingsVersions: 'loaded',
        holidayEvents: 'loaded',
        leaveRules: 'loaded',
        leaveAdjustments: 'loaded',
        leavePolicy: 'loaded',
        personalCompanies: 'loaded',
      },
    });

  // 1. Valid complete v2 backup is accepted
  const accepted = parseAndNormalizeBackupPayload(JSON.parse(JSON.stringify(makeValidV2())));
  assert.equal(accepted.sourceVersion, 2);
  assert.equal(accepted.metadata.complete, true);
  assert.deepEqual(accepted.metadata.incompleteCategories, []);

  // 2. Missing metadata rejected
  const missingMeta = JSON.parse(JSON.stringify(makeValidV2())) as Record<string, unknown>;
  delete missingMeta.metadata;
  assert.throws(() => parseAndNormalizeBackupPayload(missingMeta), /INVALID_BACKUP_FORMAT/);

  // 3. metadata set to null or non-object rejected
  for (const badMeta of [null, 'metadata', 123, []]) {
    const p = JSON.parse(JSON.stringify(makeValidV2())) as Record<string, unknown>;
    p.metadata = badMeta;
    assert.throws(() => parseAndNormalizeBackupPayload(p), /INVALID_BACKUP_FORMAT/);
  }

  // 4. Missing or invalid schemaVersion rejected
  for (const badSchema of [undefined, 1, 3, '2', null]) {
    const p = JSON.parse(JSON.stringify(makeValidV2())) as Record<string, unknown>;
    const meta = p.metadata as Record<string, unknown>;
    if (badSchema === undefined) delete meta.schemaVersion;
    else meta.schemaVersion = badSchema;
    assert.throws(() => parseAndNormalizeBackupPayload(p), /INVALID_BACKUP_FORMAT/);
  }

  // 5. Missing or invalid festivalCompensationLoadStatus rejected
  for (const badFest of [undefined, 'table_missing', 'ok', 1, null]) {
    const p = JSON.parse(JSON.stringify(makeValidV2())) as Record<string, unknown>;
    const meta = p.metadata as Record<string, unknown>;
    if (badFest === undefined) delete meta.festivalCompensationLoadStatus;
    else meta.festivalCompensationLoadStatus = badFest;
    assert.throws(() => parseAndNormalizeBackupPayload(p), /INVALID_BACKUP_FORMAT/);
  }

  // 6. Missing or malformed categoryStatus rejected (missing object, non-object, missing key, invalid value)
  for (const badCat of [undefined, null, [], 'bad']) {
    const p = JSON.parse(JSON.stringify(makeValidV2())) as Record<string, unknown>;
    const meta = p.metadata as Record<string, unknown>;
    if (badCat === undefined) delete meta.categoryStatus;
    else meta.categoryStatus = badCat;
    assert.throws(() => parseAndNormalizeBackupPayload(p), /INVALID_BACKUP_FORMAT/);
  }
  const missingCategoryKey = JSON.parse(JSON.stringify(makeValidV2())) as Record<string, unknown>;
  delete ((missingCategoryKey.metadata as Record<string, unknown>).categoryStatus as Record<string, unknown>).leavePolicy;
  assert.throws(() => parseAndNormalizeBackupPayload(missingCategoryKey), /INVALID_BACKUP_FORMAT/);

  const badCategoryValue = JSON.parse(JSON.stringify(makeValidV2())) as Record<string, unknown>;
  ((badCategoryValue.metadata as Record<string, unknown>).categoryStatus as Record<string, unknown>).attendance = 'partial';
  assert.throws(() => parseAndNormalizeBackupPayload(badCategoryValue), /INVALID_BACKUP_FORMAT/);

  // 7. Missing or malformed incompleteCategories rejected
  for (const badInc of [undefined, null, 'leaves', {}, ['leaves', 42]]) {
    const p = JSON.parse(JSON.stringify(makeValidV2())) as Record<string, unknown>;
    const meta = p.metadata as Record<string, unknown>;
    if (badInc === undefined) delete meta.incompleteCategories;
    else meta.incompleteCategories = badInc;
    assert.throws(() => parseAndNormalizeBackupPayload(p), /INVALID_BACKUP_FORMAT/);
  }

  // 8. Missing or non-boolean complete rejected
  for (const badComplete of [undefined, 'true', 1, null, {}]) {
    const p = JSON.parse(JSON.stringify(makeValidV2())) as Record<string, unknown>;
    const meta = p.metadata as Record<string, unknown>;
    if (badComplete === undefined) delete meta.complete;
    else meta.complete = badComplete;
    assert.throws(() => parseAndNormalizeBackupPayload(p), /INVALID_BACKUP_FORMAT/);
  }

  // 9. Claiming complete=true with unavailable/failed/missing category is NEVER normalized as complete
  const lyingUnavailable = JSON.parse(JSON.stringify(makeValidV2())) as Record<string, unknown>;
  ((lyingUnavailable.metadata as Record<string, unknown>).categoryStatus as Record<string, unknown>).leaves = 'unavailable';
  (lyingUnavailable.metadata as Record<string, unknown>).complete = true;
  const resUnavailable = parseAndNormalizeBackupPayload(lyingUnavailable);
  assert.equal(resUnavailable.metadata.complete, false);
  assert.ok(resUnavailable.metadata.incompleteCategories.includes('leaves'));

  const lyingFailed = JSON.parse(JSON.stringify(makeValidV2())) as Record<string, unknown>;
  ((lyingFailed.metadata as Record<string, unknown>).categoryStatus as Record<string, unknown>).paySlips = 'failed';
  (lyingFailed.metadata as Record<string, unknown>).complete = true;
  const resFailed = parseAndNormalizeBackupPayload(lyingFailed);
  assert.equal(resFailed.metadata.complete, false);
  assert.ok(resFailed.metadata.incompleteCategories.includes('paySlips'));

  const lyingMissing = JSON.parse(JSON.stringify(makeValidV2())) as Record<string, unknown>;
  delete lyingMissing.holidayEvents;
  (lyingMissing.metadata as Record<string, unknown>).complete = true;
  const resMissing = parseAndNormalizeBackupPayload(lyingMissing);
  assert.equal(resMissing.metadata.complete, false);
  assert.ok(resMissing.metadata.incompleteCategories.includes('holidayEvents'));

  // 10. Explicitly declared complete=false remains incomplete
  const explicitFalse = JSON.parse(JSON.stringify(makeValidV2())) as Record<string, unknown>;
  (explicitFalse.metadata as Record<string, unknown>).complete = false;
  assert.equal(parseAndNormalizeBackupPayload(explicitFalse).metadata.complete, false);

  // 11. Valid v1 payload without metadata continues normalizing as incomplete
  const v1 = {
    app: 'BetonHisab',
    version: 1,
    exportedAt: '2026-10-01T00:00:00.000Z',
    account: { id: ownerId, email: 'legacy@example.com', role: 'worker' },
    profile: makeSampleProfile(ownerId),
    attendance: [],
    overtime: [],
    leaves: [],
    paySlips: [],
    holidayCompensationTarget: 1,
    notificationPrefs: {
      pushEnabled: false,
      dailyLogReminder: false,
      paydayAlert: false,
      holidayCompAlert: false,
    },
  };
  const v1Norm = parseAndNormalizeBackupPayload(v1);
  assert.equal(v1Norm.sourceVersion, 1);
  assert.equal(v1Norm.metadata.complete, false);
});

test('Phase 10 (17): parseAndNormalizeBackupPayload enforces fail-closed parity for festivalCompensationInputs', () => {
  const ownerId = '11111111-1111-4111-8111-111111111111';
  const sampleFestivalRow = {
    id: 'fest-1',
    user_id: ownerId,
    festival_date: '2026-03-31',
    preceding_month_year: '2026-02',
    full_time_wages_paid: 12500,
    dearness_allowance_paid: 0,
    da_status: 'confirmed_zero' as const,
    adhoc_interim_wage_paid: 0,
    adhoc_status: 'confirmed_zero' as const,
    food_grain_applicable: false,
    food_grain_status: 'not_applicable' as const,
    food_grain_cash_equivalent: null,
    actual_worked_days_in_preceding_month: 24,
    source_verified: true,
    verification_provenance: 'user_attested_payroll_record' as const,
    source_note: 'Feb payroll slip',
    manual_confirmed_amount: null,
    manual_confirmation_note: '',
  };

  const makeValidV2 = (rows: typeof sampleFestivalRow[] = [sampleFestivalRow]) =>
    buildAccountBackupPayload({
      userId: ownerId,
      email: 'festival@example.com',
      publicId: '482910375',
      profile: makeSampleProfile(ownerId),
      attendance: [],
      overtime: [],
      leaves: [],
      paySlips: [],
      holidayCompensationTarget: 1,
      notificationPrefs: {
        pushEnabled: false,
        dailyLogReminder: false,
        paydayAlert: false,
        holidayCompAlert: false,
      },
      workplaceSettingsVersions: [],
      festivalCompensationInputs: rows,
      festivalCompensationLoadStatus: 'available',
      holidayEvents: [],
      leaveRules: [],
      leaveAdjustments: [],
      leavePolicy: null,
      companies: [],
      categoryLoadStatus: {
        attendance: 'loaded',
        overtime: 'loaded',
        leaves: 'loaded',
        paySlips: 'loaded',
        workplaceSettingsVersions: 'loaded',
        holidayEvents: 'loaded',
        leaveRules: 'loaded',
        leaveAdjustments: 'loaded',
        leavePolicy: 'loaded',
        personalCompanies: 'loaded',
      },
    });

  // 1. Declared 'unavailable' + loadStatus 'available' + valid array + complete=true -> fails closed to 'unavailable'
  const declaredUnavailable = JSON.parse(JSON.stringify(makeValidV2())) as Record<string, unknown>;
  const meta1 = declaredUnavailable.metadata as Record<string, unknown>;
  (meta1.categoryStatus as Record<string, unknown>).festivalCompensationInputs = 'unavailable';
  meta1.complete = true;
  meta1.incompleteCategories = [];
  const res1 = parseAndNormalizeBackupPayload(declaredUnavailable);
  assert.equal(res1.metadata.categoryStatus.festivalCompensationInputs, 'unavailable');
  assert.ok(res1.metadata.incompleteCategories.includes('festivalCompensationInputs'));
  assert.equal(res1.metadata.complete, false);

  // 2. Declared 'failed' + loadStatus 'available' + valid array + complete=true -> fails closed to 'failed'
  const declaredFailed = JSON.parse(JSON.stringify(makeValidV2())) as Record<string, unknown>;
  const meta2 = declaredFailed.metadata as Record<string, unknown>;
  (meta2.categoryStatus as Record<string, unknown>).festivalCompensationInputs = 'failed';
  meta2.complete = true;
  meta2.incompleteCategories = [];
  const res2 = parseAndNormalizeBackupPayload(declaredFailed);
  assert.equal(res2.metadata.categoryStatus.festivalCompensationInputs, 'failed');
  assert.ok(res2.metadata.incompleteCategories.includes('festivalCompensationInputs'));
  assert.equal(res2.metadata.complete, false);

  // 3. Declared 'loaded' + loadStatus 'load_failed' + valid array + complete=true -> fails closed to 'failed'
  const loadFailed = JSON.parse(JSON.stringify(makeValidV2())) as Record<string, unknown>;
  const meta3 = loadFailed.metadata as Record<string, unknown>;
  (meta3.categoryStatus as Record<string, unknown>).festivalCompensationInputs = 'loaded';
  meta3.festivalCompensationLoadStatus = 'load_failed';
  meta3.complete = true;
  meta3.incompleteCategories = [];
  const res3 = parseAndNormalizeBackupPayload(loadFailed);
  assert.equal(res3.metadata.categoryStatus.festivalCompensationInputs, 'failed');
  assert.ok(res3.metadata.incompleteCategories.includes('festivalCompensationInputs'));
  assert.equal(res3.metadata.complete, false);

  // 4. Declared 'empty' + loadStatus 'available' + empty array + complete=true -> stays 'empty' and complete=true
  const validEmpty = JSON.parse(JSON.stringify(makeValidV2([]))) as Record<string, unknown>;
  const res4 = parseAndNormalizeBackupPayload(validEmpty);
  assert.equal(res4.metadata.categoryStatus.festivalCompensationInputs, 'empty');
  assert.deepEqual(res4.metadata.incompleteCategories, []);
  assert.equal(res4.metadata.complete, true);

  // 5. Declared 'loaded' + loadStatus 'available' + valid non-empty array + complete=true -> stays 'loaded' and complete=true
  const validLoaded = JSON.parse(JSON.stringify(makeValidV2())) as Record<string, unknown>;
  const res5 = parseAndNormalizeBackupPayload(validLoaded);
  assert.equal(res5.metadata.categoryStatus.festivalCompensationInputs, 'loaded');
  assert.equal(res5.festivalCompensationInputs.length, 1);
  assert.deepEqual(res5.metadata.incompleteCategories, []);
  assert.equal(res5.metadata.complete, true);

  // 6. Declared 'loaded' + loadStatus 'idle' | 'loading' | 'migration_pending' + valid array + complete=true -> fails closed to 'unavailable'
  for (const nonAvailableStatus of ['idle', 'loading', 'migration_pending'] as const) {
    const p = JSON.parse(JSON.stringify(makeValidV2())) as Record<string, unknown>;
    const meta = p.metadata as Record<string, unknown>;
    (meta.categoryStatus as Record<string, unknown>).festivalCompensationInputs = 'loaded';
    meta.festivalCompensationLoadStatus = nonAvailableStatus;
    meta.complete = true;
    meta.incompleteCategories = [];
    const res = parseAndNormalizeBackupPayload(p);
    assert.equal(
      res.metadata.categoryStatus.festivalCompensationInputs,
      'unavailable',
      `loadStatus ${nonAvailableStatus} must fail closed to unavailable`
    );
    assert.ok(res.metadata.incompleteCategories.includes('festivalCompensationInputs'));
    assert.equal(res.metadata.complete, false);
  }

  // 7. Missing festivalCompensationInputs array + complete=true -> fails closed to 'unavailable'
  const missingArr = JSON.parse(JSON.stringify(makeValidV2())) as Record<string, unknown>;
  delete missingArr.festivalCompensationInputs;
  (missingArr.metadata as Record<string, unknown>).complete = true;
  (missingArr.metadata as Record<string, unknown>).incompleteCategories = [];
  const res7 = parseAndNormalizeBackupPayload(missingArr);
  assert.equal(res7.metadata.categoryStatus.festivalCompensationInputs, 'unavailable');
  assert.ok(res7.metadata.incompleteCategories.includes('festivalCompensationInputs'));
  assert.equal(res7.metadata.complete, false);

  // 8. Non-array festivalCompensationInputs + loadStatus 'available' + declared 'loaded' -> fails closed to 'unavailable'
  const nonArr = JSON.parse(JSON.stringify(makeValidV2())) as Record<string, unknown>;
  nonArr.festivalCompensationInputs = { bad: true };
  (nonArr.metadata as Record<string, unknown>).complete = true;
  const res8 = parseAndNormalizeBackupPayload(nonArr);
  assert.equal(res8.metadata.categoryStatus.festivalCompensationInputs, 'unavailable');
  assert.ok(res8.metadata.incompleteCategories.includes('festivalCompensationInputs'));
  assert.equal(res8.metadata.complete, false);

  // 9. Failure precedence: declared 'failed' overrides non-available loadStatus ('idle')
  const declaredFailedIdle = JSON.parse(JSON.stringify(makeValidV2())) as Record<string, unknown>;
  const meta9 = declaredFailedIdle.metadata as Record<string, unknown>;
  (meta9.categoryStatus as Record<string, unknown>).festivalCompensationInputs = 'failed';
  meta9.festivalCompensationLoadStatus = 'idle';
  meta9.complete = true;
  meta9.incompleteCategories = [];
  const res9 = parseAndNormalizeBackupPayload(declaredFailedIdle);
  assert.equal(res9.metadata.categoryStatus.festivalCompensationInputs, 'failed');
  assert.ok(res9.metadata.incompleteCategories.includes('festivalCompensationInputs'));
  assert.equal(res9.metadata.complete, false);

  // 10. Failure precedence: load_failed overrides declared 'unavailable' even when array is missing
  const loadFailedMissing = JSON.parse(JSON.stringify(makeValidV2())) as Record<string, unknown>;
  delete loadFailedMissing.festivalCompensationInputs;
  const meta10 = loadFailedMissing.metadata as Record<string, unknown>;
  (meta10.categoryStatus as Record<string, unknown>).festivalCompensationInputs = 'unavailable';
  meta10.festivalCompensationLoadStatus = 'load_failed';
  meta10.complete = true;
  meta10.incompleteCategories = [];
  const res10 = parseAndNormalizeBackupPayload(loadFailedMissing);
  assert.equal(res10.metadata.categoryStatus.festivalCompensationInputs, 'failed');
  assert.ok(res10.metadata.incompleteCategories.includes('festivalCompensationInputs'));
  assert.equal(res10.metadata.complete, false);
});




