import type { AdminPermission } from './adminAuthHelpers';
import {
  fetchAccountDeletionRequests,
  fetchAdAnalytics,
  fetchAdminRoleRecords,
  fetchAdsAdmin,
  fetchAppSettings,
  fetchAuditLogs,
  fetchCompaniesAdmin,
  fetchContentItems,
  fetchDesignationsAdmin,
  fetchFeatureFlags,
  fetchGradesAdmin,
  fetchHelplinesAdmin,
  fetchNotificationsAdmin,
  fetchPlatformHolidays,
  fetchPlatformStats,
  fetchSupportTickets,
  fetchSystemErrorLogs,
  runSystemHealthCheck,
} from './adminService';
import { runFullMigrationDiagnostics } from './migrationDiagnosticsService';
import {
  evaluateAdminDiagnostics,
  type AdminDiagnosticsInput,
  type AdminDiagnosticsReport,
  type AdminProbeFailure,
  type AdminRuntimeIntegrity,
  type DiagnosticDomain,
} from '../utils/adminDiagnostics';

async function checkServiceWorkerState(): Promise<{
  supported: boolean;
  registeredCount: number;
}> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return { supported: false, registeredCount: 0 };
  }
  try {
    const regs = await navigator.serviceWorker.getRegistrations();
    return { supported: true, registeredCount: regs.length };
  } catch {
    return { supported: true, registeredCount: 0 };
  }
}

function collectRuntimeIntegrity(): AdminRuntimeIntegrity | null {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return null;
  }
  let localStorageOk = false;
  try {
    const testKey = '__bh_diag_test__';
    window.localStorage.setItem(testKey, '1');
    window.localStorage.removeItem(testKey);
    localStorageOk = true;
  } catch {
    localStorageOk = false;
  }

  const adminRoot = document.querySelector('.admin-theme') ?? document.documentElement;
  const adminRadiusTokenOk = Boolean(
    getComputedStyle(adminRoot).getPropertyValue('--admin-radius-control').trim()
  );

  const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
  const scrollWidth = document.documentElement.scrollWidth;
  const metaTitle = (document.title || '').trim();
  const metaDesc =
    document.querySelector<HTMLMetaElement>('meta[name="description"]')?.content?.trim() ?? '';

  return {
    secureContext: Boolean(window.isSecureContext),
    localStorageOk,
    adminRadiusTokenOk,
    viewportWidth,
    scrollWidth,
    overflowOk: scrollWidth <= viewportWidth + 1,
    metaTitle,
    metaTitleOk: metaTitle.length > 0 && !/vite\s*\+\s*react/i.test(metaTitle),
    metaDescOk: metaDesc.length > 0,
  };
}

/**
 * Runs a single permission-scoped A-to-Z diagnostic scan across all 32 Admin Panel
 * sections using live Supabase data and browser runtime checks. Zero fake data, zero mutation.
 */
export async function runFullAdminDiagnostics(
  can: (perm: AdminPermission) => boolean
): Promise<AdminDiagnosticsReport> {
  const checkedDomains: DiagnosticDomain[] = ['overview'];
  const skippedDomains: DiagnosticDomain[] = [];
  const probeFailures: AdminProbeFailure[] = [];

  const input: AdminDiagnosticsInput = {
    checkedDomains,
    skippedDomains,
    probeFailures,
    runtime: collectRuntimeIntegrity(),
  };

  const tasks: Array<Promise<void>> = [];

  // Overview stats (safe for any authenticated admin)
  tasks.push(
    fetchPlatformStats()
      .then((res) => {
        if (res.ok && res.data) input.platformStats = res.data;
      })
      .catch(() => {
        // Handled separately if migrations/health fail.
      })
  );

  // 1. Database & Migrations (requires view_system_health)
  if (can('view_system_health')) {
    checkedDomains.push('database');
    tasks.push(
      runSystemHealthCheck()
        .then((res) => {
          input.health = res;
        })
        .catch((err) => {
          probeFailures.push({
            domain: 'database',
            labelBn: 'সিস্টেম স্বাস্থ্য পরীক্ষা',
            labelEn: 'System Health Check',
            message: err instanceof Error ? err.message : 'Health check failed.',
            route: '/admin/system/health',
          });
        })
    );
    tasks.push(
      runFullMigrationDiagnostics()
        .then((res) => {
          input.migrations = res;
        })
        .catch((err) => {
          probeFailures.push({
            domain: 'database',
            labelBn: 'SQL মাইগ্রেশন যাচাই',
            labelEn: 'SQL Migration Diagnostics',
            message: err instanceof Error ? err.message : 'Migration scan failed.',
            route: '/admin/system/migrations',
          });
        })
    );
    tasks.push(
      checkServiceWorkerState().then((sw) => {
        input.swSupported = sw.supported;
        input.swRegisteredCount = sw.registeredCount;
      })
    );
  } else {
    skippedDomains.push('database');
  }

  // 2. App Settings & Feature Flags
  if (can('manage_settings')) {
    checkedDomains.push('settings');
    tasks.push(
      fetchAppSettings().then((res) => {
        if (res.ok && res.data) input.settings = res.data;
        else {
          probeFailures.push({
            domain: 'settings',
            labelBn: 'অ্যাপ সেটিংস',
            labelEn: 'App Settings',
            message: res.message || 'Unable to load app settings.',
            route: '/admin/settings',
          });
        }
      })
    );
    tasks.push(
      fetchFeatureFlags().then((res) => {
        if (res.ok && res.data) input.featureFlags = res.data;
        else {
          probeFailures.push({
            domain: 'settings',
            labelBn: 'ফিচার ফ্ল্যাগস',
            labelEn: 'Feature Flags',
            message: res.message || 'Unable to load feature flags.',
            route: '/admin/settings/features',
          });
        }
      })
    );
  } else {
    skippedDomains.push('settings');
  }

  // 3. Support Tickets, Feedback & Bugs
  if (can('view_support')) {
    checkedDomains.push('support');
    tasks.push(
      fetchSupportTickets().then((res) => {
        if (res.ok && res.data) input.supportTickets = res.data;
        else {
          probeFailures.push({
            domain: 'support',
            labelBn: 'সাপোর্ট টিকেট',
            labelEn: 'Support Tickets',
            message: res.message || 'Unable to load support tickets.',
            route: '/admin/support',
          });
        }
      })
    );
  } else {
    skippedDomains.push('support');
  }

  // 4. Users & Deletion Queue
  if (can('view_users')) {
    checkedDomains.push('users');
    tasks.push(
      fetchAccountDeletionRequests('all').then((res) => {
        if (res.ok && res.data) input.deletionRequests = res.data;
        else if (res.errorCode !== 'MIGRATION_REQUIRED') {
          probeFailures.push({
            domain: 'users',
            labelBn: 'ডিলিট রিকোয়েস্ট কিউ',
            labelEn: 'Account Deletion Queue',
            message: res.message || 'Unable to load deletion requests.',
            route: '/admin/users/deletions',
          });
        }
      })
    );
  } else {
    skippedDomains.push('users');
  }

  // 5. RMG Payroll & Reference Data
  if (can('manage_reference_data')) {
    checkedDomains.push('payroll');
    tasks.push(
      fetchGradesAdmin().then((res) => {
        if (res.ok && res.data) input.grades = res.data;
        else {
          probeFailures.push({
            domain: 'payroll',
            labelBn: 'মজুরি গ্রেড',
            labelEn: 'Wage Grades',
            message: res.message || 'Unable to load wage grades.',
            route: '/admin/rmg/grades',
          });
        }
      })
    );
    tasks.push(
      fetchPlatformHolidays().then((res) => {
        if (res.ok && res.data) input.holidays = res.data;
        else {
          probeFailures.push({
            domain: 'payroll',
            labelBn: 'সরকারি ছুটি',
            labelEn: 'Platform Holidays',
            message: res.message || 'Unable to load platform holidays.',
            route: '/admin/rmg/holidays',
          });
        }
      })
    );
    tasks.push(
      fetchCompaniesAdmin().then((res) => {
        if (res.ok && res.data) input.companies = res.data;
      })
    );
    tasks.push(
      fetchDesignationsAdmin().then((res) => {
        if (res.ok && res.data) input.designations = res.data;
      })
    );
  } else {
    skippedDomains.push('payroll');
  }

  // 6. Communication (Notifications, Content, Helplines) & Monetization (Ads)
  const canNotif = can('manage_notifications');
  const canContent = can('manage_content');
  const canAds = can('manage_ads');
  if (canNotif || canContent || canAds) {
    checkedDomains.push('content');
    if (canNotif) {
      tasks.push(
        fetchNotificationsAdmin({ scope: 'global' }).then((res) => {
          if (res.ok && res.data) input.notifications = res.data;
        })
      );
    }
    if (canAds) {
      tasks.push(
        fetchAdsAdmin().then((res) => {
          if (res.ok && res.data) input.ads = res.data;
          else {
            probeFailures.push({
              domain: 'content',
              labelBn: 'বিজ্ঞাপন',
              labelEn: 'Ads',
              message: res.message || 'Unable to load ads.',
              route: '/admin/ads',
            });
          }
        })
      );
      tasks.push(
        fetchAdAnalytics(30).then((res) => {
          if (res.ok && res.data) input.adAnalytics = res.data;
        })
      );
    }
    if (canContent) {
      tasks.push(
        fetchHelplinesAdmin().then((res) => {
          if (res.ok && res.data) input.helplines = res.data;
        })
      );
      tasks.push(
        fetchContentItems().then((res) => {
          if (res.ok && res.data) input.contentItems = res.data;
        })
      );
    }
  } else {
    skippedDomains.push('content');
  }

  // 7. Security, Runtime Error Logs, Audit Trail & Super Admin Roles
  const canHealth = can('view_system_health');
  const canAudit = can('view_audit_logs');
  const canRoles = can('manage_admin_roles');
  if (canHealth || canAudit || canRoles) {
    checkedDomains.push('security');
    if (canHealth) {
      tasks.push(
        fetchSystemErrorLogs().then((res) => {
          if (res.ok && res.data) input.errorLogs = res.data;
        })
      );
    }
    if (canAudit) {
      tasks.push(
        fetchAuditLogs({ limit: 100 }).then((res) => {
          if (res.ok && res.data) input.auditLogs = res.data;
          else {
            probeFailures.push({
              domain: 'security',
              labelBn: 'অডিট লগ',
              labelEn: 'Audit Logs',
              message: res.message || 'Unable to load audit logs.',
              route: '/admin/system/audit',
            });
          }
        })
      );
    }
    if (canRoles) {
      tasks.push(
        fetchAdminRoleRecords().then((res) => {
          if (res.ok && res.data) input.adminRoles = res.data;
        })
      );
    }
  } else {
    skippedDomains.push('security');
  }

  await Promise.allSettled(tasks);
  return evaluateAdminDiagnostics(input);
}
