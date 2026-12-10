import React, { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import toast from 'react-hot-toast';
import {
  BarChart3,
  Bell,
  BookOpen,
  CalendarDays,
  CalendarHeart,
  CalendarOff,
  CheckCircle2,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  FileLock2,
  Globe,
  Headphones,
  Home,
  KeyRound,
  LogIn,
  LogOut,
  Menu,
  PhoneCall,
  Shield,
  Smartphone,
  SunMoon,
  UserCircle,
  Wallet,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { formatNumberLocalized } from '../utils/dateHelpers';
import { BottomSheet } from './BottomSheet';
import { BrandLogo } from './BrandLogo';
import { HolidayAdjustmentsModal } from './HolidayAdjustmentsModal';
import { LanguageToggle } from './LanguageToggle';
import { OfflineIndicator } from './OfflineIndicator';
import { PWAInstallPromptSheet } from './PWAInstallPromptSheet';
import { ThemeToggle } from './ThemeToggle';

interface SidebarToggleRowProps {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

const SidebarToggleRow: React.FC<SidebarToggleRowProps> = ({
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

export const AppShell: React.FC = () => {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const {
    user,
    profile,
    companies,
    activeGrade,
    language,
    setLanguage,
    notificationPrefs,
    setNotificationPrefs,
    requestPushPermission,
    holidayCompensationTarget,
    completedHolidayAdjustments,
    changePassword,
    signOut,
  } = useApp();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [installGuideOpen, setInstallGuideOpen] = useState(false);
  const [remindersSheetOpen, setRemindersSheetOpen] = useState(false);
  const [holidayModalOpen, setHolidayModalOpen] = useState(false);
  const [passwordSheetOpen, setPasswordSheetOpen] = useState(false);
  const [contactSheetOpen, setContactSheetOpen] = useState(false);
  const [logoutSheetOpen, setLogoutSheetOpen] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);

  // Close mobile sidebar when route changes
  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  // Escape closes mobile drawer or install guide modal
  useEffect(() => {
    if (!sidebarOpen && !installGuideOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSidebarOpen(false);
        setInstallGuideOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sidebarOpen, installGuideOpen]);

  // Unified 5-Tab Bottom Navigation: Home, History, Pay Slip, Leaves, Profile
  const primaryNavItems = [
    { to: '/', label: t('nav.home'), icon: Home, end: true },
    { to: '/history', label: t('nav.history'), icon: CalendarDays, end: false },
    { to: '/payslip', label: t('nav.payslip'), icon: Wallet, end: false },
    { to: '/leaves', label: t('nav.leaves'), icon: CalendarOff, end: false },
    { to: '/profile', label: t('nav.profile'), icon: UserCircle, end: false },
  ];

  const toolsNavItems = [
    { to: '/reports', label: t('nav.reports'), icon: BarChart3 },
    { to: '/info', label: t('nav.infoHub'), icon: BookOpen },
    ...(user?.role === 'admin'
      ? [{ to: '/secure-admin', label: t('nav.admin'), icon: Shield }]
      : []),
  ];

  const factoryName = useMemo(() => {
    return companies.find((c) => c.id === profile.company_id)?.name ?? '';
  }, [companies, profile.company_id]);

  const gradeTitle =
    language === 'bn' && activeGrade.grade_name_bn
      ? activeGrade.grade_name_bn
      : activeGrade.grade_name;

  const displayName = (profile.full_name || user?.email || t('auth.roleWorker')).trim();
  const avatarInitial = displayName.charAt(0).toUpperCase();

  const handleInstallClick = async () => {
    if (isInstalled) return;
    if (isInstallable) {
      const ok = await install();
      if (ok) {
        setSidebarOpen(false);
        return;
      }
    }
    setSidebarOpen(false);
    setInstallGuideOpen(true);
  };

  const handleLoginOrSwitch = async () => {
    setSidebarOpen(false);
    if (user) {
      await signOut();
    }
    navigate('/login');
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

  const renderSidebarContent = (isMobileDrawer: boolean) => (
    <div className="flex flex-col h-full justify-between gap-4">
      <div className="space-y-4">
        {/* Top Brand + Optional Mobile Close */}
        <div className="px-1.5 pb-3.5 border-b border-[var(--border-subtle)] flex items-start justify-between gap-2">
          <NavLink
            to="/"
            onClick={() => setSidebarOpen(false)}
            className="flex items-center gap-2.5 min-w-0"
          >
            <BrandLogo size={38} glow />
            <div className="min-w-0">
              <span className="block text-lg font-extrabold tracking-tight text-[var(--text-primary)] whitespace-nowrap">
                {t('appName')}
              </span>
              <p className="text-[11px] text-[var(--text-muted)] leading-snug truncate">
                {t('appTagline')}
              </p>
            </div>
          </NavLink>

          {isMobileDrawer && (
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label={t('nav.closeMenu')}
              className="min-h-[40px] min-w-[40px] -mr-1 -mt-0.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-primary)] flex items-center justify-center active:scale-95 transition-transform shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Worker Quick Profile Card */}
        <NavLink
          to="/profile"
          onClick={() => setSidebarOpen(false)}
          className="flex items-center gap-3 rounded-2xl glossy-subcard px-3 py-2.5 hover:border-[#75E900]/50 transition-colors"
        >
          <span className="h-10 w-10 rounded-xl bg-[#090D0A] dark:bg-[#B8FF35] text-[#B8FF35] dark:text-[#090D0A] font-extrabold text-sm flex items-center justify-center shrink-0 shadow-xs">
            {avatarInitial}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-extrabold text-[var(--text-primary)] truncate">
              {displayName}
            </p>
            <p className="text-[11px] text-[var(--text-muted)] truncate">
              {factoryName ? `${factoryName} · ${gradeTitle}` : user?.email || gradeTitle}
            </p>
          </div>
        </NavLink>

        {/* Section 1: Main 5 Tabs */}
        <div>
          <p className="px-2 mb-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[var(--text-muted)]">
            {t('nav.menuSection')}
          </p>
          <nav className="space-y-1" aria-label={t('nav.menuSection')}>
            {primaryNavItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setSidebarOpen(false)}
                  className={({ isActive }) =>
                    `min-h-[42px] flex items-center gap-3 rounded-2xl px-3.5 py-2 text-sm transition-all whitespace-nowrap ${
                      isActive
                        ? 'liquid-neon-btn font-bold'
                        : 'font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]'
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        </div>

        {/* Section 2: Tools & Resources */}
        <div className="pt-2.5 border-t border-[var(--border-subtle)]">
          <p className="px-2 mb-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[var(--text-muted)]">
            {t('nav.toolsSection')}
          </p>
          <nav className="space-y-1" aria-label={t('nav.toolsSection')}>
            {toolsNavItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setSidebarOpen(false)}
                  className={({ isActive }) =>
                    `min-h-[42px] flex items-center gap-3 rounded-2xl px-3.5 py-2 text-sm transition-all whitespace-nowrap ${
                      isActive
                        ? 'bg-[#090D0A] text-[#B8FF35] dark:bg-white dark:text-[#090D0A] font-bold shadow-sm'
                        : 'font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]'
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}

            <button
              type="button"
              onClick={() => {
                setSidebarOpen(false);
                setHolidayModalOpen(true);
              }}
              className="w-full min-h-[42px] flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)] transition-all"
            >
              <span className="flex items-center gap-3 min-w-0">
                <CalendarHeart className="w-4 h-4 text-[#FF8A24] shrink-0" aria-hidden="true" />
                <span className="truncate">{t('profile.holidayAdjustmentsLink')}</span>
              </span>
              <span className="text-[11px] font-bold text-[var(--text-muted)] tabular-nums shrink-0">
                {formatNumberLocalized(completedHolidayAdjustments, language)}/
                {formatNumberLocalized(holidayCompensationTarget, language)}
              </span>
            </button>
          </nav>
        </div>

        {/* Section 3: App & Preferences */}
        <div className="pt-2.5 border-t border-[var(--border-subtle)] space-y-2.5">
          <p className="px-2 text-[10px] font-extrabold uppercase tracking-wider text-[var(--text-muted)]">
            {t('nav.appSection')}
          </p>

          {isInstalled ? (
            <div className="min-h-[42px] rounded-2xl border border-[#75E900]/40 bg-[#75E900]/10 px-3.5 py-2 flex items-center gap-2.5 text-xs font-bold text-accent-neon">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t('nav.appInstalled')}</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleInstallClick}
              className="w-full min-h-[42px] rounded-2xl border border-[#75E900]/45 dark:border-[#B8FF35]/40 bg-[#75E900]/12 dark:bg-[#B8FF35]/12 hover:bg-[#75E900]/22 px-3.5 py-2 flex items-center justify-between gap-2 text-xs font-extrabold text-[var(--text-primary)] active:scale-[0.98] transition-all"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Download className="w-4 h-4 text-accent-neon shrink-0" aria-hidden="true" />
                <span className="truncate">{t('nav.installApp')}</span>
              </span>
              <Smartphone className="w-3.5 h-3.5 text-accent-neon shrink-0" aria-hidden="true" />
            </button>
          )}

          {/* Theme Mode (Light / Dark / System) */}
          <div className="space-y-1.5 px-0.5">
            <div className="flex items-center gap-1.5 px-1 text-[11px] font-semibold text-[var(--text-muted)]">
              <SunMoon className="w-3.5 h-3.5 text-accent-neon" aria-hidden="true" />
              <span>{t('profile.themeHeading')}</span>
            </div>
            <ThemeToggle variant="segmented" />
          </div>

          {/* Language Selector */}
          <div className="space-y-1.5 px-0.5">
            <div className="flex items-center gap-1.5 px-1 text-[11px] font-semibold text-[var(--text-muted)]">
              <Globe className="w-3.5 h-3.5 text-accent-neon" aria-hidden="true" />
              <span>{t('profile.language')}</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setLanguage('bn')}
                className={`min-h-[38px] rounded-xl border text-xs font-bold active:scale-95 transition-all ${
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
                className={`min-h-[38px] rounded-xl border text-xs font-bold active:scale-95 transition-all ${
                  language === 'en'
                    ? 'liquid-neon-btn'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-primary)]'
                }`}
              >
                English
              </button>
            </div>
          </div>

          {/* Reminders & Push Alerts */}
          <button
            type="button"
            onClick={() => {
              setSidebarOpen(false);
              setRemindersSheetOpen(true);
            }}
            className="w-full min-h-[42px] flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] transition-colors"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Bell className="w-4 h-4 text-[#FF8A24] shrink-0" aria-hidden="true" />
              <span className="truncate">{t('profile.notificationsHeading')}</span>
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Section 4: Account, Security & Support */}
      <div className="pt-3 border-t border-[var(--border-subtle)] space-y-1.5">
        <p className="px-2 text-[10px] font-extrabold uppercase tracking-wider text-[var(--text-muted)]">
          {t('nav.accountSection')}
        </p>

        <button
          type="button"
          onClick={() => {
            setSidebarOpen(false);
            setPasswordSheetOpen(true);
          }}
          className="w-full min-h-[42px] flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] transition-colors"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <KeyRound className="w-4 h-4 text-[#FF8A24] shrink-0" aria-hidden="true" />
            <span className="truncate">{t('profile.changePasswordBtn')}</span>
          </span>
          <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => {
            setSidebarOpen(false);
            setContactSheetOpen(true);
          }}
          className="w-full min-h-[42px] flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] transition-colors"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Headphones className="w-4 h-4 text-accent-neon shrink-0" aria-hidden="true" />
            <span className="truncate">{t('profile.contactUsBtn')}</span>
          </span>
          <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
        </button>

        <NavLink
          to="/privacy-policy"
          onClick={() => setSidebarOpen(false)}
          className={({ isActive }) =>
            `w-full min-h-[42px] flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2 text-xs font-semibold transition-colors ${
              isActive
                ? 'bg-[#090D0A] text-[#B8FF35] dark:bg-white dark:text-[#090D0A] font-bold'
                : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]'
            }`
          }
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <FileLock2 className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
            <span className="truncate">{t('profile.privacyPolicyLink')}</span>
          </span>
          <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
        </NavLink>

        <button
          type="button"
          onClick={handleLoginOrSwitch}
          className="w-full min-h-[42px] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] hover:border-[#75E900]/50 px-3.5 py-2 flex items-center gap-2.5 text-xs font-bold text-[var(--text-primary)] active:scale-[0.98] transition-all"
        >
          <LogIn className="w-4 h-4 text-accent-neon shrink-0" aria-hidden="true" />
          <span className="truncate">
            {user ? t('nav.switchAccount') : t('nav.loginSignup')}
          </span>
        </button>

        {user && (
          <button
            type="button"
            onClick={() => {
              setSidebarOpen(false);
              setLogoutSheetOpen(true);
            }}
            className="w-full min-h-[44px] rounded-2xl liquid-red-btn px-3.5 py-2 flex items-center justify-center gap-2 text-xs font-extrabold"
          >
            <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{t('auth.signOut')}</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <OfflineIndicator />
      <PWAInstallPromptSheet />

      <div className="max-w-md mx-auto min-h-screen relative bg-[var(--bg-canvas)] overflow-x-hidden lg:max-w-6xl lg:grid lg:grid-cols-[296px_1fr] lg:gap-8 lg:px-6 lg:py-6">
        {/* Desktop Navigation Rail */}
        <aside className="hidden lg:flex lg:flex-col lg:sticky lg:top-6 lg:h-[calc(100vh-3rem)] rounded-3xl glossy-card p-5 overflow-y-auto">
          {renderSidebarContent(false)}
        </aside>

        {/* Mobile Left Slide-Over Sidebar Drawer */}
        <AnimatePresence>
          {sidebarOpen && (
            <div className="fixed inset-0 z-50 lg:hidden">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                onClick={() => setSidebarOpen(false)}
                className="fixed inset-0 bg-[#090D0A]/65 backdrop-blur-xs"
                aria-hidden="true"
              />
              <motion.aside
                role="dialog"
                aria-modal="true"
                aria-label={t('nav.openMenu')}
                initial={{ x: '-100%' }}
                animate={{ x: 0 }}
                exit={{ x: '-100%' }}
                transition={{ type: 'spring', damping: 32, stiffness: 360 }}
                className="relative z-10 h-full w-[min(86vw,328px)] bg-[var(--bg-surface)] border-r border-[var(--border-subtle)] shadow-[0_24px_60px_-14px_rgba(0,0,0,0.65)] p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] overflow-y-auto"
              >
                {renderSidebarContent(true)}
              </motion.aside>
            </div>
          )}
        </AnimatePresence>

        {/* Install Guide Modal when native browser prompt isn't available yet */}
        <AnimatePresence>
          {installGuideOpen && (
            <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center p-4">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setInstallGuideOpen(false)}
                className="fixed inset-0 bg-[#090D0A]/65 backdrop-blur-xs"
                aria-hidden="true"
              />
              <motion.div
                role="dialog"
                aria-modal="true"
                aria-label={t('nav.installGuideTitle')}
                initial={{ opacity: 0, y: 20, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.96 }}
                className="relative z-10 w-full max-w-sm rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xl space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="h-9 w-9 rounded-2xl bg-[#B8FF35]/20 text-accent-neon flex items-center justify-center shrink-0">
                      <Smartphone className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <h2 className="text-sm font-extrabold text-[var(--text-primary)] truncate">
                      {t('nav.installGuideTitle')}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setInstallGuideOpen(false)}
                    aria-label={t('common.close')}
                    className="min-h-[36px] min-w-[36px] rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-surface-2)] flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-2 text-xs text-[var(--text-secondary)] leading-relaxed">
                  {!isIOS && (
                    <div className="rounded-2xl glossy-subcard p-3">
                      {t('nav.installGuideAndroid')}
                    </div>
                  )}
                  <div className="rounded-2xl glossy-subcard p-3">
                    {t('nav.installGuideIos')}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setInstallGuideOpen(false)}
                  className="w-full min-h-[44px] rounded-2xl liquid-neon-btn text-xs font-extrabold"
                >
                  {t('common.close')}
                </button>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Main Mobile-First Viewport Column */}
        <div className="flex flex-col min-h-screen lg:min-h-0">
          {/* Unified Mobile Sticky Top Bar with Top-Left Menu Trigger + Brand Logo (No Info Hub icon) */}
          <header className="sticky top-0 z-30 top-header-safe px-4 glass-bar border-b flex items-center justify-between lg:hidden">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label={t('nav.openMenu')}
                aria-expanded={sidebarOpen}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[#75E900]/60 active:scale-95 transition-transform shrink-0"
              >
                <Menu className="w-5 h-5" aria-hidden="true" />
              </button>

              <NavLink
                to="/"
                className="flex items-center gap-2 text-base font-extrabold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0"
              >
                <BrandLogo size={30} />
                <span>{t('appName')}</span>
              </NavLink>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <ThemeToggle variant="compact" />
              <LanguageToggle />
            </div>
          </header>

          {/* Animated Page Outlet */}
          <main className="flex-1 px-4 pt-3 main-safe-pb lg:px-0 lg:pt-0 lg:pb-8">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            >
              <Outlet />
            </motion.div>
          </main>

          {/* Glossy Liquid-Glass Fixed 5-Tab Bottom Navigation Bar */}
          <nav
            aria-label="Mobile bottom navigation"
            className="lg:hidden fixed bottom-0 left-0 right-0 z-40 glass-bar border-t bottom-nav-safe shadow-[0_-10px_30px_rgba(0,0,0,0.08)] dark:shadow-[0_-12px_36px_rgba(0,0,0,0.6)]"
          >
            <div className="max-w-md mx-auto grid grid-cols-5 h-16 items-center px-2 gap-1">
              {primaryNavItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      `relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-2xl active:scale-95 transition-all ${
                        isActive
                          ? 'text-[#090D0A]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && (
                          <motion.span
                            layoutId="bottom-nav-active-pill"
                            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                            className="absolute inset-x-0.5 inset-y-1 rounded-2xl bg-gradient-to-b from-[#CCFF66] via-[#B8FF35] to-[#75E900] shadow-[0_6px_18px_rgba(117,233,0,0.42),inset_0_1px_0_rgba(255,255,255,0.65)]"
                            aria-hidden="true"
                          />
                        )}
                        <Icon
                          className="relative z-10 w-[18px] h-[18px] shrink-0"
                          strokeWidth={isActive ? 2.5 : 1.9}
                          aria-hidden="true"
                        />
                        <span
                          className={`relative z-10 text-[10px] leading-none whitespace-nowrap ${
                            isActive ? 'font-extrabold' : 'font-semibold'
                          }`}
                        >
                          {item.label}
                        </span>
                      </>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </nav>
        </div>
      </div>

      {/* BottomSheet: Reminders & Push Alerts */}
      <BottomSheet
        isOpen={remindersSheetOpen}
        onClose={() => setRemindersSheetOpen(false)}
        title={t('profile.notificationsHeading')}
      >
        <div className="divide-y divide-[var(--border-subtle)]">
          <SidebarToggleRow
            id="sidebar-pref-push"
            label={t('profile.pushNotificationsLabel')}
            description={t('profile.pushNotificationsDesc')}
            checked={notificationPrefs.pushEnabled}
            onChange={(val) => {
              void handleTogglePush(val);
            }}
          />
          <SidebarToggleRow
            id="sidebar-pref-daily-log"
            label={t('profile.dailyLogReminder')}
            description={t('profile.dailyLogReminderDesc')}
            checked={notificationPrefs.dailyLogReminder}
            onChange={(val) => setNotificationPrefs({ dailyLogReminder: val })}
          />
          <SidebarToggleRow
            id="sidebar-pref-payday"
            label={t('profile.paydayAlert')}
            description={t('profile.paydayAlertDesc')}
            checked={notificationPrefs.paydayAlert}
            onChange={(val) => setNotificationPrefs({ paydayAlert: val })}
          />
          <SidebarToggleRow
            id="sidebar-pref-holiday"
            label={t('profile.holidayAlert')}
            description={t('profile.holidayAlertDesc')}
            checked={notificationPrefs.holidayCompAlert}
            onChange={(val) => setNotificationPrefs({ holidayCompAlert: val })}
          />
        </div>
      </BottomSheet>

      {/* BottomSheet: Change Password */}
      <BottomSheet
        isOpen={passwordSheetOpen}
        onClose={() => setPasswordSheetOpen(false)}
        title={t('profile.changePasswordBtn')}
      >
        <form onSubmit={handleChangePassword} className="space-y-3.5">
          <div>
            <label htmlFor="sidebar-curr-pass" className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              {t('profile.currentPasswordLabel')}
            </label>
            <div className="relative">
              <input
                id="sidebar-curr-pass"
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
            <label htmlFor="sidebar-new-pass" className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              {t('profile.newPasswordLabel')}
            </label>
            <input
              id="sidebar-new-pass"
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
              htmlFor="sidebar-confirm-new-pass"
              className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
            >
              {t('profile.confirmNewPasswordLabel')}
            </label>
            <input
              id="sidebar-confirm-new-pass"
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
              navigate('/login');
            }}
            className="min-h-[48px] rounded-2xl liquid-red-btn px-4 text-sm font-extrabold"
          >
            {t('profile.confirmLogoutBtn')}
          </button>
        </div>
      </BottomSheet>

      {/* Holiday Adjustments Modal */}
      <HolidayAdjustmentsModal
        isOpen={holidayModalOpen}
        onClose={() => setHolidayModalOpen(false)}
      />
    </div>
  );
};
