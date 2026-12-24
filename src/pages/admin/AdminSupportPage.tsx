import React, { useCallback, useEffect, useState } from 'react';
import { LifeBuoy, RefreshCw, Save, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import {
  AdminCard,
  AdminEmptyState,
  AdminErrorBanner,
  AdminLoadingRows,
  AdminPageHeader,
} from '../../components/admin/AdminUI';
import { useAdminAuth } from '../../context/AdminAuthContext';
import {
  addTicketNote,
  fetchSupportTickets,
  fetchTicketNotes,
  updateSupportTicket,
} from '../../services/adminService';
import type {
  SupportTicket,
  SupportTicketNote,
  SupportTicketPriority,
  SupportTicketStatus,
} from '../../types/admin';

export const AdminSupportPage: React.FC<{ defaultCategory?: 'all' | 'feedback' | 'bug_report' }> = ({
  defaultCategory = 'all',
}) => {
  const { i18n } = useTranslation();
  const isBn = i18n.language === 'bn';
  const { email: adminEmail, adminRole, can } = useAdminAuth();
  const meta = { adminEmail: adminEmail ?? '', adminRole: adminRole ?? '' };

  const [category, setCategory] = useState(defaultCategory);
  const [statusFilter, setStatusFilter] = useState('all');
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [activeTicket, setActiveTicket] = useState<SupportTicket | null>(null);
  const [responseText, setResponseText] = useState('');
  const [nextStatus, setNextStatus] = useState<SupportTicketStatus>('open');
  const [nextPriority, setNextPriority] = useState<SupportTicketPriority>('normal');
  const [notes, setNotes] = useState<SupportTicketNote[]>([]);
  const [newNote, setNewNote] = useState('');

  useEffect(() => {
    setCategory(defaultCategory);
  }, [defaultCategory]);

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
    const nRes = await fetchTicketNotes(t.id);
    setNotes(nRes.ok && nRes.data ? nRes.data : []);
  };

  const handleSaveTicket = async () => {
    if (!activeTicket) return;
    const res = await updateSupportTicket(
      { id: activeTicket.id, status: nextStatus, priority: nextPriority, admin_response: responseText },
      meta
    );
    if (res.ok && res.data) {
      toast.success(isBn ? 'টিকেট আপডেট হয়েছে' : 'Ticket updated.');
      setActiveTicket(res.data);
      void loadTickets();
    } else toast.error(res.message ?? 'Update failed.');
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket || !newNote.trim()) return;
    const res = await addTicketNote({ ticketId: activeTicket.id, note: newNote }, meta);
    if (res.ok && res.data) {
      setNotes((prev) => [res.data!, ...prev]);
      setNewNote('');
      toast.success('Internal note added.');
    } else toast.error(res.message ?? 'Failed to add note.');
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title={isBn ? 'সাপোর্ট, ফিডব্যাক ও বাগ রিপোর্ট' : 'Support & Feedback'}
        description={
          isBn
            ? 'কোনো ফেক টিকেট দেখানো হয় না। শুধুমাত্র ডাটাবেসে সংরক্ষিত আসল অনুরোধ প্রদর্শিত হয়।'
            : 'Real user support tickets from public.support_tickets with separate internal admin notes.'
        }
        actions={
          <button
            type="button"
            onClick={() => void loadTickets()}
            className="inline-flex items-center gap-2 rounded-xl border border-[#2C313B] bg-[#15181D] px-4 py-2 text-sm font-semibold text-white hover:border-[#FF303B]/50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>{isBn ? 'রিফ্রেশ' : 'Refresh'}</span>
          </button>
        }
      />

      {errorMsg && <AdminErrorBanner variant="warning" title="Setup Required" message={errorMsg} />}

      <AdminCard>
        <div className="flex flex-wrap items-center gap-3">
          <select className="admin-input sm:w-48" value={category} onChange={(e) => setCategory(e.target.value as 'all' | 'feedback' | 'bug_report')}>
            <option value="all">All Categories</option>
            <option value="support">Support</option>
            <option value="feedback">Feedback</option>
            <option value="bug_report">Bug Reports</option>
            <option value="feature_request">Feature Requests</option>
            <option value="contact">Contact</option>
          </select>
          <select className="admin-input sm:w-44" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">All Statuses</option>
            <option value="new">New</option>
            <option value="open">Open</option>
            <option value="in_progress">In Progress</option>
            <option value="waiting">Waiting</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed</option>
          </select>
        </div>
      </AdminCard>

      <AdminCard title={`Tickets (${tickets.length})`}>
        {loading ? (
          <AdminLoadingRows rows={5} />
        ) : tickets.length === 0 ? (
          <AdminEmptyState
            icon={<LifeBuoy className="h-5 w-5" />}
            title={isBn ? 'কোনো সাপোর্ট টিকেট নেই' : 'No support tickets yet'}
            description={
              isBn
                ? 'ব্যবহারকারীরা কোনো অনুরোধ বা বাগ রিপোর্ট পাঠালে এখানে দেখা যাবে।'
                : 'Real submissions will appear here when created in public.support_tickets.'
            }
          />
        ) : (
          <div className="divide-y divide-[#242830]">
            {tickets.map((tk) => (
              <button
                key={tk.id}
                type="button"
                onClick={() => void openTicket(tk)}
                className="w-full py-3.5 text-left flex items-center justify-between gap-4 hover:bg-[#1A1E25]/50 px-2 rounded-lg transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate">{tk.subject}</p>
                  <p className="text-xs text-[#767D89] truncate">
                    {tk.user_email} · {tk.category} · {tk.priority}
                  </p>
                </div>
                <span className="text-xs font-semibold text-[#F59E0B] shrink-0">{tk.status}</span>
              </button>
            ))}
          </div>
        )}
      </AdminCard>

      {activeTicket && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div onClick={() => setActiveTicket(null)} className="absolute inset-0 bg-black/70 backdrop-blur-xs" />
          <div className="relative z-10 w-full max-w-lg h-full overflow-y-auto admin-scroll-area bg-[#101216] border-l border-[#242830] p-6 space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-[#242830] pb-4">
              <div>
                <h2 className="text-lg font-bold text-white">{activeTicket.subject}</h2>
                <p className="text-xs text-[#A7ADB7]">{activeTicket.user_email} · {new Date(activeTicket.created_at).toLocaleString()}</p>
              </div>
              <button type="button" onClick={() => setActiveTicket(null)} className="rounded-lg p-1.5 text-[#A7ADB7] hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="text-sm text-[#D1D5DB] whitespace-pre-wrap leading-relaxed bg-[#15181D] border border-[#242830] rounded-xl p-4">
              {activeTicket.message}
            </p>

            {can('manage_support') && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <select className="admin-input" value={nextStatus} onChange={(e) => setNextStatus(e.target.value as SupportTicketStatus)}>
                    <option value="new">New</option>
                    <option value="open">Open</option>
                    <option value="in_progress">In Progress</option>
                    <option value="waiting">Waiting</option>
                    <option value="resolved">Resolved</option>
                    <option value="closed">Closed</option>
                  </select>
                  <select className="admin-input" value={nextPriority} onChange={(e) => setNextPriority(e.target.value as SupportTicketPriority)}>
                    <option value="low">Low</option>
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
                <textarea rows={3} className="admin-input resize-none" placeholder="Reply visible to user..." value={responseText} onChange={(e) => setResponseText(e.target.value)} />
                <button type="button" onClick={() => void handleSaveTicket()} className="admin-primary-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold">
                  <Save className="h-3.5 w-3.5" />
                  <span>Save Response</span>
                </button>
              </div>
            )}

            <div className="border-t border-[#242830] pt-4 space-y-3">
              <h3 className="text-sm font-semibold text-white">Internal Notes (Admin Only)</h3>
              {can('manage_support') && (
                <form onSubmit={handleAddNote} className="flex gap-2">
                  <input className="admin-input" placeholder="Private internal note..." value={newNote} onChange={(e) => setNewNote(e.target.value)} />
                  <button type="submit" className="rounded-xl border border-[#2C313B] bg-[#15181D] px-3.5 text-xs font-semibold text-white">Add</button>
                </form>
              )}
              <div className="space-y-2">
                {notes.map((n) => (
                  <div key={n.id} className="rounded-lg border border-[#242830] bg-[#15181D] p-3 text-xs">
                    <p className="text-white">{n.note}</p>
                    <p className="text-[#767D89] mt-1">{n.admin_email} · {new Date(n.created_at).toLocaleString()}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
