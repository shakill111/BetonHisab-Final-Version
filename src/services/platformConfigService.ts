import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { APP_VERSION } from '../config/appVersion';
import type { AppVersionPolicy } from '../types/admin';
import type { AdPlacement } from '../types/rmg';
import {
  type NormalizedAdsConfig,
  normalizeAdsConfig,
} from '../utils/adDeliveryHelpers';
import { normalizeAppVersionPolicy } from '../utils/adminOperationsHelpers';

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
  app_version_policy: AppVersionPolicy | null;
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
        .in('setting_key', [
          'ads_config',
          'maintenance',
          'registration',
          'branding',
          'app_version_policy',
        ]);

      if (error || !Array.isArray(data)) {
        return null;
      }

      const result: PublicPlatformConfig = {
        ads_config: null,
        maintenance: null,
        registration: null,
        branding: null,
        app_version_policy: null,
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
        } else if (row.setting_key === 'app_version_policy') {
          result.app_version_policy = normalizeAppVersionPolicy(val);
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

// -----------------------------------------------------------------------------
// Published Content CMS (Policies, Terms, FAQs, Guides, Help, Notices)
// -----------------------------------------------------------------------------
let cachedContent: import('../types/admin').ContentItem[] | null = null;
let cachedContentAt = 0;
let inflightContent: Promise<import('../types/admin').ContentItem[]> | null = null;

export async function fetchPublishedContentItems(
  types?: import('../types/admin').ContentItemType[],
  forceRefresh = false
): Promise<import('../types/admin').ContentItem[]> {
  if (!isSupabaseConfigured || !supabase) return [];

  const now = Date.now();
  let items: import('../types/admin').ContentItem[] = [];

  if (!forceRefresh && cachedContent !== null && now - cachedContentAt < CACHE_TTL_MS) {
    items = cachedContent;
  } else if (inflightContent && !forceRefresh) {
    items = await inflightContent;
  } else {
    inflightContent = (async () => {
      try {
        const { data, error } = await supabase
          .from('content_items')
          .select(
            'id, slug, content_type, title_en, title_bn, body_en, body_bn, status, version, updated_by, published_at, created_at, updated_at'
          )
          .eq('status', 'published')
          .order('published_at', { ascending: false, nullsFirst: false })
          .order('updated_at', { ascending: false });

        if (error || !Array.isArray(data)) return [];
        const rows = data as import('../types/admin').ContentItem[];
        cachedContent = rows;
        cachedContentAt = Date.now();
        return rows;
      } catch {
        return [];
      } finally {
        inflightContent = null;
      }
    })();
    items = await inflightContent;
  }

  if (!types || types.length === 0) return items;
  const allowSet = new Set(types);
  return items.filter((item) => allowSet.has(item.content_type));
}

export function clearPublishedContentCache(): void {
  cachedContent = null;
  cachedContentAt = 0;
}

// -----------------------------------------------------------------------------
// Official Platform Holidays (Read-only public reference managed by Admin)
// -----------------------------------------------------------------------------
let cachedHolidays: import('../types/admin').PlatformHoliday[] | null = null;
let cachedHolidaysAt = 0;

export async function fetchPublishedPlatformHolidays(
  forceRefresh = false
): Promise<import('../types/admin').PlatformHoliday[]> {
  if (!isSupabaseConfigured || !supabase) return [];

  const now = Date.now();
  if (!forceRefresh && cachedHolidays !== null && now - cachedHolidaysAt < CACHE_TTL_MS) {
    return cachedHolidays;
  }

  try {
    const { data, error } = await supabase
      .from('platform_holidays')
      .select(
        'id, holiday_date, name_en, name_bn, holiday_type, is_paid, effective_year, source_ref, is_active, created_at, updated_at'
      )
      .eq('is_active', true)
      .order('holiday_date', { ascending: true });

    if (error || !Array.isArray(data)) return [];
    const rows = data as import('../types/admin').PlatformHoliday[];
    cachedHolidays = rows;
    cachedHolidaysAt = Date.now();
    return rows;
  } catch {
    return [];
  }
}

// -----------------------------------------------------------------------------
// Runtime Feature Flags (public.app_feature_flags — strictly fail-open)
// -----------------------------------------------------------------------------
let cachedFlags: Record<string, boolean> | null = null;
let cachedFlagsAt = 0;
let inflightFlags: Promise<Record<string, boolean> | null> | null = null;

export async function fetchFeatureFlags(
  forceRefresh = false
): Promise<Record<string, boolean> | null> {
  if (!isSupabaseConfigured || !supabase) return null;

  const now = Date.now();
  if (!forceRefresh && cachedFlags !== null && now - cachedFlagsAt < CACHE_TTL_MS) {
    return cachedFlags;
  }

  if (inflightFlags && !forceRefresh) {
    return inflightFlags;
  }

  inflightFlags = (async () => {
    try {
      const { data, error } = await supabase
        .from('app_feature_flags')
        .select('feature_key, is_enabled');

      if (error || !Array.isArray(data)) return null;
      const map: Record<string, boolean> = {};
      for (const row of data) {
        if (row && typeof row.feature_key === 'string') {
          map[row.feature_key] = Boolean(row.is_enabled);
        }
      }
      cachedFlags = map;
      cachedFlagsAt = Date.now();
      return map;
    } catch {
      return null;
    } finally {
      inflightFlags = null;
    }
  })();

  return inflightFlags;
}

// -----------------------------------------------------------------------------
// Sanitized Client Error Logger (public.system_error_logs — fail-silent)
// -----------------------------------------------------------------------------
export async function logSanitizedClientError(params: {
  level?: 'warn' | 'error' | 'fatal';
  source: string;
  message: string;
  route?: string;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const uid = sessionData?.session?.user?.id;
    // Migration 018 restricts INSERT on system_error_logs to authenticated role
    if (!uid) return;

    const { sanitizeClientErrorMessage, sanitizeRoutePath } = await import(
      '../utils/supportHelpers'
    );

    const route = sanitizeRoutePath(
      params.route ?? (typeof window !== 'undefined' ? window.location.pathname : '/')
    );

    await supabase.from('system_error_logs').insert({
      user_id: uid,
      level: params.level ?? 'error',
      source: params.source.slice(0, 60),
      message: sanitizeClientErrorMessage(params.message),
      route,
      app_version: APP_VERSION,
    });
  } catch {
    // Strictly fail-silent so error reporting never disrupts the user
  }
}

// -----------------------------------------------------------------------------
// Real Ad Analytics Event Recorder (impression / click — fail-silent)
// -----------------------------------------------------------------------------
const SESSION_IMP_KEY_PREFIX = 'bh_ad_imp_sent_';

export async function recordAdEvent(params: {
  adId: string;
  eventType: 'impression' | 'click';
  placement: 'dashboard' | 'history' | 'payslip';
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase || !params.adId) return;
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const uid = sessionData?.session?.user?.id;
    if (!uid) return;

    if (params.eventType === 'impression' && typeof window !== 'undefined') {
      const dedupeKey = `${SESSION_IMP_KEY_PREFIX}${params.placement}_${params.adId}`;
      if (window.sessionStorage.getItem(dedupeKey)) return;
      window.sessionStorage.setItem(dedupeKey, '1');
    }

    await supabase.rpc('record_ad_event', {
      p_ad_id: params.adId,
      p_event_type: params.eventType,
      p_placement: params.placement,
    });
  } catch {
    // Strictly fail-silent when Migration 022 is not yet applied or offline
  }
}

