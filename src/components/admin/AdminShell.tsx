import React, { useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Bell,
  Briefcase,
  Building2,
  CalendarDays,
  Clock,
  Database,
  FileText,
  HelpCircle,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  Palette,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  ToggleLeft,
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
import { getAdminRoleLabel, type AdminPermission } from '../../services/adminAuthHelpers';
import { BrandLogo } from '../BrandLogo';
import { LanguageToggle } from '../LanguageToggle';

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
      { to: '/admin/system/health', labelKey: 'admin.nav.systemHealth', icon: Activity, permission: 'view_system_health' },
      { to: '/admin/system/database', labelKey: 'admin.nav.databaseStatus', icon: Database, permission: 'view_system_health' },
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

export const AdminShell: React.FC = () => {
  const { t, i18n } = useTranslation();
  const isBn = i18n.language === 'bn';
  const { email, adminRole, migrationReady, can, signOutAdmin } = useAdminAuth();
  const { signOut: signOutApp } = useApp();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [navSearch, setNavSearch] = useState('');

  const filteredGroups = useMemo(() => {
    const q = navSearch.trim().toLowerCase();
    return NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (item.permission && !can(item.permission)) return false;
        if (!q) return true;
        return t(item.labelKey).toLowerCase().includes(q) || item.to.toLowerCase().includes(q);
      }),
    })).filter((g) => g.items.length > 0);
  }, [can, navSearch, t]);

  const currentBreadcrumb = useMemo(() => {
    for (const group of NAV_GROUPS) {
      for (const item of group.items) {
        if (item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)) {
          return { group: t(group.groupKey), page: t(item.labelKey) };
        }
      }
    }
    return { group: t('admin.navGroup.overview'), page: t('admin.nav.dashboard') };
  }, [location.pathname, t]);

  const handleLogout = async () => {
    await signOutAdmin();
    await signOutApp();
    navigate('/login', { replace: true });
  };

  const SidebarContent = (
    <div className="flex h-full flex-col bg-[#101216] border-r border-[#242830]">
      {/* Brand Lockup */}
      <div className="flex h-16 items-center justify-between px-5 border-b border-[#242830] shrink-0">
        <Link to="/admin" className="flex items-center gap-2.5 min-w-0">
          <div className="relative rounded-xl ring-1 ring-[#FF303B]/45 shadow-[0_0_18px_rgba(255,48,59,0.22)] shrink-0">
            <BrandLogo size={32} />
          </div>
          <div className="min-w-0">
            <span className="block text-sm font-bold text-white tracking-tight truncate">
              BetonHisab
            </span>
            <span className="block text-[11px] font-semibold text-[#FF303B] truncate">
              {isBn ? 'অ্যাডমিন কনসোল' : 'Admin Console'}
            </span>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label={isBn ? 'মেনু বন্ধ করুন' : 'Close menu'}
          className="lg:hidden rounded-lg p-1.5 text-[#A7ADB7] hover:bg-[#1A1E25] hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Quick Nav Search */}
      <div className="px-3.5 pt-3.5 pb-2 shrink-0">
        <div className="relative">
          <Search className="h-3.5 w-3.5 text-[#767D89] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={navSearch}
            onChange={(e) => setNavSearch(e.target.value)}
            placeholder={isBn ? 'মেনু খুঁজুন...' : 'Jump to section...'}
            className="w-full h-9 rounded-lg border border-[#242830] bg-[#0B0D11] pl-8 pr-3 text-xs text-white placeholder:text-[#767D89] focus:outline-none focus:border-[#FF303B]/60"
          />
        </div>
      </div>

      {/* Navigation Groups */}
      <nav className="flex-1 overflow-y-auto admin-scroll-area px-3 py-2 space-y-5">
        {filteredGroups.map((group) => (
          <div key={group.groupKey}>
            <p className="px-2.5 mb-1.5 text-[11px] font-semibold text-[#767D89] tracking-wide">
              {t(group.groupKey)}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors whitespace-nowrap ${
                        isActive
                          ? 'bg-[#FF303B]/14 text-white border border-[#FF303B]/30 shadow-[0_0_16px_rgba(255,48,59,0.12)]'
                          : 'text-[#A7ADB7] border border-transparent hover:bg-[#171B22] hover:text-white'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <Icon
                          className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#FF303B]' : 'text-[#767D89]'}`}
                        />
                        <span className="truncate">{t(item.labelKey)}</span>
                      </>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer Actions */}
      <div className="p-3 border-t border-[#242830] space-y-1 shrink-0">
        <Link
          to="/"
          className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-[#A7ADB7] hover:bg-[#171B22] hover:text-white transition-colors"
        >
          <ExternalLink className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{isBn ? 'শ্রমিক অ্যাপে যান' : 'Open Worker App'}</span>
        </Link>
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-[#FF6B73] hover:bg-[#FF303B]/12 transition-colors"
        >
          <LogOut className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{t('admin.nav.logout')}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="admin-theme min-h-screen flex bg-[#08090B] text-white overflow-x-hidden">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 bg-black/75 backdrop-blur-xs"
            />
            <motion.aside
              initial={{ x: -272 }}
              animate={{ x: 0 }}
              exit={{ x: -272 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-64 max-w-[82vw] h-full"
            >
              {SidebarContent}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Single-Row Top Header */}
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 flex items-center justify-between gap-4 border-b border-[#242830] bg-[#08090B]/92 backdrop-blur-md">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label={isBn ? 'মেনু খুলুন' : 'Open menu'}
              className="lg:hidden rounded-lg p-2 text-[#A7ADB7] hover:bg-[#15181D] hover:text-white shrink-0"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-[#767D89] truncate">{currentBreadcrumb.group}</span>
              <span className="hidden sm:inline text-[#3F4552]">/</span>
              <span className="font-semibold text-white truncate">{currentBreadcrumb.page}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <LanguageToggle />
            <Link
              to="/admin/account/profile"
              className="hidden sm:flex items-center gap-2 rounded-lg border border-[#242830] bg-[#15181D] px-3 py-1.5 hover:border-[#FF303B]/45 transition-colors"
            >
              <span className="text-xs font-medium text-white max-w-[160px] truncate">{email}</span>
              <span className="text-[#3F4552]">·</span>
              <span className="text-xs font-semibold text-[#FF303B] whitespace-nowrap">
                {getAdminRoleLabel(adminRole, isBn)}
              </span>
            </Link>
          </div>
        </header>

        {/* Honest Migration 018 Banner if DB migration not applied yet */}
        {!migrationReady && (
          <div className="mx-4 sm:mx-6 mt-4 rounded-xl border border-[#F59E0B]/35 bg-[#F59E0B]/10 px-4 py-3 text-xs text-[#FCD34D]">
            <strong className="text-white">
              {isBn ? 'ডাটাবেস মাইগ্রেশন ০১৮ বাকি আছে: ' : 'Database Migration 018 Pending: '}
            </strong>
            {isBn
              ? 'কোর অ্যাডমিন লগইন ও কোম্পানি/গ্রেড/হেল্পলাইন/অ্যাড চালু আছে। অডিট লগ, অ্যাপ সেটিংস, সাপোর্ট টিকেট, কনটেন্ট CMS ও মাল্টি-রোল RBAC সক্রিয় করতে Supabase SQL Editor-এ supabase/migrations/20261224_018_super_admin_platform.sql চালান।'
              : 'Core admin auth and companies/grades/helplines/ads are live. Apply supabase/migrations/20261224_018_super_admin_platform.sql in Supabase SQL Editor to enable Audit Logs, App Settings, Feature Flags, Support Tickets, Content CMS, and RBAC roles.'}
          </div>
        )}

        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
