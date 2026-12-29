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
    return { label: isBn ? 'ডিফল্ট রিসেট' : 'Reset Default', className: 'bg-[#E5A000] text-[#09090B]' };
  }
  if (lower.includes('restored')) {
    return { label: isBn ? 'রিস্টোর' : 'Restored', className: 'bg-[#3B82F6] text-white' };
  }
  if (lower.includes('deleted')) {
    return { label: isBn ? 'মুছে ফেলা' : 'Deleted', className: 'bg-[#E5484D] text-white' };
  }
  if (lower.includes('created') || lower.includes('sent')) {
    return { label: isBn ? 'তৈরি' : 'Created', className: 'bg-[#30A46C] text-white' };
  }
  if (lower.includes('toggled')) {
    return { label: isBn ? 'টগল' : 'Toggled', className: 'bg-[#3B82F6] text-white' };
  }
  return { label: isBn ? 'আপডেট' : 'Updated', className: 'bg-[#30A46C] text-white' };
}

const ValuePreview: React.FC<{ fieldKey: string; value: unknown; isBn: boolean }> = ({
  fieldKey,
  value,
  isBn,
}) => {
  if (value === undefined) {
    return <span className="italic text-[#71717A]">{isBn ? 'অনুপস্থিত' : '—'}</span>;
  }
  if (value === null || value === '') {
    return <span className="italic text-[#71717A]">{isBn ? 'খালি' : 'empty'}</span>;
  }
  if (typeof value === 'boolean') {
    return (
      <span
        className={`inline-flex items-center rounded-badge px-1.5 py-0.5 text-[10px] font-semibold ${
          value ? 'bg-[#30A46C] text-white' : 'bg-[#3F3F46] text-[#E4E4E7]'
        }`}
      >
        {value ? (isBn ? 'চালু (ON)' : 'ON') : (isBn ? 'বন্ধ (OFF)' : 'OFF')}
      </span>
    );
  }
  if (isHexColorValue(value)) {
    return (
      <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#F4F4F5]">
        <span
          className="h-3.5 w-3.5 rounded-sm border border-white/25 shrink-0"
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
            className="h-5 w-5 rounded-sm border border-[#32323B] bg-[#0F0F12] object-contain shrink-0"
          />
        )}
        <span className="font-mono text-[11px] text-[#D4D4D8] truncate">{value}</span>
      </span>
    );
  }
  if (typeof value === 'object') {
    return (
      <span className="font-mono text-[11px] text-[#D4D4D8] break-all">
        {JSON.stringify(value)}
      </span>
    );
  }
  return <span className="text-[11px] text-[#F4F4F5] break-words">{String(value)}</span>;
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
        className="absolute inset-0 bg-black/75 backdrop-blur-[2px]"
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative z-10 flex h-full w-full max-w-xl flex-col border-l border-[#232329] bg-[#0F0F12]"
      >
        {/* Header */}
        <div className="shrink-0 border-b border-[#232329] px-5 py-4 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span
              className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--admin-radius-control)] bg-[#3B82F6] text-white"
              aria-hidden="true"
            >
              <History className="h-4.5 w-4.5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[#F4F4F5] truncate">{title}</h2>
              <p className="text-xs text-[#A1A1AA] mt-0.5 leading-relaxed">
                {subtitle ||
                  (isBn
                    ? 'প্রতিটি পরিবর্তনের তারিখ, সময়, পরিবর্তনকারী ও আগের মান সংরক্ষিত আছে।'
                    : 'Immutable revision timeline with exact timestamps, authors, and one-click restore.')}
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
              className="rounded-[var(--admin-radius-control)] border border-[#3F3F46] bg-[#27272A] p-2 text-white hover:bg-[#3F3F46] transition-colors disabled:opacity-50"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Factory Default Banner */}
        {factoryDefault && canRestore && onResetDefault && (
          <div className="shrink-0 border-b border-[#232329] bg-[#141418] px-5 py-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#F4F4F5]">
                {isBn ? 'মূল সিগনেচার ডিফল্ট' : 'Original Factory Default'}
              </p>
              <p className="text-[11px] text-[#A1A1AA] mt-0.5 truncate">
                {factoryDefaultLabel ||
                  (isBn
                    ? 'যেকোনো সময় অ্যাপের মূল ডিফল্ট মান ফিরিয়ে আনুন (হিস্ট্রিতে সেভ থাকবে)।'
                    : 'Restore original app defaults at any time (logged as a new revision).')}
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmResetDefault(true)}
              className="btn-xs inline-flex items-center gap-1.5 rounded-[var(--admin-radius-control)] bg-[#E5A000] px-3 py-1.5 font-semibold text-[#09090B] hover:bg-[#F0B429] transition-colors shrink-0 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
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
                    className="rounded-[var(--admin-radius-card)] border border-[#232329] bg-[#141418] p-3.5 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span className={`inline-flex items-center rounded-badge px-2 py-0.5 text-[10px] font-semibold ${badge.className}`}>
                          {badge.label}
                        </span>
                        {index === 0 && (
                          <span className="inline-flex items-center rounded-badge bg-[#27272A] border border-[#3F3F46] px-1.5 py-0.5 text-[10px] font-semibold text-[#F4F4F5]">
                            {isBn ? 'সর্বশেষ' : 'Latest'}
                          </span>
                        )}
                        <span className="font-mono text-[11px] text-[#A1A1AA] truncate max-w-[160px]">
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

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#A1A1AA] tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3 text-[#D4D4D8]" aria-hidden="true" />
                        {dateObj.toLocaleString(isBn ? 'bn-BD' : 'en-US')}
                      </span>
                      <span className="inline-flex items-center gap-1 truncate max-w-[240px]">
                        <User className="h-3 w-3 text-[#D4D4D8]" aria-hidden="true" />
                        {log.admin_email || 'admin'} ({log.admin_role || 'admin'})
                      </span>
                    </div>

                    {log.reason && (
                      <p className="text-[11px] text-[#D4D4D8] bg-[#0F0F12] border border-[#232329] rounded-[var(--admin-radius-control)] px-2.5 py-1.5">
                        <span className="font-semibold text-[#A1A1AA]">{isBn ? 'কারণ: ' : 'Reason: '}</span>
                        {log.reason}
                      </p>
                    )}

                    {/* Before -> After Diff */}
                    {diffs.length > 0 && (
                      <div className="rounded-[var(--admin-radius-control)] border border-[#232329] bg-[#0F0F12] divide-y divide-[#1D1D22]">
                        {diffs.slice(0, 12).map((d) => (
                          <div
                            key={d.key}
                            className="px-2.5 py-1.5 grid grid-cols-1 sm:grid-cols-[130px_1fr] gap-1 text-[11px]"
                          >
                            <span className="font-medium text-[#A1A1AA] truncate">
                              {formatHistoryFieldLabel(d.key)}
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              <span className="opacity-75 line-through decoration-[#E5484D]/70 max-w-full">
                                <ValuePreview fieldKey={d.key} value={d.before} isBn={isBn} />
                              </span>
                              <span className="text-[#71717A]" aria-hidden="true">→</span>
                              <span className="max-w-full">
                                <ValuePreview fieldKey={d.key} value={d.after} isBn={isBn} />
                              </span>
                            </div>
                          </div>
                        ))}
                        {diffs.length > 12 && (
                          <p className="px-2.5 py-1 text-[10px] text-[#A1A1AA]">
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
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#A1A1AA] hover:text-white transition-colors"
                        >
                          {jsonOpen ? (
                            <ChevronDown className="h-3 w-3" />
                          ) : (
                            <ChevronRight className="h-3 w-3" />
                          )}
                          <span>{isBn ? 'সম্পূর্ণ JSON স্ন্যাপশট' : 'Full JSON snapshot'}</span>
                        </button>
                        {jsonOpen && (
                          <pre className="mt-2 max-h-48 overflow-auto admin-scroll-area rounded-[var(--admin-radius-control)] border border-[#232329] bg-[#0A0A0D] p-2.5 font-mono text-[10px] text-[#D4D4D8] whitespace-pre-wrap break-all">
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
