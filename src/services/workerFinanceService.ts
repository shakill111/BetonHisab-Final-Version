import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type {
  DisputeStatus,
  LoanEntryType,
  LoanLedgerEntry,
  SalaryDisputeRecord,
} from '../utils/workerFinanceHelpers';
import { computeSalaryDifference } from '../utils/workerFinanceHelpers';

const LOAN_KEY_PREFIX = 'betonhisab_loan_ledger_v1:';
const DISPUTE_KEY_PREFIX = 'betonhisab_salary_disputes_v1:';

function readLocal<T>(key: string): T[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeLocal<T>(key: string, items: T[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Ignore quota errors
  }
}

function isMissingTable(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return err.code === '42P01' || err.code === 'PGRST205';
}

function canSyncCloud(userId: string, isDemo?: boolean): boolean {
  return (
    !isDemo &&
    Boolean(userId) &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId) &&
    isSupabaseConfigured &&
    Boolean(supabase) &&
    (typeof navigator === 'undefined' || navigator.onLine !== false)
  );
}

// ---------------------------------------------------------------------------
// Advance / Loan Installment Ledger
// ---------------------------------------------------------------------------
export async function loadLoanLedger(
  userId: string,
  isDemo?: boolean
): Promise<{ entries: LoanLedgerEntry[]; cloudSynced: boolean }> {
  const localKey = `${LOAN_KEY_PREFIX}${userId}`;
  const localEntries = readLocal<LoanLedgerEntry>(localKey).sort((a, b) =>
    (b.entry_date || b.created_at).localeCompare(a.entry_date || a.created_at)
  );

  if (!canSyncCloud(userId, isDemo) || !supabase) {
    return { entries: localEntries, cloudSynced: false };
  }

  try {
    const { data, error } = await supabase
      .from('worker_loan_ledger')
      .select('id, user_id, entry_type, amount, entry_date, monthly_installment, title, note, created_at')
      .eq('user_id', userId)
      .order('entry_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(200);

    if (error || !data) {
      return { entries: localEntries, cloudSynced: false };
    }

    const remote = (data as LoanLedgerEntry[]).map((row) => ({
      ...row,
      amount: Number(row.amount) || 0,
      monthly_installment:
        row.monthly_installment !== null && row.monthly_installment !== undefined
          ? Number(row.monthly_installment)
          : null,
      note: row.note ?? '',
    }));

    // Merge local-only rows that haven't synced yet
    const remoteIds = new Set(remote.map((r) => r.id));
    const localOnly = localEntries.filter((l) => !remoteIds.has(l.id));
    const merged = [...remote, ...localOnly].sort((a, b) =>
      (b.entry_date || b.created_at).localeCompare(a.entry_date || a.created_at)
    );
    writeLocal(localKey, merged);
    return { entries: merged, cloudSynced: true };
  } catch {
    return { entries: localEntries, cloudSynced: false };
  }
}

export async function addLoanLedgerEntry(params: {
  userId: string;
  isDemo?: boolean;
  entryType: LoanEntryType;
  amount: number;
  entryDate: string;
  monthlyInstallment?: number | null;
  title: string;
  note?: string;
}): Promise<{ entry: LoanLedgerEntry; cloudSynced: boolean }> {
  const localKey = `${LOAN_KEY_PREFIX}${params.userId}`;
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `loan_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

  const entry: LoanLedgerEntry = {
    id,
    user_id: params.userId,
    entry_type: params.entryType,
    amount: Math.max(0, Math.round(params.amount)),
    entry_date: params.entryDate,
    monthly_installment:
      params.monthlyInstallment && params.monthlyInstallment > 0
        ? Math.round(params.monthlyInstallment)
        : null,
    title: params.title.trim().slice(0, 140),
    note: (params.note ?? '').trim().slice(0, 400),
    created_at: new Date().toISOString(),
  };

  const existing = readLocal<LoanLedgerEntry>(localKey);
  writeLocal(localKey, [entry, ...existing]);

  let cloudSynced = false;
  if (canSyncCloud(params.userId, params.isDemo) && supabase) {
    try {
      const { error } = await supabase.from('worker_loan_ledger').insert({
        id: entry.id,
        user_id: entry.user_id,
        entry_type: entry.entry_type,
        amount: entry.amount,
        entry_date: entry.entry_date,
        monthly_installment: entry.monthly_installment,
        title: entry.title,
        note: entry.note,
        created_at: entry.created_at,
      });
      if (!error && !isMissingTable(error)) {
        cloudSynced = true;
      }
    } catch {
      cloudSynced = false;
    }
  }

  return { entry, cloudSynced };
}

export async function deleteLoanLedgerEntry(
  userId: string,
  entryId: string,
  isDemo?: boolean
): Promise<void> {
  const localKey = `${LOAN_KEY_PREFIX}${userId}`;
  const next = readLocal<LoanLedgerEntry>(localKey).filter((e) => e.id !== entryId);
  writeLocal(localKey, next);

  if (canSyncCloud(userId, isDemo) && supabase) {
    try {
      await supabase
        .from('worker_loan_ledger')
        .delete()
        .eq('id', entryId)
        .eq('user_id', userId);
    } catch {
      // Ignore offline/missing-table errors
    }
  }
}

// ---------------------------------------------------------------------------
// Salary Mismatch & Dispute Tracker
// ---------------------------------------------------------------------------
export async function loadSalaryDisputes(
  userId: string,
  isDemo?: boolean
): Promise<{ records: SalaryDisputeRecord[]; cloudSynced: boolean }> {
  const localKey = `${DISPUTE_KEY_PREFIX}${userId}`;
  const localRecords = readLocal<SalaryDisputeRecord>(localKey).sort((a, b) =>
    (b.month_year || b.created_at).localeCompare(a.month_year || a.created_at)
  );

  if (!canSyncCloud(userId, isDemo) || !supabase) {
    return { records: localRecords, cloudSynced: false };
  }

  try {
    const { data, error } = await supabase
      .from('salary_disputes')
      .select(
        'id, user_id, month_year, expected_amount, paid_amount, difference_amount, reason_category, status, factory_note, proof_doc_id, proof_doc_title, created_at, updated_at'
      )
      .eq('user_id', userId)
      .order('month_year', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(100);

    if (error || !data) {
      return { records: localRecords, cloudSynced: false };
    }

    const remote = (data as SalaryDisputeRecord[]).map((row) => ({
      ...row,
      expected_amount: Number(row.expected_amount) || 0,
      paid_amount: Number(row.paid_amount) || 0,
      difference_amount: Number(row.difference_amount) || 0,
      factory_note: row.factory_note ?? '',
    }));

    const remoteIds = new Set(remote.map((r) => r.id));
    const localOnly = localRecords.filter((l) => !remoteIds.has(l.id));
    const merged = [...remote, ...localOnly].sort((a, b) =>
      (b.month_year || b.created_at).localeCompare(a.month_year || a.created_at)
    );
    writeLocal(localKey, merged);
    return { records: merged, cloudSynced: true };
  } catch {
    return { records: localRecords, cloudSynced: false };
  }
}

export async function addSalaryDispute(params: {
  userId: string;
  isDemo?: boolean;
  monthYear: string;
  expectedAmount: number;
  paidAmount: number;
  reasonCategory: SalaryDisputeRecord['reason_category'];
  factoryNote: string;
  proofDocId?: string | null;
  proofDocTitle?: string | null;
}): Promise<{ record: SalaryDisputeRecord; cloudSynced: boolean }> {
  const localKey = `${DISPUTE_KEY_PREFIX}${params.userId}`;
  const now = new Date().toISOString();
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `disp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

  const expected = Math.max(0, Math.round(params.expectedAmount));
  const paid = Math.max(0, Math.round(params.paidAmount));
  const record: SalaryDisputeRecord = {
    id,
    user_id: params.userId,
    month_year: params.monthYear.slice(0, 7),
    expected_amount: expected,
    paid_amount: paid,
    difference_amount: computeSalaryDifference(expected, paid),
    reason_category: params.reasonCategory,
    status: 'open',
    factory_note: params.factoryNote.trim().slice(0, 800),
    proof_doc_id: params.proofDocId ?? null,
    proof_doc_title: params.proofDocTitle ?? null,
    created_at: now,
    updated_at: now,
  };

  const existing = readLocal<SalaryDisputeRecord>(localKey);
  writeLocal(localKey, [record, ...existing]);

  let cloudSynced = false;
  if (canSyncCloud(params.userId, params.isDemo) && supabase) {
    try {
      const { error } = await supabase.from('salary_disputes').insert(record);
      if (!error && !isMissingTable(error)) {
        cloudSynced = true;
      }
    } catch {
      cloudSynced = false;
    }
  }

  return { record, cloudSynced };
}

export async function updateSalaryDisputeStatus(params: {
  userId: string;
  disputeId: string;
  status: DisputeStatus;
  isDemo?: boolean;
}): Promise<void> {
  const localKey = `${DISPUTE_KEY_PREFIX}${params.userId}`;
  const now = new Date().toISOString();
  const next = readLocal<SalaryDisputeRecord>(localKey).map((r) =>
    r.id === params.disputeId ? { ...r, status: params.status, updated_at: now } : r
  );
  writeLocal(localKey, next);

  if (canSyncCloud(params.userId, params.isDemo) && supabase) {
    try {
      await supabase
        .from('salary_disputes')
        .update({ status: params.status, updated_at: now })
        .eq('id', params.disputeId)
        .eq('user_id', params.userId);
    } catch {
      // Ignore offline/missing-table errors
    }
  }
}

export async function deleteSalaryDispute(
  userId: string,
  disputeId: string,
  isDemo?: boolean
): Promise<void> {
  const localKey = `${DISPUTE_KEY_PREFIX}${userId}`;
  const next = readLocal<SalaryDisputeRecord>(localKey).filter((r) => r.id !== disputeId);
  writeLocal(localKey, next);

  if (canSyncCloud(userId, isDemo) && supabase) {
    try {
      await supabase
        .from('salary_disputes')
        .delete()
        .eq('id', disputeId)
        .eq('user_id', userId);
    } catch {
      // Ignore offline/missing-table errors
    }
  }
}
