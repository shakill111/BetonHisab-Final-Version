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
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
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
    <div className="min-h-screen bg-[#0B1120] text-slate-100 flex">
      {/* Desktop Fixed Left Sidebar */}
      <aside className="hidden lg:flex lg:fixed lg:inset-y-0 lg:left-0 lg:w-64 lg:flex-col lg:justify-between border-r border-slate-800 bg-[#111827] p-5">
        <div>
          <div className="flex items-center gap-3 border-b border-slate-800 pb-4">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#00C853]/15 text-[#00C853] border border-[#00C853]/30 shrink-0">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-bold tracking-tight text-slate-50 truncate">
                ShromikMate Ops
              </p>
              <p className="text-[11px] text-slate-400">Owner Console</p>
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
                  className={`flex w-full min-h-[44px] items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-[#00C853]/15 text-[#00C853]'
                      : 'text-slate-300 hover:bg-slate-800/60 hover:text-slate-50'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-slate-800 pt-4 space-y-2">
          <button
            type="button"
            onClick={() => signOut()}
            className="flex w-full min-h-[42px] items-center gap-2.5 rounded-xl border border-slate-700 px-3.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <LogOut className="h-4 w-4 text-red-400" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Collapsible Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col justify-between border-r border-slate-800 bg-[#111827] p-5">
            <div>
              <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="h-5 w-5 text-[#00C853]" aria-hidden="true" />
                  <span className="text-sm font-bold text-slate-50">ShromikMate Ops</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close admin navigation"
                  className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800"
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
                      className={`flex w-full min-h-[44px] items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition-colors ${
                        isActive
                          ? 'bg-[#00C853]/15 text-[#00C853]'
                          : 'text-slate-300 hover:bg-slate-800/60 hover:text-slate-50'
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
              className="flex w-full min-h-[42px] items-center gap-2.5 rounded-xl border border-slate-700 px-3.5 text-xs font-semibold text-slate-300 hover:bg-slate-800"
            >
              <LogOut className="h-4 w-4 text-red-400" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col lg:pl-64 min-w-0">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-slate-800 bg-[#0B1120]/90 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open admin navigation"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-800 bg-[#111827] text-slate-200 hover:bg-slate-800 lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <h1 className="truncate text-base font-bold text-slate-50 sm:text-lg">
              {activeItem.label}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:block text-right">
              <p className="text-xs font-semibold text-slate-200">Owner Admin</p>
              <p className="text-[11px] text-slate-400">{user?.email}</p>
            </div>

            <Link
              to="/"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-700 bg-[#111827] px-3.5 text-xs font-semibold text-slate-100 hover:bg-slate-800"
            >
              <span>View User App</span>
              <ExternalLink className="h-3.5 w-3.5 text-[#00C853]" aria-hidden="true" />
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
