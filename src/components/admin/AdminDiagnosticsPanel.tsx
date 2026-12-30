import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Info,
  Layers,
  Palette,
  ShieldCheck,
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
import { useAdminAuth } from '../../context/AdminAuthContext';
import { runFullAdminDiagnostics } from '../../services/adminDiagnosticsService';
import {
  BETONHISAB_SYSTEM_SPEC,
  formatDiagnosticsReportText,
  generateFindingFixPrompt,
  generateFullAuditFixPrompt,
  generateProjectContextPrompt,
  type AdminDiagnosticFinding,
  type AdminDiagnosticsReport,
  type DiagnosticDomain,
  type DiagnosticSeverity,
  type SectionHealthStatus,
} from '../../utils/adminDiagnostics';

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

interface AdminDiagnosticsPanelProps {
  externalRefreshKey?: number;
  onLoadingChange?: (loading: boolean) => void;
}

type AuditViewMode = 'findings' | 'sections' | 'spec';

const DOMAIN_LABELS: Record<DiagnosticDomain, { bn: string; en: string }> = {
  overview: { bn: 'সংক্ষিপ্তসার', en: 'Overview' },
  database: { bn: 'ডাটাবেস ও SQL', en: 'Database & SQL' },
  settings: { bn: 'অ্যাপ সেটিংস', en: 'App Settings' },
  support: { bn: 'সাপোর্ট ও SLA', en: 'Support & SLA' },
  users: { bn: 'ইউজার ও ডিলিট কিউ', en: 'Users & Deletions' },
  payroll: { bn: 'মজুরি ও ছুটি', en: 'Payroll & Holidays' },
  content: { bn: 'বিজ্ঞাপন ও কন্টেন্ট', en: 'Ads & Content' },
  security: { bn: 'নিরাপত্তা ও লগ', en: 'Security & Logs' },
};

export const AdminDiagnosticsPanel: React.FC<AdminDiagnosticsPanelProps> = ({
  externalRefreshKey = 0,
  onLoadingChange,
}) => {
  const { i18n } = useTranslation();
  const isBn = i18n.language === 'bn';
  const navigate = useNavigate();
  const { can } = useAdminAuth();

  const [report, setReport] = useState<AdminDiagnosticsReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<AuditViewMode>('findings');
  const [promptLang, setPromptLang] = useState<'en' | 'bn'>(isBn ? 'en' : 'en');
  const [expandedPromptId, setExpandedPromptId] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [severityFilter, setSeverityFilter] = useState<'all' | DiagnosticSeverity>('all');
  const [domainFilter, setDomainFilter] = useState<'all' | DiagnosticDomain>('all');
  const [sectionStatusFilter, setSectionStatusFilter] = useState<'all' | SectionHealthStatus>('all');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const inFlightRef = useRef(false);
  const copiedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    };
  }, []);

  const flashCopied = (key: string) => {
    setCopiedKey(key);
    if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1800);
  };

  const runScan = useCallback(
    async (options?: { silent?: boolean }) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      const silent = Boolean(options?.silent);
      if (!silent) {
        setLoading(true);
        onLoadingChange?.(true);
      }
      try {
        const nextReport = await runFullAdminDiagnostics(can);
        setReport(nextReport);
      } finally {
        inFlightRef.current = false;
        if (!silent) {
          setLoading(false);
          onLoadingChange?.(false);
        }
      }
    },
    [can, onLoadingChange]
  );

  useEffect(() => {
    void runScan();
  }, [runScan, externalRefreshKey]);

  useEffect(() => {
    const handleReturn = () => {
      if (document.visibilityState === 'visible') {
        void runScan({ silent: true });
      }
    };
    window.addEventListener('focus', handleReturn);
    document.addEventListener('visibilitychange', handleReturn);
    return () => {
      window.removeEventListener('focus', handleReturn);
      document.removeEventListener('visibilitychange', handleReturn);
    };
  }, [runScan]);

  const handleCopyReport = async () => {
    if (!report) return;
    const ok = await copyTextSafe(formatDiagnosticsReportText(report, isBn));
    if (ok) {
      flashCopied('report');
      toast.success(isBn ? 'অডিট রিপোর্ট কপি হয়েছে।' : 'Diagnostics report copied.');
    } else {
      toast.error(isBn ? 'ক্লিপবোর্ডে কপি করা যায়নি।' : 'Copy failed.');
    }
  };

  const handleCopyFullPrompt = async () => {
    if (!report) return;
    const ok = await copyTextSafe(generateFullAuditFixPrompt(report, promptLang));
    if (ok) {
      flashCopied('full_prompt');
      toast.success(
        isBn
          ? `ফিক্স প্রম্পট কপি হয়েছে (${promptLang === 'bn' ? 'বাংলা' : 'English'})।`
          : `Fix prompt copied (${promptLang.toUpperCase()}).`
      );
    } else {
      toast.error(isBn ? 'ক্লিপবোর্ডে কপি করা যায়নি।' : 'Copy failed.');
    }
  };

  const handleCopyFindingPrompt = async (finding: AdminDiagnosticFinding) => {
    const ok = await copyTextSafe(generateFindingFixPrompt(finding, promptLang));
    if (ok) {
      flashCopied(`p:${finding.id}`);
      toast.success(
        isBn
          ? `সমস্যার ফিক্স প্রম্পট কপি হয়েছে (${promptLang === 'bn' ? 'বাংলা' : 'English'})।`
          : `Finding prompt copied (${promptLang.toUpperCase()}).`
      );
    } else {
      toast.error(isBn ? 'ক্লিপবোর্ডে কপি করা যায়নি।' : 'Copy failed.');
    }
  };

  const handleCopyContextPrompt = async () => {
    const ok = await copyTextSafe(generateProjectContextPrompt(promptLang));
    if (ok) {
      flashCopied('context_prompt');
      toast.success(
        isBn
          ? 'সম্পূর্ণ প্রজেক্ট ও ডিজাইন প্রম্পট কপি হয়েছে।'
          : 'Project context prompt copied.'
      );
    } else {
      toast.error(isBn ? 'ক্লিপবোর্ডে কপি করা যায়নি।' : 'Copy failed.');
    }
  };

  const filteredFindings = useMemo(() => {
    if (!report) return [];
    const q = search.trim().toLowerCase();
    return report.findings.filter((f) => {
      if (severityFilter !== 'all' && f.severity !== severityFilter) return false;
      if (domainFilter !== 'all' && f.domain !== domainFilter) return false;
      if (!q) return true;
      return [
        f.titleBn,
        f.titleEn,
        f.detailBn,
        f.detailEn,
        f.actionBn,
        f.actionEn,
        f.route,
        f.sourceFile ?? '',
        DOMAIN_LABELS[f.domain].bn,
        DOMAIN_LABELS[f.domain].en,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [report, search, severityFilter, domainFilter]);

  const filteredSections = useMemo(() => {
    if (!report) return [];
    const q = search.trim().toLowerCase();
    return report.sectionStatuses.filter((row) => {
      if (sectionStatusFilter !== 'all' && row.status !== sectionStatusFilter) return false;
      if (!q) return true;
      return [
        String(row.meta.serial).padStart(2, '0'),
        row.meta.labelBn,
        row.meta.labelEn,
        row.meta.groupBn,
        row.meta.groupEn,
        row.meta.route,
        row.meta.sourceFile,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [report, search, sectionStatusFilter]);

  const summary = report?.summary;

  const sectionStatusBadge = (status: SectionHealthStatus) => {
    if (status === 'healthy') {
      return { label: isBn ? 'স্বাভাবিক' : 'Healthy', cls: 'admin-shimmer-badge bg-gradient-to-b from-[#10B981] to-[#047857] text-white dark:from-[#34D399] dark:to-[#059669] dark:text-[#07080A] border border-white/20' };
    }
    if (status === 'critical') {
      return { label: isBn ? 'গুরুতর' : 'Critical', cls: 'admin-shimmer-badge bg-gradient-to-b from-[#FF3B57] to-[#D91632] text-white border border-white/20' };
    }
    if (status === 'warning' || status === 'unverified') {
      return {
        label: status === 'unverified' ? (isBn ? 'অযাচাইকৃত' : 'Unverified') : (isBn ? 'সতর্কতা' : 'Warning'),
        cls: 'admin-shimmer-badge bg-gradient-to-b from-[#FBBF24] to-[#D97706] text-[#07080A] border border-white/25',
      };
    }
    if (status === 'info') {
      return { label: isBn ? 'তথ্য' : 'Info', cls: 'admin-shimmer-badge bg-gradient-to-b from-[#38BDF8] to-[#0284C7] text-white dark:from-[#7DD3FC] dark:to-[#0EA5E9] dark:text-[#07080A] border border-white/20' };
    }
    return { label: isBn ? 'স্কিপড' : 'Skipped', cls: 'bg-[var(--admin-surface-muted)] text-[var(--admin-text-secondary)]' };
  };

  if (loading && !report) {
    return (
      <AdminCard>
        <AdminLoadingRows rows={6} />
      </AdminCard>
    );
  }

  return (
    <div className="space-y-4">
      {/* KPI Strip — exact AdminStatCard tokens */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <AdminStatCard
          label={isBn ? 'গুরুতর সমস্যা' : 'Critical'}
          value={summary?.critical ?? 0}
          icon={<XCircle className="h-3.5 w-3.5" />}
          accent={summary && summary.critical > 0 ? 'red' : 'neutral'}
        />
        <AdminStatCard
          label={isBn ? 'সতর্কতা' : 'Warnings'}
          value={summary?.warning ?? 0}
          icon={<AlertTriangle className="h-3.5 w-3.5" />}
          accent={summary && summary.warning > 0 ? 'amber' : 'neutral'}
        />
        <AdminStatCard
          label={isBn ? 'তথ্য / পরামর্শ' : 'Info'}
          value={summary?.info ?? 0}
          icon={<Info className="h-3.5 w-3.5" />}
          accent="blue"
        />
        <AdminStatCard
          label={isBn ? 'স্বাভাবিক সেকশন' : 'Healthy Sections'}
          value={`${summary?.healthySections ?? 0}/${summary?.totalSections ?? 32}`}
          hint={
            summary
              ? isBn
                ? `সমস্যা: ${summary.issueSections} · স্কিপড: ${summary.skippedSections}`
                : `Issues: ${summary.issueSections} · Skipped: ${summary.skippedSections}`
              : undefined
          }
          icon={<ShieldCheck className="h-3.5 w-3.5" />}
          accent={summary?.overallStatus === 'healthy' ? 'green' : 'neutral'}
        />
      </div>

      {/* Single Flat Status & Prompt Action Bar */}
      {summary && (
        <div
          className={`flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 rounded-[var(--admin-radius-control)] border px-3.5 py-2.5 text-xs ${
            summary.overallStatus === 'critical'
              ? 'border-[var(--admin-banner-error-border)] bg-[var(--admin-banner-error-bg)]'
              : summary.overallStatus === 'attention'
                ? 'border-[var(--admin-banner-warn-border)] bg-[var(--admin-banner-warn-bg)]'
                : 'border-[var(--admin-banner-success-border)] bg-[var(--admin-banner-success-bg)]'
          }`}
        >
          <div className="flex items-start sm:items-center gap-2 min-w-0">
            {summary.overallStatus === 'critical' ? (
              <XCircle className="h-3.5 w-3.5 mt-0.5 sm:mt-0 shrink-0 text-[var(--admin-error)]" aria-hidden="true" />
            ) : summary.overallStatus === 'attention' ? (
              <AlertTriangle className="h-3.5 w-3.5 mt-0.5 sm:mt-0 shrink-0 text-[var(--admin-warning)]" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5 mt-0.5 sm:mt-0 shrink-0 text-[var(--admin-success)]" aria-hidden="true" />
            )}
            <div className="min-w-0">
              <span className="font-semibold text-[var(--admin-text)]">
                {summary.overallStatus === 'critical'
                  ? isBn
                    ? `${summary.critical}টি গুরুতর সমস্যা দ্রুত সমাধান করুন`
                    : `${summary.critical} critical issue(s) need attention`
                  : summary.overallStatus === 'attention'
                    ? isBn
                      ? `${summary.warning}টি সতর্কতা পাওয়া গেছে`
                      : `${summary.warning} warning(s) detected`
                    : isBn
                      ? `৩২টি সেকশনের সব যাচাইকৃত বিভাগ স্বাভাবিক আছে`
                      : `All checked sections across all 32 modules are healthy`}
              </span>
              {report?.checkedAt && (
                <span className="text-[var(--admin-text-muted)] ml-1.5 tabular-nums">
                  · {new Date(report.checkedAt).toLocaleTimeString()}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <div className="inline-flex rounded-[var(--admin-radius-control)] border border-[var(--admin-border-strong)] bg-[var(--admin-card)] overflow-hidden text-[11px] font-medium">
              <button
                type="button"
                onClick={() => setPromptLang('en')}
                className={`px-2 py-1 transition-colors ${
                  promptLang === 'en' ? 'bg-[var(--admin-red)] text-white' : 'text-[var(--admin-text-secondary)] hover:text-[var(--admin-text)]'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setPromptLang('bn')}
                className={`px-2 py-1 transition-colors ${
                  promptLang === 'bn' ? 'bg-[var(--admin-red)] text-white' : 'text-[var(--admin-text-secondary)] hover:text-[var(--admin-text)]'
                }`}
              >
                বাংলা
              </button>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyFullPrompt()}
              className="admin-primary-btn inline-flex items-center gap-1.5 px-2.5 py-1 text-xs"
            >
              {copiedKey === 'full_prompt' ? <Check className="h-3.5 w-3.5" /> : <Code2 className="h-3.5 w-3.5" />}
              <span>{isBn ? 'ফিক্স প্রম্পট কপি' : 'Copy Fix Prompt'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopyReport()}
              className="admin-secondary-btn inline-flex items-center gap-1.5 px-2.5 py-1 text-xs"
            >
              {copiedKey === 'report' ? <Check className="h-3.5 w-3.5 text-[var(--admin-success)]" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{isBn ? 'রিপোর্ট' : 'Report'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Card with 3 compact modes */}
      <AdminCard
        title={
          viewMode === 'findings'
            ? `${isBn ? 'সমস্যা ও করণীয়' : 'Findings & Fix Prompts'} (${filteredFindings.length})`
            : viewMode === 'sections'
              ? `${isBn ? '৩২টি সেকশন ম্যাপ' : 'All 32 Sections Matrix'} (${filteredSections.length})`
              : isBn
                ? 'BetonHisab সিস্টেম ও ডিজাইন প্রোফাইল'
                : 'BetonHisab System & Design Spec'
        }
        subtitle={
          viewMode === 'findings'
            ? isBn
              ? 'প্রতিটি সমস্যার জন্য নির্দিষ্ট ফাইল, করণীয় এবং বাংলা/English রেডি-মেড ফিক্স প্রম্পট।'
              : 'Every finding includes exact files, fix steps, and ready-to-paste EN/BN fix prompts.'
            : viewMode === 'sections'
              ? isBn
                ? 'অ্যাডমিন প্যানেলের প্রতিটি সেকশনের (01–32) লাইভ স্ট্যাটাস ও সরাসরি লিংক।'
                : 'Live status and direct link for every single section (01–32) in the Admin Panel.'
              : isBn
                ? 'ব্র্যান্ড রঙ, অ্যাডমিন টোকেন, আর্কিটেকচার এবং লাইভ ব্রাউজার/CSS স্বাস্থ্য পরীক্ষা।'
                : 'Brand colors, admin palette, architecture spec, and live DOM/CSS checks.'
        }
        icon={
          viewMode === 'sections' ? (
            <Layers className="h-3.5 w-3.5" />
          ) : viewMode === 'spec' ? (
            <Palette className="h-3.5 w-3.5" />
          ) : (
            <ShieldCheck className="h-3.5 w-3.5" />
          )
        }
        iconAccent={viewMode === 'spec' ? 'blue' : summary?.overallStatus === 'critical' ? 'red' : 'green'}
        right={
          <div className="inline-flex rounded-[var(--admin-radius-control)] border border-[var(--admin-border-strong)] bg-[var(--admin-bg-secondary)] overflow-hidden text-xs font-medium">
            <button
              type="button"
              onClick={() => setViewMode('findings')}
              className={`px-2.5 py-1.5 transition-colors whitespace-nowrap ${
                viewMode === 'findings' ? 'bg-[var(--admin-red)] text-white' : 'text-[var(--admin-text-secondary)] hover:text-[var(--admin-text)]'
              }`}
            >
              {isBn ? 'সমস্যা' : 'Findings'}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('sections')}
              className={`px-2.5 py-1.5 transition-colors whitespace-nowrap ${
                viewMode === 'sections' ? 'bg-[var(--admin-red)] text-white' : 'text-[var(--admin-text-secondary)] hover:text-[var(--admin-text)]'
              }`}
            >
              {isBn ? '৩২ সেকশন' : '32 Sections'}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('spec')}
              className={`px-2.5 py-1.5 transition-colors whitespace-nowrap ${
                viewMode === 'spec' ? 'bg-[var(--admin-red)] text-white' : 'text-[var(--admin-text-secondary)] hover:text-[var(--admin-text)]'
              }`}
            >
              {isBn ? 'ডিজাইন স্পেক' : 'Spec'}
            </button>
          </div>
        }
      >
        {viewMode === 'findings' ? (
          <>
            <div className="mb-4 grid grid-cols-1 lg:grid-cols-3 gap-2.5">
              <AdminSearchInput
                value={search}
                onChange={setSearch}
                placeholder={isBn ? 'সমস্যা, ফাইল বা রুট খুঁজুন...' : 'Search issue, file, or route...'}
                ariaLabel={isBn ? 'সমস্যা খুঁজুন' : 'Search diagnostics'}
                clearLabel={isBn ? 'সার্চ মুছুন' : 'Clear search'}
              />
              <ModernSelect
                variant="admin"
                ariaLabel={isBn ? 'গুরুত্ব ফিল্টার' : 'Filter by severity'}
                value={severityFilter}
                onChange={(val) => setSeverityFilter(val as 'all' | DiagnosticSeverity)}
                options={[
                  { value: 'all', label: isBn ? 'সব গুরুত্ব' : 'All Severities' },
                  { value: 'critical', label: isBn ? 'গুরুতর (Critical)' : 'Critical' },
                  { value: 'warning', label: isBn ? 'সতর্কতা (Warning)' : 'Warning' },
                  { value: 'info', label: isBn ? 'তথ্য (Info)' : 'Info' },
                ]}
                menuMinWidth={180}
              />
              <ModernSelect
                variant="admin"
                ariaLabel={isBn ? 'বিভাগ ফিল্টার' : 'Filter by domain'}
                value={domainFilter}
                onChange={(val) => setDomainFilter(val as 'all' | DiagnosticDomain)}
                options={[
                  { value: 'all', label: isBn ? 'সব বিভাগ' : 'All Domains' },
                  ...(Object.keys(DOMAIN_LABELS) as DiagnosticDomain[]).map((d) => ({
                    value: d,
                    label: isBn ? DOMAIN_LABELS[d].bn : DOMAIN_LABELS[d].en,
                  })),
                ]}
                menuMinWidth={190}
              />
            </div>

            {filteredFindings.length === 0 ? (
              <AdminEmptyState
                icon={<CheckCircle2 className="h-4 w-4 text-[var(--admin-success)]" />}
                title={
                  report && report.findings.length === 0
                    ? isBn ? 'কোনো সমস্যা পাওয়া যায়নি' : 'Zero issues detected'
                    : isBn ? 'ফিল্টারের সাথে কোনো ফলাফল মেলেনি' : 'No findings match your filters'
                }
                description={
                  report && report.findings.length === 0
                    ? isBn
                      ? '৩২টি সেকশনের সব যাচাইকৃত বিভাগ বর্তমানে সঠিকভাবে চলছে।'
                      : 'All inspected modules across the 32 admin sections passed.'
                    : isBn
                      ? 'অন্য ফিল্টার বা সার্চ দিয়ে আবার দেখুন।'
                      : 'Try clearing or changing your search or filters.'
                }
              />
            ) : (
              <div className="divide-y divide-[var(--admin-border)]">
                {filteredFindings.map((item) => {
                  const badgeCls =
                    item.severity === 'critical'
                      ? 'admin-shimmer-badge bg-gradient-to-b from-[#FF3B57] to-[#D91632] text-white border border-white/20'
                      : item.severity === 'warning'
                        ? 'admin-shimmer-badge bg-gradient-to-b from-[#FBBF24] to-[#D97706] text-[#07080A] border border-white/25'
                        : 'admin-shimmer-badge bg-gradient-to-b from-[#38BDF8] to-[#0284C7] text-white dark:from-[#7DD3FC] dark:to-[#0EA5E9] dark:text-[#07080A] border border-white/20';
                  const badgeText =
                    item.severity === 'critical'
                      ? isBn ? 'গুরুতর' : 'Critical'
                      : item.severity === 'warning'
                        ? isBn ? 'সতর্কতা' : 'Warning'
                        : isBn ? 'তথ্য' : 'Info';
                  const isPromptOpen = expandedPromptId === item.id;
                  const promptText = isPromptOpen
                    ? generateFindingFixPrompt(item, promptLang)
                    : '';

                  return (
                    <div
                      key={item.id}
                      className="py-3.5 space-y-2.5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-[11px]">
                            <span className={`inline-flex items-center rounded-badge px-1.5 py-0.5 text-[10px] font-semibold ${badgeCls}`}>
                              {badgeText}
                            </span>
                            <span className="text-[var(--admin-text-secondary)] font-medium">
                              {isBn ? DOMAIN_LABELS[item.domain].bn : DOMAIN_LABELS[item.domain].en}
                            </span>
                            {item.sourceFile && (
                              <span className="font-mono text-[var(--admin-text-muted)] truncate max-w-full">
                                {item.sourceFile}
                              </span>
                            )}
                          </div>
                          <h3 className="text-[13px] font-semibold text-[var(--admin-text)] leading-snug">
                            {isBn ? item.titleBn : item.titleEn}
                          </h3>
                          {(isBn ? item.detailBn : item.detailEn) && (
                            <p className="text-xs text-[var(--admin-text-secondary)] leading-relaxed break-words">
                              {isBn ? item.detailBn : item.detailEn}
                            </p>
                          )}
                          <p className="text-xs text-[var(--admin-text-secondary)] leading-relaxed">
                            <span className="font-medium text-[var(--admin-text)]">
                              {isBn ? 'করণীয়: ' : 'Action: '}
                            </span>
                            {isBn ? item.actionBn : item.actionEn}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0 self-start">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedPromptId((prev) => (prev === item.id ? null : item.id))
                            }
                            className="admin-secondary-btn inline-flex items-center gap-1 px-2.5 py-1.5 text-xs whitespace-nowrap"
                          >
                            <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{isPromptOpen ? (isBn ? 'লুকান' : 'Hide') : 'Prompt'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => navigate(item.route)}
                            className={`${
                              item.severity === 'critical' ? 'admin-primary-btn' : 'admin-secondary-btn'
                            } inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs whitespace-nowrap`}
                          >
                            <span>{isBn ? item.routeLabelBn : item.routeLabelEn}</span>
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      {isPromptOpen && (
                        <div className="rounded-[var(--admin-radius-control)] border border-[var(--admin-border)] bg-[var(--admin-code-bg)] overflow-hidden">
                          <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[var(--admin-border)] text-[11px] text-[var(--admin-text-secondary)]">
                            <span>
                              {promptLang === 'bn'
                                ? 'ফিক্স প্রম্পট (বাংলা · কপি করে পেস্ট করুন)'
                                : 'Fix Prompt (English · Copy & paste directly)'}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleCopyFindingPrompt(item)}
                              className="text-[var(--admin-text)] hover:text-[var(--admin-red-bright)] inline-flex items-center gap-1 font-medium shrink-0"
                            >
                              {copiedKey === `p:${item.id}` ? (
                                <Check className="h-3 w-3 text-[var(--admin-success)]" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              <span>{isBn ? 'কপি' : 'Copy'}</span>
                            </button>
                          </div>
                          <pre className="p-3 text-[11px] leading-relaxed font-mono text-[var(--admin-code-text)] overflow-x-auto max-h-[240px] overflow-y-auto admin-scroll-area whitespace-pre-wrap break-words">
                            {promptText}
                          </pre>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        ) : viewMode === 'sections' ? (
          <>
            <div className="mb-4 grid grid-cols-1 lg:grid-cols-2 gap-2.5">
              <AdminSearchInput
                value={search}
                onChange={setSearch}
                placeholder={isBn ? 'নম্বর, সেকশন বা ফাইল খুঁজুন...' : 'Search #, section, route, or file...'}
                ariaLabel={isBn ? 'সেকশন খুঁজুন' : 'Search sections'}
                clearLabel={isBn ? 'সার্চ মুছুন' : 'Clear search'}
              />
              <ModernSelect
                variant="admin"
                ariaLabel={isBn ? 'অবস্থা ফিল্টার' : 'Filter by status'}
                value={sectionStatusFilter}
                onChange={(val) => setSectionStatusFilter(val as 'all' | SectionHealthStatus)}
                options={[
                  { value: 'all', label: isBn ? 'সব অবস্থা (32)' : 'All Statuses (32)' },
                  { value: 'healthy', label: isBn ? 'স্বাভাবিক' : 'Healthy' },
                  { value: 'critical', label: isBn ? 'গুরুতর' : 'Critical' },
                  { value: 'warning', label: isBn ? 'সতর্কতা' : 'Warning' },
                  { value: 'unverified', label: isBn ? 'অযাচাইকৃত' : 'Unverified' },
                  { value: 'info', label: isBn ? 'তথ্য' : 'Info' },
                  { value: 'skipped', label: isBn ? 'স্কিপড (রোল)' : 'Skipped (Role)' },
                ]}
                menuMinWidth={190}
              />
            </div>

            <div className="overflow-x-auto admin-scroll-area -mx-4 sm:-mx-5 px-4 sm:px-5">
              <table className="w-full min-w-[680px] text-left text-[13px] border-collapse">
                <thead>
                  <tr className="border-b border-[var(--admin-border)] text-xs font-medium text-[var(--admin-text-muted)]">
                    <th className="py-2.5 pr-3 w-[48px]">#</th>
                    <th className="py-2.5 pr-4">{isBn ? 'সেকশন ও ফাইল' : 'Section & File'}</th>
                    <th className="py-2.5 pr-4 w-[130px]">{isBn ? 'গ্রুপ' : 'Group'}</th>
                    <th className="py-2.5 pr-4 w-[108px]">{isBn ? 'অবস্থা' : 'Status'}</th>
                    <th className="py-2.5 pr-4 w-[72px] text-right">{isBn ? 'সমস্যা' : 'Issues'}</th>
                    <th className="py-2.5 w-[90px] text-right">{isBn ? 'লিংক' : 'Open'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--admin-border-subtle)]">
                  {filteredSections.map((row) => {
                    const badge = sectionStatusBadge(row.status);
                    return (
                      <tr key={row.meta.route} className="hover:bg-[var(--admin-card-hover)] transition-colors">
                        <td className="py-2.5 pr-3 font-mono text-xs text-[var(--admin-text-secondary)] tabular-nums">
                          {String(row.meta.serial).padStart(2, '0')}
                        </td>
                        <td className="py-2.5 pr-4 min-w-0">
                          <p className="text-[13px] font-medium text-[var(--admin-text)] truncate">
                            {isBn ? row.meta.labelBn : row.meta.labelEn}
                          </p>
                          <p className="font-mono text-[11px] text-[var(--admin-text-muted)] truncate">
                            {row.meta.route} · {row.meta.sourceFile}
                          </p>
                        </td>
                        <td className="py-2.5 pr-4 text-xs text-[var(--admin-text-secondary)] whitespace-nowrap">
                          {isBn ? row.meta.groupBn : row.meta.groupEn}
                        </td>
                        <td className="py-2.5 pr-4 whitespace-nowrap">
                          <span className={`inline-flex items-center rounded-badge px-1.5 py-0.5 text-[10px] font-semibold ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </td>
                        <td className="py-2.5 pr-4 text-right font-mono text-xs tabular-nums text-[var(--admin-text-secondary)]">
                          {row.findingCount}
                        </td>
                        <td className="py-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => navigate(row.meta.route)}
                            className="admin-secondary-btn inline-flex items-center gap-1 px-2 py-1 text-xs"
                          >
                            <span>{isBn ? 'খুলুন' : 'Open'}</span>
                            <ArrowRight className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="space-y-5 text-xs">
            {/* Live Runtime / Browser / CSS Checks */}
            {report?.runtime && (
              <div>
                <h3 className="text-[13px] font-semibold text-[var(--admin-text)] mb-2.5">
                  {isBn ? 'লাইভ ব্রাউজার ও ডিজাইন সিস্টেম চেক' : 'Live Browser & Design System Checks'}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {[
                    {
                      label: isBn ? 'আনুভূমিক ওভারফ্লো' : 'Horizontal Overflow',
                      ok: report.runtime.overflowOk,
                      val: `${report.runtime.scrollWidth} / ${report.runtime.viewportWidth} px`,
                    },
                    {
                      label: isBn ? 'অ্যাডমিন CSS টোকেন' : 'Admin CSS Tokens',
                      ok: report.runtime.adminRadiusTokenOk,
                      val: report.runtime.adminRadiusTokenOk ? 'Loaded' : 'Missing',
                    },
                    {
                      label: 'HTTPS Secure Context',
                      ok: report.runtime.secureContext,
                      val: report.runtime.secureContext ? 'Yes' : 'No',
                    },
                    {
                      label: 'localStorage',
                      ok: report.runtime.localStorageOk,
                      val: report.runtime.localStorageOk ? 'Available' : 'Blocked',
                    },
                    {
                      label: isBn ? 'HTML টাইটেল' : 'HTML Title',
                      ok: report.runtime.metaTitleOk,
                      val: report.runtime.metaTitle || 'Empty',
                    },
                    {
                      label: 'Meta Description',
                      ok: report.runtime.metaDescOk,
                      val: report.runtime.metaDescOk ? 'Present' : 'Missing',
                    },
                  ].map((chk) => (
                    <div
                      key={chk.label}
                      className="rounded-[var(--admin-radius-control)] border border-[var(--admin-border)] bg-[var(--admin-bg-secondary)] px-3 py-2 flex items-center justify-between gap-2 min-w-0"
                    >
                      <span className="text-[var(--admin-text-secondary)] truncate">{chk.label}</span>
                      <span className={`font-mono text-[11px] font-medium shrink-0 truncate max-w-[140px] ${chk.ok ? 'text-[var(--admin-success)]' : 'text-[var(--admin-warning)]'}`}>
                        {chk.val}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Official Color Palettes */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-[var(--admin-radius-control)] border border-[var(--admin-border)] bg-[var(--admin-bg-secondary)] p-3.5 space-y-2.5">
                <h3 className="text-[13px] font-semibold text-[var(--admin-text)]">
                  {isBn ? 'মূল ব্র্যান্ড রঙ (কর্মী অ্যাপ)' : 'Worker App Brand Palette'}
                </h3>
                <div className="space-y-1.5">
                  {BETONHISAB_SYSTEM_SPEC.workerBrandColors.map((c) => (
                    <div key={c.hex} className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-[var(--admin-text)]">
                        <span
                          className="h-3.5 w-3.5 rounded border border-[var(--admin-border-strong)] shrink-0"
                          style={{ backgroundColor: c.hex }}
                          aria-hidden="true"
                        />
                        <span>{c.name}</span>
                      </span>
                      <span className="font-mono text-[var(--admin-text-secondary)]">{c.hex}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-[var(--admin-radius-control)] border border-[var(--admin-border)] bg-[var(--admin-bg-secondary)] p-3.5 space-y-2.5">
                <h3 className="text-[13px] font-semibold text-[var(--admin-text)]">
                  {isBn ? 'অ্যাডমিন কনসোল রঙ' : 'Admin Console Palette'}
                </h3>
                <div className="space-y-1.5">
                  {BETONHISAB_SYSTEM_SPEC.adminPalette.map((c) => (
                    <div key={c.hex} className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-[var(--admin-text)]">
                        <span
                          className="h-3.5 w-3.5 rounded border border-[var(--admin-border-strong)] shrink-0"
                          style={{ backgroundColor: c.hex }}
                          aria-hidden="true"
                        />
                        <span>{c.name}</span>
                      </span>
                      <span className="font-mono text-[var(--admin-text-secondary)]">{c.hex}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Architecture + 1-click Full Context Prompt */}
            <div className="rounded-[var(--admin-radius-control)] border border-[var(--admin-border)] bg-[var(--admin-bg-secondary)] p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <p className="font-semibold text-[var(--admin-text)]">{BETONHISAB_SYSTEM_SPEC.appName}</p>
                <p className="text-[var(--admin-text-secondary)] leading-relaxed">{BETONHISAB_SYSTEM_SPEC.stack}</p>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyContextPrompt()}
                className="admin-secondary-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs shrink-0 self-start sm:self-auto"
              >
                {copiedKey === 'context_prompt' ? (
                  <Check className="h-3.5 w-3.5 text-[var(--admin-success)]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>
                  {isBn
                    ? `পূর্ণ প্রজেক্ট প্রম্পট (${promptLang === 'bn' ? 'বাংলা' : 'EN'})`
                    : `Copy Full Context (${promptLang.toUpperCase()})`}
                </span>
              </button>
            </div>
          </div>
        )}
      </AdminCard>
    </div>
  );
};
