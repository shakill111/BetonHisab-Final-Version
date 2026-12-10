import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, ArrowRight, Eye, EyeOff, UserCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { BrandLogo } from '../components/BrandLogo';
import { LanguageToggle } from '../components/LanguageToggle';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { ThemeToggle } from '../components/ThemeToggle';
import { useApp } from '../context/AppContext';

type AuthMode = 'login' | 'signup' | 'forgot';

export const LoginPage: React.FC = () => {
  const { t } = useTranslation();
  const {
    user,
    hasCompletedProfile,
    signIn,
    signUp,
    signInWithGoogle,
    requestPasswordReset,
    isSupabaseReady,
  } = useApp();
  const navigate = useNavigate();

  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    if (!hasCompletedProfile && user.role !== 'admin') {
      return <Navigate to="/onboarding" replace />;
    }
    return <Navigate to={user.role === 'admin' ? '/secure-admin' : '/'} replace />;
  }

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed.includes('@') || password.trim().length < 6) {
      toast.error(t('auth.invalidCreds'));
      return;
    }
    setSubmitting(true);
    try {
      const result = await signIn({ email: trimmed, password, role: 'worker' });
      toast.success(t('auth.loginSuccess'));
      if (result.role === 'admin') {
        navigate('/secure-admin', { replace: true });
      } else {
        navigate(result.hasProfile ? '/' : '/onboarding', { replace: true });
      }
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      toast.error(code === 'ACCOUNT_BANNED' ? t('auth.accountBanned') : t('auth.wrongCredentials'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed.includes('@') || password.trim().length < 6) {
      toast.error(t('auth.invalidCreds'));
      return;
    }
    if (password !== confirmPassword) {
      toast.error(t('auth.passwordMismatch'));
      return;
    }
    setSubmitting(true);
    try {
      await signUp({ email: trimmed, password });
      toast.success(t('auth.signupSuccess'));
      navigate('/onboarding', { replace: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('auth.invalidCreds');
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed.includes('@')) {
      toast.error(t('auth.invalidCreds'));
      return;
    }
    setSubmitting(true);
    try {
      await requestPasswordReset(trimmed);
      toast.success(t('auth.resetSent'));
      switchMode('login');
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('auth.invalidCreds');
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleAuth = async () => {
    setSubmitting(true);
    try {
      await signInWithGoogle();
      if (!isSupabaseReady) {
        toast.success(t('auth.signupSuccess'));
        navigate('/onboarding', { replace: true });
      }
    } catch {
      toast.error(t('auth.googleError'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickDemoWorker = async () => {
    setSubmitting(true);
    try {
      await signIn({
        email: 'rahima.worker@shromikmate.bd',
        role: 'worker',
        isQuickDemo: true,
      });
      toast.success(t('auth.loginSuccess'));
      navigate('/', { replace: true });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] flex flex-col justify-center px-4 py-6 safe-pb relative overflow-hidden">
      {/* Subtle Ambient Brand Aura */}
      <div
        className="pointer-events-none absolute -top-28 -right-24 h-72 w-72 rounded-full bg-[#B8FF35]/18 blur-3xl dark:bg-[#B8FF35]/12"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-24 -left-20 h-64 w-64 rounded-full bg-[#FF8A24]/12 blur-3xl dark:bg-[#75E900]/10"
        aria-hidden="true"
      />

      {/* Top Header Bar */}
      <div className="relative z-10 w-full max-w-md lg:max-w-4xl mx-auto flex items-center justify-between mb-5">
        <div className="flex items-center gap-2.5">
          <BrandLogo size={38} glow />
          <span className="text-lg font-extrabold tracking-tight text-[var(--text-primary)]">
            {t('appName')}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle variant="compact" />
          <LanguageToggle />
        </div>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 w-full max-w-md lg:max-w-4xl mx-auto lg:grid lg:grid-cols-2 lg:gap-7 items-stretch"
      >
        {/* Left Brand & RMG Summary Panel */}
        <div className="rounded-3xl glossy-hero p-6 sm:p-8 flex flex-col justify-between mb-5 lg:mb-0">
          <div className="relative z-10">
            <p className="text-xs font-bold uppercase tracking-wider text-[#B8FF35]">
              {t('appTagline')}
            </p>
            <h1 className="mt-3 text-2xl sm:text-3xl font-extrabold tracking-tight leading-snug text-white">
              {t('auth.welcomeTitle')}
            </h1>
            <p className="mt-3 text-sm text-[#D4DCD5] leading-relaxed">
              {t('auth.welcomeSubtitle')}
            </p>
          </div>

          <div className="relative z-10 mt-8 pt-5 border-t border-[#28312A] space-y-2 text-xs">
            <p className="font-semibold text-[#B8FF35]">{t('dashboard.ruleNote')}</p>
            <p className="text-[#879188]">{t('salary.subtitle')}</p>
          </div>
        </div>

        {/* Right Immersive Auth Card */}
        <div className="rounded-3xl glossy-card p-6 sm:p-8 flex flex-col justify-center overflow-hidden">
          {mode !== 'forgot' && (
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] mb-5">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`min-h-[42px] rounded-xl text-sm font-bold transition-all ${
                  mode === 'login'
                    ? 'liquid-neon-btn'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t('auth.loginTab')}
              </button>
              <button
                type="button"
                onClick={() => switchMode('signup')}
                className={`min-h-[42px] rounded-xl text-sm font-bold transition-all ${
                  mode === 'signup'
                    ? 'liquid-neon-btn'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t('auth.signupTab')}
              </button>
            </div>
          )}

          <AnimatePresence mode="wait" initial={false}>
            {mode === 'login' && (
              <motion.form
                key="login-form"
                initial={{ opacity: 0, x: -18 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 18 }}
                transition={{ duration: 0.18 }}
                onSubmit={handleLogin}
                className="space-y-4"
                noValidate
              >
                <div>
                  <label
                    htmlFor="login-email"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                  >
                    {t('auth.emailLabel')}
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="worker@factory.bd"
                    className="app-input"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="login-password"
                      className="text-xs font-semibold text-[var(--text-secondary)]"
                    >
                      {t('auth.passwordLabel')}
                    </label>
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-xs font-bold text-[#FF8A24] hover:underline"
                    >
                      {t('auth.forgotPasswordLink')}
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••"
                      className="app-input pr-12"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                      className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[48px] rounded-2xl liquid-neon-btn px-4 py-3 text-sm font-extrabold flex items-center justify-center gap-2"
                >
                  <span>{t('auth.signInBtn')}</span>
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </button>
              </motion.form>
            )}

            {mode === 'signup' && (
              <motion.form
                key="signup-form"
                initial={{ opacity: 0, x: 18 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -18 }}
                transition={{ duration: 0.18 }}
                onSubmit={handleSignup}
                className="space-y-4"
                noValidate
              >
                <div>
                  <label
                    htmlFor="signup-email"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                  >
                    {t('auth.emailLabel')}
                  </label>
                  <input
                    id="signup-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="worker@factory.bd"
                    className="app-input"
                  />
                </div>

                <div>
                  <label
                    htmlFor="signup-password"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                  >
                    {t('auth.passwordLabel')}
                  </label>
                  <div className="relative">
                    <input
                      id="signup-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••"
                      className="app-input pr-12"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                      className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="signup-confirm-password"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                  >
                    {t('auth.confirmPasswordLabel')}
                  </label>
                  <div className="relative">
                    <input
                      id="signup-confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••"
                      className="app-input pr-12"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={showConfirmPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                      className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[48px] rounded-2xl liquid-neon-btn px-4 py-3 text-sm font-extrabold flex items-center justify-center gap-2"
                >
                  <span>{t('auth.signUpBtn')}</span>
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </button>
              </motion.form>
            )}

            {mode === 'forgot' && (
              <motion.form
                key="forgot-form"
                initial={{ opacity: 0, x: 18 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -18 }}
                transition={{ duration: 0.18 }}
                onSubmit={handleForgot}
                className="space-y-4"
                noValidate
              >
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t('auth.backToLogin')}</span>
                </button>

                <div>
                  <h2 className="text-lg font-extrabold text-[var(--text-primary)]">
                    {t('auth.forgotTitle')}
                  </h2>
                  <p className="text-xs text-[var(--text-muted)] mt-1">{t('auth.forgotSubtitle')}</p>
                </div>

                <div>
                  <label
                    htmlFor="forgot-email"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                  >
                    {t('auth.emailLabel')}
                  </label>
                  <input
                    id="forgot-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="worker@factory.bd"
                    className="app-input"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[48px] rounded-2xl liquid-neon-btn px-4 py-3 text-sm font-extrabold"
                >
                  {t('auth.sendResetBtn')}
                </button>
              </motion.form>
            )}
          </AnimatePresence>

          {mode !== 'forgot' && (
            <>
              <div className="my-4 h-px bg-[var(--border-subtle)]" />

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleGoogleAuth}
                  className="w-full min-h-[46px] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-4 py-2.5 text-sm font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)] active:scale-95 transition-all flex items-center justify-center gap-2.5"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    />
                  </svg>
                  <span>{t('auth.continueWithGoogle')}</span>
                </button>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleQuickDemoWorker}
                  className="w-full min-h-[44px] rounded-2xl bg-[#090D0A] dark:bg-white px-3 py-2 text-xs font-bold text-[#B8FF35] dark:text-[#090D0A] hover:opacity-95 active:scale-95 transition-all flex items-center justify-center gap-1.5"
                >
                  <UserCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{t('auth.demoWorkerBtn')}</span>
                </button>

                <PWAInstallButton />
              </div>
            </>
          )}

          {!isSupabaseReady && (
            <p className="mt-4 text-xs text-[var(--text-muted)] text-center leading-relaxed">
              {t('auth.localModeNotice')}
            </p>
          )}

          <div className="mt-4 text-center">
            <Link
              to="/privacy-policy"
              className="text-xs font-semibold text-[var(--text-muted)] hover:text-accent-neon underline underline-offset-4"
            >
              {t('profile.privacyPolicyLink')}
            </Link>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
