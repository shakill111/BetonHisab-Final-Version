import React, { useCallback, useEffect, useState } from 'react';
import { Megaphone, Plus, RefreshCw, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import {
  AdminCard,
  AdminEmptyState,
  AdminErrorBanner,
  AdminLoadingRows,
  AdminPageHeader,
  AdminToggle,
} from '../../components/admin/AdminUI';
import { useAdminAuth } from '../../context/AdminAuthContext';
import {
  deleteAdAdmin,
  fetchAdsAdmin,
  fetchAppSettings,
  saveAppSetting,
  upsertAdAdmin,
} from '../../services/adminService';
import type { AdPlacement } from '../../types/rmg';

export const AdminAdsPage: React.FC = () => {
  const { i18n } = useTranslation();
  const isBn = i18n.language === 'bn';
  const { email: adminEmail, adminRole } = useAdminAuth();
  const meta = { adminEmail: adminEmail ?? '', adminRole: adminRole ?? '' };

  const [ads, setAds] = useState<AdPlacement[]>([]);
  const [adsEnabled, setAdsEnabled] = useState(false);
  const [maxFreq, setMaxFreq] = useState(3);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [form, setForm] = useState({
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
      const cfg = setRes.data.find((s) => s.setting_key === 'ads_config')?.value as
        | { enabled?: boolean; max_frequency_per_day?: number }
        | undefined;
      if (cfg) {
        setAdsEnabled(Boolean(cfg.enabled));
        setMaxFreq(Number(cfg.max_frequency_per_day ?? 3));
      }
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleGlobalToggle = async (next: boolean) => {
    setAdsEnabled(next);
    const res = await saveAppSetting({
      settingKey: 'ads_config',
      isPublic: true,
      value: { enabled: next, max_frequency_per_day: maxFreq, allowed_devices: ['mobile', 'tablet', 'desktop'], show_in_demo: false },
      ...meta,
    });
    if (res.ok) toast.success(isBn ? 'বিজ্ঞাপন কনফিগারেশন সংরক্ষিত' : 'Ad system status updated.');
    else toast.error(res.message ?? 'Apply Migration 018 to save global ad config.');
  };

  const handleCreateAd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.target_url.trim()) return;
    const res = await upsertAdAdmin(form, meta);
    if (res.ok) {
      toast.success(isBn ? 'প্লেসমেন্ট যোগ হয়েছে' : 'Ad placement created.');
      setForm({ title: '', description: '', image_url: '', target_url: '/info', placement: 'dashboard', is_active: false });
      void loadData();
    } else toast.error(res.message ?? 'Failed to save placement.');
  };

  const handleToggleAd = async (ad: AdPlacement, next: boolean) => {
    const res = await upsertAdAdmin({ ...ad, is_active: next }, meta);
    if (res.ok) void loadData();
    else toast.error(res.message ?? 'Failed to update placement.');
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title={isBn ? 'বিজ্ঞাপন ও প্লেসমেন্ট' : 'Advertisement Management'}
        description={
          isBn
            ? 'সক্রিয় না করা পর্যন্ত অ্যাপে কোনো অবাঞ্ছিত বিজ্ঞাপন দেখানো হবে না।'
            : 'No unwanted ads are injected unless explicitly enabled via configuration and active placements.'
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

      {errorMsg && <AdminErrorBanner variant="warning" title="Notice" message={errorMsg} />}

      <AdminCard>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-white">
              {isBn ? 'গ্লোবাল বিজ্ঞাপন সিস্টেম' : 'Global Advertisement Switch'}
            </h2>
            <p className="text-xs text-[#A7ADB7] mt-0.5">
              {isBn
                ? 'বন্ধ থাকলে কোনো প্লেসমেন্ট প্রদর্শিত হবে না।'
                : 'Controls whether advertising infrastructure is enabled across supported slots.'}
            </p>
          </div>
          <AdminToggle checked={adsEnabled} onChange={(v) => void handleGlobalToggle(v)} label="Enable ads" />
        </div>
      </AdminCard>

      <AdminCard title={isBn ? 'নতুন প্লেসমেন্ট যোগ করুন' : 'Create Ad Placement'}>
        <form onSubmit={handleCreateAd} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          <input className="admin-input" placeholder="Title" value={form.title} onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))} />
          <input className="admin-input" placeholder="Target URL (/info or https://...)" value={form.target_url} onChange={(e) => setForm((p) => ({ ...p, target_url: e.target.value }))} />
          <select className="admin-input" value={form.placement} onChange={(e) => setForm((p) => ({ ...p, placement: e.target.value }))}>
            <option value="dashboard">Dashboard slot</option>
            <option value="history">History slot</option>
            <option value="payslip">PaySlip slot</option>
          </select>
          <input className="admin-input md:col-span-2" placeholder="Description" value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} />
          <button type="submit" className="admin-primary-btn inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold">
            <Plus className="h-4 w-4" />
            <span>Add Placement</span>
          </button>
        </form>
      </AdminCard>

      <AdminCard title={`Placements (${ads.length})`}>
        {loading ? (
          <AdminLoadingRows rows={4} />
        ) : ads.length === 0 ? (
          <AdminEmptyState icon={<Megaphone className="h-5 w-5" />} title="No placements configured" description="Create a welfare notice or partner placement above." />
        ) : (
          <div className="divide-y divide-[#242830]">
            {ads.map((ad) => (
              <div key={ad.id} className="py-3.5 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate">{ad.title || ad.target_url}</p>
                  <p className="text-xs text-[#767D89] truncate">{ad.placement} · {ad.target_url}</p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <AdminToggle checked={ad.is_active} onChange={(v) => void handleToggleAd(ad, v)} label={ad.title} />
                  <button
                    type="button"
                    onClick={() => void deleteAdAdmin(ad.id, meta).then(() => loadData())}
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
  );
};
