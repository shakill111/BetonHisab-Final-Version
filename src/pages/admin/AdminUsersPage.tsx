import React, { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Briefcase,
  Building2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Download,
  Hash,
  KeyRound,
  Languages,
  MessageSquarePlus,
  RefreshCw,
  Send,
  Shield,
  ShieldBan,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  UserX,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { ModernSelect } from '../../components/ModernSelect';
import {
  AdminCard,
  AdminConfirmDialog,
  AdminEmptyState,
  AdminErrorBanner,
  AdminLoadingRows,
  AdminPageHeader,
  AdminSearchInput,
  AdminTabs,
} from '../../components/admin/AdminUI';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useOverlayLayer } from '../../context/OverlayHistoryContext';
import { getAdminRoleLabel } from '../../services/adminAuthHelpers';
import {
  addUserNote,
  bulkSetAdminUserStatus,
  fetchAccountDeletionRequests,
  fetchAdminUsers,
  fetchAuditLogs,
  fetchUserNotes,
  sendNotificationAdmin,
  setAdminUserStatus,
  triggerUserPasswordReset,
  updateAccountDeletionRequestStatus,
} from '../../services/adminService';
import type {
  AccountDeletionRequestRecord,
  AdminAuditLog,
  AdminUserNote,
  AdminUserSummary,
  DeletionRequestStatus,
} from '../../types/admin';
import { buildAdminUsersCsv, filterBulkEligibleUserIds } from '../../utils/adminOperationsHelpers';

interface AdminUsersPageProps {
  defaultFilter?: 'all' | 'active' | 'banned' | 'deletions';
}

type UsersTabKey = 'all' | 'active' | 'banned' | 'deletions';

const USER_FILTER_ROUTES: Record<UsersTabKey, string> = {
  all: '/admin/users',
  active: '/admin/users/active',
  banned: '/admin/users/suspended',
  deletions: '/admin/users/deletions',
};

const getDeletionStatusLabel = (status: DeletionRequestStatus, isBn: boolean): string => {
  if (status === 'completed') return isBn ? 'সম্পন্ন' : 'Completed';
  if (status === 'processing') return isBn ? 'চলমান' : 'Processing';
  if (status === 'cancelled') return isBn ? 'বাতিল' : 'Cancelled';
  return isBn ? 'অপেক্ষমাণ' : 'Pending';
};

export const AdminUsersPage: React.FC<AdminUsersPageProps> = ({ defaultFilter = 'all' }) => {
  const { i18n } = useTranslation();
  const isBn = i18n.language === 'bn';
  const location = useLocation();
  const navigate = useNavigate();
  const { email: adminEmail, adminRole, userId: currentAdminUid, can } = useAdminAuth();

  const [filter, setFilter] = useState<'all' | 'active' | 'banned'>(
    defaultFilter === 'deletions' ? 'all' : defaultFilter
  );
  const [activeTab, setActiveTab] = useState<UsersTabKey>(defaultFilter);
  const [roleFilter, setRoleFilter] = useState<'all' | 'worker' | 'admin'>('all');
  const [search, setSearch] = useState(() => new URLSearchParams(location.search).get('search') ?? '');
  const [debouncedSearch, setDebouncedSearch] = useState(() => new URLSearchParams(location.search).get('search') ?? '');
  const [sortBy, setSortBy] = useState<'created_at' | 'email' | 'updated_at'>('created_at');
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [selectedUserIds, setSelectedUserIds] = useState<Set<string>>(() => new Set());
  const [bulkConfirm, setBulkConfirm] = useState<{ open: boolean; nextBanned: boolean }>({ open: false, nextBanned: true });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [deletionRequests, setDeletionRequests] = useState<AccountDeletionRequestRecord[]>([]);
  const [deletionStatusFilter, setDeletionStatusFilter] = useState<'all' | DeletionRequestStatus>('all');
  const [deletionLoading, setDeletionLoading] = useState(false);
  const [deletionError, setDeletionError] = useState<string | null>(null);
  const [deletionMissingMigration, setDeletionMissingMigration] = useState(false);
  const [deletionConfirm, setDeletionConfirm] = useState<{
    open: boolean;
    req: AccountDeletionRequestRecord | null;
    nextStatus: DeletionRequestStatus;
  }>({ open: false, req: null, nextStatus: 'processing' });

  const [selected, setSelected] = useState<AdminUserSummary | null>(null);
  const [notes, setNotes] = useState<AdminUserNote[]>([]);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [userAudit, setUserAudit] = useState<AdminAuditLog[]>([]);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [newNote, setNewNote] = useState('');
  const [notifTitle, setNotifTitle] = useState('');
  const [notifTitleBn, setNotifTitleBn] = useState('');
  const [notifMessage, setNotifMessage] = useState('');
  const [notifMessageBn, setNotifMessageBn] = useState('');
  const [notifType, setNotifType] = useState<'general' | 'holiday' | 'salary' | 'ot' | 'attendance'>('general');
  const [busyAction, setBusyAction] = useState(false);

  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    target: AdminUserSummary | null;
    nextBanned: boolean;
  }>({ open: false, target: null, nextBanned: true });

  useEffect(() => {
    setActiveTab(defaultFilter);
    if (defaultFilter !== 'deletions') {
      setFilter(defaultFilter);
      setPage(1);
    }
    setSelectedUserIds(new Set());
  }, [defaultFilter]);

  useEffect(() => {
    const q = new URLSearchParams(location.search).get('search');
    if (q !== null) {
      setSearch(q);
      setDebouncedSearch(q);
      setPage(1);
    }
  }, [location.search]);

  useOverlayLayer({
    id: 'admin-user-detail-drawer',
    isOpen: Boolean(selected),
    onDismiss: () => {
      if (!busyAction) setSelected(null);
    },
  });

  useEffect(() => {
    if (!selected || confirmState.open || busyAction) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelected(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selected, confirmState.open, busyAction]);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search), 250);
    return () => window.clearTimeout(t);
  }, [search]);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const res = await fetchAdminUsers({
      search: debouncedSearch,
      statusFilter: filter,
      roleFilter,
      page,
      pageSize,
      sortBy,
      sortAsc: sortBy === 'email',
    });
    if (res.ok && res.data) {
      setUsers(res.data.users);
      setTotal(res.data.total);
    } else {
      setErrorMsg(res.message ?? 'Unable to load users.');
    }
    setLoading(false);
  }, [debouncedSearch, filter, page, roleFilter, sortBy]);

  useEffect(() => {
    if (activeTab === 'deletions') return;
    void loadUsers();
  }, [activeTab, loadUsers]);

  const loadDeletionRequests = useCallback(async () => {
    setDeletionLoading(true);
    setDeletionError(null);
    setDeletionMissingMigration(false);
    const res = await fetchAccountDeletionRequests(deletionStatusFilter);
    if (res.ok && res.data) {
      setDeletionRequests(res.data);
    } else if (res.errorCode === 'MIGRATION_REQUIRED') {
      setDeletionRequests([]);
      setDeletionMissingMigration(true);
    } else {
      setDeletionError(res.message ?? 'Unable to load deletion requests.');
    }
    setDeletionLoading(false);
  }, [deletionStatusFilter]);

  useEffect(() => {
    if (activeTab === 'deletions') {
      void loadDeletionRequests();
    }
  }, [activeTab, loadDeletionRequests]);

  const { eligibleIds: eligibleBulkIds } = filterBulkEligibleUserIds(
    users,
    users.map((u) => u.id),
    currentAdminUid
  );
  const { eligibleIds: selectedEligibleIds } = filterBulkEligibleUserIds(
    users,
    Array.from(selectedUserIds),
    currentAdminUid
  );

  const handleToggleUserSelect = (id: string) => {
    setSelectedUserIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleToggleSelectAllUsers = () => {
    const allSelected =
      eligibleBulkIds.length > 0 && eligibleBulkIds.every((id) => selectedUserIds.has(id));
    setSelectedUserIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        for (const id of eligibleBulkIds) next.delete(id);
      } else {
        for (const id of eligibleBulkIds) next.add(id);
      }
      return next;
    });
  };

  const handleConfirmBulkStatus = async (reason: string) => {
    const targetUserIds = selectedEligibleIds;
    if (targetUserIds.length === 0) return;
    setBusyAction(true);
    const res = await bulkSetAdminUserStatus({
      targetUserIds,
      isBanned: bulkConfirm.nextBanned,
      reason,
    });
    setBusyAction(false);
    setBulkConfirm({ open: false, nextBanned: true });
    if (res.ok && res.data) {
      const { succeeded, failed } = res.data;
      if (failed > 0) {
        toast.error(
          isBn
            ? `${succeeded}টি সফল, ${failed}টি ব্যর্থ হয়েছে।`
            : `${succeeded} updated, ${failed} failed.`
        );
      } else {
        toast.success(
          bulkConfirm.nextBanned
            ? isBn ? `${succeeded}টি অ্যাকাউন্ট স্থগিত হয়েছে।` : `Suspended ${succeeded} account(s).`
            : isBn ? `${succeeded}টি অ্যাকাউন্ট সক্রিয় হয়েছে।` : `Restored ${succeeded} account(s).`
        );
      }
      setSelectedUserIds(new Set());
      void loadUsers();
    } else {
      toast.error(res.message ?? 'Bulk action failed.');
    }
  };

  const handleConfirmDeletionStatus = async (reason: string) => {
    if (!deletionConfirm.req) return;
    setBusyAction(true);
    const res = await updateAccountDeletionRequestStatus(
      {
        id: deletionConfirm.req.id,
        status: deletionConfirm.nextStatus,
        reason,
      },
      { adminEmail: adminEmail ?? '', adminRole: adminRole ?? '' }
    );
    setBusyAction(false);
    setDeletionConfirm({ open: false, req: null, nextStatus: 'processing' });
    if (res.ok && res.data) {
      toast.success(isBn ? 'ডিলিট রিকোয়েস্ট স্ট্যাটাস আপডেট হয়েছে।' : 'Deletion request updated.');
      void loadDeletionRequests();
    } else {
      toast.error(res.message ?? 'Failed to update deletion request.');
    }
  };

  const handleExportCsv = () => {
    if (users.length === 0) return;
    const csv = buildAdminUsersCsv(users);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `betonhisab-users-${filter}-p${page}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const openDetails = async (user: AdminUserSummary) => {
    setSelected(user);
    setNewNote('');
    setNotifTitle('');
    setNotifTitleBn('');
    setNotifMessage('');
    setNotifMessageBn('');
    setNotifType('general');
    setNotesError(null);
    setAuditError(null);
    setLoadingDetails(true);
    const [notesRes, auditRes] = await Promise.all([
      fetchUserNotes(user.id),
      can('view_audit_logs') ? fetchAuditLogs({ search: user.id, limit: 15 }) : Promise.resolve({ ok: true, data: [] }),
    ]);
    if (notesRes.ok && notesRes.data) setNotes(notesRes.data);
    else {
      setNotes([]);
      setNotesError(notesRes.message ?? 'Failed to load internal notes.');
    }
    if (auditRes.ok && auditRes.data) setUserAudit(auditRes.data);
    else {
      setUserAudit([]);
      setAuditError(('message' in auditRes ? auditRes.message : undefined) ?? 'Failed to load audit events.');
    }
    setLoadingDetails(false);
  };

  const handleConfirmStatus = async (reason: string) => {
    if (!confirmState.target) return;
    setBusyAction(true);
    const res = await setAdminUserStatus({
      targetUserId: confirmState.target.id,
      isBanned: confirmState.nextBanned,
      reason,
    });
    setBusyAction(false);
    setConfirmState({ open: false, target: null, nextBanned: true });

    if (res.ok) {
      toast.success(
        confirmState.nextBanned
          ? isBn ? 'অ্যাকাউন্ট স্থগিত করা হয়েছে' : 'Account suspended'
          : isBn ? 'অ্যাকাউন্ট পুনরুদ্ধার করা হয়েছে' : 'Account restored'
      );
      void loadUsers();
      if (selected?.id === confirmState.target.id) {
        setSelected({ ...selected, is_banned: confirmState.nextBanned });
      }
    } else {
      toast.error(res.message ?? 'Failed to update account status.');
    }
  };

  const handleResetPassword = async (targetEmail: string) => {
    setBusyAction(true);
    const res = await triggerUserPasswordReset(targetEmail);
    setBusyAction(false);
    if (res.ok) toast.success(isBn ? 'পাসওয়ার্ড রিসেট ইমেইল পাঠানো হয়েছে' : 'Password reset email sent.');
    else toast.error(res.message ?? 'Failed to send password reset.');
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !newNote.trim()) return;
    setBusyAction(true);
    const res = await addUserNote({
      targetUserId: selected.id,
      note: newNote,
      adminEmail: adminEmail ?? '',
      adminRole: adminRole ?? '',
    });
    setBusyAction(false);
    if (res.ok && res.data) {
      setNotes((prev) => [res.data!, ...prev]);
      setNewNote('');
      toast.success(isBn ? 'অভ্যন্তরীণ নোট সংরক্ষিত' : 'Internal note saved.');
    } else {
      toast.error(res.message ?? 'Could not save note.');
    }
  };

  const handleSendUserNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !notifTitle.trim() || !notifMessage.trim()) return;
    setBusyAction(true);
    const res = await sendNotificationAdmin(
      {
        title: notifTitle,
        title_bn: notifTitleBn.trim(),
        message: notifMessage,
        message_bn: notifMessageBn.trim(),
        type: notifType,
        is_global: false,
        target_user_id: selected.id,
        target_scope: 'user',
        target_filter: { user_label: selected.public_id || selected.email },
      },
      { adminEmail: adminEmail ?? '', adminRole: adminRole ?? '' }
    );
    setBusyAction(false);
    if (res.ok) {
      setNotifTitle('');
      setNotifTitleBn('');
      setNotifMessage('');
      setNotifMessageBn('');
      setNotifType('general');
      toast.success(isBn ? 'অ্যাকাউন্ট নোটিফিকেশন পাঠানো হয়েছে' : 'Account notification sent.');
    } else {
      toast.error(res.message ?? 'Failed to send notification.');
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title={
          filter === 'active'
            ? isBn ? 'সক্রিয় ব্যবহারকারী' : 'Active Users'
            : filter === 'banned'
              ? isBn ? 'স্থগিত ব্যবহারকারী' : 'Suspended Users'
              : isBn ? 'সকল ব্যবহারকারী' : 'User Management'
        }
        icon={
          filter === 'active' ? (
            <UserCheck className="h-4.5 w-4.5" />
          ) : filter === 'banned' ? (
            <UserX className="h-4.5 w-4.5" />
          ) : (
            <Users className="h-4.5 w-4.5" />
          )
        }
        iconAccent={filter === 'active' ? 'green' : filter === 'banned' ? 'red' : 'blue'}
        description={
          isBn
            ? 'শুধুমাত্র অ্যাকাউন্ট মেটাডেটা দেখানো হয়। ব্যক্তিগত বেতন, হাজিরা ও পে-স্লিপ রেকর্ড গোপনীয় থাকে।'
            : 'Shows account metadata only. Personal salary, attendance, and PaySlip records remain protected by privacy isolation.'
        }
        actions={
          <>
            {users.length > 0 && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="admin-secondary-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{isBn ? 'CSV এক্সপোর্ট' : 'Export CSV'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadUsers()}
              className="admin-secondary-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{isBn ? 'রিফ্রেশ' : 'Refresh'}</span>
            </button>
          </>
        }
      />

      {errorMsg && (
        <AdminErrorBanner
          variant="error"
          title={isBn ? 'ব্যবহারকারী লোড ব্যর্থ' : 'Failed to load users'}
          message={errorMsg}
        />
      )}

      <AdminTabs
        items={[
          { key: 'all', label: isBn ? 'সব' : 'All', icon: <Users className="h-3.5 w-3.5" /> },
          { key: 'active', label: isBn ? 'সক্রিয়' : 'Active', icon: <UserCheck className="h-3.5 w-3.5" /> },
          { key: 'banned', label: isBn ? 'স্থগিত' : 'Suspended', icon: <UserX className="h-3.5 w-3.5" /> },
          { key: 'deletions', label: isBn ? 'ডিলিট রিকোয়েস্ট' : 'Deletion Queue', icon: <Trash2 className="h-3.5 w-3.5" /> },
        ]}
        activeKey={activeTab}
        onChange={(k) => {
          const next = k as UsersTabKey;
          setActiveTab(next);
          setSelectedUserIds(new Set());
          const targetPath = USER_FILTER_ROUTES[next];
          if (targetPath !== location.pathname) {
            navigate(targetPath);
          } else if (next !== 'deletions') {
            setFilter(next);
            setPage(1);
          }
        }}
      />

      {activeTab === 'deletions' ? (
        <div className="space-y-4">
          {deletionMissingMigration && (
            <AdminErrorBanner
              variant="warning"
              title={isBn ? 'মাইগ্রেশন ০২১ প্রয়োজন' : 'Migration 021 Required'}
              message={
                isBn
                  ? 'অ্যাকাউন্ট ডিলিট রিকোয়েস্ট দেখতে ও পরিচালনা করতে Supabase-এ মাইগ্রেশন ০২১ প্রয়োগ করুন।'
                  : 'Apply Migration 021 in Supabase to grant admins read/update access to account_deletion_requests.'
              }
            />
          )}
          {deletionError && (
            <AdminErrorBanner
              variant="error"
              title={isBn ? 'রিকোয়েস্ট লোড ব্যর্থ' : 'Failed to load requests'}
              message={deletionError}
            />
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="w-48">
              <ModernSelect
                variant="admin"
                ariaLabel={isBn ? 'ডিলিট স্ট্যাটাস ফিল্টার' : 'Filter deletion requests'}
                value={deletionStatusFilter}
                onChange={(val) => setDeletionStatusFilter(val as 'all' | DeletionRequestStatus)}
                options={[
                  { value: 'all', label: isBn ? 'সব স্ট্যাটাস' : 'All Statuses' },
                  { value: 'pending', label: isBn ? 'অপেক্ষমাণ' : 'Pending' },
                  { value: 'processing', label: isBn ? 'চলমান' : 'Processing' },
                  { value: 'completed', label: isBn ? 'সম্পন্ন' : 'Completed' },
                  { value: 'cancelled', label: isBn ? 'বাতিল' : 'Cancelled' },
                ]}
                menuMinWidth={170}
              />
            </div>
            <button
              type="button"
              onClick={() => void loadDeletionRequests()}
              className="admin-secondary-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${deletionLoading ? 'animate-spin' : ''}`} />
              <span>{isBn ? 'রিফ্রেশ' : 'Refresh'}</span>
            </button>
          </div>

          <AdminCard
            title={`${isBn ? 'অ্যাকাউন্ট ডিলিট রিকোয়েস্ট কিউ' : 'Account Deletion Requests'} (${deletionRequests.length})`}
            icon={<Trash2 className="h-3.5 w-3.5" />}
            iconAccent="red"
          >
            {deletionLoading ? (
              <AdminLoadingRows rows={4} />
            ) : deletionRequests.length === 0 ? (
              <AdminEmptyState
                icon={<Trash2 className="h-4 w-4" />}
                title={isBn ? 'কোনো ডিলিট রিকোয়েস্ট নেই' : 'No deletion requests found'}
                description={
                  isBn
                    ? 'ব্যবহারকারীরা অ্যাকাউন্ট মুছে ফেলার অনুরোধ করলে এখানে দেখা যাবে।'
                    : 'Requests submitted by users from Profile & Privacy will appear here.'
                }
              />
            ) : (
              <div className="divide-y divide-[var(--admin-border)]">
                {deletionRequests.map((req) => (
                  <div key={req.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-[var(--admin-text)] truncate">{req.user_email}</p>
                        {req.public_id && (
                          <span className="font-mono text-[10.5px] text-[var(--admin-text-secondary)]">{req.public_id}</span>
                        )}
                        <span
                          className={`inline-flex items-center rounded-badge px-2 py-0.5 text-[10.5px] font-semibold ${
                            req.status === 'completed'
                              ? 'admin-shimmer-badge bg-gradient-to-b from-[#10B981] to-[#047857] text-white dark:from-[#34D399] dark:to-[#059669] dark:text-[#07080A] border border-white/20'
                              : req.status === 'processing'
                                ? 'admin-shimmer-badge bg-gradient-to-b from-[#FBBF24] to-[#D97706] text-[#07080A] border border-white/25'
                                : req.status === 'cancelled'
                                  ? 'bg-[var(--admin-surface-muted)] text-[var(--admin-text-secondary)]'
                                  : 'admin-shimmer-badge bg-gradient-to-b from-[#FF3B57] to-[#D91632] text-white border border-white/20'
                          }`}
                        >
                          {getDeletionStatusLabel(req.status, isBn)}
                        </span>
                      </div>
                      <p className="text-[var(--admin-text-secondary)] leading-relaxed">
                        {req.reason || (isBn ? 'কোনো কারণ উল্লেখ করা হয়নি।' : 'No reason provided.')}
                      </p>
                      <p className="text-[var(--admin-text-muted)] tabular-nums">
                        {new Date(req.created_at).toLocaleString()}
                      </p>
                    </div>
                    {can('manage_users') && (
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {(['processing', 'completed', 'cancelled'] as DeletionRequestStatus[])
                          .filter((s) => s !== req.status)
                          .map((nextSt) => (
                            <button
                              key={nextSt}
                              type="button"
                              disabled={busyAction}
                              onClick={() =>
                                setDeletionConfirm({ open: true, req, nextStatus: nextSt })
                              }
                              className={
                                nextSt === 'completed'
                                  ? 'btn-xs rounded-[var(--admin-radius-control)] admin-press bg-[#047857] px-2.5 py-1 text-white dark:bg-[#10B981] dark:text-[#07080A] hover:bg-[#065F46] dark:hover:bg-[#34D399]'
                                  : 'admin-secondary-btn px-2.5 py-1 text-[11px]'
                              }
                            >
                              {nextSt === 'processing'
                                ? isBn ? 'চলমান করুন' : 'Process'
                                : nextSt === 'completed'
                                  ? isBn ? 'সম্পন্ন' : 'Complete'
                                  : isBn ? 'বাতিল' : 'Cancel'}
                            </button>
                          ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </AdminCard>
        </div>
      ) : (
        <>
          {/* Search & Filter Toolbar (2 dropdowns per row) */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-2.5">
            <AdminSearchInput
              value={search}
              onChange={(val) => {
                setSearch(val);
                setPage(1);
              }}
              placeholder={isBn ? 'নাম, ইমেইল বা আইডি...' : 'Search name, email or Public ID...'}
              ariaLabel={isBn ? 'ব্যবহারকারী খুঁজুন' : 'Search users'}
              clearLabel={isBn ? 'সার্চ মুছুন' : 'Clear search'}
            />
            <div className="grid grid-cols-2 gap-2.5 lg:col-span-2 lg:max-w-md lg:ml-auto lg:w-full">
              <ModernSelect
                variant="admin"
                ariaLabel={isBn ? 'রোল ফিল্টার' : 'Filter by role'}
                value={roleFilter}
                onChange={(val) => {
                  setRoleFilter(val as 'all' | 'worker' | 'admin');
                  setPage(1);
                }}
                options={[
                  { value: 'all', label: isBn ? 'সব রোল' : 'All roles' },
                  { value: 'worker', label: isBn ? 'শ্রমিক' : 'Workers' },
                  { value: 'admin', label: isBn ? 'অ্যাডমিন' : 'Admins' },
                ]}
                menuMinWidth={160}
              />
              <ModernSelect
                variant="admin"
                ariaLabel={isBn ? 'সাজানোর ক্রম' : 'Sort users'}
                value={sortBy}
                onChange={(val) => setSortBy(val as 'created_at' | 'email' | 'updated_at')}
                options={[
                  { value: 'created_at', label: isBn ? 'সর্বশেষ নিবন্ধিত' : 'Newest first' },
                  { value: 'updated_at', label: isBn ? 'সর্বশেষ আপডেট' : 'Recently updated' },
                  { value: 'email', label: isBn ? 'ইমেইল (A–Z)' : 'Email (A–Z)' },
                ]}
                menuMinWidth={180}
              />
            </div>
          </div>

          {/* Bulk User Actions Bar */}
          {can('manage_users') && selectedEligibleIds.length > 0 && (
            <div className="rounded-[var(--admin-radius-control)] border border-[var(--admin-banner-error-border)] bg-[var(--admin-banner-error-bg)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--admin-error)] tabular-nums">
                {isBn
                  ? `${selectedEligibleIds.length}টি অ্যাকাউন্ট নির্বাচিত`
                  : `${selectedEligibleIds.length} eligible user(s) selected`}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => setBulkConfirm({ open: true, nextBanned: true })}
                  className="btn-xs rounded-[var(--admin-radius-control)] admin-press bg-gradient-to-b from-[#FF3B57] to-[#D91632] px-2.5 py-1 text-white hover:bg-[var(--admin-red-hover)]"
                >
                  {isBn ? 'একসাথে স্থগিত' : 'Bulk Suspend'}
                </button>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => setBulkConfirm({ open: true, nextBanned: false })}
                  className="btn-xs rounded-[var(--admin-radius-control)] admin-press bg-[#047857] px-2.5 py-1 text-white dark:bg-[#10B981] dark:text-[#07080A] hover:bg-[#065F46] dark:hover:bg-[#34D399]"
                >
                  {isBn ? 'একসাথে সক্রিয়' : 'Bulk Restore'}
                </button>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => setSelectedUserIds(new Set())}
                  className="px-2 py-1 text-[11px] text-[var(--admin-text-secondary)] hover:text-[var(--admin-text)]"
                >
                  {isBn ? 'বাতিল' : 'Clear'}
                </button>
              </div>
            </div>
          )}

          {/* Users Table */}
          <AdminCard
            title={isBn ? 'নিবন্ধিত অ্যাকাউন্ট তালিকা' : 'Registered Accounts Directory'}
            icon={<Users className="h-3.5 w-3.5" />}
            iconAccent="blue"
          >
            {loading ? (
              <AdminLoadingRows rows={6} />
            ) : users.length === 0 ? (
              <AdminEmptyState
                icon={<Users className="h-4 w-4" />}
                title={isBn ? 'কোনো ব্যবহারকারী পাওয়া যায়নি' : 'No users found'}
                description={
                  isBn
                    ? 'ফিল্টার বা সার্চ পরিবর্তন করে আবার চেষ্টা করুন।'
                    : 'Try adjusting your search query or account status filter.'
                }
              />
            ) : (
              <div className="overflow-x-auto admin-scroll-area -mx-4 sm:-mx-5 px-4 sm:px-5">
                <table className="w-full min-w-[900px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--admin-border)] text-xs font-semibold text-[var(--admin-text-secondary)]">
                      {can('manage_users') && (
                        <th className="py-2.5 pl-0 pr-2 w-[36px]">
                          <input
                            type="checkbox"
                            disabled={eligibleBulkIds.length === 0}
                            checked={
                              eligibleBulkIds.length > 0 &&
                              eligibleBulkIds.every((id) => selectedUserIds.has(id))
                            }
                            onChange={handleToggleSelectAllUsers}
                            aria-label={isBn ? 'সব যোগ্য ব্যবহারকারী নির্বাচন' : 'Select all eligible users'}
                            className="h-3.5 w-3.5 rounded border-[var(--admin-border-strong)] bg-[var(--admin-card)] accent-[#E11D38] dark:accent-[#FF2E4C]"
                          />
                        </th>
                      )}
                      <th className="py-2.5 pl-0 pr-4 w-[240px] whitespace-nowrap">{isBn ? 'ব্যবহারকারী' : 'Account'}</th>
                      <th className="py-2.5 px-3 w-[125px] whitespace-nowrap">{isBn ? 'পাবলিক আইডি' : 'Public ID'}</th>
                      <th className="py-2.5 px-3 w-[120px] whitespace-nowrap">{isBn ? 'ধরন' : 'Role'}</th>
                      <th className="py-2.5 px-3 w-[105px] whitespace-nowrap">{isBn ? 'স্ট্যাটাস' : 'Status'}</th>
                      <th className="py-2.5 px-3 w-[105px] whitespace-nowrap">{isBn ? 'প্রোফাইল' : 'Profile'}</th>
                      <th className="py-2.5 px-3 w-[110px] whitespace-nowrap">{isBn ? 'নিবন্ধন' : 'Joined'}</th>
                      <th className="py-2.5 pl-3 pr-0 w-[160px] text-right whitespace-nowrap">{isBn ? 'অ্যাকশন' : 'Actions'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--admin-border-subtle)] text-[13px]">
                    {users.map((u) => {
                      const canBulk = u.id !== currentAdminUid && u.admin_role !== 'super_admin';
                      return (
                      <tr key={u.id} className="hover:bg-[var(--admin-card-hover)] transition-colors">
                        {can('manage_users') && (
                          <td className="py-3 pl-0 pr-2 align-middle">
                            <input
                              type="checkbox"
                              disabled={!canBulk}
                              checked={selectedUserIds.has(u.id)}
                              onChange={() => handleToggleUserSelect(u.id)}
                              aria-label={isBn ? `নির্বাচন করুন: ${u.email}` : `Select ${u.email}`}
                              className="h-3.5 w-3.5 rounded border-[var(--admin-border-strong)] bg-[var(--admin-card)] accent-[#E11D38] dark:accent-[#FF2E4C] disabled:opacity-35"
                            />
                          </td>
                        )}
                        <td className="py-3 pl-0 pr-4 align-middle min-w-0">
                          <p className="font-medium text-[var(--admin-text)] truncate max-w-[230px]">
                            {u.full_name || u.email}
                          </p>
                          <p className="text-xs text-[var(--admin-text-secondary)] truncate max-w-[230px]">{u.email}</p>
                        </td>
                    <td className="py-3 px-3 align-middle whitespace-nowrap font-mono text-xs text-[var(--admin-text-secondary)] tabular-nums">
                      {u.public_id || '—'}
                    </td>
                    <td className="py-3 px-3 align-middle whitespace-nowrap text-xs text-[var(--admin-text-secondary)]">
                      {u.admin_role ? getAdminRoleLabel(u.admin_role, isBn) : isBn ? 'শ্রমিক' : 'Worker'}
                    </td>
                    <td className="py-3 px-3 align-middle whitespace-nowrap text-xs font-semibold">
                      {u.is_banned ? (
                        <span className="inline-flex items-center rounded-badge px-2 py-0.5 text-[11px] admin-shimmer-badge bg-gradient-to-b from-[#FF3B57] to-[#D91632] text-white border border-white/20">
                          {isBn ? 'স্থগিত' : 'Suspended'}
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-badge px-2 py-0.5 text-[11px] admin-shimmer-badge bg-gradient-to-b from-[#10B981] to-[#047857] text-white dark:from-[#34D399] dark:to-[#059669] dark:text-[#07080A] border border-white/20">
                          {isBn ? 'সক্রিয়' : 'Active'}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 align-middle whitespace-nowrap text-xs text-[var(--admin-text-secondary)]">
                      {u.profile_completed ? (isBn ? 'সম্পূর্ণ' : 'Complete') : isBn ? 'অসম্পূর্ণ' : 'Incomplete'}
                    </td>
                    <td className="py-3 px-3 align-middle whitespace-nowrap text-xs text-[var(--admin-text-secondary)] tabular-nums">
                      {new Date(u.created_at).toLocaleDateString()}
                    </td>
                    <td className="py-3 pl-3 pr-0 align-middle text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => void openDetails(u)}
                          className="admin-secondary-btn px-2.5 py-1 text-xs font-medium whitespace-nowrap"
                        >
                          {isBn ? 'বিস্তারিত' : 'Manage'}
                        </button>
                        {can('manage_users') && u.id !== currentAdminUid && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmState({ open: true, target: u, nextBanned: !u.is_banned })
                            }
                            className={`btn-xs rounded-[var(--admin-radius-control)] border px-2.5 py-1 text-white whitespace-nowrap transition-colors ${
                              u.is_banned
                                ? 'admin-press border-[#047857] bg-[#047857] dark:border-[#10B981] dark:bg-[#10B981] dark:text-[#07080A] hover:bg-[#065F46] dark:hover:bg-[#34D399]'
                                : 'admin-press border-[#E11D38] bg-gradient-to-b from-[#FF3B57] to-[#D91632] hover:bg-[var(--admin-red-hover)]'
                            }`}
                          >
                            {u.is_banned
                              ? isBn ? 'সক্রিয়' : 'Restore'
                              : isBn ? 'স্থগিত' : 'Suspend'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                      );
                    })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="mt-4 pt-3.5 border-t border-[var(--admin-border)] flex items-center justify-between text-xs text-[var(--admin-text-secondary)]">
          <span className="tabular-nums">
            {isBn ? `মোট ${total} জন` : `${total} total`} · {isBn ? `পৃষ্ঠা ${page}/${totalPages}` : `Page ${page} of ${totalPages}`}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              aria-label="Previous page"
              className="admin-secondary-btn p-1.5"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              aria-label="Next page"
              className="admin-secondary-btn p-1.5"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </AdminCard>
        </>
      )}

      {/* Account Detail Drawer */}
      {selected && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            onClick={() => {
              if (!busyAction) setSelected(null);
            }}
            className="absolute inset-0 bg-black/45 dark:bg-black/75"
          />
          <div className="relative z-10 w-full max-w-lg h-full overflow-y-auto admin-scroll-area bg-[var(--admin-bg-secondary)] border-l border-[var(--admin-border)] p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-[var(--admin-border)] pb-4">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-[var(--admin-text)] truncate">
                  {selected.full_name || selected.email}
                </h2>
                <p className="text-xs text-[var(--admin-text-secondary)] truncate mt-0.5">{selected.email}</p>
              </div>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => {
                  if (!busyAction) setSelected(null);
                }}
                aria-label="Close details"
                className="rounded-[var(--admin-radius-control)] p-1.5 text-[var(--admin-text-secondary)] hover:bg-[var(--admin-card-hover)] hover:text-[var(--admin-text)] disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-[var(--admin-radius-control)] bg-[var(--admin-card)] border border-[var(--admin-border)] p-3">
                <p className="text-[var(--admin-text-secondary)] flex items-center gap-1.5">
                  <Hash className="h-3.5 w-3.5 text-[var(--admin-info)]" aria-hidden="true" />
                  <span>{isBn ? 'পাবলিক আইডি' : 'Public ID'}</span>
                </p>
                <p className="mt-1 font-mono font-medium text-[var(--admin-text)] tabular-nums">{selected.public_id || '—'}</p>
              </div>
              <div className="rounded-[var(--admin-radius-control)] bg-[var(--admin-card)] border border-[var(--admin-border)] p-3">
                <p className="text-[var(--admin-text-secondary)] flex items-center gap-1.5">
                  {selected.is_banned ? (
                    <ShieldBan className="h-3.5 w-3.5 text-[var(--admin-red-bright)]" aria-hidden="true" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5 text-[var(--admin-success)]" aria-hidden="true" />
                  )}
                  <span>{isBn ? 'স্ট্যাটাস' : 'Status'}</span>
                </p>
                <p className={`mt-1 font-semibold ${selected.is_banned ? 'text-[var(--admin-error)]' : 'text-[var(--admin-success)]'}`}>
                  {selected.is_banned ? (isBn ? 'স্থগিত' : 'Suspended') : isBn ? 'সক্রিয়' : 'Active'}
                </p>
              </div>
              <div className="rounded-[var(--admin-radius-control)] bg-[var(--admin-card)] border border-[var(--admin-border)] p-3">
                <p className="text-[var(--admin-text-secondary)] flex items-center gap-1.5">
                  <Briefcase className="h-3.5 w-3.5 text-[var(--admin-warning)]" aria-hidden="true" />
                  <span>{isBn ? 'পদবি' : 'Designation'}</span>
                </p>
                <p className="mt-1 font-medium text-[var(--admin-text)] truncate">{selected.designation || '—'}</p>
              </div>
              <div className="rounded-[var(--admin-radius-control)] bg-[var(--admin-card)] border border-[var(--admin-border)] p-3">
                <p className="text-[var(--admin-text-secondary)] flex items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5 text-[var(--admin-info)]" aria-hidden="true" />
                  <span>{isBn ? 'শাখা' : 'Branch'}</span>
                </p>
                <p className="mt-1 font-medium text-[var(--admin-text)] truncate">{selected.branch || '—'}</p>
              </div>
              <div className="rounded-[var(--admin-radius-control)] bg-[var(--admin-card)] border border-[var(--admin-border)] p-3">
                <p className="text-[var(--admin-text-secondary)] flex items-center gap-1.5">
                  <Languages className="h-3.5 w-3.5 text-[var(--admin-success)]" aria-hidden="true" />
                  <span>{isBn ? 'ভাষা' : 'Language'}</span>
                </p>
                <p className="mt-1 font-medium text-[var(--admin-text)]">{selected.language_pref === 'bn' ? 'বাংলা' : 'English'}</p>
              </div>
              <div className="rounded-[var(--admin-radius-control)] bg-[var(--admin-card)] border border-[var(--admin-border)] p-3">
                <p className="text-[var(--admin-text-secondary)] flex items-center gap-1.5">
                  <Shield className="h-3.5 w-3.5 text-[var(--admin-red-bright)] fill-[#E11D38] dark:fill-[#FF2E4C]" aria-hidden="true" />
                  <span>{isBn ? 'রোল' : 'Role'}</span>
                </p>
                <p className="mt-1 font-medium text-[var(--admin-text)]">
                  {selected.admin_role ? getAdminRoleLabel(selected.admin_role, isBn) : isBn ? 'শ্রমিক' : 'Worker'}
                </p>
              </div>
            </div>

            {can('manage_users') && (
              <div className="flex flex-wrap gap-2">
                {selected.id !== currentAdminUid && (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmState({ open: true, target: selected, nextBanned: !selected.is_banned })
                    }
                    className={`btn-xs inline-flex items-center gap-1.5 rounded-[var(--admin-radius-control)] px-3 py-2 text-white transition-colors ${
                      selected.is_banned ? 'admin-press bg-[#047857] dark:bg-[#10B981] dark:text-[#07080A] hover:bg-[#065F46] dark:hover:bg-[#34D399]' : 'admin-press bg-gradient-to-b from-[#FF3B57] to-[#D91632] hover:bg-[var(--admin-red-hover)]'
                    }`}
                  >
                    {selected.is_banned ? <ShieldCheck className="h-3.5 w-3.5" /> : <ShieldBan className="h-3.5 w-3.5" />}
                    <span>
                      {selected.is_banned
                        ? isBn ? 'অ্যাকাউন্ট সক্রিয় করুন' : 'Restore Account'
                        : isBn ? 'অ্যাকাউন্ট স্থগিত করুন' : 'Suspend Account'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void handleResetPassword(selected.email)}
                  className="admin-secondary-btn inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>{isBn ? 'রিসেট লিংক পাঠান' : 'Send Password Reset'}</span>
                </button>
              </div>
            )}

            {/* Send Targeted Notification */}
            {can('manage_notifications') && (
              <form onSubmit={handleSendUserNotification} className="space-y-2.5 border-t border-[var(--admin-border)] pt-4">
                <h3 className="text-[13px] font-semibold text-[var(--admin-text)] flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-[var(--admin-radius-control)] admin-shimmer-badge bg-gradient-to-b from-[#FF3B57] to-[#D91632] text-white border border-white/20">
                    <Send className="h-3 w-3" />
                  </span>
                  <span>{isBn ? 'অ্যাকাউন্টে নোটিফিকেশন পাঠান' : 'Send Account Notification'}</span>
                </h3>
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={notifTitle}
                    onChange={(e) => setNotifTitle(e.target.value)}
                    placeholder="Title (EN)"
                    className="admin-input"
                  />
                  <input
                    type="text"
                    value={notifTitleBn}
                    onChange={(e) => setNotifTitleBn(e.target.value)}
                    placeholder="শিরোনাম (বাংলা)"
                    className="admin-input"
                  />
                </div>
                <textarea
                  rows={2}
                  value={notifMessage}
                  onChange={(e) => setNotifMessage(e.target.value)}
                  placeholder="Message (EN)"
                  className="admin-input resize-none"
                />
                <textarea
                  rows={2}
                  value={notifMessageBn}
                  onChange={(e) => setNotifMessageBn(e.target.value)}
                  placeholder="বার্তা (বাংলা - ঐচ্ছিক)"
                  className="admin-input resize-none"
                />
                <div className="grid grid-cols-2 gap-2.5 items-center">
                  <ModernSelect
                    variant="admin"
                    ariaLabel={isBn ? 'নোটিফিকেশন ধরন' : 'Notification type'}
                    value={notifType}
                    onChange={(val) => setNotifType(val as 'general' | 'holiday' | 'salary' | 'ot' | 'attendance')}
                    options={[
                      { value: 'general', label: 'General' },
                      { value: 'holiday', label: 'Holiday' },
                      { value: 'salary', label: 'Salary' },
                      { value: 'ot', label: 'Overtime' },
                      { value: 'attendance', label: 'Attendance' },
                    ]}
                    menuMinWidth={160}
                  />
                  <button
                    type="submit"
                    disabled={busyAction || !notifTitle.trim() || !notifMessage.trim()}
                    className="admin-primary-btn h-[38px] inline-flex items-center justify-center gap-1.5 px-3.5 text-xs font-medium"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{isBn ? 'পাঠান' : 'Send Notice'}</span>
                  </button>
                </div>
              </form>
            )}

            {/* Internal Admin Notes */}
            <div className="space-y-3 border-t border-[var(--admin-border)] pt-4">
              <h3 className="text-[13px] font-semibold text-[var(--admin-text)] flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-[var(--admin-radius-control)] admin-shimmer-badge bg-gradient-to-b from-[#FBBF24] to-[#D97706] text-[#07080A] border border-white/25">
                  <MessageSquarePlus className="h-3 w-3" />
                </span>
                <span>{isBn ? 'অভ্যন্তরীণ অ্যাডমিন নোট' : 'Internal Admin Notes'}</span>
              </h3>
              {can('manage_users') && (
                <form onSubmit={handleAddNote} className="space-y-2">
                  <textarea
                    rows={2}
                    value={newNote}
                    onChange={(e) => setNewNote(e.target.value)}
                    placeholder={isBn ? 'শুধুমাত্র অ্যাডমিনদের জন্য নোট...' : 'Internal note (hidden from user)...'}
                    className="admin-input resize-none"
                  />
                  <button
                    type="submit"
                    disabled={busyAction || !newNote.trim()}
                    className="admin-secondary-btn px-3 py-1.5 text-xs font-medium"
                  >
                    {isBn ? 'নোট যোগ করুন' : 'Add Note'}
                  </button>
                </form>
              )}
              {notesError && (
                <AdminErrorBanner variant="warning" title={isBn ? 'নোট লোড ব্যর্থ' : 'Notes Notice'} message={notesError} />
              )}
              <div className="space-y-2">
                {loadingDetails ? (
                  <AdminLoadingRows rows={2} />
                ) : notes.length === 0 ? (
                  <p className="text-xs text-[var(--admin-text-secondary)]">{isBn ? 'কোনো নোট নেই।' : 'No internal notes yet.'}</p>
                ) : (
                  notes.map((n) => (
                    <div key={n.id} className="rounded-[var(--admin-radius-control)] border border-[var(--admin-border)] bg-[var(--admin-card)] p-3 text-xs space-y-1">
                      <p className="text-[var(--admin-text)] leading-relaxed">{n.note}</p>
                      <p className="text-[var(--admin-text-secondary)]">
                        {n.admin_email} · {new Date(n.created_at).toLocaleString()}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* User Audit Events */}
            {can('view_audit_logs') && (
              <div className="space-y-2 border-t border-[var(--admin-border)] pt-4">
                <h3 className="text-[13px] font-semibold text-[var(--admin-text)] flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-[var(--admin-radius-control)] admin-shimmer-badge bg-gradient-to-b from-[#38BDF8] to-[#0284C7] text-white dark:from-[#7DD3FC] dark:to-[#0EA5E9] dark:text-[#07080A] border border-white/20">
                    <ClipboardList className="h-3 w-3" />
                  </span>
                  <span>{isBn ? 'অডিট ইতিহাস' : 'Account Audit Events'}</span>
                </h3>
                {auditError ? (
                  <AdminErrorBanner variant="warning" title={isBn ? 'অডিট ইতিহাস লোড ব্যর্থ' : 'Audit Notice'} message={auditError} />
                ) : loadingDetails ? (
                  <AdminLoadingRows rows={2} />
                ) : userAudit.length === 0 ? (
                  <p className="text-xs text-[var(--admin-text-secondary)]">{isBn ? 'এই অ্যাকাউন্টে কোনো অডিট লগ নেই।' : 'No audit events recorded for this account.'}</p>
                ) : (
                  <div className="space-y-2">
                    {userAudit.map((ev) => (
                      <div key={ev.id} className="rounded-[var(--admin-radius-control)] border border-[var(--admin-border)] bg-[var(--admin-card)] p-2.5 text-xs">
                        <p className="font-medium text-[var(--admin-text)]">{ev.action}</p>
                        <p className="text-[var(--admin-text-secondary)] mt-0.5">
                          {ev.reason || '—'} · {new Date(ev.created_at).toLocaleString()}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <AdminConfirmDialog
        open={confirmState.open}
        title={
          confirmState.nextBanned
            ? isBn ? 'অ্যাকাউন্ট স্থগিত করবেন?' : 'Suspend Account?'
            : isBn ? 'অ্যাকাউন্ট পুনরুদ্ধার করবেন?' : 'Restore Account?'
        }
        description={
          confirmState.nextBanned
            ? isBn
              ? `${confirmState.target?.email} অ্যাকাউন্টটি স্থগিত করলে ব্যবহারকারী আর লগইন করতে পারবেন না। তবে কোনো ব্যক্তিগত ডেটা মুছে যাবে না।`
              : `Suspending ${confirmState.target?.email} blocks login immediately without deleting any personal payroll records.`
            : isBn
              ? `${confirmState.target?.email} অ্যাকাউন্টটি পুনরায় সক্রিয় করা হবে।`
              : `Restoring ${confirmState.target?.email} allows the user to sign in again.`
        }
        confirmLabel={
          confirmState.nextBanned
            ? isBn ? 'স্থগিত করুন' : 'Suspend'
            : isBn ? 'সক্রিয় করুন' : 'Restore'
        }
        cancelLabel={isBn ? 'বাতিল' : 'Cancel'}
        requireReason
        reasonLabel={isBn ? 'কারণ (অডিট লগে সংরক্ষিত হবে)' : 'Reason (recorded in audit log)'}
        danger={confirmState.nextBanned}
        busy={busyAction}
        onConfirm={(reason) => void handleConfirmStatus(reason)}
        onCancel={() => setConfirmState({ open: false, target: null, nextBanned: true })}
      />

      <AdminConfirmDialog
        open={bulkConfirm.open}
        title={
          bulkConfirm.nextBanned
            ? isBn ? `${selectedEligibleIds.length}টি অ্যাকাউন্ট স্থগিত করবেন?` : `Suspend ${selectedEligibleIds.length} account(s)?`
            : isBn ? `${selectedEligibleIds.length}টি অ্যাকাউন্ট সক্রিয় করবেন?` : `Restore ${selectedEligibleIds.length} account(s)?`
        }
        description={
          bulkConfirm.nextBanned
            ? isBn
              ? 'নির্বাচিত অ্যাকাউন্টগুলো স্থগিত হলে লগইন বন্ধ হবে; কোনো ব্যক্তিগত ডেটা মুছে যাবে না। (নিজের ও সুপার অ্যাডমিন অ্যাকাউন্ট বাদ দেওয়া হয়েছে।)'
              : 'Selected accounts will be blocked from signing in without deleting payroll records. (Your own account and super admins are excluded.)'
            : isBn
              ? 'নির্বাচিত অ্যাকাউন্টগুলো পুনরায় সক্রিয় করা হবে।'
              : 'Selected accounts will be allowed to sign in again.'
        }
        confirmLabel={
          bulkConfirm.nextBanned
            ? isBn ? 'একসাথে স্থগিত' : 'Bulk Suspend'
            : isBn ? 'একসাথে সক্রিয়' : 'Bulk Restore'
        }
        cancelLabel={isBn ? 'বাতিল' : 'Cancel'}
        requireReason
        reasonLabel={isBn ? 'কারণ (অডিট লগে সংরক্ষিত হবে)' : 'Reason (recorded in audit log)'}
        danger={bulkConfirm.nextBanned}
        busy={busyAction}
        onConfirm={(reason) => void handleConfirmBulkStatus(reason)}
        onCancel={() => setBulkConfirm({ open: false, nextBanned: true })}
      />

      <AdminConfirmDialog
        open={deletionConfirm.open}
        title={
          isBn
            ? `ডিলিট রিকোয়েস্ট স্ট্যাটাস: ${deletionConfirm.nextStatus}?`
            : `Update request to "${deletionConfirm.nextStatus}"?`
        }
        description={
          isBn
            ? `${deletionConfirm.req?.user_email} এর অ্যাকাউন্ট ডিলিট রিকোয়েস্ট আপডেট হবে। এটি স্বয়ংক্রিয়ভাবে ডাটাবেস রেকর্ড মুছে ফেলে না।`
            : `Updates the workflow status for ${deletionConfirm.req?.user_email}. Actual account data purge must follow your verified retention procedure.`
        }
        confirmLabel={isBn ? 'আপডেট করুন' : 'Update Status'}
        cancelLabel={isBn ? 'বাতিল' : 'Cancel'}
        requireReason
        reasonLabel={isBn ? 'নোট / কারণ (অডিট লগে সংরক্ষিত হবে)' : 'Note / Reason (recorded in audit log)'}
        danger={deletionConfirm.nextStatus === 'completed'}
        busy={busyAction}
        onConfirm={(reason) => void handleConfirmDeletionStatus(reason)}
        onCancel={() => setDeletionConfirm({ open: false, req: null, nextStatus: 'processing' })}
      />
    </div>
  );
};
