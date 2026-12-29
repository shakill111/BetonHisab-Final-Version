import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  clearLiveAdsCache,
  clearPublicPlatformConfigCache,
  clearPublishedContentCache,
} from './platformConfigService';
import { computeAdminSupportCounts, type AdminSupportCounts } from '../utils/supportHelpers';
import type {
  AccountDeletionRequestRecord,
  AdAnalyticsSummary,
  AdminAnalyticsSummary,
  AdminAuditLog,
  AdminContextState,
  AdminGradeRecord,
  AdminRole,
  AdminRoleRecord,
  AdminServiceResult,
  AdminUserNote,
  AdminUserSummary,
  AppFeatureFlag,
  AppSettingKey,
  AppSettingRecord,
  ContentItem,
  DeletionRequestStatus,
  NotificationTargetFilter,
  NotificationTargetOptions,
  NotificationTargetScope,
  PlatformDesignation,
  PlatformHoliday,
  PlatformStats,
  SupportTicket,
  SupportTicketNote,
  SupportTicketPriority,
  SupportTicketStatus,
  SystemErrorLog,
  SystemHealthReport,
  TableHealthCheck,
} from '../types/admin';
import type { AdPlacement, AppNotification, Company, Helpline } from '../types/rmg';
import { isValidAdminRole, sanitizeAdminSafeUrl } from './adminAuthHelpers';

function isMissingRelationError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = err.code ?? '';
  const msg = (err.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === '42883' ||
    code === 'PGRST202' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the function') ||
    msg.includes('could not find the table')
  );
}

function isPermissionError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = err.code ?? '';
  const msg = (err.message ?? '').toLowerCase();
  return (
    code === '42501' ||
    msg.includes('unauthorized') ||
    msg.includes('permission denied') ||
    msg.includes('row-level security')
  );
}

function mapError<T>(err: { code?: string; message?: string } | null | undefined): AdminServiceResult<T> {
  if (isMissingRelationError(err)) {
    return {
      ok: false,
      errorCode: 'MIGRATION_REQUIRED',
      message: err?.message || 'Database migration 018 is required for this feature.',
    };
  }
  if (isPermissionError(err)) {
    return {
      ok: false,
      errorCode: 'UNAUTHORIZED',
      message: err?.message || 'You do not have permission for this operation.',
    };
  }
  return {
    ok: false,
    errorCode: 'ERROR',
    message: err?.message || 'Unexpected error communicating with Supabase.',
  };
}

function ensureClient(): { ok: true; sb: NonNullable<typeof supabase> } | { ok: false; res: AdminServiceResult<never> } {
  if (!isSupabaseConfigured || !supabase) {
    return {
      ok: false,
      res: {
        ok: false,
        errorCode: 'NOT_CONFIGURED',
        message: 'Supabase environment variables are not configured.',
      },
    };
  }
  return { ok: true, sb: supabase };
}

// ---------------------------------------------------------------------------
// 1. Server-side Admin Context Verification
// ---------------------------------------------------------------------------
export async function fetchMyAdminContext(): Promise<AdminServiceResult<AdminContextState>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { sb } = client;

  const { data: sessionData, error: sessionErr } = await sb.auth.getSession();
  if (sessionErr || !sessionData.session?.user) {
    return {
      ok: true,
      data: {
        isAdmin: false,
        adminRole: null,
        isBanned: false,
        email: null,
        userId: null,
        migrationReady: true,
      },
    };
  }

  const user = sessionData.session.user;

  // Prefer Migration 018 server RPC (checks admin_roles + users.role + is_banned)
  const { data: rpcData, error: rpcErr } = await sb.rpc('get_my_admin_context');
  if (!rpcErr && rpcData && typeof rpcData === 'object') {
    const raw = rpcData as {
      is_admin?: boolean;
      admin_role?: string | null;
      is_banned?: boolean;
      email?: string | null;
    };
    const role = isValidAdminRole(raw.admin_role) ? raw.admin_role : null;
    return {
      ok: true,
      data: {
        isAdmin: Boolean(raw.is_admin) && !raw.is_banned && Boolean(role),
        adminRole: raw.is_banned ? null : role,
        isBanned: Boolean(raw.is_banned),
        email: raw.email ?? user.email ?? null,
        userId: user.id,
        migrationReady: true,
      },
    };
  }

  // Honest fallback when Migration 018 is not yet applied: check existing public.users.role
  if (isMissingRelationError(rpcErr)) {
    const { data: userRow, error: userErr } = await sb
      .from('users')
      .select('role, is_banned, email')
      .eq('id', user.id)
      .maybeSingle();

    if (userErr) return mapError(userErr);

    const isBanned = Boolean(userRow?.is_banned);
    const isAdmin = !isBanned && userRow?.role === 'admin';
    return {
      ok: true,
      data: {
        isAdmin,
        adminRole: isAdmin ? 'super_admin' : null,
        isBanned,
        email: userRow?.email ?? user.email ?? null,
        userId: user.id,
        migrationReady: false,
      },
    };
  }

  return mapError(rpcErr);
}

// ---------------------------------------------------------------------------
// 2. Audit Log Writer (append-only, sanitized — never stores secrets)
// ---------------------------------------------------------------------------
const SENSITIVE_LOG_KEY_RE = /(password|passcode|token|secret|api_?key|authorization)/i;

function sanitizeLogObject(input: unknown): Record<string, unknown> | null {
  if (!input || typeof input !== 'object') return null;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (SENSITIVE_LOG_KEY_RE.test(k)) continue;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      out[k] = sanitizeLogObject(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export async function recordAdminAuditLog(params: {
  action: string;
  targetTable: string;
  targetId?: string;
  previousValue?: Record<string, unknown> | null;
  newValue?: Record<string, unknown> | null;
  reason?: string;
  result?: 'success' | 'denied' | 'failed';
  adminRole?: string;
  adminEmail?: string;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  try {
    const { data: sess } = await supabase.auth.getSession();
    const uid = sess.session?.user?.id;
    const email = params.adminEmail ?? sess.session?.user?.email ?? '';
    if (!uid) return;
    await supabase.from('admin_audit_logs').insert({
      admin_id: uid,
      admin_email: email,
      admin_role: params.adminRole ?? '',
      action: params.action,
      target_table: params.targetTable,
      target_id: params.targetId ?? '',
      previous_value: sanitizeLogObject(params.previousValue),
      new_value: sanitizeLogObject(params.newValue),
      reason: (params.reason ?? '').trim(),
      result: params.result ?? 'success',
    });
  } catch {
    // Non-blocking if Migration 018 has not been applied yet
  }
}

// ---------------------------------------------------------------------------
// 3. Dashboard Platform Stats (real aggregate counts only)
// ---------------------------------------------------------------------------
export async function fetchPlatformStats(): Promise<AdminServiceResult<PlatformStats>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { sb } = client;

  const { data, error } = await sb.rpc('admin_get_platform_stats');
  if (!error && data) {
    return { ok: true, data: data as PlatformStats };
  }

  // Fallback for core tables if Migration 018 RPC isn't deployed yet
  if (isMissingRelationError(error)) {
    const [usersRes, activeRes, bannedRes, attRes, otRes, leavesRes, slipsRes, compRes, helpRes, adsRes] =
      await Promise.all([
        sb.from('users').select('id', { count: 'exact', head: true }),
        sb.from('users').select('id', { count: 'exact', head: true }).eq('is_banned', false),
        sb.from('users').select('id', { count: 'exact', head: true }).eq('is_banned', true),
        sb.from('attendance').select('id', { count: 'exact', head: true }),
        sb.from('overtime').select('id', { count: 'exact', head: true }),
        sb.from('leaves').select('id', { count: 'exact', head: true }),
        sb.from('pay_slips').select('id', { count: 'exact', head: true }),
        sb.from('companies').select('id', { count: 'exact', head: true }),
        sb.from('helplines').select('id', { count: 'exact', head: true }),
        sb.from('ads').select('id', { count: 'exact', head: true }).eq('is_active', true),
      ]);

    if (usersRes.error) return mapError(usersRes.error);
    return {
      ok: true,
      data: {
        total_users: usersRes.count ?? 0,
        active_users: activeRes.count ?? 0,
        banned_users: bannedRes.count ?? 0,
        new_users_7d: 0,
        new_users_30d: 0,
        total_attendance: attRes.count ?? 0,
        total_overtime: otRes.count ?? 0,
        total_leaves: leavesRes.count ?? 0,
        total_payslips: slipsRes.count ?? 0,
        total_companies: compRes.count ?? 0,
        total_helplines: helpRes.count ?? 0,
        active_ads: adsRes.count ?? 0,
        open_tickets: 0,
        global_notifications: 0,
        registration_series: [],
        collected_at: new Date().toISOString(),
      },
    };
  }

  return mapError(error);
}

// ---------------------------------------------------------------------------
// 4. User Management (non-payroll account metadata only)
// ---------------------------------------------------------------------------
export async function fetchAdminUsers(params: {
  search?: string;
  statusFilter?: 'all' | 'active' | 'banned';
  roleFilter?: 'all' | 'worker' | 'admin';
  page?: number;
  pageSize?: number;
  sortBy?: 'created_at' | 'email' | 'updated_at';
  sortAsc?: boolean;
}): Promise<AdminServiceResult<{ users: AdminUserSummary[]; total: number }>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { sb } = client;

  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(100, Math.max(5, params.pageSize ?? 20));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = sb
    .from('users')
    .select('id, email, public_id, role, language_pref, is_banned, created_at, updated_at', {
      count: 'exact',
    });

  if (params.statusFilter === 'active') query = query.eq('is_banned', false);
  if (params.statusFilter === 'banned') query = query.eq('is_banned', true);
  if (params.roleFilter === 'admin') query = query.eq('role', 'admin');
  if (params.roleFilter === 'worker') query = query.neq('role', 'admin');

  const trimmed = (params.search ?? '').trim();
  if (trimmed) {
    const safe = trimmed.replace(/[%,()]/g, '');
    const { data: nameMatches } = await sb
      .from('profiles')
      .select('id')
      .ilike('full_name', `%${safe}%`)
      .limit(50);
    const matchedIds = (nameMatches ?? []).map((p) => String(p.id)).filter(Boolean);
    if (matchedIds.length > 0) {
      query = query.or(`email.ilike.%${safe}%,public_id.ilike.%${safe}%,id.in.(${matchedIds.join(',')})`);
    } else {
      query = query.or(`email.ilike.%${safe}%,public_id.ilike.%${safe}%`);
    }
  }

  query = query.order(params.sortBy ?? 'created_at', { ascending: Boolean(params.sortAsc) });
  query = query.range(from, to);

  const { data: userRows, error, count } = await query;
  if (error) return mapError(error);

  const ids = (userRows ?? []).map((u) => u.id as string);
  const profileMap = new Map<string, { full_name?: string; branch?: string; designation?: string; company_id?: string | null }>();
  const adminRoleMap = new Map<string, AdminRole>();

  if (ids.length > 0) {
    // Select ONLY non-payroll display metadata (never salary, bank, or personal health fields)
    const [profRes, arRes] = await Promise.all([
      sb.from('profiles').select('id, full_name, branch, designation, company_id').in('id', ids),
      sb.from('admin_roles').select('user_id, admin_role, is_active').in('user_id', ids),
    ]);
    const profRows = profRes.error ? [] : (profRes.data ?? []);
    const arRows = arRes.error ? [] : (arRes.data ?? []);
    for (const p of profRows ?? []) {
      profileMap.set(p.id as string, {
        full_name: (p.full_name as string) || undefined,
        branch: (p.branch as string) || undefined,
        designation: (p.designation as string) || undefined,
        company_id: (p.company_id as string | null) ?? null,
      });
    }
    for (const ar of arRows ?? []) {
      if (ar.is_active && isValidAdminRole(ar.admin_role)) {
        adminRoleMap.set(ar.user_id as string, ar.admin_role);
      }
    }
  }

  const users: AdminUserSummary[] = (userRows ?? []).map((u) => {
    const p = profileMap.get(u.id as string);
    return {
      id: u.id as string,
      email: (u.email as string) || '',
      public_id: (u.public_id as string | null) ?? null,
      role: u.role === 'admin' ? 'admin' : 'worker',
      admin_role: adminRoleMap.get(u.id as string) ?? (u.role === 'admin' ? 'super_admin' : null),
      language_pref: u.language_pref === 'en' ? 'en' : 'bn',
      is_banned: Boolean(u.is_banned),
      created_at: u.created_at as string,
      updated_at: u.updated_at as string,
      full_name: p?.full_name,
      branch: p?.branch,
      designation: p?.designation,
      company_id: p?.company_id ?? null,
      profile_completed: Boolean(p),
    };
  });

  return { ok: true, data: { users, total: count ?? users.length } };
}

export async function setAdminUserStatus(params: {
  targetUserId: string;
  isBanned: boolean;
  reason: string;
}): Promise<AdminServiceResult<{ ok: boolean }>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { sb } = client;

  const { error } = await sb.rpc('admin_set_user_status', {
    p_target_user_id: params.targetUserId,
    p_is_banned: params.isBanned,
    p_reason: params.reason.trim(),
  });
  if (error) return mapError(error);
  return { ok: true, data: { ok: true } };
}

export async function triggerUserPasswordReset(email: string): Promise<AdminServiceResult<true>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { sb } = client;

  const redirectTo =
    typeof window !== 'undefined' ? `${window.location.origin}/login?mode=recovery` : undefined;
  const { error } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo });
  if (error) return mapError(error);

  await recordAdminAuditLog({
    action: 'user_password_reset_sent',
    targetTable: 'auth.users',
    targetId: email.trim(),
    reason: 'Admin triggered recovery email',
  });
  return { ok: true, data: true };
}

export async function fetchUserNotes(targetUserId: string): Promise<AdminServiceResult<AdminUserNote[]>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { data, error } = await client.sb
    .from('admin_user_notes')
    .select('*')
    .eq('target_user_id', targetUserId)
    .order('created_at', { ascending: false });
  if (error) return mapError(error);
  return { ok: true, data: (data ?? []) as AdminUserNote[] };
}

export async function addUserNote(params: {
  targetUserId: string;
  note: string;
  adminEmail: string;
  adminRole: string;
}): Promise<AdminServiceResult<AdminUserNote>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { data: sess } = await client.sb.auth.getSession();
  const uid = sess.session?.user?.id;
  if (!uid) return { ok: false, errorCode: 'UNAUTHORIZED', message: 'Not signed in' };

  const { data, error } = await client.sb
    .from('admin_user_notes')
    .insert({
      target_user_id: params.targetUserId,
      admin_id: uid,
      admin_email: params.adminEmail,
      note: params.note.trim(),
    })
    .select()
    .single();
  if (error) return mapError(error);

  await recordAdminAuditLog({
    action: 'user_note_added',
    targetTable: 'public.admin_user_notes',
    targetId: params.targetUserId,
    newValue: { note_length: params.note.trim().length },
    adminEmail: params.adminEmail,
    adminRole: params.adminRole,
  });
  return { ok: true, data: data as AdminUserNote };
}

// ---------------------------------------------------------------------------
// 5. Application Settings & Feature Flags
// ---------------------------------------------------------------------------
export async function fetchAppSettings(): Promise<AdminServiceResult<AppSettingRecord[]>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { data, error } = await client.sb.from('app_settings').select('*').order('setting_key');
  if (error) return mapError(error);
  return { ok: true, data: (data ?? []) as AppSettingRecord[] };
}

export async function saveAppSetting(params: {
  settingKey: AppSettingKey;
  value: Record<string, unknown>;
  isPublic: boolean;
  previousValue?: Record<string, unknown> | null;
  adminEmail: string;
  adminRole: string;
  reason?: string;
  actionOverride?: string;
}): Promise<AdminServiceResult<AppSettingRecord>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { data: sess } = await client.sb.auth.getSession();
  const uid = sess.session?.user?.id ?? null;

  const { data, error } = await client.sb
    .from('app_settings')
    .upsert(
      {
        setting_key: params.settingKey,
        value: params.value,
        is_public: params.isPublic,
        updated_by: uid,
      },
      { onConflict: 'setting_key' }
    )
    .select()
    .single();
  if (error) return mapError(error);

  clearPublicPlatformConfigCache();
  await recordAdminAuditLog({
    action: params.actionOverride || `setting_updated:${params.settingKey}`,
    targetTable: 'public.app_settings',
    targetId: params.settingKey,
    previousValue: params.previousValue ?? null,
    newValue: params.value,
    reason: params.reason ?? '',
    adminEmail: params.adminEmail,
    adminRole: params.adminRole,
  });
  return { ok: true, data: data as AppSettingRecord };
}

export async function fetchFeatureFlags(): Promise<AdminServiceResult<AppFeatureFlag[]>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { data, error } = await client.sb
    .from('app_feature_flags')
    .select('*')
    .order('sort_order', { ascending: true });
  if (error) return mapError(error);
  return { ok: true, data: (data ?? []) as AppFeatureFlag[] };
}

export async function updateFeatureFlag(params: {
  featureKey: string;
  isEnabled: boolean;
  adminEmail: string;
  adminRole: string;
  reason?: string;
  actionOverride?: string;
}): Promise<AdminServiceResult<AppFeatureFlag>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { data: sess } = await client.sb.auth.getSession();
  const uid = sess.session?.user?.id ?? null;

  const { data: prevRow } = await client.sb
    .from('app_feature_flags')
    .select('is_enabled')
    .eq('feature_key', params.featureKey)
    .maybeSingle();

  const { data, error } = await client.sb
    .from('app_feature_flags')
    .update({ is_enabled: params.isEnabled, updated_by: uid })
    .eq('feature_key', params.featureKey)
    .select()
    .single();
  if (error) return mapError(error);

  await recordAdminAuditLog({
    action: params.actionOverride || 'feature_flag_toggled',
    targetTable: 'public.app_feature_flags',
    targetId: params.featureKey,
    previousValue: { is_enabled: prevRow ? Boolean(prevRow.is_enabled) : !params.isEnabled },
    newValue: { is_enabled: params.isEnabled },
    reason: params.reason ?? '',
    adminEmail: params.adminEmail,
    adminRole: params.adminRole,
  });
  return { ok: true, data: data as AppFeatureFlag };
}

// ---------------------------------------------------------------------------
// 6. RMG Reference Data: Companies, Grades, Designations, Holidays
// ---------------------------------------------------------------------------
export async function fetchCompaniesAdmin(): Promise<AdminServiceResult<Company[]>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { data, error } = await client.sb.from('companies').select('id, name, branches, min_wage_grade').order('name');
  if (error) return mapError(error);
  return { ok: true, data: (data ?? []) as Company[] };
}

export async function upsertCompanyAdmin(
  company: { id?: string; name: string; branches: string[]; min_wage_grade: string },
  meta: { adminEmail: string; adminRole: string; reason?: string; actionOverride?: string }
): Promise<AdminServiceResult<Company>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const payload = {
    name: company.name.trim(),
    branches: company.branches.map((b) => b.trim()).filter(Boolean),
    min_wage_grade: company.min_wage_grade.trim() || 'Grade 4',
  };
  let previousValue: Record<string, unknown> | null = null;
  if (company.id) {
    const { data: prev } = await client.sb
      .from('companies')
      .select('name, branches, min_wage_grade')
      .eq('id', company.id)
      .maybeSingle();
    if (prev) previousValue = prev as Record<string, unknown>;
  }
  const query = company.id
    ? client.sb.from('companies').update(payload).eq('id', company.id).select('id, name, branches, min_wage_grade').single()
    : client.sb.from('companies').insert(payload).select('id, name, branches, min_wage_grade').single();

  const { data, error } = await query;
  if (error) return mapError(error);

  await recordAdminAuditLog({
    action: meta.actionOverride || (company.id ? 'company_updated' : 'company_created'),
    targetTable: 'public.companies',
    targetId: (data as Company).id,
    previousValue,
    newValue: payload,
    reason: meta.reason ?? '',
    adminEmail: meta.adminEmail,
    adminRole: meta.adminRole,
  });
  return { ok: true, data: data as Company };
}

export async function deleteCompanyAdmin(
  id: string,
  meta: { adminEmail: string; adminRole: string }
): Promise<AdminServiceResult<true>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { data: prev } = await client.sb
    .from('companies')
    .select('name, branches, min_wage_grade')
    .eq('id', id)
    .maybeSingle();
  const { error } = await client.sb.from('companies').delete().eq('id', id);
  if (error) return mapError(error);

  await recordAdminAuditLog({
    action: 'company_deleted',
    targetTable: 'public.companies',
    targetId: id,
    previousValue: (prev as Record<string, unknown> | null) ?? null,
    adminEmail: meta.adminEmail,
    adminRole: meta.adminRole,
  });
  return { ok: true, data: true };
}

export async function fetchGradesAdmin(): Promise<AdminServiceResult<AdminGradeRecord[]>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { data, error } = await client.sb
    .from('grades')
    .select('*')
    .order('schedule_id', { ascending: false })
    .order('grade_code', { ascending: true });
  if (error) return mapError(error);
  return { ok: true, data: (data ?? []) as AdminGradeRecord[] };
}

export async function updateGradeAdmin(
  grade: Pick<AdminGradeRecord, 'id' | 'basic_wage' | 'house_rent' | 'medical' | 'conveyance' | 'food' | 'grade_name' | 'grade_name_bn'>,
  previous: AdminGradeRecord,
  meta: { adminEmail: string; adminRole: string; reason: string; actionOverride?: string }
): Promise<AdminServiceResult<AdminGradeRecord>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  if (!Number.isFinite(grade.basic_wage) || grade.basic_wage <= 0) {
    return { ok: false, errorCode: 'VALIDATION_ERROR', message: 'Basic wage must be greater than 0.' };
  }
  const { data, error } = await client.sb
    .from('grades')
    .update({
      grade_name: grade.grade_name.trim(),
      grade_name_bn: grade.grade_name_bn.trim(),
      basic_wage: grade.basic_wage,
      house_rent: grade.house_rent,
      medical: grade.medical,
      conveyance: grade.conveyance,
      food: grade.food,
    })
    .eq('id', grade.id)
    .select()
    .single();
  if (error) return mapError(error);

  await recordAdminAuditLog({
    action: meta.actionOverride || 'grade_reference_updated',
    targetTable: 'public.grades',
    targetId: grade.id,
    previousValue: previous as unknown as Record<string, unknown>,
    newValue: data as Record<string, unknown>,
    reason: meta.reason,
    adminEmail: meta.adminEmail,
    adminRole: meta.adminRole,
  });
  return { ok: true, data: data as AdminGradeRecord };
}

export async function fetchDesignationsAdmin(): Promise<AdminServiceResult<PlatformDesignation[]>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { data, error } = await client.sb
    .from('platform_designations')
    .select('*')
    .order('employment_category')
    .order('label_en');
  if (error) return mapError(error);
  return { ok: true, data: (data ?? []) as PlatformDesignation[] };
}

export async function upsertDesignationAdmin(
  item: Omit<PlatformDesignation, 'id' | 'created_at' | 'updated_at'> & { id?: string },
  meta: { adminEmail: string; adminRole: string; reason?: string; actionOverride?: string }
): Promise<AdminServiceResult<PlatformDesignation>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const payload = {
    designation_code: item.designation_code.trim().toLowerCase().replace(/\s+/g, '-'),
    label_en: item.label_en.trim(),
    label_bn: item.label_bn.trim(),
    default_grade_id: item.default_grade_id.trim() || 'grade-4',
    employment_category: item.employment_category,
    category_en: item.category_en.trim(),
    category_bn: item.category_bn.trim(),
    is_active: item.is_active,
  };
  let previousValue: Record<string, unknown> | null = null;
  if (item.id) {
    const { data: prev } = await client.sb
      .from('platform_designations')
      .select('designation_code, label_en, label_bn, default_grade_id, employment_category, category_en, category_bn, is_active')
      .eq('id', item.id)
      .maybeSingle();
    if (prev) previousValue = prev as Record<string, unknown>;
  }
  const query = item.id
    ? client.sb.from('platform_designations').update(payload).eq('id', item.id).select().single()
    : client.sb.from('platform_designations').insert(payload).select().single();

  const { data, error } = await query;
  if (error) return mapError(error);

  await recordAdminAuditLog({
    action: meta.actionOverride || (item.id ? 'designation_updated' : 'designation_created'),
    targetTable: 'public.platform_designations',
    targetId: (data as PlatformDesignation).id,
    previousValue,
    newValue: payload,
    reason: meta.reason ?? '',
    adminEmail: meta.adminEmail,
    adminRole: meta.adminRole,
  });
  return { ok: true, data: data as PlatformDesignation };
}

export async function deleteDesignationAdmin(
  id: string,
  meta: { adminEmail: string; adminRole: string }
): Promise<AdminServiceResult<true>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { data: prev } = await client.sb
    .from('platform_designations')
    .select('designation_code, label_en, label_bn, default_grade_id, employment_category, category_en, category_bn, is_active')
    .eq('id', id)
    .maybeSingle();
  const { error } = await client.sb.from('platform_designations').delete().eq('id', id);
  if (error) return mapError(error);
  await recordAdminAuditLog({
    action: 'designation_deleted',
    targetTable: 'public.platform_designations',
    targetId: id,
    previousValue: (prev as Record<string, unknown> | null) ?? null,
    adminEmail: meta.adminEmail,
    adminRole: meta.adminRole,
  });
  return { ok: true, data: true };
}

export async function fetchPlatformHolidays(): Promise<AdminServiceResult<PlatformHoliday[]>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { data, error } = await client.sb
    .from('platform_holidays')
    .select('*')
    .order('holiday_date', { ascending: true });
  if (error) return mapError(error);
  return { ok: true, data: (data ?? []) as PlatformHoliday[] };
}

export async function upsertPlatformHoliday(
  item: Omit<PlatformHoliday, 'id' | 'created_at' | 'updated_at'> & { id?: string },
  meta: { adminEmail: string; adminRole: string; reason?: string; actionOverride?: string }
): Promise<AdminServiceResult<PlatformHoliday>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { data: sess } = await client.sb.auth.getSession();
  const payload = {
    holiday_date: item.holiday_date,
    name_en: item.name_en.trim(),
    name_bn: item.name_bn.trim(),
    holiday_type: item.holiday_type,
    is_paid: item.is_paid,
    effective_year: Number(item.effective_year) || Number(item.holiday_date.slice(0, 4)),
    source_ref: item.source_ref.trim(),
    is_active: item.is_active,
    ...(item.id ? {} : { created_by: sess.session?.user?.id ?? null }),
  };
  let previousValue: Record<string, unknown> | null = null;
  if (item.id) {
    const { data: prev } = await client.sb
      .from('platform_holidays')
      .select('holiday_date, name_en, name_bn, holiday_type, is_paid, effective_year, source_ref, is_active')
      .eq('id', item.id)
      .maybeSingle();
    if (prev) previousValue = prev as Record<string, unknown>;
  }
  const query = item.id
    ? client.sb.from('platform_holidays').update(payload).eq('id', item.id).select().single()
    : client.sb.from('platform_holidays').insert(payload).select().single();

  const { data, error } = await query;
  if (error) return mapError(error);

  const { created_by: _ignored, ...logPayload } = payload as Record<string, unknown>;
  await recordAdminAuditLog({
    action: meta.actionOverride || (item.id ? 'holiday_updated' : 'holiday_created'),
    targetTable: 'public.platform_holidays',
    targetId: (data as PlatformHoliday).id,
    previousValue,
    newValue: logPayload,
    reason: meta.reason ?? '',
    adminEmail: meta.adminEmail,
    adminRole: meta.adminRole,
  });
  return { ok: true, data: data as PlatformHoliday };
}

export async function deletePlatformHoliday(
  id: string,
  meta: { adminEmail: string; adminRole: string }
): Promise<AdminServiceResult<true>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { data: prev } = await client.sb
    .from('platform_holidays')
    .select('holiday_date, name_en, name_bn, holiday_type, is_paid, effective_year, source_ref, is_active')
    .eq('id', id)
    .maybeSingle();
  const { error } = await client.sb.from('platform_holidays').delete().eq('id', id);
  if (error) return mapError(error);
  await recordAdminAuditLog({
    action: 'holiday_deleted',
    targetTable: 'public.platform_holidays',
    targetId: id,
    previousValue: (prev as Record<string, unknown> | null) ?? null,
    adminEmail: meta.adminEmail,
    adminRole: meta.adminRole,
  });
  return { ok: true, data: true };
}

// ---------------------------------------------------------------------------
// 7. Notifications, Content CMS, & Helplines
// ---------------------------------------------------------------------------
export async function fetchNotificationsAdmin(params?: {
  scope?: 'all' | 'global' | 'targeted';
  type?: string;
}): Promise<AdminServiceResult<AppNotification[]>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  let query = client.sb
    .from('notifications')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100);
  const scope = params?.scope ?? 'global';
  if (scope === 'global') query = query.eq('is_global', true);
  else if (scope === 'targeted') query = query.eq('is_global', false);
  if (params?.type && params.type !== 'all') query = query.eq('type', params.type);
  const { data, error } = await query;
  if (error) return mapError(error);
  return { ok: true, data: (data ?? []) as AppNotification[] };
}

export async function sendNotificationAdmin(
  payload: {
    title: string;
    title_bn: string;
    message: string;
    message_bn: string;
    type: AppNotification['type'];
    is_global: boolean;
    target_user_id?: string | null;
    target_scope?: NotificationTargetScope;
    target_filter?: NotificationTargetFilter;
  },
  meta: { adminEmail: string; adminRole: string }
): Promise<AdminServiceResult<AppNotification>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const scope: NotificationTargetScope = payload.target_scope ?? (payload.is_global ? 'global' : 'user');
  const isGlobalRow = scope !== 'user';
  const baseRow = {
    user_id: isGlobalRow ? null : payload.target_user_id || null,
    title: payload.title.trim(),
    title_bn: payload.title_bn.trim() || null,
    message: payload.message.trim(),
    message_bn: payload.message_bn.trim() || null,
    type: payload.type,
    is_read: false,
    is_global: isGlobalRow,
  };
  const extendedRow = {
    ...baseRow,
    target_scope: scope,
    target_filter: payload.target_filter ?? {},
  };

  let { data, error } = await client.sb
    .from('notifications')
    .insert(extendedRow)
    .select()
    .single();

  // Fail-gracefully to legacy schema only for global/single-user when Migration 022 is pending
  if (error && (scope === 'global' || scope === 'user') && /target_scope|target_filter|column/i.test(error.message ?? '')) {
    const retry = await client.sb.from('notifications').insert(baseRow).select().single();
    data = retry.data;
    error = retry.error;
  } else if (error && /target_scope|target_filter|column/i.test(error.message ?? '')) {
    return {
      ok: false,
      errorCode: 'MIGRATION_REQUIRED',
      message: 'Apply Migration 022 to send factory, grade, or area targeted notifications.',
    };
  }
  if (error) return mapError(error);

  await recordAdminAuditLog({
    action: scope === 'global' ? 'global_notification_sent' : `targeted_notification_sent:${scope}`,
    targetTable: 'public.notifications',
    targetId: (data as AppNotification).id,
    newValue: {
      title: payload.title,
      type: payload.type,
      is_global: isGlobalRow,
      target_scope: scope,
      target_filter: payload.target_filter ?? {},
      target_user_id: payload.target_user_id ?? null,
    },
    adminEmail: meta.adminEmail,
    adminRole: meta.adminRole,
  });
  return { ok: true, data: data as AppNotification };
}

export async function fetchNotificationTargetOptions(): Promise<AdminServiceResult<NotificationTargetOptions>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const [compRes, gradeRes] = await Promise.all([
    client.sb.from('companies').select('id, name, branches').order('name').limit(200),
    client.sb.from('grades').select('grade_code, grade_name').order('grade_code').limit(50),
  ]);
  if (compRes.error) return mapError(compRes.error);

  const companies = (compRes.data ?? []).map((c) => ({
    id: String(c.id),
    name: String(c.name ?? ''),
    branches: Array.isArray(c.branches) ? c.branches.map((b) => String(b).trim()).filter(Boolean) : [],
  }));

  const seenGrades = new Set<string>();
  const grades: Array<{ grade_code: string; grade_name: string }> = [];
  for (const g of gradeRes.data ?? []) {
    const code = String(g.grade_code ?? '').trim();
    if (!code || seenGrades.has(code)) continue;
    seenGrades.add(code);
    grades.push({ grade_code: code, grade_name: String(g.grade_name ?? code) });
  }

  const areaSet = new Set<string>();
  for (const c of companies) {
    for (const b of c.branches) {
      if (b) areaSet.add(b);
    }
  }
  return {
    ok: true,
    data: {
      companies,
      grades,
      areas: Array.from(areaSet).sort((a, b) => a.localeCompare(b)),
    },
  };
}

export async function findUserForNotificationTarget(
  rawQuery: string
): Promise<AdminServiceResult<AdminUserSummary | null>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const q = rawQuery.trim().replace(/[%,()]/g, '');
  if (!q) return { ok: true, data: null };

  const isUuidQuery = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(q);
  let query = client.sb
    .from('users')
    .select('id, email, public_id, role, language_pref, is_banned, created_at, updated_at')
    .limit(1);

  if (isUuidQuery) {
    query = query.eq('id', q);
  } else {
    query = query.or(`public_id.eq.${q},email.ilike.${q}`);
  }

  const { data, error } = await query;
  if (error) return mapError(error);
  const row = data?.[0];
  if (!row) return { ok: true, data: null };

  const { data: prof } = await client.sb
    .from('profiles')
    .select('full_name, branch, designation, company_id')
    .eq('id', row.id)
    .maybeSingle();

  return {
    ok: true,
    data: {
      id: String(row.id),
      email: String(row.email ?? ''),
      public_id: (row.public_id as string | null) ?? null,
      role: row.role === 'admin' ? 'admin' : 'worker',
      language_pref: row.language_pref === 'en' ? 'en' : 'bn',
      is_banned: Boolean(row.is_banned),
      created_at: String(row.created_at),
      updated_at: String(row.updated_at),
      full_name: prof?.full_name ? String(prof.full_name) : undefined,
      branch: prof?.branch ? String(prof.branch) : undefined,
      designation: prof?.designation ? String(prof.designation) : undefined,
      company_id: (prof?.company_id as string | null) ?? null,
      profile_completed: Boolean(prof),
    },
  };
}

export async function deleteNotificationAdmin(
  id: string,
  meta: { adminEmail: string; adminRole: string }
): Promise<AdminServiceResult<true>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { error } = await client.sb.from('notifications').delete().eq('id', id);
  if (error) return mapError(error);
  await recordAdminAuditLog({
    action: 'notification_deleted',
    targetTable: 'public.notifications',
    targetId: id,
    adminEmail: meta.adminEmail,
    adminRole: meta.adminRole,
  });
  return { ok: true, data: true };
}

export async function fetchContentItems(): Promise<AdminServiceResult<ContentItem[]>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { data, error } = await client.sb.from('content_items').select('*').order('updated_at', { ascending: false });
  if (error) return mapError(error);
  return { ok: true, data: (data ?? []) as ContentItem[] };
}

export async function upsertContentItem(
  item: Omit<ContentItem, 'id' | 'created_at' | 'updated_at' | 'updated_by'> & { id?: string },
  meta: { adminEmail: string; adminRole: string; reason?: string; actionOverride?: string }
): Promise<AdminServiceResult<ContentItem>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { data: sess } = await client.sb.auth.getSession();
  const payload = {
    slug: item.slug.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-'),
    content_type: item.content_type,
    title_en: item.title_en.trim(),
    title_bn: item.title_bn.trim(),
    body_en: item.body_en,
    body_bn: item.body_bn,
    status: item.status,
    version: item.version || 1,
    updated_by: sess.session?.user?.id ?? null,
    published_at: item.status === 'published' ? item.published_at ?? new Date().toISOString() : null,
  };
  let previousValue: Record<string, unknown> | null = null;
  if (item.id) {
    const { data: prev } = await client.sb
      .from('content_items')
      .select('slug, content_type, title_en, title_bn, body_en, body_bn, status, version, published_at')
      .eq('id', item.id)
      .maybeSingle();
    if (prev) previousValue = prev as Record<string, unknown>;
  }
  const query = item.id
    ? client.sb.from('content_items').update(payload).eq('id', item.id).select().single()
    : client.sb.from('content_items').insert(payload).select().single();

  const { data, error } = await query;
  if (error) return mapError(error);
  clearPublishedContentCache();

  const { updated_by: _ignored, ...logSnapshot } = payload;
  await recordAdminAuditLog({
    action: meta.actionOverride || (item.id ? 'content_updated' : 'content_created'),
    targetTable: 'public.content_items',
    targetId: (data as ContentItem).id,
    previousValue,
    newValue: logSnapshot,
    reason: meta.reason ?? '',
    adminEmail: meta.adminEmail,
    adminRole: meta.adminRole,
  });
  return { ok: true, data: data as ContentItem };
}

export async function deleteContentItem(
  id: string,
  meta: { adminEmail: string; adminRole: string }
): Promise<AdminServiceResult<true>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { data: prev } = await client.sb
    .from('content_items')
    .select('slug, content_type, title_en, title_bn, body_en, body_bn, status, version, published_at')
    .eq('id', id)
    .maybeSingle();
  const { error } = await client.sb.from('content_items').delete().eq('id', id);
  if (error) return mapError(error);
  clearPublishedContentCache();
  await recordAdminAuditLog({
    action: 'content_deleted',
    targetTable: 'public.content_items',
    targetId: id,
    previousValue: (prev as Record<string, unknown> | null) ?? null,
    adminEmail: meta.adminEmail,
    adminRole: meta.adminRole,
  });
  return { ok: true, data: true };
}

export async function fetchHelplinesAdmin(): Promise<AdminServiceResult<Helpline[]>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { data, error } = await client.sb.from('helplines').select('*').order('category').order('title');
  if (error) return mapError(error);
  return { ok: true, data: (data ?? []) as Helpline[] };
}

export async function upsertHelplineAdmin(
  item: { id?: string; title: string; title_bn?: string; number: string; category: string },
  meta: { adminEmail: string; adminRole: string; reason?: string; actionOverride?: string }
): Promise<AdminServiceResult<Helpline>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const payload = {
    title: item.title.trim(),
    title_bn: (item.title_bn ?? '').trim(),
    number: item.number.trim(),
    category: item.category.trim() || 'labor_rights',
  };
  let previousValue: Record<string, unknown> | null = null;
  if (item.id) {
    const { data: prev } = await client.sb
      .from('helplines')
      .select('title, title_bn, number, category')
      .eq('id', item.id)
      .maybeSingle();
    if (prev) previousValue = prev as Record<string, unknown>;
  }
  const query = item.id
    ? client.sb.from('helplines').update(payload).eq('id', item.id).select().single()
    : client.sb.from('helplines').insert(payload).select().single();
  const { data, error } = await query;
  if (error) return mapError(error);

  await recordAdminAuditLog({
    action: meta.actionOverride || (item.id ? 'helpline_updated' : 'helpline_created'),
    targetTable: 'public.helplines',
    targetId: (data as Helpline).id,
    previousValue,
    newValue: payload,
    reason: meta.reason ?? '',
    adminEmail: meta.adminEmail,
    adminRole: meta.adminRole,
  });
  return { ok: true, data: data as Helpline };
}

export async function deleteHelplineAdmin(
  id: string,
  meta: { adminEmail: string; adminRole: string }
): Promise<AdminServiceResult<true>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { data: prev } = await client.sb
    .from('helplines')
    .select('title, title_bn, number, category')
    .eq('id', id)
    .maybeSingle();
  const { error } = await client.sb.from('helplines').delete().eq('id', id);
  if (error) return mapError(error);
  await recordAdminAuditLog({
    action: 'helpline_deleted',
    targetTable: 'public.helplines',
    targetId: id,
    previousValue: (prev as Record<string, unknown> | null) ?? null,
    adminEmail: meta.adminEmail,
    adminRole: meta.adminRole,
  });
  return { ok: true, data: true };
}

// ---------------------------------------------------------------------------
// 8. Advertisements & Placements
// ---------------------------------------------------------------------------
export async function fetchAdsAdmin(): Promise<AdminServiceResult<AdPlacement[]>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { data, error } = await client.sb.from('ads').select('*').order('created_at', { ascending: false });
  if (error) return mapError(error);
  return { ok: true, data: (data ?? []) as AdPlacement[] };
}

export async function upsertAdAdmin(
  item: Omit<AdPlacement, 'id'> & { id?: string },
  meta: { adminEmail: string; adminRole: string; reason?: string; actionOverride?: string }
): Promise<AdminServiceResult<AdPlacement>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const safeTarget = sanitizeAdminSafeUrl(item.target_url, true);
  if (!safeTarget) {
    return { ok: false, errorCode: 'VALIDATION_ERROR', message: 'Enter a valid http(s) or relative /path target URL.' };
  }
  const rawImage = (item.image_url ?? '').trim();
  const safeImage = rawImage ? sanitizeAdminSafeUrl(rawImage, true) : '';
  if (rawImage && !safeImage) {
    return { ok: false, errorCode: 'VALIDATION_ERROR', message: 'Enter a valid http(s) or relative /path image URL.' };
  }
  const payload = {
    title: (item.title ?? '').trim(),
    description: (item.description ?? '').trim(),
    image_url: safeImage,
    target_url: safeTarget,
    placement: item.placement,
    is_active: item.is_active,
  };
  let previousValue: Record<string, unknown> | null = null;
  if (item.id) {
    const { data: prev } = await client.sb
      .from('ads')
      .select('title, description, image_url, target_url, placement, is_active')
      .eq('id', item.id)
      .maybeSingle();
    if (prev) previousValue = prev as Record<string, unknown>;
  }
  const query = item.id
    ? client.sb.from('ads').update(payload).eq('id', item.id).select().single()
    : client.sb.from('ads').insert(payload).select().single();
  const { data, error } = await query;
  if (error) return mapError(error);

  clearLiveAdsCache();
  await recordAdminAuditLog({
    action: meta.actionOverride || (item.id ? 'ad_updated' : 'ad_created'),
    targetTable: 'public.ads',
    targetId: (data as AdPlacement).id,
    previousValue,
    newValue: payload,
    reason: meta.reason ?? '',
    adminEmail: meta.adminEmail,
    adminRole: meta.adminRole,
  });
  return { ok: true, data: data as AdPlacement };
}

const ALLOWED_AD_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);
const MAX_AD_IMAGE_BYTES = 3 * 1024 * 1024;

export async function uploadAdImageAdmin(file: File): Promise<AdminServiceResult<{ publicUrl: string; path: string }>> {
  const client = ensureClient();
  if (!client.ok) return client.res;

  if (!ALLOWED_AD_IMAGE_TYPES.has(file.type)) {
    return {
      ok: false,
      errorCode: 'VALIDATION_ERROR',
      message: 'Only JPG, PNG, WebP, or GIF images are supported.',
    };
  }
  if (file.size <= 0 || file.size > MAX_AD_IMAGE_BYTES) {
    return {
      ok: false,
      errorCode: 'VALIDATION_ERROR',
      message: 'Image size must be under 3 MB.',
    };
  }

  const extMap: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
  };
  const ext = extMap[file.type] ?? 'png';
  const safeBase = file.name
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'banner';
  const path = `banners/${Date.now()}-${safeBase}.${ext}`;

  const { error } = await client.sb.storage
    .from('ads')
    .upload(path, file, {
      cacheControl: '3600',
      contentType: file.type,
      upsert: false,
    });

  if (error) return mapError(error);

  const { data } = client.sb.storage.from('ads').getPublicUrl(path);
  if (!data?.publicUrl) {
    return {
      ok: false,
      errorCode: 'ERROR',
      message: 'Uploaded image but could not generate its public URL.',
    };
  }
  return { ok: true, data: { publicUrl: data.publicUrl, path } };
}

export async function deleteAdAdmin(
  id: string,
  meta: { adminEmail: string; adminRole: string }
): Promise<AdminServiceResult<true>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { data: prev } = await client.sb
    .from('ads')
    .select('title, description, image_url, target_url, placement, is_active')
    .eq('id', id)
    .maybeSingle();
  const { error } = await client.sb.from('ads').delete().eq('id', id);
  if (error) return mapError(error);
  clearLiveAdsCache();
  await recordAdminAuditLog({
    action: 'ad_deleted',
    targetTable: 'public.ads',
    targetId: id,
    previousValue: (prev as Record<string, unknown> | null) ?? null,
    adminEmail: meta.adminEmail,
    adminRole: meta.adminRole,
  });
  return { ok: true, data: true };
}

export async function fetchEntityHistory(params: {
  targetTable: string;
  targetId?: string;
  actionPrefix?: string;
  limit?: number;
}): Promise<AdminServiceResult<AdminAuditLog[]>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  let query = client.sb
    .from('admin_audit_logs')
    .select('*')
    .eq('target_table', params.targetTable)
    .order('created_at', { ascending: false })
    .limit(Math.min(120, Math.max(10, params.limit ?? 60)));

  if (params.targetId) {
    query = query.eq('target_id', params.targetId);
  }
  if (params.actionPrefix) {
    query = query.ilike('action', `${params.actionPrefix.replace(/[%,()]/g, '')}%`);
  }

  const { data, error } = await query;
  if (error) return mapError(error);
  return { ok: true, data: (data ?? []) as AdminAuditLog[] };
}

// ---------------------------------------------------------------------------
// 9. Support Tickets & Internal Notes
// ---------------------------------------------------------------------------
export async function fetchSupportTickets(params?: {
  category?: string;
  status?: string;
  openOnly?: boolean;
}): Promise<AdminServiceResult<SupportTicket[]>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  let query = client.sb
    .from('support_tickets')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(250);
  if (params?.category === 'group_support') {
    query = query.in('category', ['support', 'contact']);
  } else if (params?.category === 'group_feedback') {
    query = query.in('category', ['feedback', 'feature_request']);
  } else if (params?.category && params.category !== 'all') {
    query = query.eq('category', params.category);
  }
  if (params?.openOnly) query = query.not('status', 'in', '(resolved,closed)');
  else if (params?.status && params.status !== 'all') query = query.eq('status', params.status);
  const { data, error } = await query;
  if (error) return mapError(error);
  return { ok: true, data: (data ?? []) as SupportTicket[] };
}

export async function fetchAdminSupportCounts(): Promise<AdminServiceResult<AdminSupportCounts>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { data, error } = await client.sb
    .from('support_tickets')
    .select('category, status')
    .not('status', 'in', '(resolved,closed)')
    .limit(500);
  if (error) return mapError(error);
  return {
    ok: true,
    data: computeAdminSupportCounts(
      (data ?? []) as Array<{ category: SupportTicket['category']; status: SupportTicketStatus }>
    ),
  };
}

export async function updateSupportTicket(
  params: {
    id: string;
    status: SupportTicketStatus;
    priority: SupportTicketPriority;
    admin_response: string;
  },
  meta: { adminEmail: string; adminRole: string }
): Promise<AdminServiceResult<SupportTicket>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { data: sess } = await client.sb.auth.getSession();
  const { data: existingRow } = await client.sb
    .from('support_tickets')
    .select('status, priority, admin_response, resolved_by, resolved_at')
    .eq('id', params.id)
    .maybeSingle();

  const resolved = params.status === 'resolved' || params.status === 'closed';
  const wasResolved =
    existingRow?.status === 'resolved' || existingRow?.status === 'closed';
  const trimmedResponse = params.admin_response.trim().slice(0, 2500);
  const { data, error } = await client.sb
    .from('support_tickets')
    .update({
      status: params.status,
      priority: params.priority,
      admin_response: trimmedResponse,
      resolved_by: resolved
        ? wasResolved && existingRow?.resolved_by
          ? existingRow.resolved_by
          : sess.session?.user?.id ?? null
        : null,
      resolved_at: resolved
        ? wasResolved && existingRow?.resolved_at
          ? existingRow.resolved_at
          : new Date().toISOString()
        : null,
    })
    .eq('id', params.id)
    .select()
    .single();
  if (error) return mapError(error);

  await recordAdminAuditLog({
    action: 'support_ticket_updated',
    targetTable: 'public.support_tickets',
    targetId: params.id,
    previousValue: existingRow
      ? {
          status: existingRow.status,
          priority: existingRow.priority,
          has_response: Boolean(String(existingRow.admin_response ?? '').trim()),
        }
      : undefined,
    newValue: {
      status: params.status,
      priority: params.priority,
      has_response: Boolean(trimmedResponse),
    },
    adminEmail: meta.adminEmail,
    adminRole: meta.adminRole,
  });
  return { ok: true, data: data as SupportTicket };
}

export async function fetchTicketNotes(ticketId: string): Promise<AdminServiceResult<SupportTicketNote[]>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { data, error } = await client.sb
    .from('support_ticket_notes')
    .select('*')
    .eq('ticket_id', ticketId)
    .order('created_at', { ascending: false });
  if (error) return mapError(error);
  return { ok: true, data: (data ?? []) as SupportTicketNote[] };
}

export async function addTicketNote(
  params: { ticketId: string; note: string },
  meta: { adminEmail: string; adminRole: string }
): Promise<AdminServiceResult<SupportTicketNote>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const trimmedNote = params.note.trim().slice(0, 1500);
  if (!trimmedNote) return { ok: false, errorCode: 'VALIDATION_ERROR', message: 'Note cannot be empty.' };
  const { data: sess } = await client.sb.auth.getSession();
  const uid = sess.session?.user?.id;
  if (!uid) return { ok: false, errorCode: 'UNAUTHORIZED', message: 'Not signed in' };

  const { data, error } = await client.sb
    .from('support_ticket_notes')
    .insert({
      ticket_id: params.ticketId,
      admin_id: uid,
      admin_email: meta.adminEmail,
      note: trimmedNote,
    })
    .select()
    .single();
  if (error) return mapError(error);
  return { ok: true, data: data as SupportTicketNote };
}

// ---------------------------------------------------------------------------
// 10. Audit Logs, Admin Roles & System Health
// ---------------------------------------------------------------------------
export async function fetchAuditLogs(params?: {
  action?: string;
  result?: string;
  search?: string;
  limit?: number;
}): Promise<AdminServiceResult<AdminAuditLog[]>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  let query = client.sb
    .from('admin_audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(Math.min(200, params?.limit ?? 100));

  if (params?.action && params.action !== 'all') {
    query = query.ilike('action', `%${params.action.replace(/[%,()]/g, '')}%`);
  }
  if (params?.result && params.result !== 'all') {
    query = query.eq('result', params.result);
  }
  if (params?.search?.trim()) {
    const safe = params.search.trim().replace(/[%,()]/g, '');
    query = query.or(`action.ilike.%${safe}%,admin_email.ilike.%${safe}%,target_id.ilike.%${safe}%,reason.ilike.%${safe}%`);
  }
  const { data, error } = await query;
  if (error) return mapError(error);
  return { ok: true, data: (data ?? []) as AdminAuditLog[] };
}

export async function fetchAdminRoleRecords(): Promise<AdminServiceResult<AdminRoleRecord[]>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { data, error } = await client.sb.from('admin_roles').select('*').order('created_at', { ascending: true });
  if (error) return mapError(error);

  const ids = (data ?? []).map((r) => r.user_id as string);
  const emailMap = new Map<string, string>();
  if (ids.length > 0) {
    const { data: userRows } = await client.sb.from('users').select('id, email').in('id', ids);
    for (const u of userRows ?? []) emailMap.set(u.id as string, u.email as string);
  }
  return {
    ok: true,
    data: (data ?? []).map((r) => ({
      ...(r as AdminRoleRecord),
      email: emailMap.get(r.user_id as string),
    })),
  };
}

export async function assignAdminRoleByEmail(params: {
  email: string;
  adminRole: AdminRole;
  notes: string;
  isActive: boolean;
  meta: { adminEmail: string; adminRole: string };
}): Promise<AdminServiceResult<AdminRoleRecord>> {
  const client = ensureClient();
  if (!client.ok) return client.res;

  const { data: targetUser, error: userErr } = await client.sb
    .from('users')
    .select('id, email')
    .ilike('email', params.email.trim())
    .maybeSingle();
  if (userErr) return mapError(userErr);
  if (!targetUser) {
    return { ok: false, errorCode: 'VALIDATION_ERROR', message: 'No registered user found with that email.' };
  }

  const { data: sess } = await client.sb.auth.getSession();
  const { data, error } = await client.sb
    .from('admin_roles')
    .upsert(
      {
        user_id: targetUser.id,
        admin_role: params.adminRole,
        is_active: params.isActive,
        assigned_by: sess.session?.user?.id ?? null,
        notes: params.notes.trim(),
      },
      { onConflict: 'user_id' }
    )
    .select()
    .single();
  if (error) return mapError(error);

  await recordAdminAuditLog({
    action: 'admin_role_updated',
    targetTable: 'public.admin_roles',
    targetId: targetUser.id as string,
    newValue: { email: targetUser.email, admin_role: params.adminRole, is_active: params.isActive },
    reason: params.notes.trim(),
    adminEmail: params.meta.adminEmail,
    adminRole: params.meta.adminRole,
  });
  return { ok: true, data: { ...(data as AdminRoleRecord), email: targetUser.email as string } };
}

export async function fetchSystemErrorLogs(): Promise<AdminServiceResult<SystemErrorLog[]>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { data, error } = await client.sb
    .from('system_error_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) return mapError(error);
  return { ok: true, data: (data ?? []) as SystemErrorLog[] };
}

const MONITORED_TABLES = [
  'users',
  'profiles',
  'companies',
  'grades',
  'attendance',
  'overtime',
  'leaves',
  'pay_slips',
  'notifications',
  'helplines',
  'ads',
  'ad_events',
  'admin_roles',
  'admin_audit_logs',
  'app_settings',
  'app_feature_flags',
  'content_items',
  'support_tickets',
  'account_deletion_requests',
  'platform_holidays',
  'platform_designations',
  'system_error_logs',
];

export async function runSystemHealthCheck(): Promise<SystemHealthReport> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      supabaseConfigured: false,
      connected: false,
      authReachable: false,
      latencyMs: null,
      checkedAt: new Date().toISOString(),
      tables: [],
    };
  }

  const start = performance.now();
  const { error: authErr } = await supabase.auth.getSession();
  const latencyMs = Math.round(performance.now() - start);

  const checks: TableHealthCheck[] = await Promise.all(
    MONITORED_TABLES.map(async (table) => {
      const { count, error } = await supabase!
        .from(table)
        .select('*', { count: 'exact', head: true });
      if (!error) {
        return { table, exists: true, accessible: true, rowCount: count ?? 0 };
      }
      if (isMissingRelationError(error)) {
        return { table, exists: false, accessible: false, rowCount: null, error: 'Migration pending' };
      }
      return { table, exists: true, accessible: false, rowCount: null, error: error.message };
    })
  );

  const anyConnected = checks.some((c) => c.accessible);
  return {
    supabaseConfigured: true,
    connected: anyConnected,
    authReachable: !authErr,
    latencyMs,
    checkedAt: new Date().toISOString(),
    tables: checks,
  };
}

// ---------------------------------------------------------------------------
// 11. Migration 022 Upgrades: Ad Analytics, Retention Analytics, Support SLA/Bulk,
//     Account Deletion Queue & Bulk User Tools
// ---------------------------------------------------------------------------
export async function fetchAdAnalytics(days = 30): Promise<AdminServiceResult<AdAnalyticsSummary>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { data, error } = await client.sb.rpc('admin_get_ad_analytics', { p_days: days });
  if (error) return mapError(error);
  return { ok: true, data: data as AdAnalyticsSummary };
}

export async function fetchAnalyticsSummary(days = 30): Promise<AdminServiceResult<AdminAnalyticsSummary>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { data, error } = await client.sb.rpc('admin_get_analytics_summary', { p_days: days });
  if (error) return mapError(error);
  return { ok: true, data: data as AdminAnalyticsSummary };
}

export async function assignSupportTicket(
  params: {
    id: string;
    assignedTo: string | null;
    assignedEmail: string;
    slaTargetHours?: number;
  },
  meta: { adminEmail: string; adminRole: string }
): Promise<AdminServiceResult<SupportTicket>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const patch: Record<string, unknown> = {
    assigned_to: params.assignedTo,
    assigned_email: params.assignedTo ? params.assignedEmail : '',
  };
  if (typeof params.slaTargetHours === 'number' && Number.isFinite(params.slaTargetHours)) {
    patch.sla_target_hours = Math.max(1, Math.min(720, Math.round(params.slaTargetHours)));
  }

  const { data, error } = await client.sb
    .from('support_tickets')
    .update(patch)
    .eq('id', params.id)
    .select()
    .single();
  if (error) return mapError(error);

  await recordAdminAuditLog({
    action: params.assignedTo ? 'support_ticket_assigned' : 'support_ticket_unassigned',
    targetTable: 'public.support_tickets',
    targetId: params.id,
    newValue: patch,
    adminEmail: meta.adminEmail,
    adminRole: meta.adminRole,
  });
  return { ok: true, data: data as SupportTicket };
}

export async function bulkUpdateSupportTickets(
  params: {
    ids: string[];
    status?: SupportTicketStatus;
    assignedTo?: string | null;
    assignedEmail?: string;
  },
  meta: { adminEmail: string; adminRole: string }
): Promise<AdminServiceResult<{ updatedCount: number }>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const uniqueIds = Array.from(new Set(params.ids.filter(Boolean)));
  if (uniqueIds.length === 0) {
    return { ok: false, errorCode: 'VALIDATION_ERROR', message: 'Select at least one ticket.' };
  }

  const patch: Record<string, unknown> = {};
  if (params.status) {
    patch.status = params.status;
    if (params.status === 'resolved' || params.status === 'closed') {
      const { data: sess } = await client.sb.auth.getSession();
      patch.resolved_by = sess.session?.user?.id ?? null;
      patch.resolved_at = new Date().toISOString();
    } else {
      patch.resolved_by = null;
      patch.resolved_at = null;
    }
  }
  if (params.assignedTo !== undefined) {
    patch.assigned_to = params.assignedTo;
    patch.assigned_email = params.assignedTo ? (params.assignedEmail ?? '') : '';
  }

  const { error } = await client.sb.from('support_tickets').update(patch).in('id', uniqueIds);
  if (error) return mapError(error);

  await recordAdminAuditLog({
    action: 'support_tickets_bulk_updated',
    targetTable: 'public.support_tickets',
    targetId: `${uniqueIds.length} tickets`,
    newValue: { ids: uniqueIds.slice(0, 20), ...patch },
    adminEmail: meta.adminEmail,
    adminRole: meta.adminRole,
  });
  return { ok: true, data: { updatedCount: uniqueIds.length } };
}

export async function fetchAccountDeletionRequests(
  statusFilter: 'all' | DeletionRequestStatus = 'all'
): Promise<AdminServiceResult<AccountDeletionRequestRecord[]>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  let query = client.sb
    .from('account_deletion_requests')
    .select('id, user_id, public_id, user_email, reason, status, created_at, updated_at')
    .order('created_at', { ascending: false })
    .limit(200);
  if (statusFilter !== 'all') {
    query = query.eq('status', statusFilter);
  }
  const { data, error } = await query;
  if (error) return mapError(error);
  return { ok: true, data: (data ?? []) as AccountDeletionRequestRecord[] };
}

export async function updateAccountDeletionRequestStatus(
  params: {
    id: string;
    status: DeletionRequestStatus;
    reason?: string;
  },
  meta: { adminEmail: string; adminRole: string }
): Promise<AdminServiceResult<AccountDeletionRequestRecord>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  const { data: prev } = await client.sb
    .from('account_deletion_requests')
    .select('status')
    .eq('id', params.id)
    .maybeSingle();

  const { data, error } = await client.sb
    .from('account_deletion_requests')
    .update({ status: params.status, updated_at: new Date().toISOString() })
    .eq('id', params.id)
    .select('id, user_id, public_id, user_email, reason, status, created_at, updated_at')
    .single();
  if (error) return mapError(error);

  await recordAdminAuditLog({
    action: 'account_deletion_request_updated',
    targetTable: 'public.account_deletion_requests',
    targetId: params.id,
    previousValue: prev ? { status: prev.status } : null,
    newValue: { status: params.status },
    reason: params.reason ?? '',
    adminEmail: meta.adminEmail,
    adminRole: meta.adminRole,
  });
  return { ok: true, data: data as AccountDeletionRequestRecord };
}

export async function bulkSetAdminUserStatus(params: {
  targetUserIds: string[];
  isBanned: boolean;
  reason: string;
}): Promise<AdminServiceResult<{ succeeded: number; failed: number; errors: string[] }>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  let succeeded = 0;
  let failed = 0;
  const errors: string[] = [];

  for (const targetUserId of params.targetUserIds) {
    const res = await setAdminUserStatus({
      targetUserId,
      isBanned: params.isBanned,
      reason: params.reason,
    });
    if (res.ok) succeeded += 1;
    else {
      failed += 1;
      if (res.message && errors.length < 3) errors.push(res.message);
    }
  }

  return { ok: true, data: { succeeded, failed, errors } };
}

export interface SupportTicketAttachment {
  name: string;
  path: string;
  signedUrl: string;
  sizeBytes?: number;
}

const SAFE_SEGMENT_RE = /^[a-zA-Z0-9._-]+$/;

/**
 * Lists and signs private screenshot attachments uploaded by a worker for a ticket
 * under `support-attachments/<userId>/<ticketId>/`. Requires Migration 021 RLS.
 */
export async function fetchTicketAttachments(params: {
  userId: string | null | undefined;
  ticketId: string;
}): Promise<AdminServiceResult<SupportTicketAttachment[]>> {
  const client = ensureClient();
  if (!client.ok) return client.res;
  if (!params.userId || !SAFE_SEGMENT_RE.test(params.userId) || !SAFE_SEGMENT_RE.test(params.ticketId)) {
    return { ok: true, data: [] };
  }

  const folder = `${params.userId}/${params.ticketId}`;
  const { data: objects, error: listErr } = await client.sb.storage
    .from('support-attachments')
    .list(folder, { limit: 10, sortBy: { column: 'name', order: 'asc' } });

  if (listErr) {
    const msg = String(listErr.message ?? '').toLowerCase();
    if (msg.includes('bucket') || msg.includes('not found')) {
      return { ok: true, data: [] };
    }
    return mapError(listErr);
  }

  const files = (objects ?? []).filter(
    (obj) =>
      Boolean(obj.name) &&
      !obj.name.startsWith('.') &&
      obj.name !== '.emptyFolderPlaceholder' &&
      !obj.name.includes('/') &&
      !obj.name.includes('..')
  );
  if (files.length === 0) return { ok: true, data: [] };

  const results: SupportTicketAttachment[] = [];
  for (const obj of files) {
    const path = `${folder}/${obj.name}`;
    const { data: signed, error: signErr } = await client.sb.storage
      .from('support-attachments')
      .createSignedUrl(path, 3600);
    if (signErr || !signed?.signedUrl) continue;
    if (!/^https?:\/\//i.test(signed.signedUrl)) continue;
    results.push({
      name: obj.name,
      path,
      signedUrl: signed.signedUrl,
      sizeBytes: typeof obj.metadata?.size === 'number' ? obj.metadata.size : undefined,
    });
  }

  return { ok: true, data: results };
}

