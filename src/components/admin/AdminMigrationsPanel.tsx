import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Database,
  Download,
  FileCode2,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { ModernSelect } from '../ModernSelect';
import {
  AdminCard,
  AdminEmptyState,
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
  computeSqlContentFingerprint,
  formatBytesCompact,
  formatPendingSqlBundle,
  MIGRATION_STATUS_UPDATED_EVENT,
  type MigrationCategory,
  type MigrationDiagnosticResult,
  type MigrationStatus,
} from '../../utils/migrationDiagnostics';

const AUTO_REFRESH_INTERVAL_MS = 10_000;

async function copyTextSafe(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback for restricted WebViews / iframes.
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
  const [showVerifyPanel, setShowVerifyPanel] = useState(false);

  const inFlightRef = useRef(false);
  const prevStatusMapRef = useRef<Map<string, MigrationStatus> | null>(null);
  const copiedTimerRef = useRef<number | null>(null);

  const flashCopied = (key: string) => {
    setCopiedKey(key);
    if (copiedTimerRef.current !== null) {
      window.clearTimeout(copiedTimerRef.current);
    }
    copiedTimerRef.current = window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1800);
  };

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  const runDiagnostics = useCallback(
    async (options?: { silent?: boolean }) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      const silent = Boolean(options?.silent);
      if (!silent) {
        setLoading(true);
        onLoadingChange?.(true);
      }
      try {
        const nextReport = await runFullMigrationDiagnostics();
        const prevMap = prevStatusMapRef.current;
        const nextStatusMap = new Map<string, MigrationStatus>();
        for (const r of nextReport.results) {
          nextStatusMap.set(r.meta.number, r.status);
        }

        // Notify immediately when a pending or outdated migration transitions to applied.
        if (prevMap && nextReport.supabaseConfigured) {
          const newlyUpdated: string[] = [];
          const newlyApplied: string[] = [];
          for (const r of nextReport.results) {
            if (r.status !== 'applied') continue;
            const prevStatus = prevMap.get(r.meta.number);
            if (prevStatus === 'outdated') {
              newlyUpdated.push(r.meta.number);
            } else if (prevStatus === 'missing' || prevStatus === 'partial') {
              newlyApplied.push(r.meta.number);
            }
          }
          if (newlyUpdated.length > 0) {
            toast.success(
              isBn
                ? `মাইগ্রেশন ${newlyUpdated.join(', ')} আপডেট সফলভাবে সম্পন্ন হয়েছে।`
                : `Migration ${newlyUpdated.join(', ')} has been updated.`
            );
          }
          if (newlyApplied.length > 0) {
            toast.success(
              isBn
                ? `মাইগ্রেশন ${newlyApplied.join(', ')} সফলভাবে চালু হয়েছে।`
                : `Migration ${newlyApplied.join(', ')} is now applied.`
            );
          }
        }
        prevStatusMapRef.current = nextStatusMap;

        setReport(nextReport);
        window.dispatchEvent(
          new CustomEvent(MIGRATION_STATUS_UPDATED_EVENT, {
            detail: { pendingNumbers: nextReport.summary.pendingNumbers },
          })
        );
      } finally {
        inFlightRef.current = false;
        if (!silent) {
          setLoading(false);
          onLoadingChange?.(false);
        }
      }
    },
    [isBn, onLoadingChange]
  );

  // Initial load + manual refresh trigger from page header.
  useEffect(() => {
    void runDiagnostics();
  }, [runDiagnostics, externalRefreshKey]);

  // Automatic real-time re-check when returning from Supabase SQL Editor.
  useEffect(() => {
    const handleReturn = () => {
      if (document.visibilityState === 'visible') {
        void runDiagnostics({ silent: true });
      }
    };
    window.addEventListener('focus', handleReturn);
    document.addEventListener('visibilitychange', handleReturn);
    return () => {
      window.removeEventListener('focus', handleReturn);
      document.removeEventListener('visibilitychange', handleReturn);
    };
  }, [runDiagnostics]);

  // Gentle live polling ONLY while pending/error migrations exist and the tab is visible.
  const hasUnresolved = Boolean(
    report?.supabaseConfigured &&
      (report.summary.actionNeeded > 0 || report.summary.error > 0)
  );
  useEffect(() => {
    if (!hasUnresolved) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void runDiagnostics({ silent: true });
      }
    }, AUTO_REFRESH_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [hasUnresolved, runDiagnostics]);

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

  const loadPendingBundle = async (): Promise<{
    count: number;
    numbers: string[];
    sql: string;
  } | null> => {
    if (!report) return null;
    const pendingItems = report.results.filter(
      (r) =>
        r.status === 'outdated' ||
        (r.meta.required && (r.status === 'missing' || r.status === 'partial'))
    );
    if (pendingItems.length === 0) return null;

    const loaded: Array<{ number: string; filename: string; sql: string }> = [];
    for (const item of pendingItems) {
      const sql = await ensureSqlLoaded(item.meta.filename);
      if (sql) {
        loaded.push({ number: item.meta.number, filename: item.meta.filename, sql });
      }
    }
    if (loaded.length === 0) return null;
    return {
      count: loaded.length,
      numbers: loaded.map((i) => i.number),
      sql: formatPendingSqlBundle(loaded),
    };
  };

  const handleCopyOne = async (item: MigrationDiagnosticResult) => {
    const sql = await ensureSqlLoaded(item.meta.filename);
    if (!sql) return;
    const ok = await copyTextSafe(sql);
    if (ok) {
      flashCopied(item.meta.filename);
      toast.success(
        isBn
          ? `মাইগ্রেশন ${item.meta.number} কপি হয়েছে।`
          : `Copied Migration ${item.meta.number}.`
      );
    } else {
      toast.error(isBn ? 'ক্লিপবোর্ডে কপি করা যায়নি।' : 'Copy failed.');
    }
  };

  const handleDownloadOne = async (item: MigrationDiagnosticResult) => {
    const sql = await ensureSqlLoaded(item.meta.filename);
    if (!sql) return;
    downloadSqlFile(item.meta.filename, sql);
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
    setBundlingPending(true);
    try {
      const bundle = await loadPendingBundle();
      if (!bundle) return;
      const ok = await copyTextSafe(bundle.sql);
      if (ok) {
        flashCopied('all_pending');
        toast.success(
          isBn
            ? `${bundle.count}টি বাকি SQL কপি হয়েছে (${bundle.numbers.join(', ')})।`
            : `Copied ${bundle.count} pending SQL (${bundle.numbers.join(', ')}).`
        );
      } else {
        toast.error(isBn ? 'ক্লিপবোর্ডে কপি করা যায়নি।' : 'Copy failed.');
      }
    } finally {
      setBundlingPending(false);
    }
  };

  const handleDownloadAllPending = async () => {
    setBundlingPending(true);
    try {
      const bundle = await loadPendingBundle();
      if (!bundle) return;
      const outName = `betonhisab-pending-migrations-${new Date().toISOString().slice(0, 10)}.sql`;
      downloadSqlFile(outName, bundle.sql);
      toast.success(
        isBn
          ? `${bundle.count}টি বাকি SQL ডাউনলোড হয়েছে।`
          : `Downloaded ${bundle.count} pending migrations.`
      );
    } finally {
      setBundlingPending(false);
    }
  };

  const verificationSql = useMemo(() => buildVerificationSqlQuery(), []);

  const handleCopyVerificationSql = async () => {
    const ok = await copyTextSafe(verificationSql);
    if (ok) {
      flashCopied('verify_sql');
      toast.success(isBn ? 'Verification SQL কপি হয়েছে।' : 'Verification SQL copied.');
    } else {
      toast.error(isBn ? 'ক্লিপবোর্ডে কপি করা যায়নি।' : 'Copy failed.');
    }
  };

  const filteredResults = useMemo(() => {
    if (!report) return [];
    const q = search.trim().toLowerCase();
    return report.results.filter((r) => {
      if (statusFilter === 'action_needed') {
        if (
          r.status !== 'outdated' &&
          r.status !== 'missing' &&
          r.status !== 'partial' &&
          r.status !== 'error'
        ) {
          return false;
        }
      } else if (statusFilter !== 'all' && r.status !== statusFilter) {
        return false;
      }

      if (categoryFilter !== 'all' && r.meta.category !== categoryFilter) {
        return false;
      }

      if (!q) return true;
      return [
        r.meta.number,
        r.meta.filename,
        r.meta.titleEn,
        r.meta.titleBn,
        r.meta.summaryEn,
        r.meta.summaryBn,
        ...r.probeResults.map((p) => p.label),
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [report, search, statusFilter, categoryFilter]);

  const statusBadge = (status: MigrationStatus) => {
    if (status === 'applied') {
      return { label: isBn ? 'চালু আছে' : 'Applied', cls: 'admin-shimmer-badge bg-gradient-to-b from-[#10B981] to-[#047857] text-white dark:from-[#34D399] dark:to-[#059669] dark:text-[#07080A] border border-white/20' };
    }
    if (status === 'outdated') {
      return { label: isBn ? 'আপডেট বাকি' : 'Update Needed', cls: 'admin-shimmer-badge bg-gradient-to-b from-[#FBBF24] to-[#D97706] text-[#07080A] border border-white/25' };
    }
    if (status === 'partial') {
      return { label: isBn ? 'আংশিক' : 'Partial', cls: 'admin-shimmer-badge bg-gradient-to-b from-[#FBBF24] to-[#D97706] text-[#07080A] border border-white/25' };
    }
    if (status === 'missing') {
      return { label: isBn ? 'বাকি আছে' : 'Missing', cls: 'admin-shimmer-badge bg-gradient-to-b from-[#FF3B57] to-[#D91632] text-white border border-white/20' };
    }
    if (status === 'manual_verify') {
      return { label: isBn ? 'ম্যানুয়াল' : 'Manual', cls: 'admin-shimmer-badge bg-gradient-to-b from-[#38BDF8] to-[#0284C7] text-white dark:from-[#7DD3FC] dark:to-[#0EA5E9] dark:text-[#07080A] border border-white/20' };
    }
    return { label: isBn ? 'এরর' : 'Error', cls: 'bg-[var(--admin-surface-muted)] text-[var(--admin-text)]' };
  };

  const summary = report?.summary;
  const migration023 = report?.results.find((r) => r.meta.number === '023') ?? null;
  const migrationRangeLabel =
    report && report.results.length > 0
      ? `${report.results[0].meta.number}–${report.results[report.results.length - 1].meta.number}`
      : '001–023';
  const showOptionalInspectorNotice = Boolean(
    report?.supabaseConfigured &&
      report.verificationSource === 'client_probes' &&
      summary &&
      summary.actionNeeded === 0 &&
      summary.error === 0 &&
      migration023 &&
      migration023.status !== 'applied'
  );

  if (loading && !report) {
    return (
      <AdminCard>
        <AdminLoadingRows rows={6} />
      </AdminCard>
    );
  }

  return (
    <div className="space-y-4">
      {/* KPI Strip — exact AdminStatCard system */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <AdminStatCard
          label={isBn ? 'মোট SQL' : 'Total Migrations'}
          value={summary?.total ?? 0}
          hint={migrationRangeLabel}
          icon={<FileCode2 className="h-3.5 w-3.5" />}
          accent="blue"
        />
        <AdminStatCard
          label={isBn ? 'চালু আছে' : 'Applied'}
          value={summary?.applied ?? 0}
          icon={<CheckCircle2 className="h-3.5 w-3.5" />}
          accent="green"
        />
        <AdminStatCard
          label={isBn ? 'বাকি / আপডেট' : 'Pending / Update'}
          value={summary?.actionNeeded ?? 0}
          hint={
            summary && summary.actionNeeded > 0
              ? summary.outdated > 0 && summary.missing + summary.partial === 0
                ? isBn
                  ? `আপডেট: ${summary.pendingNumbers.join(', ')}`
                  : `Update: ${summary.pendingNumbers.join(', ')}`
                : summary.pendingNumbers.join(', ')
              : undefined
          }
          icon={<AlertTriangle className="h-3.5 w-3.5" />}
          accent={
            summary && summary.actionNeeded > 0
              ? summary.missing + summary.partial > 0 && summary.overallHealth === 'critical'
                ? 'red'
                : 'amber'
              : 'neutral'
          }
        />
        <AdminStatCard
          label={isBn ? 'ম্যানুয়াল যাচাই' : 'Manual Verify'}
          value={summary?.manualVerify ?? 0}
          hint={
            report?.verificationSource === 'server_inspector'
              ? isBn
                ? 'সার্ভার যাচাইকৃত (#023)'
                : 'Server-verified (#023)'
              : 'RLS / Trigger'
          }
          icon={<ShieldCheck className="h-3.5 w-3.5" />}
          accent={report?.verificationSource === 'server_inspector' ? 'green' : 'amber'}
        />
      </div>

      {/* Compact Flat Status Bar — single calm bar matching AdminUI tokens */}
      {report && !report.supabaseConfigured ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--admin-radius-control)] border border-[var(--admin-banner-warn-border)] bg-[var(--admin-banner-warn-bg)] px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--admin-warning)]" aria-hidden="true" />
            <span className="font-medium text-[var(--admin-text)]">
              {isBn ? 'Supabase সংযোগ নেই' : 'Supabase not connected'}
            </span>
            <span className="text-[var(--admin-text-muted)] hidden sm:inline">
              {isBn ? '· নিচ থেকে SQL কপি বা ডাউনলোড করা যাবে' : '· SQL copy and download still work below'}
            </span>
          </div>
        </div>
      ) : summary && summary.actionNeeded > 0 ? (() => {
        const onlyOutdated =
          summary.outdated > 0 && summary.overallHealth !== 'critical';
        const bannerCls = onlyOutdated
          ? 'border-[var(--admin-banner-warn-border)] bg-[var(--admin-banner-warn-bg)]'
          : 'border-[var(--admin-banner-error-border)] bg-[var(--admin-banner-error-bg)]';
        const iconColor = onlyOutdated ? 'text-[var(--admin-warning)]' : 'text-[var(--admin-error)]';
        return (
          <div
            className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 rounded-[var(--admin-radius-control)] border ${bannerCls} px-3.5 py-2.5`}
          >
            <div className="flex items-start sm:items-center gap-2 min-w-0 text-xs">
              <AlertTriangle
                className={`h-3.5 w-3.5 mt-0.5 sm:mt-0 shrink-0 ${iconColor}`}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <span className="font-semibold text-[var(--admin-text)] tabular-nums">
                  {onlyOutdated
                    ? isBn
                      ? `${summary.outdated}টি SQL আপডেট বাকি (${summary.pendingNumbers.join(', ')})`
                      : `${summary.outdated} SQL update(s) available (${summary.pendingNumbers.join(', ')})`
                    : summary.outdated > 0
                      ? isBn
                        ? `${summary.actionNeeded}টি SQL বাকি/আপডেট বাকি (${summary.pendingNumbers.join(', ')})`
                        : `${summary.actionNeeded} pending / outdated (${summary.pendingNumbers.join(', ')})`
                      : isBn
                        ? `${summary.actionNeeded}টি SQL বাকি (${summary.pendingNumbers.join(', ')})`
                        : `${summary.actionNeeded} pending (${summary.pendingNumbers.join(', ')})`}
                </span>
                <span className="text-[var(--admin-text-secondary)] ml-1.5">
                  {onlyOutdated
                    ? isBn
                      ? '— আপডেট SQL Supabase-এ পুনরায় রান করে ফিরলেই চালু হবে।'
                      : '— re-run the updated SQL in Supabase to mark as current.'
                    : isBn
                      ? '— Supabase-এ রান করে ফিরলেই আপডেট হবে।'
                      : '— updates automatically after running in Supabase.'}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={bundlingPending}
                onClick={() => void handleCopyAllPending()}
                className="admin-primary-btn inline-flex items-center gap-1.5 px-2.5 py-1 text-xs"
              >
                {copiedKey === 'all_pending' ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>
                  {onlyOutdated
                    ? isBn
                      ? 'আপডেট SQL কপি'
                      : 'Copy Updates'
                    : isBn
                      ? 'বাকি/আপডেট কপি'
                      : 'Copy Pending'}
                </span>
              </button>
              <button
                type="button"
                disabled={bundlingPending}
                onClick={() => void handleDownloadAllPending()}
                className="admin-secondary-btn inline-flex items-center gap-1 px-2.5 py-1 text-xs"
              >
                <Download className="h-3.5 w-3.5" />
                <span>.sql</span>
              </button>
            </div>
          </div>
        );
      })() : summary && summary.error > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--admin-radius-control)] border border-[var(--admin-banner-warn-border)] bg-[var(--admin-banner-warn-bg)] px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--admin-warning)]" aria-hidden="true" />
            <span className="font-medium text-[var(--admin-text)] tabular-nums">
              {isBn
                ? `${summary.error}টি মাইগ্রেশন যাচাই করা যায়নি`
                : `${summary.error} migration(s) could not be checked`}
            </span>
            <span className="text-[var(--admin-text-secondary)]">
              {isBn ? '· নেটওয়ার্ক বা পারমিশন এরর (অনুপস্থিত নয়)' : '· network or permission error (not marked missing)'}
            </span>
          </div>
        </div>
      ) : showOptionalInspectorNotice && migration023 ? (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 rounded-[var(--admin-radius-control)] border border-[var(--admin-banner-info-border)] bg-[var(--admin-banner-info-bg)] px-3.5 py-2.5 text-xs">
          <div className="flex items-start sm:items-center gap-2 min-w-0">
            <ShieldCheck className="h-3.5 w-3.5 mt-0.5 sm:mt-0 shrink-0 text-[var(--admin-info)]" aria-hidden="true" />
            <div className="min-w-0">
              <span className="font-medium text-[var(--admin-text)]">
                {isBn ? 'ঐচ্ছিক #023 চালালে ১০০% সার্ভার যাচাই চালু হবে' : 'Optional #023 enables 100% server-side checks'}
              </span>
              <span className="text-[var(--admin-text-secondary)] ml-1.5">
                {isBn ? '· RLS, ট্রিগার ও ০১৬/০২০ এক কলে যাচাই।' : '· verifies RLS, triggers & data seeds in one call.'}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyOne(migration023)}
            className="admin-secondary-btn inline-flex items-center gap-1.5 px-2.5 py-1 text-xs shrink-0"
          >
            {copiedKey === migration023.meta.filename ? (
              <Check className="h-3.5 w-3.5 text-[var(--admin-success)]" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>{isBn ? '#023 কপি' : 'Copy #023'}</span>
          </button>
        </div>
      ) : null}

      {/* Main Flat Table Card — identical rhythm to Database & Audit Logs tabs */}
      <AdminCard
        title={`${isBn ? 'SQL ও মাইগ্রেশন তালিকা' : 'SQL Migrations'} (${filteredResults.length})`}
        subtitle={
          report?.checkedAt
            ? `${isBn ? 'সর্বশেষ যাচাই:' : 'Checked:'} ${new Date(report.checkedAt).toLocaleTimeString()}${
                report.latencyMs !== null ? ` · ${report.latencyMs} ms` : ''
              } · ${
                report.verificationSource === 'server_inspector'
                  ? isBn
                    ? 'সার্ভার যাচাইকৃত (#023)'
                    : 'Server-verified (#023)'
                  : isBn
                    ? 'ক্লায়েন্ট প্রোব · পূর্ণ যাচাইয়ের জন্য ঐচ্ছিক #023'
                    : 'Client probes · run optional #023 for full check'
              }`
            : undefined
        }
        icon={<Database className="h-3.5 w-3.5" />}
        iconAccent="blue"
        right={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyVerificationSql()}
              className="admin-secondary-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs"
            >
              {copiedKey === 'verify_sql' ? (
                <Check className="h-3.5 w-3.5 text-[var(--admin-success)]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{isBn ? 'Verify SQL' : 'Verify SQL'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowVerifyPanel((v) => !v)}
              aria-expanded={showVerifyPanel}
              aria-label={isBn ? 'Verify SQL দেখুন' : 'Toggle Verify SQL'}
              className="admin-secondary-btn inline-flex items-center px-2 py-1.5 text-xs"
            >
              {showVerifyPanel ? (
                <X className="h-3.5 w-3.5" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        }
      >
        {showVerifyPanel && (
          <div className="mb-4 rounded-[var(--admin-radius-control)] border border-[var(--admin-border)] bg-[var(--admin-code-bg)] overflow-hidden">
            <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-[var(--admin-border)] text-xs text-[var(--admin-text-secondary)]">
              <span>
                {isBn
                  ? 'রিড-অনলি যাচাই কোয়েরি (RLS, ট্রিগার, ০২০ ও ০১৬ নিশ্চিত করতে)'
                  : 'Read-only SELECT query to confirm RLS, triggers, 020 body, and grade rows'}
              </span>
              <button
                type="button"
                onClick={() => void handleCopyVerificationSql()}
                className="text-[var(--admin-text)] hover:text-[var(--admin-red-bright)] inline-flex items-center gap-1 font-medium shrink-0"
              >
                <Copy className="h-3 w-3" />
                <span>{isBn ? 'কপি' : 'Copy'}</span>
              </button>
            </div>
            <pre className="p-3 text-[11px] leading-relaxed font-mono text-[var(--admin-code-text)] overflow-x-auto max-h-[220px] overflow-y-auto admin-scroll-area whitespace-pre">
              {verificationSql}
            </pre>
          </div>
        )}

        {/* Filters */}
        <div className="mb-4 grid grid-cols-1 lg:grid-cols-3 gap-2.5">
          <AdminSearchInput
            value={search}
            onChange={setSearch}
            placeholder={
              isBn ? 'নম্বর, ফাইল বা টেবিল খুঁজুন...' : 'Search number, file, or table...'
            }
            ariaLabel={isBn ? 'মাইগ্রেশন খুঁজুন' : 'Search migrations'}
            clearLabel={isBn ? 'সার্চ মুছুন' : 'Clear search'}
          />
          <ModernSelect
            variant="admin"
            ariaLabel={isBn ? 'অবস্থা ফিল্টার' : 'Filter by status'}
            value={statusFilter}
            onChange={(val) =>
              setStatusFilter(val as 'all' | 'action_needed' | MigrationStatus)
            }
            options={[
              { value: 'all', label: isBn ? 'সব অবস্থা' : 'All Statuses' },
              { value: 'action_needed', label: isBn ? 'বাকি / আপডেট / এরর' : 'Action Needed' },
              { value: 'applied', label: isBn ? 'চালু আছে' : 'Applied' },
              { value: 'outdated', label: isBn ? 'আপডেট বাকি' : 'Update Needed' },
              { value: 'partial', label: isBn ? 'আংশিক' : 'Partial' },
              { value: 'missing', label: isBn ? 'বাকি আছে' : 'Missing' },
              { value: 'manual_verify', label: isBn ? 'ম্যানুয়াল যাচাই' : 'Manual Check' },
              { value: 'error', label: isBn ? 'এরর' : 'Error' },
            ]}
            menuMinWidth={190}
          />
          <ModernSelect
            variant="admin"
            ariaLabel={isBn ? 'বিভাগ ফিল্টার' : 'Filter by category'}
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
            menuMinWidth={180}
          />
        </div>

        {filteredResults.length === 0 ? (
          <AdminEmptyState
            icon={<Database className="h-4 w-4" />}
            title={isBn ? 'কোনো মাইগ্রেশন পাওয়া যায়নি' : 'No migrations found'}
            description={
              isBn
                ? 'ফিল্টার বা সার্চ পরিবর্তন করে আবার দেখুন।'
                : 'Adjust your search or filter criteria.'
            }
          />
        ) : (
          <div className="overflow-x-auto admin-scroll-area -mx-4 sm:-mx-5 px-4 sm:px-5">
            <table className="w-full min-w-[680px] text-left text-[13px] border-collapse">
              <thead>
                <tr className="border-b border-[var(--admin-border)] text-xs font-medium text-[var(--admin-text-muted)]">
                  <th className="py-2.5 pr-3 w-[56px]">#</th>
                  <th className="py-2.5 pr-4">{isBn ? 'মাইগ্রেশন' : 'Migration'}</th>
                  <th className="py-2.5 pr-4 w-[108px]">{isBn ? 'অবস্থা' : 'Status'}</th>
                  <th className="py-2.5 pr-4 w-[84px] text-right">{isBn ? 'যাচাই' : 'Checks'}</th>
                  <th className="py-2.5 w-[176px] text-right">{isBn ? 'অ্যাকশন' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--admin-border-subtle)]">
                {filteredResults.map((item) => {
                  const badge = statusBadge(item.status);
                  const isExpanded = expandedFile === item.meta.filename;
                  const sqlContent = sqlPreviews[item.meta.filename];
                  const isLoadingSql = loadingSqlFile === item.meta.filename;
                  const needsAction =
                    item.status === 'outdated' ||
                    item.status === 'missing' ||
                    item.status === 'partial';
                  const hasRevisionUpdate = Boolean(
                    item.meta.revision && item.meta.revision > 1
                  );
                  const lineCount = sqlContent ? sqlContent.split('\n').length : null;
                  const byteSize = sqlContent ? new Blob([sqlContent]).size : null;
                  const fingerprint = sqlContent
                    ? computeSqlContentFingerprint(sqlContent)
                    : null;

                  return (
                    <React.Fragment key={item.meta.filename}>
                      <tr className="hover:bg-[var(--admin-card-hover)] transition-colors">
                        <td className="py-3 pr-3 font-mono text-xs text-[var(--admin-text-secondary)] tabular-nums align-middle">
                          {item.meta.number}
                        </td>
                        <td className="py-3 pr-4 align-middle min-w-0">
                          <button
                            type="button"
                            onClick={() => void handleToggleExpand(item)}
                            className="text-left group flex items-start gap-2 min-w-0 w-full"
                          >
                            <span className="mt-0.5 text-[var(--admin-text-muted)] group-hover:text-[var(--admin-text)] shrink-0">
                              {isExpanded ? (
                                <ChevronDown className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <p className="text-[13px] font-medium text-[var(--admin-text)] truncate">
                                {isBn ? item.meta.titleBn : item.meta.titleEn}
                                {hasRevisionUpdate && (
                                  <span
                                    className={`ml-1.5 font-mono text-[11px] font-semibold ${
                                      item.status === 'outdated'
                                        ? 'text-[var(--admin-warning)]'
                                        : 'text-[var(--admin-text-muted)]'
                                    }`}
                                  >
                                    v{item.meta.revision}
                                  </span>
                                )}
                                {!item.meta.required && (
                                  <span className="ml-1.5 text-[11px] font-normal text-[var(--admin-text-muted)]">
                                    ({isBn ? 'ঐচ্ছিক' : 'optional'})
                                  </span>
                                )}
                              </p>
                              <p className="font-mono text-[11px] text-[var(--admin-text-muted)] truncate">
                                {item.meta.filename}
                              </p>
                            </div>
                          </button>
                        </td>
                        <td className="py-3 pr-4 align-middle whitespace-nowrap">
                          <span className={`inline-flex items-center rounded-badge px-1.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </td>
                        <td className="py-3 pr-4 text-right font-mono text-xs tabular-nums align-middle whitespace-nowrap">
                          {item.totalCount === 0 ? (
                            <span className="text-[var(--admin-text-muted)]">—</span>
                          ) : (
                            <span
                              className={
                                item.passedCount === item.totalCount
                                  ? 'text-[var(--admin-success)]'
                                  : item.missingItems.length > 0
                                    ? 'text-[var(--admin-error)]'
                                    : 'text-[var(--admin-warning)]'
                              }
                            >
                              {item.passedCount}/{item.totalCount}
                            </span>
                          )}
                        </td>
                        <td className="py-3 text-right align-middle whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={isLoadingSql}
                              onClick={() => void handleCopyOne(item)}
                              className={`${
                                needsAction ? 'admin-primary-btn' : 'admin-secondary-btn'
                              } inline-flex items-center gap-1 px-2.5 py-1 text-xs`}
                            >
                              {copiedKey === item.meta.filename ? (
                                <Check className="h-3 w-3" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              <span>
                                {copiedKey === item.meta.filename
                                  ? isBn ? 'কপি' : 'Copied'
                                  : item.status === 'outdated'
                                    ? isBn ? 'আপডেট SQL' : 'Copy Update'
                                    : isBn ? 'কপি SQL' : 'Copy'}
                              </span>
                            </button>
                            <button
                              type="button"
                              disabled={isLoadingSql}
                              onClick={() => void handleDownloadOne(item)}
                              aria-label={isBn ? 'SQL ডাউনলোড' : 'Download SQL'}
                              className="admin-secondary-btn inline-flex items-center justify-center p-1.5 text-xs"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-[var(--admin-bg-secondary)]">
                          <td colSpan={5} className="p-4 space-y-3 border-t border-[var(--admin-border)]">
                            <div className="flex flex-wrap items-start justify-between gap-2 text-xs">
                              <p className="text-[var(--admin-text-secondary)] max-w-2xl leading-relaxed">
                                {isBn ? item.meta.summaryBn : item.meta.summaryEn}
                              </p>
                              {item.meta.dependsOn.length > 0 && (
                                <span className="font-mono text-[11px] text-[var(--admin-text-muted)] shrink-0">
                                  {isBn ? 'পূর্বশর্ত:' : 'Requires:'} {item.meta.dependsOn.join(', ')}
                                </span>
                              )}
                            </div>

                            {hasRevisionUpdate && (item.meta.updateNoteBn || item.meta.updateNoteEn) && (
                              <div
                                className={`rounded-[var(--admin-radius-control)] border ${
                                  item.status === 'outdated'
                                    ? 'border-[var(--admin-banner-warn-border)] bg-[var(--admin-banner-warn-bg)]'
                                    : 'border-[var(--admin-banner-info-border)] bg-[var(--admin-banner-info-bg)]'
                                } px-3 py-2 text-xs space-y-1`}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span
                                    className={`font-semibold ${
                                      item.status === 'outdated'
                                        ? 'text-[var(--admin-warning)]'
                                        : 'text-[var(--admin-info)]'
                                    }`}
                                  >
                                    {item.status === 'outdated'
                                      ? isBn
                                        ? `আপডেট বাকি · v${item.meta.revision}${item.meta.updatedAt ? ` (${item.meta.updatedAt})` : ''}`
                                        : `Update Available · v${item.meta.revision}${item.meta.updatedAt ? ` (${item.meta.updatedAt})` : ''}`
                                      : isBn
                                        ? `রিভিশন নোট · v${item.meta.revision}${item.meta.updatedAt ? ` (${item.meta.updatedAt})` : ''}`
                                        : `Revision Note · v${item.meta.revision}${item.meta.updatedAt ? ` (${item.meta.updatedAt})` : ''}`}
                                  </span>
                                  {item.status === 'outdated' && (
                                    <span className="text-[11px] text-[var(--admin-text-secondary)]">
                                      {isBn
                                        ? 'নিচের আপডেট SQL Supabase-এ পুনরায় রান করুন'
                                        : 'Re-run the updated SQL below in Supabase'}
                                    </span>
                                  )}
                                </div>
                                <p className="text-[var(--admin-text-secondary)] leading-relaxed">
                                  {isBn ? item.meta.updateNoteBn : item.meta.updateNoteEn}
                                </p>
                              </div>
                            )}

                            {item.status === 'manual_verify' && (
                              <p className="text-xs text-[var(--admin-info)]">
                                {isBn ? item.meta.manualVerifyNoteBn : item.meta.manualVerifyNoteEn}
                              </p>
                            )}

                            {item.probeResults.length > 0 && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-2 border-t border-[var(--admin-border)] pt-3">
                                {item.probeResults.map((p) => (
                                  <div
                                    key={p.id}
                                    className="text-[11px] font-mono min-w-0"
                                  >
                                    <div className="flex items-center justify-between gap-2 min-w-0">
                                      <span className="flex items-center gap-1.5 text-[var(--admin-text-secondary)] truncate">
                                        {p.outcome === 'ok' ? (
                                          <CheckCircle2 className="h-3 w-3 text-[var(--admin-success)] shrink-0" />
                                        ) : p.outcome === 'missing' ? (
                                          <XCircle className="h-3 w-3 text-[var(--admin-error)] shrink-0" />
                                        ) : (
                                          <AlertTriangle className="h-3 w-3 text-[var(--admin-warning)] shrink-0" />
                                        )}
                                        <span className="truncate">{p.label}</span>
                                      </span>
                                      <span
                                        className={`shrink-0 ${
                                          p.outcome === 'ok'
                                            ? 'text-[var(--admin-success)]'
                                            : p.outcome === 'missing'
                                              ? 'text-[var(--admin-error)]'
                                              : 'text-[var(--admin-warning)]'
                                        }`}
                                      >
                                        {p.outcome === 'ok'
                                          ? 'OK'
                                          : p.outcome === 'missing'
                                            ? 'Missing'
                                            : p.outcome === 'permission_denied'
                                              ? 'Denied'
                                              : 'Error'}
                                      </span>
                                    </div>
                                    {p.outcome !== 'ok' && p.detail && (
                                      <p className="mt-0.5 pl-4 text-[10px] font-sans text-[var(--admin-text-muted)] leading-snug break-words">
                                        {p.detail}
                                      </p>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}

                            <div className="rounded-[var(--admin-radius-control)] border border-[var(--admin-border)] bg-[var(--admin-code-bg)] overflow-hidden">
                              <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[var(--admin-border)] text-[11px] text-[var(--admin-text-secondary)]">
                                <span className="font-mono truncate">
                                  {hasRevisionUpdate
                                    ? `${isBn ? 'আপডেট SQL' : 'Updated SQL'} · v${item.meta.revision} · `
                                    : ''}
                                  {item.meta.filename}
                                  {lineCount !== null && byteSize !== null
                                    ? ` · ${lineCount} lines · ${formatBytesCompact(byteSize)}`
                                    : ''}
                                  {fingerprint ? ` · fnv:${fingerprint}` : ''}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void handleCopyOne(item)}
                                  className="text-[var(--admin-text)] hover:text-[var(--admin-red-bright)] inline-flex items-center gap-1 font-medium shrink-0"
                                >
                                  <Copy className="h-3 w-3" />
                                  <span>{isBn ? 'কপি' : 'Copy'}</span>
                                </button>
                              </div>
                              {isLoadingSql && !sqlContent ? (
                                <p className="p-3 text-xs text-[var(--admin-text-muted)]">
                                  {isBn ? 'SQL লোড হচ্ছে...' : 'Loading SQL...'}
                                </p>
                              ) : (
                                <pre className="p-3 text-[11px] leading-relaxed font-mono text-[var(--admin-code-text)] overflow-x-auto max-h-[300px] overflow-y-auto admin-scroll-area whitespace-pre">
                                  {sqlContent ?? ''}
                                </pre>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Quiet 1-line status key — zero pill clouds */}
        <p className="mt-3 pt-3 border-t border-[var(--admin-border-subtle)] text-[11px] text-[var(--admin-text-muted)] leading-relaxed">
          {isBn ? (
            <>
              <span className="text-[var(--admin-success)] font-medium">চালু আছে</span> সব চেক পাস ·{' '}
              <span className="text-[var(--admin-warning)] font-medium">আপডেট বাকি</span> পুরনো SQL সংস্করণ (পুনরায় রান করুন) ·{' '}
              <span className="text-[var(--admin-warning)] font-medium">আংশিক</span> কিছু অংশ বাকি ·{' '}
              <span className="text-[var(--admin-error)] font-medium">বাকি আছে</span> রান হয়নি ·{' '}
              <span className="text-[var(--admin-info)] font-medium">ম্যানুয়াল</span> RLS/ট্রিগার (#023 চালালে সরাসরি যাচাই) ·{' '}
              <span className="text-[var(--admin-text-secondary)] font-medium">এরর</span> পারমিশন বা নেটওয়ার্ক সমস্যা
            </>
          ) : (
            <>
              <span className="text-[var(--admin-success)] font-medium">Applied</span> all checks passed ·{' '}
              <span className="text-[var(--admin-warning)] font-medium">Update Needed</span> outdated SQL revision (re-run) ·{' '}
              <span className="text-[var(--admin-warning)] font-medium">Partial</span> some items missing ·{' '}
              <span className="text-[var(--admin-error)] font-medium">Missing</span> not applied ·{' '}
              <span className="text-[var(--admin-info)] font-medium">Manual</span> RLS/trigger (run #023 to verify) ·{' '}
              <span className="text-[var(--admin-text-secondary)] font-medium">Error</span> network or permission error
            </>
          )}
        </p>
      </AdminCard>
    </div>
  );
};
