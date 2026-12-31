import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'motion/react';
import toast from 'react-hot-toast';
import { ActionLoadingContent } from '../components/ActionLoadingContent';
import {
  AlertTriangle,
  Award,
  CalendarClock,
  Camera,
  Check,
  CloudOff,
  FileText,
  FolderLock,
  Image as ImageIcon,
  Landmark,
  Plus,
  Scale,
  Send,
  Gift,
  Trash2,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { BottomSheet } from '../components/BottomSheet';
import {
  FilledCheckBadge,
  hasFilledValue,
  NO_SPINNER_INPUT_CLASS,
} from '../components/FilledCheckBadge';
import { ModernSelect, type ModernSelectOption } from '../components/ModernSelect';
import { useApp } from '../context/AppContext';
import {
  deleteVaultDocument,
  formatFileSize,
  getVaultStorageTotals,
  listVaultDocuments,
  saveVaultDocument,
  type VaultDocCategory,
  type VaultDocumentRecord,
} from '../services/documentVaultService';
import {
  addLoanLedgerEntry,
  addSalaryDispute,
  deleteLoanLedgerEntry,
  deleteSalaryDispute,
  loadLoanLedger,
  loadSalaryDisputes,
  updateSalaryDisputeStatus,
} from '../services/workerFinanceService';
import {
  formatCurrencyBDT,
  formatDateLocalized,
  formatNumberLocalized,
  getCurrentMonthYear,
  getTodayIsoDate,
} from '../utils/dateHelpers';
import { calculateRmgCareerMilestones } from '../utils/rmgMilestones';
import {
  DISPUTE_REASON_LABELS,
  composeDisputeSupportTicket,
  computeLoanLedgerSummary,
  computeSalaryDifference,
  computeSalaryDisputeSummary,
  type LoanEntryType,
  type LoanLedgerEntry,
  type SalaryDisputeRecord,
} from '../utils/workerFinanceHelpers';

type ToolsTab = 'loans' | 'disputes' | 'vault' | 'milestones';

function resolveTab(raw: string | null, fallback: ToolsTab): ToolsTab {
  if (!raw) return fallback;
  const v = raw.trim().toLowerCase();
  if (v === 'loans' || v === 'loan' || v === 'advance') return 'loans';
  if (v === 'disputes' || v === 'dispute' || v === 'mismatch') return 'disputes';
  if (v === 'vault' || v === 'docs' || v === 'documents') return 'vault';
  if (v === 'milestones' || v === 'increment' || v === 'career') return 'milestones';
  return fallback;
}

const VAULT_CATEGORIES: Record<VaultDocCategory, { bn: string; en: string }> = {
  payslip: { bn: 'পেপার পে-স্লিপ', en: 'Paper PaySlip' },
  attendance_card: { bn: 'হাজিরা কার্ড', en: 'Attendance Card' },
  dispute_evidence: { bn: 'বেতন অমিল প্রমাণ', en: 'Dispute Evidence' },
  bonus_receipt: { bn: 'বোনাস রশিদ', en: 'Bonus Receipt' },
  id_document: { bn: 'আইডি / চুক্তিপত্র', en: 'ID / Contract' },
  other: { bn: 'অন্যান্য নথি', en: 'Other' },
};

const PAYDAY_STORAGE_KEY = 'betonhisab_payday_pref_v1';

export const WorkerToolsPage: React.FC<{ defaultTab?: ToolsTab }> = ({
  defaultTab = 'loans',
}) => {
  const { user, isDemoAccount, language, profile, activeGrade, paySlips } = useApp();
  const isBn = language === 'bn';
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const userId = user?.id ?? profile.id ?? 'local-worker';
  const activeTab = resolveTab(searchParams.get('tab'), defaultTab);

  const setActiveTab = (next: ToolsTab) => {
    setSearchParams({ tab: next }, { replace: true });
  };

  // --- Shared Vault Docs (also linked as dispute proof) ---
  const [vaultDocs, setVaultDocs] = useState<VaultDocumentRecord[]>([]);
  const [vaultLoading, setVaultLoading] = useState(false);
  const [vaultFilter, setVaultFilter] = useState<string>('all');
  const [uploadSheetOpen, setUploadSheetOpen] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<VaultDocumentRecord | null>(null);
  const [docTitle, setDocTitle] = useState('');
  const [docCategory, setDocCategory] = useState<VaultDocCategory>('payslip');
  const [docMonth, setDocMonth] = useState(getCurrentMonthYear());
  const [docNote, setDocNote] = useState('');
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docSaving, setDocSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // --- Loan & Advance Ledger ---
  const [loanEntries, setLoanEntries] = useState<LoanLedgerEntry[]>([]);
  const [loanCloudSynced, setLoanCloudSynced] = useState(false);
  const [loanSheetOpen, setLoanSheetOpen] = useState(false);
  const [loanType, setLoanType] = useState<LoanEntryType>('advance_taken');
  const [loanAmount, setLoanAmount] = useState('');
  const [loanInstallment, setLoanInstallment] = useState('');
  const [loanDate, setLoanDate] = useState(getTodayIsoDate());
  const [loanTitle, setLoanTitle] = useState('');
  const [loanNote, setLoanNote] = useState('');

  // --- Salary Mismatch / Disputes ---
  const [disputes, setDisputes] = useState<SalaryDisputeRecord[]>([]);
  const [disputeCloudSynced, setDisputeCloudSynced] = useState(false);
  const [disputeSheetOpen, setDisputeSheetOpen] = useState(false);
  const [dispMonth, setDispMonth] = useState(getCurrentMonthYear());
  const [dispExpected, setDispExpected] = useState('');
  const [dispPaid, setDispPaid] = useState('');
  const [dispReason, setDispReason] =
    useState<SalaryDisputeRecord['reason_category']>('ot_shortfall');
  const [dispNote, setDispNote] = useState('');
  const [dispProofId, setDispProofId] = useState('');

  // --- Career Milestones & Payday Preference ---
  const [paydayDay, setPaydayDay] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(PAYDAY_STORAGE_KEY));
      if (saved >= 1 && saved <= 28) return saved;
    } catch {
      // Ignore
    }
    return 7;
  });

  const handlePaydayChange = (day: number) => {
    const clamped = Math.min(28, Math.max(1, day));
    setPaydayDay(clamped);
    try {
      localStorage.setItem(PAYDAY_STORAGE_KEY, String(clamped));
    } catch {
      // Ignore
    }
  };

  const loadAll = useCallback(async () => {
    if (!userId) return;
    setVaultLoading(true);
    try {
      const [docsRes, loansRes, disputesRes] = await Promise.all([
        listVaultDocuments(userId).catch(() => []),
        loadLoanLedger(userId, isDemoAccount),
        loadSalaryDisputes(userId, isDemoAccount),
      ]);
      setVaultDocs(docsRes);
      setLoanEntries(loansRes.entries);
      setLoanCloudSynced(loansRes.cloudSynced);
      setDisputes(disputesRes.records);
      setDisputeCloudSynced(disputesRes.cloudSynced);
    } finally {
      setVaultLoading(false);
    }
  }, [isDemoAccount, userId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Pre-fill expected amount from saved payslip when month changes in dispute form
  useEffect(() => {
    const match = paySlips.find((p) => p.month_year === dispMonth);
    if (match && !dispExpected) {
      setDispExpected(String(Math.round(match.net_salary)));
    }
  }, [dispMonth, dispExpected, paySlips]);

  const loanSummary = useMemo(() => computeLoanLedgerSummary(loanEntries), [loanEntries]);
  const disputeSummary = useMemo(() => computeSalaryDisputeSummary(disputes), [disputes]);
  const vaultTotals = useMemo(() => getVaultStorageTotals(vaultDocs), [vaultDocs]);

  const filteredVaultDocs = useMemo(() => {
    if (vaultFilter === 'all') return vaultDocs;
    return vaultDocs.filter((d) => d.category === vaultFilter);
  }, [vaultDocs, vaultFilter]);

  const effectiveBasic = useMemo(() => {
    if (typeof profile.contract_basic_wage === 'number' && profile.contract_basic_wage > 0) {
      return profile.contract_basic_wage;
    }
    return activeGrade.basic_wage || Math.round((profile.base_salary || 0) * 0.6);
  }, [activeGrade.basic_wage, profile.base_salary, profile.contract_basic_wage]);

  const milestones = useMemo(
    () =>
      calculateRmgCareerMilestones({
        joinDate: profile.join_date,
        basicWage: effectiveBasic,
        paydayDayOfMonth: paydayDay,
        incrementRatePercent: 5,
      }),
    [effectiveBasic, paydayDay, profile.join_date]
  );

  // --- Handlers: Loan Ledger ---
  const handleAddLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(loanAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error(isBn ? 'সঠিক টাকার পরিমাণ লিখুন।' : 'Enter a valid amount.');
      return;
    }
    const inst = loanInstallment.trim() ? Number(loanInstallment) : null;
    const defaultTitle =
      loanType === 'installment_paid'
        ? isBn
          ? 'মাসিক কিস্তি পরিশোধ'
          : 'Monthly Installment Paid'
        : loanType === 'loan_taken'
          ? isBn
            ? 'কারখানা / ব্যক্তিগত লোন'
            : 'Factory / Personal Loan'
          : isBn
            ? 'বেতন অগ্রিম (Advance)'
            : 'Salary Advance';

    const { entry, cloudSynced } = await addLoanLedgerEntry({
      userId,
      isDemo: isDemoAccount,
      entryType: loanType,
      amount: amt,
      entryDate: loanDate || getTodayIsoDate(),
      monthlyInstallment: loanType === 'installment_paid' ? null : inst,
      title: loanTitle.trim() || defaultTitle,
      note: loanNote,
    });
    setLoanEntries((prev) => [entry, ...prev]);
    setLoanCloudSynced((prev) => prev || cloudSynced);
    setLoanAmount('');
    setLoanInstallment('');
    setLoanTitle('');
    setLoanNote('');
    setLoanSheetOpen(false);
    toast.success(
      isBn
        ? cloudSynced
          ? 'এন্ট্রি ক্লাউডে ও ডিভাইসে সেভ হয়েছে।'
          : 'এন্ট্রি ডিভাইসে সেভ হয়েছে (অফলাইন-নিরাপদ)।'
        : cloudSynced
          ? 'Entry saved to cloud and device.'
          : 'Entry saved locally (offline-safe).'
    );
  };

  const handleDeleteLoan = async (id: string) => {
    await deleteLoanLedgerEntry(userId, id, isDemoAccount);
    setLoanEntries((prev) => prev.filter((e) => e.id !== id));
    toast.success(isBn ? 'এন্ট্রি মুছে ফেলা হয়েছে।' : 'Entry deleted.');
  };

  // --- Handlers: Disputes ---
  const handleAddDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    const exp = Number(dispExpected);
    const paid = Number(dispPaid);
    if (!Number.isFinite(exp) || exp < 0 || !Number.isFinite(paid) || paid < 0) {
      toast.error(isBn ? 'সঠিক বেতনের অঙ্ক লিখুন।' : 'Enter valid expected and paid amounts.');
      return;
    }
    const proofDoc = vaultDocs.find((d) => d.id === dispProofId) ?? null;
    const { record, cloudSynced } = await addSalaryDispute({
      userId,
      isDemo: isDemoAccount,
      monthYear: dispMonth || getCurrentMonthYear(),
      expectedAmount: exp,
      paidAmount: paid,
      reasonCategory: dispReason,
      factoryNote: dispNote,
      proofDocId: proofDoc?.id ?? null,
      proofDocTitle: proofDoc?.title ?? null,
    });
    setDisputes((prev) => [record, ...prev]);
    setDisputeCloudSynced((prev) => prev || cloudSynced);
    setDispPaid('');
    setDispNote('');
    setDispProofId('');
    setDisputeSheetOpen(false);
    toast.success(
      isBn ? 'বেতন অমিল রেকর্ড সংরক্ষিত হয়েছে।' : 'Salary mismatch record saved.'
    );
  };

  const handleSendDisputeToSupport = (dispute: SalaryDisputeRecord) => {
    const composed = composeDisputeSupportTicket(dispute, language);
    void updateSalaryDisputeStatus({
      userId,
      disputeId: dispute.id,
      status: 'submitted',
      isDemo: isDemoAccount,
    });
    setDisputes((prev) =>
      prev.map((d) => (d.id === dispute.id ? { ...d, status: 'submitted' } : d))
    );
    navigate('/support?tab=support', {
      state: {
        prefillSubject: composed.subject,
        prefillMessage: composed.message,
        prefillPriority: dispute.difference_amount > 500 ? 'high' : 'normal',
      },
    });
  };

  // --- Handlers: Vault ---
  const handleSaveDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docFile) {
      toast.error(isBn ? 'একটি ছবি বা স্ক্রিনশট বেছে নিন।' : 'Please select an image file.');
      return;
    }
    setDocSaving(true);
    try {
      const saved = await saveVaultDocument({
        userId,
        title: docTitle || VAULT_CATEGORIES[docCategory][language],
        category: docCategory,
        monthYear: docMonth || null,
        note: docNote,
        file: docFile,
      });
      setVaultDocs((prev) => [saved, ...prev]);
      setDocTitle('');
      setDocNote('');
      setDocFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setUploadSheetOpen(false);
      toast.success(
        isBn
          ? 'ডকুমেন্ট অফলাইন ভল্টে সংরক্ষিত হয়েছে!'
          : 'Document saved to your offline vault!'
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : isBn
            ? 'ছবি সংরক্ষণ করা যায়নি।'
            : 'Unable to save image.'
      );
    } finally {
      setDocSaving(false);
    }
  };

  const handleDeleteDoc = async (id: string) => {
    const ok = await deleteVaultDocument(userId, id);
    if (ok) {
      setVaultDocs((prev) => prev.filter((d) => d.id !== id));
      if (previewDoc?.id === id) setPreviewDoc(null);
      toast.success(isBn ? 'ডকুমেন্ট মুছে ফেলা হয়েছে।' : 'Document removed.');
    }
  };

  // Select options
  const loanTypeOptions: ModernSelectOption[] = [
    { value: 'advance_taken', label: isBn ? 'বেতন অগ্রিম নেওয়া' : 'Advance Taken' },
    { value: 'loan_taken', label: isBn ? 'লোন / ধার নেওয়া' : 'Loan Taken' },
    { value: 'installment_paid', label: isBn ? 'কিস্তি পরিশোধ / কর্তন' : 'Installment Paid' },
  ];

  const disputeReasonOptions: ModernSelectOption[] = Object.entries(DISPUTE_REASON_LABELS).map(
    ([value, labels]) => ({ value, label: labels[language] })
  );

  const vaultCategoryOptions: ModernSelectOption[] = Object.entries(VAULT_CATEGORIES).map(
    ([value, labels]) => ({ value, label: labels[language] })
  );

  const vaultProofOptions: ModernSelectOption[] = [
    { value: '', label: isBn ? 'কোনো প্রমাণ সংযুক্ত নয় (ঐচ্ছিক)' : 'No proof attached (optional)' },
    ...vaultDocs.map((d) => ({
      value: d.id,
      label: d.title,
      subtitle: `${VAULT_CATEGORIES[d.category][language]} · ${formatFileSize(d.sizeBytes)}`,
    })),
  ];

  const paydayOptions: ModernSelectOption[] = Array.from({ length: 28 }, (_, i) => i + 1).map(
    (d) => ({
      value: String(d),
      label: isBn
        ? `প্রতি মাসের ${formatNumberLocalized(d, language)} তারিখ`
        : `Day ${d} of every month`,
    })
  );

  const liveDiffPreview =
    dispExpected.trim() !== '' && dispPaid.trim() !== ''
      ? computeSalaryDifference(Number(dispExpected), Number(dispPaid))
      : null;

  return (
    <div className="space-y-4 pb-6">
      {/* Header */}
      <header className="px-1">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-chip bg-[#0C0E12] text-[#B8FF35] shadow-xs"
            aria-hidden="true"
          >
            <FolderLock className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)] leading-tight truncate">
              {isBn ? 'ভল্ট, লোন ও মাইলফলক' : 'Vault, Loans & Milestones'}
            </h1>
            <p className="mt-0.5 text-xs sm:text-[13px] font-medium text-[var(--text-muted)] leading-relaxed">
              {isBn
                ? 'অগ্রিম কিস্তি, বেতন অমিল প্রমাণ, পে-স্লিপ ভল্ট ও ৫% ইনক্রিমেন্ট হিসাব'
                : 'Advance ledger, salary disputes, offline document vault & 5% increment tracker'}
            </p>
          </div>
        </div>
      </header>

      {/* Segmented Tabs */}
      <div
        role="tablist"
        aria-label={isBn ? 'কর্মী টুলস বিভাগ' : 'Worker tools sections'}
        className="grid grid-cols-2 sm:grid-cols-4 gap-1 rounded-card glossy-subcard p-1"
      >
        {(
          [
            { key: 'loans', label: isBn ? 'লোন ও অগ্রিম' : 'Loans', icon: Landmark },
            { key: 'disputes', label: isBn ? 'বেতন অমিল' : 'Disputes', icon: Scale },
            { key: 'vault', label: isBn ? 'ডকুমেন্ট ভল্ট' : 'Vault', icon: FolderLock },
            { key: 'milestones', label: isBn ? 'ইনক্রিমেন্ট' : 'Milestones', icon: TrendingUp },
          ] as Array<{
            key: ToolsTab;
            label: string;
            icon: React.ComponentType<{ className?: string }>;
          }>
        ).map(({ key, label, icon: Icon }) => {
          const isActive = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(key)}
              className={`relative min-h-[44px] rounded-control px-2.5 py-2 text-xs sm:text-[13px] font-bold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                isActive
                  ? 'text-[#B8FF35] dark:text-[#0C0E12]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="worker-tools-active-tab"
                  transition={{ type: 'spring', stiffness: 620, damping: 38, mass: 0.7 }}
                  className="absolute inset-0 rounded-control bg-[#0C0E12] dark:bg-[#B8FF35]"
                  aria-hidden="true"
                />
              )}
              <Icon className="relative z-10 h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="relative z-10 truncate">{label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: ADVANCE & LOAN LEDGER */}
      {activeTab === 'loans' && (
        <div className="space-y-3.5">
          <div className="rounded-card glossy-card p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-[var(--text-muted)]">
                  {isBn ? 'বাকি পরিশোধযোগ্য ব্যালেন্স' : 'Remaining Balance'}
                </p>
                <p className="mt-1 text-3xl font-extrabold tracking-tight text-[var(--text-primary)] tabular-nums">
                  {formatCurrencyBDT(loanSummary.remainingBalance, language)}
                </p>
                <p className="mt-1 text-[11px] font-medium text-[var(--text-muted)] flex items-center gap-1.5">
                  {!loanCloudSynced && <CloudOff className="h-3.5 w-3.5 shrink-0" />}
                  <span>
                    {loanCloudSynced
                      ? isBn
                        ? 'ক্লাউড ও ডিভাইসে সিঙ্ক করা'
                        : 'Synced to cloud & device'
                      : isBn
                        ? 'ডিভাইসে অফলাইন-নিরাপদ সংরক্ষিত'
                        : 'Saved locally (offline-safe)'}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLoanSheetOpen(true)}
                className="btn-sm shrink-0 liquid-neon-btn px-3.5 min-h-[44px] inline-flex items-center gap-1.5"
              >
                <Plus className="h-4 w-4" />
                <span>{isBn ? 'নতুন এন্ট্রি' : 'Add Entry'}</span>
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="text-[var(--text-secondary)]">
                  {isBn ? 'পরিশোধের অগ্রগতি' : 'Repayment Progress'}
                </span>
                <span className="text-accent-neon tabular-nums">
                  {formatNumberLocalized(loanSummary.repaidPercent, language)}%
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-[var(--bg-surface-2)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#75E900] dark:bg-[#B8FF35] transition-[width] duration-200"
                  style={{ width: `${loanSummary.repaidPercent}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
              <div>
                <p className="text-[11px] text-[var(--text-muted)] font-semibold">
                  {isBn ? 'মোট নেওয়া' : 'Total Taken'}
                </p>
                <p className="mt-0.5 text-sm font-bold text-[var(--text-primary)] tabular-nums">
                  {formatCurrencyBDT(loanSummary.totalTaken, language)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--text-muted)] font-semibold">
                  {isBn ? 'মোট পরিশোধ' : 'Total Repaid'}
                </p>
                <p className="mt-0.5 text-sm font-bold text-accent-neon tabular-nums">
                  {formatCurrencyBDT(loanSummary.totalRepaid, language)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--text-muted)] font-semibold">
                  {isBn ? 'আনুমানিক কিস্তি' : 'Est. Left'}
                </p>
                <p className="mt-0.5 text-sm font-bold text-[var(--text-primary)] tabular-nums">
                  {loanSummary.estimatedMonthsLeft !== null
                    ? isBn
                      ? `${formatNumberLocalized(loanSummary.estimatedMonthsLeft, language)} মাস`
                      : `${loanSummary.estimatedMonthsLeft} mo`
                    : '—'}
                </p>
              </div>
            </div>
          </div>

          {loanEntries.length === 0 ? (
            <div className="rounded-card border border-dashed border-[var(--border-strong)] p-8 text-center space-y-2">
              <Wallet className="mx-auto h-6 w-6 text-[var(--text-muted)]" />
              <p className="text-sm font-bold text-[var(--text-primary)]">
                {isBn ? 'কোনো অগ্রিম বা লোনের হিসাব নেই' : 'No advance or loan entries yet'}
              </p>
              <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">
                {isBn
                  ? 'কারখানা থেকে অগ্রিম নিলে বা মাসিক কিস্তি কাটলে এখানে লিখে রাখুন—অফলাইনেও হিসাব ঠিক থাকবে।'
                  : 'Track advances taken and monthly deductions cleanly—works fully offline.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {loanEntries.map((item) => {
                const isRepay = item.entry_type === 'installment_paid';
                return (
                  <div
                    key={item.id}
                    className="rounded-card glossy-card px-4 py-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-[var(--text-primary)] truncate">
                        {item.title}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[var(--text-muted)] tabular-nums">
                        {formatDateLocalized(item.entry_date, language)}
                        {item.monthly_installment
                          ? isBn
                            ? ` · মাসিক কিস্তি ${formatCurrencyBDT(item.monthly_installment, language)}`
                            : ` · Monthly ${formatCurrencyBDT(item.monthly_installment, language)}`
                          : ''}
                      </p>
                      {item.note && (
                        <p className="mt-1 text-xs text-[var(--text-secondary)] line-clamp-2">
                          {item.note}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-sm font-extrabold tabular-nums ${
                          isRepay ? 'text-accent-neon' : 'text-[#FF8A24]'
                        }`}
                      >
                        {isRepay ? '−' : '+'}
                        {formatCurrencyBDT(item.amount, language)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleDeleteLoan(item.id)}
                        aria-label={isBn ? 'মুছুন' : 'Delete'}
                        className="h-10 w-10 rounded-control flex items-center justify-center text-[var(--text-muted)] hover:text-[#FF4545] hover:bg-[#FF4545]/10"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: SALARY MISMATCH & DISPUTES */}
      {activeTab === 'disputes' && (
        <div className="space-y-3.5">
          <div className="rounded-card glossy-card p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-[var(--text-muted)]">
                  {isBn ? 'চলমান বেতন অমিল (বকেয়া পার্থক্য)' : 'Open Salary Shortfall'}
                </p>
                <p className="mt-1 text-3xl font-extrabold tracking-tight text-[#FF8A24] tabular-nums">
                  {formatCurrencyBDT(disputeSummary.openShortfall, language)}
                </p>
                <p className="mt-1 text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
                  {!disputeCloudSynced && <CloudOff className="h-3.5 w-3.5 shrink-0" />}
                  <span>
                    {isBn
                      ? `মোট ${formatNumberLocalized(disputeSummary.openCount, language)}টি খোলা · ${formatNumberLocalized(disputeSummary.resolvedCount, language)}টি সমাধান`
                      : `${disputeSummary.openCount} open · ${disputeSummary.resolvedCount} resolved`}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDisputeSheetOpen(true)}
                className="btn-sm shrink-0 liquid-neon-btn px-3.5 min-h-[44px] inline-flex items-center gap-1.5"
              >
                <Plus className="h-4 w-4" />
                <span>{isBn ? 'অমিল যোগ করুন' : 'Log Mismatch'}</span>
              </button>
            </div>
          </div>

          {disputes.length === 0 ? (
            <div className="rounded-card border border-dashed border-[var(--border-strong)] p-8 text-center space-y-2">
              <Scale className="mx-auto h-6 w-6 text-[var(--text-muted)]" />
              <p className="text-sm font-bold text-[var(--text-primary)]">
                {isBn ? 'কোনো বেতন অমিল রেকর্ড নেই' : 'No salary mismatches logged'}
              </p>
              <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">
                {isBn
                  ? 'কারখানার দেওয়া বেতন অ্যাপের হিসাবের চেয়ে কম হলে প্রমাণসহ সংরক্ষণ করুন এবং এক ক্লিকে সাপোর্টে পাঠান।'
                  : 'Compare app calculations vs factory payouts, attach vault proof, and send to Support in one tap.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {disputes.map((d) => {
                const isShortfall = d.difference_amount > 0;
                const isResolved = d.status === 'resolved';
                return (
                  <div key={d.id} className="rounded-card glossy-card p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[var(--text-primary)]">
                          {d.month_year} · {DISPUTE_REASON_LABELS[d.reason_category][language]}
                        </p>
                        <p className="mt-1 text-xs text-[var(--text-secondary)] tabular-nums">
                          {isBn ? 'প্রাপ্য:' : 'Expected:'} {formatCurrencyBDT(d.expected_amount, language)} ·{' '}
                          {isBn ? 'প্রাপ্ত:' : 'Paid:'} {formatCurrencyBDT(d.paid_amount, language)}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 text-sm font-extrabold tabular-nums ${
                          isResolved
                            ? 'text-accent-neon'
                            : isShortfall
                              ? 'text-[#FF4545]'
                              : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {isShortfall ? '−' : '+'}
                        {formatCurrencyBDT(Math.abs(d.difference_amount), language)}
                      </span>
                    </div>

                    {d.proof_doc_title && (
                      <p className="text-[11px] font-semibold text-accent-neon flex items-center gap-1.5">
                        <FileText className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          {isBn ? 'প্রমাণ:' : 'Proof:'} {d.proof_doc_title}
                        </span>
                      </p>
                    )}

                    {d.factory_note && (
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                        {d.factory_note}
                      </p>
                    )}

                    <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-2">
                      {!isResolved && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleSendDisputeToSupport(d)}
                            className="btn-xs min-h-[38px] liquid-neon-btn px-3 inline-flex items-center gap-1.5"
                          >
                            <Send className="h-3.5 w-3.5" />
                            <span>{isBn ? 'সাপোর্টে পাঠান' : 'Send to Support'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void updateSalaryDisputeStatus({
                                userId,
                                disputeId: d.id,
                                status: 'resolved',
                                isDemo: isDemoAccount,
                              });
                              setDisputes((prev) =>
                                prev.map((x) => (x.id === d.id ? { ...x, status: 'resolved' } : x))
                              );
                            }}
                            className="btn-xs min-h-[38px] glossy-subcard px-3 inline-flex items-center gap-1.5 text-[var(--text-primary)]"
                          >
                            <span
                              className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#7CE600] dark:bg-[#B8FF35] text-[#0C0E12] border border-[#67C500] dark:border-[#9BE01C]"
                              aria-hidden="true"
                            >
                              <Check className="h-2.5 w-2.5 stroke-[3]" />
                            </span>
                            <span>{isBn ? 'সমাধান হয়েছে' : 'Mark Resolved'}</span>
                          </button>
                        </>
                      )}
                      {isResolved && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-accent-neon">
                          <span
                            className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#7CE600] dark:bg-[#B8FF35] text-[#0C0E12] border border-[#67C500] dark:border-[#9BE01C]"
                            aria-hidden="true"
                          >
                            <Check className="h-2.5 w-2.5 stroke-[3]" />
                          </span>
                          <span>{isBn ? 'সমাধানকৃত' : 'Resolved'}</span>
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          void deleteSalaryDispute(userId, d.id, isDemoAccount);
                          setDisputes((prev) => prev.filter((x) => x.id !== d.id));
                        }}
                        aria-label={isBn ? 'মুছুন' : 'Delete'}
                        className="ml-auto h-9 w-9 rounded-control flex items-center justify-center text-[var(--text-muted)] hover:text-[#FF4545] hover:bg-[#FF4545]/10"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: OFFLINE DOCUMENT VAULT */}
      {activeTab === 'vault' && (
        <div className="space-y-3.5">
          <div className="rounded-card glossy-card p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-[var(--text-primary)]">
                {isBn ? 'অফলাইন পে-স্লিপ ও ডকুমেন্ট ভল্ট' : 'Offline PaySlip & Document Vault'}
              </p>
              <p className="mt-0.5 text-xs text-[var(--text-muted)] tabular-nums">
                {isBn
                  ? `${formatNumberLocalized(vaultTotals.count, language)}টি ছবি · ${formatFileSize(vaultTotals.totalBytes)} (শুধু আপনার ডিভাইসে নিরাপদ)`
                  : `${vaultTotals.count} saved photos · ${formatFileSize(vaultTotals.totalBytes)} (stored offline on this device)`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setUploadSheetOpen(true)}
              className="btn-sm shrink-0 liquid-neon-btn px-3.5 min-h-[44px] inline-flex items-center gap-1.5"
            >
              <Camera className="h-4 w-4" />
              <span>{isBn ? 'ছবি যোগ করুন' : 'Add Photo'}</span>
            </button>
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setVaultFilter('all')}
              className={`shrink-0 min-h-[38px] rounded-control px-3 text-xs font-bold border transition-colors ${
                vaultFilter === 'all'
                  ? 'bg-[#0C0E12] text-[#B8FF35] border-[#B8FF35]/50 dark:bg-[#B8FF35] dark:text-[#0C0E12]'
                  : 'glossy-subcard text-[var(--text-secondary)]'
              }`}
            >
              {isBn ? 'সব' : 'All'} ({formatNumberLocalized(vaultDocs.length, language)})
            </button>
            {Object.entries(VAULT_CATEGORIES).map(([key, labels]) => (
              <button
                key={key}
                type="button"
                onClick={() => setVaultFilter(key)}
                className={`shrink-0 min-h-[38px] rounded-control px-3 text-xs font-bold border transition-colors whitespace-nowrap ${
                  vaultFilter === key
                    ? 'bg-[#0C0E12] text-[#B8FF35] border-[#B8FF35]/50 dark:bg-[#B8FF35] dark:text-[#0C0E12]'
                    : 'glossy-subcard text-[var(--text-secondary)]'
                }`}
              >
                {labels[language]}
              </button>
            ))}
          </div>

          {vaultLoading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-44 rounded-card bg-[var(--bg-surface-2)] animate-pulse" />
              ))}
            </div>
          ) : filteredVaultDocs.length === 0 ? (
            <div className="rounded-card border border-dashed border-[var(--border-strong)] p-8 text-center space-y-2">
              <ImageIcon className="mx-auto h-6 w-6 text-[var(--text-muted)]" />
              <p className="text-sm font-bold text-[var(--text-primary)]">
                {isBn ? 'ভল্টে কোনো ছবি সংরক্ষিত নেই' : 'No documents in your vault yet'}
              </p>
              <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">
                {isBn
                  ? 'মাসিক পেপার পে-স্লিপ, হাজিরা কার্ড বা বোনাস রশিদের ছবি তুলে রাখুন—ইন্টারনেট ছাড়াই যেকোনো সময় দেখতে পারবেন।'
                  : 'Save compressed photos of paper payslips, attendance cards, or receipts—accessible anytime offline.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {filteredVaultDocs.map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => setPreviewDoc(doc)}
                  className="rounded-card glossy-card overflow-hidden text-left hover:border-[var(--border-strong)] transition-colors"
                >
                  <div className="aspect-[4/3] w-full bg-[#0C0E12] overflow-hidden">
                    <img
                      src={doc.dataUrl}
                      alt={doc.title}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="p-3 space-y-0.5">
                    <p className="text-xs font-bold text-[var(--text-primary)] truncate">
                      {doc.title}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)] truncate tabular-nums">
                      {VAULT_CATEGORIES[doc.category][language]} · {formatFileSize(doc.sizeBytes)}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: CAREER MILESTONES & INCREMENT TRACKER */}
      {activeTab === 'milestones' && (
        <div className="space-y-3.5">
          <div className="rounded-card glossy-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-chip bg-[#0C0E12] text-[#B8FF35]">
                  <Award className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-xs font-bold text-[var(--text-muted)]">
                    {isBn ? 'মোট চাকরির মেয়াদ' : 'Total Service Tenure'}
                  </p>
                  <p className="text-xl font-extrabold text-[var(--text-primary)] tabular-nums">
                    {milestones.hasValidJoinDate
                      ? isBn
                        ? `${formatNumberLocalized(milestones.serviceYears, language)} বছর ${formatNumberLocalized(milestones.serviceMonths, language)} মাস ${formatNumberLocalized(milestones.serviceDays, language)} দিন`
                        : `${milestones.serviceYears}y ${milestones.serviceMonths}m ${milestones.serviceDays}d`
                      : isBn
                        ? 'যোগদানের তারিখ যোগ করুন'
                        : 'Add joining date in Profile'}
                  </p>
                </div>
              </div>
              {!milestones.hasValidJoinDate && (
                <button
                  type="button"
                  onClick={() => navigate('/profile')}
                  className="btn-sm liquid-neon-btn px-3.5 min-h-[40px]"
                >
                  {isBn ? 'প্রোফাইল আপডেট' : 'Update Profile'}
                </button>
              )}
            </div>

            {milestones.hasValidJoinDate && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-[var(--border-subtle)]">
                {/* 5% Annual Increment */}
                <div className="rounded-card glossy-subcard p-4 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-accent-neon">
                    <TrendingUp className="h-4 w-4" />
                    <span>{isBn ? 'পরবর্তী ৫% বার্ষিক ইনক্রিমেন্ট' : 'Next 5% Annual Increment'}</span>
                  </div>
                  <p className="text-2xl font-extrabold text-[var(--text-primary)] tabular-nums">
                    {milestones.daysUntilNextIncrement !== null
                      ? isBn
                        ? `${formatNumberLocalized(milestones.daysUntilNextIncrement, language)} দিন বাকি`
                        : `${milestones.daysUntilNextIncrement} days left`
                      : '—'}
                  </p>
                  <p className="text-xs text-[var(--text-muted)] tabular-nums">
                    {milestones.nextIncrementDateIso
                      ? formatDateLocalized(milestones.nextIncrementDateIso, language)
                      : ''}
                    {milestones.estimatedMonthlyRaiseBdt
                      ? isBn
                        ? ` · সম্ভাব্য বৃদ্ধি +${formatCurrencyBDT(milestones.estimatedMonthlyRaiseBdt, language)}/মাস`
                        : ` · Est. +${formatCurrencyBDT(milestones.estimatedMonthlyRaiseBdt, language)}/mo`
                      : ''}
                  </p>
                </div>

                {/* Eid / Festival Bonus Readiness */}
                <div className="rounded-card glossy-subcard p-4 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-accent-neon">
                    <Gift className="h-4 w-4" aria-hidden="true" />
                    <span>{isBn ? 'ঈদ / উৎসব বোনাস যোগ্যতা' : 'Eid / Festival Bonus Tier'}</span>
                  </div>
                  <p className="text-2xl font-extrabold text-[var(--text-primary)] tabular-nums">
                    {formatNumberLocalized(milestones.eidBonusPercentOfBasic, language)}%{' '}
                    <span className="text-xs font-bold text-[var(--text-muted)]">
                      {isBn ? 'বেসিকের' : 'of Basic'}
                    </span>
                  </p>
                  <p className="text-xs text-[var(--text-muted)] tabular-nums">
                    {milestones.eidBonusTier === 'full'
                      ? isBn
                        ? `পূর্ণ বোনাস (~${formatCurrencyBDT(milestones.estimatedEidBonusBdt, language)})`
                        : `Full bonus (~${formatCurrencyBDT(milestones.estimatedEidBonusBdt, language)})`
                      : milestones.eidBonusTier === 'partial'
                        ? isBn
                          ? `আংশিক বোনাস (~${formatCurrencyBDT(milestones.estimatedEidBonusBdt, language)})`
                          : `Partial bonus (~${formatCurrencyBDT(milestones.estimatedEidBonusBdt, language)})`
                        : isBn
                          ? '৬ মাস পূর্ণ হলে সাধারণত বোনাস প্রযোজ্য'
                          : 'Typically eligible after 6 months'}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Payday Countdown */}
          <div className="rounded-card glossy-card p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-chip bg-[#0C0E12] text-[#B8FF35]">
                  <CalendarClock className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-xs font-bold text-[var(--text-muted)]">
                    {isBn ? 'পরবর্তী বেতন দিবস কাউন্টডাউন' : 'Next Payday Countdown'}
                  </p>
                  <p className="text-xl font-extrabold text-[var(--text-primary)] tabular-nums">
                    {isBn
                      ? `${formatNumberLocalized(milestones.daysUntilPayday ?? 0, language)} দিন বাকি (${formatDateLocalized(milestones.nextPaydayDateIso ?? getTodayIsoDate(), language)})`
                      : `${milestones.daysUntilPayday ?? 0} days (${formatDateLocalized(milestones.nextPaydayDateIso ?? getTodayIsoDate(), language)})`}
                  </p>
                </div>
              </div>
              <div className="w-full sm:w-52">
                <ModernSelect
                  value={String(paydayDay)}
                  onChange={(v) => handlePaydayChange(Number(v))}
                  options={paydayOptions}
                  ariaLabel={isBn ? 'বেতন দিবস নির্বাচন' : 'Select payday'}
                />
              </div>
            </div>
            <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
              {isBn
                ? 'বাংলাদেশ শ্রম আইন ধারা ১২৩ অনুযায়ী পরবর্তী মাসের ৭ কর্মদিবসের মধ্যে বেতন পরিশোধের নিয়ম রয়েছে।'
                : 'Under Bangladesh Labor Act Sec. 123, wages are payable within 7 working days after the wage period.'}
            </p>
          </div>

          {/* Gratuity Readiness */}
          <div className="rounded-card glossy-card p-5 space-y-3.5">
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                {isBn ? 'গ্র্যাচুইটি (সার্ভিস বেনিফিট) অগ্রগতি' : 'Gratuity Eligibility Progress'}
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                {isBn
                  ? '৫ বছর পর ৩০ দিন/বছর এবং ১০ বছর পর ৪৫ দিন/বছর বেসিক হারে হিসাব।'
                  : '30 days basic/year after 5 years, 45 days basic/year after 10 years.'}
              </p>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <div className="flex justify-between text-xs font-bold">
                  <span className="text-[var(--text-secondary)]">
                    {isBn ? '৫ বছর মাইলফলক' : '5-Year Milestone'}
                  </span>
                  <span className="text-accent-neon tabular-nums">
                    {formatNumberLocalized(milestones.gratuity5yrProgressPercent, language)}%
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[var(--bg-surface-2)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#75E900] dark:bg-[#B8FF35]"
                    style={{ width: `${milestones.gratuity5yrProgressPercent}%` }}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs font-bold">
                  <span className="text-[var(--text-secondary)]">
                    {isBn ? '১০ বছর মাইলফলক' : '10-Year Milestone'}
                  </span>
                  <span className="text-accent-neon tabular-nums">
                    {formatNumberLocalized(milestones.gratuity10yrProgressPercent, language)}%
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[var(--bg-surface-2)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#75E900] dark:bg-[#B8FF35]"
                    style={{ width: `${milestones.gratuity10yrProgressPercent}%` }}
                  />
                </div>
              </div>
            </div>

            {milestones.estimatedGratuityBdt > 0 && (
              <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-sm">
                <span className="font-semibold text-[var(--text-secondary)]">
                  {isBn ? 'আনুমানিক গ্র্যাচুইটি প্রাপ্য' : 'Estimated Gratuity Value'}
                </span>
                <span className="font-extrabold text-accent-neon tabular-nums">
                  {formatCurrencyBDT(milestones.estimatedGratuityBdt, language)}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* BottomSheet: Add Loan / Advance Entry */}
      <BottomSheet
        isOpen={loanSheetOpen}
        onClose={() => setLoanSheetOpen(false)}
        title={isBn ? 'অগ্রিম / লোন বা কিস্তি যোগ করুন' : 'Add Advance / Loan Entry'}
        historyId="worker-loan-entry"
        onRestore={() => setLoanSheetOpen(true)}
      >
        <form onSubmit={handleAddLoan} className="space-y-3.5">
          <div className="space-y-1">
            <label className="text-xs font-bold text-[var(--text-secondary)]">
              {isBn ? 'ধরন' : 'Entry Type'}
            </label>
            <ModernSelect
              value={loanType}
              onChange={(v) => setLoanType(v as LoanEntryType)}
              options={loanTypeOptions}
              ariaLabel={isBn ? 'এন্ট্রির ধরন' : 'Entry type'}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-bold text-[var(--text-secondary)]">
                {isBn ? 'টাকার পরিমাণ (৳)' : 'Amount (BDT)'}
              </label>
              <div className="relative">
                <input
                  type="number"
                  min={1}
                  required
                  value={loanAmount}
                  onChange={(e) => setLoanAmount(e.target.value)}
                  placeholder="2000"
                  className={`app-input pr-9 tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                />
                {hasFilledValue(loanAmount) && <FilledCheckBadge />}
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-[var(--text-secondary)]">
                {isBn ? 'তারিখ' : 'Date'}
              </label>
              <input
                type="date"
                value={loanDate}
                onChange={(e) => setLoanDate(e.target.value)}
                className="app-input tabular-nums"
              />
            </div>
          </div>
          {loanType !== 'installment_paid' && (
            <div className="space-y-1">
              <label className="text-xs font-bold text-[var(--text-secondary)]">
                {isBn ? 'মাসিক কিস্তির হার (ঐচ্ছিক)' : 'Monthly Installment (Optional)'}
              </label>
              <div className="relative">
                <input
                  type="number"
                  min={0}
                  value={loanInstallment}
                  onChange={(e) => setLoanInstallment(e.target.value)}
                  placeholder="500"
                  className={`app-input pr-9 tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                />
                {hasFilledValue(loanInstallment) && <FilledCheckBadge />}
              </div>
            </div>
          )}
          <div className="space-y-1">
            <label className="text-xs font-bold text-[var(--text-secondary)]">
              {isBn ? 'শিরোনাম / বিবরণ' : 'Title'}
            </label>
            <div className="relative">
              <input
                type="text"
                value={loanTitle}
                onChange={(e) => setLoanTitle(e.target.value)}
                placeholder={isBn ? 'যেমন: ঈদ অগ্রিম' : 'e.g. Eid Salary Advance'}
                className="app-input pr-9"
              />
              {hasFilledValue(loanTitle) && <FilledCheckBadge />}
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-bold text-[var(--text-secondary)]">
              {isBn ? 'নোট (ঐচ্ছিক)' : 'Note (Optional)'}
            </label>
            <div className="relative">
              <textarea
                rows={2}
                value={loanNote}
                onChange={(e) => setLoanNote(e.target.value)}
                className="app-input py-2.5 pr-9"
              />
              {hasFilledValue(loanNote) && <FilledCheckBadge positionClass="top-3 right-2.5" />}
            </div>
          </div>
          <button type="submit" className="btn-md w-full liquid-neon-btn py-3">
            {isBn ? 'সংরক্ষণ করুন' : 'Save Entry'}
          </button>
        </form>
      </BottomSheet>

      {/* BottomSheet: Log Salary Mismatch / Dispute */}
      <BottomSheet
        isOpen={disputeSheetOpen}
        onClose={() => setDisputeSheetOpen(false)}
        title={isBn ? 'বেতন অমিল রেকর্ড করুন' : 'Log Salary Mismatch'}
        historyId="worker-dispute-entry"
        onRestore={() => setDisputeSheetOpen(true)}
      >
        <form onSubmit={handleAddDispute} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-bold text-[var(--text-secondary)]">
                {isBn ? 'মাস' : 'Month'}
              </label>
              <input
                type="month"
                required
                value={dispMonth}
                onChange={(e) => setDispMonth(e.target.value)}
                className="app-input tabular-nums"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-[var(--text-secondary)]">
                {isBn ? 'কারণ' : 'Reason'}
              </label>
              <ModernSelect
                value={dispReason}
                onChange={(v) => setDispReason(v as SalaryDisputeRecord['reason_category'])}
                options={disputeReasonOptions}
                ariaLabel={isBn ? 'অমিলের কারণ' : 'Mismatch reason'}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-bold text-[var(--text-secondary)]">
                {isBn ? 'অ্যাপের হিসাব (৳)' : 'Expected (BDT)'}
              </label>
              <div className="relative">
                <input
                  type="number"
                  min={0}
                  required
                  value={dispExpected}
                  onChange={(e) => setDispExpected(e.target.value)}
                  placeholder="14500"
                  className={`app-input pr-9 tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                />
                {hasFilledValue(dispExpected) && <FilledCheckBadge />}
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-[var(--text-secondary)]">
                {isBn ? 'কারখানা দিয়েছে (৳)' : 'Factory Paid (BDT)'}
              </label>
              <div className="relative">
                <input
                  type="number"
                  min={0}
                  required
                  value={dispPaid}
                  onChange={(e) => setDispPaid(e.target.value)}
                  placeholder="13800"
                  className={`app-input pr-9 tabular-nums ${NO_SPINNER_INPUT_CLASS}`}
                />
                {hasFilledValue(dispPaid) && <FilledCheckBadge />}
              </div>
            </div>
          </div>

          {liveDiffPreview !== null && (
            <div className="rounded-control glossy-subcard px-3.5 py-2.5 flex items-center justify-between text-xs font-bold">
              <span className="text-[var(--text-secondary)] flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 text-[#FF8A24]" />
                <span>
                  {liveDiffPreview > 0
                    ? isBn
                      ? 'কম পাওয়া গেছে'
                      : 'Shortfall'
                    : liveDiffPreview < 0
                      ? isBn
                        ? 'বেশি পাওয়া গেছে'
                        : 'Overpaid'
                      : isBn
                        ? 'কোনো পার্থক্য নেই'
                        : 'Exact Match'}
                </span>
              </span>
              <span className="tabular-nums text-[var(--text-primary)]">
                {formatCurrencyBDT(Math.abs(liveDiffPreview), language)}
              </span>
            </div>
          )}

          <div className="space-y-1">
            <label className="text-xs font-bold text-[var(--text-secondary)]">
              {isBn ? 'ভল্ট থেকে প্রমাণ সংযুক্ত (ঐচ্ছিক)' : 'Attach Proof from Vault (Optional)'}
            </label>
            <ModernSelect
              value={dispProofId}
              onChange={setDispProofId}
              options={vaultProofOptions}
              ariaLabel={isBn ? 'প্রমাণ নির্বাচন' : 'Select proof document'}
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-[var(--text-secondary)]">
              {isBn ? 'বিস্তারিত নোট' : 'Details / Note'}
            </label>
            <div className="relative">
              <textarea
                rows={3}
                value={dispNote}
                onChange={(e) => setDispNote(e.target.value)}
                placeholder={
                  isBn
                    ? 'যেমন: ৫ ঘণ্টার ওটি এবং ১ দিনের টিফিন বিল কম দেওয়া হয়েছে...'
                    : 'e.g. 5 hours of OT and 1 snack allowance missing...'
                }
                className="app-input py-2.5 pr-9"
              />
              {hasFilledValue(dispNote) && <FilledCheckBadge positionClass="top-3 right-2.5" />}
            </div>
          </div>

          <button type="submit" className="btn-md w-full liquid-neon-btn py-3">
            {isBn ? 'অমিল সংরক্ষণ করুন' : 'Save Mismatch Record'}
          </button>
        </form>
      </BottomSheet>

      {/* BottomSheet: Upload Vault Document */}
      <BottomSheet
        isOpen={uploadSheetOpen}
        onClose={() => setUploadSheetOpen(false)}
        title={isBn ? 'ভল্টে ছবি সংরক্ষণ করুন' : 'Save Photo to Offline Vault'}
        historyId="worker-vault-upload"
        onRestore={() => setUploadSheetOpen(true)}
      >
        <form onSubmit={handleSaveDoc} className="space-y-3.5">
          <div className="space-y-1">
            <label className="text-xs font-bold text-[var(--text-secondary)]">
              {isBn ? 'ডকুমেন্টের ছবি (ক্যামেরা/গ্যালারি)' : 'Document Photo'}
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => setDocFile(e.target.files?.[0] ?? null)}
              className="app-input py-2.5 text-xs"
            />
            {docFile && (
              <p className="text-[11px] text-accent-neon font-semibold">
                {docFile.name} ({formatFileSize(docFile.size)})
              </p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-bold text-[var(--text-secondary)]">
                {isBn ? 'ধরন' : 'Category'}
              </label>
              <ModernSelect
                value={docCategory}
                onChange={(v) => setDocCategory(v as VaultDocCategory)}
                options={vaultCategoryOptions}
                ariaLabel={isBn ? 'ডকুমেন্টের ধরন' : 'Document category'}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-[var(--text-secondary)]">
                {isBn ? 'মাস (ঐচ্ছিক)' : 'Month (Optional)'}
              </label>
              <input
                type="month"
                value={docMonth}
                onChange={(e) => setDocMonth(e.target.value)}
                className="app-input tabular-nums"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-bold text-[var(--text-secondary)]">
              {isBn ? 'শিরোনাম' : 'Title'}
            </label>
            <div className="relative">
              <input
                type="text"
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                placeholder={isBn ? 'যেমন: ডিসেম্বর পে-স্লিপ' : 'e.g. December PaySlip'}
                className="app-input pr-9"
              />
              {hasFilledValue(docTitle) && <FilledCheckBadge />}
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-bold text-[var(--text-secondary)]">
              {isBn ? 'নোট (ঐচ্ছিক)' : 'Note (Optional)'}
            </label>
            <div className="relative">
              <textarea
                rows={2}
                value={docNote}
                onChange={(e) => setDocNote(e.target.value)}
                className="app-input py-2.5 pr-9"
              />
              {hasFilledValue(docNote) && <FilledCheckBadge positionClass="top-3 right-2.5" />}
            </div>
          </div>
          <button
            type="submit"
            disabled={docSaving || !docFile}
            aria-busy={docSaving}
            className={`btn-md w-full liquid-neon-btn py-3 flex items-center justify-center disabled:opacity-50 ${
              docSaving ? 'btn-loading-active' : ''
            }`}
          >
            <ActionLoadingContent
              loading={docSaving}
              loadingText={isBn ? 'সংরক্ষণ হচ্ছে' : 'Saving'}
            >
              {isBn ? 'অফলাইন ভল্টে সেভ করুন' : 'Save to Offline Vault'}
            </ActionLoadingContent>
          </button>
        </form>
      </BottomSheet>

      {/* BottomSheet: Fullscreen Document Preview */}
      <BottomSheet
        isOpen={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        title={previewDoc?.title ?? ''}
        historyId="worker-vault-preview"
        onRestore={() => {
          if (previewDoc) setPreviewDoc(previewDoc);
        }}
      >
        {previewDoc && (
          <div className="space-y-3.5">
            <div className="rounded-card overflow-hidden border border-[var(--border-subtle)] bg-[#0C0E12]">
              <img
                src={previewDoc.dataUrl}
                alt={previewDoc.title}
                className="w-full max-h-[60vh] object-contain"
              />
            </div>
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)] tabular-nums">
              <span>
                {VAULT_CATEGORIES[previewDoc.category][language]}
                {previewDoc.monthYear ? ` · ${previewDoc.monthYear}` : ''}
              </span>
              <span>{formatFileSize(previewDoc.sizeBytes)}</span>
            </div>
            {previewDoc.note && (
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                {previewDoc.note}
              </p>
            )}
            <div className="flex items-center gap-2 pt-2 border-t border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => void handleDeleteDoc(previewDoc.id)}
                className="btn-sm liquid-red-btn flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5"
              >
                <Trash2 className="h-4 w-4" />
                <span>{isBn ? 'মুছে ফেলুন' : 'Delete Document'}</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="btn-sm flex-1 glossy-subcard text-[var(--text-primary)] min-h-[42px] inline-flex items-center justify-center gap-1.5"
              >
                <X className="h-4 w-4" />
                <span>{isBn ? 'বন্ধ করুন' : 'Close'}</span>
              </button>
            </div>
          </div>
        )}
      </BottomSheet>
    </div>
  );
};
