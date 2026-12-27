import React, { useEffect, useState } from 'react';
import { Download, RefreshCw, ShieldAlert, X } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { APP_VERSION } from '../config/appVersion';
import { sanitizeAdminSafeUrl } from '../services/adminAuthHelpers';
import { fetchPublicPlatformConfig } from '../services/platformConfigService';
import type { AppVersionPolicy } from '../types/admin';
import { evaluateAppVersionPolicy } from '../utils/adminOperationsHelpers';

const DISMISS_KEY_PREFIX = 'bh_version_banner_dismissed:';

export const AppVersionGate: React.FC = () => {
  const { i18n } = useTranslation();
  const isBn = i18n.language === 'bn';
  const location = useLocation();

  const [policy, setPolicy] = useState<AppVersionPolicy | null>(null);
  const [dismissedVersion, setDismissedVersion] = useState<string>('');

  useEffect(() => {
    let active = true;
    void fetchPublicPlatformConfig().then((cfg) => {
      if (!active || !cfg?.app_version_policy) return;
      setPolicy(cfg.app_version_policy);
      try {
        const stored = sessionStorage.getItem(`${DISMISS_KEY_PREFIX}${cfg.app_version_policy.latest_version}`);
        if (stored === '1') {
          setDismissedVersion(cfg.app_version_policy.latest_version);
        }
      } catch {
        // Ignore storage restrictions.
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const gateState = evaluateAppVersionPolicy({
    currentVersion: APP_VERSION,
    policy,
    pathname: location.pathname,
  });

  if (gateState === 'ok' || !policy) return null;

  const safeUpdateUrl = sanitizeAdminSafeUrl(policy.update_url, false);
  const message = isBn ? policy.message_bn || policy.message_en : policy.message_en || policy.message_bn;

  const handleUpdateAction = () => {
    if (safeUpdateUrl) {
      window.location.assign(safeUpdateUrl);
      return;
    }
    window.location.reload();
  };

  if (gateState === 'force_update') {
    return (
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="bh-force-update-title"
        className="fixed inset-0 z-[120] flex items-center justify-center bg-[#0B0D0E]/96 px-5 py-8 text-white backdrop-blur-sm"
      >
        <div className="w-full max-w-sm rounded-card border border-[#263329] bg-[#111512] p-6 shadow-2xl space-y-5">
          <div className="flex items-start gap-3">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-[#39FF14]/12 text-[#39FF14]"
              aria-hidden="true"
            >
              <ShieldAlert className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 id="bh-force-update-title" className="text-base font-bold text-white leading-snug">
                {isBn ? 'অ্যাপ আপডেট আবশ্যক' : 'Update Required'}
              </h2>
              <p className="mt-1 text-xs text-white/70 tabular-nums">
                {isBn
                  ? `বর্তমান ভার্সন: v${APP_VERSION} · প্রয়োজনীয়: v${policy.min_supported_version}+`
                  : `Current: v${APP_VERSION} · Required: v${policy.min_supported_version}+`}
              </p>
            </div>
          </div>

          <p className="text-[13px] text-white/85 leading-relaxed">{message}</p>

          <button
            type="button"
            onClick={handleUpdateAction}
            className="w-full inline-flex items-center justify-center gap-2 rounded-control bg-[#39FF14] px-4 py-2.5 text-sm font-bold text-[#0B0D0E] hover:bg-[#52FF30] active:scale-[0.98] transition-colors"
          >
            {safeUpdateUrl ? <Download className="h-4 w-4" aria-hidden="true" /> : <RefreshCw className="h-4 w-4" aria-hidden="true" />}
            <span>{isBn ? 'এখনই আপডেট করুন' : 'Update Now'}</span>
          </button>
        </div>
      </div>
    );
  }

  if (dismissedVersion === policy.latest_version) return null;

  const handleDismiss = () => {
    setDismissedVersion(policy.latest_version);
    try {
      sessionStorage.setItem(`${DISMISS_KEY_PREFIX}${policy.latest_version}`, '1');
    } catch {
      // Ignore storage restrictions.
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-[58] w-[calc(100%-1.5rem)] max-w-md rounded-card border border-[#263329] bg-[#090D0A]/96 px-4 py-3 text-white shadow-lg backdrop-blur-md"
    >
      <div className="flex items-start gap-3">
        <span
          className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-[#39FF14]/15 text-[#39FF14]"
          aria-hidden="true"
        >
          <Download className="h-4 w-4" />
        </span>

        <div className="min-w-0 flex-1">
          <p className="text-xs sm:text-[13px] font-bold leading-snug">
            {isBn
              ? `নতুন ভার্সন v${policy.latest_version} উপলব্ধ`
              : `Version v${policy.latest_version} Available`}
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-white/75 leading-relaxed">
            {message}
          </p>

          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleUpdateAction}
              className="btn-sm inline-flex items-center gap-1.5 rounded-control bg-[#39FF14] px-3.5 text-[#0B0D0E] hover:bg-[#52FF30] active:scale-[0.98] transition-colors"
            >
              {safeUpdateUrl ? <Download className="h-3.5 w-3.5" aria-hidden="true" /> : <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
              <span>{isBn ? 'আপডেট করুন' : 'Update'}</span>
            </button>

            <button
              type="button"
              onClick={handleDismiss}
              className="btn-sm rounded-control border border-white/15 bg-white/5 px-3 text-white/85 hover:bg-white/10 active:scale-[0.98] transition-colors"
            >
              {isBn ? 'পরে' : 'Later'}
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={handleDismiss}
          aria-label={isBn ? 'বন্ধ করুন' : 'Dismiss'}
          className="flex h-8 w-8 -mr-1 -mt-1 shrink-0 items-center justify-center rounded-control text-white/60 hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};
