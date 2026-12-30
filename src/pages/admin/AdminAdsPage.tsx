import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Copy,
  Eye,
  History,
  Image as ImageIcon,
  Layers,
  Loader2,
  Megaphone,
  Monitor,
  PauseCircle,
  Pencil,
  Plus,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Tablet,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { AdminHistoryDrawer } from '../../components/admin/AdminHistoryDrawer';
import {
  AdminCard,
  AdminConfirmDialog,
  AdminEmptyState,
  AdminErrorBanner,
  AdminLoadingRows,
  AdminPageHeader,
  AdminSearchInput,
  AdminStatCard,
  AdminToggle,
} from '../../components/admin/AdminUI';
import { ModernSelect } from '../../components/ModernSelect';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useOverlayLayer } from '../../context/OverlayHistoryContext';
import { cloneSettingDefaults, settingsEqualToDefault } from '../../data/adminDefaults';
import { sanitizeAdminSafeUrl } from '../../services/adminAuthHelpers';
import {
  deleteAdAdmin,
  fetchAdAnalytics,
  fetchAdsAdmin,
  fetchAppSettings,
  saveAppSetting,
  uploadAdImageAdmin,
  upsertAdAdmin,
} from '../../services/adminService';
import type { AdAnalyticsSummary, AdminAuditLog, AppSettingRecord } from '../../types/admin';
import { extractAdAnalyticsMap } from '../../utils/adminOperationsHelpers';
import type { AdPlacement, AdPlacementSlot } from '../../types/rmg';
import {
  ALL_AD_DEVICES,
  ALL_AD_SLOTS,
  type AdDeviceType,
  type AdPlacementMeta,
  type AdRotationMode,
  type AdScheduleStatus,
  getAdScheduleStatus,
  normalizeAdsConfig,
  type NormalizedAdsConfig,
  resetLocalAdDeliveryState,
} from '../../utils/adDeliveryHelpers';

const QUICK_INTERNAL_ROUTES = [
  { label: '/info', desc: 'Info Hub' },
  { label: '/calculator', desc: 'Calculator' },
  { label: '/settlement', desc: 'Settlement' },
  { label: '/leaves', desc: 'Leaves' },
  { label: '/reports', desc: 'Reports' },
  { label: '/payslip', desc: 'PaySlip' },
];

const DEFAULT_POLICY: NormalizedAdsConfig = {
  enabled: false,
  max_frequency_per_day: 3,
  allowed_devices: [...ALL_AD_DEVICES],
  allowed_slots: [...ALL_AD_SLOTS],
  rotation_mode: 'priority',
  allow_dismiss: false,
  show_in_demo: false,
  placement_meta: {},
};

interface AdFormState {
  id?: string;
  title: string;
  title_bn: string;
  description: string;
  description_bn: string;
  image_url: string;
  target_url: string;
  placement: AdPlacementSlot;
  cta_label_en: string;
  cta_label_bn: string;
  badge_label_en: string;
  badge_label_bn: string;
  priority: number;
  start_at: string;
  end_at: string;
  devices: AdDeviceType[];
  accent_color: string;
  is_active: boolean;
}

const EMPTY_FORM: AdFormState = {
  title: '',
  title_bn: '',
  description: '',
  description_bn: '',
  image_url: '',
  target_url: '/info',
  placement: 'dashboard',
  cta_label_en: 'Learn More',
  cta_label_bn: 'বিস্তারিত',
  badge_label_en: 'Sponsored',
  badge_label_bn: 'স্পনসরড',
  priority: 10,
  start_at: '',
  end_at: '',
  devices: [...ALL_AD_DEVICES],
  accent_color: '#B8FF35',
  is_active: false,
};

function toDateTimeLocalValue(raw?: string): string {
  const cleaned = (raw ?? '').trim();
  if (!cleaned) return '';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(cleaned)) {
    return cleaned.slice(0, 16);
  }
  const ms = Date.parse(cleaned);
  if (!Number.isFinite(ms)) return '';
  const dt = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

export const AdminAdsPage: React.FC = () => {
  const { i18n } = useTranslation();
  const isBn = i18n.language === 'bn';
  const { email: adminEmail, adminRole, can } = useAdminAuth();
  const canManageAds = can('manage_ads');
  const meta = { adminEmail: adminEmail ?? '', adminRole: adminRole ?? '' };

  const [ads, setAds] = useState<AdPlacement[]>([]);
  const [adAnalytics, setAdAnalytics] = useState<AdAnalyticsSummary | null>(null);
  const [analyticsMissing, setAnalyticsMissing] = useState(false);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);
  const [adsConfigRow, setAdsConfigRow] = useState<AppSettingRecord | null>(null);
  const [policy, setPolicy] = useState<NormalizedAdsConfig>(DEFAULT_POLICY);
  const [savedPolicy, setSavedPolicy] = useState<NormalizedAdsConfig>(DEFAULT_POLICY);
  const [maxFreqDraft, setMaxFreqDraft] = useState('3');

  const [searchQuery, setSearchQuery] = useState('');
  const [placementFilter, setPlacementFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [previewLang, setPreviewLang] = useState<'en' | 'bn'>(isBn ? 'bn' : 'en');
  const [previewImgError, setPreviewImgError] = useState(false);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdPlacement | null>(null);
  const [previewAdModal, setPreviewAdModal] = useState<AdPlacement | null>(null);
  const [previewModalImgErr, setPreviewModalImgErr] = useState(false);
  const [historyMode, setHistoryMode] = useState<
    | null
    | { kind: 'policy' }
    | { kind: 'all_ads' }
    | { kind: 'ad'; ad: AdPlacement }
  >(null);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);
  const [confirmResetPolicy, setConfirmResetPolicy] = useState(false);

  const [form, setForm] = useState<AdFormState>(EMPTY_FORM);
  const formRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const policyRef = useRef<NormalizedAdsConfig>(DEFAULT_POLICY);
  const confirmedPolicyRef = useRef<NormalizedAdsConfig>(DEFAULT_POLICY);
  const adsConfigRowRef = useRef<AppSettingRecord | null>(null);
  const policySeqRef = useRef(0);
  const policySaveChainRef = useRef<Promise<void>>(Promise.resolve());
  const adToggleSeqRef = useRef<Record<string, number>>({});
  const confirmedAdActiveRef = useRef<Record<string, boolean>>({});

  useOverlayLayer({
    id: 'admin-ad-preview-modal',
    isOpen: Boolean(previewAdModal),
    onDismiss: () => setPreviewAdModal(null),
  });

  useEffect(() => {
    if (!previewAdModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewAdModal(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewAdModal]);

  useEffect(() => {
    setPreviewImgError(false);
  }, [form.image_url]);

  useEffect(() => {
    setPreviewModalImgErr(false);
  }, [previewAdModal?.id, previewAdModal?.image_url]);

  const applyPolicyState = useCallback((cfg: NormalizedAdsConfig) => {
    policyRef.current = cfg;
    confirmedPolicyRef.current = cfg;
    setPolicy(cfg);
    setSavedPolicy(cfg);
    setMaxFreqDraft(String(cfg.max_frequency_per_day));
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    setAnalyticsError(null);
    const [adsRes, setRes, analyticsRes] = await Promise.all([
      fetchAdsAdmin(),
      fetchAppSettings(),
      fetchAdAnalytics(30),
    ]);
    if (adsRes.ok && adsRes.data) {
      setAds(adsRes.data);
      const activeMap: Record<string, boolean> = {};
      for (const item of adsRes.data) activeMap[item.id] = item.is_active;
      confirmedAdActiveRef.current = activeMap;
    } else setErrorMsg(adsRes.message ?? 'Failed to load ads.');

    if (analyticsRes.ok && analyticsRes.data) {
      setAdAnalytics(analyticsRes.data);
      setAnalyticsMissing(false);
    } else if (analyticsRes.errorCode === 'MIGRATION_REQUIRED') {
      setAdAnalytics(null);
      setAnalyticsMissing(true);
    } else {
      setAdAnalytics(null);
      setAnalyticsMissing(false);
      setAnalyticsError(
        analyticsRes.message ??
          (isBn ? 'বিজ্ঞাপনের অ্যানালিটিক্স লোড করা যায়নি।' : 'Failed to load ad analytics.')
      );
    }

    if (setRes.ok && setRes.data) {
      const row = setRes.data.find((s) => s.setting_key === 'ads_config') ?? null;
      adsConfigRowRef.current = row;
      setAdsConfigRow(row);
      const normalized = normalizeAdsConfig(row?.value as Record<string, unknown> | undefined);
      applyPolicyState(normalized);
    } else if (setRes.errorCode === 'MIGRATION_REQUIRED') {
      setErrorMsg(
        isBn
          ? 'গ্লোবাল বিজ্ঞাপন নীতিমালা ও ডায়নামিক সেটিংসের জন্য মাইগ্রেশন ০১৮ প্রয়োগ করুন।'
          : 'Apply Migration 018 to enable global ad policy, scheduling, and dynamic controls.'
      );
    }
    setLoading(false);
  }, [applyPolicyState, isBn]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const adMetricsMap = useMemo(() => extractAdAnalyticsMap(adAnalytics), [adAnalytics]);

  const persistAdsConfig = async (
    nextPartial: Partial<NormalizedAdsConfig>,
    options?: {
      silentSuccess?: boolean;
      reason?: string;
      actionOverride?: string;
      nonBlocking?: boolean;
    }
  ): Promise<boolean> => {
    const basePolicy = policyRef.current;
    const merged = normalizeAdsConfig({
      ...basePolicy,
      ...nextPartial,
      placement_meta: nextPartial.placement_meta ?? basePolicy.placement_meta,
    });
    const seq = ++policySeqRef.current;
    // Optimistically reflect toggle/chip/policy changes on the very first frame.
    policyRef.current = merged;
    setPolicy(merged);
    if ('max_frequency_per_day' in nextPartial) {
      setMaxFreqDraft(String(merged.max_frequency_per_day));
    }

    const useBlockingBusy = !options?.nonBlocking;
    if (useBlockingBusy) setBusy(true);

    let savedOk = false;
    const task = policySaveChainRef.current.then(async () => {
      const res = await saveAppSetting({
        settingKey: 'ads_config',
        isPublic: true,
        previousValue: adsConfigRowRef.current?.value ?? null,
        value: merged as unknown as Record<string, unknown>,
        reason: options?.reason,
        actionOverride: options?.actionOverride,
        ...meta,
      });

      if (res.ok && res.data) {
        adsConfigRowRef.current = res.data;
        setAdsConfigRow(res.data);
        const confirmed = normalizeAdsConfig(res.data.value as Record<string, unknown>);
        confirmedPolicyRef.current = confirmed;
        if (seq === policySeqRef.current) {
          applyPolicyState(confirmed);
        }
        setHistoryRefreshKey((k) => k + 1);
        savedOk = true;
        if (!options?.silentSuccess && seq === policySeqRef.current) {
          toast.success(isBn ? 'বিজ্ঞাপন কনফিগারেশন সংরক্ষিত' : 'Ad configuration saved.');
        }
        return;
      }

      // Only roll back the UI if no newer optimistic update superseded this request.
      if (seq === policySeqRef.current) {
        applyPolicyState(confirmedPolicyRef.current);
      }
      toast.error(
        res.message ??
          (isBn
            ? 'সেটিং সংরক্ষণে মাইগ্রেশন ০১৮ প্রয়োজন।'
            : 'Apply Migration 018 to save global ad config.')
      );
    });

    policySaveChainRef.current = task.catch(() => {});
    await task;
    if (useBlockingBusy) setBusy(false);
    return savedOk;
  };

  const handleSaveMaxFreq = async () => {
    const parsed = Number(maxFreqDraft);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 20) {
      toast.error(
        isBn
          ? 'দৈনিক সর্বোচ্চ প্রদর্শন ০ থেকে ২০ এর মধ্যে হতে হবে।'
          : 'Max frequency per day must be between 0 and 20.'
      );
      return;
    }
    await persistAdsConfig({ max_frequency_per_day: Math.round(parsed) });
  };

  const handleToggleDevice = async (device: AdDeviceType) => {
    const currentDevices = policyRef.current.allowed_devices;
    const exists = currentDevices.includes(device);
    if (exists && currentDevices.length === 1) {
      toast.error(
        isBn
          ? 'কমপক্ষে একটি ডিভাইস সক্রিয় রাখতে হবে।'
          : 'At least one device type must remain enabled.'
      );
      return;
    }
    const nextDevices = exists
      ? currentDevices.filter((d) => d !== device)
      : [...currentDevices, device];
    await persistAdsConfig({ allowed_devices: nextDevices }, { nonBlocking: true });
  };

  const handleToggleSlot = async (slot: AdPlacementSlot) => {
    const currentSlots = policyRef.current.allowed_slots;
    const exists = currentSlots.includes(slot);
    if (exists && currentSlots.length === 1) {
      toast.error(
        isBn
          ? 'কমপক্ষে একটি স্লট সক্রিয় রাখতে হবে।'
          : 'At least one placement slot must remain enabled.'
      );
      return;
    }
    const nextSlots = exists
      ? currentSlots.filter((s) => s !== slot)
      : [...currentSlots, slot];
    await persistAdsConfig({ allowed_slots: nextSlots }, { nonBlocking: true });
  };

  const handleResetPolicyDefault = async (): Promise<boolean> => {
    const defaults = normalizeAdsConfig(cloneSettingDefaults('ads_config'));
    // Preserve per-ad dynamic metadata when resetting global policy switches.
    const nextCfg: NormalizedAdsConfig = {
      ...defaults,
      placement_meta: savedPolicy.placement_meta,
    };
    const ok = await persistAdsConfig(nextCfg, {
      actionOverride: 'setting_reset_default:ads_config',
      reason: isBn
        ? 'বিজ্ঞাপন নীতিমালা ডিফল্টে রিসেট করা হয়েছে (প্লেসমেন্ট মেটাডেটা সংরক্ষিত)'
        : 'Reset global ad policy to defaults (placement metadata preserved)',
      silentSuccess: true,
    });
    setConfirmResetPolicy(false);
    if (ok) {
      toast.success(
        isBn
          ? 'বিজ্ঞাপন নীতিমালা ডিফল্টে রিসেট হয়েছে।'
          : 'Ad policy reset to defaults.'
      );
    }
    return ok;
  };

  const handleRestoreFromHistory = async (log: AdminAuditLog): Promise<boolean> => {
    if (!historyMode) return false;
    if (historyMode.kind === 'policy') {
      const snapshot = (log.new_value ?? null) as Record<string, unknown> | null;
      if (!snapshot || typeof snapshot !== 'object') {
        toast.error(isBn ? 'এই ভার্সনে রিস্টোর করার মতো ডেটা নেই।' : 'No restorable snapshot found.');
        return false;
      }
      const restored = normalizeAdsConfig(snapshot);
      const ok = await persistAdsConfig(restored, {
        actionOverride: 'setting_restored:ads_config',
        reason: `Restored from ${new Date(log.created_at).toLocaleString()}`,
        silentSuccess: true,
      });
      if (ok) toast.success(isBn ? 'বিজ্ঞাপন নীতিমালা রিস্টোর হয়েছে।' : 'Ad policy revision restored.');
      return ok;
    }

    const isDeleted = log.action.toLowerCase().includes('deleted');
    const snapshot = (isDeleted ? log.previous_value : log.new_value) as Record<string, unknown> | null;
    if (!snapshot || typeof snapshot !== 'object' || !snapshot.target_url) {
      toast.error(isBn ? 'এই ভার্সনে রিস্টোর করার মতো বিজ্ঞাপন ডেটা নেই।' : 'No restorable ad placement data.');
      return false;
    }
    const existing = !isDeleted && ads.some((item) => item.id === log.target_id);
    setBusy(true);
    const res = await upsertAdAdmin(
      {
        id: existing ? log.target_id : undefined,
        title: String(snapshot.title ?? ''),
        description: String(snapshot.description ?? ''),
        image_url: String(snapshot.image_url ?? ''),
        target_url: String(snapshot.target_url ?? '/info'),
        placement: String(snapshot.placement ?? 'dashboard') as AdPlacementSlot,
        is_active: Boolean(snapshot.is_active),
      },
      {
        ...meta,
        actionOverride: 'ad_restored',
        reason: `${isDeleted ? 'Recreated' : 'Restored'} from ${new Date(log.created_at).toLocaleString()}`,
      }
    );
    setBusy(false);
    if (res.ok) {
      setHistoryRefreshKey((k) => k + 1);
      toast.success(isBn ? 'বিজ্ঞাপন প্লেসমেন্ট রিস্টোর হয়েছে।' : 'Ad placement restored.');
      void loadData();
      return true;
    }
    toast.error(res.message ?? 'Failed to restore ad placement.');
    return false;
  };

  const resetForm = () => setForm({ ...EMPTY_FORM, devices: [...ALL_AD_DEVICES] });

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingImage(true);
    const res = await uploadAdImageAdmin(file);
    setUploadingImage(false);
    if (res.ok && res.data) {
      setForm((prev) => ({ ...prev, image_url: res.data!.publicUrl }));
      toast.success(isBn ? 'ব্যানার ছবি আপলোড হয়েছে।' : 'Banner image uploaded.');
    } else {
      toast.error(res.message ?? (isBn ? 'ছবি আপলোড ব্যর্থ হয়েছে।' : 'Image upload failed.'));
    }
  };

  const handleSaveAd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      toast.error(isBn ? 'বিজ্ঞাপনের শিরোনাম লিখুন।' : 'Enter an ad title.');
      return;
    }
    if (!form.target_url.trim() || !sanitizeAdminSafeUrl(form.target_url, true)) {
      toast.error(
        isBn
          ? 'Target URL টি বৈধ নয় (/info অথবা https://...)।'
          : 'Target URL must be a valid relative path or http(s) URL.'
      );
      return;
    }
    if (form.image_url.trim() && !sanitizeAdminSafeUrl(form.image_url, true)) {
      toast.error(
        isBn
          ? 'Image URL টি বৈধ নয় (https://... বা /...)।'
          : 'Image URL must be a valid relative path or http(s) URL.'
      );
      return;
    }
    if (form.start_at && form.end_at && Date.parse(form.end_at) <= Date.parse(form.start_at)) {
      toast.error(
        isBn
          ? 'শেষের সময় অবশ্যই শুরুর সময়ের পরে হতে হবে।'
          : 'End date/time must be after the start date/time.'
      );
      return;
    }
    if (form.accent_color && !/^#[0-9a-fA-F]{6}$/.test(form.accent_color.trim())) {
      toast.error(
        isBn
          ? 'সঠিক ৬-অক্ষরের হেক্স রঙ কোড দিন (যেমন #B8FF35)।'
          : 'Use a valid 6-digit hex accent color (e.g. #B8FF35).'
      );
      return;
    }
    if (form.devices.length === 0) {
      toast.error(
        isBn
          ? 'কমপক্ষে একটি ডিভাইস নির্বাচন করুন।'
          : 'Select at least one target device.'
      );
      return;
    }

    setBusy(true);
    const res = await upsertAdAdmin(
      {
        id: form.id,
        title: form.title,
        description: form.description,
        image_url: form.image_url,
        target_url: form.target_url,
        placement: form.placement,
        is_active: form.is_active,
      },
      meta
    );

    if (!res.ok || !res.data) {
      setBusy(false);
      toast.error(res.message ?? 'Failed to save placement.');
      return;
    }

    const savedAd = res.data;
    const adMetaPayload: AdPlacementMeta = {
      title_bn: form.title_bn.trim(),
      description_bn: form.description_bn.trim(),
      cta_label_en: form.cta_label_en.trim(),
      cta_label_bn: form.cta_label_bn.trim(),
      badge_label_en: form.badge_label_en.trim(),
      badge_label_bn: form.badge_label_bn.trim(),
      priority: Math.max(1, Math.min(100, Math.round(Number(form.priority) || 10))),
      start_at: form.start_at.trim(),
      end_at: form.end_at.trim(),
      devices: form.devices,
      accent_color: form.accent_color.trim().toUpperCase(),
    };

    const nextMetaMap = {
      ...savedPolicy.placement_meta,
      [savedAd.id]: adMetaPayload,
    };

    // Persist dynamic campaign metadata inside ads_config without failing the core ad save.
    const metaSaved = await persistAdsConfig(
      { placement_meta: nextMetaMap },
      { silentSuccess: true, reason: `Updated campaign metadata for ${savedAd.title || savedAd.id}` }
    );
    setBusy(false);
    setHistoryRefreshKey((k) => k + 1);
    if (metaSaved) {
      toast.success(
        form.id
          ? isBn ? 'প্লেসমেন্ট ও সেটিংস আপডেট হয়েছে' : 'Ad placement & settings updated.'
          : isBn ? 'নতুন প্লেসমেন্ট তৈরি হয়েছে' : 'Ad placement created.'
      );
    } else {
      toast.success(
        isBn
          ? 'মূল বিজ্ঞাপন সংরক্ষিত হয়েছে (অতিরিক্ত মেটাডেটার জন্য মাইগ্রেশন ০১৮ প্রয়োজন)।'
          : 'Core ad saved (apply Migration 018 to persist scheduling & extra metadata).'
      );
    }
    resetForm();
    void loadData();
  };

  const handleLoadIntoForm = (ad: AdPlacement, asDuplicate = false) => {
    const adMeta = savedPolicy.placement_meta[ad.id];
    setForm({
      id: asDuplicate ? undefined : ad.id,
      title: asDuplicate ? `${ad.title || 'Ad'} (Copy)` : ad.title ?? '',
      title_bn: adMeta?.title_bn ?? '',
      description: ad.description ?? '',
      description_bn: adMeta?.description_bn ?? '',
      image_url: ad.image_url ?? '',
      target_url: ad.target_url,
      placement: (ad.placement === 'history' || ad.placement === 'payslip' ? ad.placement : 'dashboard') as AdPlacementSlot,
      cta_label_en: adMeta?.cta_label_en || 'Learn More',
      cta_label_bn: adMeta?.cta_label_bn || 'বিস্তারিত',
      badge_label_en: adMeta?.badge_label_en || 'Sponsored',
      badge_label_bn: adMeta?.badge_label_bn || 'স্পনসরড',
      priority: adMeta?.priority ?? 10,
      start_at: toDateTimeLocalValue(adMeta?.start_at),
      end_at: toDateTimeLocalValue(adMeta?.end_at),
      devices: adMeta?.devices?.length ? [...adMeta.devices] : [...ALL_AD_DEVICES],
      accent_color: adMeta?.accent_color || '#B8FF35',
      is_active: asDuplicate ? false : ad.is_active,
    });
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleToggleAd = async (ad: AdPlacement, next: boolean) => {
    if (!(ad.id in confirmedAdActiveRef.current)) {
      confirmedAdActiveRef.current[ad.id] = ad.is_active;
    }
    const seq = (adToggleSeqRef.current[ad.id] ?? 0) + 1;
    adToggleSeqRef.current[ad.id] = seq;
    // Flip immediately so the toggle responds on frame 0 without waiting for the network.
    setAds((prev) => prev.map((item) => (item.id === ad.id ? { ...item, is_active: next } : item)));

    const res = await upsertAdAdmin({ ...ad, is_active: next }, meta);
    if (res.ok) {
      confirmedAdActiveRef.current[ad.id] = next;
      if (adToggleSeqRef.current[ad.id] === seq) {
        setHistoryRefreshKey((k) => k + 1);
        toast.success(
          next
            ? isBn ? 'প্লেসমেন্ট সক্রিয় হয়েছে' : 'Placement activated.'
            : isBn ? 'প্লেসমেন্ট বন্ধ করা হয়েছে' : 'Placement paused.'
        );
      }
    } else {
      if (adToggleSeqRef.current[ad.id] === seq) {
        const rollback = confirmedAdActiveRef.current[ad.id];
        setAds((prev) =>
          prev.map((item) => (item.id === ad.id ? { ...item, is_active: rollback } : item))
        );
      }
      toast.error(res.message ?? 'Failed to update placement.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const targetId = deleteTarget.id;
    setBusy(true);
    const res = await deleteAdAdmin(targetId, meta);
    setBusy(false);
    setDeleteTarget(null);
    if (res.ok) {
      if (form.id === targetId) resetForm();
      if (targetId in savedPolicy.placement_meta) {
        const nextMeta = { ...savedPolicy.placement_meta };
        delete nextMeta[targetId];
        void persistAdsConfig({ placement_meta: nextMeta }, { silentSuccess: true });
      }
      setHistoryRefreshKey((k) => k + 1);
      toast.success(isBn ? 'প্লেসমেন্ট মুছে ফেলা হয়েছে' : 'Ad placement deleted.');
      void loadData();
    } else toast.error(res.message ?? 'Failed to delete placement.');
  };

  const adStats = useMemo(() => {
    const nowMs = Date.now();
    let live = 0;
    let scheduled = 0;
    let expired = 0;
    let paused = 0;
    const slotCounts: Record<AdPlacementSlot, number> = {
      dashboard: 0,
      history: 0,
      payslip: 0,
    };
    for (const ad of ads) {
      const st = getAdScheduleStatus(ad, savedPolicy.placement_meta[ad.id], nowMs);
      if (st === 'live') {
        live += 1;
        if (ad.placement === 'dashboard' || ad.placement === 'history' || ad.placement === 'payslip') {
          slotCounts[ad.placement] += 1;
        }
      } else if (st === 'scheduled') scheduled += 1;
      else if (st === 'expired') expired += 1;
      else paused += 1;
    }
    return { total: ads.length, live, scheduled, expired, paused, slotCounts };
  }, [ads, savedPolicy.placement_meta]);

  const filteredAds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const nowMs = Date.now();
    return ads
      .filter((ad) => {
        const adMeta = savedPolicy.placement_meta[ad.id];
        const status = getAdScheduleStatus(ad, adMeta, nowMs);
        if (placementFilter !== 'all' && ad.placement !== placementFilter) return false;
        if (statusFilter !== 'all' && status !== statusFilter) return false;
        if (q) {
          const hay = [
            ad.title,
            ad.description,
            ad.target_url,
            ad.placement,
            adMeta?.title_bn,
            adMeta?.description_bn,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const pa = savedPolicy.placement_meta[a.id]?.priority ?? 10;
        const pb = savedPolicy.placement_meta[b.id]?.priority ?? 10;
        return pb - pa;
      });
  }, [ads, placementFilter, statusFilter, searchQuery, savedPolicy.placement_meta]);

  const maxFreqDirty =
    maxFreqDraft.trim() !== String(savedPolicy.max_frequency_per_day) &&
    maxFreqDraft.trim() !== '';
  const previewImageUrl = sanitizeAdminSafeUrl(form.image_url, true);
  const policyAtDefault = settingsEqualToDefault('ads_config', {
    ...savedPolicy,
    placement_meta: {},
  });

  const renderStatusBadge = (status: AdScheduleStatus) => {
    if (status === 'live') {
      return (
        <span className="inline-flex items-center rounded-badge px-1.5 py-0.5 text-[10px] font-semibold admin-shimmer-badge bg-gradient-to-b from-[#10B981] to-[#047857] text-white dark:from-[#34D399] dark:to-[#059669] dark:text-[#07080A] border border-white/20 shrink-0">
          {isBn ? 'লাইভ' : 'Live'}
        </span>
      );
    }
    if (status === 'scheduled') {
      return (
        <span className="inline-flex items-center rounded-badge px-1.5 py-0.5 text-[10px] font-semibold admin-shimmer-badge bg-gradient-to-b from-[#38BDF8] to-[#0284C7] text-white dark:from-[#7DD3FC] dark:to-[#0EA5E9] dark:text-[#07080A] border border-white/20 shrink-0">
          {isBn ? 'নির্ধারিত' : 'Scheduled'}
        </span>
      );
    }
    if (status === 'expired') {
      return (
        <span className="inline-flex items-center rounded-badge px-1.5 py-0.5 text-[10px] font-semibold admin-shimmer-badge bg-gradient-to-b from-[#FBBF24] to-[#D97706] text-[#07080A] border border-white/25 shrink-0">
          {isBn ? 'মেয়াদোত্তীর্ণ' : 'Expired'}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center rounded-badge px-1.5 py-0.5 text-[10px] font-semibold bg-[var(--admin-surface-muted)] text-[var(--admin-text)] shrink-0">
        {isBn ? 'বন্ধ' : 'Paused'}
      </span>
    );
  };

  const renderWorkerCardPreview = (params: {
    title: string;
    titleBn: string;
    description: string;
    descriptionBn: string;
    imageUrl: string;
    ctaEn: string;
    ctaBn: string;
    badgeEn: string;
    badgeBn: string;
    accentColor: string;
    lang: 'en' | 'bn';
    imgErrored: boolean;
    onImgError: () => void;
    allowDismiss: boolean;
  }) => {
    const isPreviewBn = params.lang === 'bn';
    const headline = (isPreviewBn && params.titleBn.trim()) || params.title.trim() || (isPreviewBn ? 'বিজ্ঞাপনের শিরোনাম' : 'Ad Headline');
    const desc = (isPreviewBn && params.descriptionBn.trim()) || params.description.trim() || (isPreviewBn ? 'সংক্ষিপ্ত বিবরণ এখানে দেখানো হবে।' : 'Short description preview appears here.');
    const cta = (isPreviewBn ? params.ctaBn.trim() : params.ctaEn.trim()) || params.ctaEn.trim() || (isPreviewBn ? 'বিস্তারিত' : 'Learn More');
    const badge = (isPreviewBn ? params.badgeBn.trim() : params.badgeEn.trim()) || params.badgeEn.trim() || (isPreviewBn ? 'স্পনসরড' : 'Sponsored');
    const safeImg = sanitizeAdminSafeUrl(params.imageUrl, true);
    const accent = /^#[0-9a-fA-F]{6}$/.test(params.accentColor) ? params.accentColor : '#B8FF35';
    const showImg = Boolean(safeImg) && !params.imgErrored;

    return (
      <div className="rounded-[var(--admin-radius-card)] border border-[#2C2C35] bg-[#101411] p-4 max-w-md w-full">
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="text-[11px] font-semibold text-[#A1A1AA]">
            {badge}
          </span>
          <div className="flex items-center gap-1.5">
            {params.allowDismiss && <X className="h-3.5 w-3.5 text-[#A1A1AA]" aria-hidden="true" />}
            <ArrowUpRight className="h-4 w-4 text-[#A1A1AA]" aria-hidden="true" />
          </div>
        </div>
        {showImg ? (
          <div className="space-y-2.5">
            <img
              src={safeImg}
              alt={headline}
              onError={params.onImgError}
              className="w-full h-28 object-cover rounded-[var(--admin-radius-control)] bg-[#1A1A20]"
            />
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#F4F4F5] truncate">{headline}</p>
                <p className="text-xs text-[#A1A1AA] truncate">{desc}</p>
              </div>
              <span className="text-[13px] font-bold shrink-0" style={{ color: accent }}>
                {cta}
              </span>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <span
              className="h-11 w-11 rounded-chip bg-[#090D0A] flex items-center justify-center shrink-0"
              style={{ color: accent }}
            >
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-[#F4F4F5] truncate">{headline}</p>
              <p className="mt-0.5 text-xs text-[#A1A1AA] line-clamp-2 leading-relaxed">{desc}</p>
            </div>
            <span className="text-[13px] font-bold shrink-0" style={{ color: accent }}>
              {cta}
            </span>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title={isBn ? 'বিজ্ঞাপন ও প্লেসমেন্ট ম্যানেজার' : 'Advertisement Manager'}
        icon={<Megaphone className="h-4.5 w-4.5" />}
        iconAccent="red"
        description={
          isBn
            ? 'লাইভ ব্যানার আপলোড, সময়সূচি, ডিভাইস ও স্লট টার্গেটিং, রোটেশন এবং দৈনিক প্রদর্শন সীমা সম্পূর্ণ ডায়নামিক নিয়ন্ত্রণ করুন।'
            : 'Dynamic control for live banner uploads, scheduling, device & slot targeting, rotation mode, and daily frequency caps.'
        }
        actions={
          <>
            <button
              type="button"
              onClick={() => {
                resetLocalAdDeliveryState();
                toast.success(
                  isBn
                    ? 'এই ডিভাইসের আজকের ফিকোয়েন্সি ও ডিসমিস রিসেট হয়েছে।'
                    : "Reset today's local frequency cap & dismissed ads."
                );
              }}
              className="admin-secondary-btn inline-flex items-center gap-1.5 px-3 py-1.5"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{isBn ? 'টেস্ট ক্যাপ রিসেট' : 'Reset Test Cap'}</span>
            </button>
            <button
              type="button"
              onClick={() => void loadData()}
              className="admin-secondary-btn inline-flex items-center gap-1.5 px-3 py-1.5"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{isBn ? 'রিফ্রেশ' : 'Refresh'}</span>
            </button>
          </>
        }
      />

      {errorMsg && (
        <AdminErrorBanner
          variant="warning"
          title={isBn ? 'বিজ্ঞপ্তি' : 'Notice'}
          message={errorMsg}
        />
      )}

      {/* Honest Live Status KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <AdminStatCard
          label={isBn ? 'মোট প্লেসমেন্ট' : 'Total Placements'}
          value={loading ? '—' : adStats.total}
          hint={`D:${adStats.slotCounts.dashboard} · H:${adStats.slotCounts.history} · P:${adStats.slotCounts.payslip}`}
          icon={<Layers className="h-3.5 w-3.5" />}
          accent="blue"
        />
        <AdminStatCard
          label={isBn ? 'এখন লাইভ' : 'Live Eligible'}
          value={loading ? '—' : adStats.live}
          hint={
            savedPolicy.enabled
              ? isBn ? 'গ্লোবাল সিস্টেম চালু' : 'Global system ON'
              : isBn ? 'গ্লোবাল সিস্টেম বন্ধ' : 'Global system OFF'
          }
          icon={<CheckCircle2 className="h-3.5 w-3.5" />}
          accent={savedPolicy.enabled && adStats.live > 0 ? 'green' : 'neutral'}
        />
        <AdminStatCard
          label={isBn ? 'নির্ধারিত / মেয়াদোত্তীর্ণ' : 'Scheduled / Expired'}
          value={loading ? '—' : `${adStats.scheduled} / ${adStats.expired}`}
          hint={isBn ? 'স্বয়ংক্রিয় সময়সূচি' : 'Auto schedule window'}
          icon={<CalendarClock className="h-3.5 w-3.5" />}
          accent={adStats.scheduled > 0 || adStats.expired > 0 ? 'amber' : 'neutral'}
        />
        <AdminStatCard
          label={isBn ? 'বিরতিতে (Paused)' : 'Paused Ads'}
          value={loading ? '—' : adStats.paused}
          hint={
            isBn
              ? `দৈনিক সীমা: ${savedPolicy.max_frequency_per_day}/দিন`
              : `Daily cap: ${savedPolicy.max_frequency_per_day}/day`
          }
          icon={<PauseCircle className="h-3.5 w-3.5" />}
          accent="neutral"
        />
      </div>

      {/* Real 30-Day Ad Performance Analytics */}
      {analyticsError && (
        <AdminErrorBanner
          variant="warning"
          title={isBn ? 'অ্যানালিটিক্স লোড ব্যর্থ' : 'Ad Analytics Unavailable'}
          message={analyticsError}
        />
      )}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <AdminStatCard
          label={isBn ? 'মোট প্রদর্শন (৩০ দিন)' : 'Impressions (30d)'}
          value={loading ? '—' : analyticsMissing ? '—' : (adAnalytics?.totals.impressions ?? 0).toLocaleString()}
          hint={
            analyticsMissing
              ? isBn ? 'মাইগ্রেশন ০২২ প্রয়োজন' : 'Apply Migration 022'
              : isBn ? 'আসল ইউজার ভিউ' : 'Real non-demo views'
          }
          icon={<Eye className="h-3.5 w-3.5" />}
          accent="blue"
        />
        <AdminStatCard
          label={isBn ? 'মোট ক্লিক (৩০ দিন)' : 'Clicks (30d)'}
          value={loading ? '—' : analyticsMissing ? '—' : (adAnalytics?.totals.clicks ?? 0).toLocaleString()}
          hint={
            analyticsMissing
              ? isBn ? 'মাইগ্রেশন ০২২ প্রয়োজন' : 'Apply Migration 022'
              : isBn ? 'ব্যানার ও CTA ক্লিক' : 'Banner & CTA clicks'
          }
          icon={<ArrowUpRight className="h-3.5 w-3.5" />}
          accent="green"
        />
        <AdminStatCard
          label={isBn ? 'গড় CTR (৩০ দিন)' : 'Average CTR (30d)'}
          value={loading ? '—' : analyticsMissing ? '—' : `${adAnalytics?.totals.ctr ?? 0}%`}
          hint={isBn ? 'ক্লিক / প্রদর্শন × ১০০' : 'Clicks ÷ Impressions × 100'}
          icon={<Layers className="h-3.5 w-3.5" />}
          accent={(adAnalytics?.totals.ctr ?? 0) > 0 ? 'amber' : 'neutral'}
        />
      </div>

      {/* Global Advertisement Policy */}
      <AdminCard
        title={isBn ? 'গ্লোবাল বিজ্ঞাপন নীতিমালা' : 'Global Advertisement Policy'}
        icon={<SlidersHorizontal className="h-3.5 w-3.5" />}
        iconAccent="amber"
        subtitle={
          savedPolicy.enabled
            ? isBn
              ? `চালু · রোটেশন: ${savedPolicy.rotation_mode} · সর্বোচ্চ ${savedPolicy.max_frequency_per_day}/দিন`
              : `Active · Rotation: ${savedPolicy.rotation_mode} · Max ${savedPolicy.max_frequency_per_day}/day`
            : isBn
              ? 'বন্ধ অবস্থায় কোনো স্লটেই বিজ্ঞাপন দেখানো হবে না।'
              : 'When disabled, no banner is rendered in any slot.'
        }
        right={
          <div className="flex flex-wrap items-center gap-2">
            {canManageAds && (
              <button
                type="button"
                disabled={busy || policyAtDefault}
                onClick={() => setConfirmResetPolicy(true)}
                className="admin-secondary-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{isBn ? 'ডিফল্টে রিসেট' : 'Reset Default'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setHistoryMode({ kind: 'policy' })}
              className="admin-secondary-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs"
            >
              <History className="h-3.5 w-3.5" />
              <span>{isBn ? 'হিস্ট্রি' : 'History'}</span>
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-[13px] font-medium text-[var(--admin-text)]">
                {isBn ? 'গ্লোবাল বিজ্ঞাপন সিস্টেম' : 'Enable Advertisement System'}
              </p>
              <p className="text-xs text-[var(--admin-text-secondary)] mt-0.5">
                {isBn
                  ? 'বন্ধ করলে সাথে সাথেই অ্যাপের সব বিজ্ঞাপন লুকানো হবে (পুনরায় লগইন লাগবে না)।'
                  : 'Immediately enables or hides all worker app banners with live cache sync.'}
              </p>
            </div>
            <AdminToggle
              checked={policy.enabled}
              disabled={!canManageAds}
              onChange={(v) => void persistAdsConfig({ enabled: v }, { nonBlocking: true })}
              label="Enable ads"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-[var(--admin-border)] items-end">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[var(--admin-text-secondary)]">
                {isBn ? 'দৈনিক সর্বোচ্চ প্রদর্শন (0-20)' : 'Max Frequency / Day (0–20)'}
              </label>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={0}
                  max={20}
                  disabled={!canManageAds}
                  className="admin-input tabular-nums"
                  value={maxFreqDraft}
                  onChange={(e) => setMaxFreqDraft(e.target.value)}
                />
                <button
                  type="button"
                  disabled={busy || !canManageAds || !maxFreqDirty}
                  onClick={() => void handleSaveMaxFreq()}
                  className={`${maxFreqDirty ? 'admin-primary-btn' : 'admin-secondary-btn'} inline-flex items-center justify-center px-3 h-[38px] shrink-0 disabled:opacity-50`}
                  aria-label={isBn ? 'সংখ্যা সংরক্ষণ' : 'Save max frequency'}
                >
                  <Save className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[var(--admin-text-secondary)]">
                {isBn ? 'রোটেশন মোড' : 'Rotation Mode'}
              </label>
              <ModernSelect
                variant="admin"
                disabled={!canManageAds}
                ariaLabel={isBn ? 'রোটেশন মোড' : 'Rotation mode'}
                value={policy.rotation_mode}
                onChange={(val) =>
                  void persistAdsConfig({ rotation_mode: val as AdRotationMode }, { nonBlocking: true })
                }
                options={[
                  { value: 'priority', label: isBn ? 'অগ্রাধিকার (Priority)' : 'Priority First' },
                  { value: 'round_robin', label: isBn ? 'পালাক্রমে (Round Robin)' : 'Round Robin' },
                  { value: 'random', label: isBn ? 'র‍্যান্ডম (Random)' : 'Random' },
                ]}
                menuMinWidth={190}
              />
            </div>

            <div className="flex items-center justify-between gap-3 rounded-[var(--admin-radius-control)] border border-[var(--admin-border)] bg-[var(--admin-bg-secondary)] px-3 h-[38px]">
              <span className="text-xs text-[var(--admin-text-secondary)] truncate">
                {isBn ? 'ডেমো মোডে দেখান' : 'Show in Demo Mode'}
              </span>
              <AdminToggle
                checked={policy.show_in_demo}
                disabled={!canManageAds}
                onChange={(v) => void persistAdsConfig({ show_in_demo: v }, { nonBlocking: true })}
                label="Show in demo"
              />
            </div>

            <div className="flex items-center justify-between gap-3 rounded-[var(--admin-radius-control)] border border-[var(--admin-border)] bg-[var(--admin-bg-secondary)] px-3 h-[38px]">
              <span className="text-xs text-[var(--admin-text-secondary)] truncate">
                {isBn ? 'ইউজার বন্ধ করতে পারবে' : 'Allow User Dismiss'}
              </span>
              <AdminToggle
                checked={policy.allow_dismiss}
                disabled={!canManageAds}
                onChange={(v) => void persistAdsConfig({ allow_dismiss: v }, { nonBlocking: true })}
                label="Allow dismiss"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3 border-t border-[var(--admin-border)]">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[var(--admin-text-secondary)]">
                {isBn ? 'অনুমোদিত ডিভাইস' : 'Allowed Devices'}
              </p>
              <div className="flex flex-wrap gap-2">
                {([
                  { id: 'mobile', label: isBn ? 'মোবাইল' : 'Mobile', icon: Smartphone },
                  { id: 'tablet', label: isBn ? 'ট্যাবলেট' : 'Tablet', icon: Tablet },
                  { id: 'desktop', label: isBn ? 'ডেস্কটপ' : 'Desktop', icon: Monitor },
                ] as const).map((d) => {
                  const Icon = d.icon;
                  const active = policy.allowed_devices.includes(d.id);
                  return (
                    <button
                      key={d.id}
                      type="button"
                      disabled={!canManageAds}
                      onClick={() => void handleToggleDevice(d.id)}
                      className={`inline-flex items-center gap-1.5 rounded-[var(--admin-radius-control)] border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                        active
                          ? 'admin-shimmer-badge bg-gradient-to-b from-[#FF3B57] to-[#D91632] text-white border border-white/20'
                          : 'border-[var(--admin-border-strong)] bg-[var(--admin-card)] text-[var(--admin-text-secondary)] hover:text-[var(--admin-text)]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{d.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[var(--admin-text-secondary)]">
                {isBn ? 'সক্রিয় স্লট সমূহ' : 'Enabled Placement Slots'}
              </p>
              <div className="flex flex-wrap gap-2">
                {([
                  { id: 'dashboard', label: isBn ? 'ড্যাশবোর্ড' : 'Dashboard' },
                  { id: 'history', label: isBn ? 'হিস্ট্রি' : 'History' },
                  { id: 'payslip', label: isBn ? 'পে-স্লিপ' : 'PaySlip' },
                ] as const).map((slot) => {
                  const active = policy.allowed_slots.includes(slot.id);
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      disabled={!canManageAds}
                      onClick={() => void handleToggleSlot(slot.id)}
                      className={`inline-flex items-center gap-1.5 rounded-[var(--admin-radius-control)] border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                        active
                          ? 'admin-shimmer-badge bg-gradient-to-b from-[#10B981] to-[#047857] text-white dark:from-[#34D399] dark:to-[#059669] dark:text-[#07080A] border border-white/20'
                          : 'border-[var(--admin-border-strong)] bg-[var(--admin-card)] text-[var(--admin-text-secondary)] hover:text-[var(--admin-text)]'
                      }`}
                    >
                      <span>{slot.label}</span>
                      <span className="font-mono text-[10px] opacity-85">
                        ({adStats.slotCounts[slot.id]})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </AdminCard>

      {/* Dynamic Create / Edit Placement Form */}
      <div ref={formRef}>
        <AdminCard
          title={
            form.id
              ? isBn ? 'প্লেসমেন্ট সম্পাদনা' : 'Edit Ad Placement'
              : isBn ? 'নতুন বিজ্ঞাপন প্লেসমেন্ট যোগ করুন' : 'Create Ad Placement'
          }
          icon={form.id ? <Pencil className="h-3.5 w-3.5" /> : <PlusCircle className="h-3.5 w-3.5" />}
          iconAccent="red"
          right={
            form.id ? (
              <button
                type="button"
                onClick={resetForm}
                className="admin-secondary-btn px-2.5 py-1 text-xs"
              >
                {isBn ? 'নতুন মোডে ফিরুন' : 'Switch to Create'}
              </button>
            ) : undefined
          }
        >
          <form onSubmit={handleSaveAd} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-[var(--admin-text-secondary)]">
                  {isBn ? 'শিরোনাম (English) *' : 'Title (English) *'}
                </label>
                <input
                  className="admin-input"
                  placeholder="e.g. Worker Savings Program"
                  value={form.title}
                  onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-[var(--admin-text-secondary)]">
                  {isBn ? 'শিরোনাম (বাংলা)' : 'Title (Bangla)'}
                </label>
                <input
                  className="admin-input"
                  placeholder="যেমন: শ্রমিক সঞ্চয় ও নিরাপত্তা গাইড"
                  value={form.title_bn}
                  onChange={(e) => setForm((p) => ({ ...p, title_bn: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-[var(--admin-text-secondary)]">
                  {isBn ? 'বিজ্ঞাপন অবস্থান (Slot)' : 'Placement Slot'}
                </label>
                <ModernSelect
                  variant="admin"
                  ariaLabel={isBn ? 'বিজ্ঞাপন অবস্থান' : 'Ad placement'}
                  value={form.placement}
                  onChange={(val) => setForm((p) => ({ ...p, placement: val as AdPlacementSlot }))}
                  options={[
                    { value: 'dashboard', label: isBn ? 'ড্যাশবোর্ড স্লট' : 'Dashboard slot' },
                    { value: 'history', label: isBn ? 'হিস্ট্রি স্লট' : 'History slot' },
                    { value: 'payslip', label: isBn ? 'পে-স্লিপ স্লট' : 'PaySlip slot' },
                  ]}
                  menuMinWidth={180}
                />
              </div>

              <div className="space-y-1 lg:col-span-2">
                <label className="block text-[11px] font-medium text-[var(--admin-text-secondary)]">
                  {isBn ? 'Target URL (রুট বা লিংক) *' : 'Target URL (Internal route or https://) *'}
                </label>
                <input
                  className="admin-input font-mono text-xs"
                  placeholder="/info or https://example.com"
                  value={form.target_url}
                  onChange={(e) => setForm((p) => ({ ...p, target_url: e.target.value }))}
                />
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {QUICK_INTERNAL_ROUTES.map((rt) => (
                    <button
                      key={rt.label}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, target_url: rt.label }))}
                      className={`rounded-badge border px-1.5 py-0.5 text-[10px] font-mono transition-colors cursor-pointer ${
                        form.target_url === rt.label
                          ? 'admin-shimmer-badge bg-gradient-to-b from-[#38BDF8] to-[#0284C7] text-white dark:from-[#7DD3FC] dark:to-[#0EA5E9] dark:text-[#07080A] border border-white/20'
                          : 'border-[var(--admin-border-strong)] bg-[var(--admin-card)] text-[var(--admin-text-secondary)] hover:text-[var(--admin-text)]'
                      }`}
                    >
                      {rt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-[var(--admin-text-secondary)]">
                  {isBn ? 'অগ্রাধিকার (Priority 1–100)' : 'Priority (1–100, higher first)'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  className="admin-input tabular-nums"
                  value={form.priority}
                  onChange={(e) => setForm((p) => ({ ...p, priority: Number(e.target.value) }))}
                />
              </div>

              <div className="space-y-1 md:col-span-1 lg:col-span-2">
                <label className="block text-[11px] font-medium text-[var(--admin-text-secondary)]">
                  {isBn ? 'বিবরণ (English)' : 'Description (English)'}
                </label>
                <textarea
                  rows={2}
                  className="admin-input resize-none"
                  placeholder="Short description for English UI..."
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-[var(--admin-text-secondary)]">
                  {isBn ? 'বিবরণ (বাংলা)' : 'Description (Bangla)'}
                </label>
                <textarea
                  rows={2}
                  className="admin-input resize-none"
                  placeholder="বাংলা বিবরণ (ঐচ্ছিক)..."
                  value={form.description_bn}
                  onChange={(e) => setForm((p) => ({ ...p, description_bn: e.target.value }))}
                />
              </div>

              {/* Image URL + Real Supabase Storage Upload */}
              <div className="space-y-1 md:col-span-2 lg:col-span-2">
                <label className="block text-[11px] font-medium text-[var(--admin-text-secondary)]">
                  {isBn ? 'ব্যানার ছবি URL বা সরাসরি আপলোড' : 'Banner Image URL or Direct Upload (max 3 MB)'}
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    className="admin-input flex-1 min-w-[180px]"
                    placeholder="https://... or upload below"
                    value={form.image_url}
                    onChange={(e) => setForm((p) => ({ ...p, image_url: e.target.value }))}
                  />
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    onChange={(e) => void handleUploadImage(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingImage || busy || !canManageAds}
                    onClick={() => fileInputRef.current?.click()}
                    className="admin-secondary-btn inline-flex items-center gap-1.5 px-3 h-[38px] shrink-0 disabled:opacity-50"
                  >
                    {uploadingImage ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    <span>{uploadingImage ? (isBn ? 'আপলোড হচ্ছে...' : 'Uploading...') : (isBn ? 'আপলোড' : 'Upload')}</span>
                  </button>
                  {form.image_url && (
                    <button
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, image_url: '' }))}
                      aria-label={isBn ? 'ছবি মুছুন' : 'Clear image'}
                      className="admin-secondary-btn p-2 h-[38px] text-[var(--admin-error)] hover:text-[var(--admin-text)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-[var(--admin-text-secondary)]">
                  {isBn ? 'অ্যাক্সেন্ট রঙ (Icon/CTA)' : 'Accent Color (Icon/CTA)'}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={/^#[0-9a-fA-F]{6}$/.test(form.accent_color) ? form.accent_color : '#B8FF35'}
                    onChange={(e) => setForm((p) => ({ ...p, accent_color: e.target.value.toUpperCase() }))}
                    className="h-[38px] w-11 rounded-[var(--admin-radius-control)] border border-[var(--admin-border-strong)] bg-[var(--admin-card)] p-0.5 cursor-pointer shrink-0"
                  />
                  <input
                    className="admin-input font-mono"
                    value={form.accent_color}
                    onChange={(e) => setForm((p) => ({ ...p, accent_color: e.target.value }))}
                  />
                </div>
              </div>

              {/* CTA & Badge Customization */}
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-[var(--admin-text-secondary)]">
                  {isBn ? 'CTA লেখা (EN / BN)' : 'CTA Label (EN / BN)'}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    className="admin-input text-xs"
                    placeholder="Learn More"
                    value={form.cta_label_en}
                    onChange={(e) => setForm((p) => ({ ...p, cta_label_en: e.target.value }))}
                  />
                  <input
                    className="admin-input text-xs"
                    placeholder="বিস্তারিত"
                    value={form.cta_label_bn}
                    onChange={(e) => setForm((p) => ({ ...p, cta_label_bn: e.target.value }))}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-[var(--admin-text-secondary)]">
                  {isBn ? 'ব্যাজ লেখা (EN / BN)' : 'Badge Label (EN / BN)'}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    className="admin-input text-xs"
                    placeholder="Sponsored"
                    value={form.badge_label_en}
                    onChange={(e) => setForm((p) => ({ ...p, badge_label_en: e.target.value }))}
                  />
                  <input
                    className="admin-input text-xs"
                    placeholder="স্পনসরড"
                    value={form.badge_label_bn}
                    onChange={(e) => setForm((p) => ({ ...p, badge_label_bn: e.target.value }))}
                  />
                </div>
              </div>

              {/* Per-Ad Schedule Window */}
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-[var(--admin-text-secondary)]">
                  {isBn ? 'টার্গেট ডিভাইস (এই বিজ্ঞাপন)' : 'Target Devices (This Ad)'}
                </label>
                <div className="flex items-center gap-1.5 h-[38px]">
                  {([
                    { id: 'mobile', label: 'M', title: 'Mobile', icon: Smartphone },
                    { id: 'tablet', label: 'T', title: 'Tablet', icon: Tablet },
                    { id: 'desktop', label: 'D', title: 'Desktop', icon: Monitor },
                  ] as const).map((d) => {
                    const Icon = d.icon;
                    const active = form.devices.includes(d.id);
                    return (
                      <button
                        key={d.id}
                        type="button"
                        title={d.title}
                        onClick={() =>
                          setForm((p) => {
                            const has = p.devices.includes(d.id);
                            if (has && p.devices.length === 1) return p;
                            return {
                              ...p,
                              devices: has ? p.devices.filter((x) => x !== d.id) : [...p.devices, d.id],
                            };
                          })
                        }
                        className={`flex-1 h-full inline-flex items-center justify-center gap-1 rounded-[var(--admin-radius-control)] border text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'admin-shimmer-badge bg-gradient-to-b from-[#38BDF8] to-[#0284C7] text-white dark:from-[#7DD3FC] dark:to-[#0EA5E9] dark:text-[#07080A] border border-white/20'
                            : 'border-[var(--admin-border-strong)] bg-[var(--admin-card)] text-[var(--admin-text-secondary)] hover:text-[var(--admin-text)]'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{d.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-[var(--admin-text-secondary)]">
                  {isBn ? 'শুরুর সময় (ঐচ্ছিক)' : 'Schedule Start (Optional)'}
                </label>
                <input
                  type="datetime-local"
                  className="admin-input"
                  value={form.start_at}
                  onChange={(e) => setForm((p) => ({ ...p, start_at: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-[var(--admin-text-secondary)]">
                  {isBn ? 'শেষের সময় (ঐচ্ছিক)' : 'Schedule End (Optional)'}
                </label>
                <input
                  type="datetime-local"
                  className="admin-input"
                  value={form.end_at}
                  onChange={(e) => setForm((p) => ({ ...p, end_at: e.target.value }))}
                />
              </div>
              {previewImageUrl && previewImgError && (
                <div className="flex items-center gap-2 text-xs text-[var(--admin-warning)] pt-5">
                  <ImageIcon className="h-4 w-4 shrink-0" />
                  <span>{isBn ? 'ছবিটি লোড করা যায়নি, আইকন কার্ড দেখানো হবে।' : 'Image failed to load; falls back to icon card.'}</span>
                </div>
              )}
            </div>

            {/* Live Worker Banner Preview */}
            <div className="rounded-[var(--admin-radius-control)] border border-[var(--admin-border)] bg-[var(--admin-bg-secondary)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--admin-text-secondary)] inline-flex items-center gap-1.5">
                  <Eye className="h-3.5 w-3.5 text-[var(--admin-info)]" />
                  <span>{isBn ? 'লাইভ ওয়ার্কার ব্যানার প্রিভিউ' : 'Live Worker Banner Preview'}</span>
                </span>
                <div className="inline-flex rounded-[var(--admin-radius-control)] border border-[var(--admin-border-strong)] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setPreviewLang('bn')}
                    className={`px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      previewLang === 'bn' ? 'admin-shimmer-badge bg-gradient-to-b from-[#FF3B57] to-[#D91632] text-white border border-white/20' : 'bg-[var(--admin-card)] text-[var(--admin-text-secondary)]'
                    }`}
                  >
                    বাংলা
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewLang('en')}
                    className={`px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      previewLang === 'en' ? 'admin-shimmer-badge bg-gradient-to-b from-[#FF3B57] to-[#D91632] text-white border border-white/20' : 'bg-[var(--admin-card)] text-[var(--admin-text-secondary)]'
                    }`}
                  >
                    EN
                  </button>
                </div>
              </div>
              {renderWorkerCardPreview({
                title: form.title,
                titleBn: form.title_bn,
                description: form.description,
                descriptionBn: form.description_bn,
                imageUrl: form.image_url,
                ctaEn: form.cta_label_en,
                ctaBn: form.cta_label_bn,
                badgeEn: form.badge_label_en,
                badgeBn: form.badge_label_bn,
                accentColor: form.accent_color,
                lang: previewLang,
                imgErrored: previewImgError,
                onImgError: () => setPreviewImgError(true),
                allowDismiss: policy.allow_dismiss,
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2.5 text-xs text-[var(--admin-text-secondary)] cursor-pointer">
                <AdminToggle
                  checked={form.is_active}
                  onChange={(v) => setForm((p) => ({ ...p, is_active: v }))}
                  label="Active on save"
                />
                <span>{isBn ? 'সংরক্ষণের সাথে সাথে সক্রিয় করুন' : 'Activate immediately'}</span>
              </label>
              <div className="flex items-center gap-2">
                {form.id && (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="admin-secondary-btn px-3.5 py-2"
                  >
                    {isBn ? 'বাতিল' : 'Cancel'}
                  </button>
                )}
                <button
                  type="submit"
                  disabled={busy || uploadingImage || !canManageAds || !form.title.trim() || !form.target_url.trim()}
                  className="admin-primary-btn inline-flex items-center gap-1.5 px-3.5 py-2 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>
                    {form.id
                      ? isBn ? 'আপডেট করুন' : 'Update Placement'
                      : isBn ? 'প্লেসমেন্ট যোগ করুন' : 'Add Placement'}
                  </span>
                </button>
              </div>
            </div>
          </form>
        </AdminCard>
      </div>

      {/* Placements List */}
      <AdminCard
        title={`${isBn ? 'প্লেসমেন্ট তালিকা' : 'Placements'} (${filteredAds.length})`}
        icon={<Megaphone className="h-3.5 w-3.5" />}
        iconAccent="blue"
        right={
          <button
            type="button"
            onClick={() => setHistoryMode({ kind: 'all_ads' })}
            className="admin-secondary-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs"
          >
            <History className="h-3.5 w-3.5" />
            <span>{isBn ? 'সব হিস্ট্রি' : 'History'}</span>
          </button>
        }
      >
        <div className="mb-3.5 grid grid-cols-1 lg:grid-cols-2 gap-2.5">
          <AdminSearchInput
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder={isBn ? 'শিরোনাম, বিবরণ বা URL খুঁজুন...' : 'Search title, description, or URL...'}
            ariaLabel={isBn ? 'বিজ্ঞাপন খুঁজুন' : 'Search placements'}
            clearLabel={isBn ? 'সার্চ মুছুন' : 'Clear search'}
          />
          <div className="grid grid-cols-2 gap-2.5">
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
                { value: 'live', label: isBn ? 'লাইভ' : 'Live' },
                { value: 'scheduled', label: isBn ? 'নির্ধারিত' : 'Scheduled' },
                { value: 'expired', label: isBn ? 'মেয়াদোত্তীর্ণ' : 'Expired' },
                { value: 'paused', label: isBn ? 'বন্ধ' : 'Paused' },
              ]}
              menuMinWidth={150}
            />
          </div>
        </div>

        {loading ? (
          <AdminLoadingRows rows={4} />
        ) : filteredAds.length === 0 ? (
          <AdminEmptyState
            icon={<Megaphone className="h-4 w-4" />}
            title={isBn ? 'কোনো প্লেসমেন্ট নেই' : 'No placements found'}
            description={
              isBn
                ? 'উপর থেকে নতুন প্লেসমেন্ট যোগ করুন অথবা ফিল্টার পরিবর্তন করুন।'
                : 'Create a placement above or adjust your search and filter criteria.'
            }
          />
        ) : (
          <div className="divide-y divide-[var(--admin-border)]">
            {filteredAds.map((ad) => {
              const safeThumb = sanitizeAdminSafeUrl(ad.image_url, true);
              const adMeta = savedPolicy.placement_meta[ad.id];
              const status = getAdScheduleStatus(ad, adMeta);
              const priority = adMeta?.priority ?? 10;
              const devices = adMeta?.devices?.length ? adMeta.devices : ALL_AD_DEVICES;
              const adMetrics = adMetricsMap[ad.id];

              return (
                <div
                  key={ad.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {safeThumb ? (
                      <img
                        src={safeThumb}
                        alt={ad.title || ''}
                        className="h-10 w-14 rounded-[var(--admin-radius-control)] object-cover border border-[var(--admin-border-strong)] bg-[var(--admin-bg-secondary)] shrink-0"
                      />
                    ) : (
                      <span
                        className="h-10 w-10 rounded-[var(--admin-radius-control)] bg-[var(--admin-card)] border border-[var(--admin-border-strong)] flex items-center justify-center shrink-0"
                        style={{ color: adMeta?.accent_color || '#B8FF35' }}
                        aria-hidden="true"
                      >
                        <Megaphone className="h-4 w-4" />
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-[13px] font-medium text-[var(--admin-text)] truncate">
                          {isBn && adMeta?.title_bn ? adMeta.title_bn : ad.title || ad.target_url}
                        </p>
                        {renderStatusBadge(status)}
                        <span className="text-[10px] font-mono text-[var(--admin-text-secondary)] bg-[var(--admin-card-hover)] px-1.5 py-0.5 rounded-badge shrink-0">
                          P{priority}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--admin-text-secondary)] truncate mt-0.5">
                        {ad.placement} · {ad.target_url} · {devices.join('/')}
                        {adMeta?.start_at ? ` · from ${adMeta.start_at.slice(0, 10)}` : ''}
                        {adMeta?.end_at ? ` · until ${adMeta.end_at.slice(0, 10)}` : ''}
                      </p>
                      {!analyticsMissing && (
                        <p className="text-[11px] tabular-nums text-[var(--admin-text-secondary)] mt-1">
                          {isBn ? 'ইমপ্রেশন' : 'Imp'}: {(adMetrics?.impressions ?? 0).toLocaleString()} ·{' '}
                          {isBn ? 'ক্লিক' : 'Clicks'}: {(adMetrics?.clicks ?? 0).toLocaleString()} ·{' '}
                          <span className={(adMetrics?.ctr ?? 0) > 0 ? 'text-[var(--admin-success)] font-medium' : 'text-[var(--admin-text-secondary)]'}>
                            CTR: {adMetrics?.ctr ?? 0}%
                          </span>
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <AdminToggle
                      checked={ad.is_active}
                      disabled={!canManageAds}
                      onChange={(v) => void handleToggleAd(ad, v)}
                      label={ad.title}
                    />
                    <button
                      type="button"
                      onClick={() => setPreviewAdModal(ad)}
                      aria-label={isBn ? 'প্রিভিউ' : 'Preview ad'}
                      title={isBn ? 'প্রিভিউ দেখুন' : 'Preview'}
                      className="rounded-[var(--admin-radius-control)] p-1.5 text-[var(--admin-text-secondary)] admin-press hover:bg-[#047857] dark:hover:bg-[#10B981] hover:text-white dark:hover:text-[#07080A] transition-colors"
                    >
                      <Eye className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleLoadIntoForm(ad, false)}
                      className="admin-secondary-btn inline-flex items-center gap-1 px-2.5 py-1"
                    >
                      <Pencil className="h-3 w-3" />
                      <span className="hidden sm:inline">{isBn ? 'সম্পাদনা' : 'Edit'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleLoadIntoForm(ad, true)}
                      aria-label={isBn ? 'কপি করুন' : 'Duplicate placement'}
                      title={isBn ? 'ডুপ্লিকেট তৈরি করুন' : 'Duplicate'}
                      className="rounded-[var(--admin-radius-control)] p-1.5 text-[var(--admin-text-secondary)] hover:bg-[var(--admin-surface-muted)] hover:text-[var(--admin-text)] transition-colors"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={isBn ? 'হিস্ট্রি' : 'Placement history'}
                      title={isBn ? 'পরিবর্তনের ইতিহাস' : 'Revision history'}
                      onClick={() => setHistoryMode({ kind: 'ad', ad })}
                      className="rounded-[var(--admin-radius-control)] p-1.5 text-[var(--admin-text-secondary)] admin-press hover:bg-[#0369A1] dark:hover:bg-[#38BDF8] hover:text-white dark:hover:text-[#07080A] transition-colors"
                    >
                      <History className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={!canManageAds}
                      aria-label={isBn ? 'মুছুন' : 'Delete placement'}
                      onClick={() => setDeleteTarget(ad)}
                      className="rounded-[var(--admin-radius-control)] p-1.5 text-[var(--admin-error)] admin-press hover:bg-[#E11D38] dark:hover:bg-[#FF2E4C] hover:text-white transition-colors disabled:opacity-50"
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

      {/* Live Preview Modal (Back/Escape supported) */}
      {previewAdModal && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={isBn ? 'বিজ্ঞাপন প্রিভিউ' : 'Ad Preview'}
        >
          <div
            onClick={() => setPreviewAdModal(null)}
            className="absolute inset-0 bg-black/45 dark:bg-black/75"
          />
          <div className="relative z-10 w-full max-w-lg rounded-[var(--admin-radius-card)] border border-[var(--admin-border-strong)] bg-[var(--admin-card)] p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[15px] font-semibold text-[var(--admin-text)] inline-flex items-center gap-2">
                <Eye className="h-4 w-4 text-[var(--admin-success)]" />
                <span>{isBn ? 'ওয়ার্কার অ্যাপ প্রিভিউ' : 'Worker App Preview'}</span>
              </h2>
              <button
                type="button"
                onClick={() => setPreviewAdModal(null)}
                aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
                className="rounded-[var(--admin-radius-control)] p-1.5 text-[var(--admin-text-secondary)] hover:bg-[var(--admin-card-hover)] hover:text-[var(--admin-text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex justify-center py-2">
              {renderWorkerCardPreview({
                title: previewAdModal.title ?? '',
                titleBn: savedPolicy.placement_meta[previewAdModal.id]?.title_bn ?? '',
                description: previewAdModal.description ?? '',
                descriptionBn: savedPolicy.placement_meta[previewAdModal.id]?.description_bn ?? '',
                imageUrl: previewAdModal.image_url,
                ctaEn: savedPolicy.placement_meta[previewAdModal.id]?.cta_label_en ?? 'Learn More',
                ctaBn: savedPolicy.placement_meta[previewAdModal.id]?.cta_label_bn ?? 'বিস্তারিত',
                badgeEn: savedPolicy.placement_meta[previewAdModal.id]?.badge_label_en ?? 'Sponsored',
                badgeBn: savedPolicy.placement_meta[previewAdModal.id]?.badge_label_bn ?? 'স্পনসরড',
                accentColor: savedPolicy.placement_meta[previewAdModal.id]?.accent_color ?? '#B8FF35',
                lang: isBn ? 'bn' : 'en',
                imgErrored: previewModalImgErr,
                onImgError: () => setPreviewModalImgErr(true),
                allowDismiss: savedPolicy.allow_dismiss,
              })}
            </div>
            <p className="text-xs text-[var(--admin-text-secondary)] text-center">
              {previewAdModal.placement} · {previewAdModal.target_url}
            </p>
          </div>
        </div>
      )}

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

      <AdminConfirmDialog
        open={confirmResetPolicy}
        title={isBn ? 'বিজ্ঞাপন নীতিমালা ডিফল্টে রিসেট করবেন?' : 'Reset Ad Policy to Default?'}
        description={
          isBn
            ? 'গ্লোবাল বিজ্ঞাপন নীতিমালা মূল ডিফল্টে ফিরে যাবে (বিজ্ঞাপন বন্ধ, দৈনিক সর্বোচ্চ ৩ বার, সব ডিভাইস ও স্লট চালু, ডেমো মোডে বন্ধ)। আপনার বিজ্ঞাপনগুলোর বাংলা লেখা, সময়সূচি ও অগ্রাধিকার নিরাপদ থাকবে।'
            : 'Global ad policy resets to defaults (disabled, max 3/day, all devices & slots enabled, off in demo mode). Per-ad Bengali copy, schedules, and priorities are preserved.'
        }
        confirmLabel={isBn ? 'ডিফল্টে রিসেট করুন' : 'Reset Policy'}
        cancelLabel={isBn ? 'বাতিল' : 'Cancel'}
        danger
        busy={busy}
        onConfirm={() => void handleResetPolicyDefault()}
        onCancel={() => setConfirmResetPolicy(false)}
      />

      <AdminHistoryDrawer
        open={Boolean(historyMode)}
        onClose={() => setHistoryMode(null)}
        title={
          historyMode?.kind === 'policy'
            ? isBn ? 'বিজ্ঞাপন নীতিমালার ইতিহাস' : 'Ad Policy History'
            : historyMode?.kind === 'ad'
              ? `${historyMode.ad.title || historyMode.ad.target_url} — ${isBn ? 'হিস্ট্রি' : 'History'}`
              : isBn ? 'সব বিজ্ঞাপন প্লেসমেন্ট ইতিহাস' : 'All Ad Placements History'
        }
        targetTable={historyMode?.kind === 'policy' ? 'public.app_settings' : 'public.ads'}
        targetId={
          historyMode?.kind === 'policy'
            ? 'ads_config'
            : historyMode?.kind === 'ad'
              ? historyMode.ad.id
              : undefined
        }
        canRestore={canManageAds}
        factoryDefault={
          historyMode?.kind === 'policy' ? cloneSettingDefaults('ads_config') : null
        }
        refreshKey={historyRefreshKey}
        onRestoreSnapshot={handleRestoreFromHistory}
        onResetDefault={historyMode?.kind === 'policy' ? handleResetPolicyDefault : undefined}
      />
    </div>
  );
};
