import React, { useEffect, useId } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, Search, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useOverlayLayer } from '../../context/OverlayHistoryContext';

export type AdminAccent = 'red' | 'green' | 'amber' | 'blue' | 'neutral';

/**
 * Machined glass-domed icon tiles with subtle specular reflection and hover
 * shimmer sweep. Pure saturated jewel gradients on clean neutral surfaces.
 */
const ICON_ACCENT_STYLES: Record<AdminAccent, string> = {
  red: 'admin-icon-gloss bg-gradient-to-b from-[#FF3B57] to-[#D91632] text-white',
  green:
    'admin-icon-gloss bg-gradient-to-b from-[#10B981] to-[#047857] text-white dark:from-[#34D399] dark:to-[#059669] dark:text-[#07080A]',
  amber: 'admin-icon-gloss bg-gradient-to-b from-[#FBBF24] to-[#D97706] text-[#07080A]',
  blue:
    'admin-icon-gloss bg-gradient-to-b from-[#38BDF8] to-[#0284C7] text-white dark:from-[#7DD3FC] dark:to-[#0EA5E9] dark:text-[#07080A]',
  neutral:
    'admin-icon-gloss bg-gradient-to-b from-[#2B3240] to-[#11141B] text-white dark:from-[#323A4A] dark:to-[#1B202A] dark:text-[#F4F6FA]',
};

export const AdminPageHeader: React.FC<{
  title: string;
  description?: string;
  icon?: React.ReactNode;
  iconAccent?: AdminAccent;
  actions?: React.ReactNode;
}> = ({ title, description, icon, iconAccent = 'red', actions }) => (
  <header className="flex flex-col gap-3.5 sm:flex-row sm:items-end sm:justify-between border-b border-[var(--admin-border)] pb-4 relative">
    <div className="flex items-start gap-3.5 min-w-0">
      {icon && (
        <span
          className={`mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] [&_svg]:stroke-[2.2] [&_svg]:relative [&_svg]:z-10 ${ICON_ACCENT_STYLES[iconAccent]}`}
          aria-hidden="true"
        >
          {icon}
        </span>
      )}
      <div className="min-w-0">
        <h1 className="text-[22px] sm:text-[25px] font-bold tracking-[-0.026em] leading-tight text-[var(--admin-text)] text-balance">
          {title}
        </h1>
        {description && (
          <p className="mt-1 text-[13px] font-medium text-[var(--admin-text-secondary)] leading-relaxed max-w-2xl">
            {description}
          </p>
        )}
      </div>
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
  </header>
);

export const AdminTabs: React.FC<{
  items: { key: string; label: string; count?: number; icon?: React.ReactNode }[];
  activeKey: string;
  onChange: (key: string) => void;
}> = ({ items, activeKey, onChange }) => {
  const layoutGroupId = useId();
  return (
    <div className="border-b border-[var(--admin-border)] overflow-x-auto admin-scroll-area">
      <div className="flex items-center gap-1 min-w-max pb-[1px]">
        {items.map((item) => {
          const active = item.key === activeKey;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onChange(item.key)}
              className={`admin-press relative inline-flex items-center gap-2 rounded-t-[var(--admin-radius-control)] px-3.5 py-2.5 text-[13px] font-semibold tracking-[-0.008em] whitespace-nowrap cursor-pointer ${
                active
                  ? 'text-[var(--admin-text)]'
                  : 'text-[var(--admin-text-muted)] hover:text-[var(--admin-text)] hover:bg-[var(--admin-card-hover)]'
              }`}
            >
              {item.icon && (
                <span
                  className={`shrink-0 [&_svg]:stroke-[2.15] transition-colors ${
                    active ? 'text-[var(--admin-red)]' : 'text-[var(--admin-text-muted)]'
                  }`}
                  aria-hidden="true"
                >
                  {item.icon}
                </span>
              )}
              <span>{item.label}</span>
              {typeof item.count === 'number' && (
                <span
                  className={`ml-0.5 rounded-badge px-1.5 py-0.5 text-[10px] font-bold tabular-nums leading-none ${
                    active
                      ? 'admin-shimmer-badge bg-gradient-to-b from-[#FF3B57] to-[#D91632] text-white'
                      : 'bg-[var(--admin-surface-muted)] text-[var(--admin-text-secondary)] border border-[var(--admin-border)]'
                  }`}
                >
                  {item.count}
                </span>
              )}
              {active && (
                <motion.span
                  layoutId={`admin-tab-indicator-${layoutGroupId}`}
                  transition={{ type: 'spring', stiffness: 560, damping: 42, mass: 0.7 }}
                  className="absolute inset-x-1.5 bottom-[-1px] h-[2.5px] rounded-t-full bg-[var(--admin-red)] shadow-[0_-1px_8px_rgba(255,46,76,0.45)]"
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export const AdminCard: React.FC<{
  title?: string;
  subtitle?: string;
  icon?: React.ReactNode;
  iconAccent?: AdminAccent;
  right?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}> = ({ title, subtitle, icon, iconAccent = 'red', right, children, className = '' }) => (
  <section className={`admin-card p-4 sm:p-5 ${className}`}>
    {(title || right) && (
      <div className="flex items-start justify-between gap-3 mb-4 pb-3 border-b border-[var(--admin-border-subtle)]">
        <div className="flex items-start gap-2.5 min-w-0">
          {icon && (
            <span
              className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] [&_svg]:stroke-[2.2] [&_svg]:relative [&_svg]:z-10 ${ICON_ACCENT_STYLES[iconAccent]}`}
              aria-hidden="true"
            >
              {icon}
            </span>
          )}
          <div className="min-w-0">
            {title && (
              <h2 className="text-[14px] font-bold tracking-[-0.012em] text-[var(--admin-text)] truncate">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="mt-0.5 text-xs font-medium text-[var(--admin-text-muted)] leading-relaxed">
                {subtitle}
              </p>
            )}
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
  const valueClass =
    accent === 'red'
      ? 'text-[var(--admin-red)]'
      : accent === 'green'
        ? 'text-[var(--admin-success)]'
        : accent === 'amber'
          ? 'text-[var(--admin-warning)]'
          : accent === 'blue'
            ? 'text-[var(--admin-info)]'
            : 'text-[var(--admin-text)]';
  const dotClass =
    accent === 'red'
      ? 'bg-[var(--admin-red)]'
      : accent === 'green'
        ? 'bg-[var(--admin-success)]'
        : accent === 'amber'
          ? 'bg-[var(--admin-warning)]'
          : accent === 'blue'
            ? 'bg-[var(--admin-info)]'
            : 'bg-[var(--admin-text-muted)]';

  return (
    <div className="admin-kpi-card p-4 h-full flex flex-col justify-between group">
      <div className="flex items-start justify-between gap-2.5">
        <p className="text-[12px] font-semibold text-[var(--admin-text-secondary)] leading-snug tracking-[-0.005em]">
          {label}
        </p>
        {icon && (
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] [&_svg]:stroke-[2.2] [&_svg]:relative [&_svg]:z-10 group-hover:scale-[1.06] ${ICON_ACCENT_STYLES[accent]}`}
            aria-hidden="true"
          >
            {icon}
          </span>
        )}
      </div>
      <div className="mt-3.5">
        <p
          className={`font-mono text-[27px] font-bold leading-none tabular-nums tracking-[-0.035em] ${valueClass}`}
        >
          {value}
        </p>
        {hint && (
          <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--admin-text-muted)] leading-snug">
            <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${dotClass}`} aria-hidden="true" />
            <span>{hint}</span>
          </p>
        )}
      </div>
    </div>
  );
};

export const AdminErrorBanner: React.FC<{
  variant?: 'error' | 'warning' | 'info' | 'success';
  title: string;
  message: string;
  action?: React.ReactNode;
}> = ({ variant = 'warning', title, message, action }) => {
  const borderClass =
    variant === 'error'
      ? 'border-[#E11D38]/70 dark:border-[#FF2E4C]/70 bg-[var(--admin-banner-error-bg)]'
      : variant === 'success'
        ? 'border-[#059669]/70 dark:border-[#10B981]/70 bg-[var(--admin-banner-success-bg)]'
        : variant === 'info'
          ? 'border-[#0284C7]/70 dark:border-[#38BDF8]/70 bg-[var(--admin-banner-info-bg)]'
          : 'border-[#D97706]/70 dark:border-[#F59E0B]/70 bg-[var(--admin-banner-warn-bg)]';

  const iconTileClass =
    variant === 'error'
      ? ICON_ACCENT_STYLES.red
      : variant === 'success'
        ? ICON_ACCENT_STYLES.green
        : variant === 'info'
          ? ICON_ACCENT_STYLES.blue
          : ICON_ACCENT_STYLES.amber;

  const Icon =
    variant === 'error'
      ? AlertCircle
      : variant === 'success'
        ? CheckCircle2
        : variant === 'info'
          ? Info
          : AlertTriangle;

  return (
    <div
      className={`admin-card rounded-[var(--admin-radius-control)] border px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3 ${borderClass}`}
    >
      <div className="flex items-start gap-3 flex-1 min-w-0">
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] mt-0.5 [&_svg]:relative [&_svg]:z-10 ${iconTileClass}`}
          aria-hidden="true"
        >
          <Icon className="h-4 w-4 stroke-[2.25]" />
        </span>
        <div className="min-w-0">
          <p className="text-[13px] font-bold text-[var(--admin-text)] leading-snug">{title}</p>
          <p className="text-xs font-medium text-[var(--admin-text-secondary)] mt-0.5 leading-relaxed">
            {message}
          </p>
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
  <div className="admin-card rounded-[var(--admin-radius-control)] border border-dashed border-[var(--admin-border-strong)] bg-[var(--admin-bg-secondary)] px-6 py-10 text-center">
    <div
      className={`mx-auto mb-3.5 flex h-11 w-11 items-center justify-center rounded-[12px] [&_svg]:stroke-[2.15] [&_svg]:relative [&_svg]:z-10 ${ICON_ACCENT_STYLES.neutral}`}
    >
      {icon}
    </div>
    <h3 className="text-[14px] font-bold text-[var(--admin-text)] tracking-[-0.01em]">{title}</h3>
    <p className="mt-1 text-xs font-medium text-[var(--admin-text-secondary)] max-w-md mx-auto leading-relaxed">
      {description}
    </p>
    {action && <div className="mt-4 flex justify-center">{action}</div>}
  </div>
);

export const AdminLoadingRows: React.FC<{ rows?: number }> = ({ rows = 5 }) => (
  <div className="space-y-2.5 animate-pulse" aria-hidden="true">
    {Array.from({ length: rows }).map((_, i) => (
      <div
        key={i}
        className="h-10 rounded-[var(--admin-radius-control)] bg-[var(--admin-surface-muted)]"
      />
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
    onClick={() => {
      if (!disabled) onChange(!checked);
    }}
    className={`relative inline-flex h-[24px] w-[44px] shrink-0 cursor-pointer select-none touch-manipulation [-webkit-tap-highlight-color:transparent] items-center rounded-full border transition-[background-color,border-color,transform] duration-[100ms] ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.94] shadow-[inset_0_1px_2px_rgba(0,0,0,0.18)] ${
      checked
        ? 'bg-gradient-to-b from-[#FF3B57] to-[#D91632] border-white/20 shadow-[inset_0_1px_2px_rgba(0,0,0,0.16),0_2px_10px_-2px_rgba(225,29,56,0.45)]'
        : 'bg-[var(--admin-surface-muted)] border-[var(--admin-border-strong)]'
    } ${disabled ? 'opacity-45 cursor-not-allowed' : ''}`}
  >
    <span
      className={`pointer-events-none inline-block h-[18px] w-[18px] rounded-full bg-gradient-to-b from-white to-[#EDF0F5] shadow-[0_1px_3px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,1)] transition-transform duration-[110ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
        checked ? '[transform:translate3d(22px,0,0)]' : '[transform:translate3d(2px,0,0)]'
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
            transition={{ duration: 0.14 }}
            onClick={() => {
              if (!busy) onCancel();
            }}
            className="absolute inset-0 bg-black/45 dark:bg-black/72 backdrop-blur-[6px]"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: 'spring', stiffness: 480, damping: 34, mass: 0.75 }}
            className="admin-glass-panel relative z-10 w-full max-w-md rounded-[16px] p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] [&_svg]:relative [&_svg]:z-10 ${
                    danger ? ICON_ACCENT_STYLES.red : ICON_ACCENT_STYLES.blue
                  }`}
                  aria-hidden="true"
                >
                  {danger ? (
                    <AlertTriangle className="h-4.5 w-4.5 stroke-[2.25]" />
                  ) : (
                    <Info className="h-4.5 w-4.5 stroke-[2.25]" />
                  )}
                </span>
                <h2
                  id="admin-confirm-title"
                  className="text-[15px] font-bold tracking-[-0.015em] text-[var(--admin-text)]"
                >
                  {title}
                </h2>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (!busy) onCancel();
                }}
                aria-label="Close"
                className="admin-press rounded-[var(--admin-radius-control)] border border-[var(--admin-border-strong)] bg-[var(--admin-card)] p-1.5 text-[var(--admin-text-secondary)] hover:bg-[var(--admin-card-hover)] hover:text-[var(--admin-text)] disabled:opacity-50 cursor-pointer"
              >
                <X className="h-3.5 w-3.5 stroke-[2.4]" />
              </button>
            </div>
            <p className="text-[13px] font-medium text-[var(--admin-text-secondary)] leading-relaxed">
              {description}
            </p>
            {requireReason && (
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[var(--admin-text)]">
                  {reasonLabel}
                </label>
                <textarea
                  rows={2}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={reasonPlaceholder}
                  className="admin-input resize-none"
                />
              </div>
            )}
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--admin-border)]">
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
                className={`btn-xs admin-press admin-shimmer-badge rounded-[var(--admin-radius-control)] px-4 py-2 font-semibold whitespace-nowrap disabled:opacity-45 cursor-pointer ${
                  danger
                    ? 'bg-gradient-to-b from-[#FF3B57] to-[#D91632] text-white border border-white/20'
                    : 'bg-gradient-to-b from-[#38BDF8] to-[#0284C7] text-white dark:text-[#07080A] border border-white/20'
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
      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 stroke-[2.15] text-[var(--admin-text-muted)] transition-colors group-focus-within:text-[var(--admin-red)]"
      aria-hidden="true"
    />
    <input
      type="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={ariaLabel || placeholder}
      className="admin-input h-[40px] pl-10 pr-9"
    />
    {value.length > 0 && (
      <button
        type="button"
        onClick={() => onChange('')}
        aria-label={clearLabel}
        className="admin-press absolute right-2 top-1/2 -translate-y-1/2 flex h-6 w-6 items-center justify-center rounded-md bg-[var(--admin-surface-muted)] text-[var(--admin-text-secondary)] hover:bg-[var(--admin-red)] hover:text-white cursor-pointer"
      >
        <X className="h-3 w-3 stroke-[2.5]" aria-hidden="true" />
      </button>
    )}
  </div>
);
