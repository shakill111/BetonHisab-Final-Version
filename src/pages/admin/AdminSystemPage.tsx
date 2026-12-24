import React, { useCallback, useEffect, useState } from 'react';
import { Download, RefreshCw, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  AdminCard,
  AdminEmptyState,
  AdminLoadingRows,
  AdminPageHeader,
  AdminStatCard,
} from '../../components/admin/AdminUI';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { buildCsvDocument } from '../../services/adminAuthHelpers';
import {
  fetchAuditLogs,
  fetchSystemErrorLogs,
  runSystemHealthCheck,
} from '../../services/adminService';
import type { AdminAuditLog, SystemErrorLog, SystemHealthReport } from '../../types/admin';

type SystemTab = 'health' | 'database' | 'security' | 'audit';

export const AdminSystemPage: React.FC<{ initialTab?: SystemTab }> = ({ initialTab = 'health' }) => {
  const { i18n } = useTranslation();
  const isBn = i18n.language === 'bn';
  const { can, migrationReady } = useAdminAuth();

  const [tab, setTab] = useState<SystemTab>(initialTab);
  const [health, setHealth] = useState<SystemHealthReport | null>(null);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [errorLogs, setErrorLogs] = useState<SystemErrorLog[]>([]);
  const [auditSearch, setAuditSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [swStatus, setSwStatus] = useState<string>('Checking...');

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [h, aRes, eRes] = await Promise.all([
      runSystemHealthCheck(),
      can('view_audit_logs') ? fetchAuditLogs({ search: auditSearch, limit: 150 }) : Promise.resolve({ ok: true, data: [] }),
      fetchSystemErrorLogs(),
    ]);
    setHealth(h);
    if (aRes.ok && aRes.data) setAuditLogs(aRes.data);
    if (eRes.ok && eRes.data) setErrorLogs(eRes.data);
    setLoading(false);
  }, [auditSearch, can]);

  useEffect(() => {
    void loadData();
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => setSwStatus(regs.length > 0 ? `Registered (${regs.length})` : 'Not registered'))
        .catch(() => setSwStatus('Unavailable'));
    } else {
      setSwStatus('Unsupported');
    }
  }, [loadData]);

  const handleExportAudit = () => {
    const csv = buildCsvDocument(
      ['Timestamp', 'Action', 'Admin Email', 'Role', 'Target Table', 'Target ID', 'Reason', 'Result'],
      auditLogs.map((l) => [l.created_at, l.action, l.admin_email, l.admin_role, l.target_table, l.target_id, l.reason, l.result])
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `betonhisab-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title={isBn ? 'সিস্টেম স্বাস্থ্য, নিরাপত্তা ও অডিট লগ' : 'System Health & Audit Logs'}
        description={
          isBn
            ? 'সরাসরি Supabase সংযোগ পরীক্ষা, টেবিল স্ট্যাটাস এবং অপরিবর্তনীয় অ্যাডমিন অডিট লগ।'
            : 'Live connectivity diagnostics, table reachability, and append-only administrative audit trail.'
        }
        actions={
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex items-center gap-2 rounded-xl border border-[#2C313B] bg-[#15181D] px-4 py-2 text-sm font-semibold text-white hover:border-[#FF303B]/50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>{isBn ? 'পুনরায় পরীক্ষা' : 'Run Check'}</span>
          </button>
        }
      />

      <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-[#101216] border border-[#242830] w-fit">
        {([
          { id: 'health', label: isBn ? 'সিস্টেম স্বাস্থ্য' : 'Health' },
          { id: 'database', label: isBn ? 'ডাটাবেস টেবিল' : 'Database' },
          { id: 'security', label: isBn ? 'নিরাপত্তা' : 'Security' },
          { id: 'audit', label: isBn ? 'অডিট লগ' : 'Audit Logs' },
        ] as const).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === item.id ? 'bg-[#FF303B] text-white' : 'text-[#A7ADB7] hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {loading && !health ? (
        <AdminCard><AdminLoadingRows rows={6} /></AdminCard>
      ) : tab === 'health' ? (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <AdminStatCard
              label="Supabase Connection"
              value={health?.connected ? 'Connected' : 'Unavailable'}
              accent={health?.connected ? 'green' : 'red'}
            />
            <AdminStatCard
              label="Auth Service"
              value={health?.authReachable ? 'Reachable' : 'Unavailable'}
              accent={health?.authReachable ? 'green' : 'red'}
            />
            <AdminStatCard
              label="Round-Trip Latency"
              value={health?.latencyMs !== null && health?.latencyMs !== undefined ? `${health.latencyMs} ms` : '—'}
            />
            <AdminStatCard label="PWA Service Worker" value={swStatus} />
          </div>

          <AdminCard title={`Recent Client Error Logs (${errorLogs.length})`}>
            {errorLogs.length === 0 ? (
              <p className="text-xs text-[#767D89] py-6 text-center">No runtime error logs collected.</p>
            ) : (
              <div className="divide-y divide-[#242830]">
                {errorLogs.map((e) => (
                  <div key={e.id} className="py-2.5 text-xs space-y-0.5">
                    <p className="font-semibold text-white">{e.message}</p>
                    <p className="text-[#767D89]">{e.level} · {e.source} · {e.route} · {new Date(e.created_at).toLocaleString()}</p>
                  </div>
                ))}
              </div>
            )}
          </AdminCard>
        </div>
      ) : tab === 'database' ? (
        <AdminCard title="Table Reachability Matrix">
          <div className="overflow-x-auto admin-scroll-area -mx-5 px-5">
            <table className="w-full min-w-[640px] text-left text-sm border-collapse">
              <thead>
                <tr className="border-b border-[#242830] text-xs font-semibold text-[#767D89]">
                  <th className="py-2.5 pr-4">Table</th>
                  <th className="py-2.5 pr-4">Exists</th>
                  <th className="py-2.5 pr-4">Accessible</th>
                  <th className="py-2.5 pr-4 text-right">Rows</th>
                  <th className="py-2.5">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E222A] tabular-nums">
                {(health?.tables ?? []).map((tb) => (
                  <tr key={tb.table}>
                    <td className="py-2.5 pr-4 font-mono text-xs text-white">{tb.table}</td>
                    <td className={`py-2.5 pr-4 text-xs font-semibold ${tb.exists ? 'text-[#22C55E]' : 'text-[#F59E0B]'}`}>
                      {tb.exists ? 'Yes' : 'Pending'}
                    </td>
                    <td className={`py-2.5 pr-4 text-xs font-semibold ${tb.accessible ? 'text-[#22C55E]' : 'text-[#FF303B]'}`}>
                      {tb.accessible ? 'OK' : 'Denied/Missing'}
                    </td>
                    <td className="py-2.5 pr-4 text-right text-xs text-[#A7ADB7]">
                      {tb.rowCount !== null ? tb.rowCount.toLocaleString() : '—'}
                    </td>
                    <td className="py-2.5 text-xs text-[#767D89]">{tb.error || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </AdminCard>
      ) : tab === 'security' ? (
        <AdminCard title="Verified Security Posture">
          <ul className="space-y-3 text-sm text-[#D1D5DB]">
            <li className="flex items-start gap-2.5">
              <ShieldCheck className="h-4 w-4 text-[#22C55E] mt-0.5 shrink-0" />
              <span>Zero hardcoded admin passwords or private keys in browser bundles.</span>
            </li>
            <li className="flex items-start gap-2.5">
              <ShieldCheck className="h-4 w-4 text-[#22C55E] mt-0.5 shrink-0" />
              <span>Authorization enforced strictly via Supabase Auth JWT + server-side database role checks.</span>
            </li>
            <li className="flex items-start gap-2.5">
              <ShieldCheck className="h-4 w-4 text-[#22C55E] mt-0.5 shrink-0" />
              <span>Personal compensation history and festival attestations remain owner-only with zero admin bypass.</span>
            </li>
            <li className="flex items-start gap-2.5">
              <ShieldCheck className="h-4 w-4 text-[#22C55E] mt-0.5 shrink-0" />
              <span>CSV exports neutralize spreadsheet formula injection characters automatically.</span>
            </li>
            <li className="flex items-start gap-2.5">
              <ShieldCheck className={`h-4 w-4 mt-0.5 shrink-0 ${migrationReady ? 'text-[#22C55E]' : 'text-[#F59E0B]'}`} />
              <span>
                {migrationReady
                  ? 'Migration 018 active: append-only admin audit logs and multi-role RBAC enabled.'
                  : 'Migration 018 pending: apply supabase/migrations/20261224_018_super_admin_platform.sql for full RBAC and audit log protection.'}
              </span>
            </li>
          </ul>
        </AdminCard>
      ) : (
        <AdminCard
          title={`Audit Logs (${auditLogs.length})`}
          right={
            auditLogs.length > 0 ? (
              <button
                type="button"
                onClick={handleExportAudit}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#2C313B] px-3 py-1.5 text-xs font-semibold text-white hover:border-[#FF303B]/50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export CSV</span>
              </button>
            ) : undefined
          }
        >
          <div className="mb-4 flex gap-2">
            <input
              className="admin-input max-w-md"
              placeholder="Filter by action, admin email, target, or reason..."
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
            />
          </div>
          {auditLogs.length === 0 ? (
            <AdminEmptyState icon={<ShieldCheck className="h-5 w-5" />} title="No audit logs found" description="Administrative actions will be permanently appended here." />
          ) : (
            <div className="overflow-x-auto admin-scroll-area -mx-5 px-5">
              <table className="w-full min-w-[780px] text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#242830] text-[#767D89] font-semibold">
                    <th className="py-2.5 pr-4">Time</th>
                    <th className="py-2.5 pr-4">Action</th>
                    <th className="py-2.5 pr-4">Admin</th>
                    <th className="py-2.5 pr-4">Target</th>
                    <th className="py-2.5 pr-4">Reason</th>
                    <th className="py-2.5">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E222A] tabular-nums">
                  {auditLogs.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2.5 pr-4 text-[#767D89] whitespace-nowrap">{new Date(l.created_at).toLocaleString()}</td>
                      <td className="py-2.5 pr-4 font-semibold text-white">{l.action}</td>
                      <td className="py-2.5 pr-4 text-[#A7ADB7]">{l.admin_email} ({l.admin_role || 'admin'})</td>
                      <td className="py-2.5 pr-4 text-[#A7ADB7] font-mono">{l.target_table} · {l.target_id.slice(0, 12)}</td>
                      <td className="py-2.5 pr-4 text-[#A7ADB7] max-w-[200px] truncate">{l.reason || '—'}</td>
                      <td className={`py-2.5 font-semibold ${l.result === 'success' ? 'text-[#22C55E]' : 'text-[#FF303B]'}`}>{l.result}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AdminCard>
      )}
    </div>
  );
};
