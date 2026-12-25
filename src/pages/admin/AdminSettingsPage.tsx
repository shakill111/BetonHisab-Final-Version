import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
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
import { useAdminAuth } from '../../context/AdminAuthContext';
import { sanitizeAdminSafeUrl } from '../../services/adminAuthHelpers';
import {
  fetchAppSettings,
  fetchFeatureFlags,
  saveAppSetting,
  updateFeatureFlag,
} from '../../services/adminService';
import type { AppFeatureFlag, AppSettingKey, AppSettingRecord } from '../../types/admin';

type SettingsTab = 'general' | 'branding' | 'features' | 'registration' | 'maintenance';

export const AdminSettingsPage: React.FC<{ initialTab?: SettingsTab }> = ({ initialTab = 'general' }) => {
  const { i18n } = useTranslation();
  const isBn = i18n.language === 'bn';
  const { email: adminEmail, adminRole } = useAdminAuth();

  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [settingsMap, setSettingsMap] = useState<Record<string, AppSettingRecord>>({});
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const [dirty, setDirty] = useState(false);
  const [flags, setFlags] = useState<AppFeatureFlag[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingTab, setPendingTab] = useState<SettingsTab | null>(null);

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
    setDraft({ ...(settingsMap[tab]?.value ?? {}) });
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
    setTab(next);
  };

  const handleSave = async () => {
    if (tab === 'features') return;
    const settingKey = tab as AppSettingKey;

    if (settingKey === 'general') {
      const email = String(draft.support_email ?? '').trim();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        toast.error(isBn ? 'সঠিক সাপোর্ট ইমেইল দিন।' : 'Enter a valid support email address.');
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
      const color = String(draft.primary_color ?? '').trim();
      if (color && !/^#[0-9a-fA-F]{6}$/.test(color)) {
        toast.error(isBn ? 'সঠিক হেক্স রঙ কোড দিন (যেমন #B8FF35)।' : 'Use a valid 6-digit hex color (e.g. #B8FF35).');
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
      toast.success(isBn ? 'সেটিংস সংরক্ষিত হয়েছে' : 'Settings saved successfully.');
    } else {
      toast.error(res.message ?? 'Failed to save settings.');
    }
  };

  const handleToggleFlag = async (flag: AppFeatureFlag, next: boolean) => {
    const res = await updateFeatureFlag({
      featureKey: flag.feature_key,
      isEnabled: next,
      adminEmail: adminEmail ?? '',
      adminRole: adminRole ?? '',
    });
    if (res.ok && res.data) {
      setFlags((prev) => prev.map((f) => (f.feature_key === flag.feature_key ? res.data! : f)));
      toast.success(isBn ? 'ফিচার স্ট্যাটাস আপডেট হয়েছে' : `${flag.label_en} updated.`);
    } else {
      toast.error(res.message ?? 'Could not update feature flag.');
    }
  };

  const tabTitles: Record<SettingsTab, string> = {
    general: isBn ? 'সাধারণ সেটিংস' : 'General Settings',
    branding: isBn ? 'ব্র্যান্ডিং ও উপস্থিতি' : 'Branding & Identity',
    features: isBn ? 'ফিচার কন্ট্রোল' : 'Feature Controls',
    registration: isBn ? 'নিবন্ধন নীতিমালা' : 'Registration Settings',
    maintenance: isBn ? 'রক্ষণাবেক্ষণ মোড' : 'Maintenance Mode',
  };

  const lastUpdated = tab !== 'features' ? settingsMap[tab]?.updated_at : undefined;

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
            <div className="divide-y divide-[#232329]">
              {flags.map((flag) => (
                <div key={flag.feature_key} className="py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-[#F4F4F5]">
                      {isBn && flag.label_bn ? flag.label_bn : flag.label_en}
                    </p>
                    <p className="text-xs text-[#A1A1AA] mt-0.5 leading-relaxed">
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
            ) : (
              <Settings className="h-3.5 w-3.5" />
            )
          }
          iconAccent={tab === 'maintenance' ? 'amber' : tab === 'branding' ? 'blue' : 'red'}
          subtitle={
            lastUpdated
              ? `${isBn ? 'সর্বশেষ আপডেট:' : 'Last updated:'} ${new Date(lastUpdated).toLocaleString()}`
              : undefined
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
                      className="h-9 w-11 rounded-[var(--admin-radius-control)] border border-[#32323B] bg-[#141418] p-0.5 cursor-pointer shrink-0"
                    />
                    <input className="admin-input font-mono" value={String(draft.primary_color ?? '#B8FF35')} onChange={(e) => updateField('primary_color', e.target.value)} />
                  </div>
                </Field>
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
                <div className="md:col-span-2 flex items-center justify-between gap-4 rounded-[var(--admin-radius-control)] border border-[#2C2C35] bg-[#141418] px-4 py-3.5">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--admin-radius-control)] bg-[#30A46C] text-white" aria-hidden="true">
                      <UserPlus className="h-3.5 w-3.5" />
                    </span>
                    <div>
                      <p className="text-[13px] font-semibold text-[#F4F4F5]">{isBn ? 'নতুন নিবন্ধন চালু রাখুন' : 'Allow New Registrations'}</p>
                      <p className="text-xs text-[#A1A1AA] mt-0.5">{isBn ? 'বন্ধ করলে নতুন ব্যবহারকারীরা সাইন-আপ করতে পারবে না।' : 'Disable to pause public account creation.'}</p>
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
                <div className="md:col-span-2 flex items-center justify-between gap-4 rounded-[var(--admin-radius-control)] border border-[#2C2C35] bg-[#141418] px-4 py-3.5">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--admin-radius-control)] bg-[#3B82F6] text-white" aria-hidden="true">
                      <MailCheck className="h-3.5 w-3.5" />
                    </span>
                    <div>
                      <p className="text-[13px] font-semibold text-[#F4F4F5]">{isBn ? 'ইমেইল যাচাই বাধ্যতামূলক' : 'Require Email Verification'}</p>
                      <p className="text-xs text-[#A1A1AA] mt-0.5">{isBn ? 'নিরাপত্তার জন্য ইমেইল ভেরিফিকেশন চালু রাখা উচিত।' : 'Keep enabled for stronger account security.'}</p>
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
                <div className="md:col-span-2 flex items-center justify-between gap-4 rounded-[var(--admin-radius-control)] border border-[#E5484D]/55 bg-[#1B1113] px-4 py-3.5">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--admin-radius-control)] bg-[#E5484D] text-white" aria-hidden="true">
                      <AlertTriangle className="h-3.5 w-3.5" />
                    </span>
                    <div>
                      <p className="text-[13px] font-semibold text-[#F4F4F5]">{isBn ? 'রক্ষণাবেক্ষণ মোড' : 'Enable Maintenance Mode'}</p>
                      <p className="text-xs text-[#FCA5A5] mt-0.5 leading-relaxed">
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
          </div>

          <div className="mt-5 pt-4 border-t border-[#232329] flex flex-wrap items-center justify-between gap-3">
            <p className={`text-xs ${dirty ? 'text-[#F0B429]' : 'text-[#71717A]'}`}>
              {dirty
                ? isBn ? 'অসংরক্ষিত পরিবর্তন রয়েছে' : 'You have unsaved changes.'
                : isBn ? 'সব পরিবর্তন সংরক্ষিত' : 'All changes saved.'}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!dirty || saving}
                onClick={() => {
                  setDraft({ ...(settingsMap[tab]?.value ?? {}) });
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
                onClick={() => void handleSave()}
                className="admin-primary-btn inline-flex items-center gap-1.5 px-3.5 py-2"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{saving ? (isBn ? 'সংরক্ষণ হচ্ছে...' : 'Saving...') : isBn ? 'সংরক্ষণ করুন' : 'Save Changes'}</span>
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
            setTab(pendingTab);
          }
          setPendingTab(null);
        }}
        onCancel={() => setPendingTab(null)}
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
          className="h-9 w-9 shrink-0 rounded-[var(--admin-radius-control)] border border-[#32323B] bg-[#141418] object-contain p-0.5"
        />
      )}
    </div>
  );
};

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="space-y-1.5">
    <label className="block text-xs font-medium text-[#D4D4D8]">{label}</label>
    {children}
  </div>
);
