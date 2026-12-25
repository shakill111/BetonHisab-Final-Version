import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Inbox, LifeBuoy, MessageSquare, RefreshCw, Save, StickyNote, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import {
  AdminCard,
  AdminEmptyState,
  AdminErrorBanner,
  AdminLoadingRows,
  AdminPageHeader,
  AdminSearchInput,
} from '../../components/admin/AdminUI';
import { ModernSelect } from '../../components/ModernSelect';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useOverlayLayer } from '../../context/OverlayHistoryContext';
import {
  addTicketNote,
  fetchSupportTickets,
  fetchTicketNotes,
  updateSupportTicket,
} from '../../services/adminService';
import type {
  SupportTicket,
  SupportTicketCategory,
  SupportTicketNote,
  SupportTicketPriority,
  SupportTicketStatus,
} from '../../types/admin';

type CategoryFilter = 'all' | SupportTicketCategory;

const SUPPORT_CATEGORY_ROUTES: Partial<Record<CategoryFilter, string>> = {
  all: '/admin/support',
  feedback: '/admin/support/feedback',
  bug_report: '/admin/support/bugs',
};

const VALID_QUERY_CATEGORIES: CategoryFilter[] = [
  'support',
  'feedback',
  'bug_report',
  'feature_request',
  'contact',
];

export const AdminSupportPage: React.FC<{ defaultCategory?: CategoryFilter }> = ({
  defaultCategory = 'all',
}) => {
  const { i18n } = useTranslation();
  const isBn = i18n.language === 'bn';
  const location = useLocation();
  const navigate = useNavigate();
  const { email: adminEmail, adminRole, can } = useAdminAuth();
  const meta = { adminEmail: adminEmail ?? '', adminRole: adminRole ?? '' };

  const [category, setCategory] = useState<CategoryFilter>(defaultCategory);
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [activeTicket, setActiveTicket] = useState<SupportTicket | null>(null);
  const [responseText, setResponseText] = useState('');
  const [nextStatus, setNextStatus] = useState<SupportTicketStatus>('open');
  const [nextPriority, setNextPriority] = useState<SupportTicketPriority>('normal');
  const [notes, setNotes] = useState<SupportTicketNote[]>([]);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [loadingNotes, setLoadingNotes] = useState(false);
  const [newNote, setNewNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const qCat = params.get('category') as CategoryFilter | null;
    if (defaultCategory === 'all' && qCat && VALID_QUERY_CATEGORIES.includes(qCat)) {
      setCategory(qCat);
      return;
    }
    setCategory(defaultCategory);
  }, [defaultCategory, location.search]);

  useOverlayLayer({
    id: 'admin-ticket-detail-drawer',
    isOpen: Boolean(activeTicket),
    onDismiss: () => {
      if (!busy) setActiveTicket(null);
    },
  });

  useEffect(() => {
    if (!activeTicket || busy) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveTicket(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTicket, busy]);

  const loadTickets = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const res = await fetchSupportTickets({ category, status: statusFilter });
    if (res.ok && res.data) setTickets(res.data);
    else setErrorMsg(res.message ?? 'Apply Migration 018 to enable Support Tickets.');
    setLoading(false);
  }, [category, statusFilter]);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  const openTicket = async (t: SupportTicket) => {
    setActiveTicket(t);
    setResponseText(t.admin_response);
    setNextStatus(t.status);
    setNextPriority(t.priority);
    setNewNote('');
    setNotesError(null);
    setLoadingNotes(true);
    const nRes = await fetchTicketNotes(t.id);
    if (nRes.ok && nRes.data) {
      setNotes(nRes.data);
    } else {
      setNotes([]);
      setNotesError(nRes.message ?? (isBn ? 'অভ্যন্তরীণ নোট লোড করা যায়নি।' : 'Failed to load internal notes.'));
    }
    setLoadingNotes(false);
  };

  const handleSaveTicket = async () => {
    if (!activeTicket) return;
    setBusy(true);
    const res = await updateSupportTicket(
      { id: activeTicket.id, status: nextStatus, priority: nextPriority, admin_response: responseText },
      meta
    );
    setBusy(false);
    if (res.ok && res.data) {
      const updated = res.data;
      toast.success(isBn ? 'টিকেট আপডেট হয়েছে' : 'Ticket updated.');
      setActiveTicket(updated);
      setTickets((prev) => prev.map((tk) => (tk.id === updated.id ? updated : tk)));
    } else toast.error(res.message ?? 'Update failed.');
  };

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return tickets;
    return tickets.filter(
      (tk) =>
        tk.subject.toLowerCase().includes(q) ||
        tk.user_email.toLowerCase().includes(q) ||
        tk.message.toLowerCase().includes(q)
    );
  }, [tickets, searchQuery]);

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket || !newNote.trim()) return;
    setBusy(true);
    const res = await addTicketNote({ ticketId: activeTicket.id, note: newNote }, meta);
    setBusy(false);
    if (res.ok && res.data) {
      setNotes((prev) => [res.data!, ...prev]);
      setNewNote('');
      toast.success(isBn ? 'অভ্যন্তরীণ নোট সংরক্ষিত।' : 'Internal note added.');
    } else toast.error(res.message ?? 'Failed to add note.');
  };

  const statusTone = (status: string) => {
    if (status === 'resolved' || status === 'closed') return 'text-[#5DC491]';
    if (status === 'new') return 'text-[#F27E82]';
    return 'text-[#F0B429]';
  };

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title={isBn ? 'সাপোর্ট, ফিডব্যাক ও বাগ রিপোর্ট' : 'Support & Feedback'}
        icon={<LifeBuoy className="h-4.5 w-4.5" />}
        iconAccent="amber"
        description={
          isBn
            ? 'কোনো ফেক টিকেট দেখানো হয় না। শুধুমাত্র ডাটাবেসে সংরক্ষিত আসল অনুরোধ প্রদর্শিত হয়।'
            : 'Real user support tickets from public.support_tickets with separate internal admin notes.'
        }
        actions={
          <button
            type="button"
            onClick={() => void loadTickets()}
            className="admin-secondary-btn inline-flex items-center gap-1.5 px-3 py-1.5"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{isBn ? 'রিফ্রেশ' : 'Refresh'}</span>
          </button>
        }
      />

      {errorMsg && <AdminErrorBanner variant="warning" title={isBn ? 'সেটআপ প্রয়োজন' : 'Setup Required'} message={errorMsg} />}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
        <AdminSearchInput
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder={isBn ? 'বিষয়, ইমেইল বা বার্তা খুঁজুন...' : 'Search subject, email, or message...'}
          ariaLabel={isBn ? 'টিকেট খুঁজুন' : 'Search tickets'}
          clearLabel={isBn ? 'সার্চ মুছুন' : 'Clear search'}
        />
        <div className="grid grid-cols-2 gap-2.5">
          <ModernSelect
            variant="admin"
            ariaLabel={isBn ? 'বিভাগ ফিল্টার' : 'Filter by category'}
            value={category}
            onChange={(val) => {
              const nextCat = val as CategoryFilter;
              const hasAdminSelectLayer = Boolean(
                location.state &&
                  typeof location.state === 'object' &&
                  '__smStack' in location.state &&
                  Array.isArray((location.state as { __smStack?: unknown[] }).__smStack) &&
                  (location.state as { __smStack?: { id?: string }[] }).__smStack?.some(
                    (e) => typeof e?.id === 'string' && e.id.startsWith('admin-select-')
                  )
              );
              const dedicatedPath = SUPPORT_CATEGORY_ROUTES[nextCat];
              if (dedicatedPath) {
                if (dedicatedPath !== location.pathname || location.search) {
                  navigate(dedicatedPath, { replace: hasAdminSelectLayer });
                } else {
                  setCategory(nextCat);
                }
              } else {
                const targetUrl = `/admin/support?category=${encodeURIComponent(nextCat)}`;
                if (`${location.pathname}${location.search}` !== targetUrl) {
                  navigate(targetUrl, { replace: hasAdminSelectLayer });
                } else {
                  setCategory(nextCat);
                }
              }
            }}
            options={[
              { value: 'all', label: isBn ? 'সব বিভাগ' : 'All Categories' },
              { value: 'support', label: isBn ? 'সাপোর্ট' : 'Support' },
              { value: 'feedback', label: isBn ? 'ফিডব্যাক' : 'Feedback' },
              { value: 'bug_report', label: isBn ? 'বাগ রিপোর্ট' : 'Bug Reports' },
              { value: 'feature_request', label: isBn ? 'ফিচার অনুরোধ' : 'Feature Requests' },
              { value: 'contact', label: isBn ? 'যোগাযোগ' : 'Contact' },
            ]}
            menuMinWidth={190}
          />
          <ModernSelect
            variant="admin"
            ariaLabel={isBn ? 'স্ট্যাটাস ফিল্টার' : 'Filter by status'}
            value={statusFilter}
            onChange={(val) => setStatusFilter(val)}
            options={[
              { value: 'all', label: isBn ? 'সব স্ট্যাটাস' : 'All Statuses' },
              { value: 'new', label: 'New' },
              { value: 'open', label: 'Open' },
              { value: 'in_progress', label: 'In Progress' },
              { value: 'waiting', label: 'Waiting' },
              { value: 'resolved', label: 'Resolved' },
              { value: 'closed', label: 'Closed' },
            ]}
            menuMinWidth={170}
          />
        </div>
      </div>

      <AdminCard
        title={`${isBn ? 'টিকেট তালিকা' : 'Tickets'} (${filteredTickets.length})`}
        icon={<Inbox className="h-3.5 w-3.5" />}
        iconAccent="amber"
      >
        {loading ? (
          <AdminLoadingRows rows={5} />
        ) : filteredTickets.length === 0 ? (
          <AdminEmptyState
            icon={<LifeBuoy className="h-4 w-4" />}
            title={isBn ? 'কোনো সাপোর্ট টিকেট নেই' : 'No support tickets found'}
            description={
              isBn
                ? 'ব্যবহারকারীরা কোনো অনুরোধ বা বাগ রিপোর্ট পাঠালে এখানে দেখা যাবে।'
                : 'Real submissions appear here, or adjust your search and filter criteria.'
            }
          />
        ) : (
          <div className="divide-y divide-[#232329]">
            {filteredTickets.map((tk) => (
              <button
                key={tk.id}
                type="button"
                onClick={() => void openTicket(tk)}
                className="w-full py-3 text-left flex items-center justify-between gap-4 hover:bg-[#1A1A20]/55 -mx-2 px-2 rounded-[var(--admin-radius-control)] transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-[#F4F4F5] truncate">{tk.subject}</p>
                  <p className="text-xs text-[#A1A1AA] truncate mt-0.5">
                    {tk.user_email} · {tk.category.replace('_', ' ')} · {tk.priority}
                  </p>
                </div>
                <span className={`text-xs font-semibold capitalize shrink-0 ${statusTone(tk.status)}`}>
                  {tk.status.replace('_', ' ')}
                </span>
              </button>
            ))}
          </div>
        )}
      </AdminCard>

      {activeTicket && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            onClick={() => {
              if (!busy) setActiveTicket(null);
            }}
            className="absolute inset-0 bg-black/70 backdrop-blur-[2px]"
          />
          <div className="relative z-10 w-full max-w-lg h-full overflow-y-auto admin-scroll-area bg-[#0F0F12] border-l border-[#232329] p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-[#232329] pb-4">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-[#F4F4F5]">{activeTicket.subject}</h2>
                <p className="text-xs text-[#A1A1AA] mt-0.5">
                  {activeTicket.user_email} · {new Date(activeTicket.created_at).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (!busy) setActiveTicket(null);
                }}
                aria-label="Close ticket"
                className="rounded-[var(--admin-radius-control)] border border-[#3F3F46] bg-[#27272A] p-1.5 text-white hover:bg-[#3F3F46] transition-colors disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-[#D4D4D8] flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded bg-[#3B82F6] text-white shrink-0" aria-hidden="true">
                  <MessageSquare className="h-3 w-3" />
                </span>
                <span>{isBn ? 'ব্যবহারকারীর বার্তা' : 'User Message'}</span>
              </p>
              <p className="text-[13px] text-[#F4F4F5] whitespace-pre-wrap leading-relaxed bg-[#141418] border border-[#232329] rounded-[var(--admin-radius-control)] p-3.5">
                {activeTicket.message}
              </p>
            </div>

            {can('manage_support') && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <ModernSelect
                    variant="admin"
                    ariaLabel={isBn ? 'টিকেট স্ট্যাটাস' : 'Ticket status'}
                    value={nextStatus}
                    onChange={(val) => setNextStatus(val as SupportTicketStatus)}
                    options={[
                      { value: 'new', label: 'New' },
                      { value: 'open', label: 'Open' },
                      { value: 'in_progress', label: 'In Progress' },
                      { value: 'waiting', label: 'Waiting' },
                      { value: 'resolved', label: 'Resolved' },
                      { value: 'closed', label: 'Closed' },
                    ]}
                    menuMinWidth={160}
                  />
                  <ModernSelect
                    variant="admin"
                    ariaLabel={isBn ? 'গুরুত্ব' : 'Ticket priority'}
                    value={nextPriority}
                    onChange={(val) => setNextPriority(val as SupportTicketPriority)}
                    options={[
                      { value: 'low', label: 'Low' },
                      { value: 'normal', label: 'Normal' },
                      { value: 'high', label: 'High' },
                      { value: 'urgent', label: 'Urgent' },
                    ]}
                    menuMinWidth={140}
                  />
                </div>
                <textarea
                  rows={3}
                  className="admin-input resize-none"
                  placeholder={isBn ? 'ব্যবহারকারীকে দেখানোর জন্য উত্তর লিখুন...' : 'Reply visible to user...'}
                  value={responseText}
                  onChange={(e) => setResponseText(e.target.value)}
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSaveTicket()}
                  className="admin-primary-btn inline-flex items-center gap-1.5 px-3.5 py-2"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{busy ? (isBn ? 'সংরক্ষণ হচ্ছে...' : 'Saving...') : (isBn ? 'উত্তর সংরক্ষণ' : 'Save Response')}</span>
                </button>
              </div>
            )}

            <div className="border-t border-[#232329] pt-4 space-y-3">
              <h3 className="text-[13px] font-semibold text-[#F4F4F5] flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-[var(--admin-radius-control)] bg-[#E5484D] text-white shrink-0" aria-hidden="true">
                  <StickyNote className="h-3.5 w-3.5" />
                </span>
                <span>{isBn ? 'অভ্যন্তরীণ নোট (শুধুমাত্র অ্যাডমিন)' : 'Internal Notes (Admin Only)'}</span>
              </h3>
              {can('manage_support') && (
                <form onSubmit={handleAddNote} className="flex gap-2">
                  <input
                    className="admin-input"
                    placeholder={isBn ? 'গোপন অভ্যন্তরীণ নোট...' : 'Private internal note...'}
                    value={newNote}
                    onChange={(e) => setNewNote(e.target.value)}
                  />
                  <button
                    type="submit"
                    disabled={busy || !newNote.trim()}
                    className="admin-secondary-btn px-3.5 shrink-0"
                  >
                    {isBn ? 'যোগ' : 'Add'}
                  </button>
                </form>
              )}
              {notesError && (
                <AdminErrorBanner
                  variant="warning"
                  title={isBn ? 'নোট লোড সতর্কতা' : 'Notes Notice'}
                  message={notesError}
                />
              )}
              {loadingNotes ? (
                <AdminLoadingRows rows={2} />
              ) : notes.length === 0 ? (
                <p className="text-xs text-[#A1A1AA]">{isBn ? 'কোনো অভ্যন্তরীণ নোট নেই।' : 'No internal notes yet.'}</p>
              ) : (
                <div className="space-y-2">
                  {notes.map((n) => (
                    <div key={n.id} className="rounded-[var(--admin-radius-control)] border border-[#232329] bg-[#141418] p-3 text-xs">
                      <p className="text-[#F4F4F5] leading-relaxed">{n.note}</p>
                      <p className="text-[#71717A] mt-1">{n.admin_email} · {new Date(n.created_at).toLocaleString()}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
