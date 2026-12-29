import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  buildMigrationSummary,
  buildVerificationSqlQuery,
  classifyPostgrestProbeError,
  computeSqlContentFingerprint,
  evaluateFromInspectorSnapshot,
  evaluateMigrationStatus,
  formatBytesCompact,
  formatPendingSqlBundle,
  MIGRATION_REGISTRY,
  type MigrationInspectorSnapshot,
  type MigrationProbeResult,
} from './migrationDiagnostics.ts';

describe('MIGRATION_REGISTRY disk parity', () => {
  it('matches every .sql file in supabase/migrations/ exactly in ascending order', () => {
    const dir = path.resolve(process.cwd(), 'supabase/migrations');
    const diskFiles = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.sql'))
      .sort();
    const registeredFiles = MIGRATION_REGISTRY.map((m) => m.filename);

    assert.deepEqual([...registeredFiles].sort(), diskFiles);
    assert.deepEqual(registeredFiles, diskFiles);
  });

  it('has unique migration numbers and valid dependency references', () => {
    const seen = new Set<string>();
    for (const meta of MIGRATION_REGISTRY) {
      assert.equal(seen.has(meta.number), false, `Duplicate number ${meta.number}`);
      seen.add(meta.number);
    }
    for (const meta of MIGRATION_REGISTRY) {
      for (const dep of meta.dependsOn) {
        assert.equal(seen.has(dep), true, `Missing dependency ${dep} in ${meta.number}`);
      }
      if (meta.verifyMethod === 'direct_schema') {
        assert.ok(meta.probes.length > 0, `Migration ${meta.number} requires at least 1 probe`);
      }
    }
  });

  it('matches every table, column, and RPC probe against the exact target SQL definition', () => {
    const dir = path.resolve(process.cwd(), 'supabase/migrations');
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
    const sqlByFile = new Map(
      files.map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8').toLowerCase()])
    );
    const allStatements = [...sqlByFile.values()].flatMap((t) => t.split(';'));

    for (const meta of MIGRATION_REGISTRY) {
      for (const p of meta.probes) {
        if (p.kind === 'table' && p.table) {
          const tableRe = new RegExp(
            `create\\s+table\\s+(?:if\\s+not\\s+exists\\s+)?public\\.${p.table.toLowerCase()}\\b`
          );
          assert.ok(
            [...sqlByFile.values()].some((text) => tableRe.test(text)),
            `Table probe ${p.table} (migration ${meta.number}) not found in SQL files`
          );
        } else if (p.kind === 'column' && p.table && p.column) {
          const tblRe = new RegExp(
            `(?:create\\s+table\\s+(?:if\\s+not\\s+exists\\s+)?|alter\\s+table\\s+(?:if\\s+exists\\s+)?)public\\.${p.table.toLowerCase()}\\b`
          );
          const colRe = new RegExp(`\\b${p.column.toLowerCase()}\\b`);
          assert.ok(
            allStatements.some((stmt) => tblRe.test(stmt) && colRe.test(stmt)),
            `Column probe ${p.table}.${p.column} (migration ${meta.number}) not found on target table in SQL files`
          );
        } else if (p.kind === 'rpc' && p.rpcName) {
          const fnRe = new RegExp(`function\\s+public\\.${p.rpcName.toLowerCase()}\\s*\\(`);
          assert.ok(
            [...sqlByFile.values()].some((text) => fnRe.test(text)),
            `RPC probe ${p.rpcName} (migration ${meta.number}) not found in SQL files`
          );
        }
      }
    }

    // Also confirm Migration 023 inspector checks every registered column probe
    const inspectorSql = sqlByFile.get('20261227_023_admin_migration_inspector.sql') ?? '';
    for (const meta of MIGRATION_REGISTRY) {
      for (const p of meta.probes) {
        if (p.kind === 'column' && p.table && p.column) {
          assert.ok(
            inspectorSql.includes(`'${p.table.toLowerCase()}.${p.column.toLowerCase()}'`),
            `Migration 023 inspector missing column check ${p.table}.${p.column}`
          );
        }
      }
    }
  });
});

describe('classifyPostgrestProbeError', () => {
  it('classifies missing table/column/function codes honestly as missing', () => {
    assert.equal(classifyPostgrestProbeError(null), 'ok');
    assert.equal(classifyPostgrestProbeError({ code: '42P01', message: 'relation does not exist' }), 'missing');
    assert.equal(classifyPostgrestProbeError({ code: 'PGRST205', message: 'Could not find the table in schema cache' }), 'missing');
    assert.equal(classifyPostgrestProbeError({ code: '42703', message: 'column does not exist' }), 'missing');
    assert.equal(classifyPostgrestProbeError({ code: 'PGRST204', message: 'Could not find the column' }), 'missing');
    assert.equal(classifyPostgrestProbeError({ code: '42883', message: 'function does not exist' }), 'missing');
    assert.equal(classifyPostgrestProbeError({ code: 'PGRST202', message: 'Could not find the function' }), 'missing');
  });

  it('never misclassifies permission or network errors as missing migrations', () => {
    assert.equal(classifyPostgrestProbeError({ code: '42501', message: 'permission denied' }), 'permission_denied');
    assert.equal(classifyPostgrestProbeError({ code: 'PGRST301', message: 'JWT expired' }), 'permission_denied');
    assert.equal(classifyPostgrestProbeError({ message: 'Unauthorized: admin access required' }), 'permission_denied');
    assert.equal(classifyPostgrestProbeError({ message: 'TypeError: Failed to fetch' }), 'error');
  });
});

describe('evaluateMigrationStatus & buildMigrationSummary', () => {
  const m022 = MIGRATION_REGISTRY.find((m) => m.number === '022')!;
  const m020 = MIGRATION_REGISTRY.find((m) => m.number === '020')!;

  it('marks applied when all direct probes succeed', () => {
    const probes: MigrationProbeResult[] = m022.probes.map((p) => ({
      id: p.id,
      kind: p.kind,
      label: p.label,
      outcome: 'ok',
    }));
    const res = evaluateMigrationStatus(m022, probes);
    assert.equal(res.status, 'applied');
    assert.equal(res.passedCount, m022.probes.length);
  });

  it('marks partial when some probes pass and some are missing', () => {
    const probes: MigrationProbeResult[] = m022.probes.map((p, idx) => ({
      id: p.id,
      kind: p.kind,
      label: p.label,
      outcome: idx === 0 ? 'missing' : 'ok',
    }));
    const res = evaluateMigrationStatus(m022, probes);
    assert.equal(res.status, 'partial');
    assert.equal(res.missingItems.length, 1);
  });

  it('marks missing when all probes report missing', () => {
    const probes: MigrationProbeResult[] = m022.probes.map((p) => ({
      id: p.id,
      kind: p.kind,
      label: p.label,
      outcome: 'missing',
    }));
    const res = evaluateMigrationStatus(m022, probes);
    assert.equal(res.status, 'missing');
  });

  it('marks error when probes fail with permission/network error and none are missing', () => {
    const probes: MigrationProbeResult[] = m022.probes.map((p) => ({
      id: p.id,
      kind: p.kind,
      label: p.label,
      outcome: 'permission_denied',
    }));
    const res = evaluateMigrationStatus(m022, probes);
    assert.equal(res.status, 'error');
  });

  it('marks policy_only migrations as manual_verify', () => {
    const res = evaluateMigrationStatus(m020, []);
    assert.equal(res.status, 'manual_verify');
  });

  it('summarizes counts and overall health accurately', () => {
    const m001 = MIGRATION_REGISTRY.find((m) => m.number === '001')!;
    const summary = buildMigrationSummary([
      evaluateMigrationStatus(m001, [{ id: 't:users', kind: 'table', label: 'users', outcome: 'ok' }]),
      evaluateMigrationStatus(m020, []),
      evaluateMigrationStatus(
        m022,
        m022.probes.map((p) => ({ id: p.id, kind: p.kind, label: p.label, outcome: 'missing' }))
      ),
    ]);
    assert.equal(summary.total, 3);
    assert.equal(summary.applied, 1);
    assert.equal(summary.manualVerify, 1);
    assert.equal(summary.missing, 1);
    assert.equal(summary.actionNeeded, 1);
    assert.equal(summary.overallHealth, 'critical');
    assert.deepEqual(summary.pendingNumbers, ['022']);
    assert.equal(summary.nextRecommended?.meta.number, '022');
  });
});

describe('SQL helpers', () => {
  it('bundles multiple pending SQL migrations cleanly in order', () => {
    const out = formatPendingSqlBundle([
      { number: '020', filename: 'a.sql', sql: 'select 1;' },
      { number: '022', filename: 'b.sql', sql: 'select 2;' },
    ]);
    assert.ok(out.includes('Included (2): 020, 022'));
    assert.ok(out.includes('Migration 020: a.sql'));
    assert.ok(out.includes('Migration 022: b.sql'));
    assert.ok(out.indexOf('select 1;') < out.indexOf('select 2;'));
  });

  it('keeps Verification SQL strictly read-only and covers triggers, 020 body, bucket, 023 RPC/v2 check, and grade rows', () => {
    const sql = buildVerificationSqlQuery().toLowerCase();
    assert.ok(sql.includes('information_schema.tables'));
    assert.ok(sql.includes('pg_policies'));
    assert.ok(sql.includes('pg_trigger'));
    assert.ok(sql.includes('storage.buckets'));
    assert.ok(sql.includes('migration_020_check'));
    assert.ok(sql.includes('raw_user_meta_data'));
    assert.ok(sql.includes('migration_023_check'));
    assert.ok(sql.includes('migration_023_v2_ok'));
    assert.ok(sql.includes('admin_inspect_migrations'));
    assert.ok(sql.includes('grade_rows'));
    assert.equal(/\b(drop|truncate|delete\s+from|update\s+public|insert\s+into|alter\s+table)\b/.test(sql), false);
  });

  it('formats byte sizes compactly', () => {
    assert.equal(formatBytesCompact(512), '512 B');
    assert.equal(formatBytesCompact(2048), '2.0 KB');
  });

  it('computes deterministic SQL content fingerprints that change when SQL changes', () => {
    const a = computeSqlContentFingerprint('select 1;');
    const b = computeSqlContentFingerprint('select 1;');
    const c = computeSqlContentFingerprint('select 2;');
    assert.equal(a, b);
    assert.equal(a.length, 8);
    assert.notEqual(a, c);
  });
});

describe('evaluateFromInspectorSnapshot (Migration 023)', () => {
  function makeFullSnapshot(): MigrationInspectorSnapshot {
    const tables: Record<string, boolean> = {};
    const columns: Record<string, boolean> = {};
    const functions: Record<string, boolean> = {};
    const settingsKeys = new Set<string>();

    for (const meta of MIGRATION_REGISTRY) {
      for (const p of meta.probes) {
        if (p.kind === 'table' && p.table) tables[p.table] = true;
        if (p.kind === 'column' && p.table && p.column) columns[`${p.table}.${p.column}`] = true;
        if (p.kind === 'rpc' && p.rpcName) functions[p.rpcName] = true;
        if (p.kind === 'setting' && p.settingKey) settingsKeys.add(p.settingKey);
      }
    }

    return {
      tables,
      columns,
      functions,
      triggers: {
        trg_assign_betonhisab_public_id: true,
        trg_prevent_user_privilege_escalation: true,
        trg_prevent_admin_role_self_escalation: true,
        trg_prevent_audit_log_mutation: true,
        trg_support_ticket_first_response: true,
      },
      app_settings_keys: [...settingsKeys],
      checks: {
        migration_010_ok: true,
        migration_014_ok: true,
        migration_016_ok: true,
        migration_019_bucket_ok: true,
        migration_020_ok: true,
        migration_021_ok: true,
        migration_022_constraint_ok: true,
        migration_023_v2_ok: true,
        inspector_version: 2,
        grade_2023_count: 4,
        grade_2026_count: 4,
      },
      checked_at: '2026-12-27T00:00:00.000Z',
    };
  }

  it('marks all 22 migrations applied with zero manual_verify when snapshot passes', () => {
    const results = evaluateFromInspectorSnapshot(makeFullSnapshot());
    const summary = buildMigrationSummary(results);
    assert.equal(summary.total, MIGRATION_REGISTRY.length);
    assert.equal(summary.applied, MIGRATION_REGISTRY.length);
    assert.equal(summary.manualVerify, 0);
    assert.equal(summary.actionNeeded, 0);
    assert.equal(summary.overallHealth, 'healthy');
  });

  it('flags partial on 022 when CHECK constraint or trigger is missing', () => {
    const snap = makeFullSnapshot();
    snap.checks.migration_022_constraint_ok = false;
    snap.triggers.trg_support_ticket_first_response = false;
    const results = evaluateFromInspectorSnapshot(snap);
    const r022 = results.find((r) => r.meta.number === '022')!;
    assert.equal(r022.status, 'partial');
    assert.equal(r022.missingItems.length, 2);
  });

  it('flags missing on 016, 020, and 021 accurately from server checks', () => {
    const snap = makeFullSnapshot();
    snap.checks.migration_016_ok = false;
    snap.checks.migration_020_ok = false;
    snap.checks.migration_021_ok = false;
    const results = evaluateFromInspectorSnapshot(snap);
    assert.equal(results.find((r) => r.meta.number === '016')?.status, 'missing');
    assert.equal(results.find((r) => r.meta.number === '020')?.status, 'missing');
    assert.equal(results.find((r) => r.meta.number === '021')?.status, 'missing');
  });

  it('exposes optional 019 bucket detail clearly when absent', () => {
    const snap = makeFullSnapshot();
    snap.checks.migration_019_bucket_ok = false;
    const results = evaluateFromInspectorSnapshot(snap);
    const r019 = results.find((r) => r.meta.number === '019')!;
    assert.equal(r019.status, 'partial');
    assert.ok(r019.missingItems[0]?.detail?.includes('Optional bucket missing'));
  });

  it('keeps optional missing Migration 023 out of critical actionNeeded/pendingNumbers', () => {
    const m001 = MIGRATION_REGISTRY.find((m) => m.number === '001')!;
    const m023 = MIGRATION_REGISTRY.find((m) => m.number === '023')!;
    const summary = buildMigrationSummary([
      evaluateMigrationStatus(m001, [{ id: 't:users', kind: 'table', label: 'users', outcome: 'ok' }]),
      evaluateMigrationStatus(m023, [{ id: 'rpc:admin_inspect_migrations', kind: 'rpc', label: 'rpc.admin_inspect_migrations()', outcome: 'missing' }]),
    ]);
    assert.equal(summary.missing, 1);
    assert.equal(summary.actionNeeded, 0);
    assert.deepEqual(summary.pendingNumbers, []);
    assert.deepEqual(summary.optionalPendingNumbers, ['023']);
    assert.equal(summary.overallHealth, 'healthy');
  });

  it('flags already-installed Migration 023 as outdated when v2 self-check flag is absent', () => {
    const snap = makeFullSnapshot();
    delete snap.checks.migration_023_v2_ok;
    delete snap.checks.inspector_version;
    const results = evaluateFromInspectorSnapshot(snap);
    const r023 = results.find((r) => r.meta.number === '023')!;
    assert.equal(r023.status, 'outdated');
    assert.equal(r023.passedCount, 1);
    assert.equal(r023.totalCount, 2);

    const summary = buildMigrationSummary(results);
    assert.equal(summary.outdated, 1);
    assert.equal(summary.actionNeeded, 1);
    assert.deepEqual(summary.pendingNumbers, ['023']);
    assert.equal(summary.overallHealth, 'attention');
    assert.equal(summary.nextRecommended?.meta.number, '023');
  });

  it('explains v1 inspector limitation on Migration 020 without faking applied status', () => {
    const snap = makeFullSnapshot();
    delete snap.checks.migration_023_v2_ok;
    snap.checks.migration_020_ok = false;
    const results = evaluateFromInspectorSnapshot(snap);
    const r020 = results.find((r) => r.meta.number === '020')!;
    assert.equal(r020.status, 'missing');
    assert.ok(r020.probeResults[0]?.detail?.includes('Outdated #023 v1'));
  });
});
