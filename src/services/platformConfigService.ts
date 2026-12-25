import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { AdPlacement } from '../types/rmg';
import {
  type NormalizedAdsConfig,
  normalizeAdsConfig,
} from '../utils/adDeliveryHelpers';

export type PublicAdsConfig = NormalizedAdsConfig;

export interface PublicMaintenanceConfig {
  enabled: boolean;
  message_en: string;
  message_bn: string;
  start_at: string;
  end_at: string;
}

export interface PublicRegistrationConfig {
  signup_enabled: boolean;
  require_email_verification: boolean;
  restriction_mode: string;
  notice_en: string;
  notice_bn: string;
}

export interface PublicBrandingConfig {
  brand_text: string;
  logo_url: string;
  icon_url: string;
  favicon_url: string;
  primary_color: string;
  admin_accent_color: string;
  login_announcement_en: string;
  login_announcement_bn: string;
  footer_text: string;
}

export interface PublicPlatformConfig {
  ads_config: PublicAdsConfig | null;
  maintenance: PublicMaintenanceConfig | null;
  registration: PublicRegistrationConfig | null;
  branding: PublicBrandingConfig | null;
}

const CACHE_TTL_MS = 60_000;

let cachedConfig: PublicPlatformConfig | null = null;
let cachedAt = 0;
let inflightPromise: Promise<PublicPlatformConfig | null> | null = null;

let cachedLiveAds: AdPlacement[] | null = null;
let cachedLiveAdsAt = 0;
let inflightLiveAds: Promise<AdPlacement[] | null> | null = null;

/**
 * Fetches public platform settings (is_public = true) from public.app_settings.
 * Strictly fail-open: returns null when Supabase is unconfigured, offline, or
 * Migration 018 has not been applied so the worker app keeps working seamlessly.
 */
export async function fetchPublicPlatformConfig(forceRefresh = false): Promise<PublicPlatformConfig | null> {
  if (!isSupabaseConfigured || !supabase) return null;

  const now = Date.now();
  if (!forceRefresh && cachedConfig && now - cachedAt < CACHE_TTL_MS) {
    return cachedConfig;
  }

  if (inflightPromise && !forceRefresh) {
    return inflightPromise;
  }

  inflightPromise = (async () => {
    try {
      const { data, error } = await supabase
        .from('app_settings')
        .select('setting_key, value')
        .eq('is_public', true)
        .in('setting_key', ['ads_config', 'maintenance', 'registration', 'branding']);

      if (error || !Array.isArray(data)) {
        return null;
      }

      const result: PublicPlatformConfig = {
        ads_config: null,
        maintenance: null,
        registration: null,
        branding: null,
      };

      for (const row of data) {
        const val = row.value as Record<string, unknown> | null;
        if (!val || typeof val !== 'object') continue;
        if (row.setting_key === 'ads_config') {
          result.ads_config = normalizeAdsConfig(val);
        } else if (row.setting_key === 'maintenance') {
          result.maintenance = {
            enabled: Boolean(val.enabled),
            message_en: String(val.message_en ?? ''),
            message_bn: String(val.message_bn ?? ''),
            start_at: String(val.start_at ?? ''),
            end_at: String(val.end_at ?? ''),
          };
        } else if (row.setting_key === 'registration') {
          result.registration = {
            signup_enabled: val.signup_enabled !== false,
            require_email_verification: val.require_email_verification !== false,
            restriction_mode: String(val.restriction_mode ?? 'open'),
            notice_en: String(val.notice_en ?? ''),
            notice_bn: String(val.notice_bn ?? ''),
          };
        } else if (row.setting_key === 'branding') {
          result.branding = {
            brand_text: String(val.brand_text ?? ''),
            logo_url: String(val.logo_url ?? ''),
            icon_url: String(val.icon_url ?? ''),
            favicon_url: String(val.favicon_url ?? ''),
            primary_color: String(val.primary_color ?? ''),
            admin_accent_color: String(val.admin_accent_color ?? ''),
            login_announcement_en: String(val.login_announcement_en ?? ''),
            login_announcement_bn: String(val.login_announcement_bn ?? ''),
            footer_text: String(val.footer_text ?? ''),
          };
        }
      }

      cachedConfig = result;
      cachedAt = Date.now();
      return result;
    } catch {
      return null;
    } finally {
      inflightPromise = null;
    }
  })();

  return inflightPromise;
}

export function clearPublicPlatformConfigCache(): void {
  cachedConfig = null;
  cachedAt = 0;
}

export async function fetchLiveActiveAds(forceRefresh = false): Promise<AdPlacement[] | null> {
  if (!isSupabaseConfigured || !supabase) return null;

  const now = Date.now();
  if (!forceRefresh && cachedLiveAds !== null && now - cachedLiveAdsAt < CACHE_TTL_MS) {
    return cachedLiveAds;
  }

  if (inflightLiveAds && !forceRefresh) {
    return inflightLiveAds;
  }

  inflightLiveAds = (async () => {
    try {
      const { data, error } = await supabase
        .from('ads')
        .select('id, title, description, image_url, target_url, placement, is_active, created_at')
        .eq('is_active', true)
        .order('created_at', { ascending: false });

      if (error || !Array.isArray(data)) {
        return null;
      }

      const rows = data as AdPlacement[];
      cachedLiveAds = rows;
      cachedLiveAdsAt = Date.now();
      return rows;
    } catch {
      return null;
    } finally {
      inflightLiveAds = null;
    }
  })();

  return inflightLiveAds;
}

export function clearLiveAdsCache(): void {
  cachedLiveAds = null;
  cachedLiveAdsAt = 0;
}
