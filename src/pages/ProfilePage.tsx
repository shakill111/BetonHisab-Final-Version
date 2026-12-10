import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  BarChart3,
  Bell,
  CalendarCheck,
  CalendarHeart,
  ChevronRight,
  Eye,
  EyeOff,
  FileLock2,
  Globe,
  Headphones,
  KeyRound,
  LogOut,
  Pencil,
  PhoneCall,
  SunMoon,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { BottomSheet } from '../components/BottomSheet';
import { DigitalIdCard } from '../components/DigitalIdCard';
import { DocumentWalletSection } from '../components/DocumentWalletSection';
import { HolidayAdjustmentsModal } from '../components/HolidayAdjustmentsModal';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { ThemeToggle } from '../components/ThemeToggle';
import { useApp } from '../context/AppContext';
import { calculateHourlyOtRate } from '../utils/calculations';
import { formatCurrencyBDT, formatNumberLocalized, toBengaliDigits } from '../utils/dateHelpers';

const ProfileSkeleton: React.FC = () => (
  <div className="space-y-4 animate-pulse" aria-hidden="true">
    <div className="h-56 rounded-3xl bg-[var(--bg-surface-2)]" />
    <div className="h-44 rounded-3xl bg-[var(--bg-surface-2)]" />
    <div className="h-52 rounded-3xl bg-[var(--bg-surface-2)]" />
  </div>
);

interface ToggleSwitchProps {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

const ToggleSwitchRow: React.FC<ToggleSwitchProps> = ({
  id,
  label,
  description,
  checked,
  onChange,
}) => (
  <div className="flex min-h-[56px] items-center justify-between gap-3 px-2 py-2">
    <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
      <p className="text-sm font-semibold text-[var(--text-primary)]">{label}</p>
      <p className="mt-0.5 text-xs text-[var(--text-muted)]">{description}</p>
    </label>
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors focus:outline-none ${
        checked ? 'bg-[#75E900] dark:bg-[#B8FF35]' : 'bg-[var(--border-strong)]'
      }`}
    >
      <span
        className={`inline-block h-5 w-5 transform rounded-full shadow-sm transition-transform ${
          checked ? 'translate-x-6 bg-white dark:bg-[#090D0A]' : 'translate-x-1 bg-white'
        }`}
      />
    </button>
  </div>
);

export const ProfilePage: React.FC = () => {
  const { t } = useTranslation();
  const {
    user,
    language,
    setLanguage,
    profile,
    activeGrade,
    grades,
    companies,
    notificationPrefs,
    setNotificationPrefs,
    requestPushPermission,
    holidayCompensationTarget,
    completedHolidayAdjustments,
    updateProfile,
    changePassword,
    signOut,
  } = useApp();

  // Modal states
  const [editSheetOpen, setEditSheetOpen] = useState(false);
  const [holidayModalOpen, setHolidayModalOpen] = useState(false);
  const [passwordSheetOpen, setPasswordSheetOpen] = useState(false);
  const [contactSheetOpen, setContactSheetOpen] = useState(false);
  const [privacySheetOpen, setPrivacySheetOpen] = useState(false);
  const [logoutSheetOpen, setLogoutSheetOpen] = useState(false);

  // Edit Job & Personal form state
  const [fullName, setFullName] = useState(profile.full_name);
  const [companyId, setCompanyId] = useState(profile.company_id ?? '');
  const [branch, setBranch] = useState(profile.branch);
  const [gradeId, setGradeId] = useState(profile.grade_id ?? activeGrade.id);
  const [baseSalary, setBaseSalary] = useState(String(profile.base_salary));
  const [customOtRate, setCustomOtRate] = useState(
    profile.custom_ot_rate != null ? String(profile.custom_ot_rate) : ''
  );
  const [targetBonus, setTargetBonus] = useState(String(profile.target_bonus));
  const [attendanceBonus, setAttendanceBonus] = useState(String(profile.attendance_bonus));
  const [emergencyName, setEmergencyName] = useState(profile.emergency_contact_name ?? '');
  const [emergencyPhone, setEmergencyPhone] = useState(profile.emergency_contact_phone ?? '');

  // Password form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);

  const selectedCompany = useMemo(
    () => companies.find((c) => c.id === profile.company_id) ?? companies[0],
    [companies, profile.company_id]
  );

  const formCompany = useMemo(
    () => companies.find((c) => c.id === companyId) ?? companies[0],
    [companies, companyId]
  );

  const gradeName =
    language === 'bn' && activeGrade.grade_name_bn
      ? activeGrade.grade_name_bn
      : activeGrade.grade_name;

  const effectiveOtRate = useMemo(
    () => calculateHourlyOtRate(activeGrade.basic_wage, profile.custom_ot_rate),
    [activeGrade.basic_wage, profile.custom_ot_rate]
  );

  const openEditSheet = () => {
    setFullName(profile.full_name);
    setCompanyId(profile.company_id ?? companies[0]?.id ?? '');
    setBranch(profile.branch);
    setGradeId(profile.grade_id ?? activeGrade.id);
    setBaseSalary(String(profile.base_salary));
    setCustomOtRate(profile.custom_ot_rate != null ? String(profile.custom_ot_rate) : '');
    setTargetBonus(String(profile.target_bonus));
    setAttendanceBonus(String(profile.attendance_bonus));
    setEmergencyName(profile.emergency_contact_name ?? '');
    setEmergencyPhone(profile.emergency_contact_phone ?? '');
    setEditSheetOpen(true);
  };

  const handleEditGradeChange = (nextGradeId: string) => {
    setGradeId(nextGradeId);
    const chosen = grades.find((g) => g.id === nextGradeId);
    if (chosen) {
      const total =
        chosen.basic_wage + chosen.house_rent + chosen.medical + chosen.conveyance + chosen.food;
      setBaseSalary(String(total));
    }
  };

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) return;

    const parsedOt = customOtRate.trim() === '' ? null : Math.max(0, Number(customOtRate) || 0);
    await updateProfile({
      full_name: fullName.trim(),
      company_id: companyId || null,
      branch,
      grade_id: gradeId || null,
      base_salary: Math.max(0, Number(baseSalary) || profile.base_salary),
      custom_ot_rate: parsedOt,
      target_bonus: Math.max(0, Number(targetBonus) || 0),
      attendance_bonus: Math.max(0, Number(attendanceBonus) || 0),
      emergency_contact_name: emergencyName.trim(),
      emergency_contact_phone: emergencyPhone.trim(),
    });

    toast.success(t('profile.savedToast'));
    setEditSheetOpen(false);
  };

  const handleTogglePush = async (next: boolean) => {
    if (!next) {
      setNotificationPrefs({ pushEnabled: false });
      return;
    }
    const result = await requestPushPermission();
    if (result.granted) {
      toast.success(t('profile.pushEnabledToast'));
    } else if (result.status === 'unsupported') {
      toast(t('profile.pushUnsupportedToast'));
    } else {
      toast.error(t('profile.pushPermissionDeniedToast'));
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      toast.error(t('auth.invalidCreds'));
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error(t('auth.passwordMismatch'));
      return;
    }

    setIsUpdatingPassword(true);
    try {
      await changePassword({ currentPassword, newPassword });
      toast.success(t('profile.passwordChangedToast'));
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordSheetOpen(false);
    } catch (err) {
      if (err instanceof Error && err.message === 'WRONG_CURRENT_PASSWORD') {
        toast.error(t('profile.wrongCurrentPass'));
      } else {
        toast.error(err instanceof Error ? err.message : t('profile.wrongCurrentPass'));
      }
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  if (!profile.id) {
    return <ProfileSkeleton />;
  }

  const displayEmergencyPhone = profile.emergency_contact_phone
    ? language === 'bn'
      ? toBengaliDigits(profile.emergency_contact_phone)
      : profile.emergency_contact_phone
    : '';

  return (
    <div className="space-y-4 pb-4">
      <div className="px-1">
        <h1 className="text-xl font-extrabold text-[var(--text-primary)]">{t('profile.title')}</h1>
      </div>

      {/* 1. Digital ID Card Hero */}
      <DigitalIdCard
        profile={profile}
        companyName={selectedCompany?.name ?? 'RMG Factory'}
        gradeName={gradeName}
        language={language}
        onUpdatePhoto={async (photoUrl) => {
          await updateProfile({ photo_url: photoUrl });
        }}
      />

      {/* 2. Document Wallet (NID, Appointment Letter, Bank Account) */}
      <DocumentWalletSection />

      {/* 3. Job & Personal Details (Clean Read-Only List + BottomSheet Editor) */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, delay: 0.05 }}
        className="rounded-3xl glossy-card p-5"
      >
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
          <h2 className="text-base font-extrabold text-[var(--text-primary)]">{t('profile.jobDetailsHeading')}</h2>
          <button
            type="button"
            onClick={openEditSheet}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-2xl glossy-subcard px-3 py-1.5 text-xs font-bold text-[var(--text-primary)] hover:border-[#75E900]/50 active:scale-95 transition-all"
          >
            <Pencil className="h-3.5 w-3.5 text-accent-neon" aria-hidden="true" />
            <span>{t('profile.editDetailsBtn')}</span>
          </button>
        </div>

        <dl className="divide-y divide-[var(--border-subtle)] text-sm">
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-xs font-medium text-[var(--text-muted)]">{t('profile.fullNameLabel')}</dt>
            <dd className="text-right font-semibold text-[var(--text-primary)]">{profile.full_name}</dd>
          </div>

          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-xs font-medium text-[var(--text-muted)]">{t('profile.factory')}</dt>
            <dd className="text-right font-semibold text-[var(--text-primary)]">
              {selectedCompany?.name} · {profile.branch}
            </dd>
          </div>

          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-xs font-medium text-[var(--text-muted)]">{t('profile.grade')}</dt>
            <dd className="text-right font-semibold text-[var(--text-primary)]">{gradeName}</dd>
          </div>

          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-xs font-medium text-[var(--text-muted)]">{t('profile.baseSalaryField')}</dt>
            <dd className="text-right font-extrabold text-[var(--text-primary)] tabular-nums">
              {formatCurrencyBDT(profile.base_salary, language)}
            </dd>
          </div>

          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-xs font-medium text-[var(--text-muted)]">{t('profile.customOtField')}</dt>
            <dd className="text-right font-bold text-accent-neon tabular-nums">
              {formatCurrencyBDT(effectiveOtRate, language, 2)}
            </dd>
          </div>

          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-xs font-medium text-[var(--text-muted)]">
              {t('profile.attendanceBonusLabel')}
            </dt>
            <dd className="text-right font-semibold text-[var(--text-primary)] tabular-nums">
              {formatCurrencyBDT(profile.attendance_bonus, language)}
            </dd>
          </div>

          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-xs font-medium text-[var(--text-muted)]">{t('profile.targetBonusField')}</dt>
            <dd className="text-right font-semibold text-[var(--text-primary)] tabular-nums">
              {formatCurrencyBDT(profile.target_bonus, language)}
            </dd>
          </div>

          <div className="flex items-center justify-between gap-4 pt-2.5">
            <dt className="text-xs font-medium text-[var(--text-muted)]">{t('profile.emergencyHeading')}</dt>
            <dd className="text-right text-xs font-semibold text-[var(--text-primary)] tabular-nums">
              {profile.emergency_contact_name || profile.emergency_contact_phone ? (
                <span>
                  {profile.emergency_contact_name}{' '}
                  {displayEmergencyPhone ? `· ${displayEmergencyPhone}` : ''}
                </span>
              ) : (
                <span className="text-[var(--text-muted)]">{t('profile.notSet')}</span>
              )}
            </dd>
          </div>
        </dl>
      </motion.section>

      {/* 4. App Settings & Preferences */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, delay: 0.08 }}
        className="rounded-3xl glossy-card p-4 space-y-4"
      >
        <h2 className="px-1 text-base font-extrabold text-[var(--text-primary)]">
          {t('profile.accountSettingsHeading')}
        </h2>

        {/* Theme Switcher (Light / Dark / System) */}
        <div className="px-1">
          <div className="flex items-center gap-2 mb-2 text-xs font-semibold text-[var(--text-muted)]">
            <SunMoon className="h-3.5 w-3.5 text-accent-neon" aria-hidden="true" />
            <span>{t('profile.themeHeading')}</span>
          </div>
          <ThemeToggle variant="segmented" />
        </div>

        {/* Language Toggle */}
        <div className="px-1 border-t border-[var(--border-subtle)] pt-3">
          <div className="flex items-center gap-2 mb-2 text-xs font-semibold text-[var(--text-muted)]">
            <Globe className="h-3.5 w-3.5 text-accent-neon" aria-hidden="true" />
            <span>{t('profile.language')}</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setLanguage('bn')}
              className={`min-h-[44px] rounded-2xl border text-sm font-bold active:scale-95 transition-all ${
                language === 'bn'
                  ? 'liquid-neon-btn'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-primary)]'
              }`}
            >
              বাংলা
            </button>
            <button
              type="button"
              onClick={() => setLanguage('en')}
              className={`min-h-[44px] rounded-2xl border text-sm font-bold active:scale-95 transition-all ${
                language === 'en'
                  ? 'liquid-neon-btn'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-primary)]'
              }`}
            >
              English
            </button>
          </div>
        </div>

        {/* Notification Toggles */}
        <div className="border-t border-[var(--border-subtle)] pt-3">
          <div className="flex items-center gap-2 px-1 mb-1 text-xs font-semibold text-[var(--text-muted)]">
            <Bell className="h-3.5 w-3.5 text-[#FF8A24]" aria-hidden="true" />
            <span>{t('profile.notificationsHeading')}</span>
          </div>
          <div className="divide-y divide-[var(--border-subtle)]">
            <ToggleSwitchRow
              id="pref-push-notifications"
              label={t('profile.pushNotificationsLabel')}
              description={t('profile.pushNotificationsDesc')}
              checked={notificationPrefs.pushEnabled}
              onChange={(val) => {
                void handleTogglePush(val);
              }}
            />
            <ToggleSwitchRow
              id="pref-daily-log"
              label={t('profile.dailyLogReminder')}
              description={t('profile.dailyLogReminderDesc')}
              checked={notificationPrefs.dailyLogReminder}
              onChange={(val) => setNotificationPrefs({ dailyLogReminder: val })}
            />
            <ToggleSwitchRow
              id="pref-payday"
              label={t('profile.paydayAlert')}
              description={t('profile.paydayAlertDesc')}
              checked={notificationPrefs.paydayAlert}
              onChange={(val) => setNotificationPrefs({ paydayAlert: val })}
            />
            <ToggleSwitchRow
              id="pref-holiday"
              label={t('profile.holidayAlert')}
              description={t('profile.holidayAlertDesc')}
              checked={notificationPrefs.holidayCompAlert}
              onChange={(val) => setNotificationPrefs({ holidayCompAlert: val })}
            />
          </div>
        </div>

        {/* Utility Links */}
        <div className="border-t border-[var(--border-subtle)] pt-2 space-y-1">
          <PWAInstallButton />

          <Link
            to="/reports"
            className="min-h-[48px] flex items-center justify-between px-3 rounded-2xl hover:bg-[var(--bg-surface-2)] transition-colors"
          >
            <span className="flex items-center gap-3 text-sm font-semibold text-[var(--text-primary)]">
              <BarChart3 className="w-4 h-4 text-accent-neon" aria-hidden="true" />
              <span>{t('profile.reportsLink')}</span>
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
          </Link>

          <button
            type="button"
            onClick={() => setHolidayModalOpen(true)}
            className="w-full min-h-[48px] flex items-center justify-between px-3 rounded-2xl hover:bg-[var(--bg-surface-2)] active:scale-95 transition-all"
          >
            <span className="flex items-center gap-3 text-sm font-semibold text-[var(--text-primary)]">
              <CalendarHeart className="w-4 h-4 text-[#FF8A24]" aria-hidden="true" />
              <span>{t('profile.holidayAdjustmentsLink')}</span>
            </span>
            <span className="flex items-center gap-2 text-xs font-bold text-[var(--text-muted)] tabular-nums">
              <span>
                {formatNumberLocalized(completedHolidayAdjustments, language)}/
                {formatNumberLocalized(holidayCompensationTarget, language)}
              </span>
              <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
            </span>
          </button>

          <Link
            to="/leaves"
            className="min-h-[48px] flex items-center justify-between px-3 rounded-2xl hover:bg-[var(--bg-surface-2)] transition-colors"
          >
            <span className="flex items-center gap-3 text-sm font-semibold text-[var(--text-primary)]">
              <CalendarCheck className="w-4 h-4 text-accent-neon" aria-hidden="true" />
              <span>{t('profile.leaveApplicationLink')}</span>
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
          </Link>

          <Link
            to="/info"
            className="min-h-[48px] flex items-center justify-between px-3 rounded-2xl hover:bg-[var(--bg-surface-2)] transition-colors"
          >
            <span className="flex items-center gap-3 text-sm font-semibold text-[var(--text-primary)]">
              <PhoneCall className="w-4 h-4 text-[#FF8A24]" aria-hidden="true" />
              <span>{t('profile.helplinesLink')}</span>
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
          </Link>
        </div>
      </motion.section>

      {/* 5. Security & Support */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, delay: 0.1 }}
        className="rounded-3xl glossy-card p-4 space-y-1"
      >
        <h2 className="px-2 pb-1 text-base font-extrabold text-[var(--text-primary)]">
          {t('profile.securitySupportHeading')}
        </h2>

        <button
          type="button"
          onClick={() => setPasswordSheetOpen(true)}
          className="w-full min-h-[48px] flex items-center justify-between px-3 rounded-2xl hover:bg-[var(--bg-surface-2)] active:scale-95 transition-all"
        >
          <span className="flex items-center gap-3 text-sm font-semibold text-[var(--text-primary)]">
            <KeyRound className="w-4 h-4 text-[#FF8A24]" aria-hidden="true" />
            <span>{t('profile.changePasswordBtn')}</span>
          </span>
          <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => setContactSheetOpen(true)}
          className="w-full min-h-[48px] flex items-center justify-between px-3 rounded-2xl hover:bg-[var(--bg-surface-2)] active:scale-95 transition-all"
        >
          <span className="flex items-center gap-3 text-sm font-semibold text-[var(--text-primary)]">
            <Headphones className="w-4 h-4 text-accent-neon" aria-hidden="true" />
            <span>{t('profile.contactUsBtn')}</span>
          </span>
          <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => setPrivacySheetOpen(true)}
          className="w-full min-h-[48px] flex items-center justify-between px-3 rounded-2xl hover:bg-[var(--bg-surface-2)] active:scale-95 transition-all"
        >
          <span className="flex items-center gap-3 text-sm font-semibold text-[var(--text-primary)]">
            <FileLock2 className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
            <span>{t('profile.privacyPolicyLink')}</span>
          </span>
          <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
        </button>
      </motion.section>

      {/* 6. Prominent Red Logout Button */}
      <button
        type="button"
        onClick={() => setLogoutSheetOpen(true)}
        className="w-full min-h-[52px] rounded-2xl liquid-red-btn px-4 py-3 text-sm font-extrabold flex items-center justify-center gap-2"
      >
        <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>{t('auth.signOut')}</span>
      </button>

      {/* BottomSheet: Edit Job & Personal Details */}
      <BottomSheet
        isOpen={editSheetOpen}
        onClose={() => setEditSheetOpen(false)}
        title={t('profile.editDetailsTitle')}
      >
        <form onSubmit={handleSaveDetails} className="space-y-3.5">
          <div>
            <label htmlFor="edit-name" className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              {t('profile.fullNameLabel')}
            </label>
            <input
              id="edit-name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
              className="app-input"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="edit-factory"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                {t('profile.factory')}
              </label>
              <select
                id="edit-factory"
                value={companyId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setCompanyId(nextId);
                  const comp = companies.find((c) => c.id === nextId);
                  if (comp?.branches[0]) {
                    setBranch(comp.branches[0]);
                  }
                }}
                className="app-input"
              >
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="edit-branch"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                {t('profile.branch')}
              </label>
              <select
                id="edit-branch"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                className="app-input"
              >
                {(formCompany?.branches ?? []).map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="edit-grade" className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              {t('profile.grade')}
            </label>
            <select
              id="edit-grade"
              value={gradeId}
              onChange={(e) => handleEditGradeChange(e.target.value)}
              className="app-input"
            >
              {grades.map((g) => (
                <option key={g.id} value={g.id}>
                  {language === 'bn' && g.grade_name_bn ? g.grade_name_bn : g.grade_name} (
                  {formatCurrencyBDT(g.basic_wage, language)})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="edit-base-salary"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                {t('profile.baseSalaryField')}
              </label>
              <input
                id="edit-base-salary"
                type="number"
                min="0"
                value={baseSalary}
                onChange={(e) => setBaseSalary(e.target.value)}
                className="app-input font-semibold tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="edit-custom-ot"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                {t('profile.customOtField')}
              </label>
              <input
                id="edit-custom-ot"
                type="number"
                min="0"
                step="0.5"
                placeholder={String(
                  calculateHourlyOtRate(
                    grades.find((g) => g.id === gradeId)?.basic_wage ?? activeGrade.basic_wage,
                    null
                  )
                )}
                value={customOtRate}
                onChange={(e) => setCustomOtRate(e.target.value)}
                className="app-input font-semibold tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="edit-att-bonus"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                {t('profile.attendanceBonusLabel')}
              </label>
              <input
                id="edit-att-bonus"
                type="number"
                min="0"
                value={attendanceBonus}
                onChange={(e) => setAttendanceBonus(e.target.value)}
                className="app-input font-semibold tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="edit-target-bonus"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                {t('profile.targetBonusField')}
              </label>
              <input
                id="edit-target-bonus"
                type="number"
                min="0"
                value={targetBonus}
                onChange={(e) => setTargetBonus(e.target.value)}
                className="app-input font-semibold tabular-nums"
              />
            </div>
          </div>

          <div className="border-t border-[var(--border-subtle)] pt-3">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-2">
              {t('profile.emergencyHeading')}
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="edit-emergency-name"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                >
                  {t('profile.emergencyNameLabel')}
                </label>
                <input
                  id="edit-emergency-name"
                  type="text"
                  value={emergencyName}
                  onChange={(e) => setEmergencyName(e.target.value)}
                  className="app-input"
                />
              </div>
              <div>
                <label
                  htmlFor="edit-emergency-phone"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                >
                  {t('profile.emergencyPhoneLabel')}
                </label>
                <input
                  id="edit-emergency-phone"
                  type="tel"
                  value={emergencyPhone}
                  onChange={(e) => setEmergencyPhone(e.target.value)}
                  placeholder="017XX-XXXXXX"
                  className="app-input tabular-nums"
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            className="w-full min-h-[48px] rounded-2xl liquid-neon-btn px-4 py-3 text-sm font-extrabold"
          >
            {t('profile.saveProfile')}
          </button>
        </form>
      </BottomSheet>

      {/* BottomSheet: Change Password */}
      <BottomSheet
        isOpen={passwordSheetOpen}
        onClose={() => setPasswordSheetOpen(false)}
        title={t('profile.changePasswordBtn')}
      >
        <form onSubmit={handleChangePassword} className="space-y-3.5">
          <div>
            <label htmlFor="curr-pass" className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              {t('profile.currentPasswordLabel')}
            </label>
            <div className="relative">
              <input
                id="curr-pass"
                type={showPasswords ? 'text' : 'password'}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
                className="app-input pr-11"
              />
              <button
                type="button"
                onClick={() => setShowPasswords((v) => !v)}
                aria-label={showPasswords ? t('auth.hidePassword') : t('auth.showPassword')}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
              >
                {showPasswords ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="new-pass" className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              {t('profile.newPasswordLabel')}
            </label>
            <input
              id="new-pass"
              type={showPasswords ? 'text' : 'password'}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              minLength={6}
              required
              className="app-input"
            />
          </div>

          <div>
            <label
              htmlFor="confirm-new-pass"
              className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
            >
              {t('profile.confirmNewPasswordLabel')}
            </label>
            <input
              id="confirm-new-pass"
              type={showPasswords ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              minLength={6}
              required
              className="app-input"
            />
          </div>

          <button
            type="submit"
            disabled={isUpdatingPassword}
            className="w-full min-h-[48px] rounded-2xl liquid-neon-btn px-4 py-3 text-sm font-extrabold disabled:opacity-60"
          >
            {t('profile.changePasswordBtn')}
          </button>
        </form>
      </BottomSheet>

      {/* BottomSheet: Contact Support */}
      <BottomSheet
        isOpen={contactSheetOpen}
        onClose={() => setContactSheetOpen(false)}
        title={t('profile.contactUsBtn')}
      >
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-[var(--text-secondary)]">{t('profile.contactUsDesc')}</p>
          <div className="rounded-2xl glossy-subcard px-4 py-3 text-sm font-semibold text-[var(--text-primary)]">
            {t('profile.supportEmailLabel')}
          </div>
          <Link
            to="/info"
            onClick={() => setContactSheetOpen(false)}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl liquid-neon-btn px-4 py-3 text-sm font-extrabold"
          >
            <PhoneCall className="h-4 w-4" aria-hidden="true" />
            <span>{t('profile.helplinesLink')}</span>
          </Link>
        </div>
      </BottomSheet>

      {/* BottomSheet: Privacy Policy */}
      <BottomSheet
        isOpen={privacySheetOpen}
        onClose={() => setPrivacySheetOpen(false)}
        title={t('profile.privacyPolicyLink')}
      >
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-[var(--text-secondary)]">{t('profile.privacyPolicyBody')}</p>
          <Link
            to="/privacy-policy"
            onClick={() => setPrivacySheetOpen(false)}
            className="flex min-h-[44px] w-full items-center justify-center rounded-2xl glossy-subcard px-4 text-sm font-semibold text-[var(--text-primary)] hover:border-[#75E900]/50"
          >
            {t('profile.privacyPolicyLink')} (/privacy-policy)
          </Link>
          <button
            type="button"
            onClick={() => setPrivacySheetOpen(false)}
            className="w-full min-h-[44px] rounded-2xl bg-[#090D0A] dark:bg-white px-4 py-2.5 text-sm font-bold text-white dark:text-[#090D0A] active:scale-95 transition-transform"
          >
            {t('common.close')}
          </button>
        </div>
      </BottomSheet>

      {/* BottomSheet: Logout Confirmation */}
      <BottomSheet
        isOpen={logoutSheetOpen}
        onClose={() => setLogoutSheetOpen(false)}
        title={t('profile.logoutConfirmTitle')}
        subtitle={t('profile.logoutConfirmDesc')}
      >
        <div className="grid grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            onClick={() => setLogoutSheetOpen(false)}
            className="min-h-[48px] rounded-2xl glossy-subcard px-4 text-sm font-semibold text-[var(--text-primary)] active:scale-95 transition-transform"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={async () => {
              setLogoutSheetOpen(false);
              await signOut();
            }}
            className="min-h-[48px] rounded-2xl liquid-red-btn px-4 text-sm font-extrabold"
          >
            {t('profile.confirmLogoutBtn')}
          </button>
        </div>
      </BottomSheet>

      {/* BottomSheet: Holiday Adjustments */}
      <HolidayAdjustmentsModal
        isOpen={holidayModalOpen}
        onClose={() => setHolidayModalOpen(false)}
      />
    </div>
  );
};
