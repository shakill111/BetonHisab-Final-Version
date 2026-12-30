import React, { useCallback, useEffect, useId, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Clock,
  History,
  RefreshCw,
  RotateCcw,
  User,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useOverlayLayer } from '../../context/OverlayHistoryContext';
import {
  diffSnapshotFields,
  formatHistoryFieldLabel,
  isHexColorValue,
  isLikelyImageUrlKey,
} from '../../data/adminDefaults';
import { sanitizeAdminSafeUrl } from '../../services/adminAuthHelpers';
import { fetchEntityHistory } from '../../services/adminService';
import type { AdminAuditLog } from '../../types/admin';
import {
  AdminConfirmDialog,
  AdminEmptyState,
  AdminErrorBanner,
  AdminLoadingRows,
} from './AdminUI';

export interface AdminHistoryDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  targetTable: string;
  targetId?: string;
  actionPrefix?: string;
  canRestore?: boolean;
  factoryDefault?: Record<string, unknown> | null;
  factoryDefaultLabel?: string;
  onRestoreSnapshot?: (log: AdminAuditLog) => Promise<boolean>;
  onResetDefault?: () => Promise<boolean>;
  refreshKey?: number | string;
}

function getActionBadge(action: string, isBn: boolean): { label: string; className: string } {
  const lower = action.toLowerCase();
  if (lower.includes('reset_default')) {
    return { label: isBn ? 'ডিফল্ট রিসেট' : 'Reset Default', className: 'admin-shimmer-badge bg-gradient-to-b from-[#FBBF24] to-[#D97706] text-[#07080A]' };
  }
  if (lower.includes('restored')) {
    return { label: isBn ? 'রিস্টোর' : 'Restored', className: 'admin-shimmer-badge bg-gradient-to-b from-[#38BDF8] to-[#0284C7] text-white dark:text-[#07080A]' };
  }
  if (lower.includes('deleted')) {
    return { label: isBn ? 'মুছে ফেলা' : 'Deleted', className: 'admin-shimmer-badge bg-gradient-to-b from-[#FF3B57] to-[#D91632] text-white' };
  }
  if (lower.includes('created') || lower.includes('sent')) {
    return { label: isBn ? 'তৈরি' : 'Created', className: 'admin-shimmer-badge bg-gradient-to-b from-[#10B981] to-[#047857] text-white dark:from-[#34D399] dark:to-[#059669] dark:text-[#07080A]' };
  }
  if (lower.includes('toggled')) {
    return { label: isBn ? 'টগল' : 'Toggled', className: 'admin-shimmer-badge bg-gradient-to-b from-[#38BDF8] to-[#0284C7] text-white dark:text-[#07080A]' };
  }
  return { label: isBn ? 'আপডেট' : 'Updated', className: 'admin-shimmer-badge bg-gradient-to-b from-[#10B981] to-[#047857] text-white dark:from-[#34D399] dark:to-[#059669] dark:text-[#07080A]' };
}

const ValuePreview: React.FC<{ fieldKey: string; value: unknown; isBn: boolean }> = ({
  fieldKey,
  value,
  isBn,
}) => {
  if (value === undefined) {
    return <span className="italic text-[var(--admin-text-muted)]">{isBn ? 'অনুপস্থিত' : '—'}</span>;
  }
  if (value === null || value === '') {
    return <span className="italic text-[var(--admin-text-muted)]">{isBn ? 'খালি' : 'empty'}</span>;
  }
  if (typeof value === 'boolean') {
    return (
      <span
        className={`inline-flex items-center rounded-badge px-1.5 py-0.5 text-[10px] font-bold ${
          value
            ? 'admin-shimmer-badge bg-gradient-to-b from-[#10B981] to-[#047857] text-white dark:from-[#34D399] dark:to-[#059669] dark:text-[#07080A]'
            : 'bg-[#1D222C] text-white dark:bg-[#242B37] dark:text-[#E2E8F0]'
        }`}
      >
        {value ? (isBn ? 'চালু (ON)' : 'ON') : (isBn ? 'বন্ধ (OFF)' : 'OFF')}
      </span>
    );
  }
  if (isHexColorValue(value)) {
    return (
      <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[var(--admin-text)]">
        <span
          className="h-3.5 w-3.5 rounded-sm border border-[var(--admin-border-strong)] shrink-0"
          style={{ backgroundColor: value }}
          aria-hidden="true"
        />
        <span>{value.toUpperCase()}</span>
      </span>
    );
  }
  if (isLikelyImageUrlKey(fieldKey) && typeof value === 'string') {
    const safeUrl = sanitizeAdminSafeUrl(value, true);
    return (
      <span className="inline-flex items-center gap-1.5 max-w-full">
        {safeUrl && (
          <img
            src={safeUrl}
            alt=""
            className="h-5 w-5 rounded-sm border border-[var(--admin-border-strong)] bg-[var(--admin-bg-secondary)] object-contain shrink-0"
          />
        )}
        <span className="font-mono text-[11px] text-[var(--admin-text-secondary)] truncate">{value}</span>
      </span>
    );
  }
  if (typeof value === 'object') {
    return (
      <span className="font-mono text-[11px] text-[var(--admin-text-secondary)] break-all">
        {JSON.stringify(value)}
      </span>
    );
  }
  return <span className="text-[11px] text-[var(--admin-text)] break-words">{String(value)}</span>;
};

export const AdminHistoryDrawer: React.FC<AdminHistoryDrawerProps> = ({
  open,
  onClose,
  title,
  subtitle,
  targetTable,
  targetId,
  actionPrefix,
  canRestore = true,
  factoryDefault,
  factoryDefaultLabel,
  onRestoreSnapshot,
  onResetDefault,
  refreshKey,
}) => {
  const { i18n } = useTranslation();
  const isBn = i18n.language === 'bn';

  const [logs, setLogs] = useState<AdminAuditLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [expandedJson, setExpandedJson] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<AdminAuditLog | null>(null);
  const [confirmResetDefault, setConfirmResetDefault] = useState(false);
  const drawerId = useId();

  useOverlayLayer({
    id: `admin-history-drawer-${drawerId}`,
    isOpen: open,
    onDismiss: () => {
      if (!busy) onClose();
    },
  });

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy && !restoreTarget && !confirmResetDefault) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, restoreTarget, confirmResetDefault, onClose]);

  const loadHistory = useCallback(async () => {
    if (!open) return;
    setLoading(true);
    setErrorMsg(null);
    const res = await fetchEntityHistory({
      targetTable,
      targetId,
      actionPrefix,
      limit: 80,
    });
    if (res.ok && res.data) {
      setLogs(res.data);
    } else {
      setLogs([]);
      setErrorMsg(
        res.message ??
          (isBn
            ? 'পরিবর্তনের ইতিহাস লোড করা যায়নি।'
            : 'Unable to load revision history.')
      );
    }
    setLoading(false);
  }, [open, targetTable, targetId, actionPrefix, isBn]);

  useEffect(() => {
    if (open) {
      void loadHistory();
    }
  }, [open, loadHistory, refreshKey]);

  const handleConfirmRestore = async () => {
    if (!restoreTarget || !onRestoreSnapshot) return;
    setBusy(true);
    const ok = await onRestoreSnapshot(restoreTarget);
    setBusy(false);
    setRestoreTarget(null);
    if (ok) {
      void loadHistory();
    }
  };

  const handleConfirmResetDefault = async () => {
    if (!onResetDefault) return;
    setBusy(true);
    const ok = await onResetDefault();
    setBusy(false);
    setConfirmResetDefault(false);
    if (ok) {
      void loadHistory();
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        onClick={() => {
          if (!busy) onClose();
        }}
        className="absolute inset-0 bg-black/45 dark:bg-black/72 backdrop-blur-[6px]"
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="admin-glass-panel relative z-10 flex h-full w-full max-w-xl flex-col border-l"
      >
        {/* Header */}
        <div className="shrink-0 border-b border-[var(--admin-border)] px-5 py-4 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span
              className="admin-icon-gloss mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-gradient-to-b from-[#38BDF8] to-[#0284C7] text-white dark:from-[#7DD3FC] dark:to-[#0EA5E9] dark:text-[#07080A]"
              aria-hidden="true"
            >
              <History className="h-4.5 w-4.5 stroke-[2.2] relative z-10" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-bold tracking-[-0.015em] text-[var(--admin-text)] truncate">{title}</h2>
              <p className="text-xs text-[var(--admin-text-secondary)] mt-0.5 leading-relaxed">
                {subtitle ||
                  (isBn
                    ? 'আগের পরিবর্তনগুলো দেখুন এবং প্রয়োজনে ফিরিয়ে আনুন।'
                    : 'View past changes and restore previous versions.')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void loadHistory()}
              aria-label={isBn ? 'রিফ্রেশ' : 'Refresh history'}
              className="admin-secondary-btn p-2"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (!busy) onClose();
              }}
              aria-label={isBn ? 'বন্ধ করুন' : 'Close history'}
              className="admin-secondary-btn p-2 disabled:opacity-50"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Factory Default Banner */}
        {factoryDefault && canRestore && onResetDefault && (
          <div className="shrink-0 border-b border-[var(--admin-border)] bg-[var(--admin-card)] px-5 py-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--admin-text)]">
                {isBn ? 'মূল ডিফল্ট সেটিংস' : 'Original Factory Default'}
              </p>
              <p className="text-[11px] text-[var(--admin-text-secondary)] mt-0.5 truncate">
                {factoryDefaultLabel ||
                  (isBn
                    ? 'যেকোনো সময় অ্যাপের মূল ডিফল্ট মান ফিরিয়ে আনুন।'
                    : 'Restore original defaults at any time.')}
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmResetDefault(true)}
              className="admin-press admin-shimmer-badge btn-xs inline-flex items-center gap-1.5 rounded-[var(--admin-radius-control)] bg-gradient-to-b from-[#FBBF24] to-[#D97706] border border-white/25 px-3 py-1.5 font-bold text-[#07080A] shrink-0 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5 stroke-[2.3]" />
              <span>{isBn ? 'ডিফল্টে রিসেট' : 'Reset Default'}</span>
            </button>
          </div>
        )}

        {/* Revision List */}
        <div className="flex-1 overflow-y-auto admin-scroll-area p-5 space-y-3.5">
          {errorMsg && (
            <AdminErrorBanner
              variant="warning"
              title={isBn ? 'হিস্ট্রি লোড সতর্কতা' : 'History Notice'}
              message={errorMsg}
            />
          )}

          {loading ? (
            <AdminLoadingRows rows={5} />
          ) : logs.length === 0 ? (
            <AdminEmptyState
              icon={<History className="h-4 w-4" />}
              title={isBn ? 'এখনো কোনো পরিবর্তনের ইতিহাস নেই' : 'No revision history yet'}
              description={
                isBn
                  ? 'এখন থেকে কোনো পরিবর্তন, আপডেট বা রিসেট করলে তা তারিখ ও সময়সহ এখানে জমা হবে।'
                  : 'Every future edit, toggle, delete, restore, or default reset will be recorded here with timestamps.'
              }
            />
          ) : (
            <div className="space-y-3">
              {logs.map((log, index) => {
                const badge = getActionBadge(log.action, isBn);
                const isDeleted = log.action.toLowerCase().includes('deleted');
                const restorableSnapshot = isDeleted ? log.previous_value : log.new_value;
                const canRestoreThis =
                  canRestore &&
                  Boolean(onRestoreSnapshot) &&
                  Boolean(restorableSnapshot && typeof restorableSnapshot === 'object');
                const diffs = diffSnapshotFields(log.previous_value, log.new_value);
                const jsonOpen = Boolean(expandedJson[log.id]);
                const dateObj = new Date(log.created_at);

                return (
                  <div
                    key={log.id}
                    className="rounded-[var(--admin-radius-card)] border border-[var(--admin-border)] bg-[var(--admin-card)] p-3.5 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span className={`inline-flex items-center rounded-badge px-2 py-0.5 text-[10px] font-semibold ${badge.className}`}>
                          {badge.label}
                        </span>
                        {index === 0 && (
                          <span className="text-[11px] font-medium text-[var(--admin-text-secondary)]">
                            · {isBn ? 'সর্বশেষ' : 'Latest'}
                          </span>
                        )}
                        <span className="font-mono text-[11px] text-[var(--admin-text-muted)] truncate max-w-[160px]">
                          {log.target_id}
                        </span>
                      </div>

                      {canRestoreThis && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setRestoreTarget(log)}
                          className="admin-secondary-btn inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium shrink-0"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>
                            {isDeleted
                              ? isBn ? 'পুনরুদ্ধার' : 'Recreate'
                              : isBn ? 'রিস্টোর' : 'Restore'}
                          </span>
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--admin-text-muted)] tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {dateObj.toLocaleString(isBn ? 'bn-BD' : 'en-US')}
                      </span>
                      <span className="inline-flex items-center gap-1 truncate max-w-[240px]">
                        <User className="h-3 w-3" aria-hidden="true" />
                        {log.admin_email || 'admin'} ({log.admin_role || 'admin'})
                      </span>
                    </div>

                    {log.reason && (
                      <p className="text-[11px] text-[var(--admin-text-secondary)] bg-[var(--admin-bg-secondary)] rounded-[var(--admin-radius-control)] px-2.5 py-1.5">
                        <span className="font-semibold text-[var(--admin-text)]">{isBn ? 'কারণ: ' : 'Reason: '}</span>
                        {log.reason}
                      </p>
                    )}

                    {/* Before -> After Diff */}
                    {diffs.length > 0 && (
                      <div className="rounded-[var(--admin-radius-control)] bg-[var(--admin-bg-secondary)] divide-y divide-[var(--admin-border-subtle)]">
                        {diffs.slice(0, 12).map((d) => (
                          <div
                            key={d.key}
                            className="px-2.5 py-1.5 grid grid-cols-1 sm:grid-cols-[130px_1fr] gap-1 text-[11px]"
                          >
                            <span className="font-medium text-[var(--admin-text-secondary)] truncate">
                              {formatHistoryFieldLabel(d.key)}
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              <span className="opacity-75 line-through decoration-[var(--admin-red)]/70 max-w-full">
                                <ValuePreview fieldKey={d.key} value={d.before} isBn={isBn} />
                              </span>
                              <span className="text-[var(--admin-text-muted)]" aria-hidden="true">→</span>
                              <span className="max-w-full">
                                <ValuePreview fieldKey={d.key} value={d.after} isBn={isBn} />
                              </span>
                            </div>
                          </div>
                        ))}
                        {diffs.length > 12 && (
                          <p className="px-2.5 py-1 text-[10px] text-[var(--admin-text-muted)]">
                            +{diffs.length - 12} {isBn ? 'টি আরও পরিবর্তন' : 'more fields changed'}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Expand full JSON snapshot */}
                    {(log.previous_value || log.new_value) && (
                      <div>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedJson((prev) => ({ ...prev, [log.id]: !prev[log.id] }))
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--admin-text-secondary)] hover:text-[var(--admin-text)] transition-colors"
                        >
                          {jsonOpen ? (
                            <ChevronDown className="h-3 w-3" />
                          ) : (
                            <ChevronRight className="h-3 w-3" />
                          )}
                          <span>{isBn ? 'সম্পূর্ণ JSON স্ন্যাপশট' : 'Full JSON snapshot'}</span>
                        </button>
                        {jsonOpen && (
                          <pre className="mt-2 max-h-48 overflow-auto admin-scroll-area rounded-[var(--admin-radius-control)] border border-[var(--admin-border)] bg-[var(--admin-code-bg)] p-2.5 font-mono text-[10px] text-[var(--admin-code-text)] whitespace-pre-wrap break-all">
                            {JSON.stringify(
                              {
                                previous: log.previous_value,
                                current: log.new_value,
                              },
                              null,
                              2
                            )}
                          </pre>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <AdminConfirmDialog
        open={Boolean(restoreTarget)}
        title={isBn ? 'এই ভার্সনটি রিস্টোর করবেন?' : 'Restore This Revision?'}
        description={
          restoreTarget
            ? isBn
              ? `${new Date(restoreTarget.created_at).toLocaleString('bn-BD')} তারিখের মানগুলো ফিরিয়ে আনা হবে। বর্তমান মানটিও হিস্ট্রিতে নিরাপদ থাকবে।`
              : `This restores the snapshot from ${new Date(restoreTarget.created_at).toLocaleString('en-US')}. Your current state stays preserved in revision history.`
            : ''
        }
        confirmLabel={isBn ? 'হ্যাঁ, রিস্টোর করুন' : 'Restore Version'}
        cancelLabel={isBn ? 'বাতিল' : 'Cancel'}
        danger={false}
        busy={busy}
        onConfirm={() => void handleConfirmRestore()}
        onCancel={() => setRestoreTarget(null)}
      />

      <AdminConfirmDialog
        open={confirmResetDefault}
        title={isBn ? 'মূল ডিফল্ট অবস্থায় ফিরিয়ে আনবেন?' : 'Reset to Factory Default?'}
        description={
          isBn
            ? 'বর্তমান পরিবর্তনগুলো মূল সিগনেচার ডিফল্টে রিসেট হবে, তবে আগের সব ইতিহাস সংরক্ষিত থাকবে এবং চাইলে আবার ফিরিয়ে আনা যাবে।'
            : 'Current values will reset to original BetonHisab factory defaults. Previous values stay in history so you can revert anytime.'
        }
        confirmLabel={isBn ? 'ডিফল্টে রিসেট করুন' : 'Reset to Default'}
        cancelLabel={isBn ? 'বাতিল' : 'Cancel'}
        danger
        busy={busy}
        onConfirm={() => void handleConfirmResetDefault()}
        onCancel={() => setConfirmResetDefault(false)}
      />
    </div>
  );
};
