import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext';
import type { AdPlacementSlot } from '../types/rmg';
import { normalizeAdPlacement } from '../utils/adminAnalytics';

interface NativeAdBannerProps {
  placement?: AdPlacementSlot;
}

export const NativeAdBanner: React.FC<NativeAdBannerProps> = ({ placement = 'dashboard' }) => {
  const { t } = useTranslation();
  const { ads } = useApp();
  const [imgFailed, setImgFailed] = useState(false);

  const activeAd = ads.find(
    (a) => a.is_active && normalizeAdPlacement(a.placement) === placement
  );

  useEffect(() => {
    setImgFailed(false);
  }, [activeAd?.id, activeAd?.image_url]);

  if (!activeAd) {
    return null;
  }

  const targetUrl = activeAd.target_url || '/info';
  const isInternal = targetUrl.startsWith('/');
  const showImage = Boolean(activeAd.image_url) && !imgFailed;
  const headline = activeAd.title?.trim() || t('dashboard.adFallbackTitle');
  const subtitle = activeAd.description?.trim() || t('dashboard.adFallbackDesc');

  const content = (
    <div className="rounded-3xl border border-slate-100 bg-white p-4 shadow-[0_8px_30px_rgb(0,0,0,0.04)] hover:border-slate-200 transition-colors">
      <div className="flex items-center justify-between mb-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          {t('dashboard.sponsored')}
        </span>
        <ArrowUpRight className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
      </div>

      {showImage ? (
        <div className="space-y-2.5">
          <img
            src={activeAd.image_url}
            alt={headline}
            onError={() => setImgFailed(true)}
            className="w-full h-28 object-cover rounded-2xl bg-slate-100"
          />
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#1E293B] truncate">{headline}</p>
              {activeAd.description && (
                <p className="text-xs text-slate-500 truncate">{subtitle}</p>
              )}
            </div>
            <span className="text-xs font-semibold text-[#008f3b] shrink-0">
              {t('dashboard.adFallbackCta')}
            </span>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-3.5">
          <span className="h-11 w-11 rounded-2xl bg-gradient-to-br from-emerald-50 to-green-100 text-[#008f3b] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-[#1E293B] truncate">{headline}</p>
            <p className="mt-0.5 text-xs text-slate-500 line-clamp-2 leading-relaxed">
              {subtitle}
            </p>
          </div>
          <span className="text-xs font-semibold text-[#008f3b] shrink-0">
            {t('dashboard.adFallbackCta')}
          </span>
        </div>
      )}
    </div>
  );

  if (isInternal) {
    return (
      <Link to={targetUrl} className="block active:scale-[0.99] transition-transform">
        {content}
      </Link>
    );
  }

  return (
    <a
      href={targetUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="block active:scale-[0.99] transition-transform"
    >
      {content}
    </a>
  );
};
