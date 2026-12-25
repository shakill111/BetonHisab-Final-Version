import type { AdPlacement, AdPlacementSlot } from '../types/rmg';

export type AdDeviceType = 'mobile' | 'tablet' | 'desktop';
export type AdRotationMode = 'priority' | 'round_robin' | 'random';
export type AdScheduleStatus = 'live' | 'scheduled' | 'expired' | 'paused';

export const ALL_AD_DEVICES: AdDeviceType[] = ['mobile', 'tablet', 'desktop'];
export const ALL_AD_SLOTS: AdPlacementSlot[] = ['dashboard', 'history', 'payslip'];
export const ALL_ROTATION_MODES: AdRotationMode[] = ['priority', 'round_robin', 'random'];

export interface AdPlacementMeta {
  title_bn?: string;
  description_bn?: string;
  cta_label_en?: string;
  cta_label_bn?: string;
  badge_label_en?: string;
  badge_label_bn?: string;
  priority?: number;
  start_at?: string;
  end_at?: string;
  devices?: AdDeviceType[];
  accent_color?: string;
}

export interface NormalizedAdsConfig {
  enabled: boolean;
  max_frequency_per_day: number;
  allowed_devices: AdDeviceType[];
  allowed_slots: AdPlacementSlot[];
  rotation_mode: AdRotationMode;
  allow_dismiss: boolean;
  show_in_demo: boolean;
  placement_meta: Record<string, AdPlacementMeta>;
}

const AD_FREQ_STORAGE_KEY = 'bh_ad_freq_v1';
const AD_DISMISS_STORAGE_KEY = 'bh_ad_dismiss_v1';
const AD_ROTATION_STORAGE_KEY = 'bh_ad_rot_v1';

export function normalizeAdPlacementSlot(slot: string | undefined): AdPlacementSlot {
  return slot === 'dashboard' || slot === 'history' || slot === 'payslip' ? slot : 'dashboard';
}

export function normalizeDeviceList(raw: unknown): AdDeviceType[] {
  if (!Array.isArray(raw)) return [...ALL_AD_DEVICES];
  const valid = raw.filter(
    (v): v is AdDeviceType => v === 'mobile' || v === 'tablet' || v === 'desktop'
  );
  return valid.length > 0 ? Array.from(new Set(valid)) : [...ALL_AD_DEVICES];
}

export function normalizeSlotList(raw: unknown): AdPlacementSlot[] {
  if (!Array.isArray(raw)) return [...ALL_AD_SLOTS];
  const valid = raw.filter(
    (v): v is AdPlacementSlot => v === 'dashboard' || v === 'history' || v === 'payslip'
  );
  return valid.length > 0 ? Array.from(new Set(valid)) : [...ALL_AD_SLOTS];
}

export function normalizeRotationMode(raw: unknown): AdRotationMode {
  return raw === 'round_robin' || raw === 'random' || raw === 'priority' ? raw : 'priority';
}

export function normalizeAdPlacementMeta(raw: unknown): AdPlacementMeta {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;
  const rawPriority = Number(obj.priority);
  const priority = Number.isFinite(rawPriority)
    ? Math.max(1, Math.min(100, Math.round(rawPriority)))
    : 10;
  const accentRaw = typeof obj.accent_color === 'string' ? obj.accent_color.trim() : '';
  const accent_color = /^#[0-9a-fA-F]{6}$/.test(accentRaw) ? accentRaw.toUpperCase() : '';
  const devices = Array.isArray(obj.devices) ? normalizeDeviceList(obj.devices) : [...ALL_AD_DEVICES];

  return {
    title_bn: typeof obj.title_bn === 'string' ? obj.title_bn : '',
    description_bn: typeof obj.description_bn === 'string' ? obj.description_bn : '',
    cta_label_en: typeof obj.cta_label_en === 'string' ? obj.cta_label_en : '',
    cta_label_bn: typeof obj.cta_label_bn === 'string' ? obj.cta_label_bn : '',
    badge_label_en: typeof obj.badge_label_en === 'string' ? obj.badge_label_en : '',
    badge_label_bn: typeof obj.badge_label_bn === 'string' ? obj.badge_label_bn : '',
    priority,
    start_at: typeof obj.start_at === 'string' ? obj.start_at : '',
    end_at: typeof obj.end_at === 'string' ? obj.end_at : '',
    devices,
    accent_color,
  };
}

export function normalizeAdsConfig(raw: Record<string, unknown> | null | undefined): NormalizedAdsConfig {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const rawMax = Number(obj.max_frequency_per_day ?? 3);
  const max_frequency_per_day = Number.isFinite(rawMax)
    ? Math.max(0, Math.min(20, Math.round(rawMax)))
    : 3;

  const rawMetaMap =
    obj.placement_meta && typeof obj.placement_meta === 'object' && !Array.isArray(obj.placement_meta)
      ? (obj.placement_meta as Record<string, unknown>)
      : {};
  const placement_meta: Record<string, AdPlacementMeta> = {};
  for (const [id, entry] of Object.entries(rawMetaMap)) {
    if (id && entry && typeof entry === 'object') {
      placement_meta[id] = normalizeAdPlacementMeta(entry);
    }
  }

  return {
    enabled: Boolean(obj.enabled),
    max_frequency_per_day,
    allowed_devices: normalizeDeviceList(obj.allowed_devices),
    allowed_slots: normalizeSlotList(obj.allowed_slots),
    rotation_mode: normalizeRotationMode(obj.rotation_mode),
    allow_dismiss: Boolean(obj.allow_dismiss),
    show_in_demo: Boolean(obj.show_in_demo),
    placement_meta,
  };
}

export function detectAdDeviceType(widthPx?: number): AdDeviceType {
  const w = typeof widthPx === 'number'
    ? widthPx
    : typeof window !== 'undefined'
      ? window.innerWidth
      : 390;
  if (w < 640) return 'mobile';
  if (w < 1024) return 'tablet';
  return 'desktop';
}

export function parseScheduleTimestamp(raw?: string): number | null {
  const cleaned = (raw ?? '').trim();
  if (!cleaned) return null;
  const ms = Date.parse(cleaned);
  return Number.isFinite(ms) ? ms : null;
}

export function getAdScheduleStatus(
  ad: Pick<AdPlacement, 'is_active'>,
  meta?: AdPlacementMeta,
  nowMs: number = Date.now()
): AdScheduleStatus {
  if (!ad.is_active) return 'paused';
  const startMs = parseScheduleTimestamp(meta?.start_at);
  const endMs = parseScheduleTimestamp(meta?.end_at);
  if (startMs !== null && nowMs < startMs) return 'scheduled';
  if (endMs !== null && nowMs > endMs) return 'expired';
  return 'live';
}

export function getLocalDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getEligibleAdsForSlot(params: {
  ads: AdPlacement[];
  policy: NormalizedAdsConfig;
  placement: AdPlacementSlot;
  device: AdDeviceType;
  isDemoAccount: boolean;
  nowMs?: number;
  dismissedIds?: Set<string>;
}): AdPlacement[] {
  const {
    ads,
    policy,
    placement,
    device,
    isDemoAccount,
    nowMs = Date.now(),
    dismissedIds,
  } = params;

  if (!policy.enabled) return [];
  if (isDemoAccount && !policy.show_in_demo) return [];
  if (policy.max_frequency_per_day <= 0) return [];
  if (!policy.allowed_slots.includes(placement)) return [];
  if (!policy.allowed_devices.includes(device)) return [];

  return ads
    .filter((ad) => {
      if (normalizeAdPlacementSlot(ad.placement) !== placement) return false;
      const meta = policy.placement_meta[ad.id];
      if (getAdScheduleStatus(ad, meta, nowMs) !== 'live') return false;
      const adDevices = meta?.devices?.length ? meta.devices : ALL_AD_DEVICES;
      if (!adDevices.includes(device)) return false;
      if (dismissedIds?.has(ad.id)) return false;
      return true;
    })
    .sort((a, b) => {
      const pa = policy.placement_meta[a.id]?.priority ?? 10;
      const pb = policy.placement_meta[b.id]?.priority ?? 10;
      if (pb !== pa) return pb - pa;
      return (a.title ?? '').localeCompare(b.title ?? '');
    });
}

export function selectAdFromEligible(params: {
  eligible: AdPlacement[];
  rotationMode: AdRotationMode;
  rotationSeed?: number;
}): AdPlacement | null {
  const { eligible, rotationMode, rotationSeed = 0 } = params;
  if (eligible.length === 0) return null;
  if (eligible.length === 1 || rotationMode === 'priority') return eligible[0];
  if (rotationMode === 'round_robin') {
    const idx = Math.abs(Math.floor(rotationSeed)) % eligible.length;
    return eligible[idx];
  }
  // deterministic fallback if caller supplies a seed in tests, else true random
  const idx = rotationSeed > 0 && rotationSeed < 1
    ? Math.floor(rotationSeed * eligible.length)
    : Math.floor(Math.random() * eligible.length);
  return eligible[Math.min(eligible.length - 1, Math.max(0, idx))];
}

export function readDailyImpressionCount(slot: AdPlacementSlot, todayKey = getLocalDateKey()): number {
  try {
    const raw = window.localStorage.getItem(AD_FREQ_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as { date?: string; counts?: Record<string, number> };
    if (parsed.date !== todayKey) return 0;
    return Math.max(0, Number(parsed.counts?.[slot] ?? 0) || 0);
  } catch {
    return 0;
  }
}

export function incrementDailyImpressionCount(slot: AdPlacementSlot, todayKey = getLocalDateKey()): number {
  try {
    const raw = window.localStorage.getItem(AD_FREQ_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as { date?: string; counts?: Record<string, number> }) : null;
    const counts: Record<string, number> = parsed?.date === todayKey && parsed.counts ? { ...parsed.counts } : {};
    const next = Math.max(0, Number(counts[slot] ?? 0) || 0) + 1;
    counts[slot] = next;
    window.localStorage.setItem(AD_FREQ_STORAGE_KEY, JSON.stringify({ date: todayKey, counts }));
    return next;
  } catch {
    return 0;
  }
}

export function readDismissedAdIds(todayKey = getLocalDateKey()): Set<string> {
  try {
    const raw = window.localStorage.getItem(AD_DISMISS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as { date?: string; ids?: string[] };
    if (parsed.date !== todayKey || !Array.isArray(parsed.ids)) return new Set();
    return new Set(parsed.ids.map(String));
  } catch {
    return new Set();
  }
}

export function dismissAdForToday(adId: string, todayKey = getLocalDateKey()): void {
  try {
    const current = readDismissedAdIds(todayKey);
    current.add(adId);
    window.localStorage.setItem(
      AD_DISMISS_STORAGE_KEY,
      JSON.stringify({ date: todayKey, ids: Array.from(current) })
    );
  } catch {
    // ignore storage failures
  }
}

export function nextRotationIndex(slot: AdPlacementSlot): number {
  try {
    const raw = window.localStorage.getItem(AD_ROTATION_STORAGE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    const cur = Number(map[slot] ?? 0) || 0;
    map[slot] = (cur + 1) % 10000;
    window.localStorage.setItem(AD_ROTATION_STORAGE_KEY, JSON.stringify(map));
    return cur;
  } catch {
    return 0;
  }
}

export function resetLocalAdDeliveryState(): void {
  try {
    window.localStorage.removeItem(AD_FREQ_STORAGE_KEY);
    window.localStorage.removeItem(AD_DISMISS_STORAGE_KEY);
    window.localStorage.removeItem(AD_ROTATION_STORAGE_KEY);
  } catch {
    // ignore storage failures
  }
}
