import type { AdminRole } from '../types/admin';

export const ADMIN_ROLES: ReadonlyArray<AdminRole> = [
  'super_admin',
  'admin',
  'support_admin',
  'content_manager',
  'auditor',
];

export type AdminPermission =
  | 'view_dashboard'
  | 'view_users'
  | 'manage_users'
  | 'manage_settings'
  | 'manage_reference_data'
  | 'manage_notifications'
  | 'manage_content'
  | 'manage_ads'
  | 'view_support'
  | 'manage_support'
  | 'view_system_health'
  | 'view_audit_logs'
  | 'manage_admin_roles';

const ROLE_PERMISSION_MAP: Record<AdminRole, ReadonlySet<AdminPermission>> = {
  super_admin: new Set<AdminPermission>([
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
  ]),
  admin: new Set<AdminPermission>([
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
  ]),
  support_admin: new Set<AdminPermission>([
    'view_dashboard',
    'view_users',
    'view_support',
    'manage_support',
    'view_system_health',
  ]),
  content_manager: new Set<AdminPermission>([
    'view_dashboard',
    'manage_notifications',
    'manage_content',
    'manage_ads',
  ]),
  auditor: new Set<AdminPermission>([
    'view_dashboard',
    'view_users',
    'view_support',
    'view_system_health',
    'view_audit_logs',
  ]),
};

export function hasAdminPermission(
  role: AdminRole | null | undefined,
  permission: AdminPermission
): boolean {
  if (!role) return false;
  return ROLE_PERMISSION_MAP[role]?.has(permission) ?? false;
}

export function isValidAdminRole(value: unknown): value is AdminRole {
  return typeof value === 'string' && (ADMIN_ROLES as ReadonlyArray<string>).includes(value);
}

/**
 * Resolves whether an authenticated session is authorized for Admin Panel routes.
 * Never trusts client-provided email strings alone — requires server-verified role & non-banned state.
 */
export function resolveAdminRouteAccess(params: {
  hasSession: boolean;
  isAdmin: boolean;
  adminRole: AdminRole | null;
  isBanned: boolean;
  requiredPermission?: AdminPermission;
}): 'allow' | 'redirect_login' | 'deny_banned' | 'deny_unauthorized' | 'deny_permission' {
  if (!params.hasSession) return 'redirect_login';
  if (params.isBanned) return 'deny_banned';
  if (!params.isAdmin || !params.adminRole) return 'deny_unauthorized';
  if (params.requiredPermission && !hasAdminPermission(params.adminRole, params.requiredPermission)) {
    return 'deny_permission';
  }
  return 'allow';
}

/**
 * Sanitizes CSV cell values against spreadsheet formula injection (`=`, `+`, `-`, `@`, tab, CR).
 */
export function escapeCsvCell(value: unknown): string {
  const raw =
    value === null || value === undefined
      ? ''
      : typeof value === 'object'
        ? JSON.stringify(value)
        : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildCsvDocument(headers: string[], rows: unknown[][]): string {
  const headerLine = headers.map((h) => escapeCsvCell(h)).join(',');
  const dataLines = rows.map((r) => r.map((cell) => escapeCsvCell(cell)).join(','));
  return [headerLine, ...dataLines].join('\n');
}

export function sanitizeAdminSafeUrl(raw: string | undefined, allowRelative = true): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  if (allowRelative && trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
    return '';
  } catch {
    return '';
  }
}

export function getAdminRoleLabel(role: AdminRole | null | undefined, isBn: boolean): string {
  switch (role) {
    case 'super_admin':
      return isBn ? 'সুপার অ্যাডমিন' : 'Super Admin';
    case 'admin':
      return isBn ? 'অ্যাডমিন' : 'Admin';
    case 'support_admin':
      return isBn ? 'সাপোর্ট অ্যাডমিন' : 'Support Admin';
    case 'content_manager':
      return isBn ? 'কনটেন্ট ম্যানেজার' : 'Content Manager';
    case 'auditor':
      return isBn ? 'অডিটর (রিড-অনলি)' : 'Read-only Auditor';
    default:
      return isBn ? 'অননুমোদিত' : 'Unauthorized';
  }
}
