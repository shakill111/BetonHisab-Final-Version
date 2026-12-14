import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { useOverlayLayer } from '../context/OverlayHistoryContext';

export interface ModernSelectOption {
  value: string;
  label: string;
  subtitle?: string;
  hint?: string;
  badge?: string;
}

interface ModernSelectProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: ModernSelectOption[];
  placeholder?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyText?: string;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
  showSelectedCheck?: boolean;
}

interface DropdownRect {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  openUpward: boolean;
}

export const ModernSelect: React.FC<ModernSelectProps> = ({
  id,
  value,
  onChange,
  options,
  placeholder = 'Select...',
  searchable = false,
  searchPlaceholder = 'Search...',
  emptyText = 'No options',
  ariaLabel,
  disabled = false,
  className = '',
  showSelectedCheck = false,
}) => {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [rect, setRect] = useState<DropdownRect | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const generatedId = useId();
  const listboxId = `${id ?? generatedId}-listbox`;

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.subtitle && opt.subtitle.toLowerCase().includes(q)) ||
        (opt.hint && opt.hint.toLowerCase().includes(q)) ||
        (opt.badge && opt.badge.toLowerCase().includes(q))
    );
  }, [options, searchQuery]);

  const measurePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const margin = 12;
    const gap = 6;
    const spaceBelow = viewportH - box.bottom - margin;
    const spaceAbove = box.top - margin;
    const openUpward = spaceBelow < 220 && spaceAbove > spaceBelow;
    const availableSpace = openUpward ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(160, Math.min(300, availableSpace - gap));
    const width = Math.min(Math.max(box.width, 280), viewportW - margin * 2);
    const left = Math.max(margin, Math.min(box.left, viewportW - width - margin));

    setRect({
      top: openUpward ? box.top - gap : box.bottom + gap,
      left,
      width,
      maxHeight,
      openUpward,
    });
  };

  useOverlayLayer({
    id: `select:${listboxId}`,
    isOpen: open,
    onDismiss: () => setOpen(false),
    onRestore: () => {
      measurePosition();
      setOpen(true);
    },
  });

  useEffect(() => {
    if (!open) {
      setSearchQuery('');
      return;
    }

    measurePosition();

    const handleReposition = () => measurePosition();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    window.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('pointerdown', handlePointerDown);

    if (searchable) {
      window.setTimeout(() => searchInputRef.current?.focus(), 30);
    }

    return () => {
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [open, searchable]);

  const handleToggle = () => {
    if (disabled) return;
    if (!open) {
      measurePosition();
    }
    setOpen((prev) => !prev);
  };

  const handleSelect = (optValue: string) => {
    onChange(optValue);
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-label={ariaLabel}
        onClick={handleToggle}
        className={`app-input flex items-center justify-between gap-2 text-left cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
          open
            ? 'border-[#75E900] dark:border-[#B8FF35] bg-[var(--bg-surface)] ring-3 ring-[#B8FF35]/20'
            : ''
        } ${className}`}
      >
        <span className="min-w-0 flex-1 truncate font-semibold text-[var(--text-primary)]">
          {selectedOption ? (
            selectedOption.label
          ) : (
            <span className="text-[var(--text-muted)] font-normal">{placeholder}</span>
          )}
        </span>
        <span className="flex items-center gap-1.5 shrink-0">
          {showSelectedCheck && Boolean(value) && (
            <span
              className="flex h-4 w-4 items-center justify-center rounded-full bg-[#75E900] dark:bg-[#B8FF35] text-[#090D0A]"
              aria-hidden="true"
            >
              <Check className="h-2.5 w-2.5 stroke-[3]" />
            </span>
          )}
          <ChevronDown
            className={`h-4 w-4 text-[var(--text-muted)] transition-transform duration-150 ${
              open ? 'rotate-180 text-accent-neon' : ''
            }`}
            aria-hidden="true"
          />
        </span>
      </button>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && rect && (
              <motion.div
                ref={menuRef}
                id={listboxId}
                role="listbox"
                data-floating-overlay="true"
                aria-label={ariaLabel ?? placeholder}
                initial={{ opacity: 0, y: rect.openUpward ? 6 : -6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: rect.openUpward ? 6 : -6, scale: 0.98 }}
                transition={{ duration: 0.12, ease: [0.16, 1, 0.3, 1] }}
                style={{
                  position: 'fixed',
                  left: rect.left,
                  width: rect.width,
                  ...(rect.openUpward
                    ? { bottom: window.innerHeight - rect.top }
                    : { top: rect.top }),
                  zIndex: 140,
                }}
                className="rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-[0_22px_50px_-14px_rgba(0,0,0,0.58)] overflow-hidden"
              >
                {searchable && (
                  <div className="p-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-2)]">
                    <div className="relative">
                      <Search
                        className="w-3.5 h-3.5 text-accent-neon absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        ref={searchInputRef}
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={searchPlaceholder}
                        className="w-full min-h-[38px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-8 pr-3 text-xs font-medium text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#75E900] dark:focus:border-[#B8FF35]"
                      />
                    </div>
                  </div>
                )}

                <div
                  style={{ maxHeight: rect.maxHeight }}
                  className="overflow-y-auto p-1.5 space-y-1"
                >
                  {filteredOptions.length === 0 ? (
                    <p className="px-3 py-4 text-center text-xs font-medium text-[var(--text-muted)]">
                      {emptyText}
                    </p>
                  ) : (
                    filteredOptions.map((opt) => {
                      const isSelected = opt.value === value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onClick={() => handleSelect(opt.value)}
                          className={`w-full min-h-[44px] rounded-xl px-3 py-2 text-left flex items-center justify-between gap-2.5 transition-colors ${
                            isSelected
                              ? 'bg-[#75E900]/16 dark:bg-[#B8FF35]/16 border border-[#75E900]/45 dark:border-[#B8FF35]/40 text-[var(--text-primary)]'
                              : 'border border-transparent hover:bg-[var(--bg-surface-2)] text-[var(--text-primary)]'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-[13px] font-bold leading-snug">{opt.label}</span>
                              {opt.badge && (
                                <span className="rounded-md bg-[#090D0A] border border-[#B8FF35]/30 dark:bg-[var(--bg-surface-2)] dark:border-[var(--border-subtle)] px-1.5 py-0.5 text-[10px] font-extrabold text-[#B8FF35] shrink-0 tabular-nums">
                                  {opt.badge}
                                </span>
                              )}
                            </div>
                            {(opt.subtitle ?? opt.hint) && (
                              <p className="text-[11px] font-medium text-[var(--text-muted)] leading-snug mt-0.5 tabular-nums">
                                {opt.subtitle ?? opt.hint}
                              </p>
                            )}
                          </div>

                          {isSelected && (
                            <span
                              className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#75E900] dark:bg-[#B8FF35] text-[#090D0A]"
                              aria-hidden="true"
                            >
                              <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                            </span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
};
