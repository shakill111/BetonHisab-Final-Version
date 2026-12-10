import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3,
  BellRing,
  Building2,
  ExternalLink,
  LogOut,
  Megaphone,
  Menu,
  Users,
  X,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { ThemeToggle } from '../components/ThemeToggle';
import { AdminAdsView } from '../components/admin/AdminAdsView';
import { AdminAnalyticsView } from '../components/admin/AdminAnalyticsView';
import { AdminCatalogView } from '../components/admin/AdminCatalogView';
import { AdminNotificationsView } from '../components/admin/AdminNotificationsView';
import { AdminUsersView } from '../components/admin/AdminUsersView';
import { useApp } from '../context/AppContext';

type AdminTab = 'analytics' | 'users' | 'ads' | 'catalog' | 'notifications';

const MENU_ITEMS: Array<{
  id: AdminTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'analytics', label: 'Dashboard (Analytics)', icon: BarChart3 },
  { id: 'users', label: 'User Management', icon: Users },
  { id: 'ads', label: 'Ads Management', icon: Megaphone },
  { id: 'notifications', label: 'Global Alerts', icon: BellRing },
  { id: 'catalog', label: 'Company & Grades', icon: Building2 },
];

export const SecureAdminPage: React.FC = () => {
  const { user, signOut } = useApp();
  const [activeTab, setActiveTab] = useState<AdminTab>('analytics');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeItem = MENU_ITEMS.find((m) => m.id === activeTab) ?? MENU_ITEMS[0];

  const handleSelectTab = (tab: AdminTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex transition-colors">
      {/* Desktop Fixed Left Sidebar */}
      <aside className="hidden lg:flex lg:fixed lg:inset-y-0 lg:left-0 lg:w-64 lg:flex-col lg:justify-between border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
        <div>
          <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] pb-4">
            <BrandLogo size={40} glow />
            <div className="min-w-0">
              <p className="text-sm font-extrabold tracking-tight text-[var(--text-primary)] truncate">
                ShromikMate Ops
              </p>
              <p className="text-[11px] font-semibold text-accent-neon">Owner Console</p>
            </div>
          </div>

          <nav className="mt-5 space-y-1.5" aria-label="Admin navigation">
            {MENU_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectTab(item.id)}
                  className={`flex w-full min-h-[44px] items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left text-sm transition-all ${
                    isActive
                      ? 'liquid-neon-btn font-bold'
                      : 'font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-[var(--border-subtle)] pt-4 space-y-2">
          <button
            type="button"
            onClick={() => signOut()}
            className="flex w-full min-h-[44px] items-center gap-2.5 rounded-2xl border border-[#FF4545]/30 bg-[#FF4545]/10 px-3.5 text-xs font-bold text-[#FF4545] hover:bg-[#FF4545]/18 transition-colors"
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Collapsible Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#090D0A]/70 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col justify-between border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xl">
            <div>
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
                <div className="flex items-center gap-2.5">
                  <BrandLogo size={34} glow />
                  <div>
                    <span className="block text-sm font-extrabold text-[var(--text-primary)]">
                      ShromikMate Ops
                    </span>
                    <span className="block text-[10px] font-semibold text-accent-neon">
                      Owner Console
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close admin navigation"
                  className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              <nav className="mt-5 space-y-1.5" aria-label="Mobile admin navigation">
                {MENU_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectTab(item.id)}
                      className={`flex w-full min-h-[44px] items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left text-sm transition-all ${
                        isActive
                          ? 'liquid-neon-btn font-bold'
                          : 'font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            <button
              type="button"
              onClick={() => signOut()}
              className="flex w-full min-h-[44px] items-center gap-2.5 rounded-2xl border border-[#FF4545]/30 bg-[#FF4545]/10 px-3.5 text-xs font-bold text-[#FF4545] hover:bg-[#FF4545]/18 transition-colors"
            >
              <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col lg:pl-64 min-w-0">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b glass-bar px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open admin navigation"
              className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[#75E900]/60 lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <h1 className="truncate text-base font-extrabold tracking-tight text-[var(--text-primary)] sm:text-lg">
              {activeItem.label}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden sm:block text-right mr-1">
              <p className="text-xs font-bold text-[var(--text-primary)]">Owner Admin</p>
              <p className="text-[11px] text-[var(--text-muted)]">{user?.email}</p>
            </div>

            <ThemeToggle variant="compact" />

            <Link
              to="/"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-xs font-bold text-[var(--text-primary)] hover:border-[#75E900]/60 dark:hover:border-[#B8FF35]/50 transition-colors whitespace-nowrap"
            >
              <span>View User App</span>
              <ExternalLink className="h-3.5 w-3.5 text-accent-neon" aria-hidden="true" />
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {activeTab === 'analytics' && <AdminAnalyticsView />}
          {activeTab === 'users' && <AdminUsersView />}
          {activeTab === 'ads' && <AdminAdsView />}
          {activeTab === 'notifications' && <AdminNotificationsView />}
          {activeTab === 'catalog' && <AdminCatalogView />}
        </main>
      </div>
    </div>
  );
};
