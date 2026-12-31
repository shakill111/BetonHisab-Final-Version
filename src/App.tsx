/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { type ComponentType, Suspense, lazy, useEffect, useState } from 'react';
import { retryDynamicImport } from './utils/pwaLifecycle';
import { MotionConfig } from 'motion/react';
import toast, { type DefaultToastOptions, ToastBar, Toaster, useToasterStore } from 'react-hot-toast';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { AdminProtectedRoute } from './components/admin/AdminProtectedRoute';
import { AdminShell } from './components/admin/AdminShell';
import { AppVersionGate } from './components/AppVersionGate';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAUpdateBanner } from './components/PWAUpdateBanner';
import {
  OnboardingPageGuard,
  OnboardingRoute,
  ProtectedRoute,
} from './components/ProtectedRoute';
import { AuthLoadingScreen } from './components/AuthLoadingScreen';
import { AdminAuthProvider } from './context/AdminAuthContext';
import { UserProvider } from './context/AuthContext';
import { OverlayHistoryProvider } from './context/OverlayHistoryContext';
import { ThemeProvider } from './context/ThemeContext';
import {
  DEFAULT_TOAST_DURATION_MS,
  MAX_EXITING_TOASTS,
  MAX_VISIBLE_TOASTS,
  computeToastCascadeTimers,
  getOverflowToastActions,
} from './utils/toastQueueHelpers';

const TOAST_OPTIONS: DefaultToastOptions = {
  duration: DEFAULT_TOAST_DURATION_MS,
  removeDelay: 260,
  style: {
    borderRadius: 'var(--radius-sheet)',
    background: '#090D0A',
    color: '#FFFFFF',
    border: '1px solid rgba(184, 255, 53, 0.28)',
    boxShadow: '0 14px 30px rgba(0, 0, 0, 0.35)',
    fontSize: '13px',
    fontWeight: 600,
  },
  success: {
    duration: 2000,
    iconTheme: {
      primary: '#B8FF35',
      secondary: '#090D0A',
    },
  },
  error: {
    duration: 2800,
    iconTheme: {
      primary: '#FF4545',
      secondary: '#FFFFFF',
    },
  },
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>
) {
  return lazy(() => retryDynamicImport(importer));
}

const CalculatorPage = lazyWithRetry(() =>
  import('./pages/CalculatorPage').then((m) => ({ default: m.CalculatorPage }))
);
const DashboardPage = lazyWithRetry(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const FinalSettlementPage = lazyWithRetry(() =>
  import('./pages/FinalSettlementPage').then((m) => ({ default: m.FinalSettlementPage }))
);
const HistoryPage = lazyWithRetry(() =>
  import('./pages/HistoryPage').then((m) => ({ default: m.HistoryPage }))
);
const InfoHubPage = lazyWithRetry(() =>
  import('./pages/InfoHubPage').then((m) => ({ default: m.InfoHubPage }))
);
const LeavesPage = lazyWithRetry(() =>
  import('./pages/LeavesPage').then((m) => ({ default: m.LeavesPage }))
);
const LoginPage = lazyWithRetry(() =>
  import('./pages/LoginPage').then((m) => ({ default: m.LoginPage }))
);
const NotFound404Page = lazyWithRetry(() =>
  import('./pages/NotFound404Page').then((m) => ({ default: m.NotFound404Page }))
);
const OnboardingPage = lazyWithRetry(() =>
  import('./pages/OnboardingPage').then((m) => ({ default: m.OnboardingPage }))
);
const PrivacyPolicyPage = lazyWithRetry(() =>
  import('./pages/PrivacyPolicyPage').then((m) => ({ default: m.PrivacyPolicyPage }))
);
const ProfilePage = lazyWithRetry(() =>
  import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);
const ReportsPage = lazyWithRetry(() =>
  import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage }))
);
const SalaryPage = lazyWithRetry(() =>
  import('./pages/SalaryPage').then((m) => ({ default: m.SalaryPage }))
);
const SupportCenterPage = lazyWithRetry(() =>
  import('./pages/SupportCenterPage').then((m) => ({ default: m.SupportCenterPage }))
);
const WorkerToolsPage = lazyWithRetry(() =>
  import('./pages/WorkerToolsPage').then((m) => ({ default: m.WorkerToolsPage }))
);

const AdminDashboardPage = lazyWithRetry(() =>
  import('./pages/admin/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);
const AdminUsersPage = lazyWithRetry(() =>
  import('./pages/admin/AdminUsersPage').then((m) => ({ default: m.AdminUsersPage }))
);
const AdminSettingsPage = lazyWithRetry(() =>
  import('./pages/admin/AdminSettingsPage').then((m) => ({ default: m.AdminSettingsPage }))
);
const AdminRmgPayrollPage = lazyWithRetry(() =>
  import('./pages/admin/AdminRmgPayrollPage').then((m) => ({ default: m.AdminRmgPayrollPage }))
);
const AdminCommunicationPage = lazyWithRetry(() =>
  import('./pages/admin/AdminCommunicationPage').then((m) => ({ default: m.AdminCommunicationPage }))
);
const AdminAdsPage = lazyWithRetry(() =>
  import('./pages/admin/AdminAdsPage').then((m) => ({ default: m.AdminAdsPage }))
);
const AdminSupportPage = lazyWithRetry(() =>
  import('./pages/admin/AdminSupportPage').then((m) => ({ default: m.AdminSupportPage }))
);
const AdminSystemPage = lazyWithRetry(() =>
  import('./pages/admin/AdminSystemPage').then((m) => ({ default: m.AdminSystemPage }))
);
const AdminAccountPage = lazyWithRetry(() =>
  import('./pages/admin/AdminAccountPage').then((m) => ({ default: m.AdminAccountPage }))
);

function AdminLoadingFallback() {
  return (
    <div className="admin-theme min-h-[60vh] flex items-center justify-center px-4">
      <div className="h-9 w-9 rounded-full border-2 border-[#FF303B]/25 border-t-[#FF303B] animate-spin" />
    </div>
  );
}

function AdminRouteProvider() {
  return (
    <AdminAuthProvider>
      <Suspense fallback={<AdminLoadingFallback />}>
        <Outlet />
      </Suspense>
    </AdminAuthProvider>
  );
}

function ToastLimitController() {
  const { toasts, pausedAt } = useToasterStore(TOAST_OPTIONS);

  useEffect(() => {
    const { dismissIds, removeIds } = getOverflowToastActions(
      toasts,
      MAX_VISIBLE_TOASTS,
      MAX_EXITING_TOASTS
    );
    for (const id of dismissIds) {
      toast.dismiss(id);
    }
    for (const id of removeIds) {
      toast.remove(id);
    }

    const dismissSet = new Set(dismissIds);
    const surviving = toasts.filter((t) => !dismissSet.has(t.id));
    const cascadeTimers = computeToastCascadeTimers(
      surviving,
      Date.now(),
      pausedAt,
      MAX_VISIBLE_TOASTS
    );

    const handles = cascadeTimers.map(({ id, delayMs }) =>
      window.setTimeout(() => {
        toast.dismiss(id);
      }, delayMs)
    );

    return () => {
      for (const handle of handles) {
        window.clearTimeout(handle);
      }
    };
  }, [toasts, pausedAt]);

  return null;
}

export default function App() {
  const [isDesktopViewport, setIsDesktopViewport] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(min-width: 1024px)').matches
      : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktopViewport(e.matches);
    setIsDesktopViewport(mq.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  useEffect(() => {
    const win = window as unknown as {
      Capacitor?: { Plugins?: { SplashScreen?: { hide?: () => Promise<void> } } };
    };
    void win.Capacitor?.Plugins?.SplashScreen?.hide?.();

    let focusTimer: number | undefined;
    const handleFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const tag = target.tagName;
      if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') return;
      if (target.closest('[data-floating-overlay="true"]')) return;
      // Only run virtual-keyboard scroll assist on mobile/touch viewports; desktop never needs scroll hijacking on click.
      const isCoarsePointer =
        typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
      if (!isCoarsePointer || window.innerWidth >= 1024) return;
      if (focusTimer) window.clearTimeout(focusTimer);
      focusTimer = window.setTimeout(() => {
        const box = target.getBoundingClientRect();
        if (box.top >= 72 && box.bottom <= window.innerHeight * 0.56) return;
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 180);
    };

    const isEditableOrSelectable = (target: EventTarget | null): boolean => {
      if (!(target instanceof Element)) return false;
      return Boolean(
        target.closest(
          'input, textarea, select, [contenteditable="true"], .select-text, .payslip-selectable'
        )
      );
    };

    const preventLongPressPopup = (e: Event) => {
      if (isEditableOrSelectable(e.target)) return;
      e.preventDefault();
    };

    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('contextmenu', preventLongPressPopup, { capture: true });
    document.addEventListener('selectstart', preventLongPressPopup, { capture: true });
    document.addEventListener('dragstart', preventLongPressPopup, { capture: true });
    return () => {
      if (focusTimer) window.clearTimeout(focusTimer);
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('contextmenu', preventLongPressPopup, true);
      document.removeEventListener('selectstart', preventLongPressPopup, true);
      document.removeEventListener('dragstart', preventLongPressPopup, true);
    };
  }, []);

  const toastPosition = isDesktopViewport ? 'top-center' : 'bottom-center';

  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider>
        <ErrorBoundary>
          <UserProvider>
            <OfflineIndicator />
            <PWAUpdateBanner />
            <ToastLimitController />
            <Toaster
              position={toastPosition}
              gutter={10}
              containerClassName="pointer-events-none bh-toaster-container"
              containerStyle={{ left: 12, right: 12 }}
              toastOptions={TOAST_OPTIONS}
            >
              {(t) => (
                <ToastBar
                  toast={t}
                  position={toastPosition}
                  style={{
                    animation: t.visible
                      ? `${isDesktopViewport ? 'smToastIn' : 'smToastBottomIn'} 260ms cubic-bezier(0.22, 1, 0.36, 1) forwards`
                      : `${isDesktopViewport ? 'smToastOut' : 'smToastBottomOut'} 240ms cubic-bezier(0.4, 0, 0.2, 1) forwards`,
                    pointerEvents: t.visible ? 'auto' : 'none',
                    willChange: 'transform, opacity',
                  }}
                />
              )}
            </Toaster>
            <BrowserRouter>
              <AppVersionGate />
              <OverlayHistoryProvider>
                <Suspense fallback={<AuthLoadingScreen showStatus={false} />}>
                  <Routes>
                    <Route path="/login" element={<LoginPage />} />
                    <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />

                    <Route element={<ProtectedRoute />}>
                      <Route element={<OnboardingPageGuard />}>
                        <Route path="/onboarding" element={<OnboardingPage />} />
                      </Route>

                      <Route element={<OnboardingRoute />}>
                        <Route element={<AppShell />}>
                          <Route path="/" element={<DashboardPage />} />
                          <Route path="/history" element={<HistoryPage />} />
                          <Route path="/attendance" element={<Navigate to="/history" replace />} />
                          <Route path="/overtime" element={<Navigate to="/history" replace />} />
                          <Route path="/payslip" element={<SalaryPage />} />
                          <Route path="/salary" element={<Navigate to="/payslip" replace />} />
                          <Route path="/leaves" element={<LeavesPage />} />
                          <Route path="/profile" element={<ProfilePage />} />
                          <Route path="/reports" element={<ReportsPage />} />
                          <Route path="/calculator" element={<CalculatorPage />} />
                          <Route path="/settlement" element={<FinalSettlementPage />} />
                          <Route path="/info" element={<InfoHubPage />} />
                          <Route path="/helplines" element={<Navigate to="/info" replace />} />
                          <Route path="/support" element={<SupportCenterPage />} />
                          <Route path="/feedback" element={<Navigate to="/support?tab=feedback" replace />} />
                          <Route path="/bug-report" element={<Navigate to="/support?tab=bug_report" replace />} />
                          <Route path="/tools" element={<WorkerToolsPage defaultTab="loans" />} />
                          <Route path="/vault" element={<Navigate to="/tools?tab=vault" replace />} />
                          <Route path="/disputes" element={<Navigate to="/tools?tab=disputes" replace />} />
                          <Route path="/loans" element={<Navigate to="/tools?tab=loans" replace />} />
                          <Route path="/milestones" element={<Navigate to="/tools?tab=milestones" replace />} />
                        </Route>
                      </Route>
                    </Route>

                    {/* Integrated Super Admin Panel — strictly outside worker OnboardingRoute */}
                    <Route element={<AdminRouteProvider />}>
                      <Route element={<AdminProtectedRoute />}>
                        <Route element={<AdminShell />}>
                          <Route path="/admin" element={<AdminDashboardPage />} />

                          <Route element={<AdminProtectedRoute requiredPermission="view_users" />}>
                            <Route path="/admin/users" element={<AdminUsersPage defaultFilter="all" />} />
                            <Route path="/admin/users/active" element={<AdminUsersPage defaultFilter="active" />} />
                            <Route path="/admin/users/suspended" element={<AdminUsersPage defaultFilter="banned" />} />
                            <Route path="/admin/users/deletions" element={<AdminUsersPage defaultFilter="deletions" />} />
                          </Route>

                          <Route element={<AdminProtectedRoute requiredPermission="manage_settings" />}>
                            <Route path="/admin/settings" element={<AdminSettingsPage initialTab="general" />} />
                            <Route path="/admin/settings/branding" element={<AdminSettingsPage initialTab="branding" />} />
                            <Route path="/admin/settings/features" element={<AdminSettingsPage initialTab="features" />} />
                            <Route path="/admin/settings/registration" element={<AdminSettingsPage initialTab="registration" />} />
                            <Route path="/admin/settings/maintenance" element={<AdminSettingsPage initialTab="maintenance" />} />
                            <Route path="/admin/settings/version" element={<AdminSettingsPage initialTab="version" />} />
                          </Route>

                          <Route element={<AdminProtectedRoute requiredPermission="manage_reference_data" />}>
                            <Route path="/admin/rmg/companies" element={<AdminRmgPayrollPage initialTab="companies" />} />
                            <Route path="/admin/rmg/designations" element={<AdminRmgPayrollPage initialTab="designations" />} />
                            <Route path="/admin/rmg/grades" element={<AdminRmgPayrollPage initialTab="grades" />} />
                            <Route path="/admin/rmg/policies" element={<AdminRmgPayrollPage initialTab="policies" />} />
                            <Route path="/admin/rmg/holidays" element={<AdminRmgPayrollPage initialTab="holidays" />} />
                          </Route>

                          <Route element={<AdminProtectedRoute requiredPermission="manage_notifications" />}>
                            <Route path="/admin/notifications" element={<AdminCommunicationPage mode="notifications" />} />
                          </Route>

                          <Route element={<AdminProtectedRoute requiredPermission="manage_content" />}>
                            <Route path="/admin/content" element={<AdminCommunicationPage mode="content" />} />
                            <Route path="/admin/helplines" element={<AdminCommunicationPage mode="helplines" />} />
                          </Route>

                          <Route element={<AdminProtectedRoute requiredPermission="manage_ads" />}>
                            <Route path="/admin/ads" element={<AdminAdsPage />} />
                          </Route>

                          <Route element={<AdminProtectedRoute requiredPermission="view_support" />}>
                            <Route path="/admin/support" element={<AdminSupportPage defaultCategory="all" />} />
                            <Route path="/admin/support/feedback" element={<AdminSupportPage defaultCategory="group_feedback" />} />
                            <Route path="/admin/support/bugs" element={<AdminSupportPage defaultCategory="bug_report" />} />
                          </Route>

                          <Route element={<AdminProtectedRoute requiredPermission="view_system_health" />}>
                            <Route path="/admin/system/diagnostics" element={<AdminSystemPage initialTab="diagnostics" />} />
                            <Route path="/admin/system/health" element={<AdminSystemPage initialTab="health" />} />
                            <Route path="/admin/system/database" element={<AdminSystemPage initialTab="database" />} />
                            <Route path="/admin/system/migrations" element={<AdminSystemPage initialTab="migrations" />} />
                            <Route path="/admin/system/security" element={<AdminSystemPage initialTab="security" />} />
                          </Route>

                          <Route element={<AdminProtectedRoute requiredPermission="view_audit_logs" />}>
                            <Route path="/admin/system/audit" element={<AdminSystemPage initialTab="audit" />} />
                          </Route>

                          <Route path="/admin/account/profile" element={<AdminAccountPage initialTab="profile" />} />
                          <Route element={<AdminProtectedRoute requiredPermission="manage_admin_roles" />}>
                            <Route path="/admin/account/access" element={<AdminAccountPage initialTab="access" />} />
                          </Route>
                          <Route path="/admin/account/security" element={<AdminAccountPage initialTab="security" />} />

                          <Route path="/admin/*" element={<Navigate to="/admin" replace />} />
                        </Route>
                      </Route>
                    </Route>

                    <Route path="*" element={<NotFound404Page />} />
                  </Routes>
                </Suspense>
              </OverlayHistoryProvider>
            </BrowserRouter>
          </UserProvider>
        </ErrorBoundary>
      </ThemeProvider>
    </MotionConfig>
  );
}
