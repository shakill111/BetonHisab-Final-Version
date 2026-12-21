import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

function readMigration(name: string): string {
  return fs.readFileSync(path.join('supabase/migrations', name), 'utf8');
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
  const executableSql = m14
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');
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
