import type { AppSettingKey } from '../types/admin';

/**
 * Exact factory defaults matching Migration 018 and BetonHisab's original
 * signature design system (#B8FF35 neon-lime worker accent, #FF303B admin accent).
 * Used for "Reset to Default" and baseline comparisons inside Admin History.
 */
export const FACTORY_SETTING_DEFAULTS: Record<AppSettingKey, Record<string, unknown>> = {
  general: {
    app_name: 'BetonHisab',
    description: 'Bangladesh RMG Wage & Duty Companion',
    support_email: 'support@betonhisab.bd',
    contact_phone: '',
    default_language: 'bn',
    default_currency: 'BDT',
    timezone: 'Asia/Dhaka',
    date_format: 'DD/MM/YYYY',
    number_format: 'en-US',
    app_status: 'operational',
  },
  branding: {
    brand_text: 'BetonHisab',
    logo_url: '',
    icon_url: '',
    favicon_url: '',
    primary_color: '#B8FF35',
    admin_accent_color: '#FF303B',
    login_announcement_en: '',
    login_announcement_bn: '',
    footer_text: 'BetonHisab · RMG Worker Companion',
  },
  registration: {
    signup_enabled: true,
    require_email_verification: true,
    restriction_mode: 'open',
    notice_en: '',
    notice_bn: '',
  },
  maintenance: {
    enabled: false,
    message_en: 'Scheduled maintenance in progress. Please check back shortly.',
    message_bn: 'সিস্টেমের রক্ষণাবেক্ষণ চলছে। কিছুক্ষণ পর আবার চেষ্টা করুন।',
    start_at: '',
    end_at: '',
  },
  attendance_defaults: {
    weekly_off_day: 5,
    normal_daily_hours: 8,
    default_break_minutes: 60,
    allow_friday_duty: true,
    allow_holiday_duty: true,
    default_duty_types: ['normal', 'general_duty', 'holiday_duty'],
  },
  overtime_defaults: {
    statutory_divisor: 208,
    ot_multiplier: 2,
    max_daily_ot_hours: 2,
    default_snack_bill: 40,
    default_night_bill: 100,
    enforce_historical_snapshots: true,
  },
  leave_defaults: {
    default_casual_days: 10,
    default_sick_days: 14,
    default_festival_holidays: 13,
    default_maternity_days: 112,
    earned_leave_divisor: 14,
    earned_leave_max_cap: 40,
    leave_year_type: 'calendar',
  },
  ads_config: {
    enabled: false,
    max_frequency_per_day: 3,
    allowed_devices: ['mobile', 'tablet', 'desktop'],
    allowed_slots: ['dashboard', 'history', 'payslip'],
    rotation_mode: 'priority',
    allow_dismiss: false,
    show_in_demo: false,
    placement_meta: {},
  },
  app_version_policy: {
    enabled: false,
    latest_version: '1.0.0',
    min_supported_version: '1.0.0',
    force_update: false,
    message_en:
      'A new version of BetonHisab is available. Please update for the latest fixes and improvements.',
    message_bn:
      'বেতন হিসাবের নতুন ভার্সন এসেছে। সর্বশেষ সুবিধা ও সংশোধনের জন্য আপডেট করুন।',
    update_url: '',
  },
};

export const FACTORY_FEATURE_FLAG_DEFAULTS: Record<string, boolean> = {
  attendance: true,
  overtime: true,
  salary: true,
  payslip: true,
  leaves: true,
  reports: true,
  settlement: true,
  calculator: true,
  info_hub: true,
  notifications: true,
  profile: true,
  demo_mode: true,
};

export interface SnapshotFieldDiff {
  key: string;
  before: unknown;
  after: unknown;
}

const IGNORED_DIFF_KEYS = new Set(['updated_by', 'updated_at', 'created_at', 'created_by']);

function canonicalize(value: unknown): string {
  if (value === undefined) return 'undefined';
  if (value === null) return 'null';
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalize(v)}`).join(',')}}`;
}

export function diffSnapshotFields(
  previous: Record<string, unknown> | null | undefined,
  next: Record<string, unknown> | null | undefined
): SnapshotFieldDiff[] {
  const prevObj = previous && typeof previous === 'object' ? previous : null;
  const nextObj = next && typeof next === 'object' ? next : null;

  if (!prevObj && !nextObj) return [];
  const keys = Array.from(
    new Set([
      ...(prevObj ? Object.keys(prevObj) : []),
      ...(nextObj ? Object.keys(nextObj) : []),
    ])
  ).filter((k) => !IGNORED_DIFF_KEYS.has(k));

  const diffs: SnapshotFieldDiff[] = [];
  for (const key of keys) {
    const before = prevObj ? prevObj[key] : undefined;
    const after = nextObj ? nextObj[key] : undefined;
    if (canonicalize(before) !== canonicalize(after)) {
      diffs.push({ key, before, after });
    }
  }
  return diffs;
}

export function cloneSettingDefaults(key: AppSettingKey): Record<string, unknown> {
  return JSON.parse(JSON.stringify(FACTORY_SETTING_DEFAULTS[key])) as Record<string, unknown>;
}

export function settingsEqualToDefault(
  key: AppSettingKey,
  current: Record<string, unknown> | null | undefined
): boolean {
  if (!current || typeof current !== 'object') return false;
  return diffSnapshotFields(FACTORY_SETTING_DEFAULTS[key], current).length === 0;
}

export function formatHistoryFieldLabel(key: string): string {
  return key
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function isHexColorValue(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim());
}

export function isLikelyImageUrlKey(key: string): boolean {
  return /(logo|icon|favicon|image)_url$/i.test(key);
}
