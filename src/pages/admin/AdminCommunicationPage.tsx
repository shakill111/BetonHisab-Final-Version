import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Banknote,
  Bell,
  Eye,
  FilePlus2,
  FileText,
  Gavel,
  HardHat,
  HeartPulse,
  HelpCircle,
  History,
  Megaphone,
  Pencil,
  PhoneCall,
  Plus,
  RefreshCw,
  Scale,
  Send,
  Siren,
  Trash2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { ModernSelect } from '../../components/ModernSelect';
import { AdminHistoryDrawer } from '../../components/admin/AdminHistoryDrawer';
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
import {
  deleteContentItem,
  deleteHelplineAdmin,
  deleteNotificationAdmin,
  fetchContentItems,
  fetchHelplinesAdmin,
  fetchNotificationsAdmin,
  fetchNotificationTargetOptions,
  findUserForNotificationTarget,
  sendNotificationAdmin,
  upsertContentItem,
  upsertHelplineAdmin,
} from '../../services/adminService';
import type {
  AdminAuditLog,
  AdminUserSummary,
  ContentItem,
  ContentItemStatus,
  ContentItemType,
  NotificationTargetFilter,
  NotificationTargetOptions,
  NotificationTargetScope,
} from '../../types/admin';
import { formatNotificationTargetLabel } from '../../utils/adminOperationsHelpers';
import type { AppNotification, Helpline } from '../../types/rmg';

type CommMode = 'notifications' | 'content' | 'helplines';

const COMM_TAB_ROUTES: Record<CommMode, string> = {
  notifications: '/admin/notifications',
  content: '/admin/content',
  helplines: '/admin/helplines',
};

const HELPLINE_CATEGORIES = [
  { value: 'labor_rights', labelEn: 'Labor Rights', labelBn: 'শ্রমিক অধিকার' },
  { value: 'wage_dispute', labelEn: 'Wage Dispute', labelBn: 'মজুরি বিরোধ' },
  { value: 'safety', labelEn: 'Workplace Safety', labelBn: 'কর্মস্থল নিরাপত্তা' },
  { value: 'emergency', labelEn: 'Emergency', labelBn: 'জরুরি সেবা' },
  { value: 'legal_aid', labelEn: 'Legal Aid', labelBn: 'আইনি সহায়তা' },
  { value: 'health', labelEn: 'Health & Welfare', labelBn: 'স্বাস্থ্য ও কল্যাণ' },
] as const;

function getHelplineCategoryIcon(category: string) {
  switch (category) {
    case 'labor_rights':
      return { icon: Scale, tone: 'admin-shimmer-badge bg-gradient-to-b from-[#38BDF8] to-[#0284C7] text-white dark:from-[#7DD3FC] dark:to-[#0EA5E9] dark:text-[#07080A] border border-white/20' };
    case 'wage_dispute':
      return { icon: Banknote, tone: 'admin-shimmer-badge bg-gradient-to-b from-[#10B981] to-[#047857] text-white dark:from-[#34D399] dark:to-[#059669] dark:text-[#07080A] border border-white/20' };
    case 'safety':
      return { icon: HardHat, tone: 'admin-shimmer-badge bg-gradient-to-b from-[#FBBF24] to-[#D97706] text-[#07080A] border border-white/25' };
    case 'emergency':
      return { icon: Siren, tone: 'admin-shimmer-badge bg-gradient-to-b from-[#FF3B57] to-[#D91632] text-white border border-white/20' };
    case 'legal_aid':
      return { icon: Gavel, tone: 'border-[var(--admin-border-strong)] bg-[var(--admin-surface-muted)] text-[var(--admin-text)]' };
    case 'health':
      return { icon: HeartPulse, tone: 'admin-shimmer-badge bg-gradient-to-b from-[#10B981] to-[#047857] text-white dark:from-[#34D399] dark:to-[#059669] dark:text-[#07080A] border border-white/20' };
    default:
      return { icon: PhoneCall, tone: 'border-[var(--admin-border-strong)] bg-[var(--admin-surface-muted)] text-[var(--admin-text)]' };
  }
}

export const AdminCommunicationPage: React.FC<{ mode?: CommMode }> = ({ mode = 'notifications' }) => {
  const { i18n } = useTranslation();
  const isBn = i18n.language === 'bn';
  const location = useLocation();
  const navigate = useNavigate();
  const { email: adminEmail, adminRole, can } = useAdminAuth();
  const canManageNotifications = can('manage_notifications');
  const canManageContent = can('manage_content');
  const meta = { adminEmail: adminEmail ?? '', adminRole: adminRole ?? '' };

  const [tab, setTab] = useState<CommMode>(mode);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [notifScopeFilter, setNotifScopeFilter] = useState<'all' | 'global' | 'targeted'>('all');
  const [notifTypeFilter, setNotifTypeFilter] = useState<string>('all');
  const [notifForm, setNotifForm] = useState({
    title: '',
    title_bn: '',
    message: '',
    message_bn: '',
    type: 'general' as AppNotification['type'],
  });
  const [targetScope, setTargetScope] = useState<NotificationTargetScope>('global');
  const [targetOptions, setTargetOptions] = useState<NotificationTargetOptions>({
    companies: [],
    grades: [],
    areas: [],
  });
  const [targetCompanyId, setTargetCompanyId] = useState('');
  const [targetGradeCode, setTargetGradeCode] = useState('');
  const [targetArea, setTargetArea] = useState('');
  const [targetUserQuery, setTargetUserQuery] = useState('');
  const [matchedUser, setMatchedUser] = useState<AdminUserSummary | null>(null);
  const [lookingUpUser, setLookingUpUser] = useState(false);
  const [userLookupMsg, setUserLookupMsg] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [confirmBroadcast, setConfirmBroadcast] = useState(false);

  const [contents, setContents] = useState<ContentItem[]>([]);
  const [contentForm, setContentForm] = useState<{
    id?: string;
    slug: string;
    content_type: ContentItemType;
    title_en: string;
    title_bn: string;
    body_en: string;
    body_bn: string;
    status: ContentItemStatus;
    version: number;
    published_at: string | null;
  }>({
    slug: '',
    content_type: 'notice',
    title_en: '',
    title_bn: '',
    body_en: '',
    body_bn: '',
    status: 'draft',
    version: 1,
    published_at: null,
  });

  const [helplines, setHelplines] = useState<Helpline[]>([]);
  const [helplineForm, setHelplineForm] = useState<{
    id?: string;
    title: string;
    title_bn: string;
    number: string;
    category: string;
  }>({ title: '', title_bn: '', number: '', category: 'labor_rights' });

  const [historyMode, setHistoryMode] = useState<
    | null
    | { kind: 'notifications' }
    | { kind: 'contents' }
    | { kind: 'content'; id: string; label: string }
    | { kind: 'helplines' }
    | { kind: 'helpline'; id: string; label: string }
  >(null);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);

  const [deleteTarget, setDeleteTarget] = useState<{
    kind: 'notification' | 'content' | 'helpline';
    id: string;
    label: string;
  } | null>(null);

  const contentFormRef = useRef<HTMLDivElement>(null);
  const helplineFormRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setTab(mode);
  }, [mode]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    if (tab === 'notifications') {
      const [res, optRes] = await Promise.all([
        fetchNotificationsAdmin({
          scope: notifScopeFilter,
          type: notifTypeFilter === 'all' ? undefined : notifTypeFilter,
        }),
        fetchNotificationTargetOptions(),
      ]);
      if (res.ok && res.data) setNotifications(res.data);
      else setErrorMsg(res.message ?? 'Failed to load notifications.');
      if (optRes.ok && optRes.data) setTargetOptions(optRes.data);
    } else if (tab === 'content') {
      const res = await fetchContentItems();
      if (res.ok && res.data) setContents(res.data);
      else setErrorMsg(res.message ?? 'Apply Migration 018 to enable Content CMS.');
    } else {
      const res = await fetchHelplinesAdmin();
      if (res.ok && res.data) setHelplines(res.data);
      else setErrorMsg(res.message ?? 'Failed to load helplines.');
    }
    setLoading(false);
  }, [tab, notifScopeFilter, notifTypeFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleLookupTargetUser = async () => {
    if (!targetUserQuery.trim()) return;
    setLookingUpUser(true);
    setUserLookupMsg(null);
    const res = await findUserForNotificationTarget(targetUserQuery);
    setLookingUpUser(false);
    if (res.ok && res.data) {
      setMatchedUser(res.data);
    } else if (res.ok) {
      setMatchedUser(null);
      setUserLookupMsg(isBn ? 'এই ইমেইল বা পাবলিক আইডিতে কোনো ব্যবহারকারী পাওয়া যায়নি।' : 'No user found for that email, Public ID, or UUID.');
    } else {
      setMatchedUser(null);
      setUserLookupMsg(res.message ?? 'Lookup failed.');
    }
  };

  const buildActiveTargetFilter = (): NotificationTargetFilter => {
    if (targetScope === 'user' && matchedUser) {
      return { user_label: matchedUser.public_id || matchedUser.email };
    }
    if (targetScope === 'company') {
      const matchedCompany = targetOptions.companies.find((c) => c.id === targetCompanyId);
      return {
        company_id: targetCompanyId || undefined,
        company_name: matchedCompany?.name || undefined,
      };
    }
    if (targetScope === 'grade') {
      return { grade_code: targetGradeCode.trim() };
    }
    if (targetScope === 'area') {
      return { area: targetArea.trim() };
    }
    return {};
  };

  const isTargetReady =
    targetScope === 'global' ||
    (targetScope === 'user' && Boolean(matchedUser)) ||
    (targetScope === 'company' && Boolean(targetCompanyId)) ||
    (targetScope === 'grade' && Boolean(targetGradeCode.trim())) ||
    (targetScope === 'area' && Boolean(targetArea.trim()));

  const handleBroadcastConfirm = async () => {
    setConfirmBroadcast(false);
    const targetFilter = buildActiveTargetFilter();
    setBusy(true);
    const res = await sendNotificationAdmin(
      {
        ...notifForm,
        is_global: targetScope !== 'user',
        target_user_id: targetScope === 'user' ? matchedUser?.id ?? null : null,
        target_scope: targetScope,
        target_filter: targetFilter,
      },
      meta
    );
    setBusy(false);
    if (res.ok) {
      toast.success(
        targetScope === 'global'
          ? isBn ? 'গ্লোবাল ঘোষণা প্রকাশিত হয়েছে' : 'Global notification published.'
          : isBn ? 'টার্গেটেড নোটিফিকেশন পাঠানো হয়েছে' : 'Targeted notification published.'
      );
      setNotifForm({ title: '', title_bn: '', message: '', message_bn: '', type: 'general' });
      setTargetUserQuery('');
      setMatchedUser(null);
      setTargetCompanyId('');
      setTargetGradeCode('');
      setTargetArea('');
      setShowPreview(false);
      void loadData();
    } else toast.error(res.message ?? 'Failed to publish notification.');
  };

  const resetContentForm = () =>
    setContentForm({
      slug: '',
      content_type: 'notice',
      title_en: '',
      title_bn: '',
      body_en: '',
      body_bn: '',
      status: 'draft',
      version: 1,
      published_at: null,
    });

  const handleSaveContent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contentForm.slug.trim() || !contentForm.title_en.trim()) return;
    setBusy(true);
    const nextVersion = contentForm.id ? contentForm.version + 1 : 1;
    const nextPublishedAt =
      contentForm.status === 'published'
        ? contentForm.published_at || new Date().toISOString()
        : contentForm.published_at;
    const res = await upsertContentItem(
      { ...contentForm, version: nextVersion, published_at: nextPublishedAt },
      meta
    );
    setBusy(false);
    if (res.ok) {
      toast.success(isBn ? 'কনটেন্ট সংরক্ষিত হয়েছে' : 'Content item saved.');
      resetContentForm();
      void loadData();
    } else toast.error(res.message ?? 'Failed to save content.');
  };

  const resetHelplineForm = () =>
    setHelplineForm({ title: '', title_bn: '', number: '', category: 'labor_rights' });

  const handleSaveHelpline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!helplineForm.title.trim() || !helplineForm.number.trim()) return;
    setBusy(true);
    const res = await upsertHelplineAdmin(helplineForm, meta);
    setBusy(false);
    if (res.ok) {
      toast.success(
        helplineForm.id
          ? isBn ? 'হেল্পলাইন আপডেট হয়েছে' : 'Helpline updated.'
          : isBn ? 'হেল্পলাইন যোগ হয়েছে' : 'Helpline added.'
      );
      resetHelplineForm();
      void loadData();
    } else toast.error(res.message ?? 'Failed to save helpline.');
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    const res =
      deleteTarget.kind === 'notification'
        ? await deleteNotificationAdmin(deleteTarget.id, meta)
        : deleteTarget.kind === 'content'
          ? await deleteContentItem(deleteTarget.id, meta)
          : await deleteHelplineAdmin(deleteTarget.id, meta);
    setBusy(false);
    setDeleteTarget(null);
    if (res.ok) {
      setHistoryRefreshKey((k) => k + 1);
      toast.success(isBn ? 'মুছে ফেলা হয়েছে' : 'Entry deleted.');
      void loadData();
    } else {
      toast.error(res.message ?? (isBn ? 'মুছে ফেলা ব্যর্থ হয়েছে।' : 'Failed to delete entry.'));
    }
  };

  const handleRestoreFromHistory = async (log: AdminAuditLog): Promise<boolean> => {
    if (!historyMode || historyMode.kind === 'notifications') return false;
    const isDeleted = log.action.toLowerCase().includes('deleted');
    const snapshot = (isDeleted ? log.previous_value : log.new_value) as Record<string, unknown> | null;
    if (!snapshot || typeof snapshot !== 'object') {
      toast.error(isBn ? 'এই ভার্সনে রিস্টোর করার মতো ডেটা নেই।' : 'This revision has no restorable snapshot.');
      return false;
    }
    const reason = `${isDeleted ? 'Recreated' : 'Restored'} from ${new Date(log.created_at).toLocaleString()}`;

    if (historyMode.kind === 'contents' || historyMode.kind === 'content') {
      const existing = !isDeleted && contents.some((item) => item.id === log.target_id);
      if (!snapshot.slug || !snapshot.title_en) {
        toast.error(isBn ? 'এই ভার্সনে সম্পূর্ণ কনটেন্ট স্ন্যাপশট নেই।' : 'Snapshot is missing slug or title_en.');
        return false;
      }
      setBusy(true);
      const res = await upsertContentItem(
        {
          id: existing ? log.target_id : undefined,
          slug: String(snapshot.slug),
          content_type: String(snapshot.content_type ?? 'notice') as ContentItemType,
          title_en: String(snapshot.title_en),
          title_bn: String(snapshot.title_bn ?? ''),
          body_en: String(snapshot.body_en ?? ''),
          body_bn: String(snapshot.body_bn ?? ''),
          status: String(snapshot.status ?? 'draft') as ContentItemStatus,
          version: Number(snapshot.version ?? 1),
          published_at: snapshot.published_at ? String(snapshot.published_at) : null,
        },
        { ...meta, actionOverride: 'content_restored', reason }
      );
      setBusy(false);
      if (res.ok) {
        setHistoryRefreshKey((k) => k + 1);
        toast.success(isBn ? 'কনটেন্ট রিস্টোর হয়েছে।' : 'Content item restored.');
        void loadData();
        return true;
      }
      toast.error(res.message ?? 'Failed to restore content item.');
      return false;
    }

    const existing = !isDeleted && helplines.some((item) => item.id === log.target_id);
    if (!snapshot.title || !snapshot.number) {
      toast.error(isBn ? 'এই ভার্সনে হেল্পলাইন নম্বর নেই।' : 'Snapshot is missing title or phone number.');
      return false;
    }
    setBusy(true);
    const res = await upsertHelplineAdmin(
      {
        id: existing ? log.target_id : undefined,
        title: String(snapshot.title),
        title_bn: String(snapshot.title_bn ?? ''),
        number: String(snapshot.number),
        category: String(snapshot.category ?? 'labor_rights'),
      },
      { ...meta, actionOverride: 'helpline_restored', reason }
    );
    setBusy(false);
    if (res.ok) {
      setHistoryRefreshKey((k) => k + 1);
      toast.success(isBn ? 'হেল্পলাইন রিস্টোর হয়েছে।' : 'Helpline restored.');
      void loadData();
      return true;
    }
    toast.error(res.message ?? 'Failed to restore helpline.');
    return false;
  };

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title={isBn ? 'নোটিফিকেশন ও কনটেন্ট ম্যানেজমেন্ট' : 'Communication & Content'}
        icon={
          tab === 'content' ? (
            <FileText className="h-4.5 w-4.5" />
          ) : tab === 'helplines' ? (
            <PhoneCall className="h-4.5 w-4.5" />
          ) : (
            <Bell className="h-4.5 w-4.5" />
          )
        }
        iconAccent={tab === 'helplines' ? 'green' : tab === 'content' ? 'blue' : 'red'}
        description={
          isBn
            ? 'ইংরেজি ও বাংলায় প্ল্যাটফর্ম ঘোষণা, নীতিমালা/FAQ CMS এবং সরকারি হেল্পলাইন পরিচালনা।'
            : 'Publish bilingual announcements, manage CMS documents, and maintain official worker helplines.'
        }
        actions={
          <button
            type="button"
            onClick={() => void loadData()}
            className="admin-secondary-btn inline-flex items-center gap-1.5 px-3 py-1.5"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{isBn ? 'রিফ্রেশ' : 'Refresh'}</span>
          </button>
        }
      />

      {errorMsg && <AdminErrorBanner variant="warning" title={isBn ? 'বিজ্ঞপ্তি' : 'Notice'} message={errorMsg} />}

      <AdminTabs
        items={[
          ...(canManageNotifications
            ? [{ key: 'notifications', label: isBn ? 'নোটিফিকেশন ও ঘোষণা' : 'Notifications', count: tab === 'notifications' ? notifications.length : undefined, icon: <Bell className="h-3.5 w-3.5" /> }]
            : []),
          ...(canManageContent
            ? [
                { key: 'content', label: isBn ? 'কনটেন্ট CMS' : 'Content & FAQ', count: tab === 'content' ? contents.length : undefined, icon: <FileText className="h-3.5 w-3.5" /> },
                { key: 'helplines', label: isBn ? 'হেল্পলাইন' : 'Helplines', count: tab === 'helplines' ? helplines.length : undefined, icon: <HelpCircle className="h-3.5 w-3.5" /> },
              ]
            : []),
        ]}
        activeKey={tab}
        onChange={(k) => {
          const nextTab = k as CommMode;
          const targetPath = COMM_TAB_ROUTES[nextTab];
          if (targetPath !== location.pathname) {
            navigate(targetPath);
          } else {
            setTab(nextTab);
          }
        }}
      />

      {loading ? (
        <AdminCard><AdminLoadingRows rows={5} /></AdminCard>
      ) : tab === 'notifications' ? (
        <div className="space-y-4">
          <AdminCard
            title={isBn ? 'নতুন ঘোষণা বা টার্গেটেড নোটিফিকেশন' : 'Create Global or Targeted Notification'}
            icon={<Megaphone className="h-3.5 w-3.5" />}
            iconAccent="red"
          >
            <div className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <ModernSelect
                  variant="admin"
                  ariaLabel={isBn ? 'প্রাপকের ধরন' : 'Target audience'}
                  value={targetScope}
                  onChange={(val) => {
                    setTargetScope(val as NotificationTargetScope);
                    setUserLookupMsg(null);
                  }}
                  options={[
                    { value: 'global', label: isBn ? 'সকল ব্যবহারকারী (Global)' : 'All Users (Global)' },
                    { value: 'user', label: isBn ? 'নির্দিষ্ট ব্যবহারকারী (ID / ইমেইল)' : 'Specific User (ID / Email)' },
                    { value: 'company', label: isBn ? 'নির্দিষ্ট কারখানা / কোম্পানি' : 'Factory / Company' },
                    { value: 'grade', label: isBn ? 'নির্দিষ্ট মজুরি গ্রেড' : 'Wage Grade' },
                    { value: 'area', label: isBn ? 'নির্দিষ্ট এলাকা / শাখা' : 'Area / Branch' },
                  ]}
                  menuMinWidth={220}
                />

                {targetScope === 'user' && (
                  <div className="flex gap-2">
                    <input
                      className="admin-input flex-1 min-w-0"
                      placeholder={isBn ? 'পাবলিক আইডি, ইমেইল বা UUID...' : 'Public ID, email, or UUID...'}
                      value={targetUserQuery}
                      onChange={(e) => {
                        setTargetUserQuery(e.target.value);
                        setMatchedUser(null);
                      }}
                    />
                    <button
                      type="button"
                      disabled={lookingUpUser || !targetUserQuery.trim()}
                      onClick={() => void handleLookupTargetUser()}
                      className="admin-secondary-btn px-3 shrink-0"
                    >
                      {lookingUpUser ? (isBn ? 'খুঁজছি...' : 'Finding...') : (isBn ? 'খুঁজুন' : 'Find')}
                    </button>
                  </div>
                )}

                {targetScope === 'company' && (
                  <ModernSelect
                    variant="admin"
                    ariaLabel={isBn ? 'কারখানা নির্বাচন' : 'Select factory'}
                    value={targetCompanyId}
                    onChange={(val) => setTargetCompanyId(val)}
                    options={[
                      { value: '', label: isBn ? 'কারখানা নির্বাচন করুন...' : 'Select a factory...' },
                      ...targetOptions.companies.map((c) => ({ value: c.id, label: c.name })),
                    ]}
                    menuMinWidth={220}
                  />
                )}

                {targetScope === 'grade' && (
                  <ModernSelect
                    variant="admin"
                    ariaLabel={isBn ? 'গ্রেড নির্বাচন' : 'Select wage grade'}
                    value={targetGradeCode}
                    onChange={(val) => setTargetGradeCode(val)}
                    options={[
                      { value: '', label: isBn ? 'মজুরি গ্রেড নির্বাচন করুন...' : 'Select wage grade...' },
                      ...targetOptions.grades.map((g) => ({
                        value: g.grade_code,
                        label: `${g.grade_name} (${g.grade_code})`,
                      })),
                    ]}
                    menuMinWidth={220}
                  />
                )}

                {targetScope === 'area' && (
                  <input
                    list="bh-area-suggestions"
                    className="admin-input"
                    placeholder={isBn ? 'যেমন: Gazipur, Ashulia, Narayanganj...' : 'e.g. Gazipur, Ashulia, Narayanganj...'}
                    value={targetArea}
                    onChange={(e) => setTargetArea(e.target.value)}
                  />
                )}
              </div>

              {targetScope === 'area' && targetOptions.areas.length > 0 && (
                <datalist id="bh-area-suggestions">
                  {targetOptions.areas.map((a) => (
                    <option key={a} value={a} />
                  ))}
                </datalist>
              )}

              {targetScope === 'user' && matchedUser && (
                <p className="text-xs font-medium text-[var(--admin-success)]">
                  {isBn ? 'পাওয়া গেছে:' : 'Matched:'} {matchedUser.full_name || matchedUser.email}
                  {matchedUser.public_id ? ` · ID ${matchedUser.public_id}` : ''} · {matchedUser.email}
                </p>
              )}
              {targetScope === 'user' && userLookupMsg && (
                <p className="text-xs font-medium text-[var(--admin-warning)]">{userLookupMsg}</p>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <input className="admin-input" placeholder="Title (English)" value={notifForm.title} onChange={(e) => setNotifForm((p) => ({ ...p, title: e.target.value }))} />
                <input className="admin-input" placeholder="শিরোনাম (বাংলা)" value={notifForm.title_bn} onChange={(e) => setNotifForm((p) => ({ ...p, title_bn: e.target.value }))} />
                <textarea rows={2} className="admin-input resize-none" placeholder="Message (English)" value={notifForm.message} onChange={(e) => setNotifForm((p) => ({ ...p, message: e.target.value }))} />
                <textarea rows={2} className="admin-input resize-none" placeholder="বার্তা (বাংলা)" value={notifForm.message_bn} onChange={(e) => setNotifForm((p) => ({ ...p, message_bn: e.target.value }))} />
                <ModernSelect
                  variant="admin"
                  ariaLabel={isBn ? 'ঘোষণার ধরন' : 'Notification type'}
                  value={notifForm.type}
                  onChange={(val) => setNotifForm((p) => ({ ...p, type: val as AppNotification['type'] }))}
                  options={[
                    { value: 'general', label: 'General Announcement' },
                    { value: 'holiday', label: 'Holiday / Maintenance' },
                    { value: 'salary', label: 'Salary Update' },
                    { value: 'ot', label: 'Overtime Update' },
                    { value: 'attendance', label: 'Attendance Notice' },
                  ]}
                  menuMinWidth={210}
                />
                <div className="flex items-center gap-2 justify-end">
                  <button
                    type="button"
                    onClick={() => setShowPreview((v) => !v)}
                    className="admin-secondary-btn inline-flex items-center gap-1.5 px-3.5 py-2"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>{isBn ? 'প্রিভিউ' : 'Preview'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy || !notifForm.title.trim() || !notifForm.message.trim() || !isTargetReady}
                    onClick={() => setConfirmBroadcast(true)}
                    className="admin-primary-btn inline-flex items-center gap-1.5 px-3.5 py-2"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>
                      {targetScope === 'global'
                        ? isBn ? 'সবাইকে পাঠান' : 'Publish to All'
                        : isBn ? 'টার্গেটে পাঠান' : 'Send Targeted'}
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {showPreview && (notifForm.title || notifForm.title_bn) && (
              <div className="mt-4 rounded-[var(--admin-radius-control)] border border-[var(--admin-border-strong)] bg-[var(--admin-bg-secondary)] p-3.5 space-y-1">
                <p className="text-xs font-medium text-[var(--admin-red-bright)]">
                  {isBn ? 'প্রিভিউ' : 'Preview'} · {notifForm.type} · {formatNotificationTargetLabel(targetScope, buildActiveTargetFilter(), isBn)}
                </p>
                <p className="text-[13px] font-semibold text-[var(--admin-text)]">{isBn && notifForm.title_bn ? notifForm.title_bn : notifForm.title}</p>
                <p className="text-xs text-[var(--admin-text-secondary)]">{isBn && notifForm.message_bn ? notifForm.message_bn : notifForm.message}</p>
              </div>
            )}
          </AdminCard>

          <AdminCard
            title={`${isBn ? 'নোটিফিকেশন ইতিহাস' : 'Notification History'} (${notifications.length})`}
            icon={<Bell className="h-3.5 w-3.5" />}
            iconAccent="amber"
            right={
              <button
                type="button"
                onClick={() => setHistoryMode({ kind: 'notifications' })}
                className="admin-secondary-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs"
              >
                <History className="h-3.5 w-3.5" />
                <span>{isBn ? 'অডিট লগ' : 'Audit Log'}</span>
              </button>
            }
          >
            <div className="mb-3.5 grid grid-cols-2 gap-2.5 max-w-md">
              <ModernSelect
                variant="admin"
                ariaLabel={isBn ? 'স্কোপ ফিল্টার' : 'Filter by scope'}
                value={notifScopeFilter}
                onChange={(val) => setNotifScopeFilter(val as 'all' | 'global' | 'targeted')}
                options={[
                  { value: 'all', label: isBn ? 'সব (গ্লোবাল ও নির্দিষ্ট)' : 'All Scopes' },
                  { value: 'global', label: isBn ? 'গ্লোবাল ঘোষণা' : 'Global Only' },
                  { value: 'targeted', label: isBn ? 'নির্দিষ্ট ব্যবহারকারী' : 'Targeted Only' },
                ]}
                menuMinWidth={170}
              />
              <ModernSelect
                variant="admin"
                ariaLabel={isBn ? 'ধরন ফিল্টার' : 'Filter by type'}
                value={notifTypeFilter}
                onChange={(val) => setNotifTypeFilter(val)}
                options={[
                  { value: 'all', label: isBn ? 'সব ধরন' : 'All Types' },
                  { value: 'general', label: 'General' },
                  { value: 'holiday', label: 'Holiday' },
                  { value: 'salary', label: 'Salary' },
                  { value: 'ot', label: 'Overtime' },
                  { value: 'attendance', label: 'Attendance' },
                ]}
                menuMinWidth={150}
              />
            </div>
            {notifications.length === 0 ? (
              <AdminEmptyState
                icon={<Bell className="h-4 w-4" />}
                title={isBn ? 'কোনো ঘোষণা নেই' : 'No notifications found'}
                description={isBn ? 'উপর থেকে নতুন ঘোষণা পাঠান অথবা ফিল্টার পরিবর্তন করুন।' : 'Send an announcement above or adjust your filters.'}
              />
            ) : (
              <div className="divide-y divide-[var(--admin-border)]">
                {notifications.map((n) => (
                  <div key={n.id} className="py-3 flex items-start justify-between gap-4">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-[13px] font-medium text-[var(--admin-text)]">
                          {isBn && n.title_bn ? n.title_bn : n.title}
                          {isBn && n.title_bn && n.title ? ` · ${n.title}` : !isBn && n.title_bn ? ` · ${n.title_bn}` : ''}
                        </p>
                        <span
                          className={`inline-flex items-center rounded-badge px-1.5 py-0.5 text-[10px] font-semibold ${
                            (n.target_scope ?? (n.is_global ? 'global' : 'user')) === 'global'
                              ? 'admin-shimmer-badge bg-gradient-to-b from-[#10B981] to-[#047857] text-white dark:from-[#34D399] dark:to-[#059669] dark:text-[#07080A] border border-white/20'
                              : 'admin-shimmer-badge bg-gradient-to-b from-[#38BDF8] to-[#0284C7] text-white dark:from-[#7DD3FC] dark:to-[#0EA5E9] dark:text-[#07080A] border border-white/20'
                          }`}
                        >
                          {formatNotificationTargetLabel(
                            n.target_scope ?? (n.is_global ? 'global' : 'user'),
                            n.target_filter,
                            isBn
                          )}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--admin-text-secondary)]">{isBn && n.message_bn ? n.message_bn : n.message}</p>
                      <p className="text-[11px] text-[var(--admin-text-secondary)] tabular-nums">{n.type} · {new Date(n.created_at).toLocaleString()}</p>
                    </div>
                    <button
                      type="button"
                      aria-label={isBn ? 'ঘোষণা মুছুন' : 'Delete notification'}
                      onClick={() => setDeleteTarget({ kind: 'notification', id: n.id, label: n.title })}
                      className="rounded-[var(--admin-radius-control)] p-1.5 text-[var(--admin-error)] admin-press hover:bg-[#E11D38] dark:hover:bg-[#FF2E4C] hover:text-white transition-colors shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </AdminCard>
        </div>
      ) : tab === 'content' ? (
        <div className="space-y-4">
          <div ref={contentFormRef}>
          <AdminCard
            title={contentForm.id ? (isBn ? 'কনটেন্ট সম্পাদনা' : 'Edit Content Item') : (isBn ? 'নতুন কনটেন্ট যোগ করুন' : 'Create Content Item')}
            icon={contentForm.id ? <Pencil className="h-3.5 w-3.5" /> : <FilePlus2 className="h-3.5 w-3.5" />}
            iconAccent="red"
          >
            <form onSubmit={handleSaveContent} className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input className="admin-input font-mono" placeholder="slug (e.g. privacy-policy)" value={contentForm.slug} onChange={(e) => setContentForm((p) => ({ ...p, slug: e.target.value }))} />
              <div className="md:col-span-2 grid grid-cols-2 gap-3">
                <ModernSelect
                  variant="admin"
                  ariaLabel={isBn ? 'কনটেন্ট ধরন' : 'Content type'}
                  value={contentForm.content_type}
                  onChange={(val) => setContentForm((p) => ({ ...p, content_type: val as ContentItemType }))}
                  options={[
                    { value: 'notice', label: 'Notice' },
                    { value: 'policy', label: 'Privacy Policy' },
                    { value: 'terms', label: 'Terms' },
                    { value: 'faq', label: 'FAQ' },
                    { value: 'help', label: 'Help' },
                    { value: 'info_hub', label: 'Info Hub' },
                    { value: 'guide', label: 'Guide' },
                  ]}
                  menuMinWidth={190}
                />
                <ModernSelect
                  variant="admin"
                  ariaLabel={isBn ? 'স্ট্যাটাস' : 'Status'}
                  value={contentForm.status}
                  onChange={(val) => setContentForm((p) => ({ ...p, status: val as ContentItemStatus }))}
                  options={[
                    { value: 'draft', label: 'Draft' },
                    { value: 'published', label: 'Published' },
                    { value: 'archived', label: 'Archived' },
                  ]}
                  menuMinWidth={170}
                />
              </div>
              <input className="admin-input md:col-span-2" placeholder="Title (EN)" value={contentForm.title_en} onChange={(e) => setContentForm((p) => ({ ...p, title_en: e.target.value }))} />
              <input className="admin-input" placeholder="শিরোনাম (বাংলা)" value={contentForm.title_bn} onChange={(e) => setContentForm((p) => ({ ...p, title_bn: e.target.value }))} />
              <textarea rows={3} className="admin-input md:col-span-3 resize-y" placeholder="Body content (English)" value={contentForm.body_en} onChange={(e) => setContentForm((p) => ({ ...p, body_en: e.target.value }))} />
              <textarea rows={3} className="admin-input md:col-span-3 resize-y" placeholder="মূল কনটেন্ট (বাংলা)" value={contentForm.body_bn} onChange={(e) => setContentForm((p) => ({ ...p, body_bn: e.target.value }))} />
              <div className="md:col-span-3 flex justify-end gap-2">
                {contentForm.id && (
                  <button type="button" onClick={resetContentForm} className="admin-secondary-btn px-3.5 py-2">
                    {isBn ? 'বাতিল' : 'Cancel'}
                  </button>
                )}
                <button type="submit" disabled={busy || !contentForm.slug.trim() || !contentForm.title_en.trim()} className="admin-primary-btn inline-flex items-center gap-1.5 px-3.5 py-2">
                  <Plus className="h-3.5 w-3.5" />
                  <span>{contentForm.id ? (isBn ? 'আপডেট করুন' : 'Update Item') : (isBn ? 'সংরক্ষণ করুন' : 'Save Content')}</span>
                </button>
              </div>
            </form>
          </AdminCard>
          </div>

          <AdminCard
            title={`${isBn ? 'CMS তালিকা' : 'CMS Items'} (${contents.length})`}
            icon={<FileText className="h-3.5 w-3.5" />}
            iconAccent="blue"
            right={
              <button
                type="button"
                onClick={() => setHistoryMode({ kind: 'contents' })}
                className="admin-secondary-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs"
              >
                <History className="h-3.5 w-3.5" />
                <span>{isBn ? 'হিস্ট্রি' : 'History'}</span>
              </button>
            }
          >
            {contents.length === 0 ? (
              <AdminEmptyState icon={<FileText className="h-4 w-4" />} title={isBn ? 'কোনো CMS এন্ট্রি নেই' : 'No CMS entries yet'} description={isBn ? 'উপর থেকে নীতিমালা, FAQ বা সহায়তা কনটেন্ট তৈরি করুন।' : 'Create Privacy Policy, FAQ, Help, or bilingual announcement entries above.'} />
            ) : (
              <div className="divide-y divide-[var(--admin-border)]">
                {contents.map((item) => (
                  <div key={item.id} className="py-3 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-[var(--admin-text)] truncate">{item.title_en}{item.title_bn ? ` · ${item.title_bn}` : ''}</p>
                      <p className="text-xs text-[var(--admin-text-muted)] tabular-nums">
                        /{item.slug} · {item.content_type} ·{' '}
                        <span className={item.status === 'published' ? 'text-[var(--admin-success)]' : item.status === 'draft' ? 'text-[var(--admin-warning)]' : 'text-[var(--admin-text-muted)]'}>
                          {item.status}
                        </span>{' '}
                        · v{item.version}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setContentForm({
                            id: item.id,
                            slug: item.slug,
                            content_type: item.content_type,
                            title_en: item.title_en,
                            title_bn: item.title_bn,
                            body_en: item.body_en,
                            body_bn: item.body_bn,
                            status: item.status,
                            version: item.version,
                            published_at: item.published_at ?? null,
                          });
                          contentFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }}
                        className="admin-secondary-btn inline-flex items-center gap-1 px-2.5 py-1"
                      >
                        <Pencil className="h-3 w-3" />
                        <span>{isBn ? 'সম্পাদনা' : 'Edit'}</span>
                      </button>
                      <button
                        type="button"
                        aria-label={isBn ? 'হিস্ট্রি' : 'Content history'}
                        title={isBn ? 'পরিবর্তনের ইতিহাস' : 'Revision history'}
                        onClick={() => setHistoryMode({ kind: 'content', id: item.id, label: item.title_en })}
                        className="rounded-[var(--admin-radius-control)] p-1.5 text-[var(--admin-text-secondary)] admin-press hover:bg-[#0369A1] dark:hover:bg-[#38BDF8] hover:text-white dark:hover:text-[#07080A] transition-colors"
                      >
                        <History className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={isBn ? 'কনটেন্ট মুছুন' : 'Delete content'}
                        onClick={() => setDeleteTarget({ kind: 'content', id: item.id, label: item.title_en })}
                        className="rounded-[var(--admin-radius-control)] p-1.5 text-[var(--admin-error)] admin-press hover:bg-[#E11D38] dark:hover:bg-[#FF2E4C] hover:text-white transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </AdminCard>
        </div>
      ) : (
        <div className="space-y-4">
          <div ref={helplineFormRef}>
          <AdminCard
            title={helplineForm.id ? (isBn ? 'হেল্পলাইন সম্পাদনা' : 'Edit Official Helpline') : (isBn ? 'নতুন হেল্পলাইন যোগ করুন' : 'Add Official Helpline')}
            icon={helplineForm.id ? <Pencil className="h-3.5 w-3.5" /> : <PhoneCall className="h-3.5 w-3.5" />}
            iconAccent="green"
          >
            <form onSubmit={handleSaveHelpline} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <input className="admin-input" placeholder="Title (EN)" value={helplineForm.title} onChange={(e) => setHelplineForm((p) => ({ ...p, title: e.target.value }))} />
              <input className="admin-input" placeholder="নাম (বাংলা)" value={helplineForm.title_bn} onChange={(e) => setHelplineForm((p) => ({ ...p, title_bn: e.target.value }))} />
              <input className="admin-input font-mono" placeholder="Phone number" value={helplineForm.number} onChange={(e) => setHelplineForm((p) => ({ ...p, number: e.target.value }))} />
              <ModernSelect
                variant="admin"
                ariaLabel={isBn ? 'হেল্পলাইন বিভাগ' : 'Helpline category'}
                value={helplineForm.category}
                onChange={(val) => setHelplineForm((p) => ({ ...p, category: val }))}
                options={HELPLINE_CATEGORIES.map((c) => ({
                  value: c.value,
                  label: isBn ? c.labelBn : c.labelEn,
                }))}
                menuMinWidth={190}
              />
              <div className="flex gap-2">
                {helplineForm.id && (
                  <button type="button" onClick={resetHelplineForm} className="admin-secondary-btn px-3 py-2">
                    {isBn ? 'বাতিল' : 'Cancel'}
                  </button>
                )}
                <button type="submit" disabled={busy || !helplineForm.title.trim() || !helplineForm.number.trim()} className="admin-primary-btn flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2">
                  <Plus className="h-3.5 w-3.5" />
                  <span>{helplineForm.id ? (isBn ? 'আপডেট' : 'Update') : (isBn ? 'যোগ' : 'Add')}</span>
                </button>
              </div>
            </form>
          </AdminCard>
          </div>
          <AdminCard
            title={`${isBn ? 'হেল্পলাইন তালিকা' : 'Helplines'} (${helplines.length})`}
            icon={<HelpCircle className="h-3.5 w-3.5" />}
            iconAccent="blue"
            right={
              <button
                type="button"
                onClick={() => setHistoryMode({ kind: 'helplines' })}
                className="admin-secondary-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs"
              >
                <History className="h-3.5 w-3.5" />
                <span>{isBn ? 'হিস্ট্রি' : 'History'}</span>
              </button>
            }
          >
            {helplines.length === 0 ? (
              <AdminEmptyState icon={<HelpCircle className="h-4 w-4" />} title={isBn ? 'কোনো হেল্পলাইন নেই' : 'No helplines in database'} description={isBn ? 'উপর থেকে যাচাইকৃত সরকারি হেল্পলাইন যোগ করুন।' : 'Add verified Bangladesh worker helplines above.'} />
            ) : (
              <div className="divide-y divide-[var(--admin-border)]">
                {helplines.map((h) => {
                  const catMeta = getHelplineCategoryIcon(h.category);
                  const CatIcon = catMeta.icon;
                  return (
                  <div key={h.id} className="py-3 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--admin-radius-control)] border ${catMeta.tone}`}
                        aria-hidden="true"
                      >
                        <CatIcon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[13px] font-medium text-[var(--admin-text)] truncate">
                          {isBn && h.title_bn ? h.title_bn : h.title}
                          {isBn && h.title_bn && h.title ? ` · ${h.title}` : !isBn && h.title_bn ? ` · ${h.title_bn}` : ''}
                        </p>
                        <p className="text-xs text-[var(--admin-text-secondary)] tabular-nums">{h.number} · {h.category}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setHelplineForm({
                            id: h.id,
                            title: h.title,
                            title_bn: (h as Helpline & { title_bn?: string }).title_bn ?? '',
                            number: h.number,
                            category: h.category,
                          });
                          helplineFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }}
                        className="admin-secondary-btn inline-flex items-center gap-1 px-2.5 py-1"
                      >
                        <Pencil className="h-3 w-3" />
                        <span>{isBn ? 'সম্পাদনা' : 'Edit'}</span>
                      </button>
                      <button
                        type="button"
                        aria-label={isBn ? 'হিস্ট্রি' : 'Helpline history'}
                        title={isBn ? 'পরিবর্তনের ইতিহাস' : 'Revision history'}
                        onClick={() => setHistoryMode({ kind: 'helpline', id: h.id, label: h.title })}
                        className="rounded-[var(--admin-radius-control)] p-1.5 text-[var(--admin-text-secondary)] admin-press hover:bg-[#0369A1] dark:hover:bg-[#38BDF8] hover:text-white dark:hover:text-[#07080A] transition-colors"
                      >
                        <History className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={isBn ? 'হেল্পলাইন মুছুন' : 'Delete helpline'}
                        onClick={() => setDeleteTarget({ kind: 'helpline', id: h.id, label: h.title })}
                        className="rounded-[var(--admin-radius-control)] p-1.5 text-[var(--admin-error)] admin-press hover:bg-[#E11D38] dark:hover:bg-[#FF2E4C] hover:text-white transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  );
                })}
              </div>
            )}
          </AdminCard>
        </div>
      )}

      <AdminConfirmDialog
        open={confirmBroadcast}
        title={
          targetScope === 'global'
            ? isBn ? 'সবাইকে ঘোষণা পাঠাবেন?' : 'Publish Global Notification?'
            : isBn ? 'টার্গেটেড ঘোষণা পাঠাবেন?' : 'Publish Targeted Notification?'
        }
        description={
          targetScope === 'global'
            ? isBn
              ? 'এই ঘোষণাটি সকল ব্যবহারকারীর ইন-অ্যাপ নোটিফিকেশন তালিকায় প্রকাশিত হবে।'
              : 'This saves a global announcement record readable by all authenticated users.'
            : isBn
              ? `প্রাপক: ${formatNotificationTargetLabel(targetScope, buildActiveTargetFilter(), true)}। শুধুমাত্র মিল থাকা ব্যবহারকারীরাই এই বার্তা দেখবেন।`
              : `Audience: ${formatNotificationTargetLabel(targetScope, buildActiveTargetFilter(), false)}. Only matching users will see this notice.`
        }
        confirmLabel={isBn ? 'প্রকাশ করুন' : 'Publish Now'}
        cancelLabel={isBn ? 'বাতিল' : 'Cancel'}
        danger={false}
        busy={busy}
        onConfirm={() => void handleBroadcastConfirm()}
        onCancel={() => setConfirmBroadcast(false)}
      />

      <AdminConfirmDialog
        open={Boolean(deleteTarget)}
        title={isBn ? 'মুছে ফেলার নিশ্চিতকরণ' : 'Confirm Deletion'}
        description={
          isBn
            ? `"${deleteTarget?.label}" স্থায়ীভাবে মুছে ফেলতে চান?`
            : `Permanently delete "${deleteTarget?.label}"? This action is recorded in the audit log.`
        }
        confirmLabel={isBn ? 'মুছুন' : 'Delete'}
        cancelLabel={isBn ? 'বাতিল' : 'Cancel'}
        busy={busy}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />

      <AdminHistoryDrawer
        open={Boolean(historyMode)}
        onClose={() => setHistoryMode(null)}
        title={
          historyMode?.kind === 'notifications'
            ? isBn ? 'নোটিফিকেশন অডিট লগ' : 'Notification Audit History'
            : historyMode?.kind === 'content' || historyMode?.kind === 'helpline'
              ? `${historyMode.label} — ${isBn ? 'হিস্ট্রি' : 'History'}`
              : historyMode?.kind === 'contents'
                ? isBn ? 'সব কনটেন্ট CMS ইতিহাস' : 'Content CMS Revision History'
                : isBn ? 'সব হেল্পলাইন ইতিহাস' : 'Helplines Revision History'
        }
        targetTable={
          historyMode?.kind === 'notifications'
            ? 'public.notifications'
            : historyMode?.kind === 'contents' || historyMode?.kind === 'content'
              ? 'public.content_items'
              : 'public.helplines'
        }
        targetId={historyMode && 'id' in historyMode ? historyMode.id : undefined}
        canRestore={historyMode?.kind !== 'notifications' && canManageContent}
        refreshKey={historyRefreshKey}
        onRestoreSnapshot={
          historyMode?.kind === 'notifications' ? undefined : handleRestoreFromHistory
        }
      />
    </div>
  );
};
