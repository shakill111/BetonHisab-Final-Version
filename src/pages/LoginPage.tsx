import React, { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  UserCheck,
  XCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { ActionLoadingContent } from '../components/ActionLoadingContent';
import { BrandLogo, BrandWordmark } from '../components/BrandLogo';
import { AuthHeroPanel } from '../components/AuthHeroPanel';
import { GenderSelector } from '../components/GenderSelector';
import { LanguageToggle } from '../components/LanguageToggle';
import { PasswordStrengthMeter } from '../components/PasswordStrengthMeter';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { ThemeToggle } from '../components/ThemeToggle';
import { useApp } from '../context/AppContext';
import { recordAdminAuditLog } from '../services/adminService';
import {
  fetchPublicPlatformConfig,
  type PublicPlatformConfig,
} from '../services/platformConfigService';
import type { Gender } from '../types/rmg';
import {
  getPasswordMatchState,
  isValidEmailAddress,
} from '../utils/passwordStrength';

type AuthMode = 'login' | 'signup' | 'forgot' | 'recovery';
type AuthAction = 'login' | 'signup' | 'forgot' | 'recovery' | 'cancel' | 'google' | 'demo';

export const LoginPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const {
    user,
    authLoading,
    hasCompletedProfile,
    isPasswordRecovery,
    signIn,
    signUp,
    signInWithGoogle,
    requestPasswordReset,
    completePasswordRecovery,
    cancelPasswordRecovery,
    isSupabaseReady,
  } = useApp();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryMode = searchParams.get('mode');
  const requestedMode: AuthMode =
    isPasswordRecovery || queryMode === 'recovery'
      ? 'recovery'
      : queryMode === 'signup'
        ? 'signup'
        : 'login';

  const [mode, setMode] = useState<AuthMode>(requestedMode);
  const [email, setEmail] = useState('');
  const [gender, setGender] = useState<Gender | ''>('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [activeAction, setActiveAction] = useState<AuthAction | null>(null);
  const submitting = activeAction !== null;
  const [attemptedSubmit, setAttemptedSubmit] = useState(false);
  const [platformConfig, setPlatformConfig] = useState<PublicPlatformConfig | null>(null);

  useEffect(() => {
    let active = true;
    void fetchPublicPlatformConfig().then((cfg) => {
      if (active) setPlatformConfig(cfg);
    });
    return () => {
      active = false;
    };
  }, []);

  const isBn = i18n.language === 'bn';
  const signupDisabled = platformConfig?.registration?.signup_enabled === false;
  const loginAnnouncement = isBn
    ? platformConfig?.branding?.login_announcement_bn || platformConfig?.branding?.login_announcement_en || ''
    : platformConfig?.branding?.login_announcement_en || platformConfig?.branding?.login_announcement_bn || '';
  const registrationNotice = isBn
    ? platformConfig?.registration?.notice_bn || platformConfig?.registration?.notice_en || ''
    : platformConfig?.registration?.notice_en || platformConfig?.registration?.notice_bn || '';
  const customFooterText = platformConfig?.branding?.footer_text?.trim() || '';

  useEffect(() => {
    if (isPasswordRecovery) {
      setMode('recovery');
      setPassword('');
      setConfirmPassword('');
      setAttemptedSubmit(false);
      return;
    }
    const nextQueryMode = searchParams.get('mode');
    if (nextQueryMode === 'recovery') {
      setMode('recovery');
    } else if (nextQueryMode === 'signup') {
      setMode('signup');
    } else {
      setMode('login');
    }
  }, [isPasswordRecovery, searchParams]);

  const loginEmailRef = useRef<HTMLInputElement | null>(null);
  const loginPasswordRef = useRef<HTMLInputElement | null>(null);
  const signupEmailRef = useRef<HTMLInputElement | null>(null);
  const signupPasswordRef = useRef<HTMLInputElement | null>(null);
  const signupConfirmRef = useRef<HTMLInputElement | null>(null);
  const forgotEmailRef = useRef<HTMLInputElement | null>(null);
  const recoveryPasswordRef = useRef<HTMLInputElement | null>(null);
  const recoveryConfirmRef = useRef<HTMLInputElement | null>(null);

  if (user && !isPasswordRecovery) {
    if (user.role === 'admin') {
      return <Navigate to="/admin" replace />;
    }
    if (!hasCompletedProfile) {
      return <Navigate to="/onboarding" replace />;
    }
    return <Navigate to="/" replace />;
  }

  const emailIsValid = isValidEmailAddress(email);
  const matchState = getPasswordMatchState(password, confirmPassword);

  const focusNextOnEnter = (
    e: React.KeyboardEvent<HTMLInputElement>,
    nextInput: HTMLInputElement | null
  ) => {
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault();
      nextInput?.focus();
    }
  };

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setGender('');
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
    setAttemptedSubmit(false);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAttemptedSubmit(true);
    const trimmed = email.trim();
    if (!isValidEmailAddress(trimmed)) {
      toast.error(t('auth.invalidEmailError'));
      loginEmailRef.current?.focus();
      return;
    }
    if (password.trim().length < 6) {
      toast.error(t('auth.shortPasswordError'));
      loginPasswordRef.current?.focus();
      return;
    }
    setActiveAction('login');
    try {
      const result = await signIn({ email: trimmed, password });
      if (result.role === 'admin') {
        void recordAdminAuditLog({
          action: 'admin_login',
          targetTable: 'auth.sessions',
          targetId: trimmed,
          adminEmail: trimmed,
        });
        toast.success(t('auth.loginSuccess'));
        navigate('/admin', { replace: true });
      } else {
        toast.success(t('auth.loginSuccess'));
        navigate(result.hasProfile ? '/' : '/onboarding', { replace: true });
      }
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '';
      const lower = rawMsg.toLowerCase();
      if (rawMsg === 'ACCOUNT_BANNED') {
        toast.error(t('auth.accountBannedError'), { duration: 5000 });
      } else if (rawMsg === 'CLOUD_AUTH_NOT_CONFIGURED') {
        toast.error(t('auth.cloudAuthRequiredError'), { duration: 5000 });
      } else if (lower.includes('not confirmed')) {
        toast.error(t('auth.emailNotConfirmedError'), { duration: 5000 });
      } else {
        toast.error(t('auth.wrongCredentials'));
      }
    } finally {
      setActiveAction(null);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (signupDisabled) {
      toast.error(
        registrationNotice ||
          (isBn
            ? 'নতুন অ্যাকাউন্ট রেজিস্ট্রেশন সাময়িকভাবে বন্ধ আছে।'
            : 'New account registrations are currently paused.')
      );
      return;
    }
    setAttemptedSubmit(true);
    const trimmed = email.trim();
    if (!isValidEmailAddress(trimmed)) {
      toast.error(t('auth.invalidEmailError'));
      signupEmailRef.current?.focus();
      return;
    }
    if (!gender) {
      toast.error(t('auth.selectGenderError'));
      return;
    }
    if (password.trim().length < 6) {
      toast.error(t('auth.shortPasswordError'));
      signupPasswordRef.current?.focus();
      return;
    }
    if (password !== confirmPassword) {
      toast.error(t('auth.passwordMismatch'));
      signupConfirmRef.current?.focus();
      return;
    }
    setActiveAction('signup');
    try {
      const result = await signUp({ email: trimmed, password, gender });
      if (result.needsEmailConfirmation) {
        toast.success(t('auth.confirmEmailRequired'), { duration: 6000 });
        switchMode('login');
      } else {
        toast.success(t('auth.signupSuccess'));
        navigate('/onboarding', { replace: true });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('auth.invalidCreds');
      if (msg === 'CLOUD_AUTH_NOT_CONFIGURED') {
        toast.error(t('auth.cloudAuthRequiredError'), { duration: 5000 });
      } else {
        toast.error(msg);
      }
    } finally {
      setActiveAction(null);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setAttemptedSubmit(true);
    const trimmed = email.trim();
    if (!isValidEmailAddress(trimmed)) {
      toast.error(t('auth.invalidEmailError'));
      forgotEmailRef.current?.focus();
      return;
    }
    setActiveAction('forgot');
    try {
      await requestPasswordReset(trimmed);
      toast.success(t('auth.resetSent'));
      switchMode('login');
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('auth.invalidCreds');
      if (msg === 'CLOUD_AUTH_NOT_CONFIGURED') {
        toast.error(t('auth.cloudAuthRequiredError'), { duration: 5000 });
      } else {
        toast.error(msg);
      }
    } finally {
      setActiveAction(null);
    }
  };

  const handleRecoverySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAttemptedSubmit(true);
    if (password.length < 6) {
      toast.error(t('auth.shortPasswordError'));
      recoveryPasswordRef.current?.focus();
      return;
    }
    if (password !== confirmPassword) {
      toast.error(t('auth.passwordMismatch'));
      recoveryConfirmRef.current?.focus();
      return;
    }
    setActiveAction('recovery');
    try {
      await completePasswordRecovery(password);
      toast.success(t('auth.recoverySuccess'));
      setSearchParams({}, { replace: true });
      navigate(hasCompletedProfile ? '/' : '/onboarding', { replace: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'NO_RECOVERY_SESSION') {
        toast.error(t('auth.recoveryExpiredError'), { duration: 5000 });
      } else if (msg === 'PASSWORD_TOO_SHORT') {
        toast.error(t('auth.shortPasswordError'));
      } else {
        toast.error(msg || t('auth.recoveryExpiredError'));
      }
    } finally {
      setActiveAction(null);
    }
  };

  const handleCancelRecovery = async () => {
    setActiveAction('cancel');
    try {
      await cancelPasswordRecovery();
      setSearchParams({}, { replace: true });
      switchMode('login');
    } finally {
      setActiveAction(null);
    }
  };

  const handleGoogleAuth = async () => {
    setActiveAction('google');
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'CLOUD_AUTH_NOT_CONFIGURED') {
        toast.error(t('auth.cloudAuthRequiredError'), { duration: 5000 });
      } else {
        toast.error(t('auth.googleError'));
      }
    } finally {
      setActiveAction(null);
    }
  };

  const handleQuickDemoWorker = async () => {
    setActiveAction('demo');
    try {
      await signIn({
        email: 'rahima.worker@betonhisab.bd',
        isQuickDemo: true,
      });
      toast.success(t('auth.loginSuccess'));
      navigate('/', { replace: true });
    } finally {
      setActiveAction(null);
    }
  };

  return (
    <div className="auth-editorial-type min-h-screen bg-[var(--bg-canvas)] flex flex-col justify-center px-4 py-6 safe-pb relative overflow-hidden">
      {/* Top Header Bar */}
      <div className="relative z-10 w-full max-w-md lg:max-w-[1040px] mx-auto flex items-center justify-between mb-5">
        <div className="flex items-center gap-2.5">
          <BrandLogo size={38} />
          <BrandWordmark className="text-xl font-bold tracking-tight text-[var(--text-primary)]" />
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
        className="relative z-10 w-full max-w-md lg:max-w-[1040px] mx-auto lg:grid lg:grid-cols-[1.18fr_0.82fr] lg:gap-6 items-stretch"
      >
        {/* Left Brand & RMG Summary Panel */}
        <AuthHeroPanel />

        {/* Right Auth Card */}
        <div className="rounded-card glossy-card p-6 sm:p-8 flex flex-col justify-center overflow-hidden">
          {loginAnnouncement && (
            <div className="mb-4 rounded-control bg-[var(--bg-surface-2)] border-l-2 border-l-[#5EC200] dark:border-l-[#B8FF35] px-3.5 py-2.5 text-xs font-semibold text-[var(--text-primary)] leading-relaxed">
              {loginAnnouncement}
            </div>
          )}
          {mode !== 'forgot' && mode !== 'recovery' && (
            <div
              role="tablist"
              aria-label={isBn ? 'অথেনটিকেশন মোড' : 'Authentication mode'}
              className="app-tab-rail grid grid-cols-2 gap-1 mb-5"
            >
              {(['login', 'signup'] as const).map((tabMode) => {
                const isActive = mode === tabMode;
                return (
                  <button
                    key={tabMode}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => switchMode(tabMode)}
                    className={`app-tab-btn relative min-h-[36px] px-3 py-1.5 text-[13px] font-bold flex items-center justify-center ${
                      isActive
                        ? 'app-btn-selected text-[#0C0E12]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="truncate">
                      {tabMode === 'login' ? t('auth.loginTab') : t('auth.signupTab')}
                    </span>
                  </button>
                );
              })}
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
                    className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5"
                  >
                    {t('auth.emailLabel')}
                  </label>
                  <div className="relative">
                    <input
                      ref={loginEmailRef}
                      id="login-email"
                      type="email"
                      autoComplete="email"
                      enterKeyHint="next"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (attemptedSubmit) setAttemptedSubmit(false);
                      }}
                      onKeyDown={(e) => focusNextOnEnter(e, loginPasswordRef.current)}
                      placeholder="worker@factory.bd"
                      className={`app-input pr-10 ${
                        attemptedSubmit && !emailIsValid
                          ? '!border-[#FF4545]'
                          : ''
                      }`}
                    />
                    {emailIsValid && (
                      <CheckCircle2
                        className="w-4 h-4 text-accent-neon absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  {attemptedSubmit && !emailIsValid && (
                    <p className="mt-1 flex items-center gap-1 text-[11px] font-bold text-[#FF4545]">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{t('auth.invalidEmailError')}</span>
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="login-password"
                      className="text-xs font-bold text-[var(--text-secondary)]"
                    >
                      {t('auth.passwordLabel')}
                    </label>
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-xs font-bold text-accent-neon hover:underline"
                    >
                      {t('auth.forgotPasswordLink')}
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      ref={loginPasswordRef}
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      enterKeyHint="go"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (attemptedSubmit) setAttemptedSubmit(false);
                      }}
                      placeholder="••••••"
                      className={`app-input pr-12 ${
                        attemptedSubmit && password.trim().length < 6
                          ? '!border-[#FF4545]'
                          : ''
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                      className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-control text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {attemptedSubmit && password.trim().length < 6 && (
                    <p className="mt-1 flex items-center gap-1 text-[11px] font-bold text-[#FF4545]">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{t('auth.shortPasswordError')}</span>
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  aria-busy={activeAction === 'login'}
                  className={`btn-md w-full liquid-neon-btn px-4 py-2.5 flex items-center justify-center gap-2 ${
                    activeAction === 'login' ? 'btn-loading-active' : submitting ? 'opacity-65' : ''
                  }`}
                >
                  <ActionLoadingContent
                    loading={activeAction === 'login'}
                    loadingText={t('auth.signingInBtn')}
                  >
                    <span>{t('auth.signInBtn')}</span>
                    <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                  </ActionLoadingContent>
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
                    className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5"
                  >
                    {t('auth.emailLabel')}
                  </label>
                  <div className="relative">
                    <input
                      ref={signupEmailRef}
                      id="signup-email"
                      type="email"
                      autoComplete="email"
                      enterKeyHint="next"
                      disabled={signupDisabled}
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (attemptedSubmit) setAttemptedSubmit(false);
                      }}
                      onKeyDown={(e) => focusNextOnEnter(e, signupPasswordRef.current)}
                      placeholder="worker@factory.bd"
                      className={`app-input pr-10 ${
                        attemptedSubmit && !emailIsValid
                          ? '!border-[#FF4545]'
                          : ''
                      }`}
                    />
                    {emailIsValid && (
                      <CheckCircle2
                        className="w-4 h-4 text-accent-neon absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  {attemptedSubmit && !emailIsValid && (
                    <p className="mt-1 flex items-center gap-1 text-[11px] font-bold text-[#FF4545]">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{t('auth.invalidEmailError')}</span>
                    </p>
                  )}
                </div>

                <div>
                  <span className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5">
                    {t('profile.genderLabel')}
                  </span>
                  <GenderSelector
                    value={gender}
                    onChange={(opt) => {
                      setGender(opt);
                      if (attemptedSubmit) setAttemptedSubmit(false);
                    }}
                    hasError={attemptedSubmit && !gender}
                  />
                  {attemptedSubmit && !gender && (
                    <p className="mt-1 flex items-center gap-1 text-[11px] font-bold text-[#FF4545]">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{t('auth.selectGenderError')}</span>
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="signup-password"
                    className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5"
                  >
                    {t('auth.passwordLabel')}
                  </label>
                  <div className="relative">
                    <input
                      ref={signupPasswordRef}
                      id="signup-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      enterKeyHint="next"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (attemptedSubmit) setAttemptedSubmit(false);
                      }}
                      onKeyDown={(e) => focusNextOnEnter(e, signupConfirmRef.current)}
                      placeholder="••••••"
                      className={`app-input pr-12 ${
                        attemptedSubmit && password.trim().length < 6
                          ? '!border-[#FF4545]'
                          : ''
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                      className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-control text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {attemptedSubmit && password.trim().length < 6 && (
                    <p className="mt-1 flex items-center gap-1 text-[11px] font-bold text-[#FF4545]">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{t('auth.shortPasswordError')}</span>
                    </p>
                  )}
                  <PasswordStrengthMeter password={password} />
                </div>

                <div>
                  <label
                    htmlFor="signup-confirm-password"
                    className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5"
                  >
                    {t('auth.confirmPasswordLabel')}
                  </label>
                  <div className="relative">
                    <input
                      ref={signupConfirmRef}
                      id="signup-confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      enterKeyHint="done"
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        if (attemptedSubmit) setAttemptedSubmit(false);
                      }}
                      placeholder="••••••"
                      className={`app-input ${matchState !== 'idle' ? 'pr-20' : 'pr-12'} ${
                        matchState === 'match'
                          ? '!border-[#75E900] dark:!border-[#B8FF35]'
                          : matchState === 'mismatch' || (attemptedSubmit && !confirmPassword)
                            ? '!border-[#FF4545]'
                            : ''
                      }`}
                    />
                    {matchState === 'match' && (
                      <CheckCircle2
                        className="w-4 h-4 text-accent-neon absolute right-11 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                    )}
                    {matchState === 'mismatch' && (
                      <XCircle
                        className="w-4 h-4 text-[#FF4545] absolute right-11 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={showConfirmPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                      className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-control text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  <AnimatePresence initial={false}>
                    {matchState !== 'idle' && (
                      <motion.p
                        key={matchState}
                        initial={{ opacity: 0, y: -3 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -3 }}
                        transition={{ duration: 0.14 }}
                        aria-live="polite"
                        className={`mt-1.5 flex items-center gap-1 text-[11px] font-bold ${
                          matchState === 'match'
                            ? 'text-accent-neon'
                            : 'text-[#FF4545]'
                        }`}
                      >
                        {matchState === 'match' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        )}
                        <span>
                          {matchState === 'match'
                            ? t('auth.passwordsMatch')
                            : t('auth.passwordsDoNotMatch')}
                        </span>
                      </motion.p>
                    )}
                  </AnimatePresence>
                </div>

                {(signupDisabled || registrationNotice) && (
                  <div
                    className={`rounded-control px-3 py-2.5 text-xs font-semibold leading-relaxed border-l-2 bg-[var(--bg-surface-2)] ${
                      signupDisabled
                        ? 'border-l-[#FF8A24] text-[#A64700] dark:text-[#FF9E44]'
                        : 'border-l-[#5EC200] dark:border-l-[#B8FF35] text-[var(--text-secondary)]'
                    }`}
                  >
                    {registrationNotice ||
                      (isBn
                        ? 'নতুন অ্যাকাউন্ট রেজিস্ট্রেশন সাময়িকভাবে বন্ধ আছে। অনুগ্রহ করে পরে আবার চেষ্টা করুন।'
                        : 'New account registrations are temporarily paused. Please check back later.')}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || signupDisabled}
                  aria-busy={activeAction === 'signup'}
                  className={`btn-md w-full liquid-neon-btn px-4 py-2.5 flex items-center justify-center gap-2 disabled:opacity-55 ${
                    activeAction === 'signup' ? 'btn-loading-active' : ''
                  }`}
                >
                  <ActionLoadingContent
                    loading={activeAction === 'signup'}
                    loadingText={t('auth.creatingAccountBtn')}
                  >
                    <span>{t('auth.signUpBtn')}</span>
                    <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                  </ActionLoadingContent>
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
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t('auth.backToLogin')}</span>
                </button>

                <div>
                  <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
                    {t('auth.forgotTitle')}
                  </h2>
                  <p className="text-xs sm:text-[13px] font-medium text-[var(--text-muted)] mt-1">{t('auth.forgotSubtitle')}</p>
                </div>

                <div>
                  <label
                    htmlFor="forgot-email"
                    className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5"
                  >
                    {t('auth.emailLabel')}
                  </label>
                  <input
                    ref={forgotEmailRef}
                    id="forgot-email"
                    type="email"
                    autoComplete="email"
                    enterKeyHint="send"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (attemptedSubmit) setAttemptedSubmit(false);
                    }}
                    placeholder="worker@factory.bd"
                    className={`app-input ${
                      attemptedSubmit && !emailIsValid
                        ? '!border-[#FF4545]'
                        : ''
                    }`}
                  />
                  {attemptedSubmit && !emailIsValid && (
                    <p className="mt-1 flex items-center gap-1 text-[11px] font-bold text-[#FF4545]">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{t('auth.invalidEmailError')}</span>
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  aria-busy={activeAction === 'forgot'}
                  className={`btn-md w-full liquid-neon-btn px-4 py-2.5 flex items-center justify-center ${
                    activeAction === 'forgot' ? 'btn-loading-active' : ''
                  }`}
                >
                  <ActionLoadingContent
                    loading={activeAction === 'forgot'}
                    loadingText={t('auth.sendingResetBtn')}
                  >
                    {t('auth.sendResetBtn')}
                  </ActionLoadingContent>
                </button>
              </motion.form>
            )}
            {mode === 'recovery' && (
              <motion.form
                key="recovery-form"
                initial={{ opacity: 0, x: 18 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -18 }}
                transition={{ duration: 0.18 }}
                onSubmit={handleRecoverySubmit}
                className="space-y-4"
                noValidate
              >
                <div>
                  <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
                    {t('auth.recoveryTitle')}
                  </h2>
                  <p className="text-xs sm:text-[13px] font-medium text-[var(--text-muted)] mt-1">
                    {isPasswordRecovery
                      ? t('auth.recoverySubtitle')
                      : authLoading
                        ? t('common.loading')
                        : t('auth.recoveryExpiredError')}
                  </p>
                </div>

                {!isPasswordRecovery && !authLoading ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchParams({}, { replace: true });
                      switchMode('forgot');
                    }}
                    className="btn-md w-full liquid-neon-btn px-4 py-2.5"
                  >
                    {t('auth.sendResetBtn')}
                  </button>
                ) : (
                  <>
                    <div>
                      <label
                        htmlFor="recovery-new-password"
                        className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5"
                      >
                        {t('auth.newPasswordLabel')}
                      </label>
                      <div className="relative">
                        <input
                          ref={recoveryPasswordRef}
                          id="recovery-new-password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          enterKeyHint="next"
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value);
                            if (attemptedSubmit) setAttemptedSubmit(false);
                          }}
                          onKeyDown={(e) => focusNextOnEnter(e, recoveryConfirmRef.current)}
                          placeholder="••••••"
                          className={`app-input pr-12 ${
                            attemptedSubmit && password.length < 6
                              ? '!border-[#FF4545]'
                              : ''
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                          className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-control text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      {attemptedSubmit && password.length < 6 && (
                        <p className="mt-1 flex items-center gap-1 text-[11px] font-bold text-[#FF4545]">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{t('auth.shortPasswordError')}</span>
                        </p>
                      )}
                      <PasswordStrengthMeter password={password} />
                    </div>

                    <div>
                      <label
                        htmlFor="recovery-confirm-password"
                        className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5"
                      >
                        {t('auth.confirmPasswordLabel')}
                      </label>
                      <div className="relative">
                        <input
                          ref={recoveryConfirmRef}
                          id="recovery-confirm-password"
                          type={showConfirmPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          enterKeyHint="done"
                          value={confirmPassword}
                          onChange={(e) => {
                            setConfirmPassword(e.target.value);
                            if (attemptedSubmit) setAttemptedSubmit(false);
                          }}
                          placeholder="••••••"
                          className={`app-input ${matchState !== 'idle' ? 'pr-20' : 'pr-12'} ${
                            matchState === 'match'
                              ? '!border-[#75E900] dark:!border-[#B8FF35]'
                              : matchState === 'mismatch' || (attemptedSubmit && !confirmPassword)
                                ? '!border-[#FF4545]'
                                : ''
                          }`}
                        />
                        {matchState === 'match' && (
                          <CheckCircle2
                            className="w-4 h-4 text-accent-neon absolute right-11 top-1/2 -translate-y-1/2 pointer-events-none"
                            aria-hidden="true"
                          />
                        )}
                        {matchState === 'mismatch' && (
                          <XCircle
                            className="w-4 h-4 text-[#FF4545] absolute right-11 top-1/2 -translate-y-1/2 pointer-events-none"
                            aria-hidden="true"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword((prev) => !prev)}
                          aria-label={showConfirmPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                          className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-control text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        >
                          {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      {matchState !== 'idle' && (
                        <p
                          aria-live="polite"
                          className={`mt-1.5 flex items-center gap-1 text-[11px] font-bold ${
                            matchState === 'match' ? 'text-accent-neon' : 'text-[#FF4545]'
                          }`}
                        >
                          {matchState === 'match' ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          ) : (
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          )}
                          <span>
                            {matchState === 'match'
                              ? t('auth.passwordsMatch')
                              : t('auth.passwordsDoNotMatch')}
                          </span>
                        </p>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={submitting || !isPasswordRecovery}
                      aria-busy={activeAction === 'recovery'}
                      className={`btn-md w-full liquid-neon-btn px-4 py-2.5 flex items-center justify-center disabled:opacity-60 ${
                        activeAction === 'recovery' ? 'btn-loading-active' : ''
                      }`}
                    >
                      <ActionLoadingContent
                        loading={activeAction === 'recovery'}
                        loadingText={t('auth.updatingPasswordBtn')}
                      >
                        {t('auth.updatePasswordBtn')}
                      </ActionLoadingContent>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  disabled={submitting}
                  aria-busy={activeAction === 'cancel'}
                  onClick={() => void handleCancelRecovery()}
                  className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-bold text-[var(--text-muted)] hover:text-[var(--text-primary)] pt-1 disabled:opacity-60"
                >
                  <ActionLoadingContent
                    loading={activeAction === 'cancel'}
                    loadingText={t('auth.cancelingBtn')}
                    spinnerClassName="w-3.5 h-3.5"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t('auth.cancelRecovery')}</span>
                  </ActionLoadingContent>
                </button>
              </motion.form>
            )}
          </AnimatePresence>

          {mode !== 'forgot' && mode !== 'recovery' && (
            <>
              <div className="my-4 flex items-center gap-3" aria-hidden="true">
                <span className="h-px flex-1 bg-[var(--border-subtle)]" />
                <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                  {isBn ? 'অথবা' : 'OR'}
                </span>
                <span className="h-px flex-1 bg-[var(--border-subtle)]" />
              </div>

              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
                  <button
                    type="button"
                    disabled={submitting}
                    aria-busy={activeAction === 'google'}
                    onClick={handleGoogleAuth}
                    aria-label={t('auth.continueWithGoogle')}
                    className={`min-h-[var(--btn-h-md)] w-full liquid-blue-btn px-2 sm:px-3 py-2 flex items-center justify-center gap-1.5 sm:gap-2 text-[12.5px] sm:text-[length:var(--btn-text-md)] font-[number:var(--btn-weight)] tracking-[-0.005em] leading-[1.2] disabled:opacity-60 ${
                      activeAction === 'google' ? 'btn-loading-active' : ''
                    }`}
                  >
                    <ActionLoadingContent
                      loading={activeAction === 'google'}
                      loadingText={t('auth.connectingGoogleBtn')}
                      spinnerClassName="w-3.5 h-3.5 sm:w-4 sm:h-4"
                    >
                      <span className="h-[18px] w-[18px] sm:h-5 sm:w-5 rounded-full bg-white flex items-center justify-center shrink-0">
                        <svg className="w-3 h-3 sm:w-3.5 sm:h-3.5" viewBox="0 0 24 24" aria-hidden="true">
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
                      </span>
                      <span className="truncate whitespace-nowrap">{t('auth.googleShortBtn')}</span>
                    </ActionLoadingContent>
                  </button>

                  <button
                    type="button"
                    disabled={submitting}
                    aria-busy={activeAction === 'demo'}
                    onClick={handleQuickDemoWorker}
                    className={`min-h-[var(--btn-h-md)] w-full liquid-orange-btn px-2 sm:px-3 py-2 flex items-center justify-center gap-1.5 text-[12.5px] sm:text-[length:var(--btn-text-md)] font-[number:var(--btn-weight)] tracking-[-0.005em] leading-[1.2] disabled:opacity-60 ${
                      activeAction === 'demo' ? 'btn-loading-active' : ''
                    }`}
                  >
                    <ActionLoadingContent
                      loading={activeAction === 'demo'}
                      loadingText={t('auth.openingDemoBtn')}
                      spinnerClassName="w-3.5 h-3.5 sm:w-4 sm:h-4"
                    >
                      <UserCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 stroke-[2.2]" aria-hidden="true" />
                      <span className="truncate whitespace-nowrap">{t('auth.demoWorkerBtn')}</span>
                    </ActionLoadingContent>
                  </button>
                </div>

                <PWAInstallButton />
              </div>
            </>
          )}

          {!isSupabaseReady && (
            <p className="mt-4 text-xs text-[var(--text-muted)] text-center leading-relaxed">
              {t('auth.localModeNotice')}
            </p>
          )}

          <div className="mt-5 pt-4 border-t border-[var(--border-subtle)] text-center space-y-1.5">
            {customFooterText && (
              <p className="text-[11px] font-medium text-[var(--text-muted)]">{customFooterText}</p>
            )}
            <Link
              to="/privacy-policy"
              className="text-xs font-bold text-[var(--text-muted)] hover:text-accent-neon underline underline-offset-4"
            >
              {t('profile.privacyPolicyLink')}
            </Link>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
