import React from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  BarChart3,
  BookOpen,
  CalendarDays,
  CalendarOff,
  Home,
  UserCircle,
  Wallet,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LanguageToggle } from './LanguageToggle';
import { OfflineIndicator } from './OfflineIndicator';
import { PWAInstallPromptSheet } from './PWAInstallPromptSheet';

export const AppShell: React.FC = () => {
  const { t } = useTranslation();
  const location = useLocation();

  const isHomeRoute = location.pathname === '/';

  // Unified Bottom Nav: Home, History (Attendance + OT), Pay Slip, Leaves, Profile
  const mobileBottomNavItems = [
    { to: '/', label: t('nav.home'), icon: Home, end: true },
    { to: '/history', label: t('nav.history'), icon: CalendarDays, end: false },
    { to: '/payslip', label: t('nav.payslip'), icon: Wallet, end: false },
    { to: '/leaves', label: t('nav.leaves'), icon: CalendarOff, end: false },
    { to: '/profile', label: t('nav.profile'), icon: UserCircle, end: false },
  ];

  const desktopPrimaryNavItems = mobileBottomNavItems;

  const desktopExtraItems = [
    { to: '/reports', label: t('nav.reports'), icon: BarChart3 },
    { to: '/info', label: t('nav.infoHub'), icon: BookOpen },
  ];

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      <OfflineIndicator />
      <PWAInstallPromptSheet />

      <div className="max-w-md mx-auto min-h-screen relative bg-[#F8FAFC] overflow-x-hidden lg:max-w-6xl lg:grid lg:grid-cols-[280px_1fr] lg:gap-8 lg:px-6 lg:py-6">
        {/* Desktop Navigation Rail */}
        <aside className="hidden lg:flex lg:flex-col lg:justify-between lg:sticky lg:top-6 lg:h-[calc(100vh-3rem)] rounded-3xl border border-slate-100 bg-white p-5 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
          <div>
            <div className="px-2 pb-5 border-b border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="h-9 w-9 rounded-2xl bg-[#00C853] text-white font-bold flex items-center justify-center text-lg shrink-0">
                    ৳
                  </span>
                  <span className="text-lg font-bold tracking-tight text-[#1E293B] whitespace-nowrap truncate">
                    {t('appName')}
                  </span>
                </div>
                <LanguageToggle />
              </div>
              <p className="mt-2.5 text-xs text-slate-500 leading-relaxed">{t('appTagline')}</p>
            </div>

            <nav className="mt-5 space-y-1.5" aria-label="Main navigation">
              {desktopPrimaryNavItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      `min-h-[44px] flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                        isActive
                          ? 'bg-[#00C853]/12 text-[#008f3b] font-semibold'
                          : 'text-slate-600 hover:bg-slate-50 hover:text-[#1E293B]'
                      }`
                    }
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}

              <div className="pt-3 mt-3 border-t border-slate-100 space-y-1.5">
                {desktopExtraItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      className={({ isActive }) =>
                        `min-h-[44px] flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                          isActive
                            ? 'bg-[#1E293B] text-white font-semibold'
                            : 'text-slate-600 hover:bg-slate-50 hover:text-[#1E293B]'
                        }`
                      }
                    >
                      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{item.label}</span>
                    </NavLink>
                  );
                })}
              </div>
            </nav>
          </div>
        </aside>

        {/* Main Mobile-First Viewport Column */}
        <div className="flex flex-col min-h-screen lg:min-h-0">
          {/* Mobile Compact Sticky Top Bar on inner routes (Dashboard owns its native header) */}
          {!isHomeRoute && (
            <header className="sticky top-0 z-30 top-header-safe px-4 bg-[#F8FAFC]/85 backdrop-blur-md border-b border-slate-100 flex items-center justify-between lg:hidden">
              <NavLink
                to="/"
                className="flex items-center gap-2 text-base font-bold text-[#1E293B] whitespace-nowrap shrink-0"
              >
                <span className="h-7 w-7 rounded-xl bg-[#00C853] text-white flex items-center justify-center text-sm font-bold">
                  ৳
                </span>
                <span>{t('appName')}</span>
              </NavLink>

              <div className="flex items-center gap-1.5 shrink-0">
                <LanguageToggle />
                <NavLink
                  to="/info"
                  aria-label={t('nav.infoHub')}
                  className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-2xl text-[#1E293B] hover:bg-slate-100 active:scale-95 transition-transform"
                >
                  <BookOpen className="w-5 h-5" aria-hidden="true" />
                </NavLink>
              </div>
            </header>
          )}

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

          {/* 6. Glassmorphism Fixed Bottom Navigation Bar */}
          <nav
            aria-label="Mobile bottom navigation"
            className="lg:hidden fixed bottom-0 left-0 right-0 z-40 backdrop-blur-xl bg-white/80 border-t border-slate-200 bottom-nav-safe"
          >
            <div className="max-w-md mx-auto grid grid-cols-5 h-16 items-center px-1.5 gap-1">
              {mobileBottomNavItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      `relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-full active:scale-95 transition-transform ${
                        isActive ? 'text-[#008f3b]' : 'text-slate-500 hover:text-[#1E293B]'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && (
                          <motion.span
                            layoutId="bottom-nav-active-pill"
                            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                            className="absolute inset-x-1 inset-y-1 rounded-full bg-[#00C853]/15"
                            aria-hidden="true"
                          />
                        )}
                        <Icon
                          className="relative z-10 w-5 h-5 shrink-0"
                          strokeWidth={isActive ? 2.4 : 1.9}
                          aria-hidden="true"
                        />
                        <span className="relative z-10 text-[10px] font-semibold leading-none whitespace-nowrap">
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
    </div>
  );
};
