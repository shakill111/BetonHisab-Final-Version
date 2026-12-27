import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Info,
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
  formatDiagnosticsReportText,
  type AdminDiagnosticsReport,
  type DiagnosticDomain,
  type DiagnosticSeverity,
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

const DOMAIN_LABELS: Record<DiagnosticDomain, { bn: string; en: string }> = {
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
  const [search, setSearch] = useState('');
  const [severityFilter, setSeverityFilter] = useState<'all' | DiagnosticSeverity>('all');
  const [domainFilter, setDomainFilter] = useState<'all' | DiagnosticDomain>('all');
  const [copied, setCopied] = useState(false);

  const inFlightRef = useRef(false);
  const copiedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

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

  // Auto-refresh quietly when returning to the tab after fixing an issue.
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
    const text = formatDiagnosticsReportText(report, isBn);
    const ok = await copyTextSafe(text);
    if (ok) {
      setCopied(true);
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => setCopied(false), 1800);
      toast.success(isBn ? 'অডিট রিপোর্ট কপি হয়েছে।' : 'Diagnostics report copied.');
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
        DOMAIN_LABELS[f.domain].bn,
        DOMAIN_LABELS[f.domain].en,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [report, search, severityFilter, domainFilter]);

  const summary = report?.summary;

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
          label={isBn ? 'যাচাইকৃত বিভাগ' : 'Domains Checked'}
          value={`${summary?.checkedDomainsCount ?? 0}/7`}
          hint={
            summary && summary.skippedDomainsCount > 0
              ? isBn
                ? `${summary.skippedDomainsCount}টি পারমিশনের বাইরে`
                : `${summary.skippedDomainsCount} skipped by role`
              : isBn
                ? 'সম্পূর্ণ A-to-Z স্ক্যান'
                : 'Full A-to-Z scan'
          }
          icon={<ShieldCheck className="h-3.5 w-3.5" />}
          accent={summary?.overallStatus === 'healthy' ? 'green' : 'neutral'}
        />
      </div>

      {/* Single Flat Status Bar */}
      {summary && (
        <div
          className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 rounded-[var(--admin-radius-control)] border border-[#232329] border-l-[3px] bg-[#141418] px-3.5 py-2.5 text-xs ${
            summary.overallStatus === 'critical'
              ? 'border-l-[#E5484D]'
              : summary.overallStatus === 'attention'
                ? 'border-l-[#E5A000]'
                : 'border-l-[#30A46C]'
          }`}
        >
          <div className="flex items-start sm:items-center gap-2 min-w-0">
            {summary.overallStatus === 'critical' ? (
              <XCircle className="h-3.5 w-3.5 mt-0.5 sm:mt-0 shrink-0 text-[#F27E82]" aria-hidden="true" />
            ) : summary.overallStatus === 'attention' ? (
              <AlertTriangle className="h-3.5 w-3.5 mt-0.5 sm:mt-0 shrink-0 text-[#F0B429]" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5 mt-0.5 sm:mt-0 shrink-0 text-[#5DC491]" aria-hidden="true" />
            )}
            <div className="min-w-0">
              <span className="font-semibold text-[#F4F4F5]">
                {summary.overallStatus === 'critical'
                  ? isBn
                    ? `${summary.critical}টি গুরুতর সমস্যা দ্রুত সমাধান করা দরকার`
                    : `${summary.critical} critical issue(s) need immediate attention`
                  : summary.overallStatus === 'attention'
                    ? isBn
                      ? `${summary.warning}টি সতর্কতা পাওয়া গেছে`
                      : `${summary.warning} warning(s) detected`
                    : isBn
                      ? 'সব যাচাইকৃত বিভাগ স্বাভাবিক আছে'
                      : 'All checked domains look healthy'}
              </span>
              {report?.checkedAt && (
                <span className="text-[#71717A] ml-1.5 tabular-nums">
                  · {new Date(report.checkedAt).toLocaleTimeString()}
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyReport()}
            className="admin-secondary-btn inline-flex items-center gap-1.5 px-2.5 py-1 text-xs shrink-0 self-start sm:self-auto"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[#5DC491]" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>{isBn ? 'রিপোর্ট কপি' : 'Copy Report'}</span>
          </button>
        </div>
      )}

      {/* Main Findings Card */}
      <AdminCard
        title={`${isBn ? 'সমস্যা ও করণীয় তালিকা' : 'Findings & Action Plan'} (${filteredFindings.length})`}
        subtitle={
          isBn
            ? 'ডাটাবেস, সেটিংস, সাপোর্ট, ডিলিট কিউ, মজুরি, বিজ্ঞাপন, এরর লগ ও নিরাপত্তা সরাসরি লাইভ যাচাই করা হয়।'
            : 'Live deterministic checks across database, settings, support, deletions, payroll, ads, error logs, and security.'
        }
        icon={<ShieldCheck className="h-3.5 w-3.5" />}
        iconAccent={
          summary?.overallStatus === 'critical'
            ? 'red'
            : summary?.overallStatus === 'attention'
              ? 'amber'
              : 'green'
        }
      >
        <div className="mb-4 grid grid-cols-1 lg:grid-cols-3 gap-2.5">
          <AdminSearchInput
            value={search}
            onChange={setSearch}
            placeholder={isBn ? 'সমস্যা, বিভাগ বা করণীয় খুঁজুন...' : 'Search issue, domain, or action...'}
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
            icon={<CheckCircle2 className="h-4 w-4 text-[#5DC491]" />}
            title={
              report && report.findings.length === 0
                ? isBn
                  ? 'কোনো সমস্যা পাওয়া যায়নি'
                  : 'Zero issues detected'
                : isBn
                  ? 'ফিল্টারের সাথে কোনো ফলাফল মেলেনি'
                  : 'No findings match your filters'
            }
            description={
              report && report.findings.length === 0
                ? isBn
                  ? 'অ্যাডমিন প্যানেলের সব যাচাইকৃত বিভাগ বর্তমানে সঠিকভাবে চলছে।'
                  : 'All inspected admin modules passed their live integrity checks.'
                : isBn
                  ? 'অন্য ফিল্টার বা সার্চ দিয়ে আবার দেখুন।'
                  : 'Try clearing or changing your search or filters.'
            }
          />
        ) : (
          <div className="divide-y divide-[#1D1D22]">
            {filteredFindings.map((item) => {
              const borderAccent =
                item.severity === 'critical'
                  ? 'border-l-[#E5484D]'
                  : item.severity === 'warning'
                    ? 'border-l-[#E5A000]'
                    : 'border-l-[#3B82F6]';
              const badgeCls =
                item.severity === 'critical'
                  ? 'bg-[#E5484D] text-white'
                  : item.severity === 'warning'
                    ? 'bg-[#E5A000] text-[#09090B]'
                    : 'bg-[#3B82F6] text-white';
              const badgeText =
                item.severity === 'critical'
                  ? isBn ? 'গুরুতর' : 'Critical'
                  : item.severity === 'warning'
                    ? isBn ? 'সতর্কতা' : 'Warning'
                    : isBn ? 'তথ্য' : 'Info';

              return (
                <div
                  key={item.id}
                  className={`py-3.5 pl-3.5 pr-1 border-l-[3px] ${borderAccent} flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3`}
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold ${badgeCls}`}>
                        {badgeText}
                      </span>
                      <span className="text-[11px] font-medium text-[#71717A]">
                        {isBn ? DOMAIN_LABELS[item.domain].bn : DOMAIN_LABELS[item.domain].en}
                      </span>
                    </div>
                    <h3 className="text-[13px] font-semibold text-[#F4F4F5] leading-snug">
                      {isBn ? item.titleBn : item.titleEn}
                    </h3>
                    {(isBn ? item.detailBn : item.detailEn) && (
                      <p className="text-xs text-[#A1A1AA] leading-relaxed break-words">
                        {isBn ? item.detailBn : item.detailEn}
                      </p>
                    )}
                    <p className="text-xs text-[#D4D4D8] leading-relaxed">
                      <span className="font-medium text-[#F4F4F5]">
                        {isBn ? 'করণীয়: ' : 'Action: '}
                      </span>
                      {isBn ? item.actionBn : item.actionEn}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(item.route)}
                    className={`${
                      item.severity === 'critical' ? 'admin-primary-btn' : 'admin-secondary-btn'
                    } inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs shrink-0 self-start whitespace-nowrap`}
                  >
                    <span>{isBn ? item.routeLabelBn : item.routeLabelEn}</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </AdminCard>
    </div>
  );
};
