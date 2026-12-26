export type LoanEntryType = 'advance_taken' | 'loan_taken' | 'installment_paid';

export interface LoanLedgerEntry {
  id: string;
  user_id: string;
  entry_type: LoanEntryType;
  amount: number;
  entry_date: string; // YYYY-MM-DD
  monthly_installment?: number | null;
  title: string;
  note?: string;
  created_at: string;
}

export interface LoanLedgerSummary {
  totalTaken: number;
  totalRepaid: number;
  remainingBalance: number;
  repaidPercent: number;
  activeInstallmentHint: number;
  estimatedMonthsLeft: number | null;
}

export function computeLoanLedgerSummary(
  entries: ReadonlyArray<LoanLedgerEntry>
): LoanLedgerSummary {
  let totalTaken = 0;
  let totalRepaid = 0;
  let activeInstallmentHint = 0;

  const sortedByDateDesc = [...entries].sort((a, b) =>
    (b.entry_date || b.created_at).localeCompare(a.entry_date || a.created_at)
  );

  for (const e of entries) {
    const amt = Math.max(0, Number(e.amount) || 0);
    if (e.entry_type === 'installment_paid') {
      totalRepaid += amt;
    } else {
      totalTaken += amt;
    }
  }

  for (const e of sortedByDateDesc) {
    if (
      e.entry_type !== 'installment_paid' &&
      typeof e.monthly_installment === 'number' &&
      e.monthly_installment > 0
    ) {
      activeInstallmentHint = Math.round(e.monthly_installment);
      break;
    }
  }

  const remainingBalance = Math.max(0, Math.round(totalTaken - totalRepaid));
  const repaidPercent =
    totalTaken <= 0 ? 0 : Math.min(100, Math.round((totalRepaid / totalTaken) * 100));
  const estimatedMonthsLeft =
    remainingBalance > 0 && activeInstallmentHint > 0
      ? Math.ceil(remainingBalance / activeInstallmentHint)
      : null;

  return {
    totalTaken: Math.round(totalTaken),
    totalRepaid: Math.round(totalRepaid),
    remainingBalance,
    repaidPercent,
    activeInstallmentHint,
    estimatedMonthsLeft,
  };
}

export type DisputeStatus = 'open' | 'submitted' | 'resolved' | 'dismissed';

export interface SalaryDisputeRecord {
  id: string;
  user_id: string;
  month_year: string; // YYYY-MM
  expected_amount: number;
  paid_amount: number;
  difference_amount: number; // expected - paid (positive means shortfall)
  reason_category:
    | 'ot_shortfall'
    | 'attendance_mismatch'
    | 'bonus_missing'
    | 'extra_deduction'
    | 'basic_rate_mismatch'
    | 'other';
  status: DisputeStatus;
  factory_note: string;
  proof_doc_id?: string | null;
  proof_doc_title?: string | null;
  created_at: string;
  updated_at: string;
}

export interface SalaryDisputeSummary {
  totalDisputes: number;
  openCount: number;
  resolvedCount: number;
  totalShortfall: number;
  openShortfall: number;
}

export function computeSalaryDifference(expectedAmount: number, paidAmount: number): number {
  const expected = Math.max(0, Number(expectedAmount) || 0);
  const paid = Math.max(0, Number(paidAmount) || 0);
  return Math.round(expected - paid);
}

export function computeSalaryDisputeSummary(
  records: ReadonlyArray<SalaryDisputeRecord>
): SalaryDisputeSummary {
  let openCount = 0;
  let resolvedCount = 0;
  let totalShortfall = 0;
  let openShortfall = 0;

  for (const r of records) {
    const diff = Number(r.difference_amount) || 0;
    if (diff > 0) totalShortfall += diff;
    if (r.status === 'resolved') {
      resolvedCount += 1;
    } else if (r.status === 'open' || r.status === 'submitted') {
      openCount += 1;
      if (diff > 0) openShortfall += diff;
    }
  }

  return {
    totalDisputes: records.length,
    openCount,
    resolvedCount,
    totalShortfall: Math.round(totalShortfall),
    openShortfall: Math.round(openShortfall),
  };
}

export const DISPUTE_REASON_LABELS: Record<
  SalaryDisputeRecord['reason_category'],
  { bn: string; en: string }
> = {
  ot_shortfall: { bn: 'ওভারটাইম হিসাব কম', en: 'OT hours/rate shortfall' },
  attendance_mismatch: { bn: 'হাজিরা অনুপস্থিত দেখানো', en: 'Attendance mismatch' },
  bonus_missing: { bn: 'হাজিরা/উৎসব বোনাস বাদ', en: 'Missing bonus' },
  extra_deduction: { bn: 'অতিরিক্ত টাকা কর্তন', en: 'Unexplained deduction' },
  basic_rate_mismatch: { bn: 'মূল বেতন/রেট অমিল', en: 'Basic/rate mismatch' },
  other: { bn: 'অন্যান্য অমিল', en: 'Other mismatch' },
};

export function composeDisputeSupportTicket(
  dispute: SalaryDisputeRecord,
  language: 'bn' | 'en'
): { subject: string; message: string } {
  const reasonLabel = DISPUTE_REASON_LABELS[dispute.reason_category][language];
  const diffAbs = Math.abs(Math.round(dispute.difference_amount));
  const diffKind =
    dispute.difference_amount > 0
      ? language === 'bn'
        ? `কম পাওয়া গেছে: ৳${diffAbs}`
        : `Shortfall: ৳${diffAbs}`
      : dispute.difference_amount < 0
        ? language === 'bn'
          ? `বেশি পাওয়া গেছে: ৳${diffAbs}`
          : `Overpaid: ৳${diffAbs}`
        : language === 'bn'
          ? 'কোনো পার্থক্য নেই (৳0)'
          : 'No difference (৳0)';

  if (language === 'bn') {
    const subject = `বেতন অমিল (${dispute.month_year}): ${reasonLabel}`;
    const lines = [
      `মাস: ${dispute.month_year}`,
      `অমিলের ধরন: ${reasonLabel}`,
      `অ্যাপের হিসাব (প্রাপ্য): ৳${Math.round(dispute.expected_amount)}`,
      `কারখানা থেকে প্রাপ্ত: ৳${Math.round(dispute.paid_amount)}`,
      diffKind,
    ];
    if (dispute.proof_doc_title) {
      lines.push(`সংরক্ষিত প্রমাণ (ভল্ট): ${dispute.proof_doc_title}`);
    }
    if (dispute.factory_note.trim()) {
      lines.push(`বিস্তারিত নোট: ${dispute.factory_note.trim()}`);
    }
    lines.push('দয়া করে হিসাবটি যাচাই করে আমাকে পরামর্শ দিন।');
    return { subject, message: lines.join('\n') };
  }

  const subject = `Salary Mismatch (${dispute.month_year}): ${reasonLabel}`;
  const lines = [
    `Month: ${dispute.month_year}`,
    `Reason: ${reasonLabel}`,
    `Expected (App Calculation): ৳${Math.round(dispute.expected_amount)}`,
    `Factory Paid: ৳${Math.round(dispute.paid_amount)}`,
    diffKind,
  ];
  if (dispute.proof_doc_title) {
    lines.push(`Vault Evidence Attached: ${dispute.proof_doc_title}`);
  }
  if (dispute.factory_note.trim()) {
    lines.push(`Details: ${dispute.factory_note.trim()}`);
  }
  lines.push('Please review this discrepancy and advise on next steps.');
  return { subject, message: lines.join('\n') };
}
