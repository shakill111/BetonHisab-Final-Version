import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ADMIN_BADGE_TONES } from '../../utils/badgeStyles';
import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Copy,
  Download,
  ExternalLink,
  History,
  Image as ImageIcon,
  Inbox,
  LifeBuoy,
  MapPin,
  MessageSquare,
  RefreshCw,
  Save,
  AlertCircle,
  Smartphone,
  StickyNote,
  Tag,
  UserCheck,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { AdminHistoryDrawer } from '../../components/admin/AdminHistoryDrawer';
import {
  AdminCard,
  AdminEmptyState,
  AdminErrorBanner,
  AdminLoadingRows,
  AdminPageHeader,
  AdminSearchInput,
  AdminStatCard,
} from '../../components/admin/AdminUI';
import { ModernSelect } from '../../components/ModernSelect';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useOverlayLayer } from '../../context/OverlayHistoryContext';
import { buildCsvDocument } from '../../services/adminAuthHelpers';
import {
  addTicketNote,
  assignSupportTicket,
  bulkUpdateSupportTickets,
  fetchSupportTickets,
  fetchTicketAttachments,
  fetchTicketNotes,
  updateSupportTicket,
  type SupportTicketAttachment,
} from '../../services/adminService';
import type {
  SupportTicket,
  SupportTicketCategory,
  SupportTicketNote,
  SupportTicketPriority,
  SupportTicketStatus,
} from '../../types/admin';
import {
  computeSupportSlaSummary,
  computeTicketSlaStatus,
  formatDurationHours,
  type TicketSlaState,
} from '../../utils/adminOperationsHelpers';
import {
  ADMIN_REPLY_TEMPLATES,
  computeAdminSupportCounts,
  computeSupportMetrics,
  emitSupportCountsUpdated,
  formatTicketAge,
  getAffectedPageLabel,
  getPriorityRank,
  getTicketCategoryLabel,
  getTicketPriorityLabel,
  getTicketStatusMeta,
  parseTicketMessage,
  type AdminReplyTemplate,
} from '../../utils/supportHelpers';

type CategoryFilter =
  | 'all'
  | 'group_support'
  | 'group_feedback'
  | SupportTicketCategory;
type QuickMetricFilter = 'all' | 'new' | 'active' | 'urgent_open' | 'resolved';
type SortOption = 'newest' | 'oldest' | 'priority';

const SUPPORT_CATEGORY_ROUTES: Partial<Record<CategoryFilter, string>> = {
  all: '/admin/support',
  group_feedback: '/admin/support/feedback',
  bug_report: '/admin/support/bugs',
};

const VALID_QUERY_CATEGORIES: CategoryFilter[] = [
  'group_support',
  'group_feedback',
  'support',
  'feedback',
  'bug_report',
  'feature_request',
  'contact',
];

const QUICK_STATUS_OPTIONS: Array<{ value: SupportTicketStatus; labelBn: string; labelEn: string }> = [
  { value: 'open', labelBn: 'খোলা', labelEn: 'Open' },
  { value: 'in_progress', labelBn: 'চলমান', labelEn: 'In Progress' },
  { value: 'waiting', labelBn: 'অপেক্ষমাণ', labelEn: 'Waiting' },
  { value: 'resolved', labelBn: 'সমাধান', labelEn: 'Resolved' },
  { value: 'closed', labelBn: 'বন্ধ', labelEn: 'Closed' },
];

export const AdminSupportPage: React.FC<{ defaultCategory?: CategoryFilter }> = ({
  defaultCategory = 'all',
}) => {
  const { i18n } = useTranslation();
  const isBn = i18n.language === 'bn';
  const location = useLocation();
  const navigate = useNavigate();
  const { email: adminEmail, adminRole, userId: currentAdminUid, can } = useAdminAuth();
  const meta = { adminEmail: adminEmail ?? '', adminRole: adminRole ?? '' };

  const [category, setCategory] = useState<CategoryFilter>(defaultCategory);
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | SupportTicketPriority>('all');
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [quickFilter, setQuickFilter] = useState<QuickMetricFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [activeTicket, setActiveTicket] = useState<SupportTicket | null>(null);
  const [responseText, setResponseText] = useState('');
  const [nextStatus, setNextStatus] = useState<SupportTicketStatus>('open');
  const [nextPriority, setNextPriority] = useState<SupportTicketPriority>('normal');
  const [slaTargetDraft, setSlaTargetDraft] = useState('24');
  const [replyLang, setReplyLang] = useState<'bn' | 'en'>(isBn ? 'bn' : 'en');
  const [notes, setNotes] = useState<SupportTicketNote[]>([]);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [loadingNotes, setLoadingNotes] = useState(false);
  const [attachments, setAttachments] = useState<SupportTicketAttachment[]>([]);
  const [attachmentsError, setAttachmentsError] = useState<string | null>(null);
  const [loadingAttachments, setLoadingAttachments] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState<SupportTicketAttachment | null>(null);
  const [newNote, setNewNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);
  const latestTicketIdRef = useRef<string | null>(null);
  const lastOpenedDeepLinkRef = useRef<string | null>(null);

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
      if (!busy && !historyOpen && !previewAttachment) setActiveTicket(null);
    },
  });

  useOverlayLayer({
    id: 'admin-ticket-attachment-lightbox',
    isOpen: Boolean(previewAttachment),
    onDismiss: () => setPreviewAttachment(null),
  });

  useEffect(() => {
    if (!activeTicket || busy || historyOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (previewAttachment) setPreviewAttachment(null);
      else setActiveTicket(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTicket, busy, historyOpen, previewAttachment]);

  const loadTickets = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!opts?.silent) setLoading(true);
      setErrorMsg(null);
      // Fetch all statuses for the active category so KPI totals stay accurate during client-side filtering.
      const res = await fetchSupportTickets({ category, status: 'all' });
      if (res.ok && res.data) {
        setTickets(res.data);
        if (!opts?.silent) emitSupportCountsUpdated();
      } else if (!opts?.silent) {
        setErrorMsg(res.message ?? 'Apply Migration 018 to enable Support Tickets.');
      }
      if (!opts?.silent) setLoading(false);
    },
    [category]
  );

  useEffect(() => {
    setSelectedIds(new Set());
    void loadTickets();
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') {
        void loadTickets({ silent: true });
      }
    };
    const intervalId = window.setInterval(refreshIfVisible, 60_000);
    window.addEventListener('focus', refreshIfVisible);
    document.addEventListener('visibilitychange', refreshIfVisible);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refreshIfVisible);
      document.removeEventListener('visibilitychange', refreshIfVisible);
    };
  }, [loadTickets]);

  const metrics = useMemo(() => computeSupportMetrics(tickets), [tickets]);
  const slaSummary = useMemo(() => computeSupportSlaSummary(tickets), [tickets]);
  const categoryBreakdown = useMemo(() => computeAdminSupportCounts(tickets), [tickets]);

  const openTicket = useCallback(
    async (t: SupportTicket) => {
      latestTicketIdRef.current = t.id;
      setActiveTicket(t);
      setResponseText(t.admin_response);
      setNextStatus(t.status);
      setNextPriority(t.priority);
      setSlaTargetDraft(String(t.sla_target_hours ?? 24));
      setReplyLang(isBn ? 'bn' : 'en');
      setNewNote('');
      setNotesError(null);
      setAttachments([]);
      setAttachmentsError(null);
      setPreviewAttachment(null);
      setHistoryOpen(false);
      setLoadingNotes(true);
      setLoadingAttachments(Boolean(t.user_id));

      const [nRes, aRes] = await Promise.all([
        fetchTicketNotes(t.id),
        t.user_id
          ? fetchTicketAttachments({ userId: t.user_id, ticketId: t.id })
          : Promise.resolve({ ok: true as const, data: [] as SupportTicketAttachment[] }),
      ]);
      if (latestTicketIdRef.current !== t.id) return;
      if (nRes.ok && nRes.data) {
        setNotes(nRes.data);
      } else {
        setNotes([]);
        setNotesError(
          nRes.message ??
            (isBn ? 'অভ্যন্তরীণ নোট লোড করা যায়নি।' : 'Failed to load internal notes.')
        );
      }
      if (aRes.ok && aRes.data) {
        setAttachments(aRes.data);
      } else if (!aRes.ok) {
        setAttachmentsError(
          aRes.message ??
            (isBn ? 'স্ক্রিনশট লোড করা যায়নি।' : 'Failed to load screenshot attachments.')
        );
      }
      setLoadingNotes(false);
      setLoadingAttachments(false);
    },
    [isBn]
  );

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const ticketId = params.get('ticket');
    if (!ticketId) {
      lastOpenedDeepLinkRef.current = null;
      return;
    }
    if (tickets.length === 0 || lastOpenedDeepLinkRef.current === ticketId) return;
    const match = tickets.find((tk) => tk.id === ticketId);
    if (!match) return;

    lastOpenedDeepLinkRef.current = ticketId;
    void openTicket(match);
    params.delete('ticket');
    const qs = params.toString();
    navigate(`${location.pathname}${qs ? `?${qs}` : ''}`, { replace: true });
  }, [location.pathname, location.search, navigate, openTicket, tickets]);

  const handleSaveTicket = async (overrideStatus?: SupportTicketStatus) => {
    if (!activeTicket) return;
    const isQuickStatusOnly = Boolean(overrideStatus);
    const statusToSave = overrideStatus ?? nextStatus;
    const priorityToSave = isQuickStatusOnly ? activeTicket.priority : nextPriority;
    const responseToSave = isQuickStatusOnly ? activeTicket.admin_response : responseText;

    setBusy(true);
    const res = await updateSupportTicket(
      {
        id: activeTicket.id,
        status: statusToSave,
        priority: priorityToSave,
        admin_response: responseToSave,
      },
      meta
    );
    setBusy(false);
    if (res.ok && res.data) {
      const updated = res.data;
      toast.success(
        isQuickStatusOnly
          ? isBn
            ? `স্ট্যাটাস পরিবর্তন হয়েছে: ${getTicketStatusMeta(updated.status, true).label}`
            : `Status changed to ${getTicketStatusMeta(updated.status, false).label}`
          : isBn
            ? 'টিকেট আপডেট হয়েছে'
            : 'Ticket updated.'
      );
      setActiveTicket(updated);
      setNextStatus(updated.status);
      if (!isQuickStatusOnly) {
        setNextPriority(updated.priority);
        setResponseText(updated.admin_response);
      }
      setTickets((prev) => prev.map((tk) => (tk.id === updated.id ? updated : tk)));
      setHistoryRefreshKey((k) => k + 1);
      emitSupportCountsUpdated();
    } else toast.error(res.message ?? 'Update failed.');
  };

  const handleApplyReplyTemplate = (tpl: AdminReplyTemplate) => {
    setResponseText(replyLang === 'bn' ? tpl.bodyBn : tpl.bodyEn);
    if (tpl.suggestedStatus) {
      setNextStatus(tpl.suggestedStatus);
    }
    toast.success(
      isBn
        ? 'উত্তরের টেমপ্লেট বসানো হয়েছে। সেভ করার আগে চাইলে এডিট করুন।'
        : 'Reply template inserted. Edit if needed, then click Save Response.'
    );
  };

  const handleCopyText = async (value: string, labelBn: string, labelEn: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(isBn ? `${labelBn} কপি হয়েছে` : `${labelEn} copied`);
    } catch {
      toast.error(isBn ? 'কপি করা যায়নি' : 'Unable to copy');
    }
  };

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = tickets.filter((tk) => {
      if (statusFilter !== 'all' && tk.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && tk.priority !== priorityFilter) return false;

      const isDone = tk.status === 'resolved' || tk.status === 'closed';
      if (quickFilter === 'new' && tk.status !== 'new') return false;
      if (quickFilter === 'active' && isDone) return false;
      if (quickFilter === 'resolved' && !isDone) return false;
      if (quickFilter === 'urgent_open' && (isDone || (tk.priority !== 'urgent' && tk.priority !== 'high'))) {
        return false;
      }

      if (!q) return true;
      return (
        tk.subject.toLowerCase().includes(q) ||
        tk.user_email.toLowerCase().includes(q) ||
        (tk.public_id ?? '').toLowerCase().includes(q) ||
        tk.message.toLowerCase().includes(q) ||
        (tk.admin_response ?? '').toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'priority') {
        const diff = getPriorityRank(b.priority) - getPriorityRank(a.priority);
        if (diff !== 0) return diff;
        return Date.parse(b.created_at) - Date.parse(a.created_at);
      }
      if (sortBy === 'oldest') {
        return Date.parse(a.created_at) - Date.parse(b.created_at);
      }
      return Date.parse(b.created_at) - Date.parse(a.created_at);
    });
  }, [tickets, searchQuery, statusFilter, priorityFilter, quickFilter, sortBy]);

  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleToggleSelectAllVisible = () => {
    const visibleIds = filteredTickets.map((t) => t.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        for (const id of visibleIds) next.delete(id);
      } else {
        for (const id of visibleIds) next.add(id);
      }
      return next;
    });
  };

  const handleBulkAction = async (opts: { status?: SupportTicketStatus; assignToMe?: boolean }) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setBulkBusy(true);
    const res = await bulkUpdateSupportTickets(
      {
        ids,
        status: opts.status,
        assignedTo: opts.assignToMe ? currentAdminUid ?? null : undefined,
        assignedEmail: opts.assignToMe ? adminEmail ?? '' : undefined,
      },
      meta
    );
    setBulkBusy(false);
    if (res.ok && res.data) {
      toast.success(
        isBn
          ? `${res.data.updatedCount}টি টিকেট আপডেট হয়েছে।`
          : `Updated ${res.data.updatedCount} tickets.`
      );
      setSelectedIds(new Set());
      void loadTickets();
    } else {
      toast.error(res.message ?? (isBn ? 'বাল্ক আপডেট ব্যর্থ।' : 'Bulk update failed.'));
    }
  };

  const handleAssignTicket = async (assignedTo: string | null, assignedEmail: string, slaHours?: number) => {
    if (!activeTicket) return;
    let validatedSla = slaHours;
    if (slaHours !== undefined) {
      if (!Number.isFinite(slaHours) || !Number.isInteger(slaHours) || slaHours < 1 || slaHours > 720) {
        toast.error(
          isBn
            ? 'SLA লক্ষ্যমাত্রা ১ থেকে ৭২০ ঘণ্টার মধ্যে পূর্ণসংখ্যা হতে হবে।'
            : 'SLA target must be a whole number between 1 and 720 hours.'
        );
        return;
      }
      validatedSla = slaHours;
    }
    setBusy(true);
    const res = await assignSupportTicket(
      {
        id: activeTicket.id,
        assignedTo,
        assignedEmail,
        slaTargetHours: validatedSla,
      },
      meta
    );
    setBusy(false);
    if (res.ok && res.data) {
      const updated = res.data;
      setActiveTicket(updated);
      setSlaTargetDraft(String(updated.sla_target_hours ?? 24));
      setTickets((prev) => prev.map((tk) => (tk.id === updated.id ? updated : tk)));
      setHistoryRefreshKey((k) => k + 1);
      toast.success(
        assignedTo
          ? isBn ? 'টিকেট অ্যাসাইন ও SLA আপডেট হয়েছে।' : 'Assignee & SLA updated.'
          : isBn ? 'টিকেট আনঅ্যাসাইন করা হয়েছে।' : 'Ticket unassigned.'
      );
    } else {
      toast.error(res.message ?? (isBn ? 'অ্যাসাইন ব্যর্থ।' : 'Failed to update assignment.'));
    }
  };

  const slaBadgeMeta = (state: TicketSlaState) => {
    if (state === 'met') {
      return {
        label: isBn ? 'SLA পূরণ' : 'SLA Met',
        cls: ADMIN_BADGE_TONES.success,
      };
    }
    if (state === 'breached') {
      return {
        label: isBn ? 'SLA অতিক্রান্ত' : 'SLA Breached',
        cls: ADMIN_BADGE_TONES.danger,
      };
    }
    if (state === 'at_risk') {
      return {
        label: isBn ? 'SLA ঝুঁকিপূর্ণ' : 'SLA At Risk',
        cls: ADMIN_BADGE_TONES.warning,
      };
    }
    return {
      label: isBn ? 'SLA স্বাভাবিক' : 'SLA On Track',
      cls: ADMIN_BADGE_TONES.muted,
    };
  };

  const handleExportCsv = () => {
    if (filteredTickets.length === 0) {
      toast.error(isBn ? 'এক্সপোর্ট করার মতো টিকেট নেই।' : 'No tickets to export.');
      return;
    }
    const headers = [
      'ID',
      'Public ID',
      'User Email',
      'Category',
      'Priority',
      'Status',
      'Assigned To',
      'SLA Target (Hours)',
      'First Responded At',
      'Template',
      'Affected Page',
      'Subject',
      'Message',
      'Admin Response',
      'Created At',
      'Updated At',
      'Resolved At',
    ];
    const rows = filteredTickets.map((tk) => {
      const parsed = parseTicketMessage(tk.message);
      return [
        tk.id,
        tk.public_id ?? '',
        tk.user_email,
        tk.category,
        tk.priority,
        tk.status,
        tk.assigned_email ?? '',
        tk.sla_target_hours ?? 24,
        tk.first_responded_at ?? '',
        parsed.preset ?? '',
        parsed.affectedPage ?? '',
        tk.subject,
        parsed.body || tk.message,
        tk.admin_response ?? '',
        tk.created_at,
        tk.updated_at ?? '',
        tk.resolved_at ?? '',
      ];
    });
    const csv = buildCsvDocument(headers, rows);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `betonhisab-support-tickets-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast.success(
      isBn
        ? `${filteredTickets.length}টি টিকেট CSV ফাইলে এক্সপোর্ট হয়েছে।`
        : `Exported ${filteredTickets.length} tickets to CSV.`
    );
  };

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

  const statusBadgeClass = (status: SupportTicketStatus) => {
    if (status === 'resolved' || status === 'closed') {
      return 'admin-shimmer-badge bg-gradient-to-b from-[#10B981] to-[#047857] text-white dark:from-[#34D399] dark:to-[#059669] dark:text-[#07080A] border border-white/20';
    }
    if (status === 'new') return 'admin-shimmer-badge bg-gradient-to-b from-[#FF3B57] to-[#D91632] text-white border border-white/20';
    if (status === 'waiting') return 'admin-shimmer-badge bg-gradient-to-b from-[#38BDF8] to-[#0284C7] text-white dark:from-[#7DD3FC] dark:to-[#0EA5E9] dark:text-[#07080A] border border-white/20';
    return 'admin-shimmer-badge bg-gradient-to-b from-[#FBBF24] to-[#D97706] text-[#07080A] border border-white/25';
  };

  const priorityBadgeClass = (priority: SupportTicketPriority) => {
    if (priority === 'urgent') return 'admin-shimmer-badge bg-gradient-to-b from-[#FF3B57] to-[#D91632] text-white border border-white/20';
    if (priority === 'high') return 'admin-shimmer-badge bg-gradient-to-b from-[#FBBF24] to-[#D97706] text-[#07080A] border border-white/25';
    if (priority === 'normal') return 'bg-[var(--admin-surface-muted)] text-[var(--admin-text)] border border-[var(--admin-border-strong)]';
    return 'bg-[var(--admin-bg-secondary)] text-[var(--admin-text-secondary)] border border-[var(--admin-border-strong)]';
  };

  const activeParsed = useMemo(
    () => (activeTicket ? parseTicketMessage(activeTicket.message) : null),
    [activeTicket]
  );

  const hasUnsavedChanges = useMemo(() => {
    if (!activeTicket) return false;
    return (
      nextStatus !== activeTicket.status ||
      nextPriority !== activeTicket.priority ||
      responseText.trim() !== (activeTicket.admin_response ?? '').trim()
    );
  }, [activeTicket, nextPriority, nextStatus, responseText]);

  const hasActiveFilters =
    statusFilter !== 'all' ||
    priorityFilter !== 'all' ||
    quickFilter !== 'all' ||
    Boolean(searchQuery.trim());

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title={isBn ? 'সাপোর্ট, ফিডব্যাক ও বাগ রিপোর্ট' : 'Support & Feedback'}
        icon={<LifeBuoy className="h-4.5 w-4.5" />}
        iconAccent="amber"
        description={
          isBn
            ? 'ডাটাবেসে সংরক্ষিত আসল টিকেট, বাগ টেমপ্লেট, ডিভাইস তথ্য এবং এক-ক্লিক উত্তর ব্যবস্থাপনা।'
            : 'Manage real user tickets, bug templates, device diagnostics, quick replies, and internal notes.'
        }
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="admin-secondary-btn inline-flex items-center gap-1.5 px-3 py-1.5"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{isBn ? 'CSV' : 'Export CSV'}</span>
            </button>
            <button
              type="button"
              onClick={() => void loadTickets()}
              className="admin-secondary-btn inline-flex items-center gap-1.5 px-3 py-1.5"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{isBn ? 'রিফ্রেশ' : 'Refresh'}</span>
            </button>
          </div>
        }
      />

      {errorMsg && (
        <AdminErrorBanner
          variant="warning"
          title={isBn ? 'সেটআপ প্রয়োজন' : 'Setup Required'}
          message={errorMsg}
        />
      )}

      {/* Clickable KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {(
          [
            {
              key: 'all' as QuickMetricFilter,
              label: isBn ? 'মোট টিকেট' : 'Total Tickets',
              value: metrics.total,
              hint: isBn
                ? `${metrics.repliedCount}টিতে উত্তর দেওয়া হয়েছে`
                : `${metrics.repliedCount} with admin reply`,
              icon: <Inbox className="h-3.5 w-3.5" />,
              accent: 'blue' as const,
            },
            {
              key: 'new' as QuickMetricFilter,
              label: isBn ? 'নতুন (অপেক্ষমাণ)' : 'New Unreviewed',
              value: metrics.newCount,
              hint: isBn ? 'দ্রুত দেখার জন্য ক্লিক করুন' : 'Click to filter new items',
              icon: <AlertCircle className="h-3.5 w-3.5" />,
              accent: 'red' as const,
            },
            {
              key: 'active' as QuickMetricFilter,
              label: isBn ? 'সক্রিয় / চলমান' : 'Active Open',
              value: metrics.activeCount,
              hint: isBn
                ? `${metrics.resolvedCount}টি সমাধান/বন্ধ`
                : `${metrics.resolvedCount} resolved/closed`,
              icon: <Clock3 className="h-3.5 w-3.5" />,
              accent: 'amber' as const,
            },
            {
              key: 'urgent_open' as QuickMetricFilter,
              label: isBn ? 'জরুরি ও বেশি গুরুত্ব' : 'High / Urgent Open',
              value: metrics.urgentOpenCount,
              hint: isBn ? 'অসমাপ্ত জরুরি টিকেট' : 'Open high/urgent priority',
              icon: <AlertTriangle className="h-3.5 w-3.5" />,
              accent: 'red' as const,
            },
          ]
        ).map((card) => {
          const isSelected = quickFilter === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => {
                setQuickFilter(card.key);
                if (card.key !== 'all') {
                  setStatusFilter('all');
                  setPriorityFilter('all');
                }
              }}
              className={`text-left rounded-[var(--admin-radius-card)] transition-shadow ${
                isSelected ? 'ring-2 ring-[var(--admin-info)]/80' : ''
              }`}
            >
              <AdminStatCard
                label={card.label}
                value={card.value}
                hint={card.hint}
                icon={card.icon}
                accent={card.accent}
              />
            </button>
          );
        })}
      </div>

      {/* SLA & Ownership Strip */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="rounded-[var(--admin-radius-control)] border border-[var(--admin-border)] bg-[var(--admin-card)] px-3 py-2.5 text-xs">
          <p className="text-[var(--admin-text-secondary)]">{isBn ? 'গড় প্রথম উত্তর' : 'Avg First Response'}</p>
          <p className="mt-0.5 text-sm font-semibold text-[var(--admin-text)] tabular-nums">
            {formatDurationHours(slaSummary.avgFirstResponseHours, isBn)}
          </p>
        </div>
        <div className="rounded-[var(--admin-radius-control)] border border-[var(--admin-border)] bg-[var(--admin-card)] px-3 py-2.5 text-xs">
          <p className="text-[var(--admin-text-secondary)]">{isBn ? 'SLA অতিক্রান্ত / ঝুঁকি' : 'Breached / At Risk'}</p>
          <p className={`mt-0.5 text-sm font-semibold tabular-nums ${slaSummary.breachedOpenCount > 0 ? 'text-[var(--admin-error)]' : slaSummary.atRiskOpenCount > 0 ? 'text-[var(--admin-warning)]' : 'text-[var(--admin-success)]'}`}>
            {slaSummary.breachedOpenCount} / {slaSummary.atRiskOpenCount}
          </p>
        </div>
        <div className="rounded-[var(--admin-radius-control)] border border-[var(--admin-border)] bg-[var(--admin-card)] px-3 py-2.5 text-xs">
          <p className="text-[var(--admin-text-secondary)]">{isBn ? 'আনঅ্যাসাইনড খোলা' : 'Unassigned Open'}</p>
          <p className="mt-0.5 text-sm font-semibold text-[var(--admin-text)] tabular-nums">
            {slaSummary.unassignedOpenCount}
          </p>
        </div>
      </div>

      {/* Live Incoming Breakdown Strip (when viewing all categories) */}
      {category === 'all' && !loading && tickets.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {(
            [
              {
                to: '/admin/support?category=group_support',
                label: isBn ? 'সাপোর্ট' : 'Support',
                newCount: categoryBreakdown.supportNew,
                openCount: categoryBreakdown.supportOpen,
              },
              {
                to: '/admin/support/feedback',
                label: isBn ? 'ফিডব্যাক' : 'Feedback',
                newCount: categoryBreakdown.feedbackNew,
                openCount: categoryBreakdown.feedbackOpen,
              },
              {
                to: '/admin/support/bugs',
                label: isBn ? 'বাগ রিপোর্ট' : 'Bug Reports',
                newCount: categoryBreakdown.bugNew,
                openCount: categoryBreakdown.bugOpen,
              },
            ]
          ).map((bucket) => (
            <button
              key={bucket.to}
              type="button"
              onClick={() => navigate(bucket.to)}
              className="inline-flex items-center gap-2 rounded-[var(--admin-radius-control)] border border-[var(--admin-border-strong)] bg-[var(--admin-card)] px-3 py-1.5 text-[var(--admin-text)] hover:border-[var(--admin-red)] transition-colors"
            >
              <span className="font-medium">{bucket.label}</span>
              {bucket.newCount > 0 ? (
                <span className="inline-flex items-center rounded-badge bg-gradient-to-b from-[#FF3B57] to-[#D91632] px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                  {bucket.newCount} {isBn ? 'নতুন' : 'new'}
                </span>
              ) : (
                <span className="text-[11px] text-[var(--admin-text-secondary)] tabular-nums">
                  {bucket.openCount} {isBn ? 'খোলা' : 'open'}
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      {/* Search + 2-per-row Filters */}
      <div className="space-y-2.5">
        <AdminSearchInput
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder={
            isBn
              ? 'বিষয়, ইমেইল, ID বা বার্তা খুঁজুন...'
              : 'Search subject, email, public ID, or message...'
          }
          ariaLabel={isBn ? 'টিকেট খুঁজুন' : 'Search tickets'}
          clearLabel={isBn ? 'সার্চ মুছুন' : 'Clear search'}
        />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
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
                { value: 'group_support', label: isBn ? 'সব সাপোর্ট ও যোগাযোগ' : 'All Support & Contact' },
                { value: 'group_feedback', label: isBn ? 'সব ফিডব্যাক ও ফিচার' : 'All Feedback & Features' },
                { value: 'support', label: getTicketCategoryLabel('support', isBn) },
                { value: 'contact', label: getTicketCategoryLabel('contact', isBn) },
                { value: 'feedback', label: getTicketCategoryLabel('feedback', isBn) },
                { value: 'feature_request', label: getTicketCategoryLabel('feature_request', isBn) },
                { value: 'bug_report', label: getTicketCategoryLabel('bug_report', isBn) },
              ]}
              menuMinWidth={210}
            />
            <ModernSelect
              variant="admin"
              ariaLabel={isBn ? 'স্ট্যাটাস ফিল্টার' : 'Filter by status'}
              value={statusFilter}
              onChange={(val) => {
                setStatusFilter(val);
                if (val !== 'all') setQuickFilter('all');
              }}
              options={[
                { value: 'all', label: isBn ? 'সব স্ট্যাটাস' : 'All Statuses' },
                { value: 'new', label: getTicketStatusMeta('new', isBn).label },
                { value: 'open', label: getTicketStatusMeta('open', isBn).label },
                { value: 'in_progress', label: getTicketStatusMeta('in_progress', isBn).label },
                { value: 'waiting', label: getTicketStatusMeta('waiting', isBn).label },
                { value: 'resolved', label: getTicketStatusMeta('resolved', isBn).label },
                { value: 'closed', label: getTicketStatusMeta('closed', isBn).label },
              ]}
              menuMinWidth={170}
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <ModernSelect
              variant="admin"
              ariaLabel={isBn ? 'গুরুত্ব ফিল্টার' : 'Filter by priority'}
              value={priorityFilter}
              onChange={(val) => {
                setPriorityFilter(val as 'all' | SupportTicketPriority);
                if (val !== 'all') setQuickFilter('all');
              }}
              options={[
                { value: 'all', label: isBn ? 'সব গুরুত্ব' : 'All Priorities' },
                { value: 'urgent', label: getTicketPriorityLabel('urgent', isBn) },
                { value: 'high', label: getTicketPriorityLabel('high', isBn) },
                { value: 'normal', label: getTicketPriorityLabel('normal', isBn) },
                { value: 'low', label: getTicketPriorityLabel('low', isBn) },
              ]}
              menuMinWidth={160}
            />
            <ModernSelect
              variant="admin"
              ariaLabel={isBn ? 'সাজানোর ক্রম' : 'Sort tickets'}
              value={sortBy}
              onChange={(val) => setSortBy(val as SortOption)}
              options={[
                { value: 'newest', label: isBn ? 'সর্বশেষ আগে' : 'Newest First' },
                { value: 'oldest', label: isBn ? 'পুরনো আগে' : 'Oldest First' },
                { value: 'priority', label: isBn ? 'বেশি গুরুত্ব আগে' : 'Highest Priority' },
              ]}
              menuMinWidth={170}
            />
          </div>
        </div>
      </div>

      {/* Bulk Action Bar */}
      {can('manage_support') && selectedIds.size > 0 && (
        <div className="rounded-[var(--admin-radius-control)] border border-[var(--admin-banner-info-border)] bg-[var(--admin-banner-info-bg)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-[var(--admin-info)] tabular-nums">
            {isBn ? `${selectedIds.size}টি টিকেট নির্বাচিত` : `${selectedIds.size} selected`}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => void handleBulkAction({ assignToMe: true })}
              className="admin-secondary-btn inline-flex items-center gap-1 px-2.5 py-1 text-[11px]"
            >
              <UserCheck className="h-3 w-3" />
              <span>{isBn ? 'আমাকে অ্যাসাইন' : 'Assign to Me'}</span>
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => void handleBulkAction({ status: 'in_progress' })}
              className="admin-secondary-btn px-2.5 py-1 text-[11px]"
            >
              {isBn ? 'চলমান' : 'In Progress'}
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => void handleBulkAction({ status: 'resolved' })}
              className="rounded-[var(--admin-radius-control)] admin-press bg-[#047857] px-2.5 py-1 text-[11px] font-bold text-white dark:bg-[#10B981] dark:text-[#07080A] hover:bg-[#065F46] dark:hover:bg-[#34D399] disabled:opacity-50"
            >
              {isBn ? 'সমাধান' : 'Mark Resolved'}
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => void handleBulkAction({ status: 'closed' })}
              className="admin-secondary-btn px-2.5 py-1 text-[11px]"
            >
              {isBn ? 'বন্ধ' : 'Close'}
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => setSelectedIds(new Set())}
              className="px-2 py-1 text-[11px] text-[var(--admin-text-secondary)] hover:text-[var(--admin-text)]"
            >
              {isBn ? 'বাতিল' : 'Clear'}
            </button>
          </div>
        </div>
      )}

      <AdminCard
        title={`${isBn ? 'টিকেট তালিকা' : 'Tickets'} (${filteredTickets.length})${
          metrics.newCount > 0 ? ` · ${metrics.newCount} ${isBn ? 'নতুন' : 'new'}` : ''
        }`}
        icon={<Inbox className="h-3.5 w-3.5" />}
        iconAccent="amber"
        right={
          <div className="flex items-center gap-2">
            {can('manage_support') && filteredTickets.length > 0 && (
              <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--admin-text-secondary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={filteredTickets.every((t) => selectedIds.has(t.id))}
                  onChange={handleToggleSelectAllVisible}
                  className="h-3.5 w-3.5 rounded border-[var(--admin-border-strong)] bg-[var(--admin-card)] accent-[#E11D38] dark:accent-[#FF2E4C]"
                />
                <span>{isBn ? 'সব নির্বাচন' : 'Select all'}</span>
              </label>
            )}
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('all');
                  setPriorityFilter('all');
                  setQuickFilter('all');
                }}
                className="admin-secondary-btn inline-flex items-center gap-1 px-2.5 py-1 text-[11px]"
              >
                <X className="h-3 w-3" />
                <span>{isBn ? 'ফিল্টার মুছুন' : 'Reset'}</span>
              </button>
            )}
          </div>
        }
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
          <div className="divide-y divide-[var(--admin-border)]">
            {filteredTickets.map((tk) => {
              const parsed = parseTicketMessage(tk.message);
              const ageText = formatTicketAge(tk.created_at, isBn);
              const hasReply = Boolean(tk.admin_response?.trim());
              const sla = computeTicketSlaStatus(tk);
              const slaMeta = slaBadgeMeta(sla.state);
              const isChecked = selectedIds.has(tk.id);
              return (
                <div
                  key={tk.id}
                  className={`py-3 flex items-start gap-2.5 -mx-2 px-2 rounded-[var(--admin-radius-control)] transition-colors ${
                    tk.status === 'new'
                      ? 'bg-[#E11D38]/[0.045] dark:bg-white/[0.04] hover:bg-[#E11D38]/[0.08] dark:hover:bg-white/[0.075]'
                      : 'hover:bg-[var(--admin-card-hover)]'
                  }`}
                >
                  {can('manage_support') && (
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => handleToggleSelect(tk.id)}
                      aria-label={isBn ? `নির্বাচন করুন: ${tk.subject}` : `Select ticket ${tk.subject}`}
                      className="mt-1 h-4 w-4 shrink-0 rounded border-[var(--admin-border-strong)] bg-[var(--admin-card)] accent-[#E11D38] dark:accent-[#FF2E4C] cursor-pointer"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => void openTicket(tk)}
                    className="min-w-0 flex-1 text-left flex flex-col gap-2"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-semibold text-[var(--admin-text)] truncate">
                          {tk.subject}
                        </p>
                        <p className="text-xs text-[var(--admin-text-secondary)] line-clamp-1 mt-0.5">
                          {parsed.body || tk.message}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 inline-flex items-center rounded-badge px-2 py-0.5 text-[10.5px] font-semibold ${statusBadgeClass(tk.status)}`}
                      >
                        {getTicketStatusMeta(tk.status, isBn).label}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--admin-text-secondary)]">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span
                          className={`inline-flex items-center rounded-badge px-1.5 py-0.5 text-[10px] font-semibold ${priorityBadgeClass(tk.priority)}`}
                        >
                          {getTicketPriorityLabel(tk.priority, isBn)}
                        </span>
                        <span className="inline-flex items-center rounded-badge bg-[var(--admin-surface-muted)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--admin-text)]">
                          {getTicketCategoryLabel(tk.category, isBn)}
                        </span>
                        <span className={`inline-flex items-center rounded-badge px-1.5 py-0.5 text-[10px] font-medium ${slaMeta.cls}`}>
                          {slaMeta.label}
                        </span>
                        {parsed.affectedPage && (
                          <span className="inline-flex items-center gap-1 rounded-badge bg-[var(--admin-bg-secondary)] border border-[var(--admin-border-strong)] px-1.5 py-0.5 text-[10px] text-[var(--admin-text-secondary)]">
                            <MapPin className="h-2.5 w-2.5 text-[var(--admin-info)]" />
                            {getAffectedPageLabel(parsed.affectedPage, isBn)}
                          </span>
                        )}
                        {hasReply && (
                          <span className={`inline-flex items-center gap-1 rounded-badge px-1.5 py-0.5 text-[10px] font-semibold ${ADMIN_BADGE_TONES.success}`}>
                            <CheckCircle2 className="h-2.5 w-2.5" />
                            {isBn ? 'উত্তর দেওয়া হয়েছে' : 'Replied'}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 text-[10px] text-[var(--admin-text-secondary)]">
                          <UserCheck className="h-2.5 w-2.5 text-[var(--admin-text-secondary)]" />
                          {tk.assigned_email ? tk.assigned_email : isBn ? 'আনঅ্যাসাইনড' : 'Unassigned'}
                        </span>
                        <span className="truncate max-w-[200px]">{tk.user_email}</span>
                        {tk.public_id && (
                          <span className="font-mono text-[10px] text-[var(--admin-text-muted)]">{tk.public_id}</span>
                        )}
                      </div>
                      <span className="inline-flex items-center gap-1 tabular-nums text-[var(--admin-text-muted)] shrink-0">
                        <Clock3 className="h-3 w-3" />
                        {ageText || new Date(tk.created_at).toLocaleDateString()}
                      </span>
                    </div>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </AdminCard>

      {/* Ticket Detail Drawer */}
      {activeTicket && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            onClick={() => {
              if (!busy) setActiveTicket(null);
            }}
            className="absolute inset-0 bg-black/45 dark:bg-black/75"
          />
          <div className="relative z-10 w-full max-w-lg h-full overflow-y-auto admin-scroll-area bg-[var(--admin-bg-secondary)] border-l border-[var(--admin-border)] p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-[var(--admin-border)] pb-4">
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`inline-flex items-center rounded-badge px-2 py-0.5 text-[10.5px] font-semibold ${statusBadgeClass(activeTicket.status)}`}
                  >
                    {getTicketStatusMeta(activeTicket.status, isBn).label}
                  </span>
                  <span
                    className={`inline-flex items-center rounded-badge px-1.5 py-0.5 text-[10px] font-semibold ${priorityBadgeClass(activeTicket.priority)}`}
                  >
                    {getTicketPriorityLabel(activeTicket.priority, isBn)}
                  </span>
                  <span className="inline-flex items-center rounded-badge bg-[var(--admin-surface-muted)] px-2 py-0.5 text-[10px] font-medium text-[var(--admin-text)]">
                    {getTicketCategoryLabel(activeTicket.category, isBn)}
                  </span>
                </div>
                <h2 className="text-base font-semibold text-[var(--admin-text)] leading-snug">
                  {activeTicket.subject}
                </h2>
                <p className="text-xs text-[var(--admin-text-secondary)]">
                  {activeTicket.user_email} · {new Date(activeTicket.created_at).toLocaleString()}
                </p>
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText(activeTicket.user_email, 'ইমেইল', 'Email')
                    }
                    className="admin-secondary-btn inline-flex items-center gap-1 px-2 py-1 text-[10.5px]"
                  >
                    <Copy className="h-3 w-3" />
                    <span>{isBn ? 'ইমেইল কপি' : 'Copy Email'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText(
                        activeTicket.public_id || activeTicket.id,
                        'টিকেট ID',
                        'Ticket ID'
                      )
                    }
                    className="admin-secondary-btn inline-flex items-center gap-1 px-2 py-1 text-[10.5px]"
                  >
                    <Copy className="h-3 w-3" />
                    <span>
                      {activeTicket.public_id || `${activeTicket.id.slice(0, 8)}…`}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setHistoryOpen(true)}
                    className="admin-secondary-btn inline-flex items-center gap-1 px-2 py-1 text-[10.5px]"
                  >
                    <History className="h-3 w-3" />
                    <span>{isBn ? 'হিস্ট্রি' : 'History'}</span>
                  </button>
                  {can('view_users') && (activeTicket.public_id || activeTicket.user_email) && (
                    <Link
                      to={`/admin/users?search=${encodeURIComponent(
                        activeTicket.public_id || activeTicket.user_email
                      )}`}
                      className="admin-secondary-btn inline-flex items-center gap-1 px-2 py-1 text-[10.5px] text-[var(--admin-info)] border-[var(--admin-banner-info-border)]"
                    >
                      <ExternalLink className="h-3 w-3" />
                      <span>{isBn ? 'ব্যবহারকারী প্রোফাইল' : 'View User'}</span>
                    </Link>
                  )}
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (!busy) setActiveTicket(null);
                }}
                aria-label="Close ticket"
                className="rounded-[var(--admin-radius-control)] border border-[var(--admin-border-strong)] bg-[var(--admin-bg-secondary)] p-1.5 text-[var(--admin-text-secondary)] hover:bg-[var(--admin-card-hover)] hover:text-[var(--admin-text)] transition-colors disabled:opacity-50 shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Parsed Metadata Tags */}
            {(activeParsed?.preset || activeParsed?.affectedPage) && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {activeParsed.preset && (
                  <span className="inline-flex items-center gap-1.5 rounded-[var(--admin-radius-control)] bg-[var(--admin-card)] border border-[var(--admin-border-strong)] px-2.5 py-1 text-[var(--admin-text)]">
                    <Tag className="h-3 w-3 text-[var(--admin-warning)]" />
                    <span>{activeParsed.preset}</span>
                  </span>
                )}
                {activeParsed.affectedPage && (
                  <span className="inline-flex items-center gap-1.5 rounded-[var(--admin-radius-control)] bg-[var(--admin-card)] border border-[var(--admin-border-strong)] px-2.5 py-1 text-[var(--admin-text)]">
                    <MapPin className="h-3 w-3 text-[var(--admin-info)]" />
                    <span>{getAffectedPageLabel(activeParsed.affectedPage, isBn)}</span>
                  </span>
                )}
              </div>
            )}

            {/* User Message */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-[var(--admin-text-secondary)] flex items-center gap-1.5">
                <MessageSquare className="h-3.5 w-3.5 text-[var(--admin-info)] shrink-0" aria-hidden="true" />
                <span>{isBn ? 'ব্যবহারকারীর বার্তা' : 'User Message'}</span>
              </p>
              <p className="text-[13px] text-[var(--admin-text)] whitespace-pre-wrap leading-relaxed bg-[var(--admin-card)] border border-[var(--admin-border)] rounded-[var(--admin-radius-control)] p-3.5 select-text">
                {activeParsed?.body || activeTicket.message}
              </p>
            </div>

            {/* Structured Device Diagnostics */}
            {activeParsed && activeParsed.diagnostics.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-medium text-[var(--admin-text-secondary)] flex items-center gap-1.5">
                  <Smartphone className="h-3.5 w-3.5 text-[var(--admin-text-muted)] shrink-0" aria-hidden="true" />
                  <span>{isBn ? 'ডিভাইস ডায়াগনস্টিকস' : 'Device Diagnostics'}</span>
                </p>
                <div className="rounded-[var(--admin-radius-control)] border border-[var(--admin-border)] bg-[var(--admin-code-bg)] p-3 space-y-1 font-mono text-[11px] text-[var(--admin-code-text)] select-text">
                  {activeParsed.diagnostics.map((line, i) => (
                    <p key={i} className="break-words">
                      {line}
                    </p>
                  ))}
                </div>
              </div>
            )}

            {/* Attached Screenshots (Private support-attachments bucket) */}
            {(loadingAttachments || attachments.length > 0 || attachmentsError) && (
              <div className="space-y-2">
                <p className="text-[11px] font-medium text-[var(--admin-text-secondary)] flex items-center gap-1.5">
                  <ImageIcon className="h-3.5 w-3.5 text-[var(--admin-success)] shrink-0" aria-hidden="true" />
                  <span>
                    {isBn
                      ? `সংযুক্ত স্ক্রিনশট (${attachments.length})`
                      : `Attached Screenshots (${attachments.length})`}
                  </span>
                </p>
                {loadingAttachments ? (
                  <AdminLoadingRows rows={1} />
                ) : attachmentsError ? (
                  <AdminErrorBanner
                    variant="warning"
                    title={isBn ? 'স্ক্রিনশট লোড ব্যর্থ' : 'Attachments Unavailable'}
                    message={attachmentsError}
                  />
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    {attachments.map((att) => (
                      <button
                        key={att.path}
                        type="button"
                        onClick={() => setPreviewAttachment(att)}
                        className="group relative aspect-square overflow-hidden rounded-[var(--admin-radius-control)] border border-[var(--admin-border-strong)] bg-[var(--admin-card)] hover:border-[var(--admin-info)] transition-colors"
                      >
                        <img
                          src={att.signedUrl}
                          alt={att.name}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                        <span className="sr-only">{att.name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Admin Actions */}
            {can('manage_support') && (
              <div className="space-y-3 border-t border-[var(--admin-border)] pt-4">
                {/* Assignee & SLA Target */}
                {(() => {
                  const activeSla = computeTicketSlaStatus(activeTicket);
                  const activeSlaMeta = slaBadgeMeta(activeSla.state);
                  return (
                    <div className="rounded-[var(--admin-radius-control)] border border-[var(--admin-border)] bg-[var(--admin-card)] p-3 space-y-2.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <UserCheck className="h-3.5 w-3.5 text-[var(--admin-info)] shrink-0" />
                          <span className="text-[var(--admin-text)] truncate">
                            {activeTicket.assigned_email
                              ? activeTicket.assigned_email
                              : isBn ? 'কাউকে অ্যাসাইন করা হয়নি' : 'Unassigned'}
                          </span>
                        </div>
                        <span className={`inline-flex items-center rounded-badge px-1.5 py-0.5 text-[10px] font-medium ${activeSlaMeta.cls}`}>
                          {activeSlaMeta.label} ·{' '}
                          {activeSla.firstResponseHours !== null
                            ? formatDurationHours(activeSla.firstResponseHours, isBn)
                            : `${formatDurationHours(activeSla.elapsedHours, isBn)} / ${activeSla.targetHours}h`}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busy || !currentAdminUid || activeTicket.assigned_to === currentAdminUid}
                          onClick={() => {
                            const parsedSla = Number(slaTargetDraft.trim());
                            void handleAssignTicket(currentAdminUid ?? null, adminEmail ?? '', parsedSla);
                          }}
                          className="admin-secondary-btn px-2.5 py-1 text-[11px]"
                        >
                          {isBn ? 'আমাকে অ্যাসাইন করুন' : 'Assign to Me'}
                        </button>
                        {activeTicket.assigned_to && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              const parsedSla = Number(slaTargetDraft.trim());
                              void handleAssignTicket(null, '', parsedSla);
                            }}
                            className="admin-secondary-btn px-2.5 py-1 text-[11px]"
                          >
                            {isBn ? 'আনঅ্যাসাইন' : 'Unassign'}
                          </button>
                        )}
                        <div className="ml-auto flex items-center gap-1.5">
                          <label className="text-[11px] text-[var(--admin-text-secondary)]" htmlFor="sla-hours-input">
                            {isBn ? 'SLA (ঘণ্টা)' : 'SLA (h)'}
                          </label>
                          <input
                            id="sla-hours-input"
                            type="number"
                            min={1}
                            max={720}
                            step={1}
                            value={slaTargetDraft}
                            onChange={(e) => setSlaTargetDraft(e.target.value)}
                            className="admin-input w-16 py-1 px-2 text-xs tabular-nums"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              const parsedSla = Number(slaTargetDraft.trim());
                              void handleAssignTicket(
                                activeTicket.assigned_to ?? null,
                                activeTicket.assigned_email ?? '',
                                parsedSla
                              );
                            }}
                            className="admin-secondary-btn px-2 py-1 text-[11px]"
                          >
                            {isBn ? 'সেভ' : 'Set'}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium text-[var(--admin-text-secondary)]">
                    {isBn ? 'দ্রুত স্ট্যাটাস পরিবর্তন (এক-ক্লিকে সেভ)' : 'Quick Status Actions (saves immediately)'}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_STATUS_OPTIONS.map((opt) => {
                      const isCurrent = activeTicket.status === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          disabled={busy || isCurrent}
                          onClick={() => void handleSaveTicket(opt.value)}
                          className={`rounded-[var(--admin-radius-control)] px-2.5 py-1 text-[11px] font-semibold border transition-colors disabled:opacity-55 ${
                            isCurrent
                              ? 'bg-[#047857] border-[#047857] text-white dark:bg-[#10B981] dark:border-[#10B981] dark:text-[#07080A]'
                              : 'bg-[var(--admin-bg-secondary)] border-[var(--admin-border-strong)] text-[var(--admin-text)] hover:border-[var(--admin-text-muted)]'
                          }`}
                        >
                          {isBn ? opt.labelBn : opt.labelEn}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <ModernSelect
                    variant="admin"
                    ariaLabel={isBn ? 'টিকেট স্ট্যাটাস' : 'Ticket status'}
                    value={nextStatus}
                    onChange={(val) => setNextStatus(val as SupportTicketStatus)}
                    options={[
                      { value: 'new', label: getTicketStatusMeta('new', isBn).label },
                      { value: 'open', label: getTicketStatusMeta('open', isBn).label },
                      { value: 'in_progress', label: getTicketStatusMeta('in_progress', isBn).label },
                      { value: 'waiting', label: getTicketStatusMeta('waiting', isBn).label },
                      { value: 'resolved', label: getTicketStatusMeta('resolved', isBn).label },
                      { value: 'closed', label: getTicketStatusMeta('closed', isBn).label },
                    ]}
                    menuMinWidth={160}
                  />
                  <ModernSelect
                    variant="admin"
                    ariaLabel={isBn ? 'গুরুত্ব' : 'Ticket priority'}
                    value={nextPriority}
                    onChange={(val) => setNextPriority(val as SupportTicketPriority)}
                    options={[
                      { value: 'low', label: getTicketPriorityLabel('low', isBn) },
                      { value: 'normal', label: getTicketPriorityLabel('normal', isBn) },
                      { value: 'high', label: getTicketPriorityLabel('high', isBn) },
                      { value: 'urgent', label: getTicketPriorityLabel('urgent', isBn) },
                    ]}
                    menuMinWidth={140}
                  />
                </div>

                {/* Canned Reply Templates */}
                <div className="space-y-2 rounded-[var(--admin-radius-control)] border border-[var(--admin-border)] bg-[var(--admin-card)] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[var(--admin-text-secondary)]">
                      {isBn ? 'দ্রুত উত্তরের টেমপ্লেট' : 'Quick Reply Templates'}
                    </span>
                    <div className="inline-flex rounded-chip border border-[var(--admin-border-strong)] bg-[var(--admin-bg-secondary)] p-0.5 text-[10px] font-semibold">
                      <button
                        type="button"
                        onClick={() => setReplyLang('bn')}
                        className={`px-2 py-0.5 rounded-[4px] transition-colors ${
                          replyLang === 'bn'
                            ? 'admin-shimmer-badge bg-gradient-to-b from-[#38BDF8] to-[#0284C7] text-white dark:from-[#7DD3FC] dark:to-[#0EA5E9] dark:text-[#07080A] border border-white/20'
                            : 'text-[var(--admin-text-secondary)] hover:text-[var(--admin-text)]'
                        }`}
                      >
                        বাংলা
                      </button>
                      <button
                        type="button"
                        onClick={() => setReplyLang('en')}
                        className={`px-2 py-0.5 rounded-[4px] transition-colors ${
                          replyLang === 'en'
                            ? 'admin-shimmer-badge bg-gradient-to-b from-[#38BDF8] to-[#0284C7] text-white dark:from-[#7DD3FC] dark:to-[#0EA5E9] dark:text-[#07080A] border border-white/20'
                            : 'text-[var(--admin-text-secondary)] hover:text-[var(--admin-text)]'
                        }`}
                      >
                        EN
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {ADMIN_REPLY_TEMPLATES.map((tpl) => {
                      const tplText = replyLang === 'bn' ? tpl.bodyBn : tpl.bodyEn;
                      const isApplied = responseText.trim() === tplText.trim();
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => handleApplyReplyTemplate(tpl)}
                          className={`text-left rounded-[var(--admin-radius-control)] border px-2.5 py-2 text-[11px] font-medium transition-colors truncate ${
                            isApplied
                              ? 'border-[var(--admin-info)] bg-[var(--admin-banner-info-bg)] text-[var(--admin-text)]'
                              : 'border-[var(--admin-border-strong)] bg-[var(--admin-bg-secondary)] text-[var(--admin-text)] hover:border-[var(--admin-info)]'
                          }`}
                        >
                          {replyLang === 'bn' ? tpl.labelBn : tpl.labelEn}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-[var(--admin-text-secondary)]">
                    <span>{isBn ? 'ব্যবহারকারীর জন্য উত্তর' : 'Reply visible to user'}</span>
                    <span className="tabular-nums">{responseText.length}/2500</span>
                  </div>
                  <textarea
                    rows={4}
                    maxLength={2500}
                    className="admin-input resize-y"
                    placeholder={
                      isBn
                        ? 'ব্যবহারকারীকে দেখানোর জন্য উত্তর লিখুন...'
                        : 'Reply visible to user...'
                    }
                    value={responseText}
                    onChange={(e) => setResponseText(e.target.value)}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSaveTicket()}
                    className="admin-primary-btn inline-flex items-center gap-1.5 px-3.5 py-2"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>
                      {busy
                        ? isBn
                          ? 'সংরক্ষণ হচ্ছে...'
                          : 'Saving...'
                        : isBn
                          ? 'উত্তর ও স্ট্যাটাস সংরক্ষণ'
                          : 'Save Response'}
                    </span>
                  </button>
                  {hasUnsavedChanges && (
                    <span className="text-[11px] font-medium text-[var(--admin-warning)]">
                      {isBn ? 'অসংরক্ষিত পরিবর্তন আছে' : 'Unsaved changes'}
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Internal Notes (Admin Only) */}
            <div className="border-t border-[var(--admin-border)] pt-4 space-y-3">
              <h3 className="text-[13px] font-semibold text-[var(--admin-text)] flex items-center gap-2">
                <span
                  className="flex h-6 w-6 items-center justify-center rounded-[var(--admin-radius-control)] admin-shimmer-badge bg-gradient-to-b from-[#FF3B57] to-[#D91632] text-white border border-white/20 shrink-0"
                  aria-hidden="true"
                >
                  <StickyNote className="h-3.5 w-3.5" />
                </span>
                <span>
                  {isBn
                    ? 'অভ্যন্তরীণ নোট (শুধুমাত্র অ্যাডমিন)'
                    : 'Internal Notes (Admin Only)'}
                </span>
              </h3>
              {can('manage_support') && (
                <form onSubmit={handleAddNote} className="flex gap-2">
                  <input
                    className="admin-input"
                    maxLength={1500}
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
                <p className="text-xs text-[var(--admin-text-secondary)]">
                  {isBn ? 'কোনো অভ্যন্তরীণ নোট নেই।' : 'No internal notes yet.'}
                </p>
              ) : (
                <div className="space-y-2">
                  {notes.map((n) => (
                    <div
                      key={n.id}
                      className="rounded-[var(--admin-radius-control)] border border-[var(--admin-border)] bg-[var(--admin-card)] p-3 text-xs"
                    >
                      <p className="text-[var(--admin-text)] leading-relaxed">{n.note}</p>
                      <p className="text-[var(--admin-text-muted)] mt-1">
                        {n.admin_email} · {new Date(n.created_at).toLocaleString()}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Ticket Revision History Drawer */}
      <AdminHistoryDrawer
        open={historyOpen && Boolean(activeTicket)}
        onClose={() => setHistoryOpen(false)}
        title={isBn ? 'টিকেটের পরিবর্তনের ইতিহাস' : 'Ticket Revision History'}
        subtitle={activeTicket?.subject}
        targetTable="public.support_tickets"
        targetId={activeTicket?.id}
        canRestore={false}
        refreshKey={historyRefreshKey}
      />

      {/* Screenshot Preview Lightbox */}
      {previewAttachment && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={previewAttachment.name}
          onClick={() => setPreviewAttachment(null)}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 dark:bg-black/90"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[90vh] max-w-3xl w-full rounded-[var(--admin-radius-card)] border border-[var(--admin-border-strong)] bg-[var(--admin-bg-secondary)] p-3 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate font-mono text-[var(--admin-text)]">{previewAttachment.name}</span>
              <div className="flex items-center gap-1.5 shrink-0">
                <a
                  href={previewAttachment.signedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="admin-secondary-btn inline-flex items-center gap-1 px-2.5 py-1 text-[11px]"
                >
                  <ExternalLink className="h-3 w-3" />
                  <span>{isBn ? 'নতুন ট্যাবে খুলুন' : 'Open'}</span>
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewAttachment(null)}
                  aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
                  className="rounded-[var(--admin-radius-control)] border border-[var(--admin-border-strong)] bg-[var(--admin-bg-secondary)] p-1.5 text-[var(--admin-text-secondary)] hover:bg-[var(--admin-card-hover)] hover:text-[var(--admin-text)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <div className="max-h-[75vh] overflow-auto rounded-[var(--admin-radius-control)] bg-[var(--admin-bg)] flex items-center justify-center">
              <img
                src={previewAttachment.signedUrl}
                alt={previewAttachment.name}
                className="max-h-[74vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
