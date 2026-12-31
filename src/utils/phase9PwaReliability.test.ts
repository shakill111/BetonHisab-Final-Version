import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  clearObsoleteShellCaches,
  evaluateConnectionState,
  evaluateOfflineMutationPolicy,
  getNetworkHealthSnapshot,
  hasAnyUnsavedWork,
  isChunkLoadError,
  retryDynamicImport,
  isIOSDevice,
  isPrivateSupabaseUrl,
  isShellCacheName,
  isStandaloneDisplayMode,
  recordCloudFailure,
  recordCloudSuccess,
  resetPwaBusesForTests,
  resolveOfflineAccessState,
  safelyReadStorage,
  safelyRemoveStorage,
  safelyWriteStorage,
  selectOwnerScopedReplayQueue,
  setUnsavedWorkFlag,
  shouldAutoReloadForUpdate,
} from './pwaLifecycle';
import { A2HS_SNOOZE_MS, shouldShowA2HSPrompt } from './a2hsEngine';

test('Phase 9 (1 & 2): Vite PWA config, HTML metadata, and icon assets are complete and accurate', () => {
  const viteCfg = fs.readFileSync('vite.config.ts', 'utf8');
  const html = fs.readFileSync('index.html', 'utf8');

  // Manifest identity & honest description (no stale 2023-only / 208-hour-universal claims)
  assert.ok(viteCfg.includes("id: '/'"));
  assert.ok(viteCfg.includes("start_url: '/'"));
  assert.ok(viteCfg.includes("scope: '/'"));
  assert.ok(viteCfg.includes("display: 'standalone'"));
  assert.ok(viteCfg.includes("registerType: 'prompt'"));
  assert.equal(viteCfg.includes('2023 minimum wage'), false);
  assert.equal(viteCfg.includes('208-hour'), false);
  assert.equal(html.includes('2023 minimum wage'), false);
  assert.equal(html.includes('208-hour'), false);
  assert.ok(html.includes('viewport-fit=cover'));
  assert.ok(html.includes('rel="apple-touch-icon"'));
  assert.ok(html.includes('apple-touch-icon.png'));

  // Required icon files exist and match declared PNG dimensions
  const expectedIcons: Array<{ path: string; width: number; height: number }> = [
    { path: 'public/pwa-192x192.png', width: 192, height: 192 },
    { path: 'public/pwa-512x512.png', width: 512, height: 512 },
    { path: 'public/pwa-maskable-512x512.png', width: 512, height: 512 },
    { path: 'public/apple-touch-icon.png', width: 180, height: 180 },
  ];
  for (const icon of expectedIcons) {
    assert.ok(fs.existsSync(icon.path), `Missing icon file: ${icon.path}`);
    const buf = fs.readFileSync(icon.path);
    assert.equal(buf.readUInt32BE(16), icon.width, `${icon.path} width mismatch`);
    assert.equal(buf.readUInt32BE(20), icon.height, `${icon.path} height mismatch`);
  }
  assert.ok(fs.existsSync('public/icon.svg'));
  assert.ok(fs.existsSync('public/brand-logo.png'));
});

test('Phase 9 (3, 4 & 5): Service worker excludes aistudio bloat and keeps Supabase endpoints NetworkOnly', () => {
  const viteCfg = fs.readFileSync('vite.config.ts', 'utf8');
  assert.ok(viteCfg.includes("globIgnores: ['**/assets/aistudio/**'"));
  assert.ok(viteCfg.includes("navigateFallback: 'index.html'"));
  assert.ok(viteCfg.includes("handler: 'NetworkOnly'"));
  assert.ok(viteCfg.includes('supabase'));
  assert.ok(viteCfg.includes('enabled: false')); // Production-only SW registration

  // Private Supabase URL classifier
  assert.equal(
    isPrivateSupabaseUrl('https://jqgwxdmoczqzlgxaftqz.supabase.co/rest/v1/attendance?select=*'),
    true
  );
  assert.equal(
    isPrivateSupabaseUrl('https://jqgwxdmoczqzlgxaftqz.supabase.co/auth/v1/token'),
    true
  );
  assert.equal(
    isPrivateSupabaseUrl('https://custom.domain.example/storage/v1/object/avatars/1.png'),
    true
  );
  assert.equal(isPrivateSupabaseUrl('https://fonts.googleapis.com/css2?family=Inter'), false);
  assert.equal(isPrivateSupabaseUrl('not-a-url'), false);

  // If production dist/ exists, assert actual generated manifest & SW
  if (fs.existsSync('dist/manifest.webmanifest') && fs.existsSync('dist/sw.js')) {
    const manifest = JSON.parse(fs.readFileSync('dist/manifest.webmanifest', 'utf8')) as {
      id?: string;
      start_url?: string;
      scope?: string;
      display?: string;
      short_name?: string;
      icons?: Array<{ src: string; sizes: string; purpose: string }>;
    };
    assert.equal(manifest.id, '/');
    assert.equal(manifest.start_url, '/');
    assert.equal(manifest.scope, '/');
    assert.equal(manifest.display, 'standalone');
    assert.ok((manifest.short_name ?? '').length <= 12);
    assert.ok(manifest.icons?.some((i) => i.sizes === '192x192' && i.purpose === 'any'));
    assert.ok(manifest.icons?.some((i) => i.sizes === '512x512' && i.purpose === 'any'));
    assert.ok(manifest.icons?.some((i) => i.sizes === '512x512' && i.purpose === 'maskable'));
    for (const icon of manifest.icons ?? []) {
      const builtPath = `dist${icon.src}`;
      assert.ok(fs.existsSync(builtPath), `Manifest icon missing in dist: ${builtPath}`);
    }

    const sw = fs.readFileSync('dist/sw.js', 'utf8');
    assert.equal(sw.includes('assets/aistudio/'), false, 'Unused aistudio screenshots must not be precached');
    assert.ok(sw.includes('NetworkOnly'), 'Supabase endpoints must use NetworkOnly');
    assert.ok(sw.includes('cleanupOutdatedCaches'));
  }
});

test('Phase 9 (6 & 7): Connection state distinguishes online, degraded (Supabase unreachable), and offline', () => {
  resetPwaBusesForTests();
  assert.equal(evaluateConnectionState({ browserOnline: true, supabaseUnreachable: false }), 'online');
  assert.equal(evaluateConnectionState({ browserOnline: true, supabaseUnreachable: true }), 'degraded');
  assert.equal(evaluateConnectionState({ browserOnline: false, supabaseUnreachable: false }), 'offline');
  assert.equal(evaluateConnectionState({ browserOnline: false, supabaseUnreachable: true }), 'offline');

  recordCloudFailure(1000);
  assert.equal(getNetworkHealthSnapshot().supabaseUnreachable, true);
  assert.equal(getNetworkHealthSnapshot().lastFailureAt, 1000);

  recordCloudSuccess();
  assert.equal(getNetworkHealthSnapshot().supabaseUnreachable, false);
  assert.equal(getNetworkHealthSnapshot().lastFailureAt, null);
});

test('Phase 9 (8, 9, 10, 11 & 12): Offline access state handles all 6 auth/cache/session modes safely', () => {
  assert.equal(
    resolveOfflineAccessState({
      browserOnline: true,
      hasVerifiedSession: true,
      hasScopedCache: true,
      sessionExpired: false,
      cloudFailed: false,
    }),
    'online_authenticated'
  );
  assert.equal(
    resolveOfflineAccessState({
      browserOnline: false,
      hasVerifiedSession: true,
      hasScopedCache: true,
      sessionExpired: false,
      cloudFailed: false,
    }),
    'offline_with_cache'
  );
  assert.equal(
    resolveOfflineAccessState({
      browserOnline: false,
      hasVerifiedSession: false,
      hasScopedCache: true,
      sessionExpired: false,
      cloudFailed: false,
    }),
    'offline_no_session'
  );
  assert.equal(
    resolveOfflineAccessState({
      browserOnline: false,
      hasVerifiedSession: true,
      hasScopedCache: true,
      sessionExpired: true,
      cloudFailed: false,
    }),
    'session_expired'
  );
  assert.equal(
    resolveOfflineAccessState({
      browserOnline: true,
      hasVerifiedSession: true,
      hasScopedCache: true,
      sessionExpired: false,
      cloudFailed: true,
    }),
    'online_cloud_error'
  );
  assert.equal(
    resolveOfflineAccessState({
      browserOnline: true,
      hasVerifiedSession: true,
      hasScopedCache: false,
      sessionExpired: false,
      cloudFailed: true,
      hydrationFailed: true,
    }),
    'hydration_error'
  );

  // Offline mutation policy forbids falsely claiming cloud writes offline
  assert.deepEqual(evaluateOfflineMutationPolicy({ isCloudUser: true, browserOnline: false }), {
    allowed: false,
    mode: 'blocked_offline',
  });
  assert.deepEqual(evaluateOfflineMutationPolicy({ isCloudUser: true, browserOnline: true }), {
    allowed: true,
    mode: 'cloud_live',
  });
  assert.deepEqual(evaluateOfflineMutationPolicy({ isCloudUser: false, browserOnline: false }), {
    allowed: true,
    mode: 'local_demo',
  });
});

test('Phase 9 (13, 14, 15 & 16): Install prompt, dismissal, standalone detection, and iOS/iPadOS detection', () => {
  assert.equal(isIOSDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 5), true);
  assert.equal(isIOSDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5), true);
  assert.equal(isIOSDevice('Mozilla/5.0 (Linux; Android 14; Pixel 8)', 5), false);
  assert.equal(isIOSDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0), false);

  assert.equal(
    isStandaloneDisplayMode({ appInstalledFlag: false, matchMediaStandalone: false, navigatorStandalone: false }),
    false
  );
  assert.equal(isStandaloneDisplayMode({ matchMediaStandalone: true }), true);
  assert.equal(isStandaloneDisplayMode({ navigatorStandalone: true }), true);
  assert.equal(isStandaloneDisplayMode({ appInstalledFlag: true }), true);

  const now = 1_700_000_000_000;
  // Unsupported browser (neither installable nor iOS)
  assert.equal(
    shouldShowA2HSPrompt({ visitCount: 5, isInstalled: false, isInstallable: false, isIOS: false, dismissedAt: null, nowMs: now }),
    false
  );
  // Dismissed snooze respected
  assert.equal(
    shouldShowA2HSPrompt({ visitCount: 5, isInstalled: false, isInstallable: true, isIOS: false, dismissedAt: now - 10_000, nowMs: now }),
    false
  );
  // Re-eligible after snooze expires
  assert.equal(
    shouldShowA2HSPrompt({ visitCount: 5, isInstalled: false, isInstallable: true, isIOS: false, dismissedAt: now - A2HS_SNOOZE_MS - 1, nowMs: now }),
    true
  );
});

test('Phase 9 (17, 18, 19 & 20): Update lifecycle protects unsaved input, prevents reload loops, and detects chunk errors', () => {
  resetPwaBusesForTests();
  assert.equal(hasAnyUnsavedWork(), false);
  setUnsavedWorkFlag('daily-log-sheet', true);
  assert.equal(hasAnyUnsavedWork(), true);
  assert.equal(
    shouldAutoReloadForUpdate({ hasUnsavedChanges: true, isSubmitting: false, alreadyReloadedForBuild: false }),
    false
  );
  assert.equal(
    shouldAutoReloadForUpdate({ hasUnsavedChanges: false, isSubmitting: true, alreadyReloadedForBuild: false }),
    false
  );
  assert.equal(
    shouldAutoReloadForUpdate({ hasUnsavedChanges: false, isSubmitting: false, alreadyReloadedForBuild: true }),
    false
  );
  setUnsavedWorkFlag('daily-log-sheet', false);
  assert.equal(hasAnyUnsavedWork(), false);
  assert.equal(
    shouldAutoReloadForUpdate({ hasUnsavedChanges: false, isSubmitting: false, alreadyReloadedForBuild: false }),
    true
  );

  // Stale chunk error detection
  assert.equal(isChunkLoadError(new Error('Failed to fetch dynamically imported module: /assets/ReportsPage.js')), true);
  assert.equal(isChunkLoadError(new TypeError('Importing a module script failed.')), true);
  assert.equal(isChunkLoadError(Object.assign(new Error('Loading chunk 42 failed.'), { name: 'ChunkLoadError' })), true);
  assert.equal(isChunkLoadError(new Error('Invalid OT hours')), false);
});

test('Phase 9 (21 & 22): Obsolete shell cache cleanup preserves non-shell caches and storage helpers survive quota errors', async () => {
  const deleted: string[] = [];
  const fakeCaches = {
    keys: async () => [
      'workbox-precache-v2-old',
      'workbox-precache-v2-current',
      'google-fonts-cache',
      'user-custom-non-shell',
    ],
    delete: async (name: string) => {
      deleted.push(name);
      return true;
    },
  };

  assert.equal(isShellCacheName('workbox-precache-v2-old'), true);
  assert.equal(isShellCacheName('user-custom-non-shell'), false);

  const removed = await clearObsoleteShellCaches(fakeCaches, {
    keepNames: new Set(['workbox-precache-v2-current']),
  });
  assert.deepEqual(removed, ['workbox-precache-v2-old', 'google-fonts-cache']);
  assert.equal(deleted.includes('workbox-precache-v2-current'), false);
  assert.equal(deleted.includes('user-custom-non-shell'), false);

  // Quota-exceeded / restricted storage safety
  const brokenStorage = {
    getItem: () => {
      throw new Error('SecurityError');
    },
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
    removeItem: () => {
      throw new Error('SecurityError');
    },
  };
  assert.equal(safelyReadStorage(brokenStorage, 'k'), null);
  assert.equal(safelyWriteStorage(brokenStorage, 'k', 'v'), false);
  assert.equal(safelyRemoveStorage(brokenStorage, 'k'), false);
});

test('Phase 9 (23, 24, 25, 26, 27 & 28): Lazy routes, dynamic PDF imports, owner-scoped replay dedupe, reduced motion, and honest copy', () => {
  const appSrc = fs.readFileSync('src/App.tsx', 'utf8');
  const paySlipSrc = fs.readFileSync('src/components/PaySlipView.tsx', 'utf8');
  const enJson = JSON.parse(fs.readFileSync('src/i18n/en.json', 'utf8')) as {
    common: { offlineBanner: string; cloudUnreachableBanner: string };
  };
  const bnJson = JSON.parse(fs.readFileSync('src/i18n/bn.json', 'utf8')) as {
    common: { offlineBanner: string; cloudUnreachableBanner: string };
  };

  // Lazy-loaded routes & reduced motion respected
  assert.ok(appSrc.includes('MotionConfig reducedMotion="user"'));
  assert.ok(appSrc.includes("lazy(() =>"));
  assert.ok(appSrc.includes('<OfflineIndicator />'));
  assert.ok(appSrc.includes('<PWAUpdateBanner />'));

  // Heavy PDF/image libraries remain dynamically imported on demand
  assert.ok(paySlipSrc.includes("import('html2canvas')"));
  assert.ok(paySlipSrc.includes("import('jspdf')"));

  // Honest offline banner copy (does NOT falsely claim cloud writes are saved offline)
  assert.equal(enJson.common.offlineBanner.includes('Changes are saved locally'), false);
  assert.ok(enJson.common.offlineBanner.toLowerCase().includes('cached'));
  assert.ok(bnJson.common.offlineBanner.includes('আগের সংরক্ষিত'));
  assert.ok(enJson.common.cloudUnreachableBanner.length > 0);
  assert.ok(bnJson.common.cloudUnreachableBanner.length > 0);

  // Owner-scoped replay queue strictly blocks cross-user replay and deduplicates
  const queue = [
    { id: '1', userId: 'user-a', dedupeKey: '2026-12-20', createdAt: 20 },
    { id: '2', userId: 'user-b', dedupeKey: '2026-12-20', createdAt: 10 },
    { id: '3', userId: 'user-a', dedupeKey: '2026-12-20', createdAt: 5 },
    { id: '4', userId: 'user-a', dedupeKey: '2026-12-21', createdAt: 30 },
  ];
  assert.deepEqual(
    selectOwnerScopedReplayQueue(queue, 'user-a').map((x) => x.id),
    ['3', '4']
  );
  assert.deepEqual(selectOwnerScopedReplayQueue(queue, null), []);
});

test('Phase 9.2: retryDynamicImport recovers from transient dynamic import failures and fast-fails non-chunk errors', async () => {
  // 1) Succeeds on first attempt without retrying
  let calls = 0;
  const ok = await retryDynamicImport(
    async () => {
      calls += 1;
      return 'loaded';
    },
    { retries: 2, delayMs: 0 }
  );
  assert.equal(ok, 'loaded');
  assert.equal(calls, 1);

  // 2) Recovers after transient dynamic import failure
  let flakyCalls = 0;
  const recovered = await retryDynamicImport(
    async () => {
      flakyCalls += 1;
      if (flakyCalls < 2) {
        throw new TypeError(
          'Failed to fetch dynamically imported module: /src/pages/SalaryPage.tsx'
        );
      }
      return 'salary-module';
    },
    { retries: 2, delayMs: 0 }
  );
  assert.equal(recovered, 'salary-module');
  assert.equal(flakyCalls, 2);

  // 3) Does NOT retry non-chunk errors
  let logicCalls = 0;
  await assert.rejects(
    () =>
      retryDynamicImport(
        async () => {
          logicCalls += 1;
          throw new Error('Unexpected syntax bug');
        },
        { retries: 2, delayMs: 0 }
      ),
    /Unexpected syntax bug/
  );
  assert.equal(logicCalls, 1);

  // 4) Rethrows after exhausting retries
  let exhaustedCalls = 0;
  await assert.rejects(
    () =>
      retryDynamicImport(
        async () => {
          exhaustedCalls += 1;
          throw new TypeError('Failed to fetch dynamically imported module: /assets/chunk.js');
        },
        { retries: 2, delayMs: 0 }
      ),
    /Failed to fetch dynamically imported module/
  );
  assert.equal(exhaustedCalls, 3);
});
