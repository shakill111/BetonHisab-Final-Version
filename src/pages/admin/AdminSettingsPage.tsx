import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpCircle,
  History,
  MailCheck,
  Palette,
  RefreshCw,
  RotateCcw,
  Save,
  Settings,
  ToggleLeft,
  UserCog,
  UserPlus,
  Wrench,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { ActionLoadingContent } from '../../components/ActionLoadingContent';
import { AdminHistoryDrawer } from '../../components/admin/AdminHistoryDrawer';
import {
  AdminCard,
  AdminConfirmDialog,
  AdminEmptyState,
  AdminErrorBanner,
  AdminLoadingRows,
  AdminPageHeader,
  AdminTabs,
  AdminToggle,
} from '../../components/admin/AdminUI';
import { ModernSelect } from '../../components/ModernSelect';
import { APP_VERSION } from '../../config/appVersion';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useOverlayHistory } from '../../context/OverlayHistoryContext';
import {
  cloneSettingDefaults,
  FACTORY_FEATURE_FLAG_DEFAULTS,
  FACTORY_SETTING_DEFAULTS,
  settingsEqualToDefault,
} from '../../data/adminDefaults';
import { sanitizeAdminSafeUrl } from '../../services/adminAuthHelpers';
import {
  fetchAppSettings,
  fetchFeatureFlags,
  saveAppSetting,
  updateFeatureFlag,
} from '../../services/adminService';
import type {
  AdminAuditLog,
  AppFeatureFlag,
  AppSettingKey,
  AppSettingRecord,
} from '../../types/admin';
import { compareSemver, isValidSemver } from '../../utils/adminOperationsHelpers';

type SettingsTab = 'general' | 'branding' | 'features' | 'registration' | 'maintenance' | 'version';

const SETTINGS_TAB_ROUTES: Record<SettingsTab, string> = {
  general: '/admin/settings',
  branding: '/admin/settings/branding',
  features: '/admin/settings/features',
  registration: '/admin/settings/registration',
  maintenance: '/admin/settings/maintenance',
  version: '/admin/settings/version',
};

const tabToSettingKey = (tab: Exclude<SettingsTab, 'features'>): AppSettingKey =>
  tab === 'version' ? 'app_version_policy' : tab;

export const AdminSettingsPage: React.FC<{ initialTab?: SettingsTab }> = ({ initialTab = 'general' }) => {
  const { i18n } = useTranslation();
  const isBn = i18n.language === 'bn';
  const location = useLocation();
  const navigate = useNavigate();
  const overlayHistory = useOverlayHistory();
  const { email: adminEmail, adminRole, can } = useAdminAuth();
  const canManageSettings = can('manage_settings');

  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [settingsMap, setSettingsMap] = useState<Record<string, AppSettingRecord>>({});
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const [dirty, setDirty] = useState(false);
  const [flags, setFlags] = useState<AppFeatureFlag[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingTab, setPendingTab] = useState<SettingsTab | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);
  const [confirmResetDefault, setConfirmResetDefault] = useState(false);
  const [confirmResetFlags, setConfirmResetFlags] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const [sRes, fRes] = await Promise.all([fetchAppSettings(), fetchFeatureFlags()]);
    if (sRes.ok && sRes.data) {
      const nextMap: Record<string, AppSettingRecord> = {};
      for (const row of sRes.data) nextMap[row.setting_key] = row;
      setSettingsMap(nextMap);
    } else if (sRes.errorCode === 'MIGRATION_REQUIRED') {
      setErrorMsg(
        isBn
          ? 'অ্যাপ সেটিংস ও ফিচার ফ্ল্যাগ চালু করতে মাইগ্রেশন ০১৮ প্রয়োগ করুন।'
          : 'Apply Migration 018 in Supabase to persist application settings and feature flags.'
      );
    } else {
      setErrorMsg(sRes.message ?? 'Failed to load settings.');
    }
    if (fRes.ok && fRes.data) setFlags(fRes.data);
    setLoading(false);
  }, [isBn]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (tab === 'features') return;
    const key = tabToSettingKey(tab);
    setDraft({ ...(settingsMap[key]?.value ?? {}) });
    setDirty(false);
  }, [settingsMap, tab]);

  const updateField = (key: string, value: unknown) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  };

  const handleRequestTab = (next: SettingsTab) => {
    if (next === tab) return;
    if (dirty && tab !== 'features') {
      setPendingTab(next);
      return;
    }
    const targetPath = SETTINGS_TAB_ROUTES[next];
    if (targetPath !== location.pathname) {
      navigate(targetPath);
    } else {
      setTab(next);
    }
  };

  const handleSave = async () => {
    if (tab === 'features') return;
    const settingKey = tabToSettingKey(tab);

    if (settingKey === 'general') {
      const email = String(draft.support_email ?? '').trim();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        toast.error(isBn ? 'সঠিক সাপোর্ট ইমেইল দিন।' : 'Enter a valid support email address.');
        return;
      }
    }
    if (settingKey === 'app_version_policy') {
      const latest = String(draft.latest_version ?? '').trim();
      const minVer = String(draft.min_supported_version ?? '').trim();
      const isEnabled = Boolean(draft.enabled);
      const isForce = Boolean(draft.force_update);
      if (isEnabled && !latest) {
        toast.error(isBn ? 'ভার্সন কন্ট্রোল চালু রাখতে Latest Version দিন।' : 'Latest Version is required when version control is enabled.');
        return;
      }
      if (isEnabled && isForce && !minVer) {
        toast.error(isBn ? 'ফোর্স আপডেট চালু রাখতে Min Supported Version দিন।' : 'Minimum Supported Version is required when force update is enabled.');
        return;
      }
      if (latest && !isValidSemver(latest)) {
        toast.error(isBn ? 'সঠিক Latest Version দিন (যেমন 1.2.0)।' : 'Enter a valid SemVer for Latest Version (e.g. 1.2.0).');
        return;
      }
      if (minVer && !isValidSemver(minVer)) {
        toast.error(isBn ? 'সঠিক Min Supported Version দিন (যেমন 1.0.0)।' : 'Enter a valid SemVer for Minimum Supported Version (e.g. 1.0.0).');
        return;
      }
      if (latest && minVer && compareSemver(minVer, latest) === 1) {
        toast.error(
          isBn
            ? 'Minimum Supported Version কখনো Latest Version-এর চেয়ে বড় হতে পারবে না।'
            : 'Minimum Supported Version cannot be higher than Latest Version.'
        );
        return;
      }
      const updateUrl = String(draft.update_url ?? '').trim();
      if (updateUrl && !sanitizeAdminSafeUrl(updateUrl, false)) {
        toast.error(isBn ? 'সঠিক Update URL দিন (https://...)।' : 'Enter a valid Update URL starting with https:// or http://.');
        return;
      }
    }
    if (settingKey === 'branding') {
      for (const urlKey of ['logo_url', 'icon_url', 'favicon_url'] as const) {
        const raw = String(draft[urlKey] ?? '').trim();
        if (raw && !sanitizeAdminSafeUrl(raw, true)) {
          toast.error(isBn ? `অবৈধ URL (${urlKey})` : `Invalid URL for ${urlKey}. Use /path or https://...`);
          return;
        }
      }
      const primaryColor = String(draft.primary_color ?? '').trim();
      if (primaryColor && !/^#[0-9a-fA-F]{6}$/.test(primaryColor)) {
        toast.error(isBn ? 'সঠিক প্রাইমারি হেক্স রঙ কোড দিন (যেমন #B8FF35)।' : 'Use a valid 6-digit hex color for Worker Accent (e.g. #B8FF35).');
        return;
      }
      const adminAccent = String(draft.admin_accent_color ?? '').trim();
      if (adminAccent && !/^#[0-9a-fA-F]{6}$/.test(adminAccent)) {
        toast.error(isBn ? 'সঠিক অ্যাডমিন অ্যাক্সেন্ট হেক্স রঙ কোড দিন (যেমন #FF303B)।' : 'Use a valid 6-digit hex color for Admin Accent (e.g. #FF303B).');
        return;
      }
    }

    setSaving(true);
    const res = await saveAppSetting({
      settingKey,
      value: draft,
      isPublic: true,
      previousValue: settingsMap[settingKey]?.value ?? null,
      adminEmail: adminEmail ?? '',
      adminRole: adminRole ?? '',
    });
    setSaving(false);
    if (res.ok && res.data) {
      setSettingsMap((prev) => ({ ...prev, [settingKey]: res.data! }));
      setDirty(false);
      setHistoryRefreshKey((k) => k + 1);
      toast.success(isBn ? 'সেটিংস সংরক্ষিত হয়েছে' : 'Settings saved successfully.');
    } else {
      toast.error(res.message ?? 'Failed to save settings.');
    }
  };

  const handleResetTabToDefault = async (): Promise<boolean> => {
    if (tab === 'features') return false;
    const settingKey = tabToSettingKey(tab);
    const defaults = cloneSettingDefaults(settingKey);
    setSaving(true);
    const res = await saveAppSetting({
      settingKey,
      value: defaults,
      isPublic: true,
      previousValue: settingsMap[settingKey]?.value ?? null,
      adminEmail: adminEmail ?? '',
      adminRole: adminRole ?? '',
      actionOverride: `setting_reset_default:${settingKey}`,
      reason: isBn
        ? 'মূল সিগনেচার ডিফল্টে রিসেট করা হয়েছে'
        : 'Reset to original BetonHisab factory defaults',
    });
    setSaving(false);
    setConfirmResetDefault(false);
    if (res.ok && res.data) {
      setSettingsMap((prev) => ({ ...prev, [settingKey]: res.data! }));
      setDraft({ ...defaults });
      setDirty(false);
      setHistoryRefreshKey((k) => k + 1);
      toast.success(
        isBn
          ? 'মূল ডিফল্ট অবস্থায় ফিরিয়ে আনা হয়েছে (হিস্ট্রিতে সংরক্ষিত)।'
          : 'Restored to original factory defaults (saved to history).'
      );
      return true;
    }
    toast.error(res.message ?? 'Failed to reset defaults.');
    return false;
  };

  const handleRestoreSettingRevision = async (log: AdminAuditLog): Promise<boolean> => {
    if (tab === 'features') {
      const featureKey = log.target_id;
      const snapshot = (log.new_value ?? null) as { is_enabled?: boolean } | null;
      if (!featureKey || typeof snapshot?.is_enabled !== 'boolean') {
        toast.error(isBn ? 'এই ভার্সনে রিস্টোর করার মতো ডেটা নেই।' : 'This revision has no restorable flag state.');
        return false;
      }
      setSaving(true);
      const res = await updateFeatureFlag({
        featureKey,
        isEnabled: snapshot.is_enabled,
        adminEmail: adminEmail ?? '',
        adminRole: adminRole ?? '',
        actionOverride: 'feature_flag_restored',
        reason: `Restored from ${new Date(log.created_at).toLocaleString()}`,
      });
      setSaving(false);
      if (res.ok && res.data) {
        setFlags((prev) => prev.map((f) => (f.feature_key === featureKey ? res.data! : f)));
        setHistoryRefreshKey((k) => k + 1);
        toast.success(isBn ? 'ফিচার ফ্ল্যাগ রিস্টোর হয়েছে।' : `Restored ${featureKey}.`);
        return true;
      }
      toast.error(res.message ?? 'Failed to restore feature flag.');
      return false;
    }

    const settingKey = tabToSettingKey(tab);
    const snapshot = (log.new_value ?? null) as Record<string, unknown> | null;
    if (!snapshot || typeof snapshot !== 'object') {
      toast.error(isBn ? 'এই ভার্সনে রিস্টোর করার মতো ডেটা নেই।' : 'This revision has no restorable snapshot.');
      return false;
    }
    setSaving(true);
    const res = await saveAppSetting({
      settingKey,
      value: snapshot,
      isPublic: true,
      previousValue: settingsMap[settingKey]?.value ?? null,
      adminEmail: adminEmail ?? '',
      adminRole: adminRole ?? '',
      actionOverride: `setting_restored:${settingKey}`,
      reason: `Restored from ${new Date(log.created_at).toLocaleString()}`,
    });
    setSaving(false);
    if (res.ok && res.data) {
      setSettingsMap((prev) => ({ ...prev, [settingKey]: res.data! }));
      setDraft({ ...snapshot });
      setDirty(false);
      setHistoryRefreshKey((k) => k + 1);
      toast.success(isBn ? 'পূর্ববর্তী ভার্সন রিস্টোর হয়েছে।' : 'Previous revision restored.');
      return true;
    }
    toast.error(res.message ?? 'Failed to restore revision.');
    return false;
  };

  const handleResetAllFlagsToDefault = async (): Promise<boolean> => {
    setSaving(true);
    let updatedCount = 0;
    let firstError: string | null = null;
    for (const flag of flags) {
      const targetVal = FACTORY_FEATURE_FLAG_DEFAULTS[flag.feature_key] ?? true;
      if (flag.is_enabled === targetVal) continue;
      const res = await updateFeatureFlag({
        featureKey: flag.feature_key,
        isEnabled: targetVal,
        adminEmail: adminEmail ?? '',
        adminRole: adminRole ?? '',
        actionOverride: 'feature_flag_reset_default',
        reason: isBn ? 'সব ফিচার ফ্ল্যাগ ডিফল্টে রিসেট করা হয়েছে' : 'Reset all feature flags to factory defaults',
      });
      if (res.ok && res.data) {
        updatedCount += 1;
        setFlags((prev) => prev.map((f) => (f.feature_key === flag.feature_key ? res.data! : f)));
      } else if (!firstError) {
        firstError = res.message ?? 'Failed to reset feature flag.';
      }
    }
    setSaving(false);
    setConfirmResetFlags(false);
    if (firstError) {
      toast.error(firstError);
      return false;
    }
    setHistoryRefreshKey((k) => k + 1);
    toast.success(
      updatedCount > 0
        ? isBn
          ? `${updatedCount}টি ফিচার ফ্ল্যাগ ডিফল্টে রিসেট হয়েছে।`
          : `Reset ${updatedCount} feature flag(s) to default.`
        : isBn
          ? 'সব ফিচার ফ্ল্যাগ আগে থেকেই ডিফল্ট অবস্থায় আছে।'
          : 'All feature flags are already at factory defaults.'
    );
    return true;
  };

  const flagToggleSeqRef = useRef<Record<string, number>>({});
  const confirmedFlagRef = useRef<Record<string, boolean>>({});

  const handleToggleFlag = async (flag: AppFeatureFlag, next: boolean) => {
    if (!(flag.feature_key in confirmedFlagRef.current)) {
      confirmedFlagRef.current[flag.feature_key] = flag.is_enabled;
    }
    const seq = (flagToggleSeqRef.current[flag.feature_key] ?? 0) + 1;
    flagToggleSeqRef.current[flag.feature_key] = seq;
    // Optimistically flip the switch immediately without waiting for network round-trip.
    setFlags((prev) =>
      prev.map((f) => (f.feature_key === flag.feature_key ? { ...f, is_enabled: next } : f))
    );

    const res = await updateFeatureFlag({
      featureKey: flag.feature_key,
      isEnabled: next,
      adminEmail: adminEmail ?? '',
      adminRole: adminRole ?? '',
    });
    if (res.ok && res.data) {
      confirmedFlagRef.current[flag.feature_key] = res.data.is_enabled;
      if (flagToggleSeqRef.current[flag.feature_key] === seq) {
        setFlags((prev) => prev.map((f) => (f.feature_key === flag.feature_key ? res.data! : f)));
        setHistoryRefreshKey((k) => k + 1);
        toast.success(isBn ? 'ফিচার স্ট্যাটাস আপডেট হয়েছে' : `${flag.label_en} updated.`);
      }
    } else {
      if (flagToggleSeqRef.current[flag.feature_key] === seq) {
        const rollback = confirmedFlagRef.current[flag.feature_key];
        setFlags((prev) =>
          prev.map((f) => (f.feature_key === flag.feature_key ? { ...f, is_enabled: rollback } : f))
        );
      }
      toast.error(res.message ?? 'Could not update feature flag.');
    }
  };

  const tabTitles: Record<SettingsTab, string> = {
    general: isBn ? 'সাধারণ সেটিংস' : 'General Settings',
    branding: isBn ? 'ব্র্যান্ডিং ও উপস্থিতি' : 'Branding & Identity',
    features: isBn ? 'ফিচার কন্ট্রোল' : 'Feature Controls',
    registration: isBn ? 'নিবন্ধন নীতিমালা' : 'Registration Settings',
    maintenance: isBn ? 'রক্ষণাবেক্ষণ মোড' : 'Maintenance Mode',
    version: isBn ? 'ভার্সন কন্ট্রোল ও ফোর্স আপডেট' : 'App Version & Force Update',
  };

  const activeSettingKey = tab !== 'features' ? tabToSettingKey(tab) : null;
  const lastUpdated = activeSettingKey ? settingsMap[activeSettingKey]?.updated_at : undefined;
  const isAtFactoryDefault = activeSettingKey
    ? settingsEqualToDefault(activeSettingKey, draft)
    : false;
  const nonDefaultFlagCount = flags.filter(
    (f) => f.is_enabled !== (FACTORY_FEATURE_FLAG_DEFAULTS[f.feature_key] ?? true)
  ).length;

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title={isBn ? 'অ্যাপ্লিকেশন সেটিংস' : 'Application Settings'}
        icon={<Settings className="h-4.5 w-4.5" />}
        iconAccent="red"
        description={
          isBn
            ? 'সাধারণ কনফিগারেশন, ব্র্যান্ডিং, ফিচার কন্ট্রোল, নিবন্ধন ও রক্ষণাবেক্ষণ মোড।'
            : 'Centralized platform configuration saved directly to public.app_settings and public.app_feature_flags.'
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

      {errorMsg && (
        <AdminErrorBanner
          variant="warning"
          title={isBn ? 'ডাটাবেস কনফিগারেশন প্রয়োজন' : 'Setup Required'}
          message={errorMsg}
        />
      )}

      <AdminTabs
        items={[
          { key: 'general', label: isBn ? 'সাধারণ' : 'General', icon: <Settings className="h-3.5 w-3.5" /> },
          { key: 'branding', label: isBn ? 'ব্র্যান্ডিং' : 'Branding', icon: <Palette className="h-3.5 w-3.5" /> },
          { key: 'features', label: isBn ? 'ফিচার কন্ট্রোল' : 'Features', count: flags.length || undefined, icon: <ToggleLeft className="h-3.5 w-3.5" /> },
          { key: 'registration', label: isBn ? 'নিবন্ধন' : 'Registration', icon: <UserCog className="h-3.5 w-3.5" /> },
          { key: 'maintenance', label: isBn ? 'রক্ষণাবেক্ষণ' : 'Maintenance', icon: <Wrench className="h-3.5 w-3.5" /> },
          { key: 'version', label: isBn ? 'ভার্সন ও আপডেট' : 'App Version', icon: <ArrowUpCircle className="h-3.5 w-3.5" /> },
        ]}
        activeKey={tab}
        onChange={(k) => handleRequestTab(k as SettingsTab)}
      />

      {loading ? (
        <AdminCard>
          <AdminLoadingRows rows={5} />
        </AdminCard>
      ) : tab === 'features' ? (
        <AdminCard
          title={isBn ? 'ফিচার ফ্ল্যাগস' : 'Feature Controls'}
          icon={<ToggleLeft className="h-3.5 w-3.5" />}
          iconAccent="blue"
          subtitle={
            isBn
              ? 'কোনো ফিচার বন্ধ করলেও পুরনো ডেটা মুছে যাবে না বা হিসাব নষ্ট হবে না।'
              : 'Disabling a feature never deletes historical records or corrupts calculations.'
          }
          right={
            <div className="flex flex-wrap items-center gap-2">
              {canManageSettings && flags.length > 0 && (
                <button
                  type="button"
                  disabled={saving || nonDefaultFlagCount === 0}
                  onClick={() => setConfirmResetFlags(true)}
                  className="admin-secondary-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{isBn ? 'সব চালু করুন' : 'Reset Defaults'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setHistoryOpen(true)}
                className="admin-secondary-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs"
              >
                <History className="h-3.5 w-3.5" />
                <span>{isBn ? 'হিস্ট্রি' : 'History'}</span>
              </button>
            </div>
          }
        >
          {flags.length === 0 ? (
            <AdminEmptyState
              icon={<ToggleLeft className="h-4 w-4" />}
              title={isBn ? 'কোনো ফিচার ফ্ল্যাগ পাওয়া যায়নি' : 'No feature flags found'}
              description={
                isBn
                  ? 'মাইগ্রেশন ০১৮ প্রয়োগ করলে ডিফল্ট ফিচার ফ্ল্যাগগুলো স্বয়ংক্রিয়ভাবে যুক্ত হবে।'
                  : 'Apply Migration 018 in Supabase to seed and manage platform feature flags.'
              }
            />
          ) : (
            <div className="divide-y divide-[var(--admin-border)]">
              {flags.map((flag) => (
                <div key={flag.feature_key} className="py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-[var(--admin-text)]">
                      {isBn && flag.label_bn ? flag.label_bn : flag.label_en}
                    </p>
                    <p className="text-xs text-[var(--admin-text-secondary)] mt-0.5 leading-relaxed">
                      {isBn && flag.description_bn ? flag.description_bn : flag.description_en}
                    </p>
                  </div>
                  <AdminToggle
                    checked={flag.is_enabled}
                    onChange={(next) => void handleToggleFlag(flag, next)}
                    label={flag.label_en}
                  />
                </div>
              ))}
            </div>
          )}
        </AdminCard>
      ) : (
        <AdminCard
          title={tabTitles[tab]}
          icon={
            tab === 'branding' ? (
              <Palette className="h-3.5 w-3.5" />
            ) : tab === 'registration' ? (
              <UserCog className="h-3.5 w-3.5" />
            ) : tab === 'maintenance' ? (
              <Wrench className="h-3.5 w-3.5" />
            ) : tab === 'version' ? (
              <ArrowUpCircle className="h-3.5 w-3.5" />
            ) : (
              <Settings className="h-3.5 w-3.5" />
            )
          }
          iconAccent={tab === 'maintenance' ? 'amber' : tab === 'branding' ? 'blue' : tab === 'version' ? 'green' : 'red'}
          subtitle={
            lastUpdated
              ? `${isBn ? 'সর্বশেষ আপডেট:' : 'Last updated:'} ${new Date(lastUpdated).toLocaleString()}`
              : undefined
          }
          right={
            <div className="flex flex-wrap items-center gap-2">
              {canManageSettings && (
                <button
                  type="button"
                  disabled={saving || isAtFactoryDefault}
                  onClick={() => setConfirmResetDefault(true)}
                  className="admin-secondary-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{isBn ? 'মূল ডিফল্টে রিসেট' : 'Reset Default'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setHistoryOpen(true)}
                className="admin-secondary-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs"
              >
                <History className="h-3.5 w-3.5" />
                <span>{isBn ? 'হিস্ট্রি' : 'History'}</span>
              </button>
            </div>
          }
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {tab === 'general' && (
              <>
                <Field label={isBn ? 'অ্যাপের নাম' : 'Application Name'}>
                  <input className="admin-input" value={String(draft.app_name ?? '')} onChange={(e) => updateField('app_name', e.target.value)} />
                </Field>
                <Field label={isBn ? 'সাপোর্ট ইমেইল' : 'Support Email'}>
                  <input type="email" className="admin-input" value={String(draft.support_email ?? '')} onChange={(e) => updateField('support_email', e.target.value)} />
                </Field>
                <Field label={isBn ? 'যোগাযোগের নম্বর' : 'Contact Phone'}>
                  <input className="admin-input" value={String(draft.contact_phone ?? '')} onChange={(e) => updateField('contact_phone', e.target.value)} placeholder="+880..." />
                </Field>
                <Field label={isBn ? 'টাইমজোন' : 'Timezone'}>
                  <input className="admin-input" value={String(draft.timezone ?? 'Asia/Dhaka')} onChange={(e) => updateField('timezone', e.target.value)} />
                </Field>
                <Field label={isBn ? 'কারেন্সি' : 'Default Currency'}>
                  <input className="admin-input" value={String(draft.default_currency ?? 'BDT')} onChange={(e) => updateField('default_currency', e.target.value)} />
                </Field>
                <div className="md:col-span-2 grid grid-cols-2 gap-3">
                  <Field label={isBn ? 'ডিফল্ট ভাষা' : 'Default Language'}>
                    <ModernSelect
                      variant="admin"
                      ariaLabel={isBn ? 'ডিফল্ট ভাষা' : 'Default Language'}
                      value={String(draft.default_language ?? 'bn')}
                      onChange={(val) => updateField('default_language', val)}
                      options={[
                        { value: 'bn', label: 'বাংলা (bn)' },
                        { value: 'en', label: 'English (en)' },
                      ]}
                      menuMinWidth={160}
                    />
                  </Field>
                  <Field label={isBn ? 'সার্ভিস স্ট্যাটাস' : 'Application Status'}>
                    <ModernSelect
                      variant="admin"
                      ariaLabel={isBn ? 'সার্ভিস স্ট্যাটাস' : 'Application Status'}
                      value={String(draft.app_status ?? 'operational')}
                      onChange={(val) => updateField('app_status', val)}
                      options={[
                        { value: 'operational', label: isBn ? 'সচল (Operational)' : 'Operational' },
                        { value: 'degraded', label: isBn ? 'ধীরগতি (Degraded)' : 'Degraded' },
                        { value: 'maintenance', label: isBn ? 'রক্ষণাবেক্ষণ' : 'Maintenance' },
                      ]}
                      menuMinWidth={180}
                    />
                  </Field>
                </div>
                <div className="md:col-span-2 grid grid-cols-2 gap-3">
                  <Field label={isBn ? 'তারিখ ফরম্যাট' : 'Date Format'}>
                    <ModernSelect
                      variant="admin"
                      ariaLabel={isBn ? 'তারিখ ফরম্যাট' : 'Date Format'}
                      value={String(draft.date_format ?? 'YYYY-MM-DD')}
                      onChange={(val) => updateField('date_format', val)}
                      options={[
                        { value: 'YYYY-MM-DD', label: 'YYYY-MM-DD' },
                        { value: 'DD/MM/YYYY', label: 'DD/MM/YYYY' },
                        { value: 'DD MMM YYYY', label: 'DD MMM YYYY' },
                      ]}
                      menuMinWidth={160}
                    />
                  </Field>
                  <Field label={isBn ? 'সংখ্যা ফরম্যাট' : 'Number Format'}>
                    <ModernSelect
                      variant="admin"
                      ariaLabel={isBn ? 'সংখ্যা ফরম্যাট' : 'Number Format'}
                      value={String(draft.number_format ?? 'en-BD')}
                      onChange={(val) => updateField('number_format', val)}
                      options={[
                        { value: 'en-BD', label: 'Bangladesh (en-BD)' },
                        { value: 'bn-BD', label: 'বাংলা (bn-BD)' },
                        { value: 'en-US', label: 'International (en-US)' },
                      ]}
                      menuMinWidth={180}
                    />
                  </Field>
                </div>
                <div className="md:col-span-2">
                  <Field label={isBn ? 'অ্যাপ বিবরণ' : 'Description'}>
                    <textarea rows={2} className="admin-input resize-none" value={String(draft.description ?? '')} onChange={(e) => updateField('description', e.target.value)} />
                  </Field>
                </div>
              </>
            )}

            {tab === 'branding' && (
              <>
                <Field label={isBn ? 'ব্র্যান্ড নাম' : 'Brand Wordmark'}>
                  <input className="admin-input" value={String(draft.brand_text ?? '')} onChange={(e) => updateField('brand_text', e.target.value)} />
                </Field>
                <Field label={isBn ? 'ফুটার টেক্সট' : 'Footer Text'}>
                  <input className="admin-input" value={String(draft.footer_text ?? '')} onChange={(e) => updateField('footer_text', e.target.value)} />
                </Field>
                <Field label={isBn ? 'লোগো URL' : 'Logo URL'}>
                  <BrandingUrlInput value={String(draft.logo_url ?? '')} placeholder="/brand-logo.png or https://..." onChange={(v) => updateField('logo_url', v)} />
                </Field>
                <Field label={isBn ? 'অ্যাপ আইকন URL' : 'App Icon URL'}>
                  <BrandingUrlInput value={String(draft.icon_url ?? '')} placeholder="/pwa-192x192.png or https://..." onChange={(v) => updateField('icon_url', v)} />
                </Field>
                <Field label={isBn ? 'ফ্যাভিকন URL' : 'Favicon URL'}>
                  <BrandingUrlInput value={String(draft.favicon_url ?? '')} placeholder="/icon.svg or https://..." onChange={(v) => updateField('favicon_url', v)} />
                </Field>
                <Field label={isBn ? 'শ্রমিক অ্যাপের প্রাইমারি রঙ' : 'Worker App Accent'}>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label={isBn ? 'রঙ নির্বাচন' : 'Pick accent color'}
                      value={/^#[0-9a-fA-F]{6}$/.test(String(draft.primary_color ?? '')) ? String(draft.primary_color) : '#B8FF35'}
                      onChange={(e) => updateField('primary_color', e.target.value.toUpperCase())}
                      className="h-9 w-11 rounded-[var(--admin-radius-control)] border border-[var(--admin-border-strong)] bg-[var(--admin-card)] p-0.5 cursor-pointer shrink-0"
                    />
                    <input className="admin-input font-mono" value={String(draft.primary_color ?? '#B8FF35')} onChange={(e) => updateField('primary_color', e.target.value)} />
                  </div>
                </Field>
                <Field label={isBn ? 'অ্যাডমিন প্যানেল অ্যাক্সেন্ট রঙ' : 'Admin Panel Accent'}>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label={isBn ? 'অ্যাডমিন রঙ নির্বাচন' : 'Pick admin accent color'}
                      value={/^#[0-9a-fA-F]{6}$/.test(String(draft.admin_accent_color ?? '')) ? String(draft.admin_accent_color) : '#FF303B'}
                      onChange={(e) => updateField('admin_accent_color', e.target.value.toUpperCase())}
                      className="h-9 w-11 rounded-[var(--admin-radius-control)] border border-[var(--admin-border-strong)] bg-[var(--admin-card)] p-0.5 cursor-pointer shrink-0"
                    />
                    <input className="admin-input font-mono" value={String(draft.admin_accent_color ?? '#FF303B')} onChange={(e) => updateField('admin_accent_color', e.target.value)} />
                  </div>
                </Field>
                <div className="md:col-span-2 rounded-[var(--admin-radius-control)] border border-[var(--admin-border-strong)] bg-[var(--admin-card)] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <p className="text-xs font-semibold text-[var(--admin-text)]">
                      {isBn ? 'মূল সিগনেচার ডিজাইন সিস্টেম (Original Default)' : 'Original BetonHisab Signature Theme'}
                    </p>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--admin-text-secondary)] font-mono">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="h-3.5 w-3.5 rounded-sm border border-white/25"
                          style={{ backgroundColor: String(FACTORY_SETTING_DEFAULTS.branding.primary_color) }}
                          aria-hidden="true"
                        />
                        Worker: {String(FACTORY_SETTING_DEFAULTS.branding.primary_color)}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="h-3.5 w-3.5 rounded-sm border border-white/25"
                          style={{ backgroundColor: String(FACTORY_SETTING_DEFAULTS.branding.admin_accent_color) }}
                          aria-hidden="true"
                        />
                        Admin: {String(FACTORY_SETTING_DEFAULTS.branding.admin_accent_color)}
                      </span>
                      <span className={isAtFactoryDefault ? 'text-[var(--admin-success)] font-sans font-semibold' : 'text-[var(--admin-warning)] font-sans font-semibold'}>
                        {isAtFactoryDefault
                          ? isBn ? 'মূল ডিফল্ট সক্রিয়' : 'Using Original Default'
                          : isBn ? 'কাস্টমাইজড' : 'Customized'}
                      </span>
                    </div>
                  </div>
                  {canManageSettings && (
                    <button
                      type="button"
                      disabled={saving || isAtFactoryDefault}
                      onClick={() => setConfirmResetDefault(true)}
                      className="btn-xs inline-flex items-center gap-1.5 rounded-[var(--admin-radius-control)] admin-press bg-[#F59E0B] px-3 py-1.5 font-bold text-[#07080A] hover:bg-[#FBBF24] transition-colors disabled:opacity-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>{isBn ? 'মূল থিম ফিরিয়ে আনুন' : 'Restore Signature Default'}</span>
                    </button>
                  )}
                </div>
                <Field label={isBn ? 'লগইন ঘোষণা (EN)' : 'Login Announcement (EN)'}>
                  <input className="admin-input" value={String(draft.login_announcement_en ?? '')} onChange={(e) => updateField('login_announcement_en', e.target.value)} />
                </Field>
                <Field label={isBn ? 'লগইন ঘোষণা (BN)' : 'Login Announcement (BN)'}>
                  <input className="admin-input" value={String(draft.login_announcement_bn ?? '')} onChange={(e) => updateField('login_announcement_bn', e.target.value)} />
                </Field>
              </>
            )}

            {tab === 'registration' && (
              <>
                <div className="md:col-span-2 flex items-center justify-between gap-4 rounded-[var(--admin-radius-control)] border border-[var(--admin-border-strong)] bg-[var(--admin-card)] px-4 py-3.5">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--admin-radius-control)] admin-shimmer-badge bg-gradient-to-b from-[#10B981] to-[#047857] text-white dark:from-[#34D399] dark:to-[#059669] dark:text-[#07080A] border border-white/20" aria-hidden="true">
                      <UserPlus className="h-3.5 w-3.5" />
                    </span>
                    <div>
                      <p className="text-[13px] font-semibold text-[var(--admin-text)]">{isBn ? 'নতুন নিবন্ধন চালু রাখুন' : 'Allow New Registrations'}</p>
                      <p className="text-xs text-[var(--admin-text-secondary)] mt-0.5">{isBn ? 'বন্ধ করলে নতুন ব্যবহারকারীরা সাইন-আপ করতে পারবে না।' : 'Disable to pause public account creation.'}</p>
                    </div>
                  </div>
                  <AdminToggle
                    checked={Boolean(draft.signup_enabled)}
                    onChange={(v) => {
                      setDraft((prev) => ({
                        ...prev,
                        signup_enabled: v,
                        restriction_mode: !v ? 'closed' : prev.restriction_mode === 'closed' ? 'open' : (prev.restriction_mode ?? 'open'),
                      }));
                      setDirty(true);
                    }}
                  />
                </div>
                <div className="md:col-span-2 flex items-center justify-between gap-4 rounded-[var(--admin-radius-control)] border border-[var(--admin-border-strong)] bg-[var(--admin-card)] px-4 py-3.5">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--admin-radius-control)] admin-shimmer-badge bg-gradient-to-b from-[#38BDF8] to-[#0284C7] text-white dark:from-[#7DD3FC] dark:to-[#0EA5E9] dark:text-[#07080A] border border-white/20" aria-hidden="true">
                      <MailCheck className="h-3.5 w-3.5" />
                    </span>
                    <div>
                      <p className="text-[13px] font-semibold text-[var(--admin-text)]">{isBn ? 'ইমেইল যাচাই বাধ্যতামূলক' : 'Require Email Verification'}</p>
                      <p className="text-xs text-[var(--admin-text-secondary)] mt-0.5">{isBn ? 'নিরাপত্তার জন্য ইমেইল ভেরিফিকেশন চালু রাখা উচিত।' : 'Keep enabled for stronger account security.'}</p>
                    </div>
                  </div>
                  <AdminToggle checked={Boolean(draft.require_email_verification)} onChange={(v) => updateField('require_email_verification', v)} />
                </div>
                <Field label={isBn ? 'নিবন্ধন সীমা মোড' : 'Restriction Mode'}>
                  <ModernSelect
                    variant="admin"
                    ariaLabel={isBn ? 'নিবন্ধন সীমা মোড' : 'Restriction Mode'}
                    value={String(draft.restriction_mode ?? 'open')}
                    onChange={(val) => {
                      setDraft((prev) => ({
                        ...prev,
                        restriction_mode: val,
                        signup_enabled: val === 'closed' ? false : prev.signup_enabled ?? true,
                      }));
                      setDirty(true);
                    }}
                    options={[
                      { value: 'open', label: isBn ? 'উন্মুক্ত (Open)' : 'Open' },
                      { value: 'invite_only', label: isBn ? 'শুধু আমন্ত্রণ (Invite Only)' : 'Invite Only' },
                      { value: 'closed', label: isBn ? 'বন্ধ (Closed)' : 'Closed' },
                    ]}
                    menuMinWidth={200}
                  />
                </Field>
                <div className="hidden md:block" />
                <Field label={isBn ? 'নিবন্ধন নোটিশ (EN)' : 'Registration Notice (EN)'}>
                  <input className="admin-input" value={String(draft.notice_en ?? '')} onChange={(e) => updateField('notice_en', e.target.value)} />
                </Field>
                <Field label={isBn ? 'নিবন্ধন নোটিশ (BN)' : 'Registration Notice (BN)'}>
                  <input className="admin-input" value={String(draft.notice_bn ?? '')} onChange={(e) => updateField('notice_bn', e.target.value)} />
                </Field>
              </>
            )}

            {tab === 'maintenance' && (
              <>
                <div className="md:col-span-2 flex items-center justify-between gap-4 rounded-[var(--admin-radius-control)] border border-[var(--admin-banner-error-border)] bg-[var(--admin-banner-error-bg)] px-4 py-3.5">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--admin-radius-control)] admin-shimmer-badge bg-gradient-to-b from-[#FF3B57] to-[#D91632] text-white border border-white/20" aria-hidden="true">
                      <AlertTriangle className="h-3.5 w-3.5" />
                    </span>
                    <div>
                      <p className="text-[13px] font-semibold text-[var(--admin-text)]">{isBn ? 'রক্ষণাবেক্ষণ মোড' : 'Enable Maintenance Mode'}</p>
                      <p className="text-xs text-[var(--admin-error)] mt-0.5 leading-relaxed">
                        {isBn
                          ? 'চালু করলে সাধারণ ব্যবহারকারীরা রক্ষণাবেক্ষণ বার্তা দেখবেন; অনুমোদিত অ্যাডমিনরা প্রবেশ করতে পারবেন।'
                          : 'Shows a maintenance notice to ordinary users while exempting authorized admins. No data or sessions are deleted.'}
                      </p>
                    </div>
                  </div>
                  <AdminToggle checked={Boolean(draft.enabled)} onChange={(v) => updateField('enabled', v)} />
                </div>
                <Field label={isBn ? 'শুরুর সময়' : 'Scheduled Start'}>
                  <input type="datetime-local" className="admin-input" value={String(draft.start_at ?? '')} onChange={(e) => updateField('start_at', e.target.value)} />
                </Field>
                <Field label={isBn ? 'শেষের সময়' : 'Scheduled End'}>
                  <input type="datetime-local" className="admin-input" value={String(draft.end_at ?? '')} onChange={(e) => updateField('end_at', e.target.value)} />
                </Field>
                <div className="md:col-span-2">
                  <Field label={isBn ? 'বার্তা (English)' : 'Maintenance Message (EN)'}>
                    <textarea rows={2} className="admin-input resize-none" value={String(draft.message_en ?? '')} onChange={(e) => updateField('message_en', e.target.value)} />
                  </Field>
                </div>
                <div className="md:col-span-2">
                  <Field label={isBn ? 'বার্তা (বাংলা)' : 'Maintenance Message (BN)'}>
                    <textarea rows={2} className="admin-input resize-none" value={String(draft.message_bn ?? '')} onChange={(e) => updateField('message_bn', e.target.value)} />
                  </Field>
                </div>
              </>
            )}
            {tab === 'version' && (
              <>
                <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-4 rounded-[var(--admin-radius-control)] border border-[var(--admin-border-strong)] bg-[var(--admin-card)] px-4 py-3.5">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--admin-radius-control)] admin-shimmer-badge bg-gradient-to-b from-[#10B981] to-[#047857] text-white dark:from-[#34D399] dark:to-[#059669] dark:text-[#07080A] border border-white/20" aria-hidden="true">
                      <ArrowUpCircle className="h-3.5 w-3.5" />
                    </span>
                    <div>
                      <p className="text-[13px] font-semibold text-[var(--admin-text)]">
                        {isBn ? 'ভার্সন গেট ও আপডেট নোটিশ চালু করুন' : 'Enable Version Check Policy'}
                      </p>
                      <p className="text-xs text-[var(--admin-text-secondary)] mt-0.5 tabular-nums">
                        {isBn
                          ? `চলমান অ্যাপ ভার্সন: v${APP_VERSION} · মাইগ্রেশন ০২২ প্রয়োজন।`
                          : `Running app version: v${APP_VERSION} · Backed by app_version_policy (Migration 022).`}
                      </p>
                    </div>
                  </div>
                  <AdminToggle checked={Boolean(draft.enabled)} onChange={(v) => updateField('enabled', v)} />
                </div>

                <div className="md:col-span-2 flex items-center justify-between gap-4 rounded-[var(--admin-radius-control)] border border-[var(--admin-banner-error-border)] bg-[var(--admin-banner-error-bg)] px-4 py-3.5">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--admin-radius-control)] admin-shimmer-badge bg-gradient-to-b from-[#FF3B57] to-[#D91632] text-white border border-white/20" aria-hidden="true">
                      <AlertTriangle className="h-3.5 w-3.5" />
                    </span>
                    <div>
                      <p className="text-[13px] font-semibold text-[var(--admin-text)]">
                        {isBn ? 'ফোর্স আপডেট (বাধ্যতামূলক)' : 'Force Update (Blocking)'}
                      </p>
                      <p className="text-xs text-[var(--admin-error)] mt-0.5 leading-relaxed">
                        {isBn
                          ? 'চালু করলে নিচে উল্লিখিত সর্বনিম্ন ভার্সনের পুরনো অ্যাপ ব্যবহারকারীদের আপডেট না করা পর্যন্ত ব্লক করবে (অ্যাডমিন ও লগইন রাউট সুরক্ষিত থাকবে)।'
                          : 'Blocks worker screens when current version is below Minimum Supported Version. /admin, /login, and /privacy-policy are never blocked.'}
                      </p>
                    </div>
                  </div>
                  <AdminToggle checked={Boolean(draft.force_update)} onChange={(v) => updateField('force_update', v)} />
                </div>

                <Field label={isBn ? 'সর্বশেষ ভার্সন (Latest SemVer)' : 'Latest Version (SemVer)'}>
                  <input
                    className="admin-input font-mono"
                    placeholder="1.0.0"
                    value={String(draft.latest_version ?? '1.0.0')}
                    onChange={(e) => updateField('latest_version', e.target.value)}
                  />
                </Field>
                <Field label={isBn ? 'সর্বনিম্ন সমর্থিত ভার্সন (Min Supported)' : 'Minimum Supported Version'}>
                  <input
                    className="admin-input font-mono"
                    placeholder="1.0.0"
                    value={String(draft.min_supported_version ?? '1.0.0')}
                    onChange={(e) => updateField('min_supported_version', e.target.value)}
                  />
                </Field>
                <div className="md:col-span-2">
                  <Field label={isBn ? 'আপডেট লিংক (ঐচ্ছিক https://)' : 'Update URL (Optional https:// Play Store / APK)'}>
                    <input
                      className="admin-input"
                      placeholder="https://play.google.com/store/apps/details?id=..."
                      value={String(draft.update_url ?? '')}
                      onChange={(e) => updateField('update_url', e.target.value)}
                    />
                  </Field>
                </div>
                <div className="md:col-span-2">
                  <Field label={isBn ? 'আপডেট বার্তা (English)' : 'Update Message (EN)'}>
                    <textarea
                      rows={2}
                      className="admin-input resize-none"
                      value={String(draft.message_en ?? '')}
                      onChange={(e) => updateField('message_en', e.target.value)}
                    />
                  </Field>
                </div>
                <div className="md:col-span-2">
                  <Field label={isBn ? 'আপডেট বার্তা (বাংলা)' : 'Update Message (BN)'}>
                    <textarea
                      rows={2}
                      className="admin-input resize-none"
                      value={String(draft.message_bn ?? '')}
                      onChange={(e) => updateField('message_bn', e.target.value)}
                    />
                  </Field>
                </div>
              </>
            )}
          </div>

          <div className="mt-5 pt-4 border-t border-[var(--admin-border)] flex flex-wrap items-center justify-between gap-3">
            <p className={`text-xs ${dirty ? 'text-[var(--admin-warning)]' : 'text-[var(--admin-text-muted)]'}`}>
              {dirty
                ? isBn ? 'অসংরক্ষিত পরিবর্তন রয়েছে' : 'You have unsaved changes.'
                : isBn ? 'সব পরিবর্তন সংরক্ষিত' : 'All changes saved.'}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!dirty || saving}
                onClick={() => {
                  const key = tabToSettingKey(tab);
                  setDraft({ ...(settingsMap[key]?.value ?? {}) });
                  setDirty(false);
                }}
                className="admin-secondary-btn inline-flex items-center gap-1.5 px-3.5 py-2"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{isBn ? 'বাতিল' : 'Reset'}</span>
              </button>
              <button
                type="button"
                disabled={!dirty || saving}
                aria-busy={saving}
                onClick={() => void handleSave()}
                className={`admin-primary-btn inline-flex items-center justify-center gap-1.5 px-3.5 py-2 ${
                  saving ? 'btn-loading-active' : ''
                }`}
              >
                <ActionLoadingContent
                  loading={saving}
                  loadingText={isBn ? 'সংরক্ষণ হচ্ছে' : 'Saving'}
                  spinnerClassName="w-3.5 h-3.5"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isBn ? 'সংরক্ষণ করুন' : 'Save Changes'}</span>
                </ActionLoadingContent>
              </button>
            </div>
          </div>
        </AdminCard>
      )}
      <AdminConfirmDialog
        open={Boolean(pendingTab)}
        title={isBn ? 'অসংরক্ষিত পরিবর্তন বাতিল করবেন?' : 'Discard unsaved changes?'}
        description={
          isBn
            ? 'অন্য ট্যাবে গেলে আপনার বর্তমান পরিবর্তনগুলো হারিয়ে যাবে।'
            : 'Switching tabs now will discard your unsaved edits on this page.'
        }
        confirmLabel={isBn ? 'পরিবর্তন বাদ দিন' : 'Discard & Switch'}
        cancelLabel={isBn ? 'এখানে থাকুন' : 'Stay Here'}
        danger
        onConfirm={() => {
          if (pendingTab) {
            setDirty(false);
            const targetPath = SETTINGS_TAB_ROUTES[pendingTab];
            if (targetPath !== location.pathname) {
              overlayHistory?.prepareRouteExit();
              navigate(targetPath, { replace: true });
            } else {
              setTab(pendingTab);
            }
          }
          setPendingTab(null);
        }}
        onCancel={() => setPendingTab(null)}
      />

      <AdminConfirmDialog
        open={confirmResetDefault}
        title={isBn ? 'মূল সিগনেচার ডিফল্টে রিসেট করবেন?' : 'Reset to Original Default?'}
        description={
          isBn
            ? `"${tabTitles[tab]}" সেকশনের সব মান মূল BetonHisab ফ্যাক্টরি ডিফল্টে ফিরে যাবে। আগের সব পরিবর্তন হিস্ট্রিতে নিরাপদ থাকবে এবং চাইলে আবার রিস্টোর করতে পারবেন।`
            : `All fields in "${tabTitles[tab]}" will revert to original BetonHisab factory defaults. Your current values stay recorded in history so you can revert anytime.`
        }
        confirmLabel={isBn ? 'হ্যাঁ, রিসেট করুন' : 'Reset to Default'}
        cancelLabel={isBn ? 'বাতিল' : 'Cancel'}
        danger
        busy={saving}
        onConfirm={() => void handleResetTabToDefault()}
        onCancel={() => setConfirmResetDefault(false)}
      />

      <AdminConfirmDialog
        open={confirmResetFlags}
        title={isBn ? 'সব ফিচার ফ্ল্যাগ ডিফল্টে চালু করবেন?' : 'Reset All Feature Flags?'}
        description={
          isBn
            ? `${nonDefaultFlagCount}টি পরিবর্তিত ফিচার ফ্ল্যাগ মূল ডিফল্ট (চালু) অবস্থায় ফিরিয়ে আনা হবে।`
            : `${nonDefaultFlagCount} modified feature flag(s) will be restored to their factory default (enabled) state.`
        }
        confirmLabel={isBn ? 'সব রিসেট করুন' : 'Reset All Flags'}
        cancelLabel={isBn ? 'বাতিল' : 'Cancel'}
        danger={false}
        busy={saving}
        onConfirm={() => void handleResetAllFlagsToDefault()}
        onCancel={() => setConfirmResetFlags(false)}
      />

      <AdminHistoryDrawer
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title={`${tabTitles[tab]} — ${isBn ? 'পরিবর্তনের ইতিহাস' : 'Revision History'}`}
        targetTable={tab === 'features' ? 'public.app_feature_flags' : 'public.app_settings'}
        targetId={tab === 'features' ? undefined : tabToSettingKey(tab)}
        canRestore={canManageSettings}
        factoryDefault={
          tab === 'features'
            ? FACTORY_FEATURE_FLAG_DEFAULTS
            : cloneSettingDefaults(tabToSettingKey(tab))
        }
        factoryDefaultLabel={
          tab === 'branding'
            ? isBn
              ? 'মূল সিগনেচার থিম: Worker #B8FF35 · Admin #FF303B'
              : 'Original signature theme: Worker #B8FF35 · Admin #FF303B'
            : undefined
        }
        refreshKey={historyRefreshKey}
        onRestoreSnapshot={handleRestoreSettingRevision}
        onResetDefault={
          tab === 'features' ? handleResetAllFlagsToDefault : handleResetTabToDefault
        }
      />
    </div>
  );
};

const BrandingUrlInput: React.FC<{
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
}> = ({ value, placeholder, onChange }) => {
  const safeUrl = value.trim() ? sanitizeAdminSafeUrl(value, true) : '';
  return (
    <div className="flex items-center gap-2">
      <input
        className="admin-input flex-1 min-w-0"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
      {safeUrl && (
        <img
          src={safeUrl}
          alt=""
          className="h-9 w-9 shrink-0 rounded-[var(--admin-radius-control)] border border-[var(--admin-border-strong)] bg-[var(--admin-card)] object-contain p-0.5"
        />
      )}
    </div>
  );
};

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="space-y-1.5">
    <label className="block text-xs font-medium text-[var(--admin-text-secondary)]">{label}</label>
    {children}
  </div>
);
