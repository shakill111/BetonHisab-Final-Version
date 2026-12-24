import React, { useCallback, useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  KeyRound,
  MessageSquarePlus,
  RefreshCw,
  Search,
  Send,
  ShieldBan,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import {
  AdminCard,
  AdminConfirmDialog,
  AdminEmptyState,
  AdminErrorBanner,
  AdminLoadingRows,
  AdminPageHeader,
} from '../../components/admin/AdminUI';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { getAdminRoleLabel } from '../../services/adminAuthHelpers';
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
    <div className="space-y-6">
      <AdminPageHeader
        title={
          filter === 'active'
            ? isBn ? 'সক্রিয় ব্যবহারকারী' : 'Active Users'
            : filter === 'banned'
              ? isBn ? 'স্থগিত ব্যবহারকারী' : 'Suspended Users'
              : isBn ? 'সকল ব্যবহারকারী' : 'User Management'
        }
        description={
          isBn
            ? 'শুধুমাত্র অ্যাকাউন্ট মেটাডেটা দেখানো হয়। ব্যক্তিগত বেতন, হাজিরা ও পে-স্লিপ রেকর্ড গোপনীয় থাকে।'
            : 'Shows account metadata only. Personal salary, attendance, and PaySlip records remain protected by privacy isolation.'
        }
        actions={
          <button
            type="button"
            onClick={() => void loadUsers()}
            className="inline-flex items-center gap-2 rounded-xl border border-[#2C313B] bg-[#15181D] px-4 py-2 text-sm font-semibold text-white hover:border-[#FF303B]/50 transition-colors"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>{isBn ? 'রিফ্রেশ' : 'Refresh'}</span>
          </button>
        }
      />

      {errorMsg && (
        <AdminErrorBanner
          variant="error"
          title={isBn ? 'ব্যবহারকারী লোড ব্যর্থ' : 'Failed to load users'}
          message={errorMsg}
        />
      )}

      {/* Filter & Search Bar */}
      <AdminCard>
        <div className="flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0B0D11] border border-[#242830] w-fit">
            {(['all', 'active', 'banned'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setFilter(tab);
                  setPage(1);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  filter === tab
                    ? 'bg-[#FF303B] text-white'
                    : 'text-[#A7ADB7] hover:text-white'
                }`}
              >
                {tab === 'all'
                  ? isBn ? 'সব' : 'All'
                  : tab === 'active'
                    ? isBn ? 'সক্রিয়' : 'Active'
                    : isBn ? 'স্থগিত' : 'Suspended'}
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 flex-1 md:max-w-lg">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-[#767D89] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder={isBn ? 'ইমেইল বা ৯-সংখ্যার আইডি...' : 'Search email or Public ID...'}
                className="admin-input pl-9"
              />
            </div>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'created_at' | 'email' | 'updated_at')}
              className="admin-input sm:w-44"
            >
              <option value="created_at">{isBn ? 'সর্বশেষ নিবন্ধিত' : 'Newest first'}</option>
              <option value="updated_at">{isBn ? 'সর্বশেষ আপডেট' : 'Recently updated'}</option>
              <option value="email">{isBn ? 'ইমেইল (A–Z)' : 'Email (A–Z)'}</option>
            </select>
          </div>
        </div>
      </AdminCard>

      {/* Users Table */}
      <AdminCard>
        {loading ? (
          <AdminLoadingRows rows={6} />
        ) : users.length === 0 ? (
          <AdminEmptyState
            icon={<Users className="h-5 w-5" />}
            title={isBn ? 'কোনো ব্যবহারকারী পাওয়া যায়নি' : 'No users found'}
            description={
              isBn
                ? 'ফিল্টার বা সার্চ পরিবর্তন করে আবার চেষ্টা করুন।'
                : 'Try adjusting your search query or account status filter.'
            }
          />
        ) : (
          <div className="overflow-x-auto admin-scroll-area -mx-5 px-5">
            <table className="w-full min-w-[760px] text-left border-collapse">
              <thead>
                <tr className="border-b border-[#242830] text-xs font-semibold text-[#767D89]">
                  <th className="py-3 pr-4">{isBn ? 'ব্যবহারকারী' : 'Account'}</th>
                  <th className="py-3 pr-4">{isBn ? 'পাবলিক আইডি' : 'Public ID'}</th>
                  <th className="py-3 pr-4">{isBn ? 'ধরন' : 'Role'}</th>
                  <th className="py-3 pr-4">{isBn ? 'স্ট্যাটাস' : 'Status'}</th>
                  <th className="py-3 pr-4">{isBn ? 'প্রোফাইল' : 'Profile'}</th>
                  <th className="py-3 pr-4">{isBn ? 'নিবন্ধন' : 'Joined'}</th>
                  <th className="py-3 text-right">{isBn ? 'অ্যাকশন' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E222A] text-sm">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-[#1A1E25]/60 transition-colors">
                    <td className="py-3 pr-4 min-w-0">
                      <p className="font-semibold text-white truncate max-w-[230px]">
                        {u.full_name || u.email}
                      </p>
                      <p className="text-xs text-[#767D89] truncate max-w-[230px]">{u.email}</p>
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs text-[#A7ADB7] tabular-nums">
                      {u.public_id || '—'}
                    </td>
                    <td className="py-3 pr-4 text-xs text-[#A7ADB7]">
                      {u.admin_role ? getAdminRoleLabel(u.admin_role, isBn) : isBn ? 'শ্রমিক' : 'Worker'}
                    </td>
                    <td className="py-3 pr-4 text-xs font-semibold">
                      {u.is_banned ? (
                        <span className="text-[#FF303B]">{isBn ? 'স্থগিত' : 'Suspended'}</span>
                      ) : (
                        <span className="text-[#22C55E]">{isBn ? 'সক্রিয়' : 'Active'}</span>
                      )}
                    </td>
                    <td className="py-3 pr-4 text-xs text-[#A7ADB7]">
                      {u.profile_completed ? (isBn ? 'সম্পূর্ণ' : 'Complete') : isBn ? 'অসম্পূর্ণ' : 'Incomplete'}
                    </td>
                    <td className="py-3 pr-4 text-xs text-[#767D89] tabular-nums">
                      {new Date(u.created_at).toLocaleDateString()}
                    </td>
                    <td className="py-3 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => void openDetails(u)}
                        className="rounded-lg border border-[#2C313B] bg-[#101216] px-2.5 py-1.5 text-xs font-semibold text-white hover:border-[#FF303B]/50"
                      >
                        {isBn ? 'বিস্তারিত' : 'Manage'}
                      </button>
                      {can('manage_users') && u.id !== currentAdminUid && (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({ open: true, target: u, nextBanned: !u.is_banned })
                          }
                          className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                            u.is_banned
                              ? 'bg-[#22C55E]/15 text-[#4ADE80] hover:bg-[#22C55E]/25'
                              : 'bg-[#FF303B]/15 text-[#FF6B73] hover:bg-[#FF303B]/25'
                          }`}
                        >
                          {u.is_banned
                            ? isBn ? 'সক্রিয় করুন' : 'Restore'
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
        <div className="mt-4 pt-4 border-t border-[#242830] flex items-center justify-between text-xs text-[#A7ADB7]">
          <span className="tabular-nums">
            {isBn ? `মোট ${total} জন` : `${total} total`} · {isBn ? `পৃষ্ঠা ${page}/${totalPages}` : `Page ${page} of ${totalPages}`}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-[#2C313B] p-1.5 hover:border-[#FF303B]/50 disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-lg border border-[#2C313B] p-1.5 hover:border-[#FF303B]/50 disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </AdminCard>

      {/* Account Detail Drawer */}
      {selected && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            onClick={() => setSelected(null)}
            className="absolute inset-0 bg-black/70 backdrop-blur-xs"
          />
          <div className="relative z-10 w-full max-w-lg h-full overflow-y-auto admin-scroll-area bg-[#101216] border-l border-[#242830] p-6 space-y-6">
            <div className="flex items-start justify-between gap-3 border-b border-[#242830] pb-4">
              <div className="min-w-0">
                <h2 className="text-lg font-bold text-white truncate">
                  {selected.full_name || selected.email}
                </h2>
                <p className="text-xs text-[#A7ADB7] truncate">{selected.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-lg p-1.5 text-[#A7ADB7] hover:bg-[#1A1E25] hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-[#15181D] border border-[#242830] p-3">
                <p className="text-[#767D89]">{isBn ? 'পাবলিক আইডি' : 'Public ID'}</p>
                <p className="mt-1 font-mono font-semibold text-white tabular-nums">{selected.public_id || '—'}</p>
              </div>
              <div className="rounded-xl bg-[#15181D] border border-[#242830] p-3">
                <p className="text-[#767D89]">{isBn ? 'স্ট্যাটাস' : 'Status'}</p>
                <p className={`mt-1 font-semibold ${selected.is_banned ? 'text-[#FF303B]' : 'text-[#22C55E]'}`}>
                  {selected.is_banned ? (isBn ? 'স্থগিত' : 'Suspended') : isBn ? 'সক্রিয়' : 'Active'}
                </p>
              </div>
              <div className="rounded-xl bg-[#15181D] border border-[#242830] p-3">
                <p className="text-[#767D89]">{isBn ? 'শাখা' : 'Branch'}</p>
                <p className="mt-1 font-semibold text-white truncate">{selected.branch || '—'}</p>
              </div>
              <div className="rounded-xl bg-[#15181D] border border-[#242830] p-3">
                <p className="text-[#767D89]">{isBn ? 'ভাষা' : 'Language'}</p>
                <p className="mt-1 font-semibold text-white">{selected.language_pref === 'bn' ? 'বাংলা' : 'English'}</p>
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
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold text-white ${
                      selected.is_banned ? 'bg-[#16A34A] hover:bg-[#15803D]' : 'bg-[#FF303B] hover:bg-[#FF1744]'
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
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#2C313B] bg-[#15181D] px-3.5 py-2 text-xs font-semibold text-white hover:border-[#FF303B]/50"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>{isBn ? 'রিসেট লিংক পাঠান' : 'Send Password Reset'}</span>
                </button>
              </div>
            )}

            {/* Send Targeted Notification */}
            {can('manage_notifications') && (
              <form onSubmit={handleSendUserNotification} className="space-y-2.5 border-t border-[#242830] pt-4">
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Send className="h-4 w-4 text-[#FF303B]" />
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
                  className="admin-primary-btn rounded-xl px-4 py-2 text-xs font-bold"
                >
                  {isBn ? 'পাঠান' : 'Send Notice'}
                </button>
              </form>
            )}

            {/* Internal Admin Notes */}
            <div className="space-y-3 border-t border-[#242830] pt-4">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <MessageSquarePlus className="h-4 w-4 text-[#FF303B]" />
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
                    className="rounded-xl border border-[#2C313B] bg-[#15181D] px-3.5 py-2 text-xs font-semibold text-white hover:border-[#FF303B]/50 disabled:opacity-40"
                  >
                    {isBn ? 'নোট যোগ করুন' : 'Add Note'}
                  </button>
                </form>
              )}
              <div className="space-y-2">
                {notes.length === 0 ? (
                  <p className="text-xs text-[#767D89]">{isBn ? 'কোনো নোট নেই।' : 'No internal notes yet.'}</p>
                ) : (
                  notes.map((n) => (
                    <div key={n.id} className="rounded-lg border border-[#242830] bg-[#15181D] p-3 text-xs space-y-1">
                      <p className="text-white leading-relaxed">{n.note}</p>
                      <p className="text-[#767D89]">
                        {n.admin_email} · {new Date(n.created_at).toLocaleString()}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* User Audit Events */}
            {userAudit.length > 0 && (
              <div className="space-y-2 border-t border-[#242830] pt-4">
                <h3 className="text-sm font-semibold text-white">{isBn ? 'অডিট ইতিহাস' : 'Account Audit Events'}</h3>
                <div className="space-y-2">
                  {userAudit.map((ev) => (
                    <div key={ev.id} className="rounded-lg border border-[#242830] bg-[#15181D] p-2.5 text-xs">
                      <p className="font-semibold text-white">{ev.action}</p>
                      <p className="text-[#767D89]">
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
