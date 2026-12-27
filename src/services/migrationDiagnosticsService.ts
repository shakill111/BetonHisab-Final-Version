import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  buildMigrationSummary,
  classifyPostgrestProbeError,
  evaluateFromInspectorSnapshot,
  evaluateMigrationStatus,
  MIGRATION_REGISTRY,
  type MigrationDiagnosticResult,
  type MigrationDiagnosticsSummary,
  type MigrationInspectorSnapshot,
  type MigrationProbeDef,
  type MigrationProbeResult,
} from '../utils/migrationDiagnostics';

/**
 * Lazy raw loaders for all SQL migrations in /supabase/migrations.
 * Zero bytes are downloaded by worker pages; SQL files load only when an admin
 * copies, views, or downloads them.
 */
const SQL_LOADERS = import.meta.glob<string>('../../supabase/migrations/*.sql', {
  query: '?raw',
  import: 'default',
});

const sqlCache = new Map<string, string>();

function findSqlLoader(filename: string): (() => Promise<string>) | undefined {
  const entry = Object.entries(SQL_LOADERS).find(([key]) =>
    key.endsWith(`/${filename}`)
  );
  return entry?.[1];
}

export async function loadMigrationSql(filename: string): Promise<string> {
  const cached = sqlCache.get(filename);
  if (cached !== undefined) return cached;

  const loader = findSqlLoader(filename);
  if (!loader) {
    throw new Error(`SQL file not found in bundle: ${filename}`);
  }
  const content = await loader();
  sqlCache.set(filename, content);
  return content;
}

export type MigrationVerificationSource = 'server_inspector' | 'client_probes';

export interface FullMigrationReport {
  supabaseConfigured: boolean;
  authReachable: boolean;
  verificationSource: MigrationVerificationSource;
  latencyMs: number | null;
  checkedAt: string;
  results: MigrationDiagnosticResult[];
  summary: MigrationDiagnosticsSummary;
}

async function runSingleProbe(probe: MigrationProbeDef): Promise<MigrationProbeResult> {
  if (!supabase) {
    return {
      id: probe.id,
      kind: probe.kind,
      label: probe.label,
      outcome: 'error',
      detail: 'Supabase client is not configured.',
    };
  }

  try {
    if (probe.kind === 'table' && probe.table) {
      const { error } = await supabase
        .from(probe.table)
        .select('*', { count: 'exact', head: true });
      const outcome = classifyPostgrestProbeError(error);
      return {
        id: probe.id,
        kind: probe.kind,
        label: probe.label,
        outcome,
        detail: error?.message,
      };
    }

    if (probe.kind === 'column' && probe.table && probe.column) {
      const { error } = await supabase
        .from(probe.table)
        .select(probe.column)
        .limit(0);
      const outcome = classifyPostgrestProbeError(error);
      return {
        id: probe.id,
        kind: probe.kind,
        label: probe.label,
        outcome,
        detail: error?.message,
      };
    }

    if (probe.kind === 'rpc' && probe.rpcName) {
      const { error } = await supabase.rpc(probe.rpcName, probe.rpcArgs ?? {});
      const outcome = classifyPostgrestProbeError(error);
      return {
        id: probe.id,
        kind: probe.kind,
        label: probe.label,
        outcome,
        detail: error?.message,
      };
    }

    if (probe.kind === 'setting' && probe.settingKey) {
      const { data, error } = await supabase
        .from('app_settings')
        .select('setting_key')
        .eq('setting_key', probe.settingKey)
        .maybeSingle();
      if (error) {
        return {
          id: probe.id,
          kind: probe.kind,
          label: probe.label,
          outcome: classifyPostgrestProbeError(error),
          detail: error.message,
        };
      }
      if (!data) {
        return {
          id: probe.id,
          kind: probe.kind,
          label: probe.label,
          outcome: 'missing',
          detail: `Seed row '${probe.settingKey}' not found in public.app_settings`,
        };
      }
      return {
        id: probe.id,
        kind: probe.kind,
        label: probe.label,
        outcome: 'ok',
      };
    }

    return {
      id: probe.id,
      kind: probe.kind,
      label: probe.label,
      outcome: 'error',
      detail: 'Invalid probe definition',
    };
  } catch (err) {
    return {
      id: probe.id,
      kind: probe.kind,
      label: probe.label,
      outcome: 'error',
      detail: err instanceof Error ? err.message : 'Unexpected probe error',
    };
  }
}

export async function runFullMigrationDiagnostics(): Promise<FullMigrationReport> {
  if (!isSupabaseConfigured || !supabase) {
    const emptyResults = MIGRATION_REGISTRY.map((meta) =>
      evaluateMigrationStatus(
        meta,
        meta.probes.map((p) => ({
          id: p.id,
          kind: p.kind,
          label: p.label,
          outcome: 'error',
          detail: 'Supabase is not configured.',
        }))
      )
    );
    return {
      supabaseConfigured: false,
      authReachable: false,
      verificationSource: 'client_probes',
      latencyMs: null,
      checkedAt: new Date().toISOString(),
      results: emptyResults,
      summary: buildMigrationSummary(emptyResults),
    };
  }

  const start = performance.now();
  const { error: authErr } = await supabase.auth.getSession();

  // Attempt single-call server-side catalog inspection (Migration 023) first.
  try {
    const { data: snapshot, error: inspectErr } = await supabase.rpc('admin_inspect_migrations');
    if (
      !inspectErr &&
      snapshot &&
      typeof snapshot === 'object' &&
      'tables' in snapshot &&
      'checks' in snapshot
    ) {
      const typedSnapshot = snapshot as MigrationInspectorSnapshot;
      const results = evaluateFromInspectorSnapshot(typedSnapshot);
      const latencyMs = Math.round(performance.now() - start);
      return {
        supabaseConfigured: true,
        authReachable: !authErr,
        verificationSource: 'server_inspector',
        latencyMs,
        checkedAt: typedSnapshot.checked_at || new Date().toISOString(),
        results,
        summary: buildMigrationSummary(results),
      };
    }
  } catch {
    // Fall back to direct PostgREST probes when Migration 023 is not yet applied.
  }

  // Fallback: direct PostgREST probes across migrations
  const results = await Promise.all(
    MIGRATION_REGISTRY.map(async (meta) => {
      if (meta.verifyMethod === 'policy_only' || meta.probes.length === 0) {
        return evaluateMigrationStatus(meta, []);
      }
      const probeResults = await Promise.all(meta.probes.map(runSingleProbe));
      return evaluateMigrationStatus(meta, probeResults);
    })
  );
  const latencyMs = Math.round(performance.now() - start);

  return {
    supabaseConfigured: true,
    authReachable: !authErr,
    verificationSource: 'client_probes',
    latencyMs,
    checkedAt: new Date().toISOString(),
    results,
    summary: buildMigrationSummary(results),
  };
}

/**
 * Full pending-migration alert summary for the AdminShell top banner.
 * Checks all directly verifiable migrations (001–023) once on entering /admin
 * so no required missing or partial migration is overlooked.
 */
export async function fetchQuickMigrationAlertSummary(): Promise<{
  checked: boolean;
  pendingNumbers: string[];
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { checked: false, pendingNumbers: [] };
  }
  const report = await runFullMigrationDiagnostics();
  return {
    checked: report.supabaseConfigured,
    pendingNumbers: report.summary.pendingNumbers,
  };
}
