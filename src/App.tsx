/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { lazy, Suspense, useEffect } from 'react';
import { Toaster } from 'react-hot-toast';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  OnboardingPageGuard,
  OnboardingRoute,
  ProtectedRoute,
} from './components/ProtectedRoute';
import { SkeletonLoader } from './components/SkeletonLoader';
import { UserProvider } from './context/AuthContext';
import { OverlayHistoryProvider } from './context/OverlayHistoryContext';
import { ThemeProvider } from './context/ThemeContext';

const LoginPage = lazy(() =>
  import('./pages/LoginPage').then((m) => ({ default: m.LoginPage }))
);
const OnboardingPage = lazy(() =>
  import('./pages/OnboardingPage').then((m) => ({ default: m.OnboardingPage }))
);
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const HistoryPage = lazy(() =>
  import('./pages/HistoryPage').then((m) => ({ default: m.HistoryPage }))
);
const SalaryPage = lazy(() =>
  import('./pages/SalaryPage').then((m) => ({ default: m.SalaryPage }))
);
const LeavesPage = lazy(() =>
  import('./pages/LeavesPage').then((m) => ({ default: m.LeavesPage }))
);
const ProfilePage = lazy(() =>
  import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);
const ReportsPage = lazy(() =>
  import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage }))
);
const InfoHubPage = lazy(() =>
  import('./pages/InfoHubPage').then((m) => ({ default: m.InfoHubPage }))
);
const CalculatorPage = lazy(() =>
  import('./pages/CalculatorPage').then((m) => ({ default: m.CalculatorPage }))
);
const FinalSettlementPage = lazy(() =>
  import('./pages/FinalSettlementPage').then((m) => ({ default: m.FinalSettlementPage }))
);
const NotFound404Page = lazy(() =>
  import('./pages/NotFound404Page').then((m) => ({ default: m.NotFound404Page }))
);
const PrivacyPolicyPage = lazy(() =>
  import('./pages/PrivacyPolicyPage').then((m) => ({ default: m.PrivacyPolicyPage }))
);

export default function App() {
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
      if (focusTimer) window.clearTimeout(focusTimer);
      focusTimer = window.setTimeout(() => {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 180);
    };

    document.addEventListener('focusin', handleFocusIn);
    return () => {
      if (focusTimer) window.clearTimeout(focusTimer);
      document.removeEventListener('focusin', handleFocusIn);
    };
  }, []);

  return (
    <ThemeProvider>
      <ErrorBoundary>
        <UserProvider>
          <Toaster
            position="top-center"
            toastOptions={{
              duration: 3000,
              style: {
                borderRadius: '16px',
                background: '#090D0A',
                color: '#FFFFFF',
                border: '1px solid rgba(184, 255, 53, 0.28)',
                boxShadow: '0 14px 30px rgba(0, 0, 0, 0.35)',
                fontSize: '13px',
                fontWeight: 600,
              },
              success: {
                iconTheme: {
                  primary: '#B8FF35',
                  secondary: '#090D0A',
                },
              },
              error: {
                iconTheme: {
                  primary: '#FF4545',
                  secondary: '#FFFFFF',
                },
              },
            }}
          />
          <BrowserRouter>
            <OverlayHistoryProvider>
              <Suspense fallback={<SkeletonLoader />}>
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
  );
}
