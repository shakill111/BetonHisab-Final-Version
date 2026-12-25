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
import { buildCsvDocument, getAdminRoleLabel } from '../../services/adminAuthHelpers';
import {
  addUserNote,
  fetchAdminUsers,
  fetchAuditLogs,
  fetchUserNotes,
  sendNotificationAdmin,
  setAdminUserStatus,
  triggerUserPasswordReset,
} from '../../services/adminService';
import type { AdminAuditLog, AdminUserNote, AdminUserSummary } from '../../types/admin';

interface AdminUsersPageProps {
  defaultFilter?: 'all' | 'active' | 'banned';
}

const USER_FILTER_ROUTES: Record<'all' | 'active' | 'banned', string> = {
  all: '/admin/users',
  active: '/admin/users/active',
  banned: '/admin/users/suspended',
};

export const AdminUsersPage: React.FC<AdminUsersPageProps> = ({ defaultFilter = 'all' }) => {
  const { i18n } = useTranslation();
  const isBn = i18n.language === 'bn';
  const location = useLocation();
  const navigate = useNavigate();
  const { email: adminEmail, adminRole, userId: currentAdminUid, can } = useAdminAuth();

  const [filter, setFilter] = useState<'all' | 'active' | 'banned'>(defaultFilter);
  const [roleFilter, setRoleFilter] = useState<'all' | 'worker' | 'admin'>('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sortBy, setSortBy] = useState<'created_at' | 'email' | 'updated_at'>('created_at');
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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
    setFilter(defaultFilter);
    setPage(1);
  }, [defaultFilter]);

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
    void loadUsers();
  }, [loadUsers]);

  const handleExportCsv = () => {
    if (users.length === 0) return;
    const csv = buildCsvDocument(
      ['Public ID', 'Name', 'Email', 'Role', 'Status', 'Designation', 'Branch', 'Language', 'Profile Completed', 'Joined'],
      users.map((u) => [
        u.public_id || '',
        u.full_name || '',
        u.email,
        u.admin_role || 'worker',
        u.is_banned ? 'suspended' : 'active',
        u.designation || '',
        u.branch || '',
        u.language_pref || '',
        u.profile_completed ? 'yes' : 'no',
        u.created_at,
      ])
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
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
        ]}
        activeKey={filter}
        onChange={(k) => {
          const nextFilter = k as 'all' | 'active' | 'banned';
          const targetPath = USER_FILTER_ROUTES[nextFilter];
          if (targetPath !== location.pathname) {
            navigate(targetPath);
          } else {
            setFilter(nextFilter);
            setPage(1);
          }
        }}
      />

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
            <table className="w-full min-w-[860px] text-left border-collapse">
              <thead>
                <tr className="border-b border-[#232329] text-[11px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
                  <th className="py-2.5 pl-0 pr-4 w-[240px] whitespace-nowrap">{isBn ? 'ব্যবহারকারী' : 'Account'}</th>
                  <th className="py-2.5 px-3 w-[125px] whitespace-nowrap">{isBn ? 'পাবলিক আইডি' : 'Public ID'}</th>
                  <th className="py-2.5 px-3 w-[120px] whitespace-nowrap">{isBn ? 'ধরন' : 'Role'}</th>
                  <th className="py-2.5 px-3 w-[105px] whitespace-nowrap">{isBn ? 'স্ট্যাটাস' : 'Status'}</th>
                  <th className="py-2.5 px-3 w-[105px] whitespace-nowrap">{isBn ? 'প্রোফাইল' : 'Profile'}</th>
                  <th className="py-2.5 px-3 w-[110px] whitespace-nowrap">{isBn ? 'নিবন্ধন' : 'Joined'}</th>
                  <th className="py-2.5 pl-3 pr-0 w-[160px] text-right whitespace-nowrap">{isBn ? 'অ্যাকশন' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1D1D22] text-[13px]">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-[#1A1A20]/55 transition-colors">
                    <td className="py-3 pl-0 pr-4 align-middle min-w-0">
                      <p className="font-medium text-[#F4F4F5] truncate max-w-[230px]">
                        {u.full_name || u.email}
                      </p>
                      <p className="text-xs text-[#A1A1AA] truncate max-w-[230px]">{u.email}</p>
                    </td>
                    <td className="py-3 px-3 align-middle whitespace-nowrap font-mono text-xs text-[#D4D4D8] tabular-nums">
                      {u.public_id || '—'}
                    </td>
                    <td className="py-3 px-3 align-middle whitespace-nowrap text-xs text-[#D4D4D8]">
                      {u.admin_role ? getAdminRoleLabel(u.admin_role, isBn) : isBn ? 'শ্রমিক' : 'Worker'}
                    </td>
                    <td className="py-3 px-3 align-middle whitespace-nowrap text-xs font-semibold">
                      {u.is_banned ? (
                        <span className="inline-flex items-center rounded px-2 py-0.5 text-[11px] bg-[#E5484D] text-white">
                          {isBn ? 'স্থগিত' : 'Suspended'}
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded px-2 py-0.5 text-[11px] bg-[#30A46C] text-white">
                          {isBn ? 'সক্রিয়' : 'Active'}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 align-middle whitespace-nowrap text-xs text-[#D4D4D8]">
                      {u.profile_completed ? (isBn ? 'সম্পূর্ণ' : 'Complete') : isBn ? 'অসম্পূর্ণ' : 'Incomplete'}
                    </td>
                    <td className="py-3 px-3 align-middle whitespace-nowrap text-xs text-[#A1A1AA] tabular-nums">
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
                                ? 'border-[#30A46C] bg-[#30A46C] hover:bg-[#2B9361]'
                                : 'border-[#E5484D] bg-[#E5484D] hover:bg-[#EE5B60]'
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
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="mt-4 pt-3.5 border-t border-[#232329] flex items-center justify-between text-xs text-[#A1A1AA]">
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

      {/* Account Detail Drawer */}
      {selected && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            onClick={() => {
              if (!busyAction) setSelected(null);
            }}
            className="absolute inset-0 bg-black/70 backdrop-blur-[2px]"
          />
          <div className="relative z-10 w-full max-w-lg h-full overflow-y-auto admin-scroll-area bg-[#0F0F12] border-l border-[#232329] p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-[#232329] pb-4">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-[#F4F4F5] truncate">
                  {selected.full_name || selected.email}
                </h2>
                <p className="text-xs text-[#A1A1AA] truncate mt-0.5">{selected.email}</p>
              </div>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => {
                  if (!busyAction) setSelected(null);
                }}
                aria-label="Close details"
                className="rounded-[var(--admin-radius-control)] p-1.5 text-[#A1A1AA] hover:bg-[#1A1A20] hover:text-[#F4F4F5] disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-[var(--admin-radius-control)] bg-[#141418] border border-[#232329] p-3">
                <p className="text-[#A1A1AA] flex items-center gap-1.5">
                  <Hash className="h-3.5 w-3.5 text-[#3B82F6]" aria-hidden="true" />
                  <span>{isBn ? 'পাবলিক আইডি' : 'Public ID'}</span>
                </p>
                <p className="mt-1 font-mono font-medium text-[#F4F4F5] tabular-nums">{selected.public_id || '—'}</p>
              </div>
              <div className="rounded-[var(--admin-radius-control)] bg-[#141418] border border-[#232329] p-3">
                <p className="text-[#A1A1AA] flex items-center gap-1.5">
                  {selected.is_banned ? (
                    <ShieldBan className="h-3.5 w-3.5 text-[#E5484D]" aria-hidden="true" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5 text-[#30A46C]" aria-hidden="true" />
                  )}
                  <span>{isBn ? 'স্ট্যাটাস' : 'Status'}</span>
                </p>
                <p className={`mt-1 font-semibold ${selected.is_banned ? 'text-[#FCA5A5]' : 'text-[#86EFAC]'}`}>
                  {selected.is_banned ? (isBn ? 'স্থগিত' : 'Suspended') : isBn ? 'সক্রিয়' : 'Active'}
                </p>
              </div>
              <div className="rounded-[var(--admin-radius-control)] bg-[#141418] border border-[#232329] p-3">
                <p className="text-[#A1A1AA] flex items-center gap-1.5">
                  <Briefcase className="h-3.5 w-3.5 text-[#E5A000]" aria-hidden="true" />
                  <span>{isBn ? 'পদবি' : 'Designation'}</span>
                </p>
                <p className="mt-1 font-medium text-[#F4F4F5] truncate">{selected.designation || '—'}</p>
              </div>
              <div className="rounded-[var(--admin-radius-control)] bg-[#141418] border border-[#232329] p-3">
                <p className="text-[#A1A1AA] flex items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5 text-[#3B82F6]" aria-hidden="true" />
                  <span>{isBn ? 'শাখা' : 'Branch'}</span>
                </p>
                <p className="mt-1 font-medium text-[#F4F4F5] truncate">{selected.branch || '—'}</p>
              </div>
              <div className="rounded-[var(--admin-radius-control)] bg-[#141418] border border-[#232329] p-3">
                <p className="text-[#A1A1AA] flex items-center gap-1.5">
                  <Languages className="h-3.5 w-3.5 text-[#30A46C]" aria-hidden="true" />
                  <span>{isBn ? 'ভাষা' : 'Language'}</span>
                </p>
                <p className="mt-1 font-medium text-[#F4F4F5]">{selected.language_pref === 'bn' ? 'বাংলা' : 'English'}</p>
              </div>
              <div className="rounded-[var(--admin-radius-control)] bg-[#141418] border border-[#232329] p-3">
                <p className="text-[#A1A1AA] flex items-center gap-1.5">
                  <Shield className="h-3.5 w-3.5 text-[#E5484D] fill-[#E5484D]" aria-hidden="true" />
                  <span>{isBn ? 'রোল' : 'Role'}</span>
                </p>
                <p className="mt-1 font-medium text-[#F4F4F5]">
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
                      selected.is_banned ? 'bg-[#30A46C] hover:bg-[#2B9361]' : 'bg-[#E5484D] hover:bg-[#EE5B60]'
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
              <form onSubmit={handleSendUserNotification} className="space-y-2.5 border-t border-[#232329] pt-4">
                <h3 className="text-[13px] font-semibold text-[#F4F4F5] flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-[var(--admin-radius-control)] bg-[#E5484D] text-white">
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
            <div className="space-y-3 border-t border-[#232329] pt-4">
              <h3 className="text-[13px] font-semibold text-[#F4F4F5] flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-[var(--admin-radius-control)] bg-[#E5A000] text-[#09090B]">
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
                  <p className="text-xs text-[#A1A1AA]">{isBn ? 'কোনো নোট নেই।' : 'No internal notes yet.'}</p>
                ) : (
                  notes.map((n) => (
                    <div key={n.id} className="rounded-[var(--admin-radius-control)] border border-[#232329] bg-[#141418] p-3 text-xs space-y-1">
                      <p className="text-[#F4F4F5] leading-relaxed">{n.note}</p>
                      <p className="text-[#A1A1AA]">
                        {n.admin_email} · {new Date(n.created_at).toLocaleString()}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* User Audit Events */}
            {can('view_audit_logs') && (
              <div className="space-y-2 border-t border-[#232329] pt-4">
                <h3 className="text-[13px] font-semibold text-[#F4F4F5] flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-[var(--admin-radius-control)] bg-[#3B82F6] text-white">
                    <ClipboardList className="h-3 w-3" />
                  </span>
                  <span>{isBn ? 'অডিট ইতিহাস' : 'Account Audit Events'}</span>
                </h3>
                {auditError ? (
                  <AdminErrorBanner variant="warning" title={isBn ? 'অডিট ইতিহাস লোড ব্যর্থ' : 'Audit Notice'} message={auditError} />
                ) : loadingDetails ? (
                  <AdminLoadingRows rows={2} />
                ) : userAudit.length === 0 ? (
                  <p className="text-xs text-[#A1A1AA]">{isBn ? 'এই অ্যাকাউন্টে কোনো অডিট লগ নেই।' : 'No audit events recorded for this account.'}</p>
                ) : (
                  <div className="space-y-2">
                    {userAudit.map((ev) => (
                      <div key={ev.id} className="rounded-[var(--admin-radius-control)] border border-[#232329] bg-[#141418] p-2.5 text-xs">
                        <p className="font-medium text-[#F4F4F5]">{ev.action}</p>
                        <p className="text-[#A1A1AA] mt-0.5">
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
    </div>
  );
};
