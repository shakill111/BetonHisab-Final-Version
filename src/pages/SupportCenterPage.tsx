import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  Bug,
  CalendarOff,
  Check,
  ChevronRight,
  Clock3,
  Database,
  FileLock2,
  Gauge,
  Headphones,
  ImagePlus,
  Inbox,
  KeyRound,
  Languages,
  LifeBuoy,
  Lightbulb,
  MapPin,
  MessageCircle,
  MessageSquarePlus,
  PenLine,
  PhoneCall,
  Receipt,
  RefreshCw,
  Reply,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Tag,
  Timer,
  Type,
  UserCog,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { ActionLoadingContent } from '../components/ActionLoadingContent';
import { BottomSheet } from '../components/BottomSheet';
import {
  FilledCheckBadge,
  hasFilledValue,
} from '../components/FilledCheckBadge';
import { ModernSelect, type ModernSelectOption } from '../components/ModernSelect';
import {
  SupportKpiOverview,
  type SupportCategoryGroupFilter,
  type SupportQuickFilterKey,
} from '../components/SupportKpiOverview';
import { useApp } from '../context/AppContext';
import { useOverlayHistory } from '../context/OverlayHistoryContext';
import {
  compressImageToDataUrl,
  dataUrlToBlob,
  formatFileSize,
} from '../services/documentVaultService';
import {
  createMySupportTicket,
  fetchMySupportTickets,
  uploadSupportAttachments,
} from '../services/supportService';
import type {
  SupportTicket,
  SupportTicketCategory,
  SupportTicketPriority,
} from '../types/admin';
import { formatDateLocalized, formatNumberLocalized } from '../utils/dateHelpers';
import {
  AFFECTED_APP_PAGES,
  SUPPORT_MESSAGE_MAX,
  SUPPORT_MESSAGE_MIN,
  SUPPORT_PRESETS,
  SUPPORT_SUBJECT_MAX,
  SUPPORT_SUBJECT_MIN,
  composeTicketMessage,
  computeWorkerSupportKpis,
  computeWorkerUnreadSummary,
  emitSupportCountsUpdated,
  formatTicketAge,
  getAffectedPageLabel,
  getTicketCategoryLabel,
  getTicketPriorityLabel,
  getTicketStatusMeta,
  getWorkerSeenRepliesMap,
  markAllWorkerRepliesSeen,
  markTicketReplySeen,
  normalizeSupportCategory,
  parseTicketMessage,
  validateSupportTicketInput,
  type SupportTicketPreset,
} from '../utils/supportHelpers';

function getPresetIcon(presetId: string): React.ComponentType<{ className?: string }> {
  switch (presetId) {
    case 'bug_payslip_calc':
      return Receipt;
    case 'bug_ot_bill':
      return Timer;
    case 'bug_attendance_leave':
      return CalendarOff;
    case 'bug_login_sync':
      return KeyRound;
    case 'bug_crash_loading':
      return AlertTriangle;
    case 'bug_ui_font':
      return Type;
    case 'sup_profile_grade':
      return UserCog;
    case 'sup_account_access':
      return ShieldCheck;
    case 'sup_backup_data':
      return Database;
    case 'sup_general_contact':
      return MessageCircle;
    case 'fb_new_feature':
      return Lightbulb;
    case 'fb_reports_calc':
      return BarChart3;
    case 'fb_ux_bangla':
      return Languages;
    case 'fb_speed_general':
      return Gauge;
    default:
      return Tag;
  }
}

type SupportTab = 'support' | 'feedback' | 'bug_report' | 'my_tickets';

function resolveTabFromParam(raw: string | null): SupportTab {
  if (!raw) return 'support';
  const lower = raw.trim().toLowerCase();
  if (lower === 'my_tickets' || lower === 'tickets' || lower === 'history') return 'my_tickets';
  if (lower === 'feedback' || lower === 'feature' || lower === 'feature_request') return 'feedback';
  if (lower === 'bug' || lower === 'bugs' || lower === 'bug_report' || lower === 'bug-report') {
    return 'bug_report';
  }
  return 'support';
}

export const SupportCenterPage: React.FC<{ defaultTab?: SupportTab }> = ({
  defaultTab = 'support',
}) => {
  const { user, isDemoAccount, language, signOut } = useApp();
  const isBn = language === 'bn';
  const overlayHistory = useOverlayHistory();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const paramTab = searchParams.get('tab');
  const paramCategory = searchParams.get('category');
  const paramTicketId = searchParams.get('ticket');
  const resolvedTab: SupportTab = paramTab ? resolveTabFromParam(paramTab) : defaultTab;

  const [activeTab, setActiveTab] = useState<SupportTab>(resolvedTab);
  const [category, setCategory] = useState<SupportTicketCategory>(() =>
    paramTab && paramTab !== 'my_tickets'
      ? normalizeSupportCategory(paramTab)
      : defaultTab === 'my_tickets'
        ? 'support'
        : defaultTab
  );
  const [priority, setPriority] = useState<SupportTicketPriority>('normal');
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(null);
  const [affectedPage, setAffectedPage] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [attachDiagnostics, setAttachDiagnostics] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [formErrors, setFormErrors] = useState<{ subject?: string; message?: string }>({});

  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(false);
  const [ticketsError, setTicketsError] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [quickFilter, setQuickFilter] = useState<'all' | 'active' | 'replied' | 'resolved'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTicket, setActiveTicket] = useState<SupportTicket | null>(null);
  const [seenMap, setSeenMap] = useState<Record<string, string>>({});
  const [attachments, setAttachments] = useState<
    Array<{ id: string; name: string; dataUrl: string; sizeBytes: number; mimeType: string }>
  >([]);
  const attachInputRef = useRef<HTMLInputElement | null>(null);
  const followUpPendingRef = useRef(false);
  const lastOpenedDeepLinkRef = useRef<string | null>(null);

  useEffect(() => {
    const state = location.state as
      | { prefillSubject?: string; prefillMessage?: string; prefillPriority?: SupportTicketPriority }
      | null;
    if (!state?.prefillSubject && !state?.prefillMessage) return;
    if (state.prefillSubject) setSubject(state.prefillSubject.slice(0, SUPPORT_SUBJECT_MAX));
    if (state.prefillMessage) setMessage(state.prefillMessage.slice(0, SUPPORT_MESSAGE_MAX));
    if (state.prefillPriority) setPriority(state.prefillPriority);
    followUpPendingRef.current = true;
    setActiveTab('support');
    setCategory('support');
  }, [location.state]);

  useEffect(() => {
    setSeenMap(getWorkerSeenRepliesMap(user?.id));
  }, [user?.id]);

  useEffect(() => {
    if (!paramCategory) return;
    const validFilters = new Set([
      'all',
      'group_support',
      'group_feedback',
      'support',
      'contact',
      'feedback',
      'feature_request',
      'bug_report',
    ]);
    if (validFilters.has(paramCategory)) {
      setCategoryFilter(paramCategory);
      setStatusFilter('all');
      setQuickFilter('all');
    }
  }, [paramCategory]);

  useEffect(() => {
    const nextTab = paramTab ? resolveTabFromParam(paramTab) : defaultTab;
    setActiveTab(nextTab);
    setFormErrors({});
    setSelectedPresetId(null);
    if (followUpPendingRef.current) {
      followUpPendingRef.current = false;
    } else {
      setAffectedPage('');
    }
    if (nextTab === 'support') {
      const normalized = paramTab ? normalizeSupportCategory(paramTab) : 'support';
      setCategory(normalized === 'contact' ? 'contact' : 'support');
    } else if (nextTab === 'feedback') {
      const normalized = paramTab ? normalizeSupportCategory(paramTab) : 'feedback';
      setCategory(normalized === 'feature_request' ? 'feature_request' : 'feedback');
    } else if (nextTab === 'bug_report') {
      setCategory('bug_report');
    }
  }, [defaultTab, paramTab]);

  const loadTickets = useCallback(async () => {
    if (isDemoAccount || !user) {
      setTickets([]);
      setTicketsError(null);
      return;
    }
    setLoadingTickets(true);
    setTicketsError(null);
    const res = await fetchMySupportTickets({ isDemo: isDemoAccount });
    if (res.ok && res.data) {
      setTickets(res.data);
    } else if (res.errorCode !== 'DEMO_MODE') {
      setTicketsError(
        res.message ?? (isBn ? 'টিকেট তালিকা লোড করা যায়নি।' : 'Failed to load tickets.')
      );
    }
    setLoadingTickets(false);
  }, [isBn, isDemoAccount, user]);

  useEffect(() => {
    void loadTickets();
    if (isDemoAccount || !user?.id) return;

    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') {
        void loadTickets();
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
  }, [isDemoAccount, loadTickets, user?.id]);

  const handleOpenTicket = useCallback(
    (ticket: SupportTicket) => {
      setActiveTicket(ticket);
      if (user?.id) {
        setSeenMap(markTicketReplySeen(user.id, ticket));
      }
    },
    [user?.id]
  );

  useEffect(() => {
    if (!paramTicketId) {
      lastOpenedDeepLinkRef.current = null;
      return;
    }
    if (tickets.length === 0 || lastOpenedDeepLinkRef.current === paramTicketId) return;
    const match = tickets.find((tk) => tk.id === paramTicketId);
    if (!match) return;

    lastOpenedDeepLinkRef.current = paramTicketId;
    handleOpenTicket(match);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('ticket');
    setSearchParams(nextParams, { replace: true });
  }, [handleOpenTicket, paramTicketId, searchParams, setSearchParams, tickets]);

  const handleMarkAllRead = () => {
    if (!user?.id || tickets.length === 0) return;
    setSeenMap(markAllWorkerRepliesSeen(user.id, tickets));
    toast.success(
      isBn ? 'সব টিকেট পড়া হিসেবে চিহ্নিত হয়েছে।' : 'All ticket updates marked as read.'
    );
  };

  const handleSelectTab = (next: SupportTab) => {
    if (next === activeTab) return;
    setActiveTab(next);
    setFormErrors({});
    setSelectedPresetId(null);
    setAffectedPage('');
    if (next === 'support') setCategory('support');
    if (next === 'feedback') setCategory('feedback');
    if (next === 'bug_report') setCategory('bug_report');
    setSearchParams({ tab: next });
  };

  const tabPresets = useMemo<SupportTicketPreset[]>(() => {
    if (activeTab === 'my_tickets') return [];
    return SUPPORT_PRESETS.filter((p) => p.tab === activeTab);
  }, [activeTab]);

  const activePreset = useMemo(
    () => tabPresets.find((p) => p.id === selectedPresetId) ?? null,
    [selectedPresetId, tabPresets]
  );

  const handleApplyPreset = (preset: SupportTicketPreset) => {
    if (selectedPresetId === preset.id) {
      handleWriteCustom();
      return;
    }
    setSelectedPresetId(preset.id);
    setCategory(preset.category);
    setPriority(preset.priority);
    setAffectedPage(preset.affectedPage ?? '');
    setSubject(isBn ? preset.subjectBn : preset.subjectEn);
    setMessage(isBn ? preset.templateBn : preset.templateEn);
    setFormErrors({});
  };

  const handleWriteCustom = () => {
    setSelectedPresetId(null);
    setSubject('');
    setMessage('');
    setAffectedPage('');
    setPriority('normal');
    setFormErrors({});
  };

  const handleFollowUp = (ticket: SupportTicket) => {
    const parsed = parseTicketMessage(ticket.message);
    const prefix = isBn ? 'ফলো-আপ: ' : 'Follow-up: ';
    const cleanSubject = ticket.subject.replace(/^(ফলো-আপ|Follow-up):\s*/i, '');
    followUpPendingRef.current = true;
    setActiveTicket(null);
    setActiveTab('support');
    setCategory('support');
    setPriority(ticket.priority);
    setSelectedPresetId(null);
    setAffectedPage(parsed.affectedPage ?? '');
    setSubject(`${prefix}${cleanSubject}`.slice(0, SUPPORT_SUBJECT_MAX));
    setMessage('');
    setFormErrors({});
    setSearchParams({ tab: 'support' }, { replace: true });
  };

  const categoryOptions = useMemo<ModernSelectOption[]>(() => {
    if (activeTab === 'feedback') {
      return [
        {
          value: 'feedback',
          label: isBn ? 'মতামত ও ফিডব্যাক' : 'General Feedback',
          subtitle: isBn ? 'অ্যাপ ব্যবহারের অভিজ্ঞতা জানান' : 'Share your experience using the app',
        },
        {
          value: 'feature_request',
          label: isBn ? 'নতুন ফিচারের অনুরোধ' : 'Feature Request',
          subtitle: isBn ? 'কোন নতুন সুবিধা চান লিখুন' : 'Suggest a feature you need',
        },
      ];
    }
    if (activeTab === 'bug_report') {
      return [
        {
          value: 'bug_report',
          label: isBn ? 'বাগ / কারিগরি ত্রুটি' : 'Bug Report',
          subtitle: isBn ? 'হিসাব বা অ্যাপের যেকোনো সমস্যা' : 'Report a crash, glitch, or calculation issue',
        },
      ];
    }
    return [
      {
        value: 'support',
        label: isBn ? 'সাপোর্ট টিকেট' : 'Support Ticket',
        subtitle: isBn ? 'অ্যাকাউন্ট বা ব্যবহারে সহায়তা' : 'Get help with your account or payroll logs',
      },
      {
        value: 'contact',
        label: isBn ? 'সাধারণ যোগাযোগ' : 'General Contact',
        subtitle: isBn ? 'অন্যান্য প্রশ্ন বা অনুরোধ' : 'Questions or inquiries for our team',
      },
    ];
  }, [activeTab, isBn]);

  const priorityOptions = useMemo<ModernSelectOption[]>(
    () => [
      { value: 'low', label: getTicketPriorityLabel('low', isBn) },
      { value: 'normal', label: getTicketPriorityLabel('normal', isBn) },
      { value: 'high', label: getTicketPriorityLabel('high', isBn) },
      { value: 'urgent', label: getTicketPriorityLabel('urgent', isBn) },
    ],
    [isBn]
  );

  const statusFilterOptions = useMemo<ModernSelectOption[]>(
    () => [
      { value: 'all', label: isBn ? 'সব স্ট্যাটাস' : 'All Statuses' },
      { value: 'new', label: getTicketStatusMeta('new', isBn).label },
      { value: 'open', label: getTicketStatusMeta('open', isBn).label },
      { value: 'in_progress', label: getTicketStatusMeta('in_progress', isBn).label },
      { value: 'waiting', label: getTicketStatusMeta('waiting', isBn).label },
      { value: 'resolved', label: getTicketStatusMeta('resolved', isBn).label },
      { value: 'closed', label: getTicketStatusMeta('closed', isBn).label },
    ],
    [isBn]
  );

  const affectedPageOptions = useMemo<ModernSelectOption[]>(
    () => [
      { value: '', label: isBn ? 'নির্দিষ্ট নয় / ঐচ্ছিক' : 'Not specified (optional)' },
      ...AFFECTED_APP_PAGES.map((page) => ({
        value: page.value,
        label: isBn ? page.labelBn : page.labelEn,
      })),
    ],
    [isBn]
  );

  const categoryFilterOptions = useMemo<ModernSelectOption[]>(
    () => [
      { value: 'all', label: isBn ? 'সব বিভাগ' : 'All Categories' },
      { value: 'group_support', label: isBn ? 'সব সাপোর্ট ও যোগাযোগ' : 'All Support & Contact' },
      { value: 'group_feedback', label: isBn ? 'সব ফিডব্যাক ও ফিচার' : 'All Feedback & Features' },
      { value: 'support', label: getTicketCategoryLabel('support', isBn) },
      { value: 'bug_report', label: getTicketCategoryLabel('bug_report', isBn) },
      { value: 'feedback', label: getTicketCategoryLabel('feedback', isBn) },
      { value: 'feature_request', label: getTicketCategoryLabel('feature_request', isBn) },
      { value: 'contact', label: getTicketCategoryLabel('contact', isBn) },
    ],
    [isBn]
  );

  const kpis = useMemo(() => computeWorkerSupportKpis(tickets), [tickets]);
  const unreadSummary = useMemo(
    () => computeWorkerUnreadSummary(tickets, seenMap),
    [seenMap, tickets]
  );
  const unreadReplyIdSet = useMemo(
    () => new Set(unreadSummary.unreadReplyIds),
    [unreadSummary.unreadReplyIds]
  );
  const unreadUpdateIdSet = useMemo(
    () => new Set(unreadSummary.unreadUpdateIds),
    [unreadSummary.unreadUpdateIds]
  );

  const syncCategoryParam = useCallback(
    (nextCat: string) => {
      if (activeTab !== 'my_tickets') return;
      const nextParams = new URLSearchParams(searchParams);
      if (nextCat && nextCat !== 'all') {
        nextParams.set('category', nextCat);
      } else {
        nextParams.delete('category');
      }
      if (nextParams.toString() !== searchParams.toString()) {
        setSearchParams(nextParams, { replace: true });
      }
    },
    [activeTab, searchParams, setSearchParams]
  );

  const handleJumpToTicketsWithFilter = (nextQuick: SupportQuickFilterKey = 'all') => {
    setQuickFilter(nextQuick);
    setStatusFilter('all');
    setCategoryFilter('all');
    if (activeTab !== 'my_tickets') {
      handleSelectTab('my_tickets');
    } else {
      syncCategoryParam('all');
    }
  };

  const handleSelectCategoryGroup = (group: SupportCategoryGroupFilter) => {
    setCategoryFilter(group);
    setStatusFilter('all');
    syncCategoryParam(group);
  };

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tickets.filter((tk) => {
      if (categoryFilter === 'group_support') {
        if (tk.category !== 'support' && tk.category !== 'contact') return false;
      } else if (categoryFilter === 'group_feedback') {
        if (tk.category !== 'feedback' && tk.category !== 'feature_request') return false;
      } else if (categoryFilter !== 'all' && tk.category !== categoryFilter) {
        return false;
      }
      if (statusFilter !== 'all' && tk.status !== statusFilter) return false;
      if (quickFilter === 'active' && (tk.status === 'resolved' || tk.status === 'closed')) {
        return false;
      }
      if (quickFilter === 'resolved' && tk.status !== 'resolved' && tk.status !== 'closed') {
        return false;
      }
      if (quickFilter === 'replied' && !tk.admin_response?.trim()) {
        return false;
      }
      if (!q) return true;
      return (
        tk.subject.toLowerCase().includes(q) ||
        tk.message.toLowerCase().includes(q) ||
        (tk.admin_response ?? '').toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, quickFilter, searchQuery, statusFilter, tickets]);

  const repliedCount = kpis.repliedCount;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoAccount) {
      toast.error(
        isBn
          ? 'ডেমো অ্যাকাউন্ট থেকে লাইভ টিকেট পাঠানো যায় না। অনুগ্রহ করে আসল অ্যাকাউন্টে লগইন করুন।'
          : 'Demo accounts cannot send live tickets. Please sign in with a real account.'
      );
      return;
    }

    const rawBody = message.trim();
    const validation = validateSupportTicketInput({
      category,
      priority,
      subject,
      message: rawBody,
    });

    if (!validation.ok) {
      const nextErr: { subject?: string; message?: string } = {};
      if (validation.errors.subject === 'required') {
        nextErr.subject = isBn ? 'বিষয় লিখুন।' : 'Please enter a subject.';
      } else if (validation.errors.subject === 'too_short') {
        nextErr.subject = isBn
          ? `কমপক্ষে ${formatNumberLocalized(SUPPORT_SUBJECT_MIN, language)} অক্ষর লিখুন।`
          : `Enter at least ${SUPPORT_SUBJECT_MIN} characters.`;
      } else if (validation.errors.subject === 'too_long') {
        nextErr.subject = isBn
          ? `সর্বোচ্চ ${formatNumberLocalized(SUPPORT_SUBJECT_MAX, language)} অক্ষরের মধ্যে লিখুন।`
          : `Keep subject under ${SUPPORT_SUBJECT_MAX} characters.`;
      }

      if (validation.errors.message === 'required') {
        nextErr.message = isBn ? 'বিস্তারিত বার্তা লিখুন।' : 'Please describe your request.';
      } else if (validation.errors.message === 'too_short') {
        nextErr.message = isBn
          ? `কমপক্ষে ${formatNumberLocalized(SUPPORT_MESSAGE_MIN, language)} অক্ষরে বিস্তারিত লিখুন।`
          : `Please write at least ${SUPPORT_MESSAGE_MIN} characters.`;
      } else if (validation.errors.message === 'too_long') {
        nextErr.message = isBn
          ? `সর্বোচ্চ ${formatNumberLocalized(SUPPORT_MESSAGE_MAX, language)} অক্ষরের মধ্যে লিখুন।`
          : `Please keep message under ${SUPPORT_MESSAGE_MAX} characters.`;
      }
      setFormErrors(nextErr);
      toast.error(nextErr.subject || nextErr.message || (isBn ? 'তথ্য যাচাই করুন।' : 'Check required fields.'));
      return;
    }

    const composedMessage = composeTicketMessage({
      body: rawBody,
      affectedPage: activeTab === 'bug_report' && affectedPage ? affectedPage : undefined,
      presetLabel: activePreset ? (isBn ? activePreset.labelBn : activePreset.labelEn) : undefined,
      attachDiagnostics: activeTab === 'bug_report' && attachDiagnostics,
    });

    if (composedMessage.length > SUPPORT_MESSAGE_MAX) {
      const msg = isBn
        ? 'টেমপ্লেট/ডিভাইস তথ্যসহ বার্তাটি অনেক বড় হয়েছে। অনুগ্রহ করে কিছু লেখা সংক্ষিপ্ত করুন।'
        : 'Message with template/device info exceeds the max length. Please shorten your text slightly.';
      setFormErrors({ message: msg });
      toast.error(msg);
      return;
    }

    setFormErrors({});
    setSubmitting(true);
    const res = await createMySupportTicket({
      category,
      priority,
      subject,
      message: composedMessage,
      publicId: user?.public_id ?? null,
      userEmail: user?.email ?? null,
      isDemo: isDemoAccount,
    });

    if (!res.ok || !res.data) {
      setSubmitting(false);
      toast.error(
        res.message ?? (isBn ? 'অনুরোধ পাঠানো যায়নি। আবার চেষ্টা করুন।' : 'Failed to submit request.')
      );
      return;
    }

    let uploadNote = '';
    if (attachments.length > 0) {
      const prepared = await Promise.all(
        attachments.map(async (att) => ({
          name: att.name,
          blob: await dataUrlToBlob(att.dataUrl),
          contentType: att.mimeType,
        }))
      );
      const upRes = await uploadSupportAttachments({
        ticketId: res.data.id,
        files: prepared,
        isDemo: isDemoAccount,
      });
      if (upRes.bucketUnavailable) {
        uploadNote = isBn
          ? ' (টিকেট সেভ হয়েছে; স্ক্রিনশট স্টোরেজ সক্রিয় করতে Migration 019 চালু করুন)'
          : ' (Ticket saved; enable Migration 019 for screenshot storage)';
      } else if (upRes.uploaded.length > 0) {
        uploadNote = isBn
          ? ` (${formatNumberLocalized(upRes.uploaded.length, language)}টি স্ক্রিনশট যুক্ত)`
          : ` (${upRes.uploaded.length} screenshot${upRes.uploaded.length > 1 ? 's' : ''} attached)`;
      }
    }

    setSubmitting(false);
    setTickets((prev) => [res.data!, ...prev]);
    if (user?.id && res.data) {
      setSeenMap(markTicketReplySeen(user.id, res.data));
    }
    emitSupportCountsUpdated();
    setSelectedPresetId(null);
    setAffectedPage('');
    setSubject('');
    setMessage('');
    setAttachments([]);
    if (attachInputRef.current) attachInputRef.current.value = '';
    setPriority('normal');
    setCategoryFilter('all');
    setStatusFilter('all');
    setQuickFilter('all');
    setSearchQuery('');
    toast.success(
      (activeTab === 'bug_report'
        ? isBn
          ? 'বাগ রিপোর্ট সফলভাবে পাঠানো হয়েছে!'
          : 'Bug report submitted successfully!'
        : activeTab === 'feedback'
          ? isBn
            ? 'আপনার মূল্যবান মতামতের জন্য ধন্যবাদ!'
            : 'Thank you for your feedback!'
          : isBn
            ? 'সাপোর্ট টিকেট সফলভাবে তৈরি হয়েছে!'
            : 'Support ticket created successfully!') + uploadNote
    );
    setActiveTab('my_tickets');
    setSearchParams({ tab: 'my_tickets' });
  };

  const formHeading =
    activeTab === 'bug_report'
      ? isBn
        ? 'বাগ বা কারিগরি সমস্যা রিপোর্ট করুন'
        : 'Report a Bug or Glitch'
      : activeTab === 'feedback'
        ? isBn
          ? 'আপনার মতামত বা নতুন আইডিয়া জানান'
          : 'Share Feedback or Feature Ideas'
        : isBn
          ? 'সাপোর্ট টিকেট পাঠান'
          : 'Submit a Support Ticket';

  const formSubtitle =
    activeTab === 'bug_report'
      ? isBn
        ? 'কোন পেজে কী সমস্যা হয়েছে লিখুন। আমাদের টিম সরাসরি অ্যাডমিন প্যানেলে এটি দেখতে পাবে।'
        : 'Tell us what went wrong and where. Reports go directly to our team for investigation.'
      : activeTab === 'feedback'
        ? isBn
          ? 'BetonHisab আরও ভালো করতে আপনার পরামর্শ বা নতুন ফিচারের অনুরোধ পাঠান।'
          : 'Help us improve BetonHisab with suggestions or new feature requests.'
        : isBn
          ? 'বেতন হিসাব, অ্যাকাউন্ট বা অ্যাপ ব্যবহারে যেকোনো সহায়তার জন্য টিকেট খুলুন।'
          : 'Open a direct request and track official responses from our support team.';

  const subjectPlaceholder =
    activeTab === 'bug_report'
      ? isBn
        ? 'যেমন: ডিসেম্বর পে-স্লিপে টিফিন বিল দেখাচ্ছে না'
        : 'e.g. December PaySlip snack bill mismatch'
      : activeTab === 'feedback'
        ? isBn
          ? 'যেমন: মাসিক PDF রিপোর্টে বাংলা ফন্ট আরও পরিষ্কার চাই'
          : 'e.g. Add yearly overtime comparison chart'
        : isBn
          ? 'যেমন: অ্যাকাউন্ট লগইন বা প্রোফাইল আপডেট সমস্যা'
          : 'e.g. Help updating factory grade or profile';

  const messagePlaceholder =
    activeTab === 'bug_report'
      ? isBn
        ? 'কী করছিলেন, কী আশা করেছিলেন এবং কী সমস্যা হয়েছে বিস্তারিত লিখুন...'
        : 'Describe the steps you took, what you expected, and what actually happened...'
      : activeTab === 'feedback'
        ? isBn
          ? 'আপনার মতামত বা কাঙ্ক্ষিত ফিচার সম্পর্কে বিস্তারিত লিখুন...'
          : 'Share details about your suggestion or how this feature would help you...'
        : isBn
          ? 'আপনার সমস্যা বা প্রশ্নটি বিস্তারিত লিখুন যেন দ্রুত সমাধান করা যায়...'
          : 'Explain your question or issue clearly so our team can respond quickly...';

  const handleSignInFromDemo = async () => {
    overlayHistory?.prepareRouteExit();
    if (user) {
      await signOut();
    }
    window.location.href = '/login';
  };

  return (
    <div className="space-y-4 pb-4">
      {/* Header */}
      <header className="px-1">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-chip bg-[#0C0E12] text-[#B8FF35] shadow-xs"
              aria-hidden="true"
            >
              <Headphones className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)] leading-tight truncate">
                {isBn ? 'সাপোর্ট, ফিডব্যাক ও বাগ রিপোর্ট' : 'Support, Feedback & Bugs'}
              </h1>
              <p className="mt-0.5 text-xs sm:text-[13px] font-medium text-[var(--text-muted)] leading-relaxed">
                {isBn
                  ? 'সরাসরি আমাদের টিমের কাছে অনুরোধ পাঠান এবং উত্তর দেখুন'
                  : 'Send requests directly to our team and track official replies'}
              </p>
            </div>
          </div>
          {!isDemoAccount && user && (
            <button
              type="button"
              onClick={() => void loadTickets()}
              aria-label={isBn ? 'রিফ্রেশ করুন' : 'Refresh tickets'}
              className="btn-sm shrink-0 rounded-control glossy-subcard px-3 inline-flex items-center gap-1.5 text-[var(--text-primary)]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingTickets ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{isBn ? 'রিফ্রেশ' : 'Refresh'}</span>
            </button>
          )}
        </div>
      </header>

      {/* Segmented Tabs */}
      <div
        role="tablist"
        aria-label={isBn ? 'সাপোর্ট বিভাগ' : 'Support sections'}
        className="grid grid-cols-2 sm:grid-cols-4 gap-1 rounded-card glossy-subcard p-1"
      >
        {(
          [
            { key: 'support', label: isBn ? 'সাপোর্ট' : 'Support', icon: LifeBuoy },
            { key: 'feedback', label: isBn ? 'ফিডব্যাক' : 'Feedback', icon: MessageSquarePlus },
            { key: 'bug_report', label: isBn ? 'বাগ রিপোর্ট' : 'Bug Report', icon: Bug },
            {
              key: 'my_tickets',
              label: isBn
                ? `আমার টিকেট${tickets.length ? ` (${formatNumberLocalized(tickets.length, language)})` : ''}`
                : `My Tickets${tickets.length ? ` (${tickets.length})` : ''}`,
              icon: Inbox,
            },
          ] as Array<{ key: SupportTab; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map(({ key, label, icon: Icon }) => {
          const isActive = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => handleSelectTab(key)}
              className={`relative min-h-[var(--btn-h-sm)] rounded-control px-2 py-2 text-[length:var(--btn-text-xs)] sm:text-[length:var(--btn-text-sm)] font-bold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                isActive
                  ? 'text-[#B8FF35] dark:text-[#0C0E12]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="support-center-active-tab"
                  transition={{ type: 'spring', stiffness: 620, damping: 38, mass: 0.7 }}
                  className="absolute inset-0 rounded-control bg-[#0C0E12] dark:bg-[#B8FF35] shadow-sm"
                  aria-hidden="true"
                />
              )}
              <Icon className="relative z-10 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="relative z-10 truncate">{label}</span>
              {key === 'my_tickets' && unreadSummary.totalUnread > 0 && (
                <span
                  className={`relative z-10 inline-flex min-w-[18px] h-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold tabular-nums shrink-0 ${
                    isActive
                      ? 'bg-[#B8FF35] text-[#0C0E12] dark:bg-[#0C0E12] dark:text-[#B8FF35]'
                      : 'bg-[#0C0E12] text-[#B8FF35] dark:bg-[#B8FF35] dark:text-[#0C0E12]'
                  }`}
                  aria-label={
                    isBn
                      ? `${formatNumberLocalized(unreadSummary.totalUnread, language)}টি নতুন আপডেট`
                      : `${unreadSummary.totalUnread} unread updates`
                  }
                >
                  {formatNumberLocalized(
                    unreadSummary.totalUnread > 99 ? 99 : unreadSummary.totalUnread,
                    language
                  )}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Quiet contextual note in Demo Mode (avoids duplicating the global top Demo Banner card) */}
      {isDemoAccount && (
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3 text-xs text-[var(--text-secondary)]">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldAlert className="h-4 w-4 text-[#A64700] dark:text-[#FFA754] shrink-0" aria-hidden="true" />
            <p className="leading-snug">
              {isBn
                ? 'লাইভ টিকেট বা বাগ রিপোর্ট পাঠাতে আসল অ্যাকাউন্টে লগইন করুন।'
                : 'Sign in with a real account to submit live tickets or bug reports.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleSignInFromDemo()}
            className="shrink-0 font-bold text-accent-neon hover:underline whitespace-nowrap"
          >
            {isBn ? 'লগইন' : 'Sign In'}
          </button>
        </div>
      )}

      {/* Main Content */}
      <motion.div
        key={activeTab}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.12, ease: [0.2, 0, 0, 1] }}
      >
        {activeTab === 'my_tickets' ? (
          <div className="space-y-3.5">
            {/* Worker Support KPI Overview */}
            {tickets.length > 0 && (
              <SupportKpiOverview
                variant="full"
                kpis={kpis}
                unread={unreadSummary}
                language={language}
                activeQuickFilter={quickFilter}
                activeCategoryFilter={categoryFilter}
                onSelectQuickFilter={(next) => handleJumpToTicketsWithFilter(next)}
                onSelectCategoryGroup={handleSelectCategoryGroup}
              />
            )}

            {unreadSummary.totalUnread > 0 ? (
              <div className="rounded-card border border-[#5EC200] dark:border-[#B8FF35] bg-[var(--bg-surface)] px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    handleJumpToTicketsWithFilter(unreadSummary.unreadReplies > 0 ? 'replied' : 'all')
                  }
                  className="flex items-center gap-2.5 min-w-0 text-left text-xs font-bold text-[var(--text-primary)]"
                >
                  <span className="inline-flex h-6 min-w-[24px] items-center justify-center rounded-full bg-[#0C0E12] text-[#B8FF35] dark:bg-[#B8FF35] dark:text-[#0C0E12] px-1.5 text-[11px] font-bold tabular-nums shrink-0">
                    {formatNumberLocalized(unreadSummary.totalUnread, language)}
                  </span>
                  <span className="leading-snug">
                    {isBn
                      ? unreadSummary.unreadReplies > 0
                        ? `${formatNumberLocalized(unreadSummary.unreadReplies, language)}টি নতুন উত্তর এসেছে${
                            unreadSummary.unreadUpdates > 0
                              ? ` ও ${formatNumberLocalized(unreadSummary.unreadUpdates, language)}টি স্ট্যাটাস আপডেট`
                              : ''
                          }`
                        : `${formatNumberLocalized(unreadSummary.unreadUpdates, language)}টি টিকেটে স্ট্যাটাস আপডেট হয়েছে`
                      : unreadSummary.unreadReplies > 0
                        ? `${unreadSummary.unreadReplies} new ${unreadSummary.unreadReplies === 1 ? 'reply' : 'replies'}${
                            unreadSummary.unreadUpdates > 0
                              ? ` and ${unreadSummary.unreadUpdates} status ${unreadSummary.unreadUpdates === 1 ? 'update' : 'updates'}`
                              : ''
                          }`
                        : `${unreadSummary.unreadUpdates} ticket status ${unreadSummary.unreadUpdates === 1 ? 'update' : 'updates'}`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="btn-xs shrink-0 rounded-control bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-2.5 py-1.5 font-bold text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                >
                  {isBn ? 'সব পড়া হয়েছে' : 'Mark all read'}
                </button>
              </div>
            ) : (
              repliedCount > 0 &&
              quickFilter !== 'replied' && (
                <button
                  type="button"
                  onClick={() => handleJumpToTicketsWithFilter('replied')}
                  className="app-press w-full text-left rounded-card border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-3 flex items-center justify-between gap-2.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#7CE600] dark:bg-[#B8FF35] text-[#0C0E12] border border-[#67C500] dark:border-[#9BE01C]"
                      aria-hidden="true"
                    >
                      <Check className="h-3 w-3 stroke-[3]" />
                    </span>
                    <span>
                      {isBn
                        ? `আপনার ${formatNumberLocalized(repliedCount, language)}টি টিকেটে অ্যাডমিনের উত্তর এসেছে।`
                        : `${repliedCount} of your tickets have an official admin reply.`}
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-accent-neon shrink-0" />
                </button>
              )
            )}

            <div className="space-y-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)]" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={isBn ? 'টিকেট খুঁজুন...' : 'Search your tickets...'}
                  className="app-input pl-10 pr-9"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label={isBn ? 'সার্চ মুছুন' : 'Clear search'}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-control text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <ModernSelect
                  value={categoryFilter}
                  onChange={(val) => {
                    setCategoryFilter(val);
                    syncCategoryParam(val);
                  }}
                  options={categoryFilterOptions}
                  ariaLabel={isBn ? 'বিভাগ ফিল্টার' : 'Filter by category'}
                />
                <ModernSelect
                  value={statusFilter}
                  onChange={(val) => {
                    setStatusFilter(val);
                    if (val !== 'all') setQuickFilter('all');
                  }}
                  options={statusFilterOptions}
                  ariaLabel={isBn ? 'স্ট্যাটাস ফিল্টার' : 'Filter by status'}
                />
              </div>
            </div>

            {ticketsError && (
              <div className="rounded-card border border-[#E5484D] bg-[var(--bg-surface)] px-4 py-3 flex items-start gap-2.5 text-xs text-[var(--text-primary)]">
                <AlertCircle className="h-4 w-4 text-[#FF4545] shrink-0 mt-0.5" />
                <span>{ticketsError}</span>
              </div>
            )}

            {loadingTickets ? (
              <div className="space-y-2.5">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-24 rounded-card bg-[var(--bg-surface-2)] animate-pulse" />
                ))}
              </div>
            ) : filteredTickets.length === 0 ? (
              <div className="rounded-card border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-8 text-center space-y-3">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-chip bg-[#0C0E12] text-[#B8FF35]">
                  <Inbox className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-[var(--text-primary)]">
                    {isBn ? 'কোনো টিকেট পাওয়া যায়নি' : 'No tickets found'}
                  </h2>
                  <p className="mt-1 text-xs text-[var(--text-muted)] max-w-sm mx-auto leading-relaxed">
                    {isBn
                      ? 'আপনি কোনো সাপোর্ট অনুরোধ, ফিডব্যাক বা বাগ রিপোর্ট পাঠালে এখানে তার অবস্থান ও উত্তর দেখতে পারবেন।'
                      : 'Submit a support ticket, feedback, or bug report to track its progress and admin responses here.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {(quickFilter !== 'all' || statusFilter !== 'all' || categoryFilter !== 'all' || searchQuery) && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuickFilter('all');
                        setStatusFilter('all');
                        setCategoryFilter('all');
                        setSearchQuery('');
                        syncCategoryParam('all');
                      }}
                      className="btn-sm glossy-subcard px-3.5 inline-flex items-center gap-1.5 text-[var(--text-primary)]"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>{isBn ? 'ফিল্টার রিসেট' : 'Clear Filters'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleSelectTab('support')}
                    className="btn-sm liquid-neon-btn px-4 inline-flex items-center gap-1.5"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{isBn ? 'নতুন অনুরোধ পাঠান' : 'Submit Request'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredTickets.map((tk) => {
                  const statusMeta = getTicketStatusMeta(tk.status, isBn);
                  const hasReply = Boolean(tk.admin_response?.trim());
                  const isUnreadReply = unreadReplyIdSet.has(tk.id);
                  const isUnreadUpdate = unreadUpdateIdSet.has(tk.id);
                  const isUnread = isUnreadReply || isUnreadUpdate;
                  const parsed = parseTicketMessage(tk.message);
                  const ageText = formatTicketAge(tk.created_at, isBn);
                  return (
                    <button
                      key={tk.id}
                      type="button"
                      onClick={() => handleOpenTicket(tk)}
                      className={`w-full text-left rounded-card glossy-card p-4 transition-colors space-y-2 ${
                        isUnread
                          ? '!border-[var(--border-strong)] hover:!border-[var(--text-muted)]'
                          : 'hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <h2 className="text-sm font-bold text-[var(--text-primary)] leading-snug line-clamp-1">
                            {tk.subject}
                          </h2>
                          <p className="mt-1 text-xs text-[var(--text-muted)] line-clamp-2 leading-relaxed">
                            {parsed.body || tk.message}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 inline-flex items-center rounded-badge border px-2 py-0.5 text-[11px] font-bold ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                      </div>

                      {(parsed.affectedPage || parsed.preset) && (
                        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--text-muted)]">
                          {parsed.preset && (
                            <span className="font-medium text-[var(--text-secondary)]">
                              {parsed.preset}
                            </span>
                          )}
                          {parsed.preset && parsed.affectedPage && (
                            <span aria-hidden="true">·</span>
                          )}
                          {parsed.affectedPage && (
                            <span>{getAffectedPageLabel(parsed.affectedPage, isBn)}</span>
                          )}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 text-[11px] text-[var(--text-muted)] border-t border-[var(--border-subtle)]">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-[var(--text-secondary)]">
                            {getTicketCategoryLabel(tk.category, isBn)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{getTicketPriorityLabel(tk.priority, isBn)}</span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Clock3 className="h-3 w-3" />
                            {ageText || (tk.created_at ? formatDateLocalized(tk.created_at.slice(0, 10), language) : '')}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {isUnreadReply ? (
                            <span className="inline-flex items-center rounded-badge bg-[#0C0E12] text-[#B8FF35] dark:bg-[#B8FF35] dark:text-[#0C0E12] px-2 py-0.5 text-[10.5px] font-bold">
                              {isBn ? 'নতুন উত্তর' : 'New reply'}
                            </span>
                          ) : isUnreadUpdate ? (
                            <span className="inline-flex items-center rounded-badge bg-[#0C0E12] text-[#B8FF35] dark:bg-[#B8FF35] dark:text-[#0C0E12] px-2 py-0.5 text-[10.5px] font-bold">
                              {isBn ? 'আপডেট হয়েছে' : 'Updated'}
                            </span>
                          ) : hasReply ? (
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#2E7D00] dark:text-[#B8FF35]">
                              <span
                                className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#7CE600] dark:bg-[#B8FF35] text-[#0C0E12] border border-[#67C500] dark:border-[#9BE01C]"
                                aria-hidden="true"
                              >
                                <Check className="h-2.5 w-2.5 stroke-[3]" />
                              </span>
                              {isBn ? 'উত্তর এসেছে' : 'Replied'}
                            </span>
                          ) : null}
                          <ChevronRight className="h-4 w-4 text-[var(--text-muted)]" />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3.5">
            {tickets.length > 0 && (
              <SupportKpiOverview
                variant="compact"
                kpis={kpis}
                unread={unreadSummary}
                language={language}
                onSelectQuickFilter={handleJumpToTicketsWithFilter}
                onOpenMyTickets={() => handleJumpToTicketsWithFilter('all')}
              />
            )}
            <form onSubmit={handleSubmit} className="rounded-card glossy-card p-5 space-y-4">
            <div className="space-y-1 border-b border-[var(--border-subtle)] pb-3.5">
              <div className="flex items-center gap-2">
                {activeTab === 'bug_report' ? (
                  <Bug className="h-4 w-4 text-[#FF4545]" />
                ) : activeTab === 'feedback' ? (
                  <MessageSquarePlus className="h-4 w-4 text-accent-neon" aria-hidden="true" />
                ) : (
                  <LifeBuoy className="h-4 w-4 text-accent-neon" />
                )}
                <h2 className="text-base font-bold text-[var(--text-primary)]">{formHeading}</h2>
              </div>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">{formSubtitle}</p>
            </div>

            {/* Clean Open Icon-Led Template Selector */}
            {tabPresets.length > 0 && (
              <div className="space-y-2.5 border-b border-[var(--border-subtle)] pb-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[var(--text-primary)]">
                      {activeTab === 'bug_report'
                        ? isBn
                          ? 'কোন ধরনের সমস্যা? (দ্রুত টেমপ্লেট)'
                          : 'Quick Bug Templates'
                        : isBn
                          ? 'দ্রুত টেমপ্লেট বেছে নিন'
                          : 'Quick Templates'}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      {isBn
                        ? 'একটি বেছে নিন বা সরাসরি নিজের মতো লিখুন'
                        : 'Tap a topic to auto-fill, or write your own'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleWriteCustom}
                    className={`shrink-0 min-h-[34px] inline-flex items-center gap-1.5 rounded-control px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                      selectedPresetId === null
                        ? 'bg-[#0C0E12] text-[#B8FF35] dark:bg-[#B8FF35] dark:text-[#0C0E12]'
                        : 'bg-[var(--bg-surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <PenLine className="h-3.5 w-3.5 shrink-0" />
                    <span>{isBn ? 'কাস্টম লিখুন' : 'Write Custom'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {tabPresets.map((preset) => {
                    const isSelected = selectedPresetId === preset.id;
                    const PresetIcon = getPresetIcon(preset.id);
                    const localizedPage = getAffectedPageLabel(preset.affectedPage, isBn);
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => handleApplyPreset(preset)}
                        className={`group w-full min-h-[54px] flex items-center gap-3 rounded-card px-3 py-2.5 text-left transition-[transform,opacity,background-color,color,border-color] border active:scale-[0.985] ${
                          isSelected
                            ? 'bg-[var(--bg-surface)] border-[var(--border-strong)] text-[var(--text-primary)]'
                            : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-2)]/55'
                        }`}
                      >
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-chip transition-colors ${
                            isSelected
                              ? 'bg-[#0C0E12] dark:bg-[#B8FF35] text-[#B8FF35] dark:text-[#0C0E12]'
                              : 'bg-[var(--bg-surface-2)] text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]'
                          }`}
                          aria-hidden="true"
                        >
                          <PresetIcon className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13px] font-bold leading-snug truncate">
                            {isBn ? preset.labelBn : preset.labelEn}
                          </span>
                          <span className="mt-0.5 flex items-center gap-1.5 text-[11px] truncate text-[var(--text-muted)]">
                            <span className="truncate">
                              {localizedPage || getTicketCategoryLabel(preset.category, isBn)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="shrink-0">
                              {getTicketPriorityLabel(preset.priority, isBn)}
                            </span>
                          </span>
                        </span>
                        {isSelected ? (
                          <span
                            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#7CE600] dark:bg-[#B8FF35] text-[#0C0E12] border border-[#67C500] dark:border-[#9BE01C]"
                            aria-hidden="true"
                          >
                            <Check className="h-3 w-3 stroke-[3]" />
                          </span>
                        ) : (
                          <span
                            className="h-5 w-5 shrink-0 rounded-full border-[1.5px] border-[var(--border-strong)] bg-[var(--bg-surface-2)]/50"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-bold text-[var(--text-secondary)]">
                  {isBn ? 'ধরন (Category)' : 'Category'}
                </label>
                <ModernSelect
                  value={category}
                  onChange={(val) => setCategory(val as SupportTicketCategory)}
                  options={categoryOptions}
                  ariaLabel={isBn ? 'ধরন নির্বাচন' : 'Select category'}
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-bold text-[var(--text-secondary)]">
                  {isBn ? 'গুরুত্ব (Priority)' : 'Priority'}
                </label>
                <ModernSelect
                  value={priority}
                  onChange={(val) => setPriority(val as SupportTicketPriority)}
                  options={priorityOptions}
                  ariaLabel={isBn ? 'গুরুত্ব নির্বাচন' : 'Select priority'}
                />
              </div>
            </div>

            {activeTab === 'bug_report' && (
              <div className="space-y-1">
                <label className="block text-xs font-bold text-[var(--text-secondary)] flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-accent-neon" />
                  <span>{isBn ? 'কোন পেজ বা সেকশনে সমস্যা? (ঐচ্ছিক)' : 'Affected Page / Section (Optional)'}</span>
                </label>
                <ModernSelect
                  value={affectedPage}
                  onChange={setAffectedPage}
                  options={affectedPageOptions}
                  ariaLabel={isBn ? 'কোন পেজে সমস্যা' : 'Affected page'}
                />
              </div>
            )}

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="support-subject"
                  className="text-xs font-bold text-[var(--text-secondary)]"
                >
                  {isBn ? 'বিষয় (Subject)' : 'Subject'}
                </label>
                <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                  {subject.length}/{SUPPORT_SUBJECT_MAX}
                </span>
              </div>
              <div className="relative">
                <input
                  id="support-subject"
                  type="text"
                  maxLength={SUPPORT_SUBJECT_MAX}
                  value={subject}
                  onChange={(e) => {
                    setSubject(e.target.value);
                    if (formErrors.subject) setFormErrors((p) => ({ ...p, subject: undefined }));
                  }}
                  placeholder={subjectPlaceholder}
                  className={`app-input pr-9 ${formErrors.subject ? '!border-[#FF4545]' : ''}`}
                />
                {hasFilledValue(subject) && !formErrors.subject && <FilledCheckBadge />}
              </div>
              {formErrors.subject && (
                <p className="text-[11px] font-bold text-[#FF4545] flex items-center gap-1">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>{formErrors.subject}</span>
                </p>
              )}
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="support-message"
                  className="text-xs font-bold text-[var(--text-secondary)]"
                >
                  {isBn ? 'বিস্তারিত বার্তা' : 'Details'}
                </label>
                <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                  {message.length}/{SUPPORT_MESSAGE_MAX}
                </span>
              </div>
              <div className="relative">
                <textarea
                  id="support-message"
                  rows={5}
                  maxLength={SUPPORT_MESSAGE_MAX}
                  value={message}
                  onChange={(e) => {
                    setMessage(e.target.value);
                    if (formErrors.message) setFormErrors((p) => ({ ...p, message: undefined }));
                  }}
                  placeholder={messagePlaceholder}
                  className={`app-input min-h-[124px] py-3 pr-9 resize-y ${
                    formErrors.message ? '!border-[#FF4545]' : ''
                  }`}
                />
                {hasFilledValue(message) && !formErrors.message && (
                  <FilledCheckBadge positionClass="top-3 right-2.5" />
                )}
              </div>
              {formErrors.message && (
                <p className="text-[11px] font-bold text-[#FF4545] flex items-center gap-1">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>{formErrors.message}</span>
                </p>
              )}
            </div>

            {/* Optional Screenshot Attachments (up to 3 compressed images) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[var(--text-secondary)] flex items-center gap-1.5">
                  <ImagePlus className="h-3.5 w-3.5 text-accent-neon" />
                  <span>
                    {isBn ? 'স্ক্রিনশট সংযুক্ত করুন (ঐচ্ছিক, সর্বোচ্চ ৩টি)' : 'Attach Screenshots (Optional, max 3)'}
                  </span>
                </span>
                <button
                  type="button"
                  disabled={attachments.length >= 3}
                  onClick={() => attachInputRef.current?.click()}
                  className="btn-xs glossy-subcard px-2.5 py-1.5 text-[var(--text-primary)] disabled:opacity-45"
                >
                  {isBn ? 'ছবি বাছুন' : 'Add Image'}
                </button>
                <input
                  ref={attachInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={async (e) => {
                    const files = Array.from(e.target.files ?? []).slice(0, Math.max(0, 3 - attachments.length));
                    if (files.length === 0) return;
                    const added: typeof attachments = [];
                    for (const f of files) {
                      try {
                        const c = await compressImageToDataUrl(f, { maxDimension: 1280, quality: 0.76 });
                        added.push({
                          id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                          name: f.name,
                          dataUrl: c.dataUrl,
                          sizeBytes: c.sizeBytes,
                          mimeType: c.mimeType,
                        });
                      } catch {
                        toast.error(isBn ? 'ছবিটি পড়া যায়নি।' : 'Could not read image.');
                      }
                    }
                    if (added.length > 0) setAttachments((prev) => [...prev, ...added].slice(0, 3));
                    e.target.value = '';
                  }}
                />
              </div>

              {attachments.length > 0 && (
                <div className="grid grid-cols-3 gap-2">
                  {attachments.map((att) => (
                    <div
                      key={att.id}
                      className="relative rounded-control overflow-hidden border border-[var(--border-subtle)] bg-[#0C0E12]"
                    >
                      <img src={att.dataUrl} alt={att.name} className="h-20 w-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                        aria-label={isBn ? 'ছবি সরান' : 'Remove screenshot'}
                        className="absolute top-1 right-1 h-6 w-6 rounded-full bg-[#0C0E12]/85 text-white flex items-center justify-center"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                      <span className="block px-1.5 py-0.5 text-[10px] text-white/80 truncate tabular-nums">
                        {formatFileSize(att.sizeBytes)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {activeTab === 'bug_report' && (
              <div className="rounded-control glossy-subcard px-3.5 py-2.5 flex items-center justify-between gap-3">
                <label htmlFor="bug-attach-diag" className="min-w-0 flex-1 cursor-pointer">
                  <p className="text-xs font-bold text-[var(--text-primary)]">
                    {isBn
                      ? 'ডিভাইস ও স্ক্রিন তথ্য যুক্ত করুন'
                      : 'Include safe device info'}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] leading-snug">
                    {isBn
                      ? 'শুধু স্ক্রিন সাইজ, অনলাইন স্ট্যাটাস ও ব্রাউজার ভার্সন—কোনো বেতন বা ব্যক্তিগত ডেটা নয়।'
                      : 'Only screen size, network status, and browser info—zero payroll or private data.'}
                  </p>
                </label>
                <button
                  id="bug-attach-diag"
                  type="button"
                  role="switch"
                  aria-checked={attachDiagnostics}
                  onClick={() => setAttachDiagnostics((v) => !v)}
                  className={`relative inline-flex h-[24px] w-[44px] shrink-0 cursor-pointer select-none touch-manipulation [-webkit-tap-highlight-color:transparent] items-center rounded-full border transition-[background-color,border-color,transform] duration-[100ms] ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.94] shadow-[inset_0_1px_2px_rgba(0,0,0,0.16)] ${
                    attachDiagnostics
                      ? 'bg-gradient-to-b from-[#8EF21A] to-[#6ED400] dark:from-[#C7FF59] dark:to-[#A9F51C] border-black/10 dark:border-white/30'
                      : 'bg-[var(--bg-surface-2)] border-[var(--border-strong)]'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-[18px] w-[18px] rounded-full shadow-[0_1px_3px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.95)] transition-transform duration-[110ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
                      attachDiagnostics
                        ? '[transform:translate3d(22px,0,0)] bg-white dark:bg-[#0C0E12]'
                        : '[transform:translate3d(2px,0,0)] bg-gradient-to-b from-white to-[#EDF0F5]'
                    }`}
                  />
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || isDemoAccount}
              aria-busy={submitting}
              className={`btn-md w-full liquid-neon-btn px-4 py-3 inline-flex items-center justify-center gap-2 disabled:opacity-55 ${
                submitting ? 'btn-loading-active' : ''
              }`}
            >
              <ActionLoadingContent
                loading={submitting}
                loadingText={isBn ? 'জমা হচ্ছে' : 'Submitting'}
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                <span>
                  {activeTab === 'bug_report'
                    ? isBn
                      ? 'বাগ রিপোর্ট পাঠান'
                      : 'Send Bug Report'
                    : activeTab === 'feedback'
                      ? isBn
                        ? 'ফিডব্যাক পাঠান'
                        : 'Send Feedback'
                      : isBn
                        ? 'সাপোর্ট টিকেট পাঠান'
                        : 'Submit Ticket'}
                </span>
              </ActionLoadingContent>
            </button>
          </form>
          </div>
        )}
      </motion.div>

      {/* Helpful Quick Links */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <Link
          to="/info?tab=helplines"
          className="rounded-card glossy-card p-4 flex items-center justify-between gap-3 hover:border-[var(--border-strong)] transition-colors"
        >
          <span className="flex items-center gap-3 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-chip bg-[#0C0E12] text-[#B8FF35]">
              <PhoneCall className="h-4 w-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-bold text-[var(--text-primary)] truncate">
                {isBn ? 'সরকারি হেল্পলাইন' : 'Official Helplines'}
              </span>
              <span className="block text-[11px] text-[var(--text-muted)] truncate">
                {isBn ? 'জরুরি মজুরি ও শ্রম অধিকার সহায়তা' : 'Emergency & labor rights numbers'}
              </span>
            </span>
          </span>
          <ChevronRight className="h-4 w-4 text-[var(--text-muted)] shrink-0" />
        </Link>

        <Link
          to="/privacy-policy"
          className="rounded-card glossy-card p-4 flex items-center justify-between gap-3 hover:border-[var(--border-strong)] transition-colors"
        >
          <span className="flex items-center gap-3 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-chip bg-[var(--bg-surface-2)] text-accent-neon">
              <FileLock2 className="h-4 w-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-bold text-[var(--text-primary)] truncate">
                {isBn ? 'গোপনীয়তা নীতি ও শর্তাবলি' : 'Privacy Policy & Terms'}
              </span>
              <span className="block text-[11px] text-[var(--text-muted)] truncate">
                {isBn ? 'আপনার ডেটা সুরক্ষার নিয়মাবলি' : 'How your records are protected'}
              </span>
            </span>
          </span>
          <ChevronRight className="h-4 w-4 text-[var(--text-muted)] shrink-0" />
        </Link>
      </div>

      {/* Ticket Detail BottomSheet (History-aware Back/Escape) */}
      <BottomSheet
        isOpen={Boolean(activeTicket)}
        onClose={() => setActiveTicket(null)}
        title={activeTicket?.subject ?? (isBn ? 'টিকেটের বিবরণ' : 'Ticket Details')}
        historyId="worker-ticket-detail"
        onRestore={() => {
          if (activeTicket) setActiveTicket(activeTicket);
        }}
      >
        {activeTicket && (() => {
          const statusMeta = getTicketStatusMeta(activeTicket.status, isBn);
          const parsed = parseTicketMessage(activeTicket.message);
          return (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span
                  className={`inline-flex items-center rounded-badge border px-2 py-0.5 font-bold ${statusMeta.badgeClass}`}
                >
                  {statusMeta.label}
                </span>
                <span className="rounded-badge glossy-subcard px-2 py-0.5 font-semibold text-[var(--text-secondary)]">
                  {getTicketCategoryLabel(activeTicket.category, isBn)}
                </span>
                <span className="rounded-badge glossy-subcard px-2 py-0.5 font-semibold text-[var(--text-secondary)]">
                  {isBn ? 'গুরুত্ব:' : 'Priority:'} {getTicketPriorityLabel(activeTicket.priority, isBn)}
                </span>
                <span className="text-[var(--text-muted)] tabular-nums ml-auto">
                  {formatDateLocalized(activeTicket.created_at.slice(0, 10), language)}
                </span>
              </div>

              {(parsed.preset || parsed.affectedPage) && (
                <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-muted)]">
                  {parsed.preset && (
                    <span className="font-semibold text-[var(--text-secondary)]">
                      {parsed.preset}
                    </span>
                  )}
                  {parsed.preset && parsed.affectedPage && <span aria-hidden="true">·</span>}
                  {parsed.affectedPage && (
                    <span>{getAffectedPageLabel(parsed.affectedPage, isBn)}</span>
                  )}
                </p>
              )}

              <div className="space-y-1.5">
                <p className="text-xs font-bold text-[var(--text-secondary)]">
                  {isBn ? 'আপনার বার্তা' : 'Your Message'}
                </p>
                <p className="rounded-card glossy-subcard p-3.5 text-sm text-[var(--text-primary)] whitespace-pre-wrap leading-relaxed select-text">
                  {parsed.body || activeTicket.message}
                </p>
              </div>

              {parsed.diagnostics.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-bold text-[var(--text-muted)] flex items-center gap-1.5">
                    <Smartphone className="h-3.5 w-3.5" />
                    <span>{isBn ? 'সংযুক্ত ডিভাইস তথ্য' : 'Attached Device Diagnostics'}</span>
                  </p>
                  <div className="rounded-card border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] p-3 space-y-1 text-[11px] font-mono text-[var(--text-secondary)]">
                    {parsed.diagnostics.map((line, idx) => (
                      <p key={idx} className="break-words">
                        {line}
                      </p>
                    ))}
                  </div>
                </div>
              )}

              {activeTicket.admin_response?.trim() ? (
                <div className="space-y-1.5">
                  <p className="text-xs font-bold text-accent-neon flex items-center gap-1.5">
                    <span
                      className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#7CE600] dark:bg-[#B8FF35] text-[#0C0E12] border border-[#67C500] dark:border-[#9BE01C]"
                      aria-hidden="true"
                    >
                      <Check className="h-2.5 w-2.5 stroke-[3]" />
                    </span>
                    <span>{isBn ? 'অ্যাডমিন টিমের উত্তর' : 'Admin Team Response'}</span>
                  </p>
                  <div className="rounded-card border border-[#5EC200] dark:border-[#B8FF35] bg-[var(--bg-surface-2)] p-3.5 text-sm text-[var(--text-primary)] whitespace-pre-wrap leading-relaxed select-text">
                    {activeTicket.admin_response}
                  </div>
                </div>
              ) : (
                <div className="rounded-card border border-dashed border-[var(--border-strong)] p-3.5 text-xs text-[var(--text-muted)] flex items-center gap-2">
                  <Clock3 className="h-4 w-4 shrink-0" />
                  <span>
                    {isBn
                      ? 'আমাদের টিম এখনো আপনার অনুরোধটি পর্যালোচনা করছে। উত্তর এলে এখানে দেখা যাবে।'
                      : 'Our team is reviewing your request. Any official reply will appear right here.'}
                  </span>
                </div>
              )}

              <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-end">
                <button
                  type="button"
                  onClick={() => handleFollowUp(activeTicket)}
                  className="btn-sm liquid-neon-btn px-4 inline-flex items-center gap-1.5"
                >
                  <Reply className="h-3.5 w-3.5" />
                  <span>{isBn ? 'ফলো-আপ টিকেট পাঠান' : 'Send Follow-up'}</span>
                </button>
              </div>
            </div>
          );
        })()}
      </BottomSheet>
    </div>
  );
};
