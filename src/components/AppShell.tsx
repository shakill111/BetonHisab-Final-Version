import React, { Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import toast from 'react-hot-toast';
import {
  BarChart3,
  Bell,
  BookOpen,
  Bug,
  Calculator,
  CalendarDays,
  CalendarHeart,
  CalendarOff,
  CheckCircle2,
  ChevronRight,
  Copy,
  Download,
  FileLock2,
  FolderLock,
  Globe,
  Headphones,
  Home,
  Inbox,
  KeyRound,
  LifeBuoy,
  LogIn,
  LogOut,
  Menu,
  MessageCircle,
  MessageSquarePlus,
  PhoneCall,
  RefreshCw,
  Scale,
  Share2,
  Smartphone,
  SunMoon,
  UserCircle,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext';
import { useOverlayHistory, useOverlayLayer } from '../context/OverlayHistoryContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { usePWAUpdate } from '../hooks/usePWAUpdate';
import { formatNumberLocalized } from '../utils/dateHelpers';
import { BottomSheet } from './BottomSheet';
import { BrandLogo, BrandWordmark } from './BrandLogo';
import { DemoAccountBanner } from './DemoAccountBanner';
import { HolidayAdjustmentsModal } from './HolidayAdjustmentsModal';
import { InfoHintButton } from './InfoHintButton';
import { LanguageToggle } from './LanguageToggle';
import { PWAInstallPromptSheet } from './PWAInstallPromptSheet';
import { FeaturePausedCard, MaintenanceScreen } from './PlatformStatusViews';
import { SkeletonLoader } from './SkeletonLoader';
import { ThemeToggle } from './ThemeToggle';
import {
  fetchFeatureFlags,
  fetchPublicPlatformConfig,
  type PublicPlatformConfig,
} from '../services/platformConfigService';
import { fetchMySupportUnreadSummary } from '../services/supportService';
import { useSupportRealtimeSync } from '../hooks/useSupportRealtimeSync';
import {
  SUPPORT_COUNTS_UPDATED_EVENT,
  getFeatureFlagKeyForWorkerPath,
  isMaintenanceWindowActive,
} from '../utils/supportHelpers';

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
      className={`relative inline-flex h-[26px] w-[46px] shrink-0 cursor-pointer select-none touch-manipulation [-webkit-tap-highlight-color:transparent] items-center rounded-full border transition-[background-color,border-color,transform] duration-[100ms] ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.94] shadow-[inset_0_1px_2px_rgba(0,0,0,0.16)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#75E900] dark:focus-visible:ring-[#B8FF35] ${
        checked
          ? 'bg-gradient-to-b from-[#8EF21A] to-[#6ED400] dark:from-[#C7FF59] dark:to-[#A9F51C] border-black/10 dark:border-white/30'
          : 'bg-[var(--bg-surface-2)] border-[var(--border-strong)]'
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-[20px] w-[20px] rounded-full shadow-[0_1px_3px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.95)] transition-transform duration-[110ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
          checked
            ? '[transform:translate3d(22px,0,0)] bg-white dark:bg-[#0C0E12]'
            : '[transform:translate3d(2px,0,0)] bg-gradient-to-b from-white to-[#EDF0F5]'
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
    isDemoAccount,
    language,
    setLanguage,
    notificationPrefs,
    setNotificationPrefs,
    requestPushPermission,
    holidayCompensationTarget,
    completedHolidayAdjustments,
    signOut,
  } = useApp();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const {
    updateAvailable,
    updating,
    updateFailed,
    hasUnsavedWork,
    applyUpdate,
    reopenUpdatePrompt,
    recoverStaleShell,
  } = usePWAUpdate();
  const overlayHistory = useOverlayHistory();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [installGuideOpen, setInstallGuideOpen] = useState(false);
  const [remindersSheetOpen, setRemindersSheetOpen] = useState(false);
  const [holidayModalOpen, setHolidayModalOpen] = useState(false);
  const [contactSheetOpen, setContactSheetOpen] = useState(false);
  const [logoutSheetOpen, setLogoutSheetOpen] = useState(false);
  const [shareSheetOpen, setShareSheetOpen] = useState(false);
  const [platformConfig, setPlatformConfig] = useState<PublicPlatformConfig | null>(null);
  const [featureFlags, setFeatureFlags] = useState<Record<string, boolean> | null>(null);
  const [supportUnreadCount, setSupportUnreadCount] = useState(0);

  const loadPlatformState = async (forceRefresh = false) => {
    const [cfg, flags] = await Promise.all([
      fetchPublicPlatformConfig(forceRefresh),
      fetchFeatureFlags(forceRefresh),
    ]);
    setPlatformConfig(cfg);
    setFeatureFlags(flags);
  };

  useEffect(() => {
    void loadPlatformState(false);
  }, []);

  useSupportRealtimeSync({
    userId: user?.id,
    enabled: Boolean(!isDemoAccount && user?.id),
  });

  useEffect(() => {
    if (isDemoAccount || !user?.id) {
      setSupportUnreadCount(0);
      return;
    }

    let cancelled = false;
    const refreshUnread = async () => {
      const summary = await fetchMySupportUnreadSummary({
        userId: user.id,
        isDemo: isDemoAccount,
      });
      if (!cancelled) {
        setSupportUnreadCount(summary.totalUnread);
      }
    };

    void refreshUnread();

    const onFocusOrEvent = () => {
      if (document.visibilityState === 'visible') {
        void refreshUnread();
      }
    };
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshUnread();
      }
    }, 60_000);

    window.addEventListener('focus', onFocusOrEvent);
    window.addEventListener(SUPPORT_COUNTS_UPDATED_EVENT, refreshUnread);
    document.addEventListener('visibilitychange', onFocusOrEvent);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocusOrEvent);
      window.removeEventListener(SUPPORT_COUNTS_UPDATED_EVENT, refreshUnread);
      document.removeEventListener('visibilitychange', onFocusOrEvent);
    };
  }, [isDemoAccount, location.pathname, user?.id]);

  useOverlayLayer({
    id: 'app-mobile-drawer',
    isOpen: sidebarOpen,
    onDismiss: () => setSidebarOpen(false),
    onRestore: () => setSidebarOpen(true),
  });

  useOverlayLayer({
    id: 'app-install-guide',
    isOpen: installGuideOpen,
    onDismiss: () => setInstallGuideOpen(false),
    onRestore: () => setInstallGuideOpen(true),
  });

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
    {
      to: '/tools',
      label: language === 'bn' ? 'ভল্ট, লোন ও মাইলফলক' : 'Vault, Loans & Milestones',
      icon: FolderLock,
    },
    { to: '/calculator', label: t('nav.calculator'), icon: Calculator },
    { to: '/settlement', label: t('nav.settlement'), icon: Scale },
    { to: '/reports', label: t('nav.reports'), icon: BarChart3 },
    { to: '/info', label: t('nav.infoHub'), icon: BookOpen },
  ];

  const handleInstallClick = async () => {
    if (isInstalled) return;
    if (isInstallable) {
      const installPromise = install();
      setSidebarOpen(false);
      await installPromise;
      return;
    }
    setSidebarOpen(false);
    setInstallGuideOpen(true);
  };

  const copyAppLink = async (shareUrl: string) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(shareUrl);
        return true;
      }
    } catch {
      // Fallback below
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = shareUrl;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      return copied;
    } catch {
      return false;
    }
  };

  const handleShareApp = async () => {
    const shareUrl = window.location.origin;
    const shareTitle = t('appName');
    const shareText = t('nav.shareMessage');

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: shareTitle,
          text: shareText,
          url: shareUrl,
        });
        setSidebarOpen(false);
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          setSidebarOpen(false);
          return;
        }
      }
    }

    const copied = await copyAppLink(shareUrl);
    if (copied) {
      toast.success(t('nav.linkCopiedToast'));
    }
    setSidebarOpen(false);
    setShareSheetOpen(true);
  };

  const handleLoginOrSwitch = async () => {
    overlayHistory?.prepareRouteExit();
    setSidebarOpen(false);
    if (user) {
      await signOut();
    }
    navigate('/login', { replace: true });
  };

  const handleCreateRealAccount = async () => {
    overlayHistory?.prepareRouteExit();
    setSidebarOpen(false);
    if (user) {
      await signOut();
    }
    navigate('/login?mode=signup', { replace: true });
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

  const handleOpenAccountSecurity = (isMobileDrawer: boolean) => {
    if (location.pathname !== '/profile') {
      overlayHistory?.prepareRouteExit();
    }
    setSidebarOpen(false);
    navigate('/profile?section=security#account-security', {
      replace: isMobileDrawer,
      state: { focusSecurity: true, ts: Date.now() },
    });
  };

  const renderSidebarSerial = (num: number, isActive = false) => {
    const label = String(num).padStart(2, '0');
    return (
      <span
        className={`inline-flex h-[20px] w-[22px] shrink-0 items-center justify-center rounded-[5px] font-mono text-[10px] font-semibold leading-none tabular-nums transition-colors ${
          isActive
            ? 'bg-[#B8FF35]/18 text-[#B8FF35] dark:bg-[#0C0E12]/14 dark:text-[#0C0E12]'
            : 'bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] text-[var(--text-muted)]'
        }`}
        aria-hidden="true"
      >
        {label}
      </span>
    );
  };

  const renderSidebarContent = (isMobileDrawer: boolean) => {
    const mainCount = primaryNavItems.length;
    const toolsCount = toolsNavItems.length + 1;
    const accountCount = 4;
    const totalSections = mainCount + toolsCount + accountCount;
    let serial = 0;

    return (
      <div className="flex flex-col h-full justify-between gap-4">
        <div className="space-y-4">
          {/* Brand Summary & Total Sections Counter */}
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
            <div className="flex items-center gap-2 min-w-0">
              <BrandLogo size={isMobileDrawer ? 28 : 30} />
              <div className="min-w-0">
                <BrandWordmark className="text-[15px] font-bold tracking-tight text-[var(--text-primary)] leading-tight block truncate" />
                <p className="text-[10.5px] font-medium text-[var(--text-muted)] leading-none mt-0.5 flex items-center gap-1.5">
                  <span>{language === 'bn' ? 'সব সেকশন' : 'All Sections'}</span>
                  <span className="font-mono font-semibold text-[var(--text-secondary)] tabular-nums">
                    {String(totalSections).padStart(2, '0')}
                  </span>
                </p>
              </div>
            </div>
            {isMobileDrawer && (
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                aria-label={t('nav.closeMenu')}
                className="app-press min-h-[34px] min-w-[34px] rounded-control border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-primary)] flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Section 1: Main 5 Tabs */}
          <section className="space-y-1.5">
            <div className="flex items-center justify-between px-2">
              <h2 className="text-[11px] font-semibold text-[var(--text-muted)] tracking-wide">
                {t('nav.menuSection')}
              </h2>
              <span className="font-mono text-[10px] font-semibold text-[var(--text-muted)] tabular-nums">
                {mainCount}
              </span>
            </div>

            <nav className="space-y-0.5" aria-label={t('nav.menuSection')}>
              {primaryNavItems.map((item) => {
                const Icon = item.icon;
                const itemNumber = ++serial;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    replace={isMobileDrawer}
                    onClick={(e) => {
                      if (location.pathname === item.to) {
                        if (isMobileDrawer) e.preventDefault();
                        setSidebarOpen(false);
                        return;
                      }
                      overlayHistory?.prepareRouteExit();
                      setSidebarOpen(false);
                    }}
                    className={({ isActive }) =>
                      `app-press min-h-[var(--btn-h-sm)] flex items-center gap-2.5 rounded-control px-2.5 py-2 text-[length:var(--btn-text-sm)] tracking-tight whitespace-nowrap ${
                        isActive
                          ? 'bg-gradient-to-b from-[#1C2029] to-[#0C0E12] text-[#B8FF35] border border-white/14 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_3px_10px_-3px_rgba(0,0,0,0.28)] dark:from-[#C7FF59] dark:to-[#A8F21D] dark:text-[#0C0E12] dark:border-white/30 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.62),0_4px_12px_-3px_rgba(184,255,53,0.3)] font-bold'
                          : 'font-semibold text-[var(--text-secondary)] border border-transparent hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {renderSidebarSerial(itemNumber, isActive)}
                        <Icon
                          className={`w-[16px] h-[16px] shrink-0 ${
                            isActive ? 'text-[#B8FF35] dark:text-[#0C0E12]' : 'text-[var(--text-muted)]'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="truncate">{item.label}</span>
                      </>
                    )}
                  </NavLink>
                );
              })}
            </nav>
          </section>

          {/* Section 2: Tools & Resources */}
          <section className="pt-3 border-t border-[var(--border-subtle)] space-y-1.5">
            <div className="flex items-center justify-between px-2">
              <h2 className="text-[11px] font-semibold text-[var(--text-muted)] tracking-wide">
                {t('nav.toolsSection')}
              </h2>
              <span className="font-mono text-[10px] font-semibold text-[var(--text-muted)] tabular-nums">
                {toolsCount}
              </span>
            </div>
            <nav className="space-y-0.5" aria-label={t('nav.toolsSection')}>
              {toolsNavItems.map((item) => {
                const Icon = item.icon;
                const itemNumber = ++serial;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    replace={isMobileDrawer}
                    onClick={(e) => {
                      if (location.pathname === item.to) {
                        if (isMobileDrawer) e.preventDefault();
                        setSidebarOpen(false);
                        return;
                      }
                      overlayHistory?.prepareRouteExit();
                      setSidebarOpen(false);
                    }}
                    className={({ isActive }) =>
                      `app-press min-h-[var(--btn-h-sm)] flex items-center gap-2.5 rounded-control px-2.5 py-2 text-[length:var(--btn-text-sm)] tracking-tight whitespace-nowrap ${
                        isActive
                          ? 'bg-gradient-to-b from-[#1C2029] to-[#0C0E12] text-[#B8FF35] border border-white/14 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_3px_10px_-3px_rgba(0,0,0,0.28)] dark:from-[#C7FF59] dark:to-[#A8F21D] dark:text-[#0C0E12] dark:border-white/30 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.62),0_4px_12px_-3px_rgba(184,255,53,0.3)] font-bold'
                          : 'font-semibold text-[var(--text-secondary)] border border-transparent hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {renderSidebarSerial(itemNumber, isActive)}
                        <Icon
                          className={`w-[16px] h-[16px] shrink-0 ${
                            isActive ? 'text-[#B8FF35] dark:text-[#0C0E12]' : 'text-[var(--text-muted)]'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="truncate">{item.label}</span>
                      </>
                    )}
                  </NavLink>
                );
              })}

              {(() => {
                const itemNumber = ++serial;
                return (
                  <button
                    type="button"
                    onClick={() => {
                      setSidebarOpen(false);
                      setHolidayModalOpen(true);
                    }}
                    className="app-press w-full min-h-[var(--btn-h-sm)] flex items-center justify-between gap-2 rounded-control border border-transparent px-2.5 py-2 text-[length:var(--btn-text-sm)] font-semibold tracking-tight text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      {renderSidebarSerial(itemNumber, false)}
                      <CalendarHeart className="w-[16px] h-[16px] text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                      <span className="truncate">{t('profile.holidayAdjustmentsLink')}</span>
                    </span>
                    <span className="px-1.5 py-0.5 rounded-badge bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] text-[10.5px] font-mono font-semibold text-[var(--text-primary)] tabular-nums shrink-0">
                      {formatNumberLocalized(completedHolidayAdjustments, language)}/
                      {formatNumberLocalized(holidayCompensationTarget, language)}
                    </span>
                  </button>
                );
              })()}
            </nav>
          </section>

          {/* Section 3: Account, Security & Support */}
          <section className="pt-3 border-t border-[var(--border-subtle)] space-y-1.5">
            <div className="px-2 space-y-0.5">
              <div className="flex items-center justify-between">
                <h2 className="text-[11px] font-semibold text-[var(--text-muted)] tracking-wide">
                  {t('nav.accountSection')}
                </h2>
                <span className="font-mono text-[10px] font-semibold text-[var(--text-muted)] tabular-nums">
                  {accountCount}
                </span>
              </div>
              {isDemoAccount && (
                <p className="text-[11px] font-semibold text-[#A64700] dark:text-[#FFA754] leading-snug">
                  {t('demo.sidebarStatus')}
                </p>
              )}
            </div>

            <div className="space-y-0.5">
              {isDemoAccount && (
                <button
                  type="button"
                  onClick={() => void handleCreateRealAccount()}
                  className="btn-sm w-full mb-1.5 flex items-center justify-between gap-2 liquid-neon-btn px-3 py-2 tracking-tight"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <UserPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{t('demo.sidebarSignUpCta')}</span>
                  </span>
                  <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </button>
              )}
              {(() => {
                const itemNumber = ++serial;
                return (
                  <button
                    type="button"
                    onClick={() => handleOpenAccountSecurity(isMobileDrawer)}
                    className="app-press w-full min-h-[var(--btn-h-sm)] flex items-center justify-between gap-2 rounded-control border border-transparent px-2.5 py-2 text-[length:var(--btn-text-sm)] font-semibold tracking-tight text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      {renderSidebarSerial(itemNumber, false)}
                      <KeyRound className="w-[16px] h-[16px] text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                      <span className="truncate">{t('nav.accountSecurityLink')}</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                  </button>
                );
              })()}

              {(() => {
                const itemNumber = ++serial;
                return (
                  <NavLink
                    to="/support"
                    replace={isMobileDrawer}
                    onClick={(e) => {
                      if (location.pathname === '/support') {
                        if (isMobileDrawer) e.preventDefault();
                        setSidebarOpen(false);
                        return;
                      }
                      overlayHistory?.prepareRouteExit();
                      setSidebarOpen(false);
                    }}
                    className={({ isActive }) =>
                      `app-press w-full min-h-[var(--btn-h-sm)] flex items-center justify-between gap-2 rounded-control px-2.5 py-2 text-[length:var(--btn-text-sm)] tracking-tight ${
                        isActive
                          ? 'bg-gradient-to-b from-[#1C2029] to-[#0C0E12] text-[#B8FF35] border border-white/14 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_3px_10px_-3px_rgba(0,0,0,0.28)] dark:from-[#C7FF59] dark:to-[#A8F21D] dark:text-[#0C0E12] dark:border-white/30 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.62),0_4px_12px_-3px_rgba(184,255,53,0.3)] font-bold'
                          : 'font-semibold text-[var(--text-secondary)] border border-transparent hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span className="flex items-center gap-2.5 min-w-0">
                          {renderSidebarSerial(itemNumber, isActive)}
                          <Headphones
                            className={`w-[16px] h-[16px] shrink-0 ${
                              isActive ? 'text-[#B8FF35] dark:text-[#0C0E12]' : 'text-[var(--text-muted)]'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="truncate">
                            {language === 'bn' ? 'সাপোর্ট, ফিডব্যাক ও বাগ' : 'Support & Feedback'}
                          </span>
                        </span>
                        <span className="flex items-center gap-1.5 shrink-0">
                          {supportUnreadCount > 0 && (
                            <span
                              className={`inline-flex min-w-[20px] h-5 items-center justify-center rounded-full px-1.5 text-[10.5px] font-bold tabular-nums ${
                                isActive
                                  ? 'bg-[#B8FF35] text-[#0C0E12] dark:bg-[#0C0E12] dark:text-[#B8FF35]'
                                  : 'bg-[#0C0E12] text-[#B8FF35] dark:bg-[#B8FF35] dark:text-[#0C0E12]'
                              }`}
                              aria-label={
                                language === 'bn'
                                  ? `${formatNumberLocalized(supportUnreadCount, language)}টি নতুন আপডেট`
                                  : `${supportUnreadCount} unread updates`
                              }
                            >
                              {formatNumberLocalized(supportUnreadCount > 99 ? 99 : supportUnreadCount, language)}
                            </span>
                          )}
                          <ChevronRight
                            className={`w-4 h-4 shrink-0 ${
                              isActive ? 'text-[#B8FF35] dark:text-[#0C0E12]' : 'text-[var(--text-muted)]'
                            }`}
                            aria-hidden="true"
                          />
                        </span>
                      </>
                    )}
                  </NavLink>
                );
              })()}

              {(() => {
                const itemNumber = ++serial;
                return (
                  <NavLink
                    to="/privacy-policy"
                    state={{ from: location.pathname }}
                    replace={isMobileDrawer}
                    onClick={(e) => {
                      if (location.pathname === '/privacy-policy') {
                        if (isMobileDrawer) e.preventDefault();
                        setSidebarOpen(false);
                        return;
                      }
                      overlayHistory?.prepareRouteExit();
                      setSidebarOpen(false);
                    }}
                    className={({ isActive }) =>
                      `app-press w-full min-h-[var(--btn-h-sm)] flex items-center justify-between gap-2 rounded-control px-2.5 py-2 text-[length:var(--btn-text-sm)] tracking-tight ${
                        isActive
                          ? 'bg-gradient-to-b from-[#1C2029] to-[#0C0E12] text-[#B8FF35] border border-white/14 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_3px_10px_-3px_rgba(0,0,0,0.28)] dark:from-[#C7FF59] dark:to-[#A8F21D] dark:text-[#0C0E12] dark:border-white/30 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.62),0_4px_12px_-3px_rgba(184,255,53,0.3)] font-bold'
                          : 'font-semibold text-[var(--text-secondary)] border border-transparent hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span className="flex items-center gap-2.5 min-w-0">
                          {renderSidebarSerial(itemNumber, isActive)}
                          <FileLock2
                            className={`w-[16px] h-[16px] shrink-0 ${
                              isActive ? 'text-[#B8FF35] dark:text-[#0C0E12]' : 'text-[var(--text-muted)]'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="truncate">{t('profile.privacyPolicyLink')}</span>
                        </span>
                        <ChevronRight
                          className={`w-4 h-4 shrink-0 ${
                            isActive ? 'text-[#B8FF35] dark:text-[#0C0E12]' : 'text-[var(--text-muted)]'
                          }`}
                          aria-hidden="true"
                        />
                      </>
                    )}
                  </NavLink>
                );
              })()}

              {(() => {
                const itemNumber = ++serial;
                return (
                  <button
                    type="button"
                    onClick={handleLoginOrSwitch}
                    className="app-press w-full min-h-[var(--btn-h-sm)] flex items-center justify-between gap-2 rounded-control border border-transparent px-2.5 py-2 text-[length:var(--btn-text-sm)] font-semibold tracking-tight text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      {renderSidebarSerial(itemNumber, false)}
                      <LogIn className="w-[16px] h-[16px] text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        {user ? t('nav.switchAccount') : t('nav.loginSignup')}
                      </span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                  </button>
                );
              })()}
            </div>
          </section>

          {/* Section 4: App & Preferences */}
          <section className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
            <h2 className="px-2 text-[11px] font-semibold text-[var(--text-muted)] tracking-wide">
              {t('nav.appSection')}
            </h2>
            <div className="space-y-2.5 px-1">
              {/* Theme Mode (Light / Dark / System) */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                  <SunMoon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{t('profile.themeHeading')}</span>
                </div>
                <ThemeToggle variant="segmented" />
              </div>

              {/* Language Selector */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                  <Globe className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{t('profile.language')}</span>
                </div>
                <div className="grid grid-cols-2 gap-1 rounded-control p-1 border border-[var(--border-subtle)] bg-[var(--bg-surface-2)]">
                  <button
                    type="button"
                    onClick={() => setLanguage('bn')}
                    className={`app-press min-h-[var(--btn-h-xs)] rounded-[8px] text-[length:var(--btn-text-xs)] ${
                      language === 'bn'
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-bold border border-[var(--border-subtle)] shadow-[inset_0_1px_0_var(--specular-top),0_1px_2px_rgba(10,12,18,0.08)]'
                        : 'text-[var(--text-muted)] font-medium hover:text-[var(--text-primary)]'
                    }`}
                  >
                    বাংলা
                  </button>
                  <button
                    type="button"
                    onClick={() => setLanguage('en')}
                    className={`app-press min-h-[var(--btn-h-xs)] rounded-[8px] text-[length:var(--btn-text-xs)] ${
                      language === 'en'
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-bold border border-[var(--border-subtle)] shadow-[inset_0_1px_0_var(--specular-top),0_1px_2px_rgba(10,12,18,0.08)]'
                        : 'text-[var(--text-muted)] font-medium hover:text-[var(--text-primary)]'
                    }`}
                  >
                    English
                  </button>
                </div>
              </div>

              {/* Reminders & Install App */}
              <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    setSidebarOpen(false);
                    setRemindersSheetOpen(true);
                  }}
                  className="app-press w-full min-h-[var(--btn-h-sm)] flex items-center justify-between gap-2 rounded-control px-2 py-2 text-[length:var(--btn-text-sm)] font-semibold tracking-tight text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]"
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Bell className="w-[17px] h-[17px] text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                    <span className="truncate">{t('profile.notificationsHeading')}</span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                </button>

                <div className="flex items-center gap-2">
                  {isInstalled ? (
                    <div className="flex-1 min-w-0 min-h-[38px] rounded-control bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] px-3 py-1.5 flex items-center gap-2 text-xs font-semibold text-accent-neon shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">{t('nav.appInstalled')}</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={handleInstallClick}
                      className="btn-sm app-press flex-1 min-w-0 rounded-control bg-gradient-to-b from-[#1C2029] to-[#0C0E12] dark:from-[#222732] dark:to-[#161A22] border border-white/14 dark:border-[var(--border-strong)] px-3 py-1.5 flex items-center justify-center gap-1.5 text-white hover:border-[#B8FF35]/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_2px_8px_-2px_rgba(0,0,0,0.28)]"
                    >
                      <Download className="w-3.5 h-3.5 text-[#B8FF35] shrink-0" aria-hidden="true" />
                      <span className="truncate">{t('nav.installApp')}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      void handleShareApp();
                    }}
                    aria-label={t('nav.shareApp')}
                    className="btn-sm app-press shrink-0 rounded-control border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-2)] px-3 py-1.5 flex items-center justify-center gap-1.5 text-[var(--text-primary)] shadow-[inset_0_1px_0_var(--specular-top)]"
                  >
                    <Share2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{t('nav.shareApp')}</span>
                  </button>
                </div>

              {updateAvailable && (
                <button
                  type="button"
                  disabled={updating}
                  onClick={() => {
                    if (updateFailed) {
                      void recoverStaleShell();
                      return;
                    }
                    if (hasUnsavedWork) {
                      setSidebarOpen(false);
                      reopenUpdatePrompt();
                      return;
                    }
                    void applyUpdate(false);
                  }}
                  className="btn-sm w-full liquid-neon-btn px-3 py-1.5 flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 shrink-0 ${updating ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span className="truncate">
                    {updating
                      ? t('pwa.sidebarUpdating')
                      : updateFailed
                        ? t('pwa.recoverShellBtn')
                        : t('pwa.sidebarUpdateAvailable')}
                  </span>
                </button>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Sign-Out Button at Bottom */}
      {user && (
        <div className="pt-3 border-t border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => {
              setSidebarOpen(false);
              setLogoutSheetOpen(true);
            }}
            className="btn-sm w-full rounded-control border border-[#E5484D]/35 bg-[#E5484D]/[0.08] hover:bg-[#E5484D] text-[#C62828] dark:text-[#FF6B6E] hover:text-white px-4 py-2 flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{t('auth.signOut')}</span>
          </button>
        </div>
      )}
    </div>
    );
  };

  const maintenanceActive = isMaintenanceWindowActive(platformConfig?.maintenance);
  const currentFlagKey = getFeatureFlagKeyForWorkerPath(location.pathname);
  const isCurrentRoutePaused = Boolean(currentFlagKey && featureFlags?.[currentFlagKey] === false);

  if (maintenanceActive && !location.pathname.startsWith('/support')) {
    return (
      <MaintenanceScreen
        config={platformConfig!.maintenance!}
        language={language}
        onRetry={() => {
          void loadPlatformState(true);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <PWAInstallPromptSheet />

      <div className="w-full min-h-screen relative bg-[var(--bg-canvas)] overflow-x-clip lg:grid lg:grid-cols-[292px_1fr] xl:grid-cols-[312px_1fr] lg:gap-6 lg:px-6 lg:py-6">
        {/* Desktop Navigation Rail */}
        <aside className="hidden lg:flex lg:flex-col lg:sticky lg:top-6 lg:h-[calc(100vh-3rem)] rounded-card glossy-card p-4 overflow-y-auto overscroll-contain">
          {renderSidebarContent(false)}
        </aside>

        {/* Mobile Left Slide-Over Sidebar Drawer */}
        <AnimatePresence>
          {sidebarOpen && (
            <motion.div
              key="app-mobile-drawer-layer"
              initial={{ opacity: 1 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 1, pointerEvents: 'none' }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 z-50 lg:hidden overscroll-contain"
            >
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, pointerEvents: 'none' }}
                transition={{ duration: 0.14 }}
                onClick={() => setSidebarOpen(false)}
                style={{ willChange: 'opacity' }}
                className="fixed inset-0 bg-[#0C0E12]/68 overscroll-contain"
                aria-hidden="true"
              />
              <motion.aside
                role="dialog"
                aria-modal="true"
                aria-label={t('nav.openMenu')}
                initial={{ x: '-100%' }}
                animate={{ x: 0 }}
                exit={{ x: '-100%', pointerEvents: 'none' }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                style={{ willChange: 'transform' }}
                className="relative z-10 h-full w-[min(86vw,328px)] bg-[var(--bg-surface)] border-r border-[var(--border-subtle)] shadow-xl p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] overflow-y-auto overscroll-contain"
              >
                {renderSidebarContent(true)}
              </motion.aside>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Install Guide Modal when native browser prompt isn't available yet */}
        <AnimatePresence>
          {installGuideOpen && (
            <motion.div
              key="app-install-guide-layer"
              initial={{ opacity: 1 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 1, pointerEvents: 'none' }}
              transition={{ duration: 0.14 }}
              className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center p-4 overscroll-contain"
            >
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, pointerEvents: 'none' }}
                transition={{ duration: 0.12 }}
                onClick={() => setInstallGuideOpen(false)}
                style={{ willChange: 'opacity' }}
                className="fixed inset-0 bg-[#0C0E12]/68 overscroll-contain"
                aria-hidden="true"
              />
              <motion.div
                role="dialog"
                aria-modal="true"
                aria-label={t('nav.installGuideTitle')}
                initial={{ opacity: 0, y: 12, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.97, pointerEvents: 'none' }}
                transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                style={{ willChange: 'transform, opacity' }}
                className="relative z-10 w-full max-w-sm rounded-card border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="h-9 w-9 rounded-chip bg-[#0C0E12] text-[#B8FF35] flex items-center justify-center shrink-0">
                      <Smartphone className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <h2 className="text-sm font-bold text-[var(--text-primary)] truncate">
                      {t('nav.installGuideTitle')}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setInstallGuideOpen(false)}
                    aria-label={t('common.close')}
                    className="min-h-[34px] min-w-[34px] rounded-control text-[var(--text-muted)] hover:bg-[var(--bg-surface-2)] flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-2 text-xs text-[var(--text-secondary)] leading-relaxed">
                  {!isIOS && (
                    <div className="rounded-control glossy-subcard p-3">
                      {t('nav.installGuideAndroid')}
                    </div>
                  )}
                  <div className="rounded-control glossy-subcard p-3">
                    {t('nav.installGuideIos')}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setInstallGuideOpen(false)}
                  className="btn-md w-full liquid-neon-btn"
                >
                  {t('common.close')}
                </button>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Main Mobile-First Viewport Column */}
        <div className="flex flex-col min-h-screen min-w-0 lg:min-h-0">
          {/* Unified Mobile Sticky Top Bar with Top-Left Menu Trigger + Brand Logo (No Info Hub icon) */}
          <header className="sticky top-0 z-30 top-header-safe px-4 sm:px-6 glass-bar border-b flex items-center justify-between lg:hidden">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label={
                  supportUnreadCount > 0
                    ? `${t('nav.openMenu')} (${supportUnreadCount})`
                    : t('nav.openMenu')
                }
                aria-expanded={sidebarOpen}
                className="app-press relative min-h-[38px] min-w-[38px] flex items-center justify-center rounded-control border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[inset_0_1px_0_var(--specular-top)] shrink-0"
              >
                <Menu className="w-5 h-5" aria-hidden="true" />
                {supportUnreadCount > 0 && (
                  <span
                    className="app-shimmer-badge absolute -top-1 -right-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-gradient-to-b from-[#1C2029] to-[#0C0E12] dark:from-[#C7FF59] dark:to-[#A8F21D] px-1 text-[10px] font-bold text-[#B8FF35] dark:text-[#0C0E12] ring-2 ring-[var(--bg-surface)] tabular-nums"
                    aria-hidden="true"
                  >
                    {supportUnreadCount > 9 ? '9+' : formatNumberLocalized(supportUnreadCount, language)}
                  </span>
                )}
              </button>

              <NavLink
                to="/"
                className="flex items-center gap-2 text-base font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0"
              >
                <BrandLogo size={32} />
                <BrandWordmark className="text-[17px] font-bold tracking-tight text-[var(--text-primary)]" />
              </NavLink>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <ThemeToggle variant="compact" />
              <LanguageToggle />
            </div>
          </header>

          {/* Animated Page Outlet */}
          <main className="flex-1 min-w-0 px-4 sm:px-6 pt-3 sm:pt-4 main-safe-pb lg:px-0 lg:pt-0 lg:pb-8">
            {isDemoAccount && location.pathname !== '/' && (
              <DemoAccountBanner variant="strip" />
            )}
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.08, ease: [0.2, 0, 0, 1] }}
            >
              <Suspense fallback={<SkeletonLoader />}>
                {isCurrentRoutePaused ? <FeaturePausedCard language={language} /> : <Outlet />}
              </Suspense>
            </motion.div>
          </main>

          {/* Fixed 5-Tab Bottom Navigation Bar */}
          <nav
            aria-label="Mobile bottom navigation"
            className="lg:hidden fixed bottom-0 left-0 right-0 z-40 glass-bar border-t bottom-nav-safe"
          >
            <div className="w-full max-w-2xl mx-auto grid grid-cols-5 h-16 items-center px-2 sm:px-6 gap-1">
              {primaryNavItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      `app-press relative min-h-[46px] flex flex-col items-center justify-center gap-0.5 rounded-control ${
                        isActive
                          ? 'text-[#B8FF35] dark:text-[#0C0E12]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && (
                          <motion.span
                            layoutId="bottom-nav-active-pill"
                            transition={{ type: 'spring', stiffness: 640, damping: 38, mass: 0.7 }}
                            className="absolute inset-x-0.5 inset-y-1 rounded-control bg-gradient-to-b from-[#1C2029] to-[#0C0E12] border border-white/14 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_3px_10px_-3px_rgba(0,0,0,0.3)] dark:from-[#C7FF59] dark:to-[#A8F21D] dark:border-white/30 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.62),0_4px_12px_-3px_rgba(184,255,53,0.32)]"
                            aria-hidden="true"
                          />
                        )}
                        <Icon
                          className="relative z-10 w-[18px] h-[18px] shrink-0"
                          strokeWidth={isActive ? 2.25 : 1.8}
                          aria-hidden="true"
                        />
                        <span
                          className={`relative z-10 text-[11px] leading-none whitespace-nowrap ${
                            isActive ? 'font-semibold' : 'font-medium'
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
        titleExtra={
          <InfoHintButton
            title={t('profile.remindersInfoTitle')}
            body={t('profile.remindersInfoBody')}
            ariaLabel={t('profile.remindersInfoTitle')}
          />
        }
        historyId="app-reminders"
        onRestore={() => setRemindersSheetOpen(true)}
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

      {/* BottomSheet: Contact Support Hub */}
      <BottomSheet
        isOpen={contactSheetOpen}
        onClose={() => setContactSheetOpen(false)}
        title={language === 'bn' ? 'সাপোর্ট, ফিডব্যাক ও বাগ রিপোর্ট' : 'Support, Feedback & Bugs'}
        historyId="app-contact"
        onRestore={() => setContactSheetOpen(true)}
      >
        <div className="space-y-3">
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{t('profile.contactUsDesc')}</p>
          <div className="grid grid-cols-1 gap-2">
            {(
              [
                {
                  to: '/support?tab=support',
                  icon: LifeBuoy,
                  label: language === 'bn' ? 'সাপোর্ট টিকেট পাঠান' : 'Submit Support Ticket',
                },
                {
                  to: '/support?tab=feedback',
                  icon: MessageSquarePlus,
                  label: language === 'bn' ? 'ফিডব্যাক / ফিচার অনুরোধ' : 'Feedback / Feature Request',
                },
                {
                  to: '/support?tab=bug_report',
                  icon: Bug,
                  label: language === 'bn' ? 'বাগ রিপোর্ট করুন' : 'Report a Bug',
                },
                {
                  to: '/support?tab=my_tickets',
                  icon: Inbox,
                  label: language === 'bn' ? 'আমার টিকেট ও উত্তর' : 'My Tickets & Replies',
                },
              ] as const
            ).map(({ to, icon: ItemIcon, label }) => (
              <Link
                key={to}
                to={to}
                replace
                onClick={() => {
                  overlayHistory?.prepareRouteExit();
                  setContactSheetOpen(false);
                }}
                className="btn-md flex w-full items-center justify-between gap-2 rounded-control glossy-subcard px-3.5 text-[var(--text-primary)]"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <ItemIcon className="h-4 w-4 text-accent-neon shrink-0" aria-hidden="true" />
                  <span className="truncate">{label}</span>
                </span>
                <span className="flex items-center gap-1.5 shrink-0">
                  {to === '/support?tab=my_tickets' && supportUnreadCount > 0 && (
                    <span className="inline-flex min-w-[20px] h-5 items-center justify-center rounded-full bg-[#0C0E12] text-[#B8FF35] dark:bg-[#B8FF35] dark:text-[#0C0E12] px-1.5 text-[10.5px] font-bold tabular-nums">
                      {formatNumberLocalized(supportUnreadCount > 99 ? 99 : supportUnreadCount, language)}
                    </span>
                  )}
                  <ChevronRight className="h-4 w-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                </span>
              </Link>
            ))}
          </div>
          <Link
            to="/info?tab=helplines"
            replace
            onClick={(e) => {
              if (location.pathname === '/info') {
                e.preventDefault();
                setContactSheetOpen(false);
                return;
              }
              overlayHistory?.prepareRouteExit();
              setContactSheetOpen(false);
            }}
            className="btn-md flex w-full items-center justify-center gap-2 liquid-neon-btn px-4 py-3"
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
        historyId="app-logout"
        onRestore={() => setLogoutSheetOpen(true)}
      >
        <div className="grid grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            onClick={() => setLogoutSheetOpen(false)}
            className="btn-md rounded-control glossy-subcard px-4 text-[var(--text-primary)] active:scale-[0.98] transition-transform"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={async () => {
              overlayHistory?.prepareRouteExit();
              setLogoutSheetOpen(false);
              await signOut();
              navigate('/login', { replace: true });
            }}
            className="btn-md liquid-red-btn px-4"
          >
            {t('profile.confirmLogoutBtn')}
          </button>
        </div>
      </BottomSheet>

      {/* BottomSheet: Fallback Share Sheet (when native Web Share API is unavailable) */}
      <BottomSheet
        isOpen={shareSheetOpen}
        onClose={() => setShareSheetOpen(false)}
        title={t('nav.shareSheetTitle')}
        historyId="app-share"
        onRestore={() => setShareSheetOpen(true)}
      >
        <div className="space-y-3">
          <div className="rounded-card glossy-subcard px-3.5 py-3 text-xs font-semibold text-[var(--text-secondary)] break-all select-text">
            {typeof window !== 'undefined' ? window.location.origin : ''}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <a
              href={`https://wa.me/?text=${encodeURIComponent(
                `${t('nav.shareMessage')} ${typeof window !== 'undefined' ? window.location.origin : ''}`
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setShareSheetOpen(false)}
              className="btn-md liquid-neon-btn px-4 py-2.5 flex items-center justify-center gap-2"
            >
              <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>WhatsApp</span>
            </a>

            <button
              type="button"
              onClick={async () => {
                const ok = await copyAppLink(window.location.origin);
                if (ok) toast.success(t('nav.linkCopiedToast'));
                setShareSheetOpen(false);
              }}
              className="btn-md app-btn-dark px-4 py-2.5 flex items-center justify-center gap-2"
            >
              <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t('nav.copyLinkBtn')}</span>
            </button>
          </div>
        </div>
      </BottomSheet>

      {/* Holiday Adjustments Modal */}
      <HolidayAdjustmentsModal
        isOpen={holidayModalOpen}
        onClose={() => setHolidayModalOpen(false)}
        historyId="app-holiday-adjustments"
        onRestore={() => setHolidayModalOpen(true)}
      />
    </div>
  );
};
