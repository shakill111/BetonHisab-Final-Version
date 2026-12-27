/**
 * Pure, deterministic A-to-Z Admin Panel diagnostics engine, 32-section catalog,
 * BetonHisab design/architecture spec, and structured EN/BN Fix-Prompt generator.
 * Decoupled from React and Supabase so every rule is unit-testable and uses zero fake data.
 */

import type {
  AccountDeletionRequestRecord,
  AdAnalyticsSummary,
  AdminAuditLog,
  AdminGradeRecord,
  AdminRoleRecord,
  AppFeatureFlag,
  AppSettingRecord,
  AppVersionPolicy,
  ContentItem,
  PlatformDesignation,
  PlatformHoliday,
  PlatformStats,
  SupportTicket,
  SystemErrorLog,
  SystemHealthReport,
} from '../types/admin';
import type { AdPlacement, AppNotification, Company, Helpline } from '../types/rmg';
import type { FullMigrationReport } from '../services/migrationDiagnosticsService';

export type DiagnosticSeverity = 'critical' | 'warning' | 'info';

export type DiagnosticDomain =
  | 'overview'
  | 'database'
  | 'settings'
  | 'support'
  | 'users'
  | 'payroll'
  | 'content'
  | 'security';

export type SectionHealthStatus =
  | 'healthy'
  | 'critical'
  | 'warning'
  | 'info'
  | 'skipped'
  | 'unverified';

export interface AdminSectionMeta {
  serial: number;
  route: string;
  groupBn: string;
  groupEn: string;
  labelBn: string;
  labelEn: string;
  domain: DiagnosticDomain;
  permission?: string;
  sourceFile: string;
}

/**
 * Exact 32-section catalog synchronized 1:1 with NAV_GROUPS in AdminShell.tsx.
 */
export const ADMIN_SECTION_CATALOG: readonly AdminSectionMeta[] = [
  { serial: 1, route: '/admin', groupBn: 'সংক্ষিপ্তসার', groupEn: 'Overview', labelBn: 'ড্যাশবোর্ড', labelEn: 'Dashboard', domain: 'overview', sourceFile: 'src/pages/admin/AdminDashboardPage.tsx' },

  { serial: 2, route: '/admin/users', groupBn: 'ইউজার ব্যবস্থাপনা', groupEn: 'Users', labelBn: 'সকল ইউজার', labelEn: 'All Users', domain: 'users', permission: 'view_users', sourceFile: 'src/pages/admin/AdminUsersPage.tsx' },
  { serial: 3, route: '/admin/users/active', groupBn: 'ইউজার ব্যবস্থাপনা', groupEn: 'Users', labelBn: 'সক্রিয় ইউজার', labelEn: 'Active Users', domain: 'users', permission: 'view_users', sourceFile: 'src/pages/admin/AdminUsersPage.tsx' },
  { serial: 4, route: '/admin/users/suspended', groupBn: 'ইউজার ব্যবস্থাপনা', groupEn: 'Users', labelBn: 'স্থগিত ইউজার', labelEn: 'Suspended Users', domain: 'users', permission: 'view_users', sourceFile: 'src/pages/admin/AdminUsersPage.tsx' },
  { serial: 5, route: '/admin/users/deletions', groupBn: 'ইউজার ব্যবস্থাপনা', groupEn: 'Users', labelBn: 'ডিলিট রিকোয়েস্ট কিউ', labelEn: 'Deletion Queue', domain: 'users', permission: 'view_users', sourceFile: 'src/pages/admin/AdminUsersPage.tsx' },

  { serial: 6, route: '/admin/settings', groupBn: 'অ্যাপ্লিকেশন', groupEn: 'Application', labelBn: 'সাধারণ সেটিংস', labelEn: 'General Settings', domain: 'settings', permission: 'manage_settings', sourceFile: 'src/pages/admin/AdminSettingsPage.tsx' },
  { serial: 7, route: '/admin/settings/branding', groupBn: 'অ্যাপ্লিকেশন', groupEn: 'Application', labelBn: 'ব্র্যান্ডিং', labelEn: 'Branding', domain: 'settings', permission: 'manage_settings', sourceFile: 'src/pages/admin/AdminSettingsPage.tsx' },
  { serial: 8, route: '/admin/settings/features', groupBn: 'অ্যাপ্লিকেশন', groupEn: 'Application', labelBn: 'ফিচার কন্ট্রোল', labelEn: 'Feature Controls', domain: 'settings', permission: 'manage_settings', sourceFile: 'src/pages/admin/AdminSettingsPage.tsx' },
  { serial: 9, route: '/admin/settings/registration', groupBn: 'অ্যাপ্লিকেশন', groupEn: 'Application', labelBn: 'রেজিস্ট্রেশন', labelEn: 'Registration', domain: 'settings', permission: 'manage_settings', sourceFile: 'src/pages/admin/AdminSettingsPage.tsx' },
  { serial: 10, route: '/admin/settings/maintenance', groupBn: 'অ্যাপ্লিকেশন', groupEn: 'Application', labelBn: 'মেইনটেন্যান্স', labelEn: 'Maintenance', domain: 'settings', permission: 'manage_settings', sourceFile: 'src/pages/admin/AdminSettingsPage.tsx' },
  { serial: 11, route: '/admin/settings/version', groupBn: 'অ্যাপ্লিকেশন', groupEn: 'Application', labelBn: 'ভার্সন কন্ট্রোল', labelEn: 'Version Control', domain: 'settings', permission: 'manage_settings', sourceFile: 'src/pages/admin/AdminSettingsPage.tsx' },

  { serial: 12, route: '/admin/rmg/companies', groupBn: 'RMG ও পে-রোল', groupEn: 'RMG & Payroll', labelBn: 'কোম্পানি / কারখানা', labelEn: 'Companies', domain: 'payroll', permission: 'manage_reference_data', sourceFile: 'src/pages/admin/AdminRmgPayrollPage.tsx' },
  { serial: 13, route: '/admin/rmg/designations', groupBn: 'RMG ও পে-রোল', groupEn: 'RMG & Payroll', labelBn: 'পদবি তালিকা', labelEn: 'Designations', domain: 'payroll', permission: 'manage_reference_data', sourceFile: 'src/pages/admin/AdminRmgPayrollPage.tsx' },
  { serial: 14, route: '/admin/rmg/grades', groupBn: 'RMG ও পে-রোল', groupEn: 'RMG & Payroll', labelBn: 'মজুরি গ্রেড', labelEn: 'Wage Grades', domain: 'payroll', permission: 'manage_reference_data', sourceFile: 'src/pages/admin/AdminRmgPayrollPage.tsx' },
  { serial: 15, route: '/admin/rmg/policies', groupBn: 'RMG ও পে-রোল', groupEn: 'RMG & Payroll', labelBn: 'কাজের নিয়মাবলি', labelEn: 'Work Rules', domain: 'payroll', permission: 'manage_reference_data', sourceFile: 'src/pages/admin/AdminRmgPayrollPage.tsx' },
  { serial: 16, route: '/admin/rmg/holidays', groupBn: 'RMG ও পে-রোল', groupEn: 'RMG & Payroll', labelBn: 'সরকারি ছুটি', labelEn: 'Holidays', domain: 'payroll', permission: 'manage_reference_data', sourceFile: 'src/pages/admin/AdminRmgPayrollPage.tsx' },

  { serial: 17, route: '/admin/notifications', groupBn: 'যোগাযোগ ও কন্টেন্ট', groupEn: 'Communication', labelBn: 'নোটিফিকেশন', labelEn: 'Notifications', domain: 'content', permission: 'manage_notifications', sourceFile: 'src/pages/admin/AdminCommunicationPage.tsx' },
  { serial: 18, route: '/admin/content', groupBn: 'যোগাযোগ ও কন্টেন্ট', groupEn: 'Communication', labelBn: 'কন্টেন্ট / CMS', labelEn: 'Content', domain: 'content', permission: 'manage_content', sourceFile: 'src/pages/admin/AdminCommunicationPage.tsx' },
  { serial: 19, route: '/admin/helplines', groupBn: 'যোগাযোগ ও কন্টেন্ট', groupEn: 'Communication', labelBn: 'হেল্পলাইন', labelEn: 'Helplines', domain: 'content', permission: 'manage_content', sourceFile: 'src/pages/admin/AdminCommunicationPage.tsx' },

  { serial: 20, route: '/admin/ads', groupBn: 'মনিটাইজেশন', groupEn: 'Monetization', labelBn: 'বিজ্ঞাপন', labelEn: 'Ads', domain: 'content', permission: 'manage_ads', sourceFile: 'src/pages/admin/AdminAdsPage.tsx' },

  { serial: 21, route: '/admin/support', groupBn: 'সাপোর্ট', groupEn: 'Support', labelBn: 'সাপোর্ট টিকেট', labelEn: 'Support Tickets', domain: 'support', permission: 'view_support', sourceFile: 'src/pages/admin/AdminSupportPage.tsx' },
  { serial: 22, route: '/admin/support/feedback', groupBn: 'সাপোর্ট', groupEn: 'Support', labelBn: 'ফিডব্যাক', labelEn: 'Feedback', domain: 'support', permission: 'view_support', sourceFile: 'src/pages/admin/AdminSupportPage.tsx' },
  { serial: 23, route: '/admin/support/bugs', groupBn: 'সাপোর্ট', groupEn: 'Support', labelBn: 'বাগ রিপোর্ট', labelEn: 'Bug Reports', domain: 'support', permission: 'view_support', sourceFile: 'src/pages/admin/AdminSupportPage.tsx' },

  { serial: 24, route: '/admin/system/diagnostics', groupBn: 'সিস্টেম', groupEn: 'System', labelBn: 'A-to-Z অডিট', labelEn: 'A-to-Z Audit', domain: 'database', permission: 'view_system_health', sourceFile: 'src/components/admin/AdminDiagnosticsPanel.tsx' },
  { serial: 25, route: '/admin/system/health', groupBn: 'সিস্টেম', groupEn: 'System', labelBn: 'সিস্টেম হেলথ', labelEn: 'System Health', domain: 'database', permission: 'view_system_health', sourceFile: 'src/pages/admin/AdminSystemPage.tsx' },
  { serial: 26, route: '/admin/system/database', groupBn: 'সিস্টেম', groupEn: 'System', labelBn: 'ডাটাবেস স্ট্যাটাস', labelEn: 'Database Status', domain: 'database', permission: 'view_system_health', sourceFile: 'src/pages/admin/AdminSystemPage.tsx' },
  { serial: 27, route: '/admin/system/migrations', groupBn: 'সিস্টেম', groupEn: 'System', labelBn: 'SQL ও মাইগ্রেশন', labelEn: 'SQL & Migrations', domain: 'database', permission: 'view_system_health', sourceFile: 'src/components/admin/AdminMigrationsPanel.tsx' },
  { serial: 28, route: '/admin/system/security', groupBn: 'সিস্টেম', groupEn: 'System', labelBn: 'নিরাপত্তা', labelEn: 'Security Overview', domain: 'security', permission: 'view_system_health', sourceFile: 'src/pages/admin/AdminSystemPage.tsx' },
  { serial: 29, route: '/admin/system/audit', groupBn: 'সিস্টেম', groupEn: 'System', labelBn: 'অডিট লগ', labelEn: 'Audit Logs', domain: 'security', permission: 'view_audit_logs', sourceFile: 'src/pages/admin/AdminSystemPage.tsx' },

  { serial: 30, route: '/admin/account/profile', groupBn: 'অ্যাডমিন', groupEn: 'Admin', labelBn: 'অ্যাডমিন প্রোফাইল', labelEn: 'Admin Profile', domain: 'security', sourceFile: 'src/pages/admin/AdminAccountPage.tsx' },
  { serial: 31, route: '/admin/account/access', groupBn: 'অ্যাডমিন', groupEn: 'Admin', labelBn: 'অ্যাডমিন অ্যাক্সেস', labelEn: 'Admin Access', domain: 'security', permission: 'manage_admin_roles', sourceFile: 'src/pages/admin/AdminAccountPage.tsx' },
  { serial: 32, route: '/admin/account/security', groupBn: 'অ্যাডমিন', groupEn: 'Admin', labelBn: 'পাসওয়ার্ড ও নিরাপত্তা', labelEn: 'Password & Security', domain: 'security', sourceFile: 'src/pages/admin/AdminAccountPage.tsx' },
];

/**
 * Canonical BetonHisab Brand, Admin Console Design System, and Architecture Spec
 * embedded in Fix Prompts and shown on the System Spec tab.
 */
export const BETONHISAB_SYSTEM_SPEC = {
  appName: 'BetonHisab (বেতন হিসাব)',
  purpose: 'Personal mobile-first RMG worker salary, attendance, overtime, leave, payslip, and employment-record PWA',
  workerBrandColors: [
    { name: 'Graphite Black', hex: '#0B0D0E' },
    { name: 'Neon Lime Green', hex: '#39FF14' },
    { name: 'Pure White', hex: '#FFFFFF' },
    { name: 'Default Worker Accent', hex: '#B8FF35' },
  ],
  adminPalette: [
    { name: 'Base Canvas', hex: '#09090B' },
    { name: 'Card Surface', hex: '#141418' },
    { name: 'Border Hairline', hex: '#232329' },
    { name: 'Primary Accent (Red)', hex: '#E5484D' },
    { name: 'Success', hex: '#30A46C' },
    { name: 'Warning', hex: '#E5A000' },
    { name: 'Info', hex: '#3B82F6' },
  ],
  stack: 'React + Vite + Tailwind CSS v4 + TypeScript + i18next (BN/EN) + Supabase (PostgreSQL + RLS + RPC)',
  keyFiles: [
    'src/components/admin/AdminShell.tsx',
    'src/components/admin/AdminUI.tsx',
    'src/services/adminService.ts',
    'src/data/adminDefaults.ts',
    'src/utils/migrationDiagnostics.ts',
    'src/utils/adminDiagnostics.ts',
    'supabase/migrations/20261227_023_admin_migration_inspector.sql',
  ],
} as const;

export interface AdminRuntimeIntegrity {
  secureContext: boolean;
  localStorageOk: boolean;
  adminRadiusTokenOk: boolean;
  viewportWidth: number;
  scrollWidth: number;
  overflowOk: boolean;
  metaTitle: string;
  metaTitleOk: boolean;
  metaDescOk: boolean;
}

export interface AdminDiagnosticFinding {
  id: string;
  domain: DiagnosticDomain;
  severity: DiagnosticSeverity;
  titleBn: string;
  titleEn: string;
  detailBn: string;
  detailEn: string;
  actionBn: string;
  actionEn: string;
  route: string;
  routeLabelBn: string;
  routeLabelEn: string;
  sourceFile?: string;
}

export interface AdminProbeFailure {
  domain: DiagnosticDomain;
  route: string;
  labelBn: string;
  labelEn: string;
  message: string;
}

export interface AdminSectionStatusRow {
  meta: AdminSectionMeta;
  status: SectionHealthStatus;
  findingCount: number;
  highestSeverity: DiagnosticSeverity | null;
}

export interface AdminDiagnosticsInput {
  nowIso?: string;
  checkedDomains: DiagnosticDomain[];
  skippedDomains?: DiagnosticDomain[];
  probeFailures?: AdminProbeFailure[];
  health?: SystemHealthReport | null;
  migrations?: FullMigrationReport | null;
  platformStats?: PlatformStats | null;
  settings?: AppSettingRecord[] | null;
  featureFlags?: AppFeatureFlag[] | null;
  supportTickets?: SupportTicket[] | null;
  deletionRequests?: AccountDeletionRequestRecord[] | null;
  grades?: AdminGradeRecord[] | null;
  holidays?: PlatformHoliday[] | null;
  companies?: Company[] | null;
  designations?: PlatformDesignation[] | null;
  notifications?: AppNotification[] | null;
  ads?: AdPlacement[] | null;
  adAnalytics?: AdAnalyticsSummary | null;
  helplines?: Helpline[] | null;
  contentItems?: ContentItem[] | null;
  errorLogs?: SystemErrorLog[] | null;
  auditLogs?: AdminAuditLog[] | null;
  adminRoles?: AdminRoleRecord[] | null;
  swSupported?: boolean;
  swRegisteredCount?: number;
  runtime?: AdminRuntimeIntegrity | null;
}

export interface AdminDiagnosticsSummary {
  critical: number;
  warning: number;
  info: number;
  total: number;
  checkedDomainsCount: number;
  skippedDomainsCount: number;
  totalSections: number;
  healthySections: number;
  issueSections: number;
  skippedSections: number;
  overallStatus: 'healthy' | 'attention' | 'critical';
  byDomain: Record<DiagnosticDomain, number>;
}

export interface AdminDiagnosticsReport {
  checkedAt: string;
  checkedDomains: DiagnosticDomain[];
  skippedDomains: DiagnosticDomain[];
  findings: AdminDiagnosticFinding[];
  sectionStatuses: AdminSectionStatusRow[];
  runtime: AdminRuntimeIntegrity | null;
  summary: AdminDiagnosticsSummary;
}

const SEVERITY_RANK: Record<DiagnosticSeverity, number> = {
  critical: 0,
  warning: 1,
  info: 2,
};

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

export function compareSimpleVersions(a: string, b: string): number | null {
  const cleanA = a.trim().replace(/^v/i, '');
  const cleanB = b.trim().replace(/^v/i, '');
  if (!cleanA || !cleanB) return null;
  const partsA = cleanA.split('.');
  const partsB = cleanB.split('.');
  if (!partsA.every((p) => /^\d+$/.test(p)) || !partsB.every((p) => /^\d+$/.test(p))) {
    return null;
  }
  const len = Math.max(partsA.length, partsB.length);
  for (let i = 0; i < len; i += 1) {
    const numA = Number(partsA[i] ?? '0');
    const numB = Number(partsB[i] ?? '0');
    if (numA < numB) return -1;
    if (numA > numB) return 1;
  }
  return 0;
}

function isSafeHttpUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isValidHexColor(val: unknown): boolean {
  return typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim());
}

function getSourceFileForRoute(route: string): string | undefined {
  return ADMIN_SECTION_CATALOG.find((s) => s.route === route)?.sourceFile;
}

export function evaluateAdminDiagnostics(
  input: AdminDiagnosticsInput
): AdminDiagnosticsReport {
  const nowMs = input.nowIso ? Date.parse(input.nowIso) : Date.now();
  const checkedAt = input.nowIso ?? new Date(nowMs).toISOString();
  const skippedSet = new Set<DiagnosticDomain>(input.skippedDomains ?? []);
  const failedRoutes = new Set<string>();
  const findings: AdminDiagnosticFinding[] = [];

  const push = (f: Omit<AdminDiagnosticFinding, 'sourceFile'> & { sourceFile?: string }) => {
    findings.push({
      ...f,
      sourceFile: f.sourceFile ?? getSourceFileForRoute(f.route),
    });
  };

  // 0. Honest reporting of any failed/blocked probes
  for (const fail of input.probeFailures ?? []) {
    failedRoutes.add(fail.route);
    push({
      id: `probe-fail:${fail.domain}:${fail.labelEn}`,
      domain: fail.domain,
      severity: 'warning',
      titleBn: `${fail.labelBn} যাচাই করা যায়নি`,
      titleEn: `Could not inspect ${fail.labelEn}`,
      detailBn: fail.message,
      detailEn: fail.message,
      actionBn: 'সেশন, পারমিশন অথবা সংশ্লিষ্ট SQL মাইগ্রেশন যাচাই করে পুনরায় স্ক্যান করুন।',
      actionEn: 'Check session, permissions, or related SQL migration and re-run the scan.',
      route: fail.route,
      routeLabelBn: 'সেকশন খুলুন',
      routeLabelEn: 'Open Section',
    });
  }

  // 1. Overview & Users (platformStats + deletion queue)
  if (input.platformStats) {
    if (input.platformStats.total_users >= 10) {
      const bannedRatio =
        input.platformStats.banned_users / input.platformStats.total_users;
      if (bannedRatio > 0.25) {
        push({
          id: 'users:high-banned-ratio',
          domain: 'users',
          severity: 'warning',
          titleBn: `স্থগিত ইউজারের হার অস্বাভাবিক (${Math.round(bannedRatio * 100)}%)`,
          titleEn: `High suspended user ratio (${Math.round(bannedRatio * 100)}%)`,
          detailBn: `মোট ${input.platformStats.total_users} জনের মধ্যে ${input.platformStats.banned_users} জন স্থগিত আছেন।`,
          detailEn: `${input.platformStats.banned_users} of ${input.platformStats.total_users} users are suspended.`,
          actionBn: 'স্থগিত ইউজার তালিকা পরীক্ষা করুন যাতে ভুলবশত বৈধ কর্মী ব্লক না হয়ে থাকেন।',
          actionEn: 'Review suspended accounts to ensure no legitimate workers were blocked.',
          route: '/admin/users/suspended',
          routeLabelBn: 'স্থগিত ইউজার',
          routeLabelEn: 'Suspended Users',
        });
      }
    }
  }

  if (input.deletionRequests) {
    const activeRequests = input.deletionRequests.filter(
      (r) => r.status === 'pending' || r.status === 'processing'
    );
    const overdue = activeRequests.filter((r) => {
      const createdMs = Date.parse(r.created_at);
      return Number.isFinite(createdMs) && nowMs - createdMs > 7 * DAY_MS;
    });
    if (overdue.length > 0) {
      push({
        id: 'users:deletions-overdue',
        domain: 'users',
        severity: 'critical',
        titleBn: `${overdue.length}টি অ্যাকাউন্ট ডিলিট রিকোয়েস্ট ৭ দিনের বেশি ঝুলে আছে`,
        titleEn: `${overdue.length} deletion request(s) overdue (>7 days)`,
        detailBn: `মোট সক্রিয় রিকোয়েস্ট: ${activeRequests.length}টি।`,
        detailEn: `Total active requests: ${activeRequests.length}.`,
        actionBn: 'ডিলিট কিউ খুলে দ্রুত প্রক্রিয়াকরণ সম্পন্ন বা আপডেট করুন।',
        actionEn: 'Process or update overdue requests in the Deletion Queue.',
        route: '/admin/users/deletions',
        routeLabelBn: 'ডিলিট কিউ',
        routeLabelEn: 'Deletion Queue',
      });
    } else if (activeRequests.length > 0) {
      push({
        id: 'users:deletions-pending',
        domain: 'users',
        severity: 'warning',
        titleBn: `${activeRequests.length}টি অ্যাকাউন্ট ডিলিট রিকোয়েস্ট অপেক্ষমাণ`,
        titleEn: `${activeRequests.length} account deletion request(s) pending`,
        detailBn: 'ব্যবহারকারীদের অ্যাকাউন্ট মুছে ফেলার অনুরোধ পর্যালোচনার অপেক্ষায় আছে।',
        detailEn: 'User deletion requests are awaiting administrative action.',
        actionBn: 'ডিলিট কিউ থেকে রিকোয়েস্টগুলো যাচাই করুন।',
        actionEn: 'Review pending requests in the Deletion Queue.',
        route: '/admin/users/deletions',
        routeLabelBn: 'ডিলিট কিউ',
        routeLabelEn: 'Deletion Queue',
      });
    }
  }

  // 2. Database & Migrations
  if (input.health) {
    if (!input.health.supabaseConfigured) {
      push({
        id: 'db:not-configured',
        domain: 'database',
        severity: 'critical',
        titleBn: 'Supabase সংযোগ কনফিগার করা নেই',
        titleEn: 'Supabase is not configured',
        detailBn: 'অ্যাপটি লাইভ ডাটাবেসের সাথে যুক্ত হতে পারছে না।',
        detailEn: 'The app cannot connect to the live database.',
        actionBn: 'এনভায়রনমেন্ট ভ্যারিয়েবল (VITE_SUPABASE_URL ও ANON KEY) যাচাই করুন।',
        actionEn: 'Verify VITE_SUPABASE_URL and anon key environment configuration.',
        route: '/admin/system/health',
        routeLabelBn: 'সিস্টেম স্বাস্থ্য',
        routeLabelEn: 'System Health',
      });
    } else {
      if (!input.health.authReachable) {
        push({
          id: 'db:auth-unreachable',
          domain: 'database',
          severity: 'critical',
          titleBn: 'Supabase Auth সার্ভিসে পৌঁছানো যাচ্ছে না',
          titleEn: 'Supabase Auth service unreachable',
          detailBn: 'লগইন বা সেশন যাচাই ব্যর্থ হয়েছে।',
          detailEn: 'Authentication session check failed.',
          actionBn: 'Supabase প্রজেক্ট স্ট্যাটাস ও ইন্টারনেট সংযোগ পরীক্ষা করুন।',
          actionEn: 'Check Supabase project status and network connectivity.',
          route: '/admin/system/health',
          routeLabelBn: 'সিস্টেম স্বাস্থ্য',
          routeLabelEn: 'System Health',
        });
      }
      if (input.health.latencyMs !== null && input.health.latencyMs >= 1500) {
        push({
          id: 'db:high-latency',
          domain: 'database',
          severity: 'warning',
          titleBn: `ডাটাবেস রেসপন্স ধীর (${input.health.latencyMs} ms)`,
          titleEn: `Elevated database latency (${input.health.latencyMs} ms)`,
          detailBn: 'স্বাভাবিকের তুলনায় রাউন্ড-ট্রিপ সময় বেশি পাওয়া গেছে।',
          detailEn: 'Round-trip latency exceeded the 1500 ms threshold.',
          actionBn: 'Supabase সার্ভার লোড বা নেটওয়ার্ক সংযোগ পর্যবেক্ষণ করুন।',
          actionEn: 'Monitor Supabase server load and network conditions.',
          route: '/admin/system/health',
          routeLabelBn: 'স্বাস্থ্য দেখুন',
          routeLabelEn: 'View Health',
        });
      }
      const blockedTables = input.health.tables.filter((t) => !t.accessible);
      if (blockedTables.length > 0) {
        const names = blockedTables.map((t) => t.table).slice(0, 6).join(', ');
        push({
          id: 'db:inaccessible-tables',
          domain: 'database',
          severity: 'critical',
          titleBn: `${blockedTables.length}টি মনিটর করা টেবিল অ্যাক্সেসযোগ্য নয়`,
          titleEn: `${blockedTables.length} monitored table(s) inaccessible`,
          detailBn: `টেবিলসমূহ: ${names}${blockedTables.length > 6 ? '...' : ''}।`,
          detailEn: `Tables: ${names}${blockedTables.length > 6 ? '...' : ''}.`,
          actionBn: 'বাকি SQL মাইগ্রেশন রান আছে কি না এবং RLS পারমিশন ঠিক আছে কি না দেখুন।',
          actionEn: 'Verify pending SQL migrations and RLS permissions.',
          route: '/admin/system/database',
          routeLabelBn: 'ডাটাবেস টেবিল',
          routeLabelEn: 'Open Database',
        });
      }
    }
  }

  if (input.migrations) {
    if (input.migrations.summary.actionNeeded > 0) {
      const nums = input.migrations.summary.pendingNumbers.join(', ');
      push({
        id: 'db:pending-migrations',
        domain: 'database',
        severity: 'critical',
        titleBn: `${input.migrations.summary.actionNeeded}টি আবশ্যিক SQL মাইগ্রেশন বাকি/আংশিক (${nums})`,
        titleEn: `${input.migrations.summary.actionNeeded} required SQL migration(s) pending (${nums})`,
        detailBn: 'কিছু টেবিল, কলাম, RPC ফাংশন বা ট্রিগার এখনো ডাটাবেসে চালু হয়নি।',
        detailEn: 'Required tables, columns, RPCs, or triggers are missing or partial.',
        actionBn: 'SQL ও মাইগ্রেশন সেন্টার থেকে বাকি SQL কপি করে Supabase SQL Editor-এ রান করুন।',
        actionEn: 'Copy pending SQL from the Migrations Center and run it in Supabase SQL Editor.',
        route: '/admin/system/migrations',
        routeLabelBn: 'SQL সেন্টার',
        routeLabelEn: 'SQL Center',
      });
    }
    if (input.migrations.summary.error > 0) {
      push({
        id: 'db:migration-probe-errors',
        domain: 'database',
        severity: 'warning',
        titleBn: `${input.migrations.summary.error}টি মাইগ্রেশন যাচাইয়ে এরর হয়েছে`,
        titleEn: `${input.migrations.summary.error} migration check(s) errored`,
        detailBn: 'নেটওয়ার্ক বা পারমিশন এররের কারণে স্ট্যাটাস নিশ্চিত করা যায়নি।',
        detailEn: 'Network or permission errors prevented definitive verification.',
        actionBn: 'SQL ও মাইগ্রেশন সেন্টারে বিস্তারিত এরর মেসেজ দেখে পুনরায় পরীক্ষা করুন।',
        actionEn: 'Inspect error details in the Migrations Center and re-run checks.',
        route: '/admin/system/migrations',
        routeLabelBn: 'SQL সেন্টার',
        routeLabelEn: 'SQL Center',
      });
    }
    if (input.migrations.summary.optionalPendingNumbers.length > 0) {
      const opt = input.migrations.summary.optionalPendingNumbers.join(', ');
      push({
        id: 'db:optional-inspector',
        domain: 'database',
        severity: 'info',
        titleBn: `ঐচ্ছিক মাইগ্রেশন বাকি আছে (${opt})`,
        titleEn: `Optional migration not applied (${opt})`,
        detailBn: '#023 চালালে RLS, ট্রিগার ও ডেটা সিডসহ সব SQL ১০০% সার্ভার থেকে যাচাই হবে।',
        detailEn: 'Applying #023 enables full server-side verification for RLS, triggers, and data seeds.',
        actionBn: 'প্রয়োজনে SQL সেন্টার থেকে #023 কপি করে Supabase-এ রান করুন।',
        actionEn: 'Copy and run #023 in Supabase SQL Editor for full verification.',
        route: '/admin/system/migrations',
        routeLabelBn: 'SQL সেন্টার',
        routeLabelEn: 'SQL Center',
      });
    }
  }

  if (input.swSupported === true && input.swRegisteredCount === 0) {
    push({
      id: 'db:pwa-sw-missing',
      domain: 'database',
      severity: 'info',
      titleBn: 'PWA সার্ভিস ওয়ার্কার নিবন্ধিত নয়',
      titleEn: 'PWA service worker is not registered',
      detailBn: 'বর্তমান ব্রাউজার সেশনে অফলাইন ক্যাশিং সার্ভিস ওয়ার্কার চালু পাওয়া যায়নি।',
      detailEn: 'Offline service worker registration was not detected in this browser session.',
      actionBn: 'প্রোডাকশন বিল্ডে HTTPS ও PWA রেজিস্ট্রেশন যাচাই করুন (ডেভ মোডে এটি স্বাভাবিক হতে পারে)।',
      actionEn: 'Verify HTTPS and PWA registration on production builds (may be expected in dev).',
      route: '/admin/system/health',
      routeLabelBn: 'সিস্টেম স্বাস্থ্য',
      routeLabelEn: 'System Health',
    });
  }

  // 3. App Settings (General, Branding, Features, Registration, Maintenance, Version, Policies)
  const settingsMap = new Map((input.settings ?? []).map((s) => [s.setting_key, s.value]));

  if (input.settings) {
    const expectedCoreKeys: Array<AppSettingRecord['setting_key']> = [
      'general',
      'branding',
      'registration',
      'maintenance',
      'app_version_policy',
    ];
    const missingKeys = expectedCoreKeys.filter((k) => !settingsMap.has(k));
    if (missingKeys.length > 0) {
      push({
        id: 'settings:missing-rows',
        domain: 'settings',
        severity: 'warning',
        titleBn: `${missingKeys.length}টি মূল অ্যাপ সেটিংস রো অনুপস্থিত`,
        titleEn: `${missingKeys.length} core app setting row(s) missing`,
        detailBn: `অনুপস্থিত: ${missingKeys.join(', ')}।`,
        detailEn: `Missing keys: ${missingKeys.join(', ')}.`,
        actionBn: 'অ্যাডমিন সেটিংস থেকে ডিফল্ট সেটিংস সংরক্ষণ করুন বা মাইগ্রেশন ০১৮/০২২ যাচাই করুন।',
        actionEn: 'Save defaults in Admin Settings or verify migrations 018/022.',
        route: '/admin/settings',
        routeLabelBn: 'সেটিংস খুলুন',
        routeLabelEn: 'Open Settings',
      });
    }

    const general = settingsMap.get('general') as
      | { app_name?: string; support_email?: string; timezone?: string; app_status?: string }
      | undefined;
    if (general) {
      if (!String(general.support_email ?? '').trim()) {
        push({
          id: 'settings:general-email-missing',
          domain: 'settings',
          severity: 'info',
          titleBn: 'সাপোর্ট ইমেইল ঠিকানা ফাঁকা আছে',
          titleEn: 'Support email address is blank',
          detailBn: 'সাধারণ সেটিংসে support_email সেট করা নেই।',
          detailEn: 'general.support_email is currently empty.',
          actionBn: 'সাধারণ সেটিংসে একটি বৈধ সাপোর্ট ইমেইল যুক্ত করে সংরক্ষণ করুন।',
          actionEn: 'Add a valid support_email in General Settings.',
          route: '/admin/settings',
          routeLabelBn: 'সাধারণ সেটিংস',
          routeLabelEn: 'General Settings',
        });
      }
      if (general.timezone && general.timezone !== 'Asia/Dhaka') {
        push({
          id: 'settings:general-timezone',
          domain: 'settings',
          severity: 'warning',
          titleBn: `টাইমজোন Asia/Dhaka নয় (${general.timezone})`,
          titleEn: `Timezone is not Asia/Dhaka (${general.timezone})`,
          detailBn: 'বাংলাদেশের হাজিরা ও ছুটির তারিখের সাথে অমিল হতে পারে।',
          detailEn: 'Non-Dhaka timezone may cause date boundary drift on attendance and holidays.',
          actionBn: 'সাধারণ সেটিংসে টাইমজোন Asia/Dhaka-এ সেট করুন।',
          actionEn: 'Set general.timezone to Asia/Dhaka.',
          route: '/admin/settings',
          routeLabelBn: 'সাধারণ সেটিংস',
          routeLabelEn: 'General Settings',
        });
      }
    }

    const branding = settingsMap.get('branding') as
      | { primary_color?: string; admin_accent_color?: string; logo_url?: string }
      | undefined;
    if (branding) {
      const badPrimary = branding.primary_color && !isValidHexColor(branding.primary_color);
      const badAdmin = branding.admin_accent_color && !isValidHexColor(branding.admin_accent_color);
      const badLogo = branding.logo_url && !isSafeHttpUrl(String(branding.logo_url));
      if (badPrimary || badAdmin || badLogo) {
        push({
          id: 'settings:branding-invalid',
          domain: 'settings',
          severity: 'warning',
          titleBn: 'ব্র্যান্ডিং রঙ বা লোগো লিংক সঠিক নয়',
          titleEn: 'Branding colors or logo URL are invalid',
          detailBn: `primary=${branding.primary_color || '—'}, admin=${branding.admin_accent_color || '—'}।`,
          detailEn: `primary=${branding.primary_color || '—'}, admin=${branding.admin_accent_color || '—'}.`,
          actionBn: 'ব্র্যান্ডিং পেজে বৈধ #RRGGBB রঙ ও https:// লোগো লিংক দিন (ডিফল্ট: #B8FF35 ও #FF303B)।',
          actionEn: 'Use valid #RRGGBB hex colors and https:// logo URLs in Branding.',
          route: '/admin/settings/branding',
          routeLabelBn: 'ব্র্যান্ডিং',
          routeLabelEn: 'Branding',
        });
      }
    }

    const maintenance = settingsMap.get('maintenance') as { enabled?: boolean } | undefined;
    if (maintenance?.enabled === true) {
      push({
        id: 'settings:maintenance-on',
        domain: 'settings',
        severity: 'warning',
        titleBn: 'মেইনটেন্যান্স মোড বর্তমানে চালু আছে',
        titleEn: 'Maintenance mode is currently enabled',
        detailBn: 'সাধারণ কর্মী ব্যবহারকারীরা এখন অ্যাপ ব্যবহার করতে পারছেন না।',
        detailEn: 'Regular workers are currently blocked from using the app.',
        actionBn: 'কাজ শেষ হলে মেইনটেন্যান্স মোড বন্ধ করতে ভুলবেন না।',
        actionEn: 'Disable maintenance mode once maintenance work is complete.',
        route: '/admin/settings/maintenance',
        routeLabelBn: 'মেইনটেন্যান্স',
        routeLabelEn: 'Maintenance',
      });
    }

    const registration = settingsMap.get('registration') as
      | { signup_enabled?: boolean; restriction_mode?: string }
      | undefined;
    if (registration?.signup_enabled === false || registration?.restriction_mode === 'closed') {
      push({
        id: 'settings:registration-closed',
        domain: 'settings',
        severity: 'info',
        titleBn: 'নতুন ইউজার রেজিস্ট্রেশন বন্ধ রয়েছে',
        titleEn: 'New user registration is disabled',
        detailBn: 'বর্তমানে নতুন কর্মীরা অ্যাকাউন্ট খুলতে পারবেন না।',
        detailEn: 'New workers cannot create accounts while signup_enabled is false.',
        actionBn: 'ইচ্ছাকৃত না হলে রেজিস্ট্রেশন সেটিংস থেকে পুনরায় চালু করুন।',
        actionEn: 'Re-enable signup_enabled if this is not intentional.',
        route: '/admin/settings/registration',
        routeLabelBn: 'রেজিস্ট্রেশন',
        routeLabelEn: 'Registration',
      });
    }

    const vp = settingsMap.get('app_version_policy') as Partial<AppVersionPolicy> | undefined;
    if (vp && (vp.enabled || vp.force_update)) {
      const latest = String(vp.latest_version ?? '').trim();
      const minSup = String(vp.min_supported_version ?? '').trim();
      if (!latest || !minSup) {
        push({
          id: 'settings:version-blank',
          domain: 'settings',
          severity: 'critical',
          titleBn: 'ভার্সন পলিসি চালু কিন্তু ভার্সন নম্বর ফাঁকা',
          titleEn: 'Version policy enabled with blank version numbers',
          detailBn: `latest="${latest || 'empty'}", min="${minSup || 'empty'}"।`,
          detailEn: `latest="${latest || 'empty'}", min="${minSup || 'empty'}".`,
          actionBn: 'ভার্সন কন্ট্রোল পেজে সঠিক latest ও minimum ভার্সন নম্বর দিয়ে সেভ করুন।',
          actionEn: 'Set valid latest and minimum supported versions in Version Control.',
          route: '/admin/settings/version',
          routeLabelBn: 'ভার্সন কন্ট্রোল',
          routeLabelEn: 'Version Control',
        });
      } else {
        const cmp = compareSimpleVersions(minSup, latest);
        if (cmp !== null && cmp > 0) {
          push({
            id: 'settings:version-inverted',
            domain: 'settings',
            severity: 'critical',
            titleBn: `সর্বনিম্ন ভার্সন (${minSup}) সর্বশেষ ভার্সন (${latest}) থেকে বড়`,
            titleEn: `Minimum version (${minSup}) exceeds latest version (${latest})`,
            detailBn: 'এতে সব ব্যবহারকারী ভুল করে আপডেট ব্লকে আটকে যেতে পারেন।',
            detailEn: 'This can lock all users out behind a forced update screen.',
            actionBn: 'ভার্সন কন্ট্রোল পেজে min_supported_version কমিয়ে latest_version-এর সমান বা কম করুন।',
            actionEn: 'Lower min_supported_version to be less than or equal to latest_version.',
            route: '/admin/settings/version',
            routeLabelBn: 'ভার্সন কন্ট্রোল',
            routeLabelEn: 'Version Control',
          });
        }
      }
      if (vp.force_update && !isSafeHttpUrl(String(vp.update_url ?? ''))) {
        push({
          id: 'settings:version-url',
          domain: 'settings',
          severity: 'warning',
          titleBn: 'Force Update চালু কিন্তু সঠিক আপডেট লিংক নেই',
          titleEn: 'Force update enabled without a valid update URL',
          detailBn: 'ব্যবহারকারীরা আপডেট বাটনে ক্লিক করে কোথায় যাবেন তা নির্দিষ্ট নয়।',
          detailEn: 'Users will not have a valid link to download the update.',
          actionBn: 'একটি নিরাপদ https:// আপডেট লিংক যুক্ত করুন।',
          actionEn: 'Add a valid https:// update link in Version Control.',
          route: '/admin/settings/version',
          routeLabelBn: 'ভার্সন কন্ট্রোল',
          routeLabelEn: 'Version Control',
        });
      }
    }

    // Work rules sanity (attendance_defaults, overtime_defaults, leave_defaults)
    const att = settingsMap.get('attendance_defaults') as { normal_daily_hours?: number } | undefined;
    const ot = settingsMap.get('overtime_defaults') as
      | { statutory_divisor?: number; ot_multiplier?: number; enforce_historical_snapshots?: boolean }
      | undefined;
    const lv = settingsMap.get('leave_defaults') as
      | { default_casual_days?: number; default_sick_days?: number }
      | undefined;
    if (
      (att && typeof att.normal_daily_hours === 'number' && (att.normal_daily_hours <= 0 || att.normal_daily_hours > 16)) ||
      (ot && typeof ot.statutory_divisor === 'number' && ot.statutory_divisor <= 0) ||
      (ot && typeof ot.ot_multiplier === 'number' && ot.ot_multiplier <= 0) ||
      (lv && typeof lv.default_casual_days === 'number' && lv.default_casual_days < 0) ||
      (lv && typeof lv.default_sick_days === 'number' && lv.default_sick_days < 0)
    ) {
      push({
        id: 'payroll:work-rules-invalid',
        domain: 'payroll',
        severity: 'critical',
        titleBn: 'কাজের নিয়মাবলি / ওভারটাইম ডিফল্ট মানে অসামঞ্জস্য আছে',
        titleEn: 'Invalid default values in Work Rules / Overtime settings',
        detailBn: `hours=${att?.normal_daily_hours ?? '—'}, divisor=${ot?.statutory_divisor ?? '—'}, multiplier=${ot?.ot_multiplier ?? '—'}।`,
        detailEn: `hours=${att?.normal_daily_hours ?? '—'}, divisor=${ot?.statutory_divisor ?? '—'}, multiplier=${ot?.ot_multiplier ?? '—'}.`,
        actionBn: 'কাজের নিয়মাবলি পেজে গিয়ে স্বাভাবিক ডিফল্ট মান (8h, 208, 2x) যাচাই করুন।',
        actionEn: 'Review normal statutory defaults (8h, 208, 2x) in Work Rules.',
        route: '/admin/rmg/policies',
        routeLabelBn: 'কাজের নিয়মাবলি',
        routeLabelEn: 'Work Rules',
      });
    } else if (ot && ot.enforce_historical_snapshots === false) {
      push({
        id: 'payroll:snapshots-off',
        domain: 'payroll',
        severity: 'warning',
        titleBn: 'ঐতিহাসিক ওভারটাইম রেট স্ন্যাপশট বন্ধ আছে',
        titleEn: 'Historical overtime rate snapshots are disabled',
        detailBn: 'overtime_defaults.enforce_historical_snapshots বর্তমানে false।',
        detailEn: 'overtime_defaults.enforce_historical_snapshots is set to false.',
        actionBn: 'পুরোনো বেতন রেকর্ড সুরক্ষিত রাখতে এটি চালু করার বিষয়টি বিবেচনা করুন।',
        actionEn: 'Consider re-enabling to protect historical OT provenance.',
        route: '/admin/rmg/policies',
        routeLabelBn: 'কাজের নিয়মাবলি',
        routeLabelEn: 'Work Rules',
      });
    }
  }

  if (input.featureFlags) {
    const disabled = input.featureFlags.filter((f) => !f.is_enabled);
    if (disabled.length > 0) {
      const sample = disabled.map((f) => f.label_en || f.feature_key).slice(0, 4).join(', ');
      push({
        id: 'settings:disabled-flags',
        domain: 'settings',
        severity: 'info',
        titleBn: `${disabled.length}টি ফিচার ফ্ল্যাগ বন্ধ রয়েছে`,
        titleEn: `${disabled.length} feature flag(s) are turned off`,
        detailBn: `বন্ধ ফিচার: ${sample}${disabled.length > 4 ? '...' : ''}।`,
        detailEn: `Disabled: ${sample}${disabled.length > 4 ? '...' : ''}.`,
        actionBn: 'ইচ্ছাকৃত না হলে ফিচার কন্ট্রোল পেজ থেকে চালু করুন।',
        actionEn: 'Review disabled flags in Feature Controls if unexpected.',
        route: '/admin/settings/features',
        routeLabelBn: 'ফিচার কন্ট্রোল',
        routeLabelEn: 'Feature Controls',
      });
    }
  }

  // 4. Support Tickets, Feedback, Bugs & SLA
  if (input.supportTickets) {
    const openTickets = input.supportTickets.filter(
      (t) => t.status !== 'resolved' && t.status !== 'closed'
    );
    const slaBreached = openTickets.filter((t) => {
      if (t.first_responded_at) return false;
      const targetHours =
        typeof t.sla_target_hours === 'number' && t.sla_target_hours > 0
          ? t.sla_target_hours
          : 24;
      const createdMs = Date.parse(t.created_at);
      return Number.isFinite(createdMs) && nowMs - createdMs > targetHours * HOUR_MS;
    });
    if (slaBreached.length > 0) {
      push({
        id: 'support:sla-breached',
        domain: 'support',
        severity: 'critical',
        titleBn: `${slaBreached.length}টি সাপোর্ট টিকেটের SLA সময় অতিক্রান্ত হয়েছে`,
        titleEn: `${slaBreached.length} support ticket(s) breached SLA`,
        detailBn: 'নির্ধারিত সময়ের মধ্যে এখনো প্রথম উত্তর দেওয়া হয়নি।',
        detailEn: 'Open tickets have exceeded their first-response SLA target.',
        actionBn: 'সাপোর্ট টিকেট পেজে গিয়ে অগ্রাধিকারভিত্তিতে উত্তর দিন বা দায়িত্ব বণ্টন করুন।',
        actionEn: 'Open Support Tickets to respond or assign these tickets immediately.',
        route: '/admin/support',
        routeLabelBn: 'টিকেট দেখুন',
        routeLabelEn: 'Open Support',
      });
    }

    const unassignedUrgent = openTickets.filter(
      (t) => (t.priority === 'urgent' || t.priority === 'high') && !t.assigned_to
    );
    if (unassignedUrgent.length > 0) {
      push({
        id: 'support:unassigned-urgent',
        domain: 'support',
        severity: 'warning',
        titleBn: `${unassignedUrgent.length}টি জরুরি/উচ্চ অগ্রাধিকারের টিকেটে কেউ দায়িত্বপ্রাপ্ত নয়`,
        titleEn: `${unassignedUrgent.length} urgent/high ticket(s) are unassigned`,
        detailBn: 'দ্রুত সমাধানের জন্য প্রতিটি জরুরি টিকেটে অ্যাডমিন অ্যাসাইন করা উচিত।',
        detailEn: 'Urgent and high-priority open tickets have no assignee.',
        actionBn: 'সাপোর্ট পেজ থেকে সংশ্লিষ্ট অ্যাডমিনকে দায়িত্ব দিন।',
        actionEn: 'Assign an owner to each urgent/high ticket.',
        route: '/admin/support',
        routeLabelBn: 'টিকেট দেখুন',
        routeLabelEn: 'Open Support',
      });
    }

    const openFeedback = openTickets.filter(
      (t) => t.category === 'feedback' || t.category === 'feature_request'
    );
    if (openFeedback.length > 0) {
      push({
        id: 'support:open-feedback',
        domain: 'support',
        severity: 'info',
        titleBn: `${openFeedback.length}টি ফিডব্যাক/ফিচার অনুরোধ পর্যালোচনার অপেক্ষায় আছে`,
        titleEn: `${openFeedback.length} feedback/feature request(s) open`,
        detailBn: 'ব্যবহারকারীদের মতামতগুলো দেখে সিদ্ধান্ত নিন।',
        detailEn: 'User feedback items are awaiting review.',
        actionBn: 'ফিডব্যাক ট্যাবে গিয়ে পর্যালোচনা করুন।',
        actionEn: 'Review open feedback in the Feedback view.',
        route: '/admin/support/feedback',
        routeLabelBn: 'ফিডব্যাক',
        routeLabelEn: 'Feedback',
      });
    }

    const openBugs = openTickets.filter((t) => t.category === 'bug_report');
    if (openBugs.length > 0) {
      push({
        id: 'support:open-bugs',
        domain: 'support',
        severity: 'warning',
        titleBn: `${openBugs.length}টি ব্যবহারকারীর বাগ রিপোর্ট এখনো খোলা আছে`,
        titleEn: `${openBugs.length} user bug report(s) remain open`,
        detailBn: 'কর্মীদের রিপোর্ট করা বাগগুলো পর্যালোচনা ও সমাধান বাকি আছে।',
        detailEn: 'Submitted bug reports require review and follow-up.',
        actionBn: 'বাগ রিপোর্ট ট্যাব খুলে সমস্যাগুলো যাচাই ও সমাধান করুন।',
        actionEn: 'Review and triage open reports in the Bug Reports view.',
        route: '/admin/support/bugs',
        routeLabelBn: 'বাগ রিপোর্ট',
        routeLabelEn: 'Bug Reports',
      });
    }
  }

  // 5. RMG Payroll & Reference Data
  if (input.grades) {
    const g23 = input.grades.filter((g) => g.schedule_id === 'rmg-2023');
    const g26 = input.grades.filter((g) => g.schedule_id === 'rmg-2026');
    const invalidWages = input.grades.filter(
      (g) => !Number.isFinite(g.basic_wage) || g.basic_wage <= 0
    );
    if (g23.length < 4 || g26.length < 4) {
      push({
        id: 'payroll:grades-incomplete',
        domain: 'payroll',
        severity: 'critical',
        titleBn: 'সরকারি মজুরি গ্রেড তালিকা অসম্পূর্ণ',
        titleEn: 'Official RMG wage grade list is incomplete',
        detailBn: `rmg-2023: ${g23.length}টি, rmg-2026: ${g26.length}টি গ্রেড পাওয়া গেছে।`,
        detailEn: `Found rmg-2023: ${g23.length}, rmg-2026: ${g26.length} grades.`,
        actionBn: 'মজুরি গ্রেড পেজ যাচাই করুন এবং প্রয়োজনে মাইগ্রেশন ০১৬ পুনরায় রান করুন।',
        actionEn: 'Verify Wage Grades or re-run migration 016 to sync official rows.',
        route: '/admin/rmg/grades',
        routeLabelBn: 'মজুরি গ্রেড',
        routeLabelEn: 'Wage Grades',
      });
    }
    if (invalidWages.length > 0) {
      push({
        id: 'payroll:grades-invalid-wage',
        domain: 'payroll',
        severity: 'critical',
        titleBn: `${invalidWages.length}টি গ্রেডে মূল মজুরি (Basic Wage) শূন্য বা অবৈধ`,
        titleEn: `${invalidWages.length} grade(s) have zero or invalid basic wage`,
        detailBn: `গ্রেড: ${invalidWages.map((g) => g.grade_code).join(', ')}।`,
        detailEn: `Grades: ${invalidWages.map((g) => g.grade_code).join(', ')}.`,
        actionBn: 'বেতন ও ওভারটাইম হিসাব সঠিক রাখতে গ্রেডের মূল মজুরি সংশোধন করুন।',
        actionEn: 'Correct basic_wage values so salary/OT calculations stay accurate.',
        route: '/admin/rmg/grades',
        routeLabelBn: 'মজুরি গ্রেড',
        routeLabelEn: 'Wage Grades',
      });
    }
  }

  if (input.holidays) {
    const currentYear = new Date(nowMs).getUTCFullYear();
    const activeCurrentYear = input.holidays.filter(
      (h) => h.is_active && h.effective_year === currentYear
    );
    if (activeCurrentYear.length === 0) {
      push({
        id: 'payroll:holidays-empty',
        domain: 'payroll',
        severity: 'warning',
        titleBn: `${currentYear} সালের কোনো সক্রিয় সরকারি ছুটি যোগ করা হয়নি`,
        titleEn: `No active platform holidays configured for ${currentYear}`,
        detailBn: 'ছুটি ক্যালেন্ডার ও হলিডে ডিউটি অটো-শনাক্তকরণে চলতি বছরের তালিকা খালি আছে।',
        detailEn: 'The holiday calendar has zero active entries for the current year.',
        actionBn: 'সরকারি ছুটি পেজে গিয়ে চলতি বছরের ছুটির তালিকা যুক্ত করুন।',
        actionEn: `Add official ${currentYear} holidays in the Holidays section.`,
        route: '/admin/rmg/holidays',
        routeLabelBn: 'সরকারি ছুটি',
        routeLabelEn: 'Holidays',
      });
    }
  }

  if (input.companies && input.companies.length === 0) {
    push({
      id: 'payroll:companies-empty',
      domain: 'payroll',
      severity: 'info',
      titleBn: 'রেফারেন্স কোম্পানি তালিকা খালি',
      titleEn: 'Reference companies list is empty',
      detailBn: 'এখনো কোনো পাবলিক কারখানা/কোম্পানি যুক্ত করা হয়নি।',
      detailEn: 'No public reference companies are currently listed.',
      actionBn: 'প্রয়োজনে কোম্পানি পেজ থেকে পরিচিত কারখানা যুক্ত করুন।',
      actionEn: 'Add common factories in the Companies section if needed.',
      route: '/admin/rmg/companies',
      routeLabelBn: 'কোম্পানি',
      routeLabelEn: 'Companies',
    });
  }

  if (input.designations) {
    const activeDesig = input.designations.filter((d) => d.is_active);
    if (activeDesig.length === 0) {
      push({
        id: 'payroll:designations-empty',
        domain: 'payroll',
        severity: 'info',
        titleBn: 'কোনো সক্রিয় পদবি (Designation) তালিকা নেই',
        titleEn: 'No active designations configured',
        detailBn: 'প্রোফাইল সেটআপের জন্য সক্রিয় পদবি পাওয়া যায়নি।',
        detailEn: 'Zero active platform designations were found.',
        actionBn: 'পদবি পেজে গিয়ে প্রয়োজনীয় পদবি চালু বা যুক্ত করুন।',
        actionEn: 'Enable or add designations in the Designations section.',
        route: '/admin/rmg/designations',
        routeLabelBn: 'পদবি তালিকা',
        routeLabelEn: 'Designations',
      });
    } else if (input.grades && input.grades.length > 0) {
      const gradeIds = new Set(input.grades.flatMap((g) => [g.id, g.grade_code]));
      const broken = activeDesig.filter(
        (d) => d.default_grade_id && !gradeIds.has(d.default_grade_id)
      );
      if (broken.length > 0) {
        push({
          id: 'payroll:designations-grade-mismatch',
          domain: 'payroll',
          severity: 'warning',
          titleBn: `${broken.length}টি পদবির default_grade_id বর্তমান গ্রেডের সাথে মেলেনি`,
          titleEn: `${broken.length} designation(s) reference an unknown grade ID`,
          detailBn: `পদবি: ${broken.map((d) => d.label_en).slice(0, 4).join(', ')}।`,
          detailEn: `Designations: ${broken.map((d) => d.label_en).slice(0, 4).join(', ')}.`,
          actionBn: 'পদবি তালিকা পেজে গিয়ে সঠিক default_grade_id নির্বাচন করুন।',
          actionEn: 'Re-link affected designations to valid grades.',
          route: '/admin/rmg/designations',
          routeLabelBn: 'পদবি তালিকা',
          routeLabelEn: 'Designations',
        });
      }
    }
  }

  // 6. Communication (Notifications, Content, Helplines) & Monetization (Ads)
  if (input.notifications) {
    const missingBilingual = input.notifications.filter(
      (n) => !String(n.title_bn ?? '').trim() || !String(n.message_bn ?? '').trim()
    );
    if (missingBilingual.length > 0) {
      push({
        id: 'content:notifications-missing-bn',
        domain: 'content',
        severity: 'info',
        titleBn: `${missingBilingual.length}টি নোটিফিকেশনে বাংলা শিরোনাম বা বার্তা নেই`,
        titleEn: `${missingBilingual.length} notification(s) missing Bengali text`,
        detailBn: 'বাংলা ব্যবহারকারী কর্মীদের জন্য দ্বিভাষিক বার্তা থাকা ভালো।',
        detailEn: 'Global notifications should include both English and Bengali copy.',
        actionBn: 'নতুন ঘোষণা পাঠানোর সময় বাংলা ও ইংরেজি উভয় ফিল্ড পূরণ করুন।',
        actionEn: 'Provide both English and Bengali copy when sending notifications.',
        route: '/admin/notifications',
        routeLabelBn: 'নোটিফিকেশন',
        routeLabelEn: 'Notifications',
      });
    }
  }

  if (input.ads) {
    const activeAds = input.ads.filter((a) => a.is_active);
    const brokenActiveAds = activeAds.filter(
      (a) => !isSafeHttpUrl(a.image_url) || !isSafeHttpUrl(a.target_url)
    );
    if (brokenActiveAds.length > 0) {
      push({
        id: 'content:broken-ads',
        domain: 'content',
        severity: 'warning',
        titleBn: `${brokenActiveAds.length}টি সক্রিয় বিজ্ঞাপনে ছবি বা লিংক সঠিক নয়`,
        titleEn: `${brokenActiveAds.length} active ad(s) have missing/invalid image or target URL`,
        detailBn: 'কর্মীদের অ্যাপে বিজ্ঞাপনটি ভাঙা দেখাতে পারে বা ক্লিক কাজ নাও করতে পারে।',
        detailEn: 'Workers may see broken media or non-working ad links.',
        actionBn: 'বিজ্ঞাপন পেজ খুলে ছবি ও গন্তব্য লিংক আপডেট করুন বা বিজ্ঞাপনটি বন্ধ করুন।',
        actionEn: 'Update media/URLs or pause affected placements in Ads.',
        route: '/admin/ads',
        routeLabelBn: 'বিজ্ঞাপন',
        routeLabelEn: 'Open Ads',
      });
    }
    const adsCfg = settingsMap.get('ads_config') as { enabled?: boolean } | undefined;
    if (adsCfg && adsCfg.enabled === false && activeAds.length > 0) {
      push({
        id: 'content:ads-globally-off',
        domain: 'content',
        severity: 'info',
        titleBn: `বিজ্ঞাপন সিস্টেম বন্ধ আছে কিন্তু ${activeAds.length}টি বিজ্ঞাপন সক্রিয় রাখা হয়েছে`,
        titleEn: `Ads master switch is OFF while ${activeAds.length} ad(s) are active`,
        detailBn: 'ads_config.enabled false হওয়ায় সক্রিয় বিজ্ঞাপনগুলো দেখাবে না।',
        detailEn: 'Active ad placements will not display until ads_config.enabled is true.',
        actionBn: 'বিজ্ঞাপন দেখাতে চাইলে মাস্টার সুইচ চালু করুন।',
        actionEn: 'Enable ads master toggle in Ads settings when ready to serve ads.',
        route: '/admin/ads',
        routeLabelBn: 'বিজ্ঞাপন',
        routeLabelEn: 'Open Ads',
      });
    }
    if (
      adsCfg?.enabled === true &&
      activeAds.length > 0 &&
      input.adAnalytics &&
      input.adAnalytics.totals.impressions === 0
    ) {
      push({
        id: 'content:ads-zero-impressions',
        domain: 'content',
        severity: 'info',
        titleBn: 'বিজ্ঞাপন চালু থাকলেও গত ৩০ দিনে কোনো ইমপ্রেশন রেকর্ড হয়নি',
        titleEn: 'Ads are active but recorded 0 impressions in 30 days',
        detailBn: 'ad_events ট্র্যাকিং বা প্লেসমেন্ট স্লট সেটিংস যাচাই করে দেখুন।',
        detailEn: 'Check ad_events tracking or allowed placement slots.',
        actionBn: 'বিজ্ঞাপন পেজে allowed_slots ও প্লেসমেন্ট অ্যানালিটিক্স পরীক্ষা করুন।',
        actionEn: 'Verify allowed_slots and ad_events analytics in Ads.',
        route: '/admin/ads',
        routeLabelBn: 'বিজ্ঞাপন',
        routeLabelEn: 'Open Ads',
      });
    }
  }

  if (input.helplines) {
    if (input.helplines.length === 0) {
      push({
        id: 'content:helplines-empty',
        domain: 'content',
        severity: 'warning',
        titleBn: 'হেল্পলাইন ডিরেক্টরি খালি',
        titleEn: 'Helpline directory is empty',
        detailBn: 'কর্মীদের জরুরি যোগাযোগের জন্য কোনো হেল্পলাইন নম্বর পাওয়া যায়নি।',
        detailEn: 'No emergency or support helpline numbers are published.',
        actionBn: 'হেল্পলাইন পেজ থেকে প্রয়োজনীয় জরুরি নম্বর যুক্ত করুন।',
        actionEn: 'Add essential worker helplines in the Helplines section.',
        route: '/admin/helplines',
        routeLabelBn: 'হেল্পলাইন',
        routeLabelEn: 'Helplines',
      });
    } else {
      const badHelplines = input.helplines.filter((h) => !String(h.number ?? '').trim());
      if (badHelplines.length > 0) {
        push({
          id: 'content:helplines-invalid-number',
          domain: 'content',
          severity: 'warning',
          titleBn: `${badHelplines.length}টি হেল্পলাইনে ফোন নম্বর ফাঁকা আছে`,
          titleEn: `${badHelplines.length} helpline(s) missing a phone number`,
          detailBn: 'ফোন নম্বর ছাড়া কল বাটন কাজ করবে না।',
          detailEn: 'Workers cannot dial entries with empty phone numbers.',
          actionBn: 'হেল্পলাইন পেজে গিয়ে সঠিক ফোন নম্বর যুক্ত করুন বা মুছে ফেলুন।',
          actionEn: 'Add valid phone numbers or remove incomplete helplines.',
          route: '/admin/helplines',
          routeLabelBn: 'হেল্পলাইন',
          routeLabelEn: 'Helplines',
        });
      }
    }
  }

  if (input.contentItems) {
    const draftPolicies = input.contentItems.filter(
      (c) => (c.content_type === 'policy' || c.content_type === 'terms') && c.status === 'draft'
    );
    if (draftPolicies.length > 0) {
      push({
        id: 'content:draft-policies',
        domain: 'content',
        severity: 'info',
        titleBn: `${draftPolicies.length}টি নীতিমালা/শর্তাবলি এখনো ড্রাফট অবস্থায় আছে`,
        titleEn: `${draftPolicies.length} policy/terms item(s) are still drafts`,
        detailBn: 'ড্রাফট আইটেমগুলো সাধারণ কর্মীদের কাছে প্রকাশিত হয়নি।',
        detailEn: 'Draft legal documents are not visible to workers.',
        actionBn: 'কন্টেন্ট পেজে গিয়ে পর্যালোচনা করে Publish করুন।',
        actionEn: 'Review and publish ready legal documents in Content.',
        route: '/admin/content',
        routeLabelBn: 'কন্টেন্ট',
        routeLabelEn: 'Open Content',
      });
    }
    const missingTranslation = input.contentItems.filter(
      (c) => c.status === 'published' && (!c.title_bn.trim() || !c.title_en.trim())
    );
    if (missingTranslation.length > 0) {
      push({
        id: 'content:published-missing-lang',
        domain: 'content',
        severity: 'info',
        titleBn: `${missingTranslation.length}টি প্রকাশিত কন্টেন্টে বাংলা/ইংরেজি শিরোনাম অসম্পূর্ণ`,
        titleEn: `${missingTranslation.length} published content item(s) missing BN/EN title`,
        detailBn: 'উভয় ভাষায় শিরোনাম থাকলে অভিজ্ঞতা একরকম থাকে।',
        detailEn: 'Complete bilingual titles ensure consistent UX across BN/EN.',
        actionBn: 'কন্টেন্ট পেজে গিয়ে অনুপস্থিত ভাষার শিরোনাম পূরণ করুন।',
        actionEn: 'Add missing Bengali or English titles in Content.',
        route: '/admin/content',
        routeLabelBn: 'কন্টেন্ট',
        routeLabelEn: 'Open Content',
      });
    }
  }

  // 7. Security, Runtime Error Logs, Audit Trail, Super Admin Coverage & Live Browser Checks
  if (input.errorLogs) {
    const recentLogs = input.errorLogs.filter((e) => {
      const ts = Date.parse(e.created_at);
      return Number.isFinite(ts) && nowMs - ts <= DAY_MS;
    });
    const fatalCount = recentLogs.filter((e) => e.level === 'fatal').length;
    const errorCount = recentLogs.filter((e) => e.level === 'error').length;
    if (fatalCount > 0) {
      const latest = recentLogs.find((e) => e.level === 'fatal');
      push({
        id: 'security:fatal-errors-24h',
        domain: 'security',
        severity: 'critical',
        titleBn: `গত ২৪ ঘণ্টায় ${fatalCount}টি মারাত্মক (fatal) রানটাইম এরর হয়েছে`,
        titleEn: `${fatalCount} fatal runtime error(s) in the last 24h`,
        detailBn: latest ? `সর্বশেষ: "${latest.message}" (${latest.route || '/'})` : '',
        detailEn: latest ? `Latest: "${latest.message}" (${latest.route || '/'})` : '',
        actionBn: 'সিস্টেম স্বাস্থ্য ট্যাবে সাম্প্রতিক এরর লগ দেখে দ্রুত সমাধান করুন।',
        actionEn: 'Inspect recent error logs in System Health and fix the failing route.',
        route: '/admin/system/health',
        routeLabelBn: 'এরর লগ',
        routeLabelEn: 'Error Logs',
      });
    } else if (errorCount > 0) {
      const latest = recentLogs.find((e) => e.level === 'error');
      push({
        id: 'security:runtime-errors-24h',
        domain: 'security',
        severity: 'warning',
        titleBn: `গত ২৪ ঘণ্টায় ${errorCount}টি ক্লায়েন্ট এরর লগ জমা হয়েছে`,
        titleEn: `${errorCount} client error log(s) in the last 24h`,
        detailBn: latest ? `সর্বশেষ: "${latest.message}" (${latest.route || '/'})` : '',
        detailEn: latest ? `Latest: "${latest.message}" (${latest.route || '/'})` : '',
        actionBn: 'সিস্টেম স্বাস্থ্য ট্যাব থেকে এররের উৎস ও রুট পরীক্ষা করুন।',
        actionEn: 'Inspect error source and route inside System Health.',
        route: '/admin/system/health',
        routeLabelBn: 'এরর লগ',
        routeLabelEn: 'Error Logs',
      });
    }
  }

  if (input.auditLogs) {
    const recentBad = input.auditLogs.filter((l) => {
      if (l.result === 'success') return false;
      const ts = Date.parse(l.created_at);
      return Number.isFinite(ts) && nowMs - ts <= 7 * DAY_MS;
    });
    if (recentBad.length > 0) {
      const deniedCount = recentBad.filter((l) => l.result === 'denied').length;
      const failedCount = recentBad.filter((l) => l.result === 'failed').length;
      push({
        id: 'security:audit-anomalies-7d',
        domain: 'security',
        severity: 'warning',
        titleBn: `গত ৭ দিনে ${recentBad.length}টি বাতিল/ব্যর্থ অ্যাডমিন অ্যাকশন পাওয়া গেছে`,
        titleEn: `${recentBad.length} denied/failed admin action(s) in last 7 days`,
        detailBn: `বাতিল (denied): ${deniedCount}টি, ব্যর্থ (failed): ${failedCount}টি।`,
        detailEn: `Denied: ${deniedCount}, failed: ${failedCount}.`,
        actionBn: 'অডিট লগ পেজে গিয়ে অননুমোদিত চেষ্টা বা ব্যর্থ পরিবর্তনের কারণ যাচাই করুন।',
        actionEn: 'Review denied or failed entries in Audit Logs.',
        route: '/admin/system/audit',
        routeLabelBn: 'অডিট লগ',
        routeLabelEn: 'Audit Logs',
      });
    }
  }

  if (input.adminRoles) {
    const activeSuperAdmins = input.adminRoles.filter(
      (r) => r.admin_role === 'super_admin' && r.is_active
    );
    if (activeSuperAdmins.length === 0) {
      push({
        id: 'security:no-super-admin',
        domain: 'security',
        severity: 'critical',
        titleBn: 'কোনো সক্রিয় Super Admin অ্যাকাউন্ট পাওয়া যায়নি',
        titleEn: 'No active Super Admin account found',
        detailBn: 'রোল ম্যানেজমেন্ট ও উচ্চ-পর্যায়ের সেটিংস লক হয়ে যেতে পারে।',
        detailEn: 'High-privilege governance and role management may become locked out.',
        actionBn: 'অ্যাডমিন অ্যাক্সেস পেজ বা Supabase থেকে কমপক্ষে একজন সক্রিয় Super Admin নিশ্চিত করুন।',
        actionEn: 'Ensure at least one active super_admin in Admin Access or Supabase.',
        route: '/admin/account/access',
        routeLabelBn: 'অ্যাডমিন অ্যাক্সেস',
        routeLabelEn: 'Admin Access',
      });
    }
  }

  // 8. Live Browser & Design System Integrity Checks
  if (input.runtime) {
    if (!input.runtime.overflowOk) {
      push({
        id: 'ui:horizontal-overflow',
        domain: 'security',
        severity: 'warning',
        titleBn: `বর্তমান স্ক্রিনে আনুভূমিক ওভারফ্লো ধরা পড়েছে (${input.runtime.scrollWidth}px > ${input.runtime.viewportWidth}px)`,
        titleEn: `Horizontal overflow detected (${input.runtime.scrollWidth}px > ${input.runtime.viewportWidth}px)`,
        detailBn: 'মোবাইল বা ছোট স্ক্রিনে কনটেন্ট ডানদিকে কেটে যেতে পারে।',
        detailEn: 'Content overflows past the viewport width on the current screen.',
        actionBn: 'প্রভাবিত পেজে min-w-0, overflow-x-auto বা রেসপন্সিভ গ্রিড ঠিক করুন।',
        actionEn: 'Fix layout width using min-w-0, overflow-x-auto, or responsive grids.',
        route: '/admin/system/diagnostics',
        routeLabelBn: 'সিস্টেম স্পেক',
        routeLabelEn: 'System Spec',
      });
    }
    if (!input.runtime.adminRadiusTokenOk) {
      push({
        id: 'ui:design-tokens-missing',
        domain: 'security',
        severity: 'warning',
        titleBn: 'অ্যাডমিন ডিজাইন টোকেন (--admin-radius-control) লোড হয়নি',
        titleEn: 'Admin design token (--admin-radius-control) missing',
        detailBn: 'গ্লোবাল অ্যাডমিন থিম CSS সঠিকভাবে প্রয়োগ হয়নি।',
        detailEn: 'Global admin CSS variables were not found on the active root.',
        actionBn: 'src/index.css-এ .admin-theme ভ্যারিয়েবল ও Tailwind বিল্ড যাচাই করুন।',
        actionEn: 'Verify .admin-theme tokens in src/index.css and rebuild.',
        route: '/admin/system/security',
        routeLabelBn: 'নিরাপত্তা',
        routeLabelEn: 'Security',
      });
    }
    if (!input.runtime.metaTitleOk || !input.runtime.metaDescOk) {
      push({
        id: 'ui:meta-incomplete',
        domain: 'settings',
        severity: 'info',
        titleBn: 'HTML টাইটেল বা meta description অসম্পূর্ণ',
        titleEn: 'HTML title or meta description is incomplete',
        detailBn: `title="${input.runtime.metaTitle || 'empty'}", desc=${input.runtime.metaDescOk ? 'OK' : 'Missing'}।`,
        detailEn: `title="${input.runtime.metaTitle || 'empty'}", desc=${input.runtime.metaDescOk ? 'OK' : 'Missing'}.`,
        actionBn: 'index.html-এ সঠিক BetonHisab টাইটেল ও বিবরণ যুক্ত করুন।',
        actionEn: 'Set proper BetonHisab <title> and meta description in index.html.',
        route: '/admin/settings',
        routeLabelBn: 'সাধারণ সেটিংস',
        routeLabelEn: 'General Settings',
      });
    }
    if (!input.runtime.secureContext) {
      push({
        id: 'security:insecure-context',
        domain: 'security',
        severity: 'info',
        titleBn: 'HTTPS Secure Context সক্রিয় নয়',
        titleEn: 'HTTPS secure context is not active',
        detailBn: 'HTTPS ছাড়া PWA, ক্লিপবোর্ড ও পুশ নোটিফিকেশন সীমিত থাকতে পারে।',
        detailEn: 'PWA, clipboard, and push APIs require HTTPS in production.',
        actionBn: 'প্রোডাকশন ডিপ্লয়মেন্টে HTTPS নিশ্চিত করুন।',
        actionEn: 'Ensure HTTPS is enforced on production hosting.',
        route: '/admin/system/security',
        routeLabelBn: 'নিরাপত্তা',
        routeLabelEn: 'Security',
      });
    }
  }

  findings.sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);

  // Build exact 32-section coverage matrix
  const sectionStatuses: AdminSectionStatusRow[] = ADMIN_SECTION_CATALOG.map((meta) => {
    const linked = findings.filter((f) => f.route === meta.route);
    if (skippedSet.has(meta.domain)) {
      return { meta, status: 'skipped', findingCount: 0, highestSeverity: null };
    }
    if (failedRoutes.has(meta.route)) {
      return {
        meta,
        status: 'unverified',
        findingCount: linked.length,
        highestSeverity: linked[0]?.severity ?? 'warning',
      };
    }
    if (linked.length === 0) {
      return { meta, status: 'healthy', findingCount: 0, highestSeverity: null };
    }
    const top = linked[0].severity;
    return {
      meta,
      status: top,
      findingCount: linked.length,
      highestSeverity: top,
    };
  });

  const byDomain: Record<DiagnosticDomain, number> = {
    overview: 0,
    database: 0,
    settings: 0,
    support: 0,
    users: 0,
    payroll: 0,
    content: 0,
    security: 0,
  };
  let critical = 0;
  let warning = 0;
  let info = 0;

  for (const f of findings) {
    byDomain[f.domain] += 1;
    if (f.severity === 'critical') critical += 1;
    else if (f.severity === 'warning') warning += 1;
    else info += 1;
  }

  const healthySections = sectionStatuses.filter((s) => s.status === 'healthy').length;
  const skippedSections = sectionStatuses.filter((s) => s.status === 'skipped').length;
  const issueSections = sectionStatuses.filter(
    (s) => s.status === 'critical' || s.status === 'warning' || s.status === 'unverified'
  ).length;

  const overallStatus: AdminDiagnosticsSummary['overallStatus'] =
    critical > 0 ? 'critical' : warning > 0 ? 'attention' : 'healthy';

  return {
    checkedAt,
    checkedDomains: input.checkedDomains,
    skippedDomains: input.skippedDomains ?? [],
    findings,
    sectionStatuses,
    runtime: input.runtime ?? null,
    summary: {
      critical,
      warning,
      info,
      total: findings.length,
      checkedDomainsCount: input.checkedDomains.length,
      skippedDomainsCount: (input.skippedDomains ?? []).length,
      totalSections: ADMIN_SECTION_CATALOG.length,
      healthySections,
      issueSections,
      skippedSections,
      overallStatus,
      byDomain,
    },
  };
}

function buildContextBlock(lang: 'bn' | 'en'): string {
  if (lang === 'bn') {
    return [
      'প্রজেক্ট প্রসঙ্গ (BetonHisab — বেতন হিসাব):',
      '- ধরন: ব্যক্তিগত RMG কর্মীদের মোবাইল-ফার্স্ট বেতন, হাজিরা, ওভারটাইম, ছুটি ও পে-স্লিপ PWA।',
      '- মূল ব্র্যান্ড রঙ: Graphite Black (#0B0D0E), Neon Lime Green (#39FF14), Pure White (#FFFFFF)। ডিফল্ট ওয়ার্কার অ্যাকসেন্ট: #B8FF35।',
      '- অ্যাডমিন কনসোল রঙ: Canvas #09090B, Card #141418, Border #232329, Primary #E5484D, Success #30A46C, Warning #E5A000, Info #3B82F6।',
      '- টেক স্ট্যাক: React + Vite + Tailwind v4 + TypeScript + i18next (BN/EN) + Supabase (PostgreSQL, strict RLS, RPC)।',
      '- বাধ্যতামূলক নিয়ম: পুরোনো বেতন/হাজিরা ডেটা ও RLS অক্ষত রাখুন, কোনো ডুপ্লিকেট বা ফেক ডেটা দেবেন না, মোবাইল-ফার্স্ট ও বাংলা/ইংরেজি সাপোর্ট বজায় রাখুন, এবং শেষে বাংলায় পূর্ণাঙ্গ অডিট রিপোর্ট দিন।',
    ].join('\n');
  }
  return [
    'Project Context (BetonHisab):',
    '- Product: Individual-first mobile-first RMG worker salary, attendance, overtime, leave, and payslip PWA (NOT company HR software).',
    '- Worker Brand Colors: Graphite Black (#0B0D0E), Neon Lime Green (#39FF14), Pure White (#FFFFFF). Default worker accent: #B8FF35.',
    '- Admin Console Palette: Canvas #09090B, Card #141418, Border #232329, Primary #E5484D, Success #30A46C, Warning #E5A000, Info #3B82F6.',
    '- Tech Stack: React + Vite + Tailwind CSS v4 + TypeScript + i18next (BN/EN) + Supabase (PostgreSQL + strict RLS + RPCs).',
    '- Strict Rules: Preserve existing user/payroll records and RLS isolation, avoid duplicate code or fake data, support mobile + BN/EN, verify tests/typecheck/build, and report results clearly in Bengali.',
  ].join('\n');
}

export function generateFindingFixPrompt(
  finding: AdminDiagnosticFinding,
  lang: 'bn' | 'en'
): string {
  if (lang === 'bn') {
    return [
      `নিচের BetonHisab অ্যাডমিন প্যানেলের সমস্যাটি যাচাই করে নির্ভুলভাবে সমাধান করুন:`,
      '',
      `সমস্যা [${finding.severity.toUpperCase()}]: ${finding.titleBn}`,
      `বিভাগ / রুট: ${finding.domain} (${finding.route})`,
      finding.sourceFile ? `প্রধান ফাইল: ${finding.sourceFile}` : '',
      finding.detailBn ? `প্রাপ্ত তথ্য: ${finding.detailBn}` : '',
      `প্রাথমিক করণীয়: ${finding.actionBn}`,
      '',
      'বাস্তবায়ন নির্দেশনা:',
      '1. প্রথমে সংশ্লিষ্ট ফাইল ও Supabase স্কিমা/সার্ভিস পরীক্ষা করুন।',
      '2. মূল কারণ খুঁজে সবচেয়ে ছোট ও নিরাপদ সমাধান প্রয়োগ করুন; বিদ্যমান কার্যকারিতা ভাঙবেন না।',
      '3. ইউনিট টেস্ট, TypeScript চেক এবং বিল্ড যাচাই করুন।',
      '',
      buildContextBlock('bn'),
    ]
      .filter((line) => line !== undefined)
      .join('\n');
  }

  return [
    'Investigate and fix the following verified BetonHisab Admin Panel issue cleanly and minimally:',
    '',
    `Issue [${finding.severity.toUpperCase()}]: ${finding.titleEn}`,
    `Domain / Route: ${finding.domain} (${finding.route})`,
    finding.sourceFile ? `Primary File: ${finding.sourceFile}` : '',
    finding.detailEn ? `Measured Detail: ${finding.detailEn}` : '',
    `Recommended Fix: ${finding.actionEn}`,
    '',
    'Implementation Requirements:',
    '1. Inspect the relevant source files, shared utilities, and Supabase schema/RPCs before editing.',
    '2. Fix the root cause with the smallest safe change while preserving all working features and historical records.',
    '3. Verify with relevant unit tests, `tsc --noEmit`, and production build. Report honestly in Bengali.',
    '',
    buildContextBlock('en'),
  ]
    .filter((line) => line !== undefined)
    .join('\n');
}

export function generateFullAuditFixPrompt(
  report: AdminDiagnosticsReport,
  lang: 'bn' | 'en'
): string {
  const actionable = report.findings.filter(
    (f) => f.severity === 'critical' || f.severity === 'warning'
  );
  if (actionable.length === 0) {
    return generateProjectContextPrompt(lang);
  }

  if (lang === 'bn') {
    const items = actionable.map(
      (f, i) =>
        `${i + 1}. [${f.severity.toUpperCase()}] ${f.titleBn}\n   রুট: ${f.route}${f.sourceFile ? ` | ফাইল: ${f.sourceFile}` : ''}\n   তথ্য: ${f.detailBn || '—'}\n   করণীয়: ${f.actionBn}`
    );
    return [
      `BetonHisab অ্যাডমিন প্যানেলের লাইভ A-to-Z অডিটে পাওয়া ${actionable.length}টি সমস্যা অগ্রাধিকার অনুযায়ী সমাধান করুন:`,
      '',
      ...items,
      '',
      buildContextBlock('bn'),
    ].join('\n\n');
  }

  const items = actionable.map(
    (f, i) =>
      `${i + 1}. [${f.severity.toUpperCase()}] ${f.titleEn}\n   Route: ${f.route}${f.sourceFile ? ` | File: ${f.sourceFile}` : ''}\n   Detail: ${f.detailEn || '—'}\n   Action: ${f.actionEn}`
  );
  return [
    `Fix the following ${actionable.length} verified issue(s) reported by the BetonHisab Admin A-to-Z Audit Center in priority order:`,
    '',
    ...items,
    '',
    'Run relevant unit tests, TypeScript check, and production build after fixing. Report everything clearly in Bengali.',
    '',
    buildContextBlock('en'),
  ].join('\n\n');
}

export function generateProjectContextPrompt(lang: 'bn' | 'en'): string {
  const sectionsList = ADMIN_SECTION_CATALOG.map(
    (s) => `  ${String(s.serial).padStart(2, '0')}. ${lang === 'bn' ? s.labelBn : s.labelEn} (${s.route}) — ${s.sourceFile}`
  ).join('\n');

  return [
    buildContextBlock(lang),
    '',
    lang === 'bn'
      ? `সকল ৩২টি অ্যাডমিন সেকশন (${ADMIN_SECTION_CATALOG.length}):`
      : `All 32 Admin Panel Sections (${ADMIN_SECTION_CATALOG.length}):`,
    sectionsList,
  ].join('\n');
}

export function formatDiagnosticsReportText(
  report: AdminDiagnosticsReport,
  isBn: boolean
): string {
  const header = isBn
    ? [
        'BetonHisab Admin A-to-Z অডিট রিপোর্ট',
        `সময়: ${new Date(report.checkedAt).toLocaleString()}`,
        `অবস্থা: ${report.summary.overallStatus.toUpperCase()} | গুরুতর: ${report.summary.critical} | সতর্কতা: ${report.summary.warning} | তথ্য: ${report.summary.info}`,
        `সেকশন কভারেজ: ${report.summary.healthySections}/${report.summary.totalSections} স্বাভাবিক | সমস্যা: ${report.summary.issueSections} | স্কিপড: ${report.summary.skippedSections}`,
        '---',
      ]
    : [
        'BetonHisab Admin A-to-Z Diagnostics Report',
        `Checked: ${new Date(report.checkedAt).toLocaleString()}`,
        `Status: ${report.summary.overallStatus.toUpperCase()} | Critical: ${report.summary.critical} | Warning: ${report.summary.warning} | Info: ${report.summary.info}`,
        `Section Coverage: ${report.summary.healthySections}/${report.summary.totalSections} healthy | Issues: ${report.summary.issueSections} | Skipped: ${report.summary.skippedSections}`,
        '---',
      ];

  if (report.findings.length === 0) {
    return [
      ...header,
      isBn
        ? 'কোনো সমস্যা বা অসামঞ্জস্যতা পাওয়া যায়নি।'
        : 'No issues or anomalies detected.',
    ].join('\n');
  }

  const lines = report.findings.map((f, idx) =>
    isBn
      ? `${idx + 1}. [${f.severity.toUpperCase()}] [${f.domain}] ${f.titleBn}\n   সমস্যা: ${f.detailBn}\n   করণীয়: ${f.actionBn} (${f.route}${f.sourceFile ? ` · ${f.sourceFile}` : ''})`
      : `${idx + 1}. [${f.severity.toUpperCase()}] [${f.domain}] ${f.titleEn}\n   Issue: ${f.detailEn}\n   Action: ${f.actionEn} (${f.route}${f.sourceFile ? ` · ${f.sourceFile}` : ''})`
  );

  return [...header, ...lines].join('\n\n');
}
