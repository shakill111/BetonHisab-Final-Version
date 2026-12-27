import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Database,
  Download,
  FileCode2,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { ModernSelect } from '../ModernSelect';
import {
  AdminCard,
  AdminEmptyState,
  AdminErrorBanner,
  AdminLoadingRows,
  AdminSearchInput,
  AdminStatCard,
} from './AdminUI';
import {
  loadMigrationSql,
  runFullMigrationDiagnostics,
  type FullMigrationReport,
} from '../../services/migrationDiagnosticsService';
import {
  buildVerificationSqlQuery,
  formatBytesCompact,
  formatPendingSqlBundle,
  MIGRATION_STATUS_UPDATED_EVENT,
  type MigrationCategory,
  type MigrationDiagnosticResult,
  type MigrationStatus,
} from '../../utils/migrationDiagnostics';

async function copyTextSafe(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea fallback for restricted WebViews/iframes.
    }
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

function downloadSqlFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/sql;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

interface AdminMigrationsPanelProps {
  externalRefreshKey?: number;
  onLoadingChange?: (loading: boolean) => void;
}

export const AdminMigrationsPanel: React.FC<AdminMigrationsPanelProps> = ({
  externalRefreshKey = 0,
  onLoadingChange,
}) => {
  const { i18n } = useTranslation();
  const isBn = i18n.language === 'bn';

  const [report, setReport] = useState<FullMigrationReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'action_needed' | MigrationStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | MigrationCategory>('all');

  const [expandedFile, setExpandedFile] = useState<string | null>(null);
  const [sqlPreviews, setSqlPreviews] = useState<Record<string, string>>({});
  const [loadingSqlFile, setLoadingSqlFile] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [bundlingPending, setBundlingPending] = useState(false);

  const flashCopied = (key: string) => {
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 2000);
  };

  const runDiagnostics = useCallback(async () => {
    setLoading(true);
    onLoadingChange?.(true);
    try {
      const nextReport = await runFullMigrationDiagnostics();
      setReport(nextReport);
      window.dispatchEvent(
        new CustomEvent(MIGRATION_STATUS_UPDATED_EVENT, {
          detail: { pendingNumbers: nextReport.summary.pendingNumbers },
        })
      );
    } finally {
      setLoading(false);
      onLoadingChange?.(false);
    }
  }, [onLoadingChange]);

  useEffect(() => {
    void runDiagnostics();
  }, [runDiagnostics, externalRefreshKey]);

  const ensureSqlLoaded = async (filename: string): Promise<string | null> => {
    if (sqlPreviews[filename] !== undefined) return sqlPreviews[filename];
    setLoadingSqlFile(filename);
    try {
      const sql = await loadMigrationSql(filename);
      setSqlPreviews((prev) => ({ ...prev, [filename]: sql }));
      return sql;
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : isBn
            ? 'SQL ফাইল লোড করা যায়নি।'
            : 'Unable to load SQL file.'
      );
      return null;
    } finally {
      setLoadingSqlFile((prev) => (prev === filename ? null : prev));
    }
  };

  const handleCopyOne = async (item: MigrationDiagnosticResult) => {
    const sql = await ensureSqlLoaded(item.meta.filename);
    if (!sql) return;
    const ok = await copyTextSafe(sql);
    if (ok) {
      flashCopied(item.meta.filename);
      toast.success(
        isBn
          ? `মাইগ্রেশন ${item.meta.number} কপি হয়েছে — Supabase SQL Editor-এ পেস্ট করুন।`
          : `Copied Migration ${item.meta.number} — paste into Supabase SQL Editor.`
      );
    } else {
      toast.error(isBn ? 'ক্লিপবোর্ডে কপি করা যায়নি।' : 'Could not copy to clipboard.');
    }
  };

  const handleDownloadOne = async (item: MigrationDiagnosticResult) => {
    const sql = await ensureSqlLoaded(item.meta.filename);
    if (!sql) return;
    downloadSqlFile(item.meta.filename, sql);
    toast.success(
      isBn
        ? `${item.meta.filename} ডাউনলোড হয়েছে।`
        : `Downloaded ${item.meta.filename}.`
    );
  };

  const handleToggleExpand = async (item: MigrationDiagnosticResult) => {
    if (expandedFile === item.meta.filename) {
      setExpandedFile(null);
      return;
    }
    setExpandedFile(item.meta.filename);
    await ensureSqlLoaded(item.meta.filename);
  };

  const handleCopyAllPending = async () => {
    if (!report) return;
    const pendingItems = report.results.filter(
      (r) => r.status === 'missing' || r.status === 'partial'
    );
    if (pendingItems.length === 0) return;

    setBundlingPending(true);
    try {
      const loaded: Array<{ number: string; filename: string; sql: string }> = [];
      for (const item of pendingItems) {
        const sql = await ensureSqlLoaded(item.meta.filename);
        if (sql) {
          loaded.push({
            number: item.meta.number,
            filename: item.meta.filename,
            sql,
          });
        }
      }
      if (loaded.length === 0) return;
      const combined = formatPendingSqlBundle(loaded);
      const ok = await copyTextSafe(combined);
      if (ok) {
        flashCopied('all_pending');
        toast.success(
          isBn
            ? `${loaded.length}টি বাকি SQL একসাথে কপি হয়েছে (${loaded.map((i) => i.number).join(', ')})।`
            : `Copied ${loaded.length} pending SQL migration(s) (${loaded.map((i) => i.number).join(', ')}).`
        );
      } else {
        toast.error(isBn ? 'ক্লিপবোর্ডে কপি করা যায়নি।' : 'Could not copy combined SQL.');
      }
    } finally {
      setBundlingPending(false);
    }
  };

  const handleDownloadAllPending = async () => {
    if (!report) return;
    const pendingItems = report.results.filter(
      (r) => r.status === 'missing' || r.status === 'partial'
    );
    if (pendingItems.length === 0) return;

    setBundlingPending(true);
    try {
      const loaded: Array<{ number: string; filename: string; sql: string }> = [];
      for (const item of pendingItems) {
        const sql = await ensureSqlLoaded(item.meta.filename);
        if (sql) {
          loaded.push({
            number: item.meta.number,
            filename: item.meta.filename,
            sql,
          });
        }
      }
      if (loaded.length === 0) return;
      const combined = formatPendingSqlBundle(loaded);
      const outName = `betonhisab-pending-migrations-${new Date().toISOString().slice(0, 10)}.sql`;
      downloadSqlFile(outName, combined);
      toast.success(
        isBn
          ? `${loaded.length}টি বাকি SQL এক ফাইলে ডাউনলোড হয়েছে (${outName})।`
          : `Downloaded ${loaded.length} pending SQL migration(s) as ${outName}.`
      );
    } finally {
      setBundlingPending(false);
    }
  };

  const handleCopyVerificationSql = async () => {
    const ok = await copyTextSafe(buildVerificationSqlQuery());
    if (ok) {
      flashCopied('verify_sql');
      toast.success(
        isBn
          ? 'রিড-অনলি Verification SQL কপি হয়েছে।'
          : 'Copied read-only Verification SQL query.'
      );
    } else {
      toast.error(isBn ? 'ক্লিপবোর্ডে কপি করা যায়নি।' : 'Could not copy query.');
    }
  };

  const filteredResults = useMemo(() => {
    if (!report) return [];
    const q = search.trim().toLowerCase();
    return report.results.filter((r) => {
      if (statusFilter === 'action_needed') {
        if (r.status !== 'missing' && r.status !== 'partial' && r.status !== 'error') {
          return false;
        }
      } else if (statusFilter !== 'all' && r.status !== statusFilter) {
        return false;
      }

      if (categoryFilter !== 'all' && r.meta.category !== categoryFilter) {
        return false;
      }

      if (!q) return true;
      const haystack = [
        r.meta.number,
        r.meta.filename,
        r.meta.titleEn,
        r.meta.titleBn,
        r.meta.summaryEn,
        r.meta.summaryBn,
        ...r.probeResults.map((p) => p.label),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [report, search, statusFilter, categoryFilter]);

  const statusMeta = (status: MigrationStatus) => {
    switch (status) {
      case 'applied':
        return {
          label: isBn ? 'চালানো আছে' : 'Applied',
          cls: 'bg-[#30A46C] text-white',
          icon: <CheckCircle2 className="h-3.5 w-3.5 text-[#5DC491]" />,
        };
      case 'partial':
        return {
          label: isBn ? 'আংশিক বাকি' : 'Partial',
          cls: 'bg-[#E5A000] text-[#09090B]',
          icon: <AlertTriangle className="h-3.5 w-3.5 text-[#F0B429]" />,
        };
      case 'missing':
        return {
          label: isBn ? 'রান করা হয়নি' : 'Missing',
          cls: 'bg-[#E5484D] text-white',
          icon: <XCircle className="h-3.5 w-3.5 text-[#F87171]" />,
        };
      case 'manual_verify':
        return {
          label: isBn ? 'ম্যানুয়াল যাচাই' : 'Manual Check',
          cls: 'bg-[#3B82F6] text-white',
          icon: <ShieldCheck className="h-3.5 w-3.5 text-[#60A5FA]" />,
        };
      default:
        return {
          label: isBn ? 'যাচাই ব্যর্থ' : 'Check Error',
          cls: 'bg-[#3F3F46] text-[#F4F4F5]',
          icon: <AlertTriangle className="h-3.5 w-3.5 text-[#F0B429]" />,
        };
    }
  };

  const categoryLabel = (cat: MigrationCategory) => {
    const map: Record<MigrationCategory, { bn: string; en: string }> = {
      core: { bn: 'কোর', en: 'Core' },
      payroll: { bn: 'বেতন ও ছুটি', en: 'Payroll' },
      security: { bn: 'নিরাপত্তা/RLS', en: 'Security' },
      admin: { bn: 'অ্যাডমিন', en: 'Admin' },
      operations: { bn: 'অপারেশনস', en: 'Operations' },
    };
    return isBn ? map[cat].bn : map[cat].en;
  };

  const summary = report?.summary;
  const verificationSql = useMemo(() => buildVerificationSqlQuery(), []);

  if (loading && !report) {
    return (
      <AdminCard>
        <AdminLoadingRows rows={6} />
      </AdminCard>
    );
  }

  return (
    <div className="space-y-4">
      {/* Live Summary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <AdminStatCard
          label={isBn ? 'মোট SQL ফাইল' : 'Total SQL Files'}
          value={summary?.total ?? 0}
          hint={isBn ? 'ক্রম: 001–022' : 'Ordered 001–022'}
          icon={<FileCode2 className="h-3.5 w-3.5" />}
          accent="blue"
        />
        <AdminStatCard
          label={isBn ? 'সফলভাবে চালানো' : 'Verified Applied'}
          value={summary?.applied ?? 0}
          hint={isBn ? 'টেবিল/কলাম/RPC OK' : 'Tables/columns/RPC OK'}
          icon={<CheckCircle2 className="h-3.5 w-3.5" />}
          accent="green"
        />
        <AdminStatCard
          label={isBn ? 'বাকি / আংশিক' : 'Missing / Partial'}
          value={summary?.actionNeeded ?? 0}
          hint={
            summary && summary.actionNeeded > 0
              ? `${isBn ? 'নম্বর:' : 'Pending:'} ${summary.pendingNumbers.join(', ')}`
              : isBn
                ? 'কোনো স্কিমা গ্যাপ নেই'
                : 'No schema gaps found'
          }
          icon={<AlertTriangle className="h-3.5 w-3.5" />}
          accent={summary && summary.actionNeeded > 0 ? 'red' : 'green'}
        />
        <AdminStatCard
          label={isBn ? 'ম্যানুয়াল যাচাই (RLS)' : 'Manual Check (RLS)'}
          value={summary?.manualVerify ?? 0}
          hint={isBn ? 'পলিসি/ট্রিগার/সিঙ্ক' : 'Policy/trigger/seed'}
          icon={<ShieldCheck className="h-3.5 w-3.5" />}
          accent="amber"
        />
      </div>

      {/* Prominent Missing/Partial Action Banner */}
      {summary && summary.actionNeeded > 0 && (
        <AdminErrorBanner
          variant="error"
          title={
            isBn
              ? `${summary.actionNeeded}টি SQL মাইগ্রেশন বাকি আছে (${summary.pendingNumbers.join(', ')})`
              : `${summary.actionNeeded} SQL Migration(s) Pending (${summary.pendingNumbers.join(', ')})`
          }
          message={
            isBn
              ? 'সংশ্লিষ্ট ফিচারগুলো পুরোপুরি চালু করতে নিচে থেকে বাকি SQL কপি করে Supabase Dashboard → SQL Editor-এ চালিয়ে পুনরায় পরীক্ষা করুন।'
              : 'Copy the pending SQL below, execute it in Supabase Dashboard → SQL Editor, and run the check again.'
          }
          action={
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={bundlingPending}
                onClick={() => void handleCopyAllPending()}
                className="admin-primary-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
              >
                {copiedKey === 'all_pending' ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>
                  {bundlingPending
                    ? isBn
                      ? 'প্রস্তুত হচ্ছে...'
                      : 'Preparing...'
                    : isBn
                      ? 'সব বাকি SQL কপি করুন'
                      : 'Copy All Pending SQL'}
                </span>
              </button>
              <button
                type="button"
                disabled={bundlingPending}
                onClick={() => void handleDownloadAllPending()}
                className="admin-secondary-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{isBn ? 'ডাউনলোড (.sql)' : 'Download (.sql)'}</span>
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('action_needed')}
                className="admin-secondary-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
              >
                <span>{isBn ? 'শুধু বাকিগুলো দেখুন' : 'Show Pending Only'}</span>
              </button>
            </div>
          }
        />
      )}

      {report && report.supabaseConfigured && summary && summary.error > 0 && (
        <AdminErrorBanner
          variant="warning"
          title={
            isBn
              ? `${summary.error}টি মাইগ্রেশন সম্পূর্ণ যাচাই করা যায়নি`
              : `${summary.error} Migration(s) Could Not Be Verified`
          }
          message={
            isBn
              ? 'নেটওয়ার্ক, সেশন বা RLS পারমিশনের কারণে কিছু চেক ব্যর্থ হয়েছে। এগুলোকে অনুপস্থিত ধরে নেওয়া হয়নি — অনুগ্রহ করে "পুনরায় পরীক্ষা" চাপুন অথবা নিচের Verification SQL ব্যবহার করুন।'
              : 'Some probes failed due to network, auth, or permission errors and were not assumed missing. Try re-checking or run the Verification SQL below.'
          }
        />
      )}

      {report && !report.supabaseConfigured && (
        <AdminErrorBanner
          variant="warning"
          title={isBn ? 'Supabase সংযোগ পাওয়া যায়নি' : 'Supabase Not Configured'}
          message={
            isBn
              ? 'বর্তমান এনভায়রনমেন্টে Supabase URL/Anon Key নেই, তাই লাইভ যাচাই করা যায়নি। তবুও নিচ থেকে যেকোনো SQL কপি বা ডাউনলোড করতে পারবেন।'
              : 'Supabase credentials are not configured in this environment. Live checks are unavailable, but every SQL file can still be copied or downloaded below.'
          }
        />
      )}

      {summary && summary.actionNeeded === 0 && summary.error === 0 && report?.supabaseConfigured && (
        <div className="rounded-[var(--admin-radius-control)] border border-[#30A46C]/45 bg-[#0E1E16] px-4 py-3 text-xs text-[#86EFAC] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-[#5DC491] shrink-0" />
            <span>
              {isBn
                ? `সবগুলো সরাসরি-যাচাইযোগ্য মাইগ্রেশন (${summary.applied}টি) সঠিকভাবে চালু আছে। বাকি ${summary.manualVerify}টি RLS/ট্রিগার SQL নিচের Verification Query দিয়ে যাচাই করতে পারেন।`
                : `All ${summary.applied} directly verifiable migrations are applied. Optionally confirm the ${summary.manualVerify} policy/trigger migrations using the Verification SQL below.`}
            </span>
          </div>
        </div>
      )}

      {/* Main Migrations List Card */}
      <AdminCard
        title={`${isBn ? 'SQL মাইগ্রেশন ও স্কিমা সেন্টার' : 'SQL Migrations & Schema Center'} (${filteredResults.length}/${report?.results.length ?? 0})`}
        subtitle={
          report?.checkedAt
            ? `${isBn ? 'সর্বশেষ পরীক্ষা:' : 'Last checked:'} ${new Date(report.checkedAt).toLocaleString()}${
                report.latencyMs !== null ? ` · ${report.latencyMs} ms` : ''
              }`
            : undefined
        }
        icon={<Database className="h-3.5 w-3.5" />}
        iconAccent="red"
        right={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyVerificationSql()}
              className="admin-secondary-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs"
            >
              {copiedKey === 'verify_sql' ? (
                <Check className="h-3.5 w-3.5 text-[#5DC491]" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5" />
              )}
              <span>{isBn ? 'Verification SQL' : 'Verify SQL'}</span>
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void runDiagnostics()}
              className="admin-secondary-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{isBn ? 'পুনরায় পরীক্ষা' : 'Re-check'}</span>
            </button>
          </div>
        }
      >
        {/* Filters */}
        <div className="mb-4 grid grid-cols-1 lg:grid-cols-3 gap-2.5">
          <div className="lg:col-span-1">
            <AdminSearchInput
              value={search}
              onChange={setSearch}
              placeholder={
                isBn
                  ? 'নম্বর, ফাইলনাম বা টেবিল খুঁজুন...'
                  : 'Search number, filename, or table...'
              }
              ariaLabel={isBn ? 'মাইগ্রেশন খুঁজুন' : 'Search migrations'}
              clearLabel={isBn ? 'সার্চ মুছুন' : 'Clear search'}
            />
          </div>
          <ModernSelect
            variant="admin"
            ariaLabel={isBn ? 'অবস্থা অনুযায়ী ফিল্টার' : 'Filter by status'}
            value={statusFilter}
            onChange={(val) =>
              setStatusFilter(val as 'all' | 'action_needed' | MigrationStatus)
            }
            options={[
              { value: 'all', label: isBn ? 'সব অবস্থা' : 'All Statuses' },
              {
                value: 'action_needed',
                label: isBn ? 'বাকি / আংশিক / এরর' : 'Action Needed',
              },
              { value: 'applied', label: isBn ? 'চালানো আছে (Applied)' : 'Applied' },
              { value: 'partial', label: isBn ? 'আংশিক বাকি (Partial)' : 'Partial' },
              { value: 'missing', label: isBn ? 'রান করা হয়নি (Missing)' : 'Missing' },
              {
                value: 'manual_verify',
                label: isBn ? 'ম্যানুয়াল যাচাই (RLS)' : 'Manual Check',
              },
              { value: 'error', label: isBn ? 'যাচাই ব্যর্থ (Error)' : 'Check Error' },
            ]}
            menuMinWidth={200}
          />
          <ModernSelect
            variant="admin"
            ariaLabel={isBn ? 'বিভাগ অনুযায়ী ফিল্টার' : 'Filter by category'}
            value={categoryFilter}
            onChange={(val) => setCategoryFilter(val as 'all' | MigrationCategory)}
            options={[
              { value: 'all', label: isBn ? 'সব বিভাগ' : 'All Categories' },
              { value: 'core', label: isBn ? 'কোর' : 'Core' },
              { value: 'payroll', label: isBn ? 'বেতন ও ছুটি' : 'Payroll & Leave' },
              { value: 'security', label: isBn ? 'নিরাপত্তা / RLS' : 'Security / RLS' },
              { value: 'admin', label: isBn ? 'অ্যাডমিন প্যানেল' : 'Admin Panel' },
              { value: 'operations', label: isBn ? 'অপারেশনস' : 'Operations' },
            ]}
            menuMinWidth={190}
          />
        </div>

        {filteredResults.length === 0 ? (
          <AdminEmptyState
            icon={<Database className="h-4 w-4" />}
            title={isBn ? 'কোনো মাইগ্রেশন পাওয়া যায়নি' : 'No migrations match filter'}
            description={
              isBn
                ? 'সার্চ বা ফিল্টার পরিবর্তন করে পুনরায় চেষ্টা করুন।'
                : 'Adjust your search or filter to see migrations.'
            }
          />
        ) : (
          <div className="space-y-3">
            {filteredResults.map((item) => {
              const st = statusMeta(item.status);
              const isExpanded = expandedFile === item.meta.filename;
              const sqlContent = sqlPreviews[item.meta.filename];
              const isLoadingSql = loadingSqlFile === item.meta.filename;
              const lineCount = sqlContent ? sqlContent.split('\n').length : null;
              const byteSize = sqlContent ? new Blob([sqlContent]).size : null;

              return (
                <div
                  key={item.meta.filename}
                  className={`rounded-[var(--admin-radius-control)] border transition-colors ${
                    item.status === 'missing'
                      ? 'border-[#E5484D]/55 bg-[#191113]'
                      : item.status === 'partial'
                        ? 'border-[#E5A000]/50 bg-[#1B160C]'
                        : 'border-[#25252D] bg-[#0F0F13]'
                  }`}
                >
                  <div className="p-3.5 sm:p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center rounded bg-[#23232B] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#F4F4F5] tabular-nums">
                            #{item.meta.number}
                          </span>
                          <span className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold ${st.cls}`}>
                            {st.label}
                          </span>
                          <span className="inline-flex items-center rounded border border-[#2C2C35] px-1.5 py-0.5 text-[10px] font-medium text-[#A1A1AA]">
                            {categoryLabel(item.meta.category)}
                          </span>
                          {item.totalCount > 0 && (
                            <span className="text-[11px] font-mono text-[#A1A1AA] tabular-nums">
                              {item.passedCount}/{item.totalCount} OK
                            </span>
                          )}
                        </div>
                        <h3 className="text-[13px] font-semibold text-[#F4F4F5]">
                          {isBn ? item.meta.titleBn : item.meta.titleEn}
                        </h3>
                        <p className="text-xs text-[#A1A1AA] leading-relaxed">
                          {isBn ? item.meta.summaryBn : item.meta.summaryEn}
                        </p>
                        <p className="font-mono text-[11px] text-[#71717A] break-all">
                          supabase/migrations/{item.meta.filename}
                          {item.meta.dependsOn.length > 0 && (
                            <span className="ml-2 text-[#A1A1AA]">
                              · {isBn ? 'নির্ভরশীল:' : 'Requires:'} {item.meta.dependsOn.join(', ')}
                            </span>
                          )}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleCopyOne(item)}
                          disabled={isLoadingSql}
                          className={`${
                            item.status === 'missing' || item.status === 'partial'
                              ? 'admin-primary-btn'
                              : 'admin-secondary-btn'
                          } inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs`}
                        >
                          {copiedKey === item.meta.filename ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {copiedKey === item.meta.filename
                              ? isBn
                                ? 'কপি হয়েছে'
                                : 'Copied'
                              : isBn
                                ? 'SQL কপি'
                                : 'Copy SQL'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDownloadOne(item)}
                          disabled={isLoadingSql}
                          aria-label={isBn ? 'SQL ডাউনলোড করুন' : 'Download SQL'}
                          className="admin-secondary-btn inline-flex items-center gap-1 px-2.5 py-1.5 text-xs"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">.sql</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleExpand(item)}
                          aria-expanded={isExpanded}
                          className="admin-secondary-btn inline-flex items-center gap-1 px-2.5 py-1.5 text-xs"
                        >
                          {isExpanded ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                          <span>{isBn ? (isExpanded ? 'লুকান' : 'দেখুন') : isExpanded ? 'Hide' : 'View'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Manual Verify Note (for policy/trigger/data-sync SQL) */}
                    {item.status === 'manual_verify' && (
                      <div className="rounded border border-[#3B82F6]/35 bg-[#111927] px-3 py-2 text-[11px] text-[#93C5FD]">
                        {isBn ? item.meta.manualVerifyNoteBn : item.meta.manualVerifyNoteEn}
                      </div>
                    )}

                    {/* Probe Breakdown */}
                    {item.probeResults.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {item.probeResults.map((p) => {
                          const cls =
                            p.outcome === 'ok'
                              ? 'border-[#30A46C]/40 bg-[#0E1E16] text-[#86EFAC]'
                              : p.outcome === 'missing'
                                ? 'border-[#E5484D]/55 bg-[#2A1416] text-[#FCA5A5]'
                                : 'border-[#E5A000]/50 bg-[#261D0D] text-[#FCD34D]';
                          return (
                            <span
                              key={p.id}
                              title={p.detail || p.outcome}
                              className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] ${cls}`}
                            >
                              {p.outcome === 'ok' ? (
                                <CheckCircle2 className="h-2.5 w-2.5 shrink-0" />
                              ) : p.outcome === 'missing' ? (
                                <XCircle className="h-2.5 w-2.5 shrink-0" />
                              ) : (
                                <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
                              )}
                              <span>{p.label}</span>
                            </span>
                          );
                        })}
                      </div>
                    )}

                    {/* Expandable Full SQL Viewer */}
                    {isExpanded && (
                      <div className="rounded-[var(--admin-radius-control)] border border-[#2C2C35] bg-[#070709] overflow-hidden">
                        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[#232329] bg-[#121217] text-[11px] text-[#A1A1AA]">
                          <span className="font-mono truncate">
                            {item.meta.filename}
                            {lineCount !== null && byteSize !== null
                              ? ` · ${lineCount} lines · ${formatBytesCompact(byteSize)}`
                              : ''}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleCopyOne(item)}
                            className="inline-flex items-center gap-1 font-medium text-[#F4F4F5] hover:text-[#FF6B70] transition-colors"
                          >
                            {copiedKey === item.meta.filename ? (
                              <Check className="h-3 w-3 text-[#5DC491]" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            <span>{isBn ? 'সম্পূর্ণ কপি' : 'Copy All'}</span>
                          </button>
                        </div>
                        {isLoadingSql && !sqlContent ? (
                          <div className="p-4 text-xs text-[#A1A1AA]">
                            {isBn ? 'SQL লোড হচ্ছে...' : 'Loading SQL...'}
                          </div>
                        ) : (
                          <pre className="p-3.5 text-[11px] leading-relaxed font-mono text-[#D4D4D8] overflow-x-auto max-h-[380px] overflow-y-auto admin-scroll-area whitespace-pre">
                            {sqlContent ?? ''}
                          </pre>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </AdminCard>

      {/* Safe Instructions & Read-Only Verification Query */}
      <AdminCard
        title={isBn ? 'কীভাবে রান করবেন ও ম্যানুয়াল যাচাই SQL' : 'How to Apply & Verification Query'}
        subtitle={
          isBn
            ? 'RLS পলিসি ও ট্রিগার (010, 014, 016, 020, 021) নিশ্চিত করতে এই রিড-অনলি কোয়েরি Supabase SQL Editor-এ চালান।'
            : 'Run this read-only SELECT query in Supabase SQL Editor to confirm RLS policies, triggers, and data seeds (010, 014, 016, 020, 021).'
        }
        icon={<ShieldCheck className="h-3.5 w-3.5" />}
        iconAccent="blue"
        right={
          <button
            type="button"
            onClick={() => void handleCopyVerificationSql()}
            className="admin-secondary-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs"
          >
            {copiedKey === 'verify_sql' ? (
              <Check className="h-3.5 w-3.5 text-[#5DC491]" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>{isBn ? 'কোয়েরি কপি' : 'Copy Query'}</span>
          </button>
        }
      >
        <ol className="mb-3 space-y-1 text-xs text-[#D4D4D8] list-decimal list-inside">
          <li>
            {isBn
              ? 'উপর থেকে বাকি থাকা SQL-এর "SQL কপি" বা "সব বাকি SQL কপি করুন" বাটনে ক্লিক করুন।'
              : 'Click "Copy SQL" on a pending migration (or "Copy All Pending SQL").'}
          </li>
          <li>
            {isBn
              ? 'Supabase Dashboard → SQL Editor → New Query-এ পেস্ট করে Run করুন।'
              : 'Paste into Supabase Dashboard → SQL Editor → New Query and click Run.'}
          </li>
          <li>
            {isBn
              ? 'সফল হলে এখানে ফিরে "পুনরায় পরীক্ষা" বাটনে ক্লিক করুন — স্ট্যাটাস সাথে সাথে আপডেট হবে।'
              : 'Return here and click "Re-check" to refresh live schema status immediately.'}
          </li>
        </ol>
        <pre className="rounded-[var(--admin-radius-control)] border border-[#2C2C35] bg-[#070709] p-3 text-[11px] leading-relaxed font-mono text-[#A1A1AA] overflow-x-auto max-h-[220px] overflow-y-auto admin-scroll-area whitespace-pre">
          {verificationSql}
        </pre>
      </AdminCard>
    </div>
  );
};
