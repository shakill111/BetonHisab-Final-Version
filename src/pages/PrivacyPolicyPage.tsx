import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, FileLock2, FileText, Headphones, Lock, Mail, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LanguageToggle } from '../components/LanguageToggle';
import { ThemeToggle } from '../components/ThemeToggle';
import { useApp } from '../context/AppContext';
import { fetchPublishedContentItems } from '../services/platformConfigService';
import type { ContentItem } from '../types/admin';
import { formatDateLocalized, formatNumberLocalized } from '../utils/dateHelpers';
import { splitCmsParagraphs } from '../utils/supportHelpers';

export const PrivacyPolicyPage: React.FC = () => {
  const { i18n } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, language } = useApp();
  const isBn = i18n.language === 'bn';

  const [publishedPolicy, setPublishedPolicy] = useState<ContentItem | null>(null);
  const [publishedTerms, setPublishedTerms] = useState<ContentItem | null>(null);

  useEffect(() => {
    let active = true;
    void fetchPublishedContentItems(['policy', 'terms']).then((items) => {
      if (!active) return;
      const policy =
        items.find((i) => i.content_type === 'policy' && i.slug === 'privacy-policy') ??
        items.find((i) => i.content_type === 'policy') ??
        null;
      const terms =
        items.find((i) => i.content_type === 'terms' && i.slug === 'terms') ??
        items.find((i) => i.content_type === 'terms') ??
        null;
      setPublishedPolicy(policy);
      setPublishedTerms(terms);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleBack = () => {
    const stateFrom = (location.state as { from?: string } | null)?.from;
    if (window.history.length > 1) {
      navigate(-1);
      return;
    }
    navigate(stateFrom || (user ? '/' : '/login'));
  };

  const policyTitle = publishedPolicy
    ? isBn && publishedPolicy.title_bn
      ? publishedPolicy.title_bn
      : publishedPolicy.title_en
    : isBn
      ? 'গোপনীয়তা নীতি (Privacy Policy)'
      : 'BetonHisab Privacy Policy';

  const policyParagraphs = publishedPolicy
    ? splitCmsParagraphs(isBn && publishedPolicy.body_bn ? publishedPolicy.body_bn : publishedPolicy.body_en)
    : [];

  const termsParagraphs = publishedTerms
    ? splitCmsParagraphs(isBn && publishedTerms.body_bn ? publishedTerms.body_bn : publishedTerms.body_en)
    : [];

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] px-4 py-6 sm:py-10">
      <div className="mx-auto max-w-2xl space-y-5">
        <header className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleBack}
            className="btn-sm inline-flex items-center gap-2 rounded-control border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-[var(--text-primary)] hover:border-[var(--border-strong)] active:scale-[0.98] transition-[transform,opacity,background-color,color,border-color]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{isBn ? 'ফিরে যান' : 'Back to App'}</span>
          </button>
          <div className="flex items-center gap-1.5">
            <ThemeToggle variant="compact" />
            <LanguageToggle />
          </div>
        </header>

        <article className="rounded-card glossy-card p-6 sm:p-8 space-y-6">
          <div className="flex items-start gap-3.5 border-b border-[var(--border-subtle)] pb-5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-chip bg-[#0C0E12] text-[#B8FF35]">
              <FileLock2 className="h-6 w-6" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)] leading-tight">
                {policyTitle}
              </h1>
              <p className="mt-1 text-xs font-medium text-[var(--text-muted)] tabular-nums">
                {publishedPolicy
                  ? isBn
                    ? `ভার্সন ${formatNumberLocalized(publishedPolicy.version, language)} · প্রকাশিত: ${
                        publishedPolicy.published_at
                          ? formatDateLocalized(publishedPolicy.published_at.slice(0, 10), language)
                          : formatDateLocalized(publishedPolicy.updated_at.slice(0, 10), language)
                      }`
                    : `Version ${publishedPolicy.version} · Published: ${
                        publishedPolicy.published_at
                          ? formatDateLocalized(publishedPolicy.published_at.slice(0, 10), language)
                          : formatDateLocalized(publishedPolicy.updated_at.slice(0, 10), language)
                      }`
                  : isBn
                    ? 'সর্বশেষ হালনাগাদ: ডিসেম্বর ২০২৬ · গুগল প্লে ও অ্যাপ স্টোর মানদণ্ড অনুযায়ী'
                    : 'Last Updated: December 2026 · Google Play & App Store Compliance'}
              </p>
            </div>
          </div>

          {policyParagraphs.length > 0 ? (
            <div className="space-y-3 text-sm leading-relaxed text-[var(--text-secondary)]">
              {policyParagraphs.map((paragraph, idx) => (
                <p key={idx} className="whitespace-pre-wrap select-text">
                  {paragraph}
                </p>
              ))}
            </div>
          ) : (
            <>
              <section className="space-y-2">
                <h2 className="flex items-center gap-2 text-sm sm:text-base font-bold tracking-tight text-[var(--text-primary)]">
                  <ShieldCheck className="h-4 w-4 text-accent-neon" aria-hidden="true" />
                  <span>{isBn ? '১. আমরা কী কী তথ্য সংগ্রহ করি' : '1. Information We Collect'}</span>
                </h2>
                <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                  {isBn
                    ? 'BetonHisab শুধুমাত্র আপনার দৈনিক হাজিরা, ওভারটাইম ঘণ্টা, ছুটির আবেদন, বেতন স্লিপ হিসাব এবং প্রোফাইল তথ্য (নাম, শ্রমিক আইডি, কারখানা, গ্রেড ও আইডি কার্ডের ছবি) সংরক্ষণ করে।'
                    : 'BetonHisab stores only the workplace records you enter: full name, worker ID, factory and 2026 minimum wage grade, optional ID card photo, daily attendance and overtime logs, leave requests, and pay slips.'}
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="flex items-center gap-2 text-sm sm:text-base font-bold tracking-tight text-[var(--text-primary)]">
                  <Lock className="h-4 w-4 text-accent-neon" aria-hidden="true" />
                  <span>
                    {isBn ? '২. ডেটা সুরক্ষা ও ব্যক্তিগত মালিকানা' : '2. Data Security & Strict Ownership'}
                  </span>
                </h2>
                <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                  {isBn
                    ? 'আপনার সব তথ্য এনক্রিপ্টেড অবস্থায় থাকে এবং Row-Level Security (RLS) দ্বারা সুরক্ষিত। আপনার অনুমতি ছাড়া কোনো কারখানা, নিয়োগকর্তা বা তৃতীয় পক্ষের সাথে আপনার ব্যক্তিগত তথ্য বা হিসাব বিক্রি বা শেয়ার করা হয় না।'
                    : 'All cloud records are encrypted in transit and protected with strict per-user Row-Level Security (RLS). Your personal profile, attendance records, and wage slips belong exclusively to you and are never sold or shared with employers or third parties.'}
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-sm sm:text-base font-bold tracking-tight text-[var(--text-primary)]">
                  {isBn ? '৩. স্থানীয় নোটিফিকেশন ও অফলাইন মোড' : '3. Local Reminders & Offline Mode'}
                </h2>
                <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                  {isBn
                    ? 'সন্ধ্যা ৬:০০ টার হাজিরা রিমাইন্ডার এবং মাসের ১ তারিখের বেতন সতর্কতা সম্পূর্ণ আপনার ডিভাইসের অনুমতি সাপেক্ষে পরিচালিত হয়। আপনি প্রোফাইল সেটিংস থেকে যেকোনো সময় এটি চালু বা বন্ধ করতে পারেন।'
                    : 'Automated 6:00 PM attendance reminders and 1st-of-month salary alerts run locally based on your explicit toggle preferences in Profile Settings. You can turn push notifications on or off at any time.'}
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-sm sm:text-base font-bold tracking-tight text-[var(--text-primary)]">
                  {isBn ? '৪. তথ্য মুছে ফেলা ও যোগাযোগ' : '4. Data Deletion & Contact'}
                </h2>
                <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                  {isBn
                    ? 'আপনার অ্যাকাউন্ট ও সংরক্ষিত সব ডেটা সম্পূর্ণ মুছে ফেলার অনুরোধ করতে আমাদের সহায়তা ইমেইলে বা সাপোর্ট সেন্টারে যোগাযোগ করতে পারেন।'
                    : 'You may request full account and saved data deletion at any time by contacting our worker privacy desk or Support Center.'}
                </p>
              </section>
            </>
          )}

          <div className="pt-2 flex flex-col sm:flex-row gap-2.5">
            <div className="flex-1 flex items-center gap-2 rounded-card glossy-subcard px-4 py-3 text-sm font-bold text-[var(--text-primary)]">
              <Mail className="h-4 w-4 text-accent-neon shrink-0" aria-hidden="true" />
              <span>support@betonhisab.bd</span>
            </div>
            {user && (
              <Link
                to="/support"
                className="btn-md liquid-neon-btn px-4 inline-flex items-center justify-center gap-2 shrink-0"
              >
                <Headphones className="h-4 w-4" aria-hidden="true" />
                <span>{isBn ? 'সাপোর্ট টিকেট' : 'Support Center'}</span>
              </Link>
            )}
          </div>
        </article>

        {publishedTerms && (
          <article className="rounded-card glossy-card p-6 sm:p-8 space-y-4">
            <div className="flex items-start gap-3 border-b border-[var(--border-subtle)] pb-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control glossy-subcard text-accent-neon">
                <FileText className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">
                  {isBn && publishedTerms.title_bn ? publishedTerms.title_bn : publishedTerms.title_en}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-muted)] tabular-nums">
                  {isBn
                    ? `ভার্সন ${formatNumberLocalized(publishedTerms.version, language)}`
                    : `Version ${publishedTerms.version}`}
                </p>
              </div>
            </div>
            <div className="space-y-3 text-sm leading-relaxed text-[var(--text-secondary)]">
              {termsParagraphs.length > 0 ? (
                termsParagraphs.map((paragraph, idx) => (
                  <p key={idx} className="whitespace-pre-wrap select-text">
                    {paragraph}
                  </p>
                ))
              ) : (
                <p className="text-[var(--text-muted)]">
                  {isBn ? 'কোনো শর্তাবলি যোগ করা হয়নি।' : 'No terms content published yet.'}
                </p>
              )}
            </div>
          </article>
        )}
      </div>
    </div>
  );
};
