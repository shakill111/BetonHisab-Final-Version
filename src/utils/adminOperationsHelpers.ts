import type {
  AdminUserSummary,
  AdAnalyticsRow,
  AdAnalyticsSummary,
  AppVersionPolicy,
  NotificationTargetFilter,
  NotificationTargetScope,
  SupportTicket,
} from '../types/admin';
import { buildCsvDocument } from '../services/adminAuthHelpers';

// ---------------------------------------------------------------------------
// 1. SemVer Comparator & App Version Gate Evaluator
// ---------------------------------------------------------------------------
export function parseSemver(raw: string | null | undefined): [number, number, number] | null {
  const cleaned = (raw ?? '').trim().replace(/^v/i, '');
  const match = cleaned.match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function isValidSemver(raw: string | null | undefined): boolean {
  return parseSemver(raw) !== null;
}

/**
 * Returns -1 when a < b, 0 when equal, 1 when a > b.
 * Returns null if either version string is invalid.
 */
export function compareSemver(a: string, b: string): -1 | 0 | 1 | null {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] < pb[i]) return -1;
    if (pa[i] > pb[i]) return 1;
  }
  return 0;
}

export type AppVersionGateState = 'ok' | 'optional_update' | 'force_update';

export function evaluateAppVersionPolicy(params: {
  currentVersion: string;
  policy: AppVersionPolicy | null | undefined;
  pathname?: string;
}): AppVersionGateState {
  const path = params.pathname ?? '/';
  // Never lock out admins or authentication routes during force-update windows.
  if (path.startsWith('/admin') || path.startsWith('/login') || path.startsWith('/privacy-policy')) {
    return 'ok';
  }
  const policy = params.policy;
  if (!policy || !policy.enabled) return 'ok';

  if (policy.force_update && policy.min_supported_version) {
    const cmpMin = compareSemver(params.currentVersion, policy.min_supported_version);
    if (cmpMin === -1) return 'force_update';
  }

  if (policy.latest_version) {
    const cmpLatest = compareSemver(params.currentVersion, policy.latest_version);
    if (cmpLatest === -1) return 'optional_update';
  }

  return 'ok';
}

export function normalizeAppVersionPolicy(raw: Record<string, unknown> | null | undefined): AppVersionPolicy {
  const obj = raw && typeof raw === 'object' ? raw : {};
  return {
    enabled: Boolean(obj.enabled),
    latest_version: String(obj.latest_version ?? '1.0.0').trim() || '1.0.0',
    min_supported_version: String(obj.min_supported_version ?? '1.0.0').trim() || '1.0.0',
    force_update: Boolean(obj.force_update),
    message_en:
      String(obj.message_en ?? '').trim() ||
      'A new version of BetonHisab is available. Please update for the latest fixes and improvements.',
    message_bn:
      String(obj.message_bn ?? '').trim() ||
      'বেতন হিসাবের নতুন ভার্সন এসেছে। সর্বশেষ সুবিধা ও সংশোধনের জন্য আপডেট করুন।',
    update_url: String(obj.update_url ?? '').trim(),
  };
}

// ---------------------------------------------------------------------------
// 2. Ad Analytics Helpers (Impressions, Clicks, CTR)
// ---------------------------------------------------------------------------
export function computeAdCtr(impressions: number, clicks: number): number {
  const safeImp = Number.isFinite(impressions) && impressions > 0 ? impressions : 0;
  const safeClick = Number.isFinite(clicks) && clicks > 0 ? clicks : 0;
  if (safeImp === 0) return 0;
  return Math.round((safeClick / safeImp) * 10_000) / 100;
}

export function summarizeAdAnalytics(rows: AdAnalyticsRow[]): {
  totals: { impressions: number; clicks: number; ctr: number };
  byAdMap: Record<string, AdAnalyticsRow>;
} {
  let impressions = 0;
  let clicks = 0;
  const byAdMap: Record<string, AdAnalyticsRow> = {};
  for (const row of rows) {
    const imp = Math.max(0, Math.round(Number(row.impressions) || 0));
    const clk = Math.max(0, Math.round(Number(row.clicks) || 0));
    impressions += imp;
    clicks += clk;
    byAdMap[row.ad_id] = {
      ad_id: row.ad_id,
      impressions: imp,
      clicks: clk,
      ctr: computeAdCtr(imp, clk),
    };
  }
  return {
    totals: {
      impressions,
      clicks,
      ctr: computeAdCtr(impressions, clicks),
    },
    byAdMap,
  };
}

export function extractAdAnalyticsMap(summary: AdAnalyticsSummary | null | undefined): Record<string, AdAnalyticsRow> {
  if (!summary || !Array.isArray(summary.by_ad)) return {};
  return summarizeAdAnalytics(summary.by_ad).byAdMap;
}

// ---------------------------------------------------------------------------
// 3. Support SLA & Response Time Helpers
// ---------------------------------------------------------------------------
export type TicketSlaState = 'met' | 'on_track' | 'at_risk' | 'breached';

export interface TicketSlaResult {
  state: TicketSlaState;
  targetHours: number;
  elapsedHours: number;
  remainingHours: number;
  firstResponseHours: number | null;
}

export function computeTicketSlaStatus(
  ticket: Pick<SupportTicket, 'created_at' | 'status' | 'first_responded_at' | 'resolved_at' | 'sla_target_hours'>,
  nowMs = Date.now()
): TicketSlaResult {
  const createdMs = Date.parse(ticket.created_at);
  const targetHours =
    typeof ticket.sla_target_hours === 'number' && Number.isFinite(ticket.sla_target_hours) && ticket.sla_target_hours > 0
      ? ticket.sla_target_hours
      : 24;

  if (!Number.isFinite(createdMs)) {
    return { state: 'on_track', targetHours, elapsedHours: 0, remainingHours: targetHours, firstResponseHours: null };
  }

  const firstRespMs = ticket.first_responded_at ? Date.parse(ticket.first_responded_at) : NaN;
  const resolvedMs = ticket.resolved_at ? Date.parse(ticket.resolved_at) : NaN;
  const isClosed = ticket.status === 'resolved' || ticket.status === 'closed';

  const firstResponseHours = Number.isFinite(firstRespMs)
    ? Math.max(0, (firstRespMs - createdMs) / 3_600_000)
    : null;

  if (firstResponseHours !== null) {
    return {
      state: firstResponseHours <= targetHours ? 'met' : 'breached',
      targetHours,
      elapsedHours: Math.round(firstResponseHours * 10) / 10,
      remainingHours: 0,
      firstResponseHours: Math.round(firstResponseHours * 10) / 10,
    };
  }

  const endMs = isClosed && Number.isFinite(resolvedMs) ? resolvedMs : nowMs;
  const elapsedHours = Math.max(0, (endMs - createdMs) / 3_600_000);
  const remainingHours = Math.round((targetHours - elapsedHours) * 10) / 10;

  if (isClosed) {
    return {
      state: elapsedHours <= targetHours ? 'met' : 'breached',
      targetHours,
      elapsedHours: Math.round(elapsedHours * 10) / 10,
      remainingHours: 0,
      firstResponseHours: null,
    };
  }

  if (elapsedHours > targetHours) {
    return {
      state: 'breached',
      targetHours,
      elapsedHours: Math.round(elapsedHours * 10) / 10,
      remainingHours,
      firstResponseHours: null,
    };
  }

  if (elapsedHours >= targetHours * 0.75) {
    return {
      state: 'at_risk',
      targetHours,
      elapsedHours: Math.round(elapsedHours * 10) / 10,
      remainingHours,
      firstResponseHours: null,
    };
  }

  return {
    state: 'on_track',
    targetHours,
    elapsedHours: Math.round(elapsedHours * 10) / 10,
    remainingHours,
    firstResponseHours: null,
  };
}

export interface SupportSlaSummary {
  avgFirstResponseHours: number | null;
  respondedCount: number;
  breachedOpenCount: number;
  atRiskOpenCount: number;
  unassignedOpenCount: number;
}

export function computeSupportSlaSummary(
  tickets: SupportTicket[],
  nowMs = Date.now()
): SupportSlaSummary {
  let responseSum = 0;
  let respondedCount = 0;
  let breachedOpenCount = 0;
  let atRiskOpenCount = 0;
  let unassignedOpenCount = 0;

  for (const tk of tickets) {
    const sla = computeTicketSlaStatus(tk, nowMs);
    if (sla.firstResponseHours !== null) {
      responseSum += sla.firstResponseHours;
      respondedCount += 1;
    }
    const isOpen = tk.status !== 'resolved' && tk.status !== 'closed';
    if (isOpen) {
      if (sla.state === 'breached') breachedOpenCount += 1;
      if (sla.state === 'at_risk') atRiskOpenCount += 1;
      if (!tk.assigned_to) unassignedOpenCount += 1;
    }
  }

  return {
    avgFirstResponseHours:
      respondedCount > 0 ? Math.round((responseSum / respondedCount) * 10) / 10 : null,
    respondedCount,
    breachedOpenCount,
    atRiskOpenCount,
    unassignedOpenCount,
  };
}

export function formatDurationHours(hours: number | null | undefined, isBn: boolean): string {
  if (hours === null || hours === undefined || !Number.isFinite(hours)) {
    return isBn ? 'ডেটা নেই' : 'No data';
  }
  if (hours < 1) {
    const mins = Math.max(1, Math.round(hours * 60));
    return isBn ? `${mins} মি.` : `${mins}m`;
  }
  const rounded = Math.round(hours * 10) / 10;
  return isBn ? `${rounded} ঘণ্টা` : `${rounded}h`;
}

// ---------------------------------------------------------------------------
// 4. Targeted Notification Matcher & Formatter
// ---------------------------------------------------------------------------
export interface WorkerTargetingProfile {
  userId?: string | null;
  companyId?: string | null;
  companyName?: string | null;
  gradeCode?: string | null;
  branch?: string | null;
  address?: string | null;
}

export function normalizeTargetText(raw: string | null | undefined): string {
  return (raw ?? '').trim().toLowerCase();
}

export function matchesNotificationTarget(
  notification: {
    user_id?: string | null;
    is_global?: boolean;
    target_scope?: NotificationTargetScope | null;
    target_filter?: NotificationTargetFilter | null;
  },
  worker: WorkerTargetingProfile
): boolean {
  const scope: NotificationTargetScope =
    notification.target_scope ??
    (notification.is_global ? 'global' : 'user');

  if (scope === 'global') return true;

  if (scope === 'user') {
    return Boolean(worker.userId && notification.user_id && worker.userId === notification.user_id);
  }

  const filter = notification.target_filter ?? {};

  if (scope === 'company') {
    const targetCompanyId = normalizeTargetText(filter.company_id);
    const targetCompanyName = normalizeTargetText(filter.company_name);
    if (!targetCompanyId && !targetCompanyName) return false;
    const workerCompanyId = normalizeTargetText(worker.companyId);
    const workerCompanyName = normalizeTargetText(worker.companyName);
    if (targetCompanyId && workerCompanyId && targetCompanyId === workerCompanyId) return true;
    if (targetCompanyName && workerCompanyName && workerCompanyName.includes(targetCompanyName)) return true;
    return false;
  }

  if (scope === 'grade') {
    const targetGrade = normalizeTargetText(filter.grade_code);
    if (!targetGrade) return false;
    return normalizeTargetText(worker.gradeCode) === targetGrade;
  }

  if (scope === 'area') {
    const targetArea = normalizeTargetText(filter.area);
    if (!targetArea) return false;
    const workerBranch = normalizeTargetText(worker.branch);
    const workerAddress = normalizeTargetText(worker.address);
    return (
      (workerBranch.length > 0 && workerBranch.includes(targetArea)) ||
      (workerAddress.length > 0 && workerAddress.includes(targetArea))
    );
  }

  return false;
}

export function formatNotificationTargetLabel(
  scope: NotificationTargetScope | null | undefined,
  filter: NotificationTargetFilter | null | undefined,
  isBn: boolean
): string {
  const s = scope ?? 'global';
  if (s === 'global') return isBn ? 'সকল ব্যবহারকারী' : 'All Users';
  if (s === 'user') {
    const label = filter?.user_label?.trim();
    return label
      ? `${isBn ? 'ব্যবহারকারী' : 'User'}: ${label}`
      : isBn
        ? 'নির্দিষ্ট ব্যবহারকারী'
        : 'Specific User';
  }
  if (s === 'company') {
    return `${isBn ? 'কারখানা' : 'Factory'}: ${filter?.company_name?.trim() || filter?.company_id || '—'}`;
  }
  if (s === 'grade') {
    return `${isBn ? 'গ্রেড' : 'Grade'}: ${filter?.grade_code?.trim() || '—'}`;
  }
  if (s === 'area') {
    return `${isBn ? 'এলাকা' : 'Area'}: ${filter?.area?.trim() || '—'}`;
  }
  return isBn ? 'নির্দিষ্ট' : 'Targeted';
}

// ---------------------------------------------------------------------------
// 5. Bulk User Action Safety & CSV Export
// ---------------------------------------------------------------------------
export function filterBulkEligibleUserIds(
  users: Pick<AdminUserSummary, 'id' | 'admin_role'>[],
  selectedIds: Iterable<string>,
  currentAdminUid: string | null | undefined
): { eligibleIds: string[]; skippedProtectedCount: number } {
  const byId = new Map(users.map((u) => [u.id, u]));
  const seen = new Set<string>();
  const eligibleIds: string[] = [];
  let skippedProtectedCount = 0;

  for (const id of selectedIds) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const user = byId.get(id);
    if (!user) continue;
    if (user.id === currentAdminUid || user.admin_role === 'super_admin') {
      skippedProtectedCount += 1;
      continue;
    }
    eligibleIds.push(user.id);
  }

  return { eligibleIds, skippedProtectedCount };
}

export function buildAdminUsersCsv(users: AdminUserSummary[]): string {
  return buildCsvDocument(
    [
      'Public ID',
      'Name',
      'Email',
      'Role',
      'Status',
      'Designation',
      'Branch',
      'Language',
      'Profile Completed',
      'Joined',
    ],
    users.map((u) => [
      u.public_id || '',
      u.full_name || '',
      u.email,
      u.admin_role || 'worker',
      u.is_banned ? 'suspended' : 'active',
      u.designation || '',
      u.branch || '',
      u.language_pref || '',
      u.profile_completed ? 'yes' : 'no',
      u.created_at,
    ])
  );
}
