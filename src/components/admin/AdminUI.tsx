import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

export const AdminPageHeader: React.FC<{
  title: string;
  description?: string;
  actions?: React.ReactNode;
}> = ({ title, description, actions }) => (
  <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-[#242830] pb-5">
    <div className="min-w-0">
      <h1 className="text-2xl font-bold tracking-tight text-white">{title}</h1>
      {description && (
        <p className="mt-1 text-sm text-[#A7ADB7] leading-relaxed max-w-2xl">{description}</p>
      )}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
  </div>
);

export const AdminCard: React.FC<{
  title?: string;
  subtitle?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}> = ({ title, subtitle, right, children, className = '' }) => (
  <section className={`admin-card p-5 ${className}`}>
    {(title || right) && (
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="min-w-0">
          {title && <h2 className="text-base font-semibold text-white truncate">{title}</h2>}
          {subtitle && <p className="mt-0.5 text-xs text-[#A7ADB7]">{subtitle}</p>}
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
  accent?: 'red' | 'green' | 'amber' | 'neutral';
}> = ({ label, value, hint, accent = 'neutral' }) => {
  const accentClass =
    accent === 'red'
      ? 'text-[#FF303B]'
      : accent === 'green'
        ? 'text-[#22C55E]'
        : accent === 'amber'
          ? 'text-[#F59E0B]'
          : 'text-white';
  return (
    <div className="admin-card p-4 transition-colors hover:border-[#343946]">
      <p className="text-xs font-medium text-[#A7ADB7] truncate">{label}</p>
      <p className={`mt-2 text-2xl font-bold tabular-nums tracking-tight ${accentClass}`}>
        {value}
      </p>
      {hint && <p className="mt-1 text-xs text-[#767D89] truncate">{hint}</p>}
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
      ? 'border-[#EF4444]/35 bg-[#EF4444]/10 text-[#FCA5A5]'
      : variant === 'success'
        ? 'border-[#22C55E]/35 bg-[#22C55E]/10 text-[#86EFAC]'
        : variant === 'info'
          ? 'border-[#3B82F6]/35 bg-[#3B82F6]/10 text-[#93C5FD]'
          : 'border-[#F59E0B]/35 bg-[#F59E0B]/10 text-[#FCD34D]';

  const Icon =
    variant === 'error'
      ? AlertCircle
      : variant === 'success'
        ? CheckCircle2
        : variant === 'info'
          ? Info
          : AlertTriangle;

  return (
    <div className={`rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3 ${styles}`}>
      <div className="flex items-start gap-3 flex-1 min-w-0">
        <Icon className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white">{title}</p>
          <p className="text-xs opacity-90 mt-0.5 leading-relaxed">{message}</p>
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
  <div className="rounded-xl border border-dashed border-[#2A2E37] bg-[#101216]/60 px-6 py-10 text-center">
    <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[#1A1E25] text-[#A7ADB7]">
      {icon}
    </div>
    <h3 className="text-sm font-semibold text-white">{title}</h3>
    <p className="mt-1 text-xs text-[#A7ADB7] max-w-md mx-auto leading-relaxed">{description}</p>
    {action && <div className="mt-4 flex justify-center">{action}</div>}
  </div>
);

export const AdminLoadingRows: React.FC<{ rows?: number }> = ({ rows = 5 }) => (
  <div className="space-y-2.5 animate-pulse" aria-hidden="true">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="h-11 rounded-lg bg-[#1A1E25]" />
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
    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border transition-colors duration-150 ${
      checked
        ? 'bg-[#FF303B] border-[#FF303B]'
        : 'bg-[#1F242D] border-[#2E3440]'
    } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
  >
    <span
      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform duration-150 ${
        checked ? 'translate-x-5' : 'translate-x-0'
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

  React.useEffect(() => {
    if (open) setReason('');
  }, [open]);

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
            onClick={onCancel}
            className="absolute inset-0 bg-black/70 backdrop-blur-xs"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.16 }}
            className="relative z-10 w-full max-w-md rounded-2xl border border-[#2C313B] bg-[#15181D] p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <h2 id="admin-confirm-title" className="text-lg font-bold text-white">
                {title}
              </h2>
              <button
                type="button"
                onClick={onCancel}
                aria-label="Close"
                className="rounded-lg p-1.5 text-[#A7ADB7] hover:bg-[#1F242D] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-sm text-[#A7ADB7] leading-relaxed">{description}</p>
            {requireReason && (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#A7ADB7]">{reasonLabel}</label>
                <textarea
                  rows={2}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={reasonPlaceholder}
                  className="admin-input resize-none"
                />
              </div>
            )}
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={onCancel}
                className="rounded-xl border border-[#2C313B] bg-[#101216] px-4 py-2 text-sm font-semibold text-[#D1D5DB] hover:text-white transition-colors whitespace-nowrap"
              >
                {cancelLabel}
              </button>
              <button
                type="button"
                disabled={busy || (requireReason && !reason.trim())}
                onClick={() => onConfirm(reason.trim())}
                className={`rounded-xl px-4 py-2 text-sm font-bold text-white transition-colors whitespace-nowrap disabled:opacity-50 ${
                  danger
                    ? 'bg-[#FF303B] hover:bg-[#FF1744]'
                    : 'bg-[#2563EB] hover:bg-[#1D4ED8]'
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
