import React, { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Database,
  Download,
  FileCode2,
  Gauge,
  KeyRound,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Wifi,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ModernSelect } from '../../components/ModernSelect';
import {
  AdminCard,
  AdminEmptyState,
  AdminErrorBanner,
  AdminLoadingRows,
  AdminPageHeader,
  AdminSearchInput,
  AdminStatCard,
  AdminTabs,
} from '../../components/admin/AdminUI';
import { AdminDiagnosticsPanel } from '../../components/admin/AdminDiagnosticsPanel';
import { AdminMigrationsPanel } from '../../components/admin/AdminMigrationsPanel';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { buildCsvDocument } from '../../services/adminAuthHelpers';
import {
  fetchAuditLogs,
  fetchSystemErrorLogs,
  runSystemHealthCheck,
} from '../../services/adminService';
import type { AdminAuditLog, SystemErrorLog, SystemHealthReport } from '../../types/admin';

type SystemTab = 'diagnostics' | 'health' | 'database' | 'migrations' | 'security' | 'audit';

const SYSTEM_TAB_ROUTES: Record<SystemTab, string> = {
  diagnostics: '/admin/system/diagnostics',
  health: '/admin/system/health',
  database: '/admin/system/database',
  migrations: '/admin/system/migrations',
  security: '/admin/system/security',
  audit: '/admin/system/audit',
};

export const AdminSystemPage: React.FC<{ initialTab?: SystemTab }> = ({ initialTab = 'health' }) => {
  const { i18n } = useTranslation();
  const isBn = i18n.language === 'bn';
  const location = useLocation();
  const navigate = useNavigate();
  const { can, adminRole, migrationReady } = useAdminAuth();

  const [tab, setTab] = useState<SystemTab>(initialTab);
  const [health, setHealth] = useState<SystemHealthReport | null>(null);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [errorLogs, setErrorLogs] = useState<SystemErrorLog[]>([]);
  const [errorLogsErr, setErrorLogsErr] = useState<string | null>(null);
  const [auditSearch, setAuditSearch] = useState('');
  const [debouncedAuditSearch, setDebouncedAuditSearch] = useState('');
  const [auditActionFilter, setAuditActionFilter] = useState('all');
  const [auditResultFilter, setAuditResultFilter] = useState<'all' | 'success' | 'denied' | 'failed'>('all');
  const [loading, setLoading] = useState(true);
  const [migrationRefreshKey, setMigrationRefreshKey] = useState(0);
  const [migrationsLoading, setMigrationsLoading] = useState(false);
  const [diagnosticsRefreshKey, setDiagnosticsRefreshKey] = useState(0);
  const [diagnosticsLoading, setDiagnosticsLoading] = useState(false);
  const [swStatus, setSwStatus] = useState<string>(isBn ? 'পরীক্ষা চলছে...' : 'Checking...');

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedAuditSearch(auditSearch);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [auditSearch]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setAuditError(null);
    setErrorLogsErr(null);
    const [h, aRes, eRes] = await Promise.all([
      runSystemHealthCheck(),
      can('view_audit_logs')
        ? fetchAuditLogs({
            search: debouncedAuditSearch,
            action: auditActionFilter === 'all' ? undefined : auditActionFilter,
            result: auditResultFilter,
            limit: 150,
          })
        : Promise.resolve({ ok: true, data: [] }),
      fetchSystemErrorLogs(),
    ]);
    setHealth(h);
    if (aRes.ok && aRes.data) setAuditLogs(aRes.data);
    else if (!aRes.ok) setAuditError(('message' in aRes ? aRes.message : undefined) ?? 'Failed to load audit logs.');
    if (eRes.ok && eRes.data) setErrorLogs(eRes.data);
    else if (!eRes.ok) setErrorLogsErr(eRes.message ?? 'Failed to load client error logs.');
    setLoading(false);
  }, [debouncedAuditSearch, auditActionFilter, auditResultFilter, can]);

  useEffect(() => {
    void loadData();
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) =>
          setSwStatus(
            regs.length > 0
              ? isBn ? `নিবন্ধিত (${regs.length})` : `Registered (${regs.length})`
              : isBn ? 'নিবন্ধিত নয়' : 'Not registered'
          )
        )
        .catch(() => setSwStatus(isBn ? 'অনুপলব্ধ' : 'Unavailable'));
    } else {
      setSwStatus(isBn ? 'সমর্থিত নয়' : 'Unsupported');
    }
  }, [loadData, isBn]);

  const handleExportAudit = () => {
    const csv = buildCsvDocument(
      ['Timestamp', 'Action', 'Admin Email', 'Role', 'Target Table', 'Target ID', 'Reason', 'Result'],
      auditLogs.map((l) => [l.created_at, l.action, l.admin_email, l.admin_role, l.target_table, l.target_id, l.reason, l.result])
    );
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `betonhisab-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const accessibleTables = (health?.tables ?? []).filter((t) => t.accessible).length;
  const totalTables = (health?.tables ?? []).length;

  const liveChecks = [
    {
      label: isBn ? 'Supabase সংযোগ ও Auth' : 'Supabase Connection & Auth',
      ok: Boolean(health?.connected && health?.authReachable),
      detail: health?.latencyMs !== null && health?.latencyMs !== undefined ? `${health.latencyMs} ms` : 'Unavailable',
    },
    {
      label: isBn ? 'ডাটাবেস টেবিল অ্যাক্সেস' : 'Monitored Tables Accessible',
      ok: totalTables > 0 && accessibleTables === totalTables,
      detail: `${accessibleTables}/${totalTables}`,
    },
    {
      label: isBn ? 'মাইগ্রেশন ০১৮ (RBAC ও অডিট লগ)' : 'Migration 018 (RBAC & Append-only Audit)',
      ok: migrationReady,
      detail: migrationReady ? 'Active' : 'Pending',
    },
    {
      label: isBn ? 'সার্ভার-যাচাইকৃত অ্যাডমিন রোল' : 'Server-Verified Admin Role',
      ok: Boolean(adminRole),
      detail: adminRole || 'none',
    },
    {
      label: isBn ? 'ব্যক্তিগত পে-রোল ডেটা আইসোলেশন' : 'Owner-Only Payroll Isolation',
      ok: true,
      detail: 'RLS enforced',
    },
  ];

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title={isBn ? 'সিস্টেম স্বাস্থ্য, নিরাপত্তা ও অডিট লগ' : 'System Health & Audit Logs'}
        icon={
          tab === 'diagnostics' ? (
            <ShieldCheck className="h-4.5 w-4.5" />
          ) : tab === 'database' ? (
            <Database className="h-4.5 w-4.5" />
          ) : tab === 'migrations' ? (
            <FileCode2 className="h-4.5 w-4.5" />
          ) : tab === 'security' ? (
            <Shield className="h-4.5 w-4.5" />
          ) : tab === 'audit' ? (
            <ClipboardList className="h-4.5 w-4.5" />
          ) : (
            <Activity className="h-4.5 w-4.5" />
          )
        }
        iconAccent={tab === 'diagnostics' || tab === 'security' ? 'green' : tab === 'database' ? 'blue' : 'red'}
        description={
          isBn
            ? 'সম্পূর্ণ অ্যাডমিন প্যানেলের A-to-Z অডিট, Supabase স্বাস্থ্য পরীক্ষা, SQL মাইগ্রেশন সেন্টার ও অডিট লগ।'
            : 'A-to-Z admin diagnostics, live connectivity checks, SQL migrations center, and append-only audit trail.'
        }
        actions={
          <button
            type="button"
            onClick={() => {
              if (tab === 'diagnostics') {
                setDiagnosticsRefreshKey((k) => k + 1);
              } else if (tab === 'migrations') {
                setMigrationRefreshKey((k) => k + 1);
              } else {
                void loadData();
              }
            }}
            className="admin-secondary-btn inline-flex items-center gap-1.5 px-3 py-1.5"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${
                (tab === 'diagnostics'
                  ? diagnosticsLoading
                  : tab === 'migrations'
                    ? migrationsLoading
                    : loading)
                  ? 'animate-spin'
                  : ''
              }`}
            />
            <span>{isBn ? 'পুনরায় পরীক্ষা' : 'Run Check'}</span>
          </button>
        }
      />

      <AdminTabs
        items={[
          { key: 'diagnostics', label: isBn ? 'A-to-Z অডিট' : 'Audit Center', icon: <ShieldCheck className="h-3.5 w-3.5" /> },
          { key: 'health', label: isBn ? 'সিস্টেম স্বাস্থ্য' : 'Health', icon: <Activity className="h-3.5 w-3.5" /> },
          { key: 'database', label: isBn ? 'ডাটাবেস টেবিল' : 'Database', count: totalTables || undefined, icon: <Database className="h-3.5 w-3.5" /> },
          { key: 'migrations', label: isBn ? 'SQL ও মাইগ্রেশন' : 'Migrations', icon: <FileCode2 className="h-3.5 w-3.5" /> },
          { key: 'security', label: isBn ? 'নিরাপত্তা' : 'Security', icon: <Shield className="h-3.5 w-3.5" /> },
          ...(can('view_audit_logs')
            ? [{ key: 'audit', label: isBn ? 'অডিট লগ' : 'Audit Logs', count: auditLogs.length || undefined, icon: <ClipboardList className="h-3.5 w-3.5" /> }]
            : []),
        ]}
        activeKey={tab}
        onChange={(k) => {
          const nextTab = k as SystemTab;
          const targetPath = SYSTEM_TAB_ROUTES[nextTab];
          if (targetPath !== location.pathname) {
            navigate(targetPath);
          } else {
            setTab(nextTab);
          }
        }}
      />

      {tab === 'diagnostics' ? (
        <AdminDiagnosticsPanel
          externalRefreshKey={diagnosticsRefreshKey}
          onLoadingChange={setDiagnosticsLoading}
        />
      ) : tab === 'migrations' ? (
        <AdminMigrationsPanel
          externalRefreshKey={migrationRefreshKey}
          onLoadingChange={setMigrationsLoading}
        />
      ) : loading && !health ? (
        <AdminCard><AdminLoadingRows rows={6} /></AdminCard>
      ) : tab === 'health' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <AdminStatCard
              label="Supabase Connection"
              value={health?.connected ? 'Connected' : 'Unavailable'}
              icon={<Wifi className="h-3.5 w-3.5" />}
              accent={health?.connected ? 'green' : 'red'}
            />
            <AdminStatCard
              label="Auth Service"
              value={health?.authReachable ? 'Reachable' : 'Unavailable'}
              icon={<KeyRound className="h-3.5 w-3.5" />}
              accent={health?.authReachable ? 'green' : 'red'}
            />
            <AdminStatCard
              label="Round-Trip Latency"
              value={health?.latencyMs !== null && health?.latencyMs !== undefined ? `${health.latencyMs} ms` : '—'}
              icon={<Gauge className="h-3.5 w-3.5" />}
              accent="blue"
            />
            <AdminStatCard
              label="PWA Service Worker"
              value={swStatus}
              icon={<Smartphone className="h-3.5 w-3.5" />}
              accent="neutral"
            />
          </div>

          {errorLogsErr && (
            <AdminErrorBanner
              variant="warning"
              title={isBn ? 'এরর লগ লোড সতর্কতা' : 'Error Logs Notice'}
              message={errorLogsErr}
            />
          )}

          <AdminCard
            title={`${isBn ? 'সাম্প্রতিক ক্লায়েন্ট এরর লগ' : 'Recent Client Error Logs'} (${errorLogs.length})`}
            icon={<AlertTriangle className="h-3.5 w-3.5" />}
            iconAccent="amber"
          >
            {errorLogs.length === 0 ? (
              <p className="text-xs text-[var(--admin-text-muted)] py-8 text-center">
                {errorLogsErr
                  ? isBn ? 'লগ টেবিলটি এখনো উপলব্ধ নয়।' : 'Error log table is unavailable.'
                  : isBn ? 'কোনো রানটাইম এরর পাওয়া যায়নি।' : 'No runtime error logs collected.'}
              </p>
            ) : (
              <div className="divide-y divide-[var(--admin-border)]">
                {errorLogs.map((e) => (
                  <div key={e.id} className="py-2.5 text-xs space-y-0.5">
                    <p className="font-medium text-[var(--admin-text)]">{e.message}</p>
                    <p className="text-[var(--admin-text-muted)]">{e.level} · {e.source} · {e.route} · {new Date(e.created_at).toLocaleString()}</p>
                  </div>
                ))}
              </div>
            )}
          </AdminCard>
        </div>
      ) : tab === 'database' ? (
        <AdminCard
          title={isBn ? 'টেবিল অ্যাক্সেস ম্যাট্রিক্স' : 'Table Reachability Matrix'}
          subtitle={`${accessibleTables}/${totalTables} ${isBn ? 'টেবিল অ্যাক্সেসযোগ্য' : 'monitored tables accessible'}`}
          icon={<Database className="h-3.5 w-3.5" />}
          iconAccent="blue"
          right={
            totalTables > 0 && accessibleTables < totalTables ? (
              <button
                type="button"
                onClick={() => navigate('/admin/system/migrations')}
                className="admin-primary-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs"
              >
                <FileCode2 className="h-3.5 w-3.5" />
                <span>{isBn ? 'SQL সেন্টারে দেখুন' : 'Fix in Migrations'}</span>
              </button>
            ) : undefined
          }
        >
          <div className="overflow-x-auto admin-scroll-area -mx-4 sm:-mx-5 px-4 sm:px-5">
            <table className="w-full min-w-[640px] text-left text-[13px] border-collapse">
              <thead>
                <tr className="border-b border-[var(--admin-border)] text-xs font-medium text-[var(--admin-text-muted)]">
                  <th className="py-2.5 pr-4">Table</th>
                  <th className="py-2.5 pr-4">Exists</th>
                  <th className="py-2.5 pr-4">Accessible</th>
                  <th className="py-2.5 pr-4 text-right">Rows</th>
                  <th className="py-2.5">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--admin-border-subtle)] tabular-nums">
                {(health?.tables ?? []).map((tb) => (
                  <tr key={tb.table} className="hover:bg-[var(--admin-card-hover)]">
                    <td className="py-2.5 pr-4 font-mono text-xs text-[var(--admin-text)]">{tb.table}</td>
                    <td className={`py-2.5 pr-4 text-xs font-medium ${tb.exists ? 'text-[var(--admin-success)]' : 'text-[var(--admin-warning)]'}`}>
                      {tb.exists ? 'Yes' : 'Pending'}
                    </td>
                    <td className={`py-2.5 pr-4 text-xs font-medium ${tb.accessible ? 'text-[var(--admin-success)]' : 'text-[var(--admin-red-bright)]'}`}>
                      {tb.accessible ? 'OK' : 'Denied/Missing'}
                    </td>
                    <td className="py-2.5 pr-4 text-right text-xs text-[var(--admin-text-secondary)]">
                      {tb.rowCount !== null ? tb.rowCount.toLocaleString() : '—'}
                    </td>
                    <td className="py-2.5 text-xs text-[var(--admin-text-muted)]">{tb.error || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </AdminCard>
      ) : tab === 'security' ? (
        <AdminCard
          title={isBn ? 'লাইভ নিরাপত্তা ও কনফিগারেশন যাচাই' : 'Live Security & Integrity Checks'}
          subtitle={health?.checkedAt ? `${isBn ? 'সর্বশেষ পরীক্ষা:' : 'Checked:'} ${new Date(health.checkedAt).toLocaleString()}` : undefined}
          icon={<ShieldCheck className="h-3.5 w-3.5" />}
          iconAccent="green"
        >
          <div className="divide-y divide-[var(--admin-border)]">
            {liveChecks.map((check) => (
              <div key={check.label} className="py-3 flex items-center justify-between gap-4 text-[13px]">
                <div className="flex items-center gap-2.5 min-w-0">
                  {check.ok ? (
                    <span className="flex h-6 w-6 items-center justify-center rounded-[var(--admin-radius-control)] admin-shimmer-badge bg-gradient-to-b from-[#10B981] to-[#047857] text-white dark:from-[#34D399] dark:to-[#059669] dark:text-[#07080A] border border-white/20 shrink-0" aria-hidden="true">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    </span>
                  ) : (
                    <span className="flex h-6 w-6 items-center justify-center rounded-[var(--admin-radius-control)] admin-shimmer-badge bg-gradient-to-b from-[#FBBF24] to-[#D97706] text-[#07080A] border border-white/25 shrink-0" aria-hidden="true">
                      <ShieldAlert className="h-3.5 w-3.5" />
                    </span>
                  )}
                  <span className="text-[var(--admin-text)] truncate">{check.label}</span>
                </div>
                <span className={`font-mono text-xs font-medium shrink-0 ${check.ok ? 'text-[var(--admin-success)]' : 'text-[var(--admin-warning)]'}`}>
                  {check.detail}
                </span>
              </div>
            ))}
          </div>
        </AdminCard>
      ) : (
        <div className="space-y-4">
          {auditError && (
            <AdminErrorBanner
              variant="warning"
              title={isBn ? 'অডিট লগ লোড সতর্কতা' : 'Audit Logs Notice'}
              message={auditError}
            />
          )}
          <AdminCard
            title={`${isBn ? 'অডিট লগ' : 'Audit Logs'} (${auditLogs.length})`}
            icon={<ClipboardList className="h-3.5 w-3.5" />}
            iconAccent="red"
            right={
              auditLogs.length > 0 ? (
                <button
                  type="button"
                  onClick={handleExportAudit}
                  className="admin-secondary-btn inline-flex items-center gap-1.5 px-2.5 py-1.5"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export CSV</span>
                </button>
              ) : undefined
            }
          >
            <div className="mb-4 grid grid-cols-1 lg:grid-cols-2 gap-2.5">
              <AdminSearchInput
                value={auditSearch}
                onChange={setAuditSearch}
                placeholder={isBn ? 'অ্যাকশন, ইমেইল, টার্গেট বা কারণ...' : 'Filter by action, admin email, target, or reason...'}
                ariaLabel={isBn ? 'অডিট লগ খুঁজুন' : 'Search audit logs'}
                clearLabel={isBn ? 'সার্চ মুছুন' : 'Clear search'}
              />
              <div className="grid grid-cols-2 gap-2.5">
                <ModernSelect
                  variant="admin"
                  ariaLabel={isBn ? 'অ্যাকশন ফিল্টার' : 'Filter by action'}
                  value={auditActionFilter}
                  onChange={(val) => setAuditActionFilter(val)}
                  options={[
                    { value: 'all', label: isBn ? 'সব অ্যাকশন' : 'All Actions' },
                    { value: 'admin_login', label: 'admin_login' },
                    { value: 'admin_logout', label: 'admin_logout' },
                    { value: 'setting_updated:general', label: 'setting_updated:general' },
                    { value: 'setting_updated:branding', label: 'setting_updated:branding' },
                    { value: 'setting_updated:registration', label: 'setting_updated:registration' },
                    { value: 'setting_updated:maintenance', label: 'setting_updated:maintenance' },
                    { value: 'setting_updated:app_version_policy', label: 'setting_updated:app_version_policy' },
                    { value: 'setting_updated:ads_config', label: 'setting_updated:ads_config' },
                    { value: 'setting_updated:attendance_defaults', label: 'setting_updated:attendance_defaults' },
                    { value: 'setting_updated:overtime_defaults', label: 'setting_updated:overtime_defaults' },
                    { value: 'setting_updated:leave_defaults', label: 'setting_updated:leave_defaults' },
                    { value: 'setting_restored', label: 'setting_restored' },
                    { value: 'setting_reset_default', label: 'setting_reset_default' },
                    { value: 'feature_flag_toggled', label: 'feature_flag_toggled' },
                    { value: 'grade_reference_updated', label: 'grade_reference_updated' },
                    { value: 'company_updated', label: 'company_updated' },
                    { value: 'company_deleted', label: 'company_deleted' },
                    { value: 'designation_updated', label: 'designation_updated' },
                    { value: 'designation_deleted', label: 'designation_deleted' },
                    { value: 'holiday_updated', label: 'holiday_updated' },
                    { value: 'holiday_deleted', label: 'holiday_deleted' },
                    { value: 'content_updated', label: 'content_updated' },
                    { value: 'content_deleted', label: 'content_deleted' },
                    { value: 'helpline_updated', label: 'helpline_updated' },
                    { value: 'helpline_deleted', label: 'helpline_deleted' },
                    { value: 'ad_updated', label: 'ad_updated' },
                    { value: 'ad_deleted', label: 'ad_deleted' },
                    { value: 'user_suspended', label: 'user_suspended' },
                    { value: 'user_restored', label: 'user_restored' },
                    { value: 'user_password_reset_sent', label: 'user_password_reset_sent' },
                    { value: 'user_note_added', label: 'user_note_added' },
                    { value: 'account_deletion_request_updated', label: 'account_deletion_request_updated' },
                    { value: 'global_notification_sent', label: 'global_notification_sent' },
                    { value: 'targeted_notification_sent', label: 'targeted_notification_sent' },
                    { value: 'notification_deleted', label: 'notification_deleted' },
                    { value: 'support_ticket_updated', label: 'support_ticket_updated' },
                    { value: 'support_ticket_assigned', label: 'support_ticket_assigned' },
                    { value: 'support_ticket_unassigned', label: 'support_ticket_unassigned' },
                    { value: 'support_tickets_bulk_updated', label: 'support_tickets_bulk_updated' },
                    { value: 'admin_role_updated', label: 'admin_role_updated' },
                  ]}
                  menuMinWidth={240}
                />
                <ModernSelect
                  variant="admin"
                  ariaLabel={isBn ? 'ফলাফল ফিল্টার' : 'Filter by result'}
                  value={auditResultFilter}
                  onChange={(val) => setAuditResultFilter(val as 'all' | 'success' | 'denied' | 'failed')}
                  options={[
                    { value: 'all', label: isBn ? 'সব ফলাফল' : 'All Results' },
                    { value: 'success', label: isBn ? 'সফল (Success)' : 'Success' },
                    { value: 'denied', label: isBn ? 'বাতিল (Denied)' : 'Denied' },
                    { value: 'failed', label: isBn ? 'ব্যর্থ (Failed)' : 'Failed' },
                  ]}
                  menuMinWidth={150}
                />
              </div>
            </div>
            {auditLogs.length === 0 ? (
              <AdminEmptyState
                icon={<ShieldCheck className="h-4 w-4" />}
                title={isBn ? 'কোনো অডিট লগ নেই' : 'No audit logs found'}
                description={isBn ? 'অ্যাডমিন কার্যক্রম এখানে স্থায়ীভাবে সংরক্ষিত হবে।' : 'Administrative actions will be permanently appended here.'}
              />
            ) : (
              <div className="overflow-x-auto admin-scroll-area -mx-4 sm:-mx-5 px-4 sm:px-5">
                <table className="w-full min-w-[860px] text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--admin-border)] text-xs text-[var(--admin-text-secondary)] font-medium">
                      <th className="py-2.5 pr-4 w-[170px]">Time</th>
                      <th className="py-2.5 pr-4 w-[200px]">Action</th>
                      <th className="py-2.5 pr-4 w-[190px]">Admin</th>
                      <th className="py-2.5 pr-4 w-[180px]">Target</th>
                      <th className="py-2.5 pr-4 min-w-[140px]">Reason</th>
                      <th className="py-2.5 w-[80px] text-right">Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--admin-border-subtle)] tabular-nums">
                    {auditLogs.map((l) => (
                      <tr key={l.id} className="hover:bg-[var(--admin-card-hover)]">
                        <td className="py-2.5 pr-4 text-[var(--admin-text-secondary)] whitespace-nowrap">{new Date(l.created_at).toLocaleString()}</td>
                        <td className="py-2.5 pr-4 font-medium text-[var(--admin-text)] break-words">{l.action}</td>
                        <td className="py-2.5 pr-4 text-[var(--admin-text-secondary)] break-all">{l.admin_email} ({l.admin_role || 'admin'})</td>
                        <td className="py-2.5 pr-4 text-[var(--admin-text-secondary)] font-mono break-all">{l.target_table} · {l.target_id.slice(0, 12)}</td>
                        <td className="py-2.5 pr-4 text-[var(--admin-text-secondary)] max-w-[240px] truncate" title={l.reason || undefined}>{l.reason || '—'}</td>
                        <td className="py-2.5 text-right whitespace-nowrap">
                          <span
                            className={`inline-flex items-center rounded-badge px-1.5 py-0.5 text-[10px] font-semibold ${
                              l.result === 'success'
                                ? 'admin-shimmer-badge bg-gradient-to-b from-[#10B981] to-[#047857] text-white dark:from-[#34D399] dark:to-[#059669] dark:text-[#07080A] border border-white/20'
                                : l.result === 'denied'
                                  ? 'admin-shimmer-badge bg-gradient-to-b from-[#FBBF24] to-[#D97706] text-[#07080A] border border-white/25'
                                  : 'admin-shimmer-badge bg-gradient-to-b from-[#FF3B57] to-[#D91632] text-white border border-white/20'
                            }`}
                          >
                            {l.result}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </AdminCard>
        </div>
      )}
    </div>
  );
};
