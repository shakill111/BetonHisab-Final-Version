import React, { useEffect, useId } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, Search, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useOverlayLayer } from '../../context/OverlayHistoryContext';

export type AdminAccent = 'red' | 'green' | 'amber' | 'blue' | 'neutral';

const ICON_ACCENT_STYLES: Record<AdminAccent, string> = {
  red: 'border-[#E5484D] bg-[#E5484D] text-white',
  green: 'border-[#30A46C] bg-[#30A46C] text-white',
  amber: 'border-[#E5A000] bg-[#E5A000] text-[#09090B]',
  blue: 'border-[#3B82F6] bg-[#3B82F6] text-white',
  neutral: 'border-[#3F3F46] bg-[#27272A] text-[#F4F4F5]',
};

export const AdminPageHeader: React.FC<{
  title: string;
  description?: string;
  icon?: React.ReactNode;
  iconAccent?: AdminAccent;
  actions?: React.ReactNode;
}> = ({ title, description, icon, iconAccent = 'red', actions }) => (
  <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-[#232329] pb-4">
    <div className="flex items-start gap-3 min-w-0">
      {icon && (
        <span
          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--admin-radius-control)] border ${ICON_ACCENT_STYLES[iconAccent]}`}
          aria-hidden="true"
        >
          {icon}
        </span>
      )}
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight text-[#F4F4F5]">{title}</h1>
        {description && (
          <p className="mt-1 text-[13px] text-[#A1A1AA] leading-relaxed max-w-2xl">{description}</p>
        )}
      </div>
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
  </div>
);

export const AdminTabs: React.FC<{
  items: { key: string; label: string; count?: number; icon?: React.ReactNode }[];
  activeKey: string;
  onChange: (key: string) => void;
}> = ({ items, activeKey, onChange }) => (
  <div className="border-b border-[#232329] overflow-x-auto admin-scroll-area">
    <div className="flex items-center gap-1 min-w-max">
      {items.map((item) => {
        const active = item.key === activeKey;
        return (
          <button
            key={item.key}
            type="button"
            onClick={() => onChange(item.key)}
            className={`relative inline-flex items-center gap-1.5 px-3 py-2.5 text-[13px] font-medium transition-colors whitespace-nowrap ${
              active ? 'text-[#F4F4F5]' : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
            }`}
          >
            {item.icon && (
              <span
                className={`shrink-0 ${active ? 'text-[#FF4D54]' : 'text-[#D4D4D8]'}`}
                aria-hidden="true"
              >
                {item.icon}
              </span>
            )}
            <span>{item.label}</span>
            {typeof item.count === 'number' && (
              <span
                className={`ml-0.5 rounded px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                  active ? 'bg-[#E5484D] text-white' : 'bg-[#27272A] text-[#E4E4E7]'
                }`}
              >
                {item.count}
              </span>
            )}
            {active && (
              <span className="absolute inset-x-2 bottom-0 h-[2px] rounded-t-full bg-[#E5484D]" />
            )}
          </button>
        );
      })}
    </div>
  </div>
);

export const AdminCard: React.FC<{
  title?: string;
  subtitle?: string;
  icon?: React.ReactNode;
  iconAccent?: AdminAccent;
  right?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}> = ({ title, subtitle, icon, iconAccent = 'neutral', right, children, className = '' }) => (
  <section className={`admin-card p-4 sm:p-5 ${className}`}>
    {(title || right) && (
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="flex items-start gap-2.5 min-w-0">
          {icon && (
            <span
              className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--admin-radius-control)] border ${ICON_ACCENT_STYLES[iconAccent]}`}
              aria-hidden="true"
            >
              {icon}
            </span>
          )}
          <div className="min-w-0">
            {title && <h2 className="text-[14px] font-semibold text-[#F4F4F5] truncate">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-[#71717A] leading-relaxed">{subtitle}</p>}
          </div>
        </div>
        {right && <div className="shrink-0">{right}</div>}
      </div>
    )}
    {children}
  </section>
);

export const AdminStatCard: React.FC<{
  label: string;
  value: string | number;
  hint?: string;
  icon?: React.ReactNode;
  accent?: AdminAccent;
}> = ({ label, value, hint, icon, accent = 'neutral' }) => {
  const dotClass =
    accent === 'red'
      ? 'bg-[#E5484D]'
      : accent === 'green'
        ? 'bg-[#30A46C]'
        : accent === 'amber'
          ? 'bg-[#E5A000]'
          : accent === 'blue'
            ? 'bg-[#5E9EF5]'
            : 'bg-[#52525B]';
  const valueClass =
    accent === 'red'
      ? 'text-[#F27E82]'
      : accent === 'green'
        ? 'text-[#5DC491]'
        : accent === 'amber'
          ? 'text-[#F0B429]'
          : accent === 'blue'
            ? 'text-[#93C5FD]'
            : 'text-[#F4F4F5]';
  return (
    <div className="admin-card p-4 transition-colors hover:border-[#32323B]">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-[#A1A1AA] truncate">{label}</p>
        {icon ? (
          <span
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--admin-radius-control)] border ${ICON_ACCENT_STYLES[accent]}`}
            aria-hidden="true"
          >
            {icon}
          </span>
        ) : (
          <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${dotClass}`} aria-hidden="true" />
        )}
      </div>
      <p className={`mt-2 text-2xl font-semibold tabular-nums tracking-tight ${valueClass}`}>
        {value}
      </p>
      {hint && <p className="mt-1 text-[11px] text-[#A1A1AA] truncate">{hint}</p>}
    </div>
  );
};

export const AdminErrorBanner: React.FC<{
  variant?: 'error' | 'warning' | 'info' | 'success';
  title: string;
  message: string;
  action?: React.ReactNode;
}> = ({ variant = 'warning', title, message, action }) => {
  const styles =
    variant === 'error'
      ? 'border-[#E5484D]/55 bg-[#1B1113] text-[#FCA5A5]'
      : variant === 'success'
        ? 'border-[#30A46C]/55 bg-[#101C16] text-[#86EFAC]'
        : variant === 'info'
          ? 'border-[#3B82F6]/55 bg-[#111726] text-[#93C5FD]'
          : 'border-[#E5A000]/55 bg-[#1C170D] text-[#FDE047]';

  const iconChipStyles =
    variant === 'error'
      ? 'bg-[#E5484D] text-white'
      : variant === 'success'
        ? 'bg-[#30A46C] text-white'
        : variant === 'info'
          ? 'bg-[#3B82F6] text-white'
          : 'bg-[#E5A000] text-[#09090B]';

  const Icon =
    variant === 'error'
      ? AlertCircle
      : variant === 'success'
        ? CheckCircle2
        : variant === 'info'
          ? Info
          : AlertTriangle;

  return (
    <div className={`rounded-[var(--admin-radius-control)] border px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3 ${styles}`}>
      <div className="flex items-start gap-2.5 flex-1 min-w-0">
        <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--admin-radius-control)] ${iconChipStyles}`} aria-hidden="true">
          <Icon className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-[#F4F4F5]">{title}</p>
          <p className="text-xs mt-0.5 leading-relaxed">{message}</p>
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
};

export const AdminEmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div className="rounded-[var(--admin-radius-control)] border border-dashed border-[#3F3F46] bg-[#0F0F12] px-6 py-9 text-center">
    <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-[var(--admin-radius-control)] border border-[#3F3F46] bg-[#27272A] text-[#F4F4F5]">
      {icon}
    </div>
    <h3 className="text-[13px] font-semibold text-[#F4F4F5]">{title}</h3>
    <p className="mt-1 text-xs text-[#A1A1AA] max-w-md mx-auto leading-relaxed">{description}</p>
    {action && <div className="mt-4 flex justify-center">{action}</div>}
  </div>
);

export const AdminLoadingRows: React.FC<{ rows?: number }> = ({ rows = 5 }) => (
  <div className="space-y-2 animate-pulse" aria-hidden="true">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="h-10 rounded-[var(--admin-radius-control)] bg-[#1A1A20]" />
    ))}
  </div>
);

export const AdminToggle: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label?: string;
}> = ({ checked, onChange, disabled = false, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-150 ${
      checked
        ? 'bg-[#E5484D] border-[#E5484D]'
        : 'bg-[#3F3F46] border-[#52525B]'
    } ${disabled ? 'opacity-45 cursor-not-allowed' : ''}`}
  >
    <span
      className={`pointer-events-none inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm transition-transform duration-150 ${
        checked ? 'translate-x-4' : 'translate-x-0.5'
      }`}
    />
  </button>
);

export const AdminConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  requireReason?: boolean;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
}> = ({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  requireReason = false,
  reasonLabel = 'Reason for audit log',
  reasonPlaceholder = 'Enter a brief explanation...',
  danger = true,
  busy = false,
  onConfirm,
  onCancel,
}) => {
  const [reason, setReason] = React.useState('');
  const dialogId = useId();

  useOverlayLayer({
    id: `admin-confirm-dialog-${dialogId}`,
    isOpen: open,
    onDismiss: () => {
      if (!busy) onCancel();
    },
  });

  useEffect(() => {
    if (open) setReason('');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onCancel]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-confirm-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              if (!busy) onCancel();
            }}
            className="absolute inset-0 bg-black/75 backdrop-blur-[2px]"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: 0.14 }}
            className="relative z-10 w-full max-w-md rounded-[var(--admin-radius-card)] border border-[#2C2C35] bg-[#141418] p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <h2 id="admin-confirm-title" className="text-[15px] font-semibold text-[#F4F4F5]">
                {title}
              </h2>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (!busy) onCancel();
                }}
                aria-label="Close"
                className="rounded-[var(--admin-radius-control)] p-1 text-[#A1A1AA] hover:bg-[#1C1C22] hover:text-[#F4F4F5] disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-[13px] text-[#A1A1AA] leading-relaxed">{description}</p>
            {requireReason && (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#A1A1AA]">{reasonLabel}</label>
                <textarea
                  rows={2}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={reasonPlaceholder}
                  className="admin-input resize-none"
                />
              </div>
            )}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#232329]">
              <button
                type="button"
                disabled={busy}
                onClick={onCancel}
                className="admin-secondary-btn px-3.5 py-2 whitespace-nowrap"
              >
                {cancelLabel}
              </button>
              <button
                type="button"
                disabled={busy || (requireReason && !reason.trim())}
                onClick={() => onConfirm(reason.trim())}
                className={`btn-xs rounded-[var(--admin-radius-control)] px-3.5 py-2 text-white transition-colors whitespace-nowrap disabled:opacity-50 ${
                  danger
                    ? 'bg-[#E5484D] hover:bg-[#EE5B60]'
                    : 'bg-[#3B82F6] hover:bg-[#2563EB]'
                }`}
              >
                {confirmLabel}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export const AdminSearchInput: React.FC<{
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  ariaLabel?: string;
  clearLabel?: string;
  className?: string;
}> = ({
  value,
  onChange,
  placeholder,
  ariaLabel,
  clearLabel = 'Clear search',
  className = '',
}) => (
  <div className={`group relative flex items-center ${className}`}>
    <Search
      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#D4D4D8] transition-colors group-focus-within:text-[#FF4D54]"
      aria-hidden="true"
    />
    <input
      type="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={ariaLabel || placeholder}
      className="admin-input h-[38px] pl-10 pr-9 bg-[#141418] border-[#32323B] text-[#F4F4F5] placeholder:text-[#A1A1AA]"
    />
    {value.length > 0 && (
      <button
        type="button"
        onClick={() => onChange('')}
        aria-label={clearLabel}
        className="absolute right-2 top-1/2 -translate-y-1/2 flex h-6 w-6 items-center justify-center rounded bg-[#27272A] text-[#E4E4E7] hover:bg-[#E5484D] hover:text-white transition-colors"
      >
        <X className="h-3 w-3" aria-hidden="true" />
      </button>
    )}
  </div>
);
