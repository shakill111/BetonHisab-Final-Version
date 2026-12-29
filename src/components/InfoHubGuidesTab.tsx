import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  CalendarDays,
  ChevronDown,
  ChevronRight,
  FileText,
  Headphones,
  Megaphone,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  fetchPublishedContentItems,
  fetchPublishedPlatformHolidays,
} from '../services/platformConfigService';
import type { ContentItem, PlatformHoliday } from '../types/admin';
import { formatDateLocalized, formatNumberLocalized } from '../utils/dateHelpers';
import { getContentTypeLabel, splitCmsParagraphs } from '../utils/supportHelpers';

export const InfoHubGuidesTab: React.FC = () => {
  const { language } = useApp();
  const isBn = language === 'bn';

  const [items, setItems] = useState<ContentItem[]>([]);
  const [holidays, setHolidays] = useState<PlatformHoliday[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void Promise.all([
      fetchPublishedContentItems(['notice', 'faq', 'help', 'info_hub', 'guide']),
      fetchPublishedPlatformHolidays(),
    ]).then(([cmsRows, holidayRows]) => {
      if (!active) return;
      setItems(cmsRows);
      setHolidays(holidayRows);
      if (cmsRows[0]) setExpandedId(cmsRows[0].id);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-4">
      {/* Direct Support / Feedback / Bug CTA */}
      <Link
        to="/support"
        className="rounded-card glossy-hero p-4 sm:p-5 flex items-center justify-between gap-3 group"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-chip bg-[#B8FF35] text-[#090D0A]">
            <Headphones className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-white leading-snug">
              {isBn ? 'সাহায্য, মতামত বা বাগ রিপোর্ট?' : 'Need help, feedback, or bug report?'}
            </h2>
            <p className="mt-0.5 text-xs text-white/75 leading-relaxed">
              {isBn
                ? 'সরাসরি সাপোর্ট টিকেট খুলুন ও অ্যাডমিনের উত্তর দেখুন।'
                : 'Open a direct ticket and track replies from our team.'}
            </p>
          </div>
        </div>
        <ChevronRight className="h-5 w-5 text-[#B8FF35] shrink-0 transition-transform group-hover:translate-x-0.5" />
      </Link>

      {/* Published CMS Notices, FAQs & Guides */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-1.5">
            <Megaphone className="h-4 w-4 text-accent-neon" />
            <span>{isBn ? 'নোটিশ, FAQ ও গাইড' : 'Notices, FAQ & Guides'}</span>
          </h3>
          {items.length > 0 && (
            <span className="text-xs font-medium text-[var(--text-muted)] tabular-nums">
              {formatNumberLocalized(items.length, language)}
            </span>
          )}
        </div>

        {loading ? (
          <div className="space-y-2">
            {[1, 2].map((i) => (
              <div key={i} className="h-16 rounded-card bg-[var(--bg-surface-2)] animate-pulse" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-card border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 text-center space-y-2">
            <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-chip bg-[var(--bg-surface-2)] text-accent-neon">
              <FileText className="h-5 w-5" />
            </span>
            <p className="text-xs font-medium text-[var(--text-muted)] leading-relaxed">
              {isBn
                ? 'অ্যাডমিন প্যানেল থেকে নতুন কোনো নোটিশ, FAQ বা গাইড প্রকাশ করা হলে এখানে দেখা যাবে।'
                : 'Published notices, FAQs, and guides from the Admin CMS will appear here.'}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {items.map((item) => {
              const isOpen = expandedId === item.id;
              const title = isBn && item.title_bn ? item.title_bn : item.title_en;
              const body = isBn && item.body_bn ? item.body_bn : item.body_en;
              const paragraphs = splitCmsParagraphs(body);

              return (
                <div key={item.id} className="rounded-card glossy-card overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setExpandedId((prev) => (prev === item.id ? null : item.id))}
                    className="w-full px-4 py-3.5 text-left flex items-start justify-between gap-3 hover:bg-[var(--bg-surface-2)]/60 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="font-bold text-accent-neon">
                          {getContentTypeLabel(item.content_type, isBn)}
                        </span>
                        {item.published_at && (
                          <span className="text-[var(--text-muted)] tabular-nums">
                            {formatDateLocalized(item.published_at.slice(0, 10), language)}
                          </span>
                        )}
                      </div>
                      <h4 className="mt-0.5 text-sm font-bold text-[var(--text-primary)] leading-snug">
                        {title}
                      </h4>
                    </div>
                    <motion.span
                      animate={{ rotate: isOpen ? 180 : 0 }}
                      transition={{ duration: 0.18 }}
                      className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-chip bg-[var(--bg-surface-2)] text-[var(--text-secondary)]"
                    >
                      <ChevronDown className="h-4 w-4" />
                    </motion.span>
                  </button>

                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                        className="overflow-hidden"
                      >
                        <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-4 py-3.5 space-y-2 text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                          {paragraphs.length > 0 ? (
                            paragraphs.map((p, idx) => (
                              <p key={idx} className="whitespace-pre-wrap select-text">
                                {p}
                              </p>
                            ))
                          ) : (
                            <p className="text-[var(--text-muted)]">
                              {isBn ? 'বিস্তারিত তথ্য যোগ করা হয়নি।' : 'No additional details.'}
                            </p>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Official Platform Holidays (read-only reference from Admin RMG Payroll) */}
      {holidays.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-1.5">
              <CalendarDays className="h-4 w-4 text-accent-neon" />
              <span>{isBn ? 'সরকারি ও উৎসব ছুটির তালিকা' : 'Official Holiday Calendar'}</span>
            </h3>
            <span className="text-xs font-medium text-[var(--text-muted)] tabular-nums">
              {formatNumberLocalized(holidays.length, language)}
            </span>
          </div>

          <div className="rounded-card glossy-card divide-y divide-[var(--border-subtle)] overflow-hidden">
            {holidays.map((h) => (
              <div key={h.id} className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[var(--text-primary)] truncate">
                    {isBn && h.name_bn ? h.name_bn : h.name_en}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
                    {formatDateLocalized(h.holiday_date, language)}
                    {h.source_ref ? ` · ${h.source_ref}` : ''}
                  </p>
                </div>
                <span className="shrink-0 rounded-badge glossy-subcard px-2 py-0.5 text-[11px] font-bold text-[var(--text-secondary)]">
                  {h.is_paid ? (isBn ? 'সবেতন' : 'Paid') : isBn ? 'সাধারণ' : 'Unpaid'}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
