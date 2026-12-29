import React from 'react';
import { Link } from 'react-router-dom';
import { Headphones, Home, PauseCircle, RefreshCw, Wrench } from 'lucide-react';
import type { PublicMaintenanceConfig } from '../services/platformConfigService';
import { formatDateLocalized } from '../utils/dateHelpers';

export const MaintenanceScreen: React.FC<{
  config: PublicMaintenanceConfig;
  language: 'bn' | 'en';
  onRetry: () => void;
}> = ({ config, language, onRetry }) => {
  const isBn = language === 'bn';
  const message =
    (isBn ? config.message_bn : config.message_en) ||
    config.message_bn ||
    config.message_en ||
    (isBn
      ? 'সিস্টেমের রক্ষণাবেক্ষণ চলছে। কিছুক্ষণ পর আবার চেষ্টা করুন।'
      : 'Scheduled maintenance is in progress. Please check back shortly.');

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md rounded-card glossy-card p-6 sm:p-8 text-center space-y-4">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-chip bg-[#090D0A] text-[#B8FF35]">
          <Wrench className="h-7 w-7" aria-hidden="true" />
        </div>

        <div className="space-y-1.5">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            {isBn ? 'রক্ষণাবেক্ষণ চলছে' : 'Under Maintenance'}
          </h1>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{message}</p>
        </div>

        {config.end_at && Number.isFinite(Date.parse(config.end_at)) && (
          <p className="rounded-control glossy-subcard px-3 py-2 text-xs font-semibold text-[var(--text-muted)] tabular-nums">
            {isBn ? 'সম্ভাব্য শেষ সময়: ' : 'Expected back by: '}
            {formatDateLocalized(config.end_at.slice(0, 10), language)}
          </p>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={onRetry}
            className="btn-md liquid-neon-btn px-4 inline-flex items-center justify-center gap-2"
          >
            <RefreshCw className="h-4 w-4" />
            <span>{isBn ? 'আবার চেষ্টা করুন' : 'Check Again'}</span>
          </button>
          <Link
            to="/support"
            className="btn-md rounded-control glossy-subcard px-4 text-[var(--text-primary)] inline-flex items-center justify-center gap-2"
          >
            <Headphones className="h-4 w-4 text-accent-neon" />
            <span>{isBn ? 'সাপোর্ট' : 'Support'}</span>
          </Link>
        </div>
      </div>
    </div>
  );
};

export const FeaturePausedCard: React.FC<{
  language: 'bn' | 'en';
}> = ({ language }) => {
  const isBn = language === 'bn';
  return (
    <div className="rounded-card glossy-card p-6 sm:p-8 text-center space-y-4 my-4">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-chip bg-[#FF8A24] text-[#090D0A]">
        <PauseCircle className="h-6 w-6" aria-hidden="true" />
      </div>
      <div className="space-y-1.5">
        <h2 className="text-lg font-bold text-[var(--text-primary)]">
          {isBn ? 'এই ফিচারটি সাময়িকভাবে বন্ধ আছে' : 'Temporarily Unavailable'}
        </h2>
        <p className="text-xs sm:text-sm text-[var(--text-muted)] max-w-sm mx-auto leading-relaxed">
          {isBn
            ? 'অ্যাডমিন টিম আপডেট বা রক্ষণাবেক্ষণের জন্য এই সেকশনটি সাময়িকভাবে বন্ধ রেখেছে। আপনার সব ডেটা নিরাপদ আছে।'
            : 'This section has been temporarily paused by the administrator. Your records remain completely safe.'}
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2.5">
        <Link to="/" className="btn-sm liquid-neon-btn px-4 inline-flex items-center gap-1.5">
          <Home className="h-3.5 w-3.5" />
          <span>{isBn ? 'হোমে ফিরুন' : 'Back Home'}</span>
        </Link>
        <Link
          to="/support"
          className="btn-sm rounded-control glossy-subcard px-4 text-[var(--text-primary)] inline-flex items-center gap-1.5"
        >
          <Headphones className="h-3.5 w-3.5 text-accent-neon" />
          <span>{isBn ? 'সাপোর্ট' : 'Support'}</span>
        </Link>
      </div>
    </div>
  );
};
