export type AdminRole =
  | 'super_admin'
  | 'admin'
  | 'support_admin'
  | 'content_manager'
  | 'auditor';

export interface AdminContextState {
  isAdmin: boolean;
  adminRole: AdminRole | null;
  isBanned: boolean;
  email: string | null;
  userId: string | null;
  migrationReady: boolean;
}

export interface AdminServiceResult<T> {
  ok: boolean;
  data?: T;
  errorCode?:
    | 'NOT_CONFIGURED'
    | 'MIGRATION_REQUIRED'
    | 'UNAUTHORIZED'
    | 'VALIDATION_ERROR'
    | 'NETWORK_ERROR'
    | 'ERROR';
  message?: string;
}

export interface RegistrationSeriesPoint {
  day: string;
  count: number;
}

export interface PlatformStats {
  total_users: number;
  active_users: number;
  banned_users: number;
  new_users_7d: number;
  new_users_30d: number;
  total_attendance: number;
  total_overtime: number;
  total_leaves: number;
  total_payslips: number;
  total_companies: number;
  total_helplines: number;
  active_ads: number;
  open_tickets: number;
  global_notifications: number;
  registration_series: RegistrationSeriesPoint[];
  collected_at: string;
}

export interface AdminUserSummary {
  id: string;
  email: string;
  public_id: string | null;
  role: 'worker' | 'admin';
  admin_role?: AdminRole | null;
  language_pref: 'bn' | 'en';
  is_banned: boolean;
  created_at: string;
  updated_at: string;
  full_name?: string;
  branch?: string;
  designation?: string;
  company_id?: string | null;
  profile_completed: boolean;
}

export interface AdminUserNote {
  id: string;
  target_user_id: string;
  admin_id: string | null;
  admin_email: string;
  note: string;
  created_at: string;
}

export interface AdminRoleRecord {
  user_id: string;
  admin_role: AdminRole;
  is_active: boolean;
  assigned_by: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
  email?: string;
}

export interface AdminAuditLog {
  id: string;
  admin_id: string | null;
  admin_email: string;
  admin_role: string;
  action: string;
  target_table: string;
  target_id: string;
  previous_value: Record<string, unknown> | null;
  new_value: Record<string, unknown> | null;
  reason: string;
  result: 'success' | 'denied' | 'failed';
  metadata: Record<string, unknown>;
  created_at: string;
}

export type AppSettingKey =
  | 'general'
  | 'branding'
  | 'registration'
  | 'maintenance'
  | 'attendance_defaults'
  | 'overtime_defaults'
  | 'leave_defaults'
  | 'ads_config'
  | 'app_version_policy';

export interface AppSettingRecord<T = Record<string, unknown>> {
  setting_key: AppSettingKey;
  value: T;
  is_public: boolean;
  updated_by: string | null;
  updated_at: string;
}

export interface AppFeatureFlag {
  feature_key: string;
  label_en: string;
  label_bn: string;
  description_en: string;
  description_bn: string;
  is_enabled: boolean;
  sort_order: number;
  updated_by: string | null;
  updated_at: string;
}

export type ContentItemType =
  | 'policy'
  | 'terms'
  | 'faq'
  | 'help'
  | 'info_hub'
  | 'notice'
  | 'guide';

export type ContentItemStatus = 'draft' | 'published' | 'archived';

export interface ContentItem {
  id: string;
  slug: string;
  content_type: ContentItemType;
  title_en: string;
  title_bn: string;
  body_en: string;
  body_bn: string;
  status: ContentItemStatus;
  version: number;
  updated_by: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export type SupportTicketCategory =
  | 'support'
  | 'feedback'
  | 'bug_report'
  | 'feature_request'
  | 'contact';

export type SupportTicketStatus =
  | 'new'
  | 'open'
  | 'in_progress'
  | 'waiting'
  | 'resolved'
  | 'closed';

export type SupportTicketPriority = 'low' | 'normal' | 'high' | 'urgent';

export interface SupportTicket {
  id: string;
  user_id: string | null;
  public_id: string | null;
  user_email: string;
  category: SupportTicketCategory;
  subject: string;
  message: string;
  status: SupportTicketStatus;
  priority: SupportTicketPriority;
  admin_response: string;
  resolved_by: string | null;
  resolved_at: string | null;
  assigned_to?: string | null;
  assigned_email?: string;
  first_responded_at?: string | null;
  sla_target_hours?: number;
  created_at: string;
  updated_at: string;
}

export interface SupportTicketNote {
  id: string;
  ticket_id: string;
  admin_id: string | null;
  admin_email: string;
  note: string;
  created_at: string;
}

export type PlatformHolidayType =
  | 'government_holiday'
  | 'festival_holiday'
  | 'factory_declared_holiday'
  | 'weekly_off'
  | 'alternative_holiday';

export interface PlatformHoliday {
  id: string;
  holiday_date: string;
  name_en: string;
  name_bn: string;
  holiday_type: PlatformHolidayType;
  is_paid: boolean;
  effective_year: number;
  source_ref: string;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface PlatformDesignation {
  id: string;
  designation_code: string;
  label_en: string;
  label_bn: string;
  default_grade_id: string;
  employment_category: 'worker' | 'employee';
  category_en: string;
  category_bn: string;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface SystemErrorLog {
  id: string;
  user_id: string | null;
  level: 'warn' | 'error' | 'fatal';
  source: string;
  message: string;
  route: string;
  app_version: string;
  created_at: string;
}

export interface TableHealthCheck {
  table: string;
  exists: boolean;
  accessible: boolean;
  rowCount: number | null;
  error?: string;
}

export interface SystemHealthReport {
  supabaseConfigured: boolean;
  connected: boolean;
  authReachable: boolean;
  latencyMs: number | null;
  checkedAt: string;
  tables: TableHealthCheck[];
}

export interface AdminGradeRecord {
  id: string;
  schedule_id: 'rmg-2026' | 'rmg-2023';
  grade_code: string;
  grade_name: string;
  grade_name_bn: string;
  basic_wage: number;
  house_rent: number;
  medical: number;
  conveyance: number;
  food: number;
  default_ot_rate: number;
}

export type NotificationTargetScope = 'global' | 'user' | 'company' | 'grade' | 'area';

export interface NotificationTargetFilter {
  user_label?: string;
  company_id?: string;
  company_name?: string;
  grade_code?: string;
  area?: string;
}

export interface AdAnalyticsRow {
  ad_id: string;
  impressions: number;
  clicks: number;
  ctr: number;
}

export interface AdAnalyticsSummary {
  days: number;
  totals: {
    impressions: number;
    clicks: number;
    ctr: number;
  };
  by_ad: AdAnalyticsRow[];
  collected_at: string;
}

export interface AnalyticsFeatureUsageItem {
  key: 'attendance' | 'overtime' | 'leaves' | 'payslips' | 'tickets' | 'disputes' | 'loans';
  count: number;
}

export interface AnalyticsBreakdownItem {
  label: string;
  count: number;
}

export interface AnalyticsDailyActivePoint {
  day: string;
  active_users: number;
}

export interface AdminAnalyticsSummary {
  days: number;
  dau: number;
  wau: number;
  mau: number;
  stickiness_pct: number;
  retention_ratio_pct: number;
  feature_usage: AnalyticsFeatureUsageItem[];
  grade_breakdown: AnalyticsBreakdownItem[];
  area_breakdown: AnalyticsBreakdownItem[];
  daily_active_series: AnalyticsDailyActivePoint[];
  collected_at: string;
}

export interface AppVersionPolicy {
  enabled: boolean;
  latest_version: string;
  min_supported_version: string;
  force_update: boolean;
  message_en: string;
  message_bn: string;
  update_url: string;
}

export type DeletionRequestStatus = 'pending' | 'processing' | 'completed' | 'cancelled';

export interface AccountDeletionRequestRecord {
  id: string;
  user_id: string;
  public_id: string | null;
  user_email: string;
  reason: string;
  status: DeletionRequestStatus;
  created_at: string;
  updated_at: string;
}

export interface NotificationTargetOptions {
  companies: Array<{ id: string; name: string; branches: string[] }>;
  grades: Array<{ grade_code: string; grade_name: string }>;
  areas: string[];
}
