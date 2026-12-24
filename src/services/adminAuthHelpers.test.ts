import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ADMIN_ROLES,
  buildCsvDocument,
  escapeCsvCell,
  getAdminRoleLabel,
  hasAdminPermission,
  isValidAdminRole,
  resolveAdminRouteAccess,
  sanitizeAdminSafeUrl,
  type AdminPermission,
} from './adminAuthHelpers';

test('adminAuthHelpers: validates exact 5 RBAC roles and rejects unknown values', () => {
  assert.deepEqual(ADMIN_ROLES, [
    'super_admin',
    'admin',
    'support_admin',
    'content_manager',
    'auditor',
  ]);
  for (const role of ADMIN_ROLES) {
    assert.equal(isValidAdminRole(role), true);
  }
  assert.equal(isValidAdminRole('worker'), false);
  assert.equal(isValidAdminRole('owner'), false);
  assert.equal(isValidAdminRole(''), false);
  assert.equal(isValidAdminRole(null), false);
  assert.equal(isValidAdminRole(undefined), false);
});

test('adminAuthHelpers: enforces strict least-privilege RBAC matrix per role', () => {
  const allPermissions: AdminPermission[] = [
    'view_dashboard',
    'view_users',
    'manage_users',
    'manage_settings',
    'manage_reference_data',
    'manage_notifications',
    'manage_content',
    'manage_ads',
    'view_support',
    'manage_support',
    'view_system_health',
    'view_audit_logs',
    'manage_admin_roles',
  ];

  // super_admin has every permission
  for (const perm of allPermissions) {
    assert.equal(hasAdminPermission('super_admin', perm), true);
  }

  // admin has operational permissions except managing admin roles
  assert.equal(hasAdminPermission('admin', 'manage_admin_roles'), false);
  assert.equal(hasAdminPermission('admin', 'manage_settings'), true);
  assert.equal(hasAdminPermission('admin', 'manage_users'), true);
  assert.equal(hasAdminPermission('admin', 'view_audit_logs'), true);

  // support_admin cannot alter settings, ads, reference data, or admin roles
  assert.equal(hasAdminPermission('support_admin', 'view_support'), true);
  assert.equal(hasAdminPermission('support_admin', 'manage_support'), true);
  assert.equal(hasAdminPermission('support_admin', 'view_users'), true);
  assert.equal(hasAdminPermission('support_admin', 'manage_users'), false);
  assert.equal(hasAdminPermission('support_admin', 'manage_settings'), false);
  assert.equal(hasAdminPermission('support_admin', 'manage_ads'), false);
  assert.equal(hasAdminPermission('support_admin', 'manage_admin_roles'), false);

  // content_manager can manage notifications/content/ads only (plus dashboard)
  assert.equal(hasAdminPermission('content_manager', 'manage_content'), true);
  assert.equal(hasAdminPermission('content_manager', 'manage_notifications'), true);
  assert.equal(hasAdminPermission('content_manager', 'manage_ads'), true);
  assert.equal(hasAdminPermission('content_manager', 'view_users'), false);
  assert.equal(hasAdminPermission('content_manager', 'view_audit_logs'), false);
  assert.equal(hasAdminPermission('content_manager', 'manage_admin_roles'), false);

  // auditor is strictly read-only
  assert.equal(hasAdminPermission('auditor', 'view_dashboard'), true);
  assert.equal(hasAdminPermission('auditor', 'view_users'), true);
  assert.equal(hasAdminPermission('auditor', 'view_support'), true);
  assert.equal(hasAdminPermission('auditor', 'view_system_health'), true);
  assert.equal(hasAdminPermission('auditor', 'view_audit_logs'), true);
  assert.equal(hasAdminPermission('auditor', 'manage_users'), false);
  assert.equal(hasAdminPermission('auditor', 'manage_settings'), false);
  assert.equal(hasAdminPermission('auditor', 'manage_support'), false);
  assert.equal(hasAdminPermission('auditor', 'manage_content'), false);
  assert.equal(hasAdminPermission('auditor', 'manage_admin_roles'), false);

  // null/undefined always fail closed
  assert.equal(hasAdminPermission(null, 'view_dashboard'), false);
  assert.equal(hasAdminPermission(undefined, 'view_dashboard'), false);
});

test('adminAuthHelpers: resolveAdminRouteAccess enforces fail-closed authorization', () => {
  // No session -> redirect to login
  assert.equal(
    resolveAdminRouteAccess({
      hasSession: false,
      isAdmin: true,
      adminRole: 'super_admin',
      isBanned: false,
    }),
    'redirect_login'
  );

  // Banned account -> always deny even if role was super_admin
  assert.equal(
    resolveAdminRouteAccess({
      hasSession: true,
      isAdmin: true,
      adminRole: 'super_admin',
      isBanned: true,
    }),
    'deny_banned'
  );

  // Ordinary worker -> deny
  assert.equal(
    resolveAdminRouteAccess({
      hasSession: true,
      isAdmin: false,
      adminRole: null,
      isBanned: false,
    }),
    'deny_unauthorized'
  );

  // isAdmin flag without server role -> deny fail-closed
  assert.equal(
    resolveAdminRouteAccess({
      hasSession: true,
      isAdmin: true,
      adminRole: null,
      isBanned: false,
    }),
    'deny_unauthorized'
  );

  // Missing granular permission -> deny_permission
  assert.equal(
    resolveAdminRouteAccess({
      hasSession: true,
      isAdmin: true,
      adminRole: 'support_admin',
      isBanned: false,
      requiredPermission: 'manage_admin_roles',
    }),
    'deny_permission'
  );

  // Authorized super_admin -> allow
  assert.equal(
    resolveAdminRouteAccess({
      hasSession: true,
      isAdmin: true,
      adminRole: 'super_admin',
      isBanned: false,
      requiredPermission: 'manage_admin_roles',
    }),
    'allow'
  );
});

test('adminAuthHelpers: CSV exporter neutralizes spreadsheet formula injection and escapes quotes', () => {
  assert.equal(escapeCsvCell('=CMD|"/C calc"!A0'), `"'=CMD|""/C calc""!A0"`);
  assert.equal(escapeCsvCell('+1+2'), `"'+1+2"`);
  assert.equal(escapeCsvCell('-100'), `"'-100"`);
  assert.equal(escapeCsvCell('@SUM(A1:A2)'), `"'@SUM(A1:A2)"`);
  assert.equal(escapeCsvCell('\t=1'), `"'\t=1"`);
  assert.equal(escapeCsvCell('\r=1'), `"'\r=1"`);
  assert.equal(escapeCsvCell('Safe Text, "quoted"'), `"Safe Text, ""quoted"""`);
  assert.equal(escapeCsvCell(null), `""`);
  assert.equal(escapeCsvCell(undefined), `""`);
  assert.equal(escapeCsvCell({ ok: true }), `"{""ok"":true}"`);

  const doc = buildCsvDocument(['Email', 'Note'], [['a@example.com', '=HYPERLINK("http://evil")']]);
  assert.equal(doc, `"Email","Note"\n"a@example.com","'=HYPERLINK(""http://evil"")"`);
});

test('adminAuthHelpers: sanitizeAdminSafeUrl blocks dangerous schemes while allowing http/https/relative', () => {
  assert.equal(sanitizeAdminSafeUrl('https://betonhisab.app/info'), 'https://betonhisab.app/info');
  assert.equal(sanitizeAdminSafeUrl('http://example.com'), 'http://example.com/');
  assert.equal(sanitizeAdminSafeUrl('/info'), '/info');
  assert.equal(sanitizeAdminSafeUrl('/info', false), '');
  assert.equal(sanitizeAdminSafeUrl('//evil.example/path'), '');
  assert.equal(sanitizeAdminSafeUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeAdminSafeUrl('JAVASCRIPT:alert(1)'), '');
  assert.equal(sanitizeAdminSafeUrl('data:text/html,<script>alert(1)</script>'), '');
  assert.equal(sanitizeAdminSafeUrl('vbscript:msgbox(1)'), '');
  assert.equal(sanitizeAdminSafeUrl(''), '');
});

test('adminAuthHelpers: role labels return clear English and Bangla strings', () => {
  assert.equal(getAdminRoleLabel('super_admin', false), 'Super Admin');
  assert.equal(getAdminRoleLabel('super_admin', true), 'সুপার অ্যাডমিন');
  assert.equal(getAdminRoleLabel('auditor', false), 'Read-only Auditor');
  assert.equal(getAdminRoleLabel('auditor', true), 'অডিটর (রিড-অনলি)');
  assert.equal(getAdminRoleLabel(null, false), 'Unauthorized');
  assert.equal(getAdminRoleLabel(null, true), 'অননুমোদিত');
});
