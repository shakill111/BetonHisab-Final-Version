import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, ShieldCheck, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext';
import {
  fetchLiveActiveAds,
  fetchPublicPlatformConfig,
  recordAdEvent,
  type PublicAdsConfig,
} from '../services/platformConfigService';
import type { AdPlacement, AdPlacementSlot } from '../types/rmg';
import {
  detectAdDeviceType,
  dismissAdForToday,
  getEligibleAdsForSlot,
  incrementDailyImpressionCount,
  nextRotationIndex,
  readDailyImpressionCount,
  readDismissedAdIds,
  selectAdFromEligible,
} from '../utils/adDeliveryHelpers';

function sanitizeSafeUrl(raw: string | undefined, fallback: string, allowRelative = false): string {
  const value = (raw ?? '').trim();
  if (!value) return fallback;
  if (allowRelative && value.startsWith('/') && !value.startsWith('//')) {
    return value;
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
  } catch {
    return fallback;
  }
  return fallback;
}

interface NativeAdBannerProps {
  placement?: AdPlacementSlot;
}

export const NativeAdBanner: React.FC<NativeAdBannerProps> = ({ placement = 'dashboard' }) => {
  const { t, i18n } = useTranslation();
  const isBn = i18n.language === 'bn';
  const { isDemoAccount } = useApp();

  const [imgFailed, setImgFailed] = useState(false);
  const [adsPolicy, setAdsPolicy] = useState<PublicAdsConfig | null>(null);
  const [liveAds, setLiveAds] = useState<AdPlacement[] | null>(null);
  const [device, setDevice] = useState(() => detectAdDeviceType());
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => readDismissedAdIds());
  const [cappedOut, setCappedOut] = useState(false);
  const [rotationSeed] = useState<number>(() => nextRotationIndex(placement));
  const [randomSeed] = useState<number>(() => Math.random());
  const countedAdIdRef = useRef<string | null>(null);

  useEffect(() => {
    const handleResize = () => setDevice(detectAdDeviceType());
    window.addEventListener('resize', handleResize, { passive: true });
    window.addEventListener('orientationchange', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
    };
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.all([fetchPublicPlatformConfig(), fetchLiveActiveAds()]).then(
      ([cfg, activeRows]) => {
        if (!active) return;
        if (cfg?.ads_config) {
          setAdsPolicy(cfg.ads_config);
        } else {
          setAdsPolicy(null);
        }
        setLiveAds(activeRows ?? []);
      }
    );
    return () => {
      active = false;
    };
  }, []);

  const selectedAd = useMemo(() => {
    if (!adsPolicy || !liveAds) return null;
    const eligible = getEligibleAdsForSlot({
      ads: liveAds,
      policy: adsPolicy,
      placement,
      device,
      isDemoAccount,
      dismissedIds,
    });
    return selectAdFromEligible({
      eligible,
      rotationMode: adsPolicy.rotation_mode,
      rotationSeed: adsPolicy.rotation_mode === 'random' ? randomSeed : rotationSeed,
    });
  }, [adsPolicy, liveAds, placement, device, isDemoAccount, dismissedIds, rotationSeed, randomSeed]);

  useEffect(() => {
    setImgFailed(false);
  }, [selectedAd?.id, selectedAd?.image_url]);

  // Enforce daily impression frequency cap once per ad view per mount.
  useEffect(() => {
    if (!adsPolicy || !selectedAd) return;
    if (countedAdIdRef.current === selectedAd.id) return;
    const usedToday = readDailyImpressionCount(placement);
    if (usedToday >= adsPolicy.max_frequency_per_day) {
      setCappedOut(true);
      return;
    }
    countedAdIdRef.current = selectedAd.id;
    incrementDailyImpressionCount(placement);
    setCappedOut(false);
    if (!isDemoAccount) {
      void recordAdEvent({ adId: selectedAd.id, eventType: 'impression', placement });
    }
  }, [adsPolicy, selectedAd, placement, isDemoAccount]);

  // Never flash ads before policy is confirmed enabled.
  if (!adsPolicy || !adsPolicy.enabled || !selectedAd || cappedOut) {
    return null;
  }

  const adMeta = adsPolicy.placement_meta[selectedAd.id];
  const targetUrl = sanitizeSafeUrl(selectedAd.target_url, '/info', true);
  const safeImageUrl = sanitizeSafeUrl(selectedAd.image_url, '', true);
  const isInternal = targetUrl.startsWith('/');
  const showImage = Boolean(safeImageUrl) && !imgFailed;

  const headline =
    (isBn && adMeta?.title_bn?.trim()) ||
    selectedAd.title?.trim() ||
    t('dashboard.adFallbackTitle');
  const subtitle =
    (isBn && adMeta?.description_bn?.trim()) ||
    selectedAd.description?.trim() ||
    t('dashboard.adFallbackDesc');
  const ctaLabel =
    (isBn ? adMeta?.cta_label_bn?.trim() : adMeta?.cta_label_en?.trim()) ||
    adMeta?.cta_label_en?.trim() ||
    adMeta?.cta_label_bn?.trim() ||
    t('dashboard.adFallbackCta');
  const badgeLabel =
    (isBn ? adMeta?.badge_label_bn?.trim() : adMeta?.badge_label_en?.trim()) ||
    adMeta?.badge_label_en?.trim() ||
    adMeta?.badge_label_bn?.trim() ||
    t('dashboard.sponsored');
  const accentColor = adMeta?.accent_color || '#B8FF35';

  const handleDismiss = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dismissAdForToday(selectedAd.id);
    setDismissedIds((prev) => {
      const next = new Set(prev);
      next.add(selectedAd.id);
      return next;
    });
  };

  const content = (
    <div className="rounded-card glossy-card p-4 hover:border-[#75E900]/45 dark:hover:border-[#B8FF35]/40 transition-colors">
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="text-[11px] font-semibold text-[var(--text-muted)]">
          {badgeLabel}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          {adsPolicy.allow_dismiss && (
            <button
              type="button"
              onClick={handleDismiss}
              aria-label={isBn ? 'বিজ্ঞাপন বন্ধ করুন' : 'Dismiss ad'}
              className="rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] transition-colors"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
          <ArrowUpRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
        </div>
      </div>

      {showImage ? (
        <div className="space-y-2.5">
          <img
            src={safeImageUrl}
            alt={headline}
            onError={() => setImgFailed(true)}
            className="w-full h-28 object-cover rounded-card bg-[var(--bg-surface-2)]"
          />
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-bold text-[var(--text-primary)] truncate">{headline}</p>
              {subtitle && (
                <p className="text-xs font-medium text-[var(--text-muted)] truncate">{subtitle}</p>
              )}
            </div>
            <span
              className="text-[13px] font-bold shrink-0"
              style={adMeta?.accent_color ? { color: accentColor } : undefined}
            >
              <span className={adMeta?.accent_color ? '' : 'text-accent-neon'}>{ctaLabel}</span>
            </span>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-3.5">
          <span
            className="h-11 w-11 rounded-card bg-[#090D0A] border flex items-center justify-center shrink-0"
            style={{
              color: accentColor,
              borderColor: `${accentColor}4D`,
            }}
          >
            <ShieldCheck className="w-5 h-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-[var(--text-primary)] truncate">{headline}</p>
            <p className="mt-0.5 text-xs font-medium text-[var(--text-muted)] line-clamp-2 leading-relaxed">
              {subtitle}
            </p>
          </div>
          <span
            className={`text-[13px] font-bold shrink-0 ${adMeta?.accent_color ? '' : 'text-accent-neon'}`}
            style={adMeta?.accent_color ? { color: accentColor } : undefined}
          >
            {ctaLabel}
          </span>
        </div>
      )}
    </div>
  );

  const handleAdClick = () => {
    if (!isDemoAccount) {
      void recordAdEvent({ adId: selectedAd.id, eventType: 'click', placement });
    }
  };

  if (isInternal) {
    return (
      <Link
        to={targetUrl}
        onClick={handleAdClick}
        className="block active:scale-[0.99] transition-transform"
      >
        {content}
      </Link>
    );
  }

  return (
    <a
      href={targetUrl}
      target="_blank"
      rel="noopener noreferrer"
      onClick={handleAdClick}
      className="block active:scale-[0.99] transition-transform"
    >
      {content}
    </a>
  );
};
