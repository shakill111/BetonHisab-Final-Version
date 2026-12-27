/**
 * Pure, deterministic A-to-Z Admin Panel diagnostics & integrity rule engine.
 * Decoupled from React and Supabase so every detection rule is unit-testable
 * and never relies on fake data or guesswork.
 */

import type {
  AccountDeletionRequestRecord,
  AdminAuditLog,
  AdminGradeRecord,
  AdminRoleRecord,
  AppFeatureFlag,
  AppSettingRecord,
  AppVersionPolicy,
  ContentItem,
  PlatformDesignation,
  PlatformHoliday,
  SupportTicket,
  SystemErrorLog,
  SystemHealthReport,
} from '../types/admin';
import type { AdPlacement, Company, Helpline } from '../types/rmg';
import type { FullMigrationReport } from '../services/migrationDiagnosticsService';

export type DiagnosticSeverity = 'critical' | 'warning' | 'info';

export type DiagnosticDomain =
  | 'database'
  | 'settings'
  | 'support'
  | 'users'
  | 'payroll'
  | 'content'
  | 'security';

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
}

export interface AdminProbeFailure {
  domain: DiagnosticDomain;
  labelBn: string;
  labelEn: string;
  message: string;
  route: string;
}

export interface AdminDiagnosticsInput {
  nowIso?: string;
  checkedDomains: DiagnosticDomain[];
  skippedDomains?: DiagnosticDomain[];
  probeFailures?: AdminProbeFailure[];
  health?: SystemHealthReport | null;
  migrations?: FullMigrationReport | null;
  settings?: AppSettingRecord[] | null;
  featureFlags?: AppFeatureFlag[] | null;
  supportTickets?: SupportTicket[] | null;
  deletionRequests?: AccountDeletionRequestRecord[] | null;
  grades?: AdminGradeRecord[] | null;
  holidays?: PlatformHoliday[] | null;
  companies?: Company[] | null;
  designations?: PlatformDesignation[] | null;
  ads?: AdPlacement[] | null;
  helplines?: Helpline[] | null;
  contentItems?: ContentItem[] | null;
  errorLogs?: SystemErrorLog[] | null;
  auditLogs?: AdminAuditLog[] | null;
  adminRoles?: AdminRoleRecord[] | null;
  swSupported?: boolean;
  swRegisteredCount?: number;
}

export interface AdminDiagnosticsSummary {
  critical: number;
  warning: number;
  info: number;
  total: number;
  checkedDomainsCount: number;
  skippedDomainsCount: number;
  overallStatus: 'healthy' | 'attention' | 'critical';
  byDomain: Record<DiagnosticDomain, number>;
}

export interface AdminDiagnosticsReport {
  checkedAt: string;
  checkedDomains: DiagnosticDomain[];
  skippedDomains: DiagnosticDomain[];
  findings: AdminDiagnosticFinding[];
  summary: AdminDiagnosticsSummary;
}

const SEVERITY_RANK: Record<DiagnosticSeverity, number> = {
  critical: 0,
  warning: 1,
  info: 2,
};

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

/**
 * Compares simple dot-separated numeric versions (e.g. "1.2.10" vs "1.2.3").
 * Returns -1 if a < b, 0 if equal, 1 if a > b, or null if either cannot be parsed.
 */
export function compareSimpleVersions(a: string, b: string): number | null {
  const cleanA = a.trim().replace(/^v/i, '');
  const cleanB = b.trim().replace(/^v/i, '');
  if (!cleanA || !cleanB) return null;
  const partsA = cleanA.split('.');
  const partsB = cleanB.split('.');
  if (
    !partsA.every((p) => /^\d+$/.test(p)) ||
    !partsB.every((p) => /^\d+$/.test(p))
  ) {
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

export function evaluateAdminDiagnostics(
  input: AdminDiagnosticsInput
): AdminDiagnosticsReport {
  const nowMs = input.nowIso ? Date.parse(input.nowIso) : Date.now();
  const checkedAt = input.nowIso ?? new Date(nowMs).toISOString();
  const findings: AdminDiagnosticFinding[] = [];
  const push = (f: AdminDiagnosticFinding) => findings.push(f);

  // 0. Honest reporting of any failed/blocked probes
  for (const fail of input.probeFailures ?? []) {
    push({
      id: `probe-fail:${fail.domain}:${fail.labelEn}`,
      domain: fail.domain,
      severity: 'warning',
      titleBn: `${fail.labelBn} যাচাই করা যায়নি`,
      titleEn: `Could not inspect ${fail.labelEn}`,
      detailBn: fail.message,
      detailEn: fail.message,
      actionBn: 'সেশন, পারমিশন অথবা সংশ্লিষ্ট মাইগ্রেশন যাচাই করে পুনরায় স্ক্যান করুন।',
      actionEn: 'Check session, permissions, or related migration and re-run the scan.',
      route: fail.route,
      routeLabelBn: 'সেকশন খুলুন',
      routeLabelEn: 'Open Section',
    });
  }

  // 1. Database & Migrations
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

  // 2. App Settings, Maintenance, Version Policy & Feature Flags
  if (input.settings) {
    const byKey = new Map(input.settings.map((s) => [s.setting_key, s.value]));
    const expectedCoreKeys: Array<AppSettingRecord['setting_key']> = [
      'general',
      'maintenance',
      'app_version_policy',
    ];
    const missingKeys = expectedCoreKeys.filter((k) => !byKey.has(k));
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

    const maintenance = byKey.get('maintenance') as { enabled?: boolean } | undefined;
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

    const registration = byKey.get('registration') as
      | { allow_registration?: boolean; enabled?: boolean }
      | undefined;
    if (
      registration?.allow_registration === false ||
      registration?.enabled === false
    ) {
      push({
        id: 'settings:registration-closed',
        domain: 'settings',
        severity: 'info',
        titleBn: 'নতুন ইউজার রেজিস্ট্রেশন বন্ধ রয়েছে',
        titleEn: 'New user registration is disabled',
        detailBn: 'বর্তমানে নতুন কর্মীরা অ্যাকাউন্ট খুলতে পারবেন না।',
        detailEn: 'New workers cannot create accounts while disabled.',
        actionBn: 'ইচ্ছাকৃত না হলে রেজিস্ট্রেশন সেটিংস থেকে পুনরায় চালু করুন।',
        actionEn: 'Re-enable registration if this is not intentional.',
        route: '/admin/settings/registration',
        routeLabelBn: 'রেজিস্ট্রেশন',
        routeLabelEn: 'Registration',
      });
    }

    const vp = byKey.get('app_version_policy') as Partial<AppVersionPolicy> | undefined;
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

  // 3. Support Tickets & SLA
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

  // 4. Users & Account Deletion Queue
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
        titleBn: `${overdue.length}টি অ্যাকাউন্ট ডিলিট রিকোয়েস্ট ৭ দিনের বেশি সময় ধরে ঝুলে আছে`,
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

  if (input.designations && input.designations.filter((d) => d.is_active).length === 0) {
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
  }

  // 6. Ads, Helplines & Content
  if (input.ads) {
    const brokenActiveAds = input.ads.filter(
      (a) => a.is_active && (!isSafeHttpUrl(a.image_url) || !isSafeHttpUrl(a.target_url))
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
  }

  if (input.helplines && input.helplines.length === 0) {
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
  }

  // 7. Security, Runtime Errors, Audit Failures & Super Admin Coverage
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

  findings.sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);

  const byDomain: Record<DiagnosticDomain, number> = {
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

  const overallStatus: AdminDiagnosticsSummary['overallStatus'] =
    critical > 0 ? 'critical' : warning > 0 ? 'attention' : 'healthy';

  return {
    checkedAt,
    checkedDomains: input.checkedDomains,
    skippedDomains: input.skippedDomains ?? [],
    findings,
    summary: {
      critical,
      warning,
      info,
      total: findings.length,
      checkedDomainsCount: input.checkedDomains.length,
      skippedDomainsCount: (input.skippedDomains ?? []).length,
      overallStatus,
      byDomain,
    },
  };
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
        `যাচাইকৃত বিভাগ: ${report.summary.checkedDomainsCount}`,
        '---',
      ]
    : [
        'BetonHisab Admin A-to-Z Diagnostics Report',
        `Checked: ${new Date(report.checkedAt).toLocaleString()}`,
        `Status: ${report.summary.overallStatus.toUpperCase()} | Critical: ${report.summary.critical} | Warning: ${report.summary.warning} | Info: ${report.summary.info}`,
        `Domains checked: ${report.summary.checkedDomainsCount}`,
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
      ? `${idx + 1}. [${f.severity.toUpperCase()}] [${f.domain}] ${f.titleBn}\n   সমস্যা: ${f.detailBn}\n   করণীয়: ${f.actionBn} (${f.route})`
      : `${idx + 1}. [${f.severity.toUpperCase()}] [${f.domain}] ${f.titleEn}\n   Issue: ${f.detailEn}\n   Action: ${f.actionEn} (${f.route})`
  );

  return [...header, ...lines].join('\n\n');
}
