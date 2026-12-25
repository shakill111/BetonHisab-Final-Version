import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Megaphone, Pencil, Plus, PlusCircle, RefreshCw, Save, SlidersHorizontal, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import {
  AdminCard,
  AdminConfirmDialog,
  AdminEmptyState,
  AdminErrorBanner,
  AdminLoadingRows,
  AdminPageHeader,
  AdminToggle,
} from '../../components/admin/AdminUI';
import { ModernSelect } from '../../components/ModernSelect';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { sanitizeAdminSafeUrl } from '../../services/adminAuthHelpers';
import {
  deleteAdAdmin,
  fetchAdsAdmin,
  fetchAppSettings,
  saveAppSetting,
  upsertAdAdmin,
} from '../../services/adminService';
import type { AppSettingRecord } from '../../types/admin';
import type { AdPlacement } from '../../types/rmg';

export const AdminAdsPage: React.FC = () => {
  const { i18n } = useTranslation();
  const isBn = i18n.language === 'bn';
  const { email: adminEmail, adminRole } = useAdminAuth();
  const meta = { adminEmail: adminEmail ?? '', adminRole: adminRole ?? '' };

  const [ads, setAds] = useState<AdPlacement[]>([]);
  const [adsConfigRow, setAdsConfigRow] = useState<AppSettingRecord | null>(null);
  const [adsEnabled, setAdsEnabled] = useState(false);
  const [maxFreq, setMaxFreq] = useState(3);
  const [savedMaxFreq, setSavedMaxFreq] = useState(3);
  const [showInDemo, setShowInDemo] = useState(false);
  const [placementFilter, setPlacementFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdPlacement | null>(null);
  const formRef = useRef<HTMLDivElement>(null);

  const [form, setForm] = useState<{
    id?: string;
    title: string;
    description: string;
    image_url: string;
    target_url: string;
    placement: string;
    is_active: boolean;
  }>({
    title: '',
    description: '',
    image_url: '',
    target_url: '/info',
    placement: 'dashboard',
    is_active: false,
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const [adsRes, setRes] = await Promise.all([fetchAdsAdmin(), fetchAppSettings()]);
    if (adsRes.ok && adsRes.data) setAds(adsRes.data);
    else setErrorMsg(adsRes.message ?? 'Failed to load ads.');

    if (setRes.ok && setRes.data) {
      const row = setRes.data.find((s) => s.setting_key === 'ads_config') ?? null;
      setAdsConfigRow(row);
      const cfg = row?.value as
        | { enabled?: boolean; max_frequency_per_day?: number; show_in_demo?: boolean }
        | undefined;
      if (cfg) {
        const freq = Number(cfg.max_frequency_per_day ?? 3);
        setAdsEnabled(Boolean(cfg.enabled));
        setMaxFreq(freq);
        setSavedMaxFreq(freq);
        setShowInDemo(Boolean(cfg.show_in_demo));
      }
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const persistAdsConfig = async (overrides?: { enabled?: boolean; maxFreq?: number; showInDemo?: boolean }) => {
    const nextEnabled = overrides?.enabled ?? adsEnabled;
    const nextMax = Math.max(0, Math.min(20, Number(overrides?.maxFreq ?? maxFreq) || 0));
    const nextDemo = overrides?.showInDemo ?? showInDemo;
    setAdsEnabled(nextEnabled);
    setMaxFreq(nextMax);
    setShowInDemo(nextDemo);
    setBusy(true);
    const res = await saveAppSetting({
      settingKey: 'ads_config',
      isPublic: true,
      previousValue: adsConfigRow?.value ?? null,
      value: {
        enabled: nextEnabled,
        max_frequency_per_day: nextMax,
        allowed_devices: ['mobile', 'tablet', 'desktop'],
        show_in_demo: nextDemo,
      },
      ...meta,
    });
    setBusy(false);
    if (res.ok && res.data) {
      setAdsConfigRow(res.data);
      setSavedMaxFreq(nextMax);
      toast.success(isBn ? 'বিজ্ঞাপন কনফিগারেশন সংরক্ষিত' : 'Ad configuration saved.');
    } else {
      toast.error(res.message ?? (isBn ? 'সেটিং সংরক্ষণে মাইগ্রেশন ০১৮ প্রয়োজন।' : 'Apply Migration 018 to save global ad config.'));
    }
  };

  const resetForm = () =>
    setForm({
      title: '',
      description: '',
      image_url: '',
      target_url: '/info',
      placement: 'dashboard',
      is_active: false,
    });

  const handleSaveAd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.target_url.trim()) return;
    if (!sanitizeAdminSafeUrl(form.target_url, true)) {
      toast.error(isBn ? 'Target URL টি বৈধ নয় (/info অথবা https://...)।' : 'Target URL must be a valid relative path or http(s) URL.');
      return;
    }
    if (form.image_url.trim() && !sanitizeAdminSafeUrl(form.image_url, true)) {
      toast.error(isBn ? 'Image URL টি বৈধ নয় (https://... বা /...)।' : 'Image URL must be a valid relative path or http(s) URL.');
      return;
    }
    setBusy(true);
    const res = await upsertAdAdmin(form, meta);
    setBusy(false);
    if (res.ok) {
      toast.success(
        form.id
          ? isBn ? 'প্লেসমেন্ট আপডেট হয়েছে' : 'Ad placement updated.'
          : isBn ? 'প্লেসমেন্ট যোগ হয়েছে' : 'Ad placement created.'
      );
      resetForm();
      void loadData();
    } else toast.error(res.message ?? 'Failed to save placement.');
  };

  const filteredAds = useMemo(() => {
    return ads.filter((ad) => {
      if (placementFilter !== 'all' && ad.placement !== placementFilter) return false;
      if (statusFilter === 'active' && !ad.is_active) return false;
      if (statusFilter === 'paused' && ad.is_active) return false;
      return true;
    });
  }, [ads, placementFilter, statusFilter]);

  const maxFreqDirty = Number(maxFreq) !== savedMaxFreq;
  const previewImageUrl = sanitizeAdminSafeUrl(form.image_url, true);

  const handleToggleAd = async (ad: AdPlacement, next: boolean) => {
    const res = await upsertAdAdmin({ ...ad, is_active: next }, meta);
    if (res.ok) {
      setAds((prev) => prev.map((item) => (item.id === ad.id ? { ...item, is_active: next } : item)));
      toast.success(next ? (isBn ? 'প্লেসমেন্ট সক্রিয়' : 'Placement activated.') : (isBn ? 'প্লেসমেন্ট বন্ধ' : 'Placement paused.'));
    } else toast.error(res.message ?? 'Failed to update placement.');
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    const res = await deleteAdAdmin(deleteTarget.id, meta);
    setBusy(false);
    setDeleteTarget(null);
    if (res.ok) {
      toast.success(isBn ? 'প্লেসমেন্ট মুছে ফেলা হয়েছে' : 'Ad placement deleted.');
      void loadData();
    } else toast.error(res.message ?? 'Failed to delete placement.');
  };

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title={isBn ? 'বিজ্ঞাপন ও প্লেসমেন্ট' : 'Advertisement Management'}
        icon={<Megaphone className="h-4.5 w-4.5" />}
        iconAccent="red"
        description={
          isBn
            ? 'সক্রিয় না করা পর্যন্ত অ্যাপে কোনো অবাঞ্ছিত বিজ্ঞাপন দেখানো হবে না।'
            : 'No unwanted ads are injected unless explicitly enabled via configuration and active placements.'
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

      <AdminCard
        title={isBn ? 'গ্লোবাল বিজ্ঞাপন নীতিমালা' : 'Global Advertisement Policy'}
        icon={<SlidersHorizontal className="h-3.5 w-3.5" />}
        iconAccent="amber"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-[13px] font-medium text-[#F4F4F5]">
                {isBn ? 'গ্লোবাল বিজ্ঞাপন সিস্টেম' : 'Enable Advertisement System'}
              </p>
              <p className="text-xs text-[#71717A] mt-0.5">
                {isBn
                  ? 'বন্ধ থাকলে কোনো প্লেসমেন্ট প্রদর্শিত হবে না।'
                  : 'Controls whether advertising infrastructure is enabled across supported slots.'}
              </p>
            </div>
            <AdminToggle
              checked={adsEnabled}
              disabled={busy}
              onChange={(v) => void persistAdsConfig({ enabled: v })}
              label="Enable ads"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-[#232329] items-end">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#A1A1AA]">
                {isBn ? 'দৈনিক সর্বোচ্চ প্রদর্শন' : 'Max Frequency / Day'}
              </label>
              <input
                type="number"
                min={0}
                max={20}
                className="admin-input tabular-nums"
                value={maxFreq}
                onChange={(e) => setMaxFreq(Number(e.target.value))}
              />
            </div>
            <div className="flex items-center justify-between gap-3 rounded-[var(--admin-radius-control)] border border-[#232329] bg-[#0F0F12] px-3 py-2 h-[38px]">
              <span className="text-xs text-[#D4D4D8] truncate">{isBn ? 'ডেমো মোডে দেখান' : 'Show in Demo Mode'}</span>
              <AdminToggle checked={showInDemo} disabled={busy} onChange={(v) => void persistAdsConfig({ showInDemo: v })} label="Show in demo" />
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void persistAdsConfig()}
              className={`${maxFreqDirty ? 'admin-primary-btn' : 'admin-secondary-btn'} inline-flex items-center justify-center gap-1.5 h-[38px] px-3.5`}
            >
              <Save className="h-3.5 w-3.5" />
              <span>{isBn ? (maxFreqDirty ? 'সংরক্ষণ করুন *' : 'নীতি সংরক্ষণ') : (maxFreqDirty ? 'Save Policy *' : 'Save Policy')}</span>
            </button>
          </div>
        </div>
      </AdminCard>

      <div ref={formRef}>
      <AdminCard
        title={form.id ? (isBn ? 'প্লেসমেন্ট সম্পাদনা' : 'Edit Ad Placement') : (isBn ? 'নতুন প্লেসমেন্ট যোগ করুন' : 'Create Ad Placement')}
        icon={form.id ? <Pencil className="h-3.5 w-3.5" /> : <PlusCircle className="h-3.5 w-3.5" />}
        iconAccent="red"
      >
        <form onSubmit={handleSaveAd} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          <input className="admin-input" placeholder={isBn ? 'শিরোনাম' : 'Title'} value={form.title} onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))} />
          <input className="admin-input" placeholder="Target URL (/info or https://...)" value={form.target_url} onChange={(e) => setForm((p) => ({ ...p, target_url: e.target.value }))} />
          <ModernSelect
            variant="admin"
            ariaLabel={isBn ? 'বিজ্ঞাপন অবস্থান' : 'Ad placement'}
            value={form.placement}
            onChange={(val) => setForm((p) => ({ ...p, placement: val }))}
            options={[
              { value: 'dashboard', label: 'Dashboard slot' },
              { value: 'history', label: 'History slot' },
              { value: 'payslip', label: 'PaySlip slot' },
            ]}
            menuMinWidth={180}
          />
          <div className="flex items-center gap-2">
            <input className="admin-input flex-1" placeholder="Image URL (optional, https://...)" value={form.image_url} onChange={(e) => setForm((p) => ({ ...p, image_url: e.target.value }))} />
            {previewImageUrl && (
              <img
                src={previewImageUrl}
                alt="Preview"
                className="h-[38px] w-14 rounded-[var(--admin-radius-control)] object-cover border border-[#2C2C35] bg-[#0F0F12] shrink-0"
              />
            )}
          </div>
          <input className="admin-input lg:col-span-2" placeholder={isBn ? 'সংক্ষিপ্ত বিবরণ' : 'Description'} value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} />
          <div className="md:col-span-2 lg:col-span-3 flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2.5 text-xs text-[#A1A1AA] cursor-pointer">
              <AdminToggle
                checked={form.is_active}
                onChange={(v) => setForm((p) => ({ ...p, is_active: v }))}
                label="Active on save"
              />
              <span>{isBn ? 'সংরক্ষণের সাথে সাথে সক্রিয় করুন' : 'Activate immediately'}</span>
            </label>
            <div className="flex items-center gap-2">
              {form.id && (
                <button type="button" onClick={resetForm} className="admin-secondary-btn px-3.5 py-2">
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
              )}
              <button type="submit" disabled={busy || !form.title.trim() || !form.target_url.trim()} className="admin-primary-btn inline-flex items-center gap-1.5 px-3.5 py-2">
                <Plus className="h-3.5 w-3.5" />
                <span>{form.id ? (isBn ? 'আপডেট করুন' : 'Update Placement') : (isBn ? 'যোগ করুন' : 'Add Placement')}</span>
              </button>
            </div>
          </div>
        </form>
      </AdminCard>
      </div>

      <AdminCard
        title={`${isBn ? 'প্লেসমেন্ট তালিকা' : 'Placements'} (${filteredAds.length})`}
        icon={<Megaphone className="h-3.5 w-3.5" />}
        iconAccent="blue"
      >
        <div className="mb-3.5 grid grid-cols-2 gap-2.5 max-w-md">
          <ModernSelect
            variant="admin"
            ariaLabel={isBn ? 'স্লট ফিল্টার' : 'Filter by placement'}
            value={placementFilter}
            onChange={(val) => setPlacementFilter(val)}
            options={[
              { value: 'all', label: isBn ? 'সব স্লট' : 'All Slots' },
              { value: 'dashboard', label: 'Dashboard' },
              { value: 'history', label: 'History' },
              { value: 'payslip', label: 'PaySlip' },
            ]}
            menuMinWidth={150}
          />
          <ModernSelect
            variant="admin"
            ariaLabel={isBn ? 'স্ট্যাটাস ফিল্টার' : 'Filter by status'}
            value={statusFilter}
            onChange={(val) => setStatusFilter(val)}
            options={[
              { value: 'all', label: isBn ? 'সব স্ট্যাটাস' : 'All Statuses' },
              { value: 'active', label: isBn ? 'সক্রিয়' : 'Active' },
              { value: 'paused', label: isBn ? 'বন্ধ' : 'Paused' },
            ]}
            menuMinWidth={140}
          />
        </div>
        {loading ? (
          <AdminLoadingRows rows={4} />
        ) : filteredAds.length === 0 ? (
          <AdminEmptyState icon={<Megaphone className="h-4 w-4" />} title={isBn ? 'কোনো প্লেসমেন্ট নেই' : 'No placements found'} description={isBn ? 'উপর থেকে নতুন প্লেসমেন্ট যোগ করুন অথবা ফিল্টার পরিবর্তন করুন।' : 'Create a placement above or adjust your filters.'} />
        ) : (
          <div className="divide-y divide-[#232329]">
            {filteredAds.map((ad) => {
              const safeThumb = sanitizeAdminSafeUrl(ad.image_url, true);
              return (
              <div key={ad.id} className="py-3 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  {safeThumb && (
                    <img
                      src={safeThumb}
                      alt={ad.title || ''}
                      className="h-10 w-14 rounded-[var(--admin-radius-control)] object-cover border border-[#2C2C35] bg-[#0F0F12] shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-[#F4F4F5] truncate">{ad.title || ad.target_url}</p>
                    <p className="text-xs text-[#A1A1AA] truncate mt-0.5">{ad.placement} · {ad.target_url}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <AdminToggle checked={ad.is_active} onChange={(v) => void handleToggleAd(ad, v)} label={ad.title} />
                  <button
                    type="button"
                    onClick={() => {
                      setForm({
                        id: ad.id,
                        title: ad.title ?? '',
                        description: ad.description ?? '',
                        image_url: ad.image_url ?? '',
                        target_url: ad.target_url,
                        placement: ad.placement,
                        is_active: ad.is_active,
                      });
                      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                    className="admin-secondary-btn inline-flex items-center gap-1 px-2.5 py-1"
                  >
                    <Pencil className="h-3 w-3" />
                    <span className="hidden sm:inline">{isBn ? 'সম্পাদনা' : 'Edit'}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={isBn ? 'মুছুন' : 'Delete placement'}
                    onClick={() => setDeleteTarget(ad)}
                    className="rounded-[var(--admin-radius-control)] p-1.5 text-[#F87171] hover:bg-[#E5484D] hover:text-white transition-colors"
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

      <AdminConfirmDialog
        open={Boolean(deleteTarget)}
        title={isBn ? 'প্লেসমেন্ট মুছে ফেলবেন?' : 'Delete Ad Placement?'}
        description={
          isBn
            ? `"${deleteTarget?.title || deleteTarget?.target_url}" স্থায়ীভাবে মুছে ফেলা হবে।`
            : `Permanently delete "${deleteTarget?.title || deleteTarget?.target_url}"?`
        }
        confirmLabel={isBn ? 'মুছুন' : 'Delete'}
        cancelLabel={isBn ? 'বাতিল' : 'Cancel'}
        busy={busy}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
