import React, { useCallback, useEffect, useState } from 'react';
import { Bell, Eye, FileText, HelpCircle, Plus, RefreshCw, Send, Trash2 } from 'lucide-react';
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
import {
  deleteContentItem,
  deleteHelplineAdmin,
  deleteNotificationAdmin,
  fetchContentItems,
  fetchHelplinesAdmin,
  fetchNotificationsAdmin,
  sendNotificationAdmin,
  upsertContentItem,
  upsertHelplineAdmin,
} from '../../services/adminService';
import type { ContentItem, ContentItemStatus, ContentItemType } from '../../types/admin';
import type { AppNotification, Helpline } from '../../types/rmg';

type CommMode = 'notifications' | 'content' | 'helplines';

export const AdminCommunicationPage: React.FC<{ mode?: CommMode }> = ({ mode = 'notifications' }) => {
  const { i18n } = useTranslation();
  const isBn = i18n.language === 'bn';
  const { email: adminEmail, adminRole } = useAdminAuth();
  const meta = { adminEmail: adminEmail ?? '', adminRole: adminRole ?? '' };

  const [tab, setTab] = useState<CommMode>(mode);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [notifForm, setNotifForm] = useState({
    title: '',
    title_bn: '',
    message: '',
    message_bn: '',
    type: 'general' as AppNotification['type'],
  });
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
  }>({
    slug: '',
    content_type: 'notice',
    title_en: '',
    title_bn: '',
    body_en: '',
    body_bn: '',
    status: 'draft',
    version: 1,
  });

  const [helplines, setHelplines] = useState<Helpline[]>([]);
  const [helplineForm, setHelplineForm] = useState({ title: '', title_bn: '', number: '', category: 'labor_rights' });

  useEffect(() => {
    setTab(mode);
  }, [mode]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    if (tab === 'notifications') {
      const res = await fetchNotificationsAdmin();
      if (res.ok && res.data) setNotifications(res.data);
      else setErrorMsg(res.message ?? 'Failed to load notifications.');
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
  }, [tab]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleBroadcastConfirm = async () => {
    setConfirmBroadcast(false);
    const res = await sendNotificationAdmin({ ...notifForm, is_global: true }, meta);
    if (res.ok) {
      toast.success(isBn ? 'গ্লোবাল ঘোষণা প্রকাশিত হয়েছে' : 'Global notification published.');
      setNotifForm({ title: '', title_bn: '', message: '', message_bn: '', type: 'general' });
      setShowPreview(false);
      void loadData();
    } else toast.error(res.message ?? 'Failed to publish notification.');
  };

  const handleSaveContent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contentForm.slug.trim() || !contentForm.title_en.trim()) return;
    const res = await upsertContentItem({ ...contentForm, published_at: null }, meta);
    if (res.ok) {
      toast.success(isBn ? 'কনটেন্ট সংরক্ষিত হয়েছে' : 'Content item saved.');
      setContentForm({
        slug: '',
        content_type: 'notice',
        title_en: '',
        title_bn: '',
        body_en: '',
        body_bn: '',
        status: 'draft',
        version: 1,
      });
      void loadData();
    } else toast.error(res.message ?? 'Failed to save content.');
  };

  const handleSaveHelpline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!helplineForm.title.trim() || !helplineForm.number.trim()) return;
    const res = await upsertHelplineAdmin(helplineForm, meta);
    if (res.ok) {
      toast.success(isBn ? 'হেল্পলাইন সংরক্ষিত হয়েছে' : 'Helpline added.');
      setHelplineForm({ title: '', title_bn: '', number: '', category: 'labor_rights' });
      void loadData();
    } else toast.error(res.message ?? 'Failed to add helpline.');
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title={isBn ? 'নোটিফিকেশন ও কনটেন্ট ম্যানেজমেন্ট' : 'Communication & Content'}
        description={
          isBn
            ? 'ইংরেজি ও বাংলায় প্ল্যাটফর্ম ঘোষণা, নীতিমালা/FAQ CMS এবং সরকারি হেল্পলাইন পরিচালনা।'
            : 'Publish bilingual announcements, manage CMS documents, and maintain official worker helplines.'
        }
        actions={
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex items-center gap-2 rounded-xl border border-[#2C313B] bg-[#15181D] px-4 py-2 text-sm font-semibold text-white hover:border-[#FF303B]/50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>{isBn ? 'রিফ্রেশ' : 'Refresh'}</span>
          </button>
        }
      />

      {errorMsg && <AdminErrorBanner variant="warning" title={isBn ? 'বিজ্ঞপ্তি' : 'Notice'} message={errorMsg} />}

      <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-[#101216] border border-[#242830] w-fit">
        {([
          { id: 'notifications', label: isBn ? 'নোটিফিকেশন ও ঘোষণা' : 'Notifications' },
          { id: 'content', label: isBn ? 'কনটেন্ট CMS' : 'Content & FAQ' },
          { id: 'helplines', label: isBn ? 'হেল্পলাইন' : 'Helplines' },
        ] as const).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === item.id ? 'bg-[#FF303B] text-white' : 'text-[#A7ADB7] hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {loading ? (
        <AdminCard><AdminLoadingRows rows={5} /></AdminCard>
      ) : tab === 'notifications' ? (
        <div className="space-y-5">
          <AdminCard title={isBn ? 'নতুন গ্লোবাল ঘোষণা তৈরি করুন' : 'Create Global Announcement'}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <input className="admin-input" placeholder="Title (English)" value={notifForm.title} onChange={(e) => setNotifForm((p) => ({ ...p, title: e.target.value }))} />
              <input className="admin-input" placeholder="শিরোনাম (বাংলা)" value={notifForm.title_bn} onChange={(e) => setNotifForm((p) => ({ ...p, title_bn: e.target.value }))} />
              <textarea rows={2} className="admin-input resize-none" placeholder="Message (English)" value={notifForm.message} onChange={(e) => setNotifForm((p) => ({ ...p, message: e.target.value }))} />
              <textarea rows={2} className="admin-input resize-none" placeholder="বার্তা (বাংলা)" value={notifForm.message_bn} onChange={(e) => setNotifForm((p) => ({ ...p, message_bn: e.target.value }))} />
              <select className="admin-input" value={notifForm.type} onChange={(e) => setNotifForm((p) => ({ ...p, type: e.target.value as AppNotification['type'] }))}>
                <option value="general">General Announcement</option>
                <option value="holiday">Holiday / Maintenance</option>
                <option value="salary">Salary Update</option>
                <option value="ot">Overtime Update</option>
                <option value="attendance">Attendance Notice</option>
              </select>
              <div className="flex items-center gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setShowPreview((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#2C313B] bg-[#101216] px-4 py-2 text-xs font-semibold text-white"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>{isBn ? 'প্রিভিউ' : 'Preview'}</span>
                </button>
                <button
                  type="button"
                  disabled={!notifForm.title.trim() || !notifForm.message.trim()}
                  onClick={() => setConfirmBroadcast(true)}
                  className="admin-primary-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{isBn ? 'সবাইকে পাঠান' : 'Publish to All'}</span>
                </button>
              </div>
            </div>

            {showPreview && (notifForm.title || notifForm.title_bn) && (
              <div className="mt-4 rounded-xl border border-[#FF303B]/35 bg-[#101216] p-4 space-y-1">
                <p className="text-[11px] font-semibold text-[#FF303B]">Preview · {notifForm.type}</p>
                <p className="text-sm font-bold text-white">{isBn && notifForm.title_bn ? notifForm.title_bn : notifForm.title}</p>
                <p className="text-xs text-[#A7ADB7]">{isBn && notifForm.message_bn ? notifForm.message_bn : notifForm.message}</p>
              </div>
            )}
          </AdminCard>

          <AdminCard title={`${isBn ? 'প্রকাশিত ঘোষণা' : 'Announcement History'} (${notifications.length})`}>
            {notifications.length === 0 ? (
              <AdminEmptyState icon={<Bell className="h-5 w-5" />} title={isBn ? 'কোনো ঘোষণা নেই' : 'No global announcements'} description={isBn ? 'উপর থেকে নতুন ঘোষণা পাঠান।' : 'Global notifications sent here appear in users’ in-app notification sheet.'} />
            ) : (
              <div className="divide-y divide-[#242830]">
                {notifications.map((n) => (
                  <div key={n.id} className="py-3 flex items-start justify-between gap-4">
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm font-semibold text-white">{n.title}{n.title_bn ? ` · ${n.title_bn}` : ''}</p>
                      <p className="text-xs text-[#A7ADB7]">{n.message}</p>
                      <p className="text-[11px] text-[#767D89]">{n.type} · {new Date(n.created_at).toLocaleString()}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void deleteNotificationAdmin(n.id, meta).then(() => loadData())}
                      className="rounded-lg p-2 text-[#A7ADB7] hover:bg-[#FF303B]/15 hover:text-[#FF303B]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </AdminCard>
        </div>
      ) : tab === 'content' ? (
        <div className="space-y-5">
          <AdminCard title={contentForm.id ? 'Edit Content Item' : 'Create Content Item'}>
            <form onSubmit={handleSaveContent} className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input className="admin-input" placeholder="slug (e.g. privacy-policy)" value={contentForm.slug} onChange={(e) => setContentForm((p) => ({ ...p, slug: e.target.value }))} />
              <select className="admin-input" value={contentForm.content_type} onChange={(e) => setContentForm((p) => ({ ...p, content_type: e.target.value as ContentItemType }))}>
                <option value="notice">Notice</option>
                <option value="policy">Privacy Policy</option>
                <option value="terms">Terms</option>
                <option value="faq">FAQ</option>
                <option value="help">Help</option>
                <option value="info_hub">Info Hub</option>
                <option value="guide">Guide</option>
              </select>
              <select className="admin-input" value={contentForm.status} onChange={(e) => setContentForm((p) => ({ ...p, status: e.target.value as ContentItemStatus }))}>
                <option value="draft">Draft</option>
                <option value="published">Published</option>
                <option value="archived">Archived</option>
              </select>
              <input className="admin-input md:col-span-2" placeholder="Title (EN)" value={contentForm.title_en} onChange={(e) => setContentForm((p) => ({ ...p, title_en: e.target.value }))} />
              <input className="admin-input" placeholder="শিরোনাম (বাংলা)" value={contentForm.title_bn} onChange={(e) => setContentForm((p) => ({ ...p, title_bn: e.target.value }))} />
              <textarea rows={3} className="admin-input md:col-span-3 resize-y" placeholder="Body content (English)" value={contentForm.body_en} onChange={(e) => setContentForm((p) => ({ ...p, body_en: e.target.value }))} />
              <textarea rows={3} className="admin-input md:col-span-3 resize-y" placeholder="মূল কনটেন্ট (বাংলা)" value={contentForm.body_bn} onChange={(e) => setContentForm((p) => ({ ...p, body_bn: e.target.value }))} />
              <div className="md:col-span-3 flex justify-end gap-2">
                {contentForm.id && (
                  <button
                    type="button"
                    onClick={() => setContentForm({ slug: '', content_type: 'notice', title_en: '', title_bn: '', body_en: '', body_bn: '', status: 'draft', version: 1 })}
                    className="rounded-xl border border-[#2C313B] px-4 py-2 text-xs font-semibold text-white"
                  >
                    Cancel Edit
                  </button>
                )}
                <button type="submit" className="admin-primary-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold">
                  <Plus className="h-4 w-4" />
                  <span>Save Content</span>
                </button>
              </div>
            </form>
          </AdminCard>

          <AdminCard title={`CMS Items (${contents.length})`}>
            {contents.length === 0 ? (
              <AdminEmptyState icon={<FileText className="h-5 w-5" />} title="No CMS entries yet" description="Create Privacy Policy, FAQ, Help, or bilingual announcement entries above." />
            ) : (
              <div className="divide-y divide-[#242830]">
                {contents.map((item) => (
                  <div key={item.id} className="py-3 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">{item.title_en}</p>
                      <p className="text-xs text-[#767D89]">
                        /{item.slug} · {item.content_type} · {item.status} · v{item.version}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setContentForm({
                            id: item.id,
                            slug: item.slug,
                            content_type: item.content_type,
                            title_en: item.title_en,
                            title_bn: item.title_bn,
                            body_en: item.body_en,
                            body_bn: item.body_bn,
                            status: item.status,
                            version: item.version + 1,
                          })
                        }
                        className="rounded-lg border border-[#2C313B] px-2.5 py-1.5 text-xs font-semibold text-white"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteContentItem(item.id, meta).then(() => loadData())}
                        className="rounded-lg p-2 text-[#A7ADB7] hover:bg-[#FF303B]/15 hover:text-[#FF303B]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </AdminCard>
        </div>
      ) : (
        <div className="space-y-5">
          <AdminCard title={isBn ? 'নতুন হেল্পলাইন যোগ করুন' : 'Add Official Helpline'}>
            <form onSubmit={handleSaveHelpline} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input className="admin-input" placeholder="Title (EN)" value={helplineForm.title} onChange={(e) => setHelplineForm((p) => ({ ...p, title: e.target.value }))} />
              <input className="admin-input" placeholder="নাম (বাংলা)" value={helplineForm.title_bn} onChange={(e) => setHelplineForm((p) => ({ ...p, title_bn: e.target.value }))} />
              <input className="admin-input" placeholder="Phone number" value={helplineForm.number} onChange={(e) => setHelplineForm((p) => ({ ...p, number: e.target.value }))} />
              <button type="submit" className="admin-primary-btn inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold">
                <Plus className="h-4 w-4" />
                <span>Add</span>
              </button>
            </form>
          </AdminCard>
          <AdminCard title={`Helplines (${helplines.length})`}>
            {helplines.length === 0 ? (
              <AdminEmptyState icon={<HelpCircle className="h-5 w-5" />} title="No helplines in database" description="Add verified Bangladesh worker helplines above." />
            ) : (
              <div className="divide-y divide-[#242830]">
                {helplines.map((h) => (
                  <div key={h.id} className="py-3 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-white">{h.title}</p>
                      <p className="text-xs text-[#767D89] tabular-nums">{h.number} · {h.category}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void deleteHelplineAdmin(h.id, meta).then(() => loadData())}
                      className="rounded-lg p-2 text-[#A7ADB7] hover:bg-[#FF303B]/15 hover:text-[#FF303B]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </AdminCard>
        </div>
      )}

      <AdminConfirmDialog
        open={confirmBroadcast}
        title={isBn ? 'সবাইকে ঘোষণা পাঠাবেন?' : 'Publish Global Notification?'}
        description={
          isBn
            ? 'এই ঘোষণাটি সকল ব্যবহারকারীর ইন-অ্যাপ নোটিফিকেশন তালিকায় প্রকাশিত হবে।'
            : 'This saves a global announcement record readable by all authenticated users. Delivery confirmation reflects database acceptance only.'
        }
        confirmLabel={isBn ? 'প্রকাশ করুন' : 'Publish Now'}
        cancelLabel={isBn ? 'বাতিল' : 'Cancel'}
        danger={false}
        onConfirm={() => void handleBroadcastConfirm()}
        onCancel={() => setConfirmBroadcast(false)}
      />
    </div>
  );
};
