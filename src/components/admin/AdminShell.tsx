import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowUpCircle,
  Bell,
  Briefcase,
  Building2,
  CalendarDays,
  Clock,
  Database,
  FileCode2,
  FileText,
  Globe,
  HelpCircle,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  Monitor,
  Moon,
  Palette,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sun,
  ToggleLeft,
  Trash2,
  UserCheck,
  UserCog,
  Users,
  UserX,
  Wallet,
  Wrench,
  X,
  Bug,
  ClipboardList,
  ExternalLink,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useApp } from '../../context/AppContext';
import { useOverlayHistory, useOverlayLayer } from '../../context/OverlayHistoryContext';
import { useTheme } from '../../context/ThemeContext';
import { getAdminRoleLabel, type AdminPermission } from '../../services/adminAuthHelpers';
import { fetchAdminSupportCounts } from '../../services/adminService';
import { fetchQuickMigrationAlertSummary } from '../../services/migrationDiagnosticsService';
import {
  MIGRATION_STATUS_UPDATED_EVENT,
  type MigrationStatusUpdatedDetail,
} from '../../utils/migrationDiagnostics';
import {
  SUPPORT_COUNTS_UPDATED_EVENT,
  type AdminSupportCounts,
} from '../../utils/supportHelpers';
import { BrandLogo } from '../BrandLogo';

interface NavItem {
  to: string;
  labelKey: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: AdminPermission;
  end?: boolean;
}

interface NavGroup {
  groupKey: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    groupKey: 'admin.navGroup.overview',
    items: [
      { to: '/admin', labelKey: 'admin.nav.dashboard', icon: LayoutDashboard, end: true },
    ],
  },
  {
    groupKey: 'admin.navGroup.users',
    items: [
      { to: '/admin/users', labelKey: 'admin.nav.allUsers', icon: Users, permission: 'view_users', end: true },
      { to: '/admin/users/active', labelKey: 'admin.nav.activeUsers', icon: UserCheck, permission: 'view_users' },
      { to: '/admin/users/suspended', labelKey: 'admin.nav.suspendedUsers', icon: UserX, permission: 'view_users' },
      { to: '/admin/users/deletions', labelKey: 'admin.nav.deletionQueue', icon: Trash2, permission: 'view_users' },
    ],
  },
  {
    groupKey: 'admin.navGroup.application',
    items: [
      { to: '/admin/settings', labelKey: 'admin.nav.generalSettings', icon: Settings, permission: 'manage_settings', end: true },
      { to: '/admin/settings/branding', labelKey: 'admin.nav.branding', icon: Palette, permission: 'manage_settings' },
      { to: '/admin/settings/features', labelKey: 'admin.nav.featureControls', icon: ToggleLeft, permission: 'manage_settings' },
      { to: '/admin/settings/registration', labelKey: 'admin.nav.registration', icon: UserCog, permission: 'manage_settings' },
      { to: '/admin/settings/maintenance', labelKey: 'admin.nav.maintenance', icon: Wrench, permission: 'manage_settings' },
      { to: '/admin/settings/version', labelKey: 'admin.nav.versionControl', icon: ArrowUpCircle, permission: 'manage_settings' },
    ],
  },
  {
    groupKey: 'admin.navGroup.rmg',
    items: [
      { to: '/admin/rmg/companies', labelKey: 'admin.nav.companies', icon: Building2, permission: 'manage_reference_data' },
      { to: '/admin/rmg/designations', labelKey: 'admin.nav.designations', icon: Briefcase, permission: 'manage_reference_data' },
      { to: '/admin/rmg/grades', labelKey: 'admin.nav.grades', icon: Wallet, permission: 'manage_reference_data' },
      { to: '/admin/rmg/policies', labelKey: 'admin.nav.workRules', icon: Clock, permission: 'manage_reference_data' },
      { to: '/admin/rmg/holidays', labelKey: 'admin.nav.holidays', icon: CalendarDays, permission: 'manage_reference_data' },
    ],
  },
  {
    groupKey: 'admin.navGroup.communication',
    items: [
      { to: '/admin/notifications', labelKey: 'admin.nav.notifications', icon: Bell, permission: 'manage_notifications' },
      { to: '/admin/content', labelKey: 'admin.nav.content', icon: FileText, permission: 'manage_content' },
      { to: '/admin/helplines', labelKey: 'admin.nav.helplines', icon: HelpCircle, permission: 'manage_content' },
    ],
  },
  {
    groupKey: 'admin.navGroup.monetization',
    items: [
      { to: '/admin/ads', labelKey: 'admin.nav.ads', icon: Megaphone, permission: 'manage_ads' },
    ],
  },
  {
    groupKey: 'admin.navGroup.support',
    items: [
      { to: '/admin/support', labelKey: 'admin.nav.supportTickets', icon: LifeBuoy, permission: 'view_support', end: true },
      { to: '/admin/support/feedback', labelKey: 'admin.nav.feedback', icon: MessageSquare, permission: 'view_support' },
      { to: '/admin/support/bugs', labelKey: 'admin.nav.bugReports', icon: Bug, permission: 'view_support' },
    ],
  },
  {
    groupKey: 'admin.navGroup.system',
    items: [
      { to: '/admin/system/diagnostics', labelKey: 'admin.nav.diagnostics', icon: ShieldCheck, permission: 'view_system_health' },
      { to: '/admin/system/health', labelKey: 'admin.nav.systemHealth', icon: Activity, permission: 'view_system_health' },
      { to: '/admin/system/database', labelKey: 'admin.nav.databaseStatus', icon: Database, permission: 'view_system_health' },
      { to: '/admin/system/migrations', labelKey: 'admin.nav.migrations', icon: FileCode2, permission: 'view_system_health' },
      { to: '/admin/system/security', labelKey: 'admin.nav.security', icon: Shield, permission: 'view_system_health' },
      { to: '/admin/system/audit', labelKey: 'admin.nav.auditLogs', icon: ClipboardList, permission: 'view_audit_logs' },
    ],
  },
  {
    groupKey: 'admin.navGroup.admin',
    items: [
      { to: '/admin/account/profile', labelKey: 'admin.nav.adminProfile', icon: SlidersHorizontal },
      { to: '/admin/account/access', labelKey: 'admin.nav.adminAccess', icon: ShieldAlert, permission: 'manage_admin_roles' },
      { to: '/admin/account/security', labelKey: 'admin.nav.passwordSecurity', icon: KeyRound },
    ],
  },
];

const ADMIN_DESKTOP_MODE_STORAGE_KEY = 'betonhisab_admin_desktop_mode_v1';
const DESKTOP_VIEWPORT_CONTENT = 'width=1280, viewport-fit=cover';
const FALLBACK_MOBILE_VIEWPORT_CONTENT = 'width=device-width, initial-scale=1.0, viewport-fit=cover';
const DESKTOP_BREAKPOINT_PX = 1024;

function readStoredDesktopMode(): boolean {
  try {
    return window.localStorage.getItem(ADMIN_DESKTOP_MODE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeStoredDesktopMode(enabled: boolean): void {
  try {
    if (enabled) {
      window.localStorage.setItem(ADMIN_DESKTOP_MODE_STORAGE_KEY, '1');
    } else {
      window.localStorage.removeItem(ADMIN_DESKTOP_MODE_STORAGE_KEY);
    }
  } catch {
    // Ignore storage failures (e.g. private browsing restrictions).
  }
}

export const AdminShell: React.FC = () => {
  const { t, i18n } = useTranslation();
  const isBn = i18n.language === 'bn';
  const { email, adminRole, migrationReady, can, signOutAdmin } = useAdminAuth();
  const { signOut: signOutApp, language, setLanguage } = useApp();
  const { resolvedTheme, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const overlayHistory = useOverlayHistory();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [navSearch, setNavSearch] = useState('');
  const [forcedDesktopMode, setForcedDesktopMode] = useState<boolean>(() =>
    typeof window !== 'undefined' ? readStoredDesktopMode() : false
  );
  const [mobilePreviewOnDesktop, setMobilePreviewOnDesktop] = useState(false);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : DESKTOP_BREAKPOINT_PX
  );
  const forcedDesktopScrollRef = useRef<HTMLDivElement>(null);
  const scrollPositionsRef = useRef<Map<string, { x: number; y: number }>>(new Map());
  const prevHrefRef = useRef<string>(`${location.pathname}${location.search}`);
  const currentScrollKeyRef = useRef<string>(location.key || `${location.pathname}${location.search}`);
  const isRestoringScrollRef = useRef<boolean>(false);
  const [supportCounts, setSupportCounts] = useState<AdminSupportCounts | null>(null);
  const [pendingMigrations, setPendingMigrations] = useState<string[]>([]);

  useEffect(() => {
    if (!can('view_system_health')) {
      setPendingMigrations([]);
      return;
    }
    let cancelled = false;
    const refreshMigrations = async () => {
      const res = await fetchQuickMigrationAlertSummary();
      if (!cancelled && res.checked) {
        setPendingMigrations(res.pendingNumbers);
      }
    };
    const onMigrationUpdated = (event: Event) => {
      const detail = (event as CustomEvent<MigrationStatusUpdatedDetail>).detail;
      if (detail && Array.isArray(detail.pendingNumbers)) {
        setPendingMigrations(detail.pendingNumbers);
        return;
      }
      void refreshMigrations();
    };
    const onVisibility = () => {
      if (
        document.visibilityState === 'visible' &&
        window.location.pathname !== '/admin/system/migrations'
      ) {
        void refreshMigrations();
      }
    };
    if (window.location.pathname !== '/admin/system/migrations') {
      void refreshMigrations();
    }
    window.addEventListener(MIGRATION_STATUS_UPDATED_EVENT, onMigrationUpdated);
    window.addEventListener('focus', onVisibility);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      window.removeEventListener(MIGRATION_STATUS_UPDATED_EVENT, onMigrationUpdated);
      window.removeEventListener('focus', onVisibility);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [can]);

  useEffect(() => {
    if (!can('view_support')) {
      setSupportCounts(null);
      return;
    }

    let cancelled = false;
    const refreshCounts = async () => {
      const res = await fetchAdminSupportCounts();
      if (!cancelled && res.ok && res.data) {
        setSupportCounts(res.data);
      }
    };

    void refreshCounts();

    const onFocusOrEvent = () => {
      if (document.visibilityState === 'visible') {
        void refreshCounts();
      }
    };
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshCounts();
      }
    }, 60_000);

    window.addEventListener('focus', onFocusOrEvent);
    window.addEventListener(SUPPORT_COUNTS_UPDATED_EVENT, refreshCounts);
    document.addEventListener('visibilitychange', onFocusOrEvent);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocusOrEvent);
      window.removeEventListener(SUPPORT_COUNTS_UPDATED_EVENT, refreshCounts);
      document.removeEventListener('visibilitychange', onFocusOrEvent);
    };
  }, [can, location.pathname]);

  // Track live viewport width for responsive vs forced-desktop layout handling.
  useEffect(() => {
    const syncWidth = () => setViewportWidth(window.innerWidth);
    syncWidth();
    window.addEventListener('resize', syncWidth);
    window.addEventListener('orientationchange', syncWidth);
    return () => {
      window.removeEventListener('resize', syncWidth);
      window.removeEventListener('orientationchange', syncWidth);
    };
  }, []);

  // Update <meta name="viewport"> when forced desktop mode is active on mobile browsers,
  // and always restore the original content when toggling off or leaving /admin.
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    if (!meta) return;

    const originalContent = meta.getAttribute('data-bh-orig-viewport') ?? meta.getAttribute('content') ?? FALLBACK_MOBILE_VIEWPORT_CONTENT;
    if (!meta.hasAttribute('data-bh-orig-viewport')) {
      meta.setAttribute('data-bh-orig-viewport', originalContent);
    }

    if (forcedDesktopMode) {
      if (window.innerWidth < DESKTOP_BREAKPOINT_PX || meta.getAttribute('content') === DESKTOP_VIEWPORT_CONTENT) {
        meta.setAttribute('content', DESKTOP_VIEWPORT_CONTENT);
      }
    } else if (meta.getAttribute('content') !== originalContent) {
      meta.setAttribute('content', originalContent);
      window.scrollTo({ left: 0 });
    }

    const rafId = window.requestAnimationFrame(() => setViewportWidth(window.innerWidth));
    const timerId = window.setTimeout(() => setViewportWidth(window.innerWidth), 120);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
    };
  }, [forcedDesktopMode]);

  // Restore original viewport meta on unmount (navigating outside /admin).
  useEffect(() => {
    return () => {
      const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
      if (!meta) return;
      const originalContent = meta.getAttribute('data-bh-orig-viewport');
      if (originalContent) {
        meta.setAttribute('content', originalContent);
        meta.removeAttribute('data-bh-orig-viewport');
        window.scrollTo({ left: 0 });
      }
    };
  }, []);

  const isNarrowViewport = viewportWidth < DESKTOP_BREAKPOINT_PX;
  const isDesktopView = forcedDesktopMode ? true : !isNarrowViewport && !mobilePreviewOnDesktop;
  const useForcedDesktopCanvas = forcedDesktopMode && isNarrowViewport;
  const useMobilePreviewFrame = !forcedDesktopMode && !isNarrowViewport && mobilePreviewOnDesktop;
  const useMobileShellLayout = !isDesktopView;

  const adminViewAttr: 'desktop' | 'mobile' | undefined = useForcedDesktopCanvas
    ? 'desktop'
    : useMobilePreviewFrame
      ? 'mobile'
      : undefined;

  const handleToggleViewMode = () => {
    if (isDesktopView) {
      // Currently in desktop view → switch to mobile view.
      if (forcedDesktopMode) {
        // Exiting forced desktop mode (real mobile or narrow iframe/WebView):
        // restore original viewport meta without triggering desktop mobile-preview frame.
        setForcedDesktopMode(false);
        writeStoredDesktopMode(false);
        setMobilePreviewOnDesktop(false);
      } else if (!isNarrowViewport) {
        // Real desktop viewport: enable session-only mobile preview.
        setMobilePreviewOnDesktop(true);
      }
    } else {
      // Currently in mobile view → switch to desktop view.
      setMobileOpen(false);
      if (mobilePreviewOnDesktop) {
        // Returning from desktop's mobile preview back to native desktop.
        setMobilePreviewOnDesktop(false);
      } else {
        // Entering forced desktop mode from a real mobile or narrow viewport.
        setForcedDesktopMode(true);
        writeStoredDesktopMode(true);
      }
    }
  };

  // Register mobile sidebar drawer with overlay history so Back closes the drawer first.
  useOverlayLayer({
    id: 'admin-mobile-sidebar',
    isOpen: mobileOpen && useMobileShellLayout,
    onDismiss: () => setMobileOpen(false),
  });

  // Close mobile sidebar on Escape key.
  useEffect(() => {
    if (!mobileOpen || !useMobileShellLayout) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, useMobileShellLayout]);

  // Manage manual scroll restoration inside /admin so Back/Forward restores exact scroll positions
  // while leaving the main worker app completely untouched after unmount.
  useEffect(() => {
    const prevScrollRestoration =
      'scrollRestoration' in window.history ? window.history.scrollRestoration : undefined;
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
    return () => {
      if (prevScrollRestoration && 'scrollRestoration' in window.history) {
        window.history.scrollRestoration = prevScrollRestoration;
      }
    };
  }, []);

  // Track active scroll position continuously for whichever container is active.
  useEffect(() => {
    let rafId: number | null = null;
    const savePos = () => {
      if (isRestoringScrollRef.current) return;
      const container = useForcedDesktopCanvas ? forcedDesktopScrollRef.current : null;
      const pos = container
        ? { x: container.scrollLeft, y: container.scrollTop }
        : { x: window.scrollX, y: window.scrollY };
      scrollPositionsRef.current.set(currentScrollKeyRef.current, pos);
      const hrefKey = `${window.location.pathname}${window.location.search}`;
      scrollPositionsRef.current.set(`href:${hrefKey}`, pos);
    };
    const handleScroll = () => {
      if (isRestoringScrollRef.current || rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        savePos();
      });
    };
    const target: EventTarget = useForcedDesktopCanvas && forcedDesktopScrollRef.current
      ? forcedDesktopScrollRef.current
      : window;
    target.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      target.removeEventListener('scroll', handleScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [useForcedDesktopCanvas]);

  // On route/tab transitions, restore scroll on POP (Back/Forward) and scroll to top on PUSH/REPLACE.
  // Never disturb scroll position when only an overlay layer changed on the same pathname+search.
  useEffect(() => {
    const nextHref = `${location.pathname}${location.search}`;
    const prevHref = prevHrefRef.current;
    const prevKey = currentScrollKeyRef.current;
    const nextKey = location.key || nextHref;

    if (prevHref === nextHref) {
      currentScrollKeyRef.current = nextKey;
      return;
    }

    // Because scrollRestoration is 'manual', the container still holds the departing route's exact offset.
    if (!isRestoringScrollRef.current) {
      const departingContainer = useForcedDesktopCanvas ? forcedDesktopScrollRef.current : null;
      const departingPos = departingContainer
        ? { x: departingContainer.scrollLeft, y: departingContainer.scrollTop }
        : { x: window.scrollX, y: window.scrollY };
      scrollPositionsRef.current.set(prevKey, departingPos);
      scrollPositionsRef.current.set(`href:${prevHref}`, departingPos);
    }

    prevHrefRef.current = nextHref;
    currentScrollKeyRef.current = nextKey;

    const getScrollContainer = () => (useForcedDesktopCanvas ? forcedDesktopScrollRef.current : null);
    const applyScroll = (pos: { x: number; y: number }) => {
      const container = getScrollContainer();
      if (container) {
        container.scrollTo({ left: pos.x, top: pos.y, behavior: 'auto' });
      } else {
        window.scrollTo({ left: pos.x, top: pos.y, behavior: 'auto' });
      }
    };
    const isCloseToTarget = (pos: { x: number; y: number }) => {
      const container = getScrollContainer();
      const curY = container ? container.scrollTop : window.scrollY;
      const curX = container ? container.scrollLeft : window.scrollX;
      return Math.abs(curY - pos.y) <= 2 && Math.abs(curX - pos.x) <= 2;
    };

    if (navigationType === 'POP') {
      const saved =
        scrollPositionsRef.current.get(nextKey) ??
        scrollPositionsRef.current.get(`href:${nextHref}`) ?? { x: 0, y: 0 };

      isRestoringScrollRef.current = true;
      let stopped = false;
      let rafId: number | null = null;
      let resizeObserver: ResizeObserver | null = null;

      const stopRestoring = () => {
        if (stopped) return;
        stopped = true;
        isRestoringScrollRef.current = false;
        if (rafId !== null) window.cancelAnimationFrame(rafId);
        window.clearTimeout(t1);
        window.clearTimeout(t2);
        window.clearTimeout(deadlineTimer);
        resizeObserver?.disconnect();
        interactionEvents.forEach((ev) => window.removeEventListener(ev, stopRestoring, true));
      };

      const attemptRestore = () => {
        if (stopped) return;
        applyScroll(saved);
        if (isCloseToTarget(saved) && (saved.y === 0 || Date.now() - startedAt > 120)) {
          stopRestoring();
        }
      };

      const startedAt = Date.now();
      const interactionEvents = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
      interactionEvents.forEach((ev) =>
        window.addEventListener(ev, stopRestoring, { capture: true, passive: true })
      );

      rafId = window.requestAnimationFrame(() => attemptRestore());
      const t1 = window.setTimeout(attemptRestore, 90);
      const t2 = window.setTimeout(attemptRestore, 280);
      const deadlineTimer = window.setTimeout(stopRestoring, 1600);

      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(() => {
          if (!stopped && !isCloseToTarget(saved)) {
            applyScroll(saved);
          }
        });
        const observedEl = getScrollContainer()?.firstElementChild ?? document.body;
        resizeObserver.observe(observedEl);
      }

      return stopRestoring;
    }

    isRestoringScrollRef.current = true;
    const rafId = window.requestAnimationFrame(() => {
      applyScroll({ x: 0, y: 0 });
      window.requestAnimationFrame(() => {
        isRestoringScrollRef.current = false;
      });
    });
    return () => {
      window.cancelAnimationFrame(rafId);
      isRestoringScrollRef.current = false;
    };
  }, [location.key, location.pathname, location.search, navigationType, useForcedDesktopCanvas]);

  const { filteredGroups, totalSectionCount } = useMemo(() => {
    const q = navSearch.trim().toLowerCase();
    let serial = 0;
    const numberedGroups = NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items
        .filter((item) => !item.permission || can(item.permission))
        .map((item) => ({
          ...item,
          serial: ++serial,
        })),
    })).filter((g) => g.items.length > 0);

    const groups = !q
      ? numberedGroups
      : numberedGroups
          .map((group) => ({
            ...group,
            items: group.items.filter(
              (item) =>
                t(item.labelKey).toLowerCase().includes(q) ||
                item.to.toLowerCase().includes(q) ||
                String(item.serial).padStart(2, '0').includes(q)
            ),
          }))
          .filter((g) => g.items.length > 0);

    return { filteredGroups: groups, totalSectionCount: serial };
  }, [can, navSearch, t]);

  const currentBreadcrumb = useMemo(() => {
    for (const group of NAV_GROUPS) {
      for (const item of group.items) {
        if (item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)) {
          return { group: t(group.groupKey), page: t(item.labelKey), icon: item.icon };
        }
      }
    }
    return { group: t('admin.navGroup.overview'), page: t('admin.nav.dashboard'), icon: LayoutDashboard };
  }, [location.pathname, t]);

  const handleLogout = async () => {
    await signOutAdmin();
    await signOutApp();
    navigate('/login', { replace: true });
  };

  const SidebarContent = (
    <div className="flex h-full flex-col bg-[var(--admin-bg-secondary)] border-r border-[var(--admin-border)]">
      {/* Brand Lockup */}
      <div className="flex h-14 items-center justify-between px-4 border-b border-[var(--admin-border)] shrink-0">
        <Link
          to="/admin"
          replace={mobileOpen && useMobileShellLayout}
          onClick={() => {
            if (mobileOpen && location.pathname !== '/admin') {
              overlayHistory?.prepareRouteExit();
            }
            setMobileOpen(false);
          }}
          className="admin-press flex items-center gap-2.5 min-w-0"
        >
          <div className="admin-icon-gloss rounded-[10px] bg-gradient-to-b from-[#262C38] to-[#0E1117] border border-white/14 p-1 shrink-0">
            <BrandLogo size={24} />
          </div>
          <div className="min-w-0 leading-tight">
            <span className="block text-[14px] font-bold text-[var(--admin-text)] tracking-[-0.02em] truncate">
              BetonHisab
            </span>
            <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.07em] text-[var(--admin-text-muted)] truncate">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--admin-red)] shadow-[0_0_6px_rgba(255,46,76,0.7)] shrink-0" aria-hidden="true" />
              <span>{isBn ? 'অ্যাডমিন কনসোল' : 'Admin Console'}</span>
            </span>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label={isBn ? 'মেনু বন্ধ করুন' : 'Close menu'}
          className={`${useMobileShellLayout ? 'inline-flex' : 'hidden'} admin-press rounded-[var(--admin-radius-control)] border border-[var(--admin-border-strong)] p-1.5 text-[var(--admin-text)] hover:bg-[var(--admin-red)] hover:border-[var(--admin-red)] hover:text-white cursor-pointer`}
        >
          <X className="h-4 w-4 stroke-[2.5]" />
        </button>
      </div>

      {/* Quick Nav Search */}
      <div className="px-3 pt-3 pb-1.5 shrink-0">
        <div className="group relative flex items-center">
          <Search
            className="h-3.5 w-3.5 stroke-[2.3] text-[var(--admin-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none transition-colors group-focus-within:text-[var(--admin-red)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={navSearch}
            onChange={(e) => setNavSearch(e.target.value)}
            placeholder={
              isBn
                ? `মেনু খুঁজুন (${totalSectionCount})...`
                : `Find section (${totalSectionCount})...`
            }
            aria-label={isBn ? 'মেনু খুঁজুন' : 'Find section'}
            className="admin-input h-9 pl-9 pr-8 text-xs"
          />
          {navSearch.length > 0 && (
            <button
              type="button"
              onClick={() => setNavSearch('')}
              aria-label={isBn ? 'সার্চ মুছুন' : 'Clear search'}
              className="admin-press absolute right-1.5 top-1/2 -translate-y-1/2 flex h-5 w-5 items-center justify-center rounded-md bg-[var(--admin-surface-muted)] text-[var(--admin-text-secondary)] hover:bg-[var(--admin-red)] hover:text-white cursor-pointer"
            >
              <X className="h-3 w-3 stroke-[2.5]" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Navigation Groups */}
      <nav className="flex-1 overflow-y-auto admin-scroll-area px-2.5 py-2 space-y-4">
        <div className="flex items-center justify-between px-2.5 pb-1 border-b border-[var(--admin-border-subtle)]">
          <span className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--admin-text-muted)]">
            {isBn ? 'মোট সেকশন' : 'All Sections'}
          </span>
          <span className="rounded-md border border-[var(--admin-border)] bg-[var(--admin-surface-muted)] px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-[var(--admin-text)]">
            {String(totalSectionCount).padStart(2, '0')}
          </span>
        </div>
        {filteredGroups.map((group) => (
          <div key={group.groupKey}>
            <div className="px-2.5 mb-1.5 flex items-center justify-between gap-2">
              <p className="text-[10px] font-bold uppercase tracking-[0.06em] text-[var(--admin-text-muted)] truncate">
                {t(group.groupKey)}
              </p>
              <span className="font-mono text-[10px] font-semibold tabular-nums text-[var(--admin-text-muted)] shrink-0">
                {group.items.length}
              </span>
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    replace={mobileOpen && useMobileShellLayout}
                    onClick={() => {
                      if (mobileOpen && location.pathname !== item.to) {
                        overlayHistory?.prepareRouteExit();
                      }
                      setMobileOpen(false);
                    }}
                    className={({ isActive }) =>
                      `admin-press relative flex items-center gap-2.5 rounded-[10px] px-2.5 py-[7px] text-[13px] font-medium whitespace-nowrap overflow-hidden ${
                        isActive
                          ? 'font-semibold text-[var(--admin-text)]'
                          : 'text-[var(--admin-text-secondary)] hover:bg-[var(--admin-card-hover)] hover:text-[var(--admin-text)]'
                      }`
                    }
                  >
                    {({ isActive }) => {
                      let badgeCount = 0;
                      let badgeIsNew = false;
                      if (supportCounts) {
                        if (item.to === '/admin/support') {
                          badgeCount = supportCounts.supportNew > 0 ? supportCounts.supportNew : supportCounts.supportOpen;
                          badgeIsNew = supportCounts.supportNew > 0;
                        } else if (item.to === '/admin/support/feedback') {
                          badgeCount = supportCounts.feedbackNew > 0 ? supportCounts.feedbackNew : supportCounts.feedbackOpen;
                          badgeIsNew = supportCounts.feedbackNew > 0;
                        } else if (item.to === '/admin/support/bugs') {
                          badgeCount = supportCounts.bugNew > 0 ? supportCounts.bugNew : supportCounts.bugOpen;
                          badgeIsNew = supportCounts.bugNew > 0;
                        }
                      }
                      return (
                        <>
                          {isActive && (
                            <motion.span
                              layoutId="admin-sidebar-active-pill"
                              transition={{ type: 'spring', stiffness: 560, damping: 42, mass: 0.7 }}
                              className="absolute inset-0 rounded-[10px] bg-[#ECEFF4] border border-black/[0.06] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_1px_3px_rgba(10,12,18,0.06)] dark:bg-white/[0.08] dark:border-white/[0.11] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_4px_12px_-4px_rgba(0,0,0,0.6)]"
                              aria-hidden="true"
                            >
                              <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-[var(--admin-red)] shadow-[0_0_8px_rgba(255,46,76,0.6)]" />
                            </motion.span>
                          )}
                          <span
                            className={`relative z-10 w-[22px] h-[18px] shrink-0 inline-flex items-center justify-center rounded-[5px] font-mono text-[10px] font-bold tabular-nums border transition-colors ${
                              isActive
                                ? 'bg-[var(--admin-red)] text-white border-transparent'
                                : 'bg-[var(--admin-surface-muted)] text-[var(--admin-text-muted)] border-[var(--admin-border)]'
                            }`}
                            aria-hidden="true"
                          >
                            {String(item.serial).padStart(2, '0')}
                          </span>
                          <Icon
                            className={`relative z-10 h-[15px] w-[15px] stroke-[2.1] shrink-0 transition-colors ${
                              isActive ? 'text-[var(--admin-red)]' : 'text-[var(--admin-text-muted)]'
                            }`}
                          />
                          <span className="relative z-10 truncate flex-1 min-w-0">{t(item.labelKey)}</span>
                          {badgeCount > 0 && (
                            <span
                              className={`relative z-10 shrink-0 inline-flex min-w-[18px] h-[18px] items-center justify-center rounded-badge px-1 text-[10px] font-bold tabular-nums ${
                                badgeIsNew
                                  ? 'admin-shimmer-badge bg-gradient-to-b from-[#FF3B57] to-[#D91632] text-white'
                                  : 'bg-[var(--admin-surface-muted)] text-[var(--admin-text-secondary)] border border-[var(--admin-border)]'
                              }`}
                              title={
                                badgeIsNew
                                  ? isBn
                                    ? `${badgeCount}টি নতুন`
                                    : `${badgeCount} new`
                                  : isBn
                                    ? `${badgeCount}টি খোলা`
                                    : `${badgeCount} open`
                              }
                            >
                              {badgeCount > 99 ? '99+' : badgeCount}
                            </span>
                          )}
                        </>
                      );
                    }}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer Actions */}
      <div className="p-2.5 border-t border-[var(--admin-border)] space-y-1.5 shrink-0">
        <Link
          to="/"
          onClick={() => {
            if (mobileOpen) {
              overlayHistory?.prepareRouteExit();
            }
            setMobileOpen(false);
          }}
          className="admin-secondary-btn flex items-center gap-2.5 px-2.5 py-2 w-full"
        >
          <ExternalLink className="h-3.5 w-3.5 stroke-[2.15] shrink-0 text-[var(--admin-text-muted)]" />
          <span className="truncate">{isBn ? 'শ্রমিক অ্যাপে যান' : 'Open Worker App'}</span>
        </Link>
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="admin-press w-full flex items-center gap-2.5 rounded-[var(--admin-radius-control)] border border-white/10 bg-gradient-to-b from-[#1F2530] to-[#11141B] px-2.5 py-2 text-xs font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] hover:from-[#FF3B57] hover:to-[#D91632] dark:from-[#1B202A] dark:to-[#12161E] cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5 stroke-[2.2] shrink-0" />
          <span className="truncate">{t('admin.nav.logout')}</span>
        </button>
      </div>
    </div>
  );

  const shellElement = (
    <div
      data-admin-view={adminViewAttr}
      className={`admin-theme min-h-screen flex bg-[var(--admin-bg)] text-[var(--admin-text)] ${
        useForcedDesktopCanvas
          ? 'min-h-dvh w-[1280px]'
          : useMobilePreviewFrame
            ? 'w-full max-w-[430px] mx-auto border-x border-[var(--admin-border)] overflow-x-clip'
            : 'overflow-x-clip'
      }`}
    >
      {/* Desktop Fixed Sidebar */}
      <aside
        className={
          useMobileShellLayout
            ? 'hidden'
            : useForcedDesktopCanvas
              ? 'block w-60 shrink-0 sticky top-0 h-dvh z-30'
              : 'block w-60 shrink-0 fixed inset-y-0 left-0 z-30'
        }
      >
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && useMobileShellLayout && (
          <div className="fixed inset-0 z-50 flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 bg-black/45 dark:bg-black/72 backdrop-blur-[6px]"
            />
            <motion.aside
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-60 max-w-[82vw] h-full shadow-2xl"
            >
              {SidebarContent}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div
        className={`flex-1 min-w-0 flex flex-col ${
          !useMobileShellLayout && !useForcedDesktopCanvas ? 'ml-60' : ''
        }`}
      >
        {/* Frosted Optical Glass Top Header */}
        <header
          className={`admin-glass sticky top-0 z-30 h-14 flex items-center justify-between border-b ${
            useMobileShellLayout ? 'px-3 gap-2' : 'px-6 gap-4'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label={
                supportCounts && supportCounts.allNew > 0
                  ? `${isBn ? 'মেনু খুলুন' : 'Open menu'} (${supportCounts.allNew})`
                  : isBn
                    ? 'মেনু খুলুন'
                    : 'Open menu'
              }
              className={`admin-press relative ${useMobileShellLayout ? 'inline-flex' : 'hidden'} rounded-[var(--admin-radius-control)] border border-[var(--admin-border-strong)] bg-[var(--admin-card)] p-1.5 text-[var(--admin-text)] hover:bg-[var(--admin-card-hover)] shrink-0 cursor-pointer shadow-[inset_0_1px_0_var(--admin-specular-top)]`}
            >
              <Menu className="h-4.5 w-4.5 stroke-[2.15]" />
              {supportCounts && supportCounts.allNew > 0 && (
                <span
                  className="admin-shimmer-badge absolute -top-1.5 -right-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-gradient-to-b from-[#FF3B57] to-[#D91632] px-1 text-[10px] font-bold text-white ring-2 ring-[var(--admin-bg-secondary)] tabular-nums"
                  aria-hidden="true"
                >
                  {supportCounts.allNew > 9 ? '9+' : supportCounts.allNew}
                </span>
              )}
            </button>
            <div className="flex items-center gap-2 text-[13px] min-w-0">
              <span
                className={`${useMobileShellLayout ? 'hidden' : 'inline'} font-medium text-[var(--admin-text-muted)] truncate`}
              >
                {currentBreadcrumb.group}
              </span>
              <span
                className={`${useMobileShellLayout ? 'hidden' : 'inline'} text-[var(--admin-border-strong)]`}
              >
                /
              </span>
              <span className="font-semibold tracking-[-0.012em] text-[var(--admin-text)] truncate">
                {currentBreadcrumb.page}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {can('view_support') && supportCounts && supportCounts.allNew > 0 && (
              <Link
                to="/admin/support"
                title={
                  isBn
                    ? `${supportCounts.allNew}টি নতুন টিকেট এসেছে`
                    : `${supportCounts.allNew} new tickets waiting`
                }
                aria-label={
                  isBn
                    ? `${supportCounts.allNew}টি নতুন সাপোর্ট টিকেট`
                    : `${supportCounts.allNew} new support tickets`
                }
                className="admin-press admin-shimmer-badge h-[36px] px-2.5 rounded-[var(--admin-radius-control)] bg-gradient-to-b from-[#FF3B57] to-[#D91632] text-white inline-flex items-center gap-1.5 shrink-0 font-semibold text-xs border border-white/20"
              >
                <LifeBuoy className="h-3.5 w-3.5 stroke-[2.2] shrink-0" aria-hidden="true" />
                <span className="tabular-nums">{supportCounts.allNew > 99 ? '99+' : supportCounts.allNew}</span>
              </Link>
            )}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                resolvedTheme === 'dark'
                  ? isBn
                    ? 'লাইট মোডে যান'
                    : 'Switch to light mode'
                  : isBn
                    ? 'ডার্ক মোডে যান'
                    : 'Switch to dark mode'
              }
              title={
                resolvedTheme === 'dark'
                  ? isBn
                    ? 'লাইট মোড'
                    : 'Light mode'
                  : isBn
                    ? 'ডার্ক মোড'
                    : 'Dark mode'
              }
              className="admin-secondary-btn h-[36px] w-[36px] inline-flex items-center justify-center shrink-0 p-0"
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="h-4 w-4 stroke-[2.15] text-[#FBBF24]" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4 stroke-[2.15] text-[#11141B]" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={handleToggleViewMode}
              aria-pressed={isDesktopView}
              aria-label={
                isDesktopView
                  ? isBn
                    ? 'মোবাইল ভিউয়ে পরিবর্তন করুন'
                    : 'Switch to mobile view'
                  : isBn
                    ? 'ডেস্কটপ ভিউয়ে পরিবর্তন করুন'
                    : 'Switch to desktop view'
              }
              title={
                isDesktopView
                  ? isBn
                    ? 'মোবাইল ভিউয়ে ফিরুন'
                    : 'Switch to mobile view'
                  : isBn
                    ? 'ডেস্কটপ ভিউ চালু করুন'
                    : 'Switch to desktop view'
              }
              className={`h-[36px] px-2.5 sm:px-3 inline-flex items-center justify-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                isDesktopView
                  ? 'admin-primary-btn'
                  : 'admin-secondary-btn'
              }`}
            >
              {isDesktopView ? (
                <Monitor className="w-3.5 h-3.5 stroke-[2.15] shrink-0" aria-hidden="true" />
              ) : (
                <Smartphone className="w-3.5 h-3.5 stroke-[2.15] shrink-0" aria-hidden="true" />
              )}
              <span className={useMobileShellLayout ? 'hidden' : 'inline-block'}>
                {isDesktopView
                  ? isBn
                    ? 'ডেস্কটপ'
                    : 'Desktop'
                  : isBn
                    ? 'মোবাইল'
                    : 'Mobile'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setLanguage(language === 'bn' ? 'en' : 'bn')}
              aria-label={language === 'bn' ? 'Switch language to English' : 'ভাষা বাংলায় পরিবর্তন করুন'}
              className="admin-secondary-btn h-[36px] px-2.5 inline-flex items-center justify-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Globe className="w-3.5 h-3.5 stroke-[2.15] text-[var(--admin-red)] shrink-0" aria-hidden="true" />
              <motion.span
                key={language}
                initial={{ opacity: 0, y: -2 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.08 }}
                className="inline-block min-w-[30px] text-center"
              >
                {language === 'bn' ? 'বাংলা' : 'EN'}
              </motion.span>
            </button>
            <Link
              to="/admin/account/profile"
              className={`${useMobileShellLayout ? 'hidden' : 'inline-flex'} admin-secondary-btn h-[36px] items-center justify-center gap-2 px-2.5`}
            >
              <span className="admin-icon-gloss flex h-5 w-5 items-center justify-center rounded-[6px] bg-gradient-to-b from-[#2B3240] to-[#11141B] text-[#FF3B57] shrink-0" aria-hidden="true">
                <Shield className="h-3 w-3 stroke-[2.4] relative z-10" />
              </span>
              <span className="text-xs font-semibold text-[var(--admin-text)] max-w-[160px] truncate">
                {email}
              </span>
              <span className="text-[var(--admin-border-strong)]">·</span>
              <span className="text-[11px] font-medium text-[var(--admin-text-muted)] whitespace-nowrap">
                {getAdminRoleLabel(adminRole, isBn)}
              </span>
            </Link>
          </div>
        </header>

        {/* Live Pending Migrations Alert Banner with 1-click link to SQL & Migrations Center */}
        {location.pathname !== '/admin/system/migrations' &&
          (!migrationReady || (can('view_system_health') && pendingMigrations.length > 0)) && (() => {
          const alertNumbers = Array.from(
            new Set([
              ...(!migrationReady ? ['018'] : []),
              ...pendingMigrations,
            ])
          ).sort();
          return (
            <div className="admin-card mx-4 sm:mx-6 mt-4 rounded-[var(--admin-radius-control)] border border-[#D97706]/70 dark:border-[#F59E0B]/70 bg-[var(--admin-banner-warn-bg)] px-4 py-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <span className="admin-icon-gloss flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-gradient-to-b from-[#FBBF24] to-[#D97706] text-[#07080A]" aria-hidden="true">
                  <AlertTriangle className="h-4 w-4 stroke-[2.25] relative z-10" />
                </span>
                <div className="min-w-0">
                  <strong className="text-[var(--admin-text)] font-bold">
                    {isBn
                      ? `ডাটাবেস মাইগ্রেশন বাকি আছে (${alertNumbers.join(', ')}): `
                      : `Database Migration(s) Pending (${alertNumbers.join(', ')}): `}
                  </strong>
                  <span className="text-[var(--admin-text-secondary)] font-medium">
                    {isBn
                      ? 'সব ফিচার সঠিকভাবে চালু করতে SQL কপি করে Supabase SQL Editor-এ চালান।'
                      : 'Open SQL & Migrations Center to inspect status and copy pending SQL.'}
                  </span>
                </div>
              </div>
              {can('view_system_health') && location.pathname !== '/admin/system/migrations' && (
                <Link
                  to="/admin/system/migrations"
                  className="admin-press admin-shimmer-badge shrink-0 inline-flex items-center justify-center gap-1.5 rounded-[var(--admin-radius-control)] bg-gradient-to-b from-[#FBBF24] to-[#D97706] border border-white/25 px-3 py-1.5 text-xs font-bold text-[#07080A] whitespace-nowrap"
                >
                  <FileCode2 className="h-3.5 w-3.5 stroke-[2.25]" aria-hidden="true" />
                  <span>{isBn ? 'SQL সেন্টার খুলুন' : 'Open SQL Center'}</span>
                </Link>
              )}
            </div>
          );
        })()}

        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-7 py-6">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.12, ease: [0.16, 1, 0.3, 1] }}
          >
            <Outlet />
          </motion.div>
        </main>
      </div>
    </div>
  );

  if (useForcedDesktopCanvas) {
    return (
      <div
        ref={forcedDesktopScrollRef}
        className="admin-theme h-dvh w-full overflow-x-auto overflow-y-auto admin-scroll-area bg-[var(--admin-bg)]"
      >
        {shellElement}
        <button
          type="button"
          onClick={handleToggleViewMode}
          aria-label={isBn ? 'মোবাইল ভিউয়ে ফিরুন' : 'Return to mobile view'}
          className="admin-primary-btn fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-[max(1rem,env(safe-area-inset-right))] z-40 h-9 px-3.5 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <Smartphone className="w-3.5 h-3.5 text-white shrink-0" aria-hidden="true" />
          <span>{isBn ? 'মোবাইল ভিউ' : 'Mobile View'}</span>
        </button>
      </div>
    );
  }

  if (useMobilePreviewFrame) {
    return (
      <div className="admin-theme min-h-screen w-full bg-[var(--admin-preview-frame-bg)]">
        {shellElement}
      </div>
    );
  }

  return shellElement;
};
