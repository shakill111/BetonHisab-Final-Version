import React, { useCallback, useEffect, useState } from 'react';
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
  Search,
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
  AdminTabs,
} from '../../components/admin/AdminUI';
import { useAdminAuth } from '../../context/AdminAuthContext';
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

export const AdminUsersPage: React.FC<AdminUsersPageProps> = ({ defaultFilter = 'all' }) => {
  const { i18n } = useTranslation();
  const isBn = i18n.language === 'bn';
  const { email: adminEmail, adminRole, userId: currentAdminUid, can } = useAdminAuth();

  const [filter, setFilter] = useState<'all' | 'active' | 'banned'>(defaultFilter);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'created_at' | 'email' | 'updated_at'>('created_at');
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selected, setSelected] = useState<AdminUserSummary | null>(null);
  const [notes, setNotes] = useState<AdminUserNote[]>([]);
  const [userAudit, setUserAudit] = useState<AdminAuditLog[]>([]);
  const [newNote, setNewNote] = useState('');
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMessage, setNotifMessage] = useState('');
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

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const res = await fetchAdminUsers({
      search,
      statusFilter: filter,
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
  }, [filter, page, search, sortBy]);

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
    setNotifMessage('');
    const [notesRes, auditRes] = await Promise.all([
      fetchUserNotes(user.id),
      can('view_audit_logs') ? fetchAuditLogs({ search: user.id, limit: 15 }) : Promise.resolve({ ok: true, data: [] }),
    ]);
    setNotes(notesRes.ok && notesRes.data ? notesRes.data : []);
    setUserAudit(auditRes.ok && auditRes.data ? auditRes.data : []);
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
        title_bn: notifTitle,
        message: notifMessage,
        message_bn: notifMessage,
        type: 'general',
        is_global: false,
        target_user_id: selected.id,
      },
      { adminEmail: adminEmail ?? '', adminRole: adminRole ?? '' }
    );
    setBusyAction(false);
    if (res.ok) {
      setNotifTitle('');
      setNotifMessage('');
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
          setFilter(k as 'all' | 'active' | 'banned');
          setPage(1);
        }}
      />

      {/* Search & Sort Toolbar */}
      <div className="flex flex-col sm:flex-row gap-2.5 sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="h-3.5 w-3.5 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={isBn ? 'ইমেইল বা ৯-সংখ্যার আইডি...' : 'Search email or Public ID...'}
            className="admin-input pl-8"
          />
        </div>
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
          className="sm:w-44"
          menuMinWidth={190}
        />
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
            <table className="w-full min-w-[760px] text-left border-collapse">
              <thead>
                <tr className="border-b border-[#232329] text-[11px] font-medium uppercase tracking-wider text-[#71717A]">
                  <th className="py-2.5 pr-4">{isBn ? 'ব্যবহারকারী' : 'Account'}</th>
                  <th className="py-2.5 pr-4">{isBn ? 'পাবলিক আইডি' : 'Public ID'}</th>
                  <th className="py-2.5 pr-4">{isBn ? 'ধরন' : 'Role'}</th>
                  <th className="py-2.5 pr-4">{isBn ? 'স্ট্যাটাস' : 'Status'}</th>
                  <th className="py-2.5 pr-4">{isBn ? 'প্রোফাইল' : 'Profile'}</th>
                  <th className="py-2.5 pr-4">{isBn ? 'নিবন্ধন' : 'Joined'}</th>
                  <th className="py-2.5 text-right">{isBn ? 'অ্যাকশন' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1D1D22] text-[13px]">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-[#1A1A20]/55 transition-colors">
                    <td className="py-2.5 pr-4 min-w-0">
                      <p className="font-medium text-[#F4F4F5] truncate max-w-[230px]">
                        {u.full_name || u.email}
                      </p>
                      <p className="text-xs text-[#71717A] truncate max-w-[230px]">{u.email}</p>
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-xs text-[#A1A1AA] tabular-nums">
                      {u.public_id || '—'}
                    </td>
                    <td className="py-2.5 pr-4 text-xs text-[#A1A1AA]">
                      {u.admin_role ? getAdminRoleLabel(u.admin_role, isBn) : isBn ? 'শ্রমিক' : 'Worker'}
                    </td>
                    <td className="py-2.5 pr-4 text-xs font-medium">
                      {u.is_banned ? (
                        <span className="text-[#F27E82]">{isBn ? 'স্থগিত' : 'Suspended'}</span>
                      ) : (
                        <span className="text-[#5DC491]">{isBn ? 'সক্রিয়' : 'Active'}</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-4 text-xs text-[#A1A1AA]">
                      {u.profile_completed ? (isBn ? 'সম্পূর্ণ' : 'Complete') : isBn ? 'অসম্পূর্ণ' : 'Incomplete'}
                    </td>
                    <td className="py-2.5 pr-4 text-xs text-[#71717A] tabular-nums">
                      {new Date(u.created_at).toLocaleDateString()}
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => void openDetails(u)}
                        className="admin-secondary-btn px-2.5 py-1 text-xs font-medium"
                      >
                        {isBn ? 'বিস্তারিত' : 'Manage'}
                      </button>
                      {can('manage_users') && u.id !== currentAdminUid && (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({ open: true, target: u, nextBanned: !u.is_banned })
                          }
                          className={`btn-xs rounded-[var(--admin-radius-control)] border px-2.5 py-1 transition-colors ${
                            u.is_banned
                              ? 'border-[#30A46C]/30 bg-[#30A46C]/10 text-[#5DC491] hover:bg-[#30A46C]/18'
                              : 'border-[#E5484D]/30 bg-[#E5484D]/10 text-[#F27E82] hover:bg-[#E5484D]/18'
                          }`}
                        >
                          {u.is_banned
                            ? isBn ? 'সক্রিয়' : 'Restore'
                            : isBn ? 'স্থগিত' : 'Suspend'}
                        </button>
                      )}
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
            onClick={() => setSelected(null)}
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
                onClick={() => setSelected(null)}
                aria-label="Close details"
                className="rounded-[var(--admin-radius-control)] p-1.5 text-[#A1A1AA] hover:bg-[#1A1A20] hover:text-[#F4F4F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-[var(--admin-radius-control)] bg-[#141418] border border-[#232329] p-3">
                <p className="text-[#71717A] flex items-center gap-1.5">
                  <Hash className="h-3 w-3" aria-hidden="true" />
                  <span>{isBn ? 'পাবলিক আইডি' : 'Public ID'}</span>
                </p>
                <p className="mt-1 font-mono font-medium text-[#F4F4F5] tabular-nums">{selected.public_id || '—'}</p>
              </div>
              <div className="rounded-[var(--admin-radius-control)] bg-[#141418] border border-[#232329] p-3">
                <p className="text-[#71717A] flex items-center gap-1.5">
                  {selected.is_banned ? (
                    <ShieldBan className="h-3 w-3 text-[#F27E82]" aria-hidden="true" />
                  ) : (
                    <ShieldCheck className="h-3 w-3 text-[#5DC491]" aria-hidden="true" />
                  )}
                  <span>{isBn ? 'স্ট্যাটাস' : 'Status'}</span>
                </p>
                <p className={`mt-1 font-medium ${selected.is_banned ? 'text-[#F27E82]' : 'text-[#5DC491]'}`}>
                  {selected.is_banned ? (isBn ? 'স্থগিত' : 'Suspended') : isBn ? 'সক্রিয়' : 'Active'}
                </p>
              </div>
              <div className="rounded-[var(--admin-radius-control)] bg-[#141418] border border-[#232329] p-3">
                <p className="text-[#71717A] flex items-center gap-1.5">
                  <Briefcase className="h-3 w-3" aria-hidden="true" />
                  <span>{isBn ? 'পদবি' : 'Designation'}</span>
                </p>
                <p className="mt-1 font-medium text-[#F4F4F5] truncate">{selected.designation || '—'}</p>
              </div>
              <div className="rounded-[var(--admin-radius-control)] bg-[#141418] border border-[#232329] p-3">
                <p className="text-[#71717A] flex items-center gap-1.5">
                  <Building2 className="h-3 w-3" aria-hidden="true" />
                  <span>{isBn ? 'শাখা' : 'Branch'}</span>
                </p>
                <p className="mt-1 font-medium text-[#F4F4F5] truncate">{selected.branch || '—'}</p>
              </div>
              <div className="rounded-[var(--admin-radius-control)] bg-[#141418] border border-[#232329] p-3">
                <p className="text-[#71717A] flex items-center gap-1.5">
                  <Languages className="h-3 w-3" aria-hidden="true" />
                  <span>{isBn ? 'ভাষা' : 'Language'}</span>
                </p>
                <p className="mt-1 font-medium text-[#F4F4F5]">{selected.language_pref === 'bn' ? 'বাংলা' : 'English'}</p>
              </div>
              <div className="rounded-[var(--admin-radius-control)] bg-[#141418] border border-[#232329] p-3">
                <p className="text-[#71717A] flex items-center gap-1.5">
                  <Shield className="h-3 w-3" aria-hidden="true" />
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
                  <Send className="h-3.5 w-3.5 text-[#E5484D]" />
                  <span>{isBn ? 'অ্যাকাউন্টে নোটিফিকেশন পাঠান' : 'Send Account Notification'}</span>
                </h3>
                <input
                  type="text"
                  value={notifTitle}
                  onChange={(e) => setNotifTitle(e.target.value)}
                  placeholder={isBn ? 'শিরোনাম' : 'Notification title'}
                  className="admin-input"
                />
                <textarea
                  rows={2}
                  value={notifMessage}
                  onChange={(e) => setNotifMessage(e.target.value)}
                  placeholder={isBn ? 'বার্তা লিখুন...' : 'Message content...'}
                  className="admin-input resize-none"
                />
                <button
                  type="submit"
                  disabled={busyAction || !notifTitle.trim() || !notifMessage.trim()}
                  className="admin-primary-btn px-3.5 py-2 text-xs font-medium"
                >
                  {isBn ? 'পাঠান' : 'Send Notice'}
                </button>
              </form>
            )}

            {/* Internal Admin Notes */}
            <div className="space-y-3 border-t border-[#232329] pt-4">
              <h3 className="text-[13px] font-semibold text-[#F4F4F5] flex items-center gap-2">
                <MessageSquarePlus className="h-3.5 w-3.5 text-[#E5484D]" />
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
              <div className="space-y-2">
                {notes.length === 0 ? (
                  <p className="text-xs text-[#71717A]">{isBn ? 'কোনো নোট নেই।' : 'No internal notes yet.'}</p>
                ) : (
                  notes.map((n) => (
                    <div key={n.id} className="rounded-[var(--admin-radius-control)] border border-[#232329] bg-[#141418] p-3 text-xs space-y-1">
                      <p className="text-[#F4F4F5] leading-relaxed">{n.note}</p>
                      <p className="text-[#71717A]">
                        {n.admin_email} · {new Date(n.created_at).toLocaleString()}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* User Audit Events */}
            {userAudit.length > 0 && (
              <div className="space-y-2 border-t border-[#232329] pt-4">
                <h3 className="text-[13px] font-semibold text-[#F4F4F5] flex items-center gap-2">
                  <ClipboardList className="h-3.5 w-3.5 text-[#E5484D]" />
                  <span>{isBn ? 'অডিট ইতিহাস' : 'Account Audit Events'}</span>
                </h3>
                <div className="space-y-2">
                  {userAudit.map((ev) => (
                    <div key={ev.id} className="rounded-[var(--admin-radius-control)] border border-[#232329] bg-[#141418] p-2.5 text-xs">
                      <p className="font-medium text-[#F4F4F5]">{ev.action}</p>
                      <p className="text-[#71717A] mt-0.5">
                        {ev.reason || '—'} · {new Date(ev.created_at).toLocaleString()}
                      </p>
                    </div>
                  ))}
                </div>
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
