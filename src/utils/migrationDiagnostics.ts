/**
 * Pure registry and diagnostic evaluators for Supabase SQL migrations.
 * Decoupled from browser/Supabase APIs so every classification rule is unit-testable.
 */

export type MigrationCategory = 'core' | 'payroll' | 'security' | 'admin' | 'operations';

export type MigrationProbeKind = 'table' | 'column' | 'rpc' | 'setting';

export interface MigrationProbeDef {
  id: string;
  kind: MigrationProbeKind;
  table?: string;
  column?: string;
  rpcName?: string;
  rpcArgs?: Record<string, unknown>;
  settingKey?: string;
  label: string;
}

export type MigrationRevisionCheckKey = 'migration_023_v2_ok';

export interface MigrationMeta {
  number: string;
  filename: string;
  titleEn: string;
  titleBn: string;
  summaryEn: string;
  summaryBn: string;
  category: MigrationCategory;
  required: boolean;
  dependsOn: string[];
  verifyMethod: 'direct_schema' | 'policy_only';
  manualVerifyNoteEn?: string;
  manualVerifyNoteBn?: string;
  revision?: number;
  updatedAt?: string;
  updateNoteEn?: string;
  updateNoteBn?: string;
  revisionCheckKey?: MigrationRevisionCheckKey;
  probes: MigrationProbeDef[];
}

export type ProbeOutcome = 'ok' | 'missing' | 'permission_denied' | 'error';

export interface MigrationProbeResult {
  id: string;
  kind: MigrationProbeKind;
  label: string;
  outcome: ProbeOutcome;
  detail?: string;
}

export type MigrationStatus =
  | 'applied'
  | 'outdated'
  | 'partial'
  | 'missing'
  | 'manual_verify'
  | 'error';

export interface MigrationDiagnosticResult {
  meta: MigrationMeta;
  status: MigrationStatus;
  passedCount: number;
  totalCount: number;
  missingItems: MigrationProbeResult[];
  errorItems: MigrationProbeResult[];
  probeResults: MigrationProbeResult[];
}

export interface MigrationDiagnosticsSummary {
  total: number;
  applied: number;
  outdated: number;
  partial: number;
  missing: number;
  manualVerify: number;
  error: number;
  actionNeeded: number;
  optionalPendingNumbers: string[];
  overallHealth: 'healthy' | 'attention' | 'critical';
  pendingNumbers: string[];
  nextRecommended: MigrationDiagnosticResult | null;
}

export const MIGRATION_STATUS_UPDATED_EVENT = 'betonhisab:migration-status-updated';

export interface MigrationStatusUpdatedDetail {
  pendingNumbers: string[];
}

export interface MigrationInspectorSnapshot {
  tables: Record<string, boolean>;
  columns: Record<string, boolean>;
  functions: Record<string, boolean>;
  triggers: Record<string, boolean>;
  app_settings_keys: string[];
  checks: {
    migration_010_ok: boolean;
    migration_014_ok: boolean;
    migration_016_ok: boolean;
    migration_019_bucket_ok: boolean;
    migration_020_ok: boolean;
    migration_021_ok: boolean;
    migration_022_constraint_ok: boolean;
    migration_023_v2_ok?: boolean;
    inspector_version?: number;
    grade_2023_count?: number;
    grade_2026_count?: number;
  };
  checked_at?: string;
}

/**
 * Complete ordered registry of all 22 SQL migration files in /supabase/migrations.
 * Note: 006 is intentionally absent in the repository history.
 */
export const MIGRATION_REGISTRY: readonly MigrationMeta[] = [
  {
    number: '001',
    filename: '20261210_001_core_auth_and_users.sql',
    titleEn: 'Core Auth & Users',
    titleBn: 'কোর অথ ও ইউজার টেবিল',
    summaryEn: 'Base extensions, enums, public.users table, signup trigger, and base RLS policies.',
    summaryBn: 'বেস এক্সটেনশন, enum, public.users টেবিল, সাইন-আপ ট্রিগার ও মূল RLS নীতি।',
    category: 'core',
    required: true,
    dependsOn: [],
    verifyMethod: 'direct_schema',
    probes: [{ id: 't:users', kind: 'table', table: 'users', label: 'public.users' }],
  },
  {
    number: '002',
    filename: '20261210_002_companies_and_wage_grades.sql',
    titleEn: 'Companies & Wage Grades',
    titleBn: 'কোম্পানি ও মজুরি গ্রেড',
    summaryEn: 'Creates public.companies and public.grades reference tables.',
    summaryBn: 'কোম্পানি/কারখানা এবং মজুরি গ্রেড রেফারেন্স টেবিল তৈরি করে।',
    category: 'core',
    required: true,
    dependsOn: ['001'],
    verifyMethod: 'direct_schema',
    probes: [
      { id: 't:companies', kind: 'table', table: 'companies', label: 'public.companies' },
      { id: 't:grades', kind: 'table', table: 'grades', label: 'public.grades' },
    ],
  },
  {
    number: '003',
    filename: '20261210_003_worker_profiles_and_preferences.sql',
    titleEn: 'Worker Profiles & Preferences',
    titleBn: 'কর্মী প্রোফাইল ও পছন্দসমূহ',
    summaryEn: 'Creates public.profiles (with photo_url, gender) and public.worker_preferences.',
    summaryBn: 'কর্মী প্রোফাইল (photo_url, gender সহ) ও worker_preferences টেবিল।',
    category: 'core',
    required: true,
    dependsOn: ['001', '002'],
    verifyMethod: 'direct_schema',
    probes: [
      { id: 't:profiles', kind: 'table', table: 'profiles', label: 'public.profiles' },
      { id: 't:worker_preferences', kind: 'table', table: 'worker_preferences', label: 'public.worker_preferences' },
      { id: 'c:profiles.photo_url', kind: 'column', table: 'profiles', column: 'photo_url', label: 'profiles.photo_url' },
      { id: 'c:profiles.gender', kind: 'column', table: 'profiles', column: 'gender', label: 'profiles.gender' },
    ],
  },
  {
    number: '004',
    filename: '20261210_004_attendance_overtime_and_payslips.sql',
    titleEn: 'Attendance, Overtime & PaySlips',
    titleBn: 'হাজিরা, ওভারটাইম ও পে-স্লিপ',
    summaryEn: 'Creates core worker payroll tables: attendance, overtime, and pay_slips.',
    summaryBn: 'হাজিরা, ওভারটাইম এবং পে-স্লিপ সংরক্ষণের মূল টেবিলগুলো।',
    category: 'payroll',
    required: true,
    dependsOn: ['001'],
    verifyMethod: 'direct_schema',
    probes: [
      { id: 't:attendance', kind: 'table', table: 'attendance', label: 'public.attendance' },
      { id: 't:overtime', kind: 'table', table: 'overtime', label: 'public.overtime' },
      { id: 't:pay_slips', kind: 'table', table: 'pay_slips', label: 'public.pay_slips' },
    ],
  },
  {
    number: '005',
    filename: '20261210_005_leaves_and_notifications.sql',
    titleEn: 'Leaves & Notifications',
    titleBn: 'ছুটি ও নোটিফিকেশন',
    summaryEn: 'Creates public.leaves and public.notifications tables.',
    summaryBn: 'ছুটির রেকর্ড এবং নোটিফিকেশন টেবিল তৈরি করে।',
    category: 'core',
    required: true,
    dependsOn: ['001'],
    verifyMethod: 'direct_schema',
    probes: [
      { id: 't:leaves', kind: 'table', table: 'leaves', label: 'public.leaves' },
      { id: 't:notifications', kind: 'table', table: 'notifications', label: 'public.notifications' },
    ],
  },
  {
    number: '007',
    filename: '20261210_007_infohub_helplines_and_ads.sql',
    titleEn: 'InfoHub, Helplines & Ads',
    titleBn: 'হেল্পলাইন ও বিজ্ঞাপন টেবিল',
    summaryEn: 'Creates public.helplines and public.ads tables.',
    summaryBn: 'হেল্পলাইন এবং বিজ্ঞাপন প্লেসমেন্টের মূল টেবিল তৈরি করে।',
    category: 'core',
    required: true,
    dependsOn: ['001'],
    verifyMethod: 'direct_schema',
    probes: [
      { id: 't:helplines', kind: 'table', table: 'helplines', label: 'public.helplines' },
      { id: 't:ads', kind: 'table', table: 'ads', label: 'public.ads' },
    ],
  },
  {
    number: '008',
    filename: '20261212_008_friday_duty_classification.sql',
    titleEn: 'Friday Duty Classification',
    titleBn: 'শুক্রবার ডিউটি শ্রেণিবিন্যাস',
    summaryEn: 'Adds duty_type, alternative_holiday_date, and OT entry method columns.',
    summaryBn: 'attendance ও overtime টেবিলে duty_type এবং OT এন্ট্রি মেথড কলাম যোগ করে।',
    category: 'payroll',
    required: true,
    dependsOn: ['004'],
    verifyMethod: 'direct_schema',
    probes: [
      { id: 'c:attendance.duty_type', kind: 'column', table: 'attendance', column: 'duty_type', label: 'attendance.duty_type' },
      { id: 'c:attendance.alternative_holiday_date', kind: 'column', table: 'attendance', column: 'alternative_holiday_date', label: 'attendance.alternative_holiday_date' },
      { id: 'c:overtime.duty_type', kind: 'column', table: 'overtime', column: 'duty_type', label: 'overtime.duty_type' },
      { id: 'c:overtime.overtime_entry_method', kind: 'column', table: 'overtime', column: 'overtime_entry_method', label: 'overtime.overtime_entry_method' },
    ],
  },
  {
    number: '009',
    filename: '20261218_009_leave_and_holiday_management.sql',
    titleEn: 'Leave & Holiday Management',
    titleBn: 'ছুটি ও সরকারি ছুটি ব্যবস্থাপনা',
    summaryEn: 'Expands leaves columns and adds leave_category_rules, leave_balance_adjustments, holiday_events, and leave_policy_settings.',
    summaryBn: 'ছুটির কলাম বিস্তার ও ৪টি ছুটি/হলিডে নিয়মাবলি টেবিল তৈরি করে।',
    category: 'payroll',
    required: true,
    dependsOn: ['005'],
    verifyMethod: 'direct_schema',
    probes: [
      { id: 'c:leaves.leave_year', kind: 'column', table: 'leaves', column: 'leave_year', label: 'leaves.leave_year' },
      { id: 'c:leaves.day_portion', kind: 'column', table: 'leaves', column: 'day_portion', label: 'leaves.day_portion' },
      { id: 't:leave_category_rules', kind: 'table', table: 'leave_category_rules', label: 'public.leave_category_rules' },
      { id: 't:leave_balance_adjustments', kind: 'table', table: 'leave_balance_adjustments', label: 'public.leave_balance_adjustments' },
      { id: 't:holiday_events', kind: 'table', table: 'holiday_events', label: 'public.holiday_events' },
      { id: 't:leave_policy_settings', kind: 'table', table: 'leave_policy_settings', label: 'public.leave_policy_settings' },
    ],
  },
  {
    number: '010',
    filename: '20261219_010_phase1_security_and_rls_hardening.sql',
    titleEn: 'Phase 1 Security & RLS Hardening',
    titleBn: 'সিকিউরিটি ও RLS হার্ডেনিং (ধাপ ১)',
    summaryEn: 'Hardens search_path on functions, locks is_admin() grants, and blocks privilege escalation.',
    summaryBn: 'ফাংশন search_path লক করে, is_admin() সুরক্ষিত করে ও প্রিভিলেজ এসকেলেশন বন্ধ করে।',
    category: 'security',
    required: true,
    dependsOn: ['001', '009'],
    verifyMethod: 'policy_only',
    manualVerifyNoteEn: 'Function grants & trigger hardening cannot be proven from the browser. Use the Verification SQL query in Supabase SQL Editor.',
    manualVerifyNoteBn: 'ফাংশন গ্র্যান্ট ও ট্রিগার হার্ডেনিং ব্রাউজার থেকে নিশ্চিত করা যায় না। নিচের Verification SQL দিয়ে Supabase-এ যাচাই করুন।',
    probes: [],
  },
  {
    number: '011',
    filename: '20261219_011_phase3_wage_schedule_and_category.sql',
    titleEn: 'Wage Schedule & Employment Category',
    titleBn: 'মজুরি তফসিল ও কর্মচারী শ্রেণি',
    summaryEn: 'Adds employment_category on profiles and legal_status, effective dates, and source_reference on grades.',
    summaryBn: 'profiles-এ employment_category এবং grades-এ legal_status/effective_from/source_reference যোগ করে।',
    category: 'payroll',
    required: true,
    dependsOn: ['002', '003'],
    verifyMethod: 'direct_schema',
    probes: [
      { id: 'c:profiles.employment_category', kind: 'column', table: 'profiles', column: 'employment_category', label: 'profiles.employment_category' },
      { id: 'c:grades.legal_status', kind: 'column', table: 'grades', column: 'legal_status', label: 'grades.legal_status' },
      { id: 'c:grades.effective_from', kind: 'column', table: 'grades', column: 'effective_from', label: 'grades.effective_from' },
      { id: 'c:grades.source_reference', kind: 'column', table: 'grades', column: 'source_reference', label: 'grades.source_reference' },
    ],
  },
  {
    number: '012',
    filename: '20261220_012_phase481_festival_compensation_inputs.sql',
    titleEn: 'Festival Compensation Inputs',
    titleBn: 'উৎসব ভাতা ইনপুট টেবিল',
    summaryEn: 'Creates public.festival_compensation_inputs for explicit bonus input tracking.',
    summaryBn: 'উৎসব ভাতা হিসাবের ইনপুট সংরক্ষণের জন্য festival_compensation_inputs টেবিল।',
    category: 'payroll',
    required: true,
    dependsOn: ['001'],
    verifyMethod: 'direct_schema',
    probes: [
      { id: 't:festival_compensation_inputs', kind: 'table', table: 'festival_compensation_inputs', label: 'public.festival_compensation_inputs' },
    ],
  },
  {
    number: '013',
    filename: '20261220_013_phase482_festival_comp_explicit_confirmations.sql',
    titleEn: 'Festival Explicit Confirmations',
    titleBn: 'উৎসব ভাতা নিশ্চিতকরণ কলাম',
    summaryEn: 'Adds da_status, adhoc_status, and food_grain_status columns to festival_compensation_inputs.',
    summaryBn: 'festival_compensation_inputs টেবিলে da_status, adhoc_status ও food_grain_status কলাম যোগ করে।',
    category: 'payroll',
    required: true,
    dependsOn: ['012'],
    verifyMethod: 'direct_schema',
    probes: [
      { id: 'c:fci.da_status', kind: 'column', table: 'festival_compensation_inputs', column: 'da_status', label: 'festival_compensation_inputs.da_status' },
      { id: 'c:fci.adhoc_status', kind: 'column', table: 'festival_compensation_inputs', column: 'adhoc_status', label: 'festival_compensation_inputs.adhoc_status' },
      { id: 'c:fci.food_grain_status', kind: 'column', table: 'festival_compensation_inputs', column: 'food_grain_status', label: 'festival_compensation_inputs.food_grain_status' },
    ],
  },
  {
    number: '014',
    filename: '20261221_014_phase10_rls_anon_is_admin_fix.sql',
    titleEn: 'RLS Anon is_admin() Fix',
    titleBn: 'অ্যানোনিমাস RLS is_admin() ফিক্স',
    summaryEn: 'Scopes admin RLS policies strictly TO authenticated so public/anon queries avoid permission errors.',
    summaryBn: 'অ্যাডমিন পলিসিগুলোকে TO authenticated-এ সীমিত করে যাতে anon রিকোয়েস্টে এরর না হয়।',
    category: 'security',
    required: true,
    dependsOn: ['010'],
    verifyMethod: 'policy_only',
    manualVerifyNoteEn: 'Policy target roles (TO authenticated) are only visible inside pg_policies via SQL Editor.',
    manualVerifyNoteBn: 'পলিসির টার্গেট রোল (TO authenticated) কেবল Supabase SQL Editor-এর pg_policies থেকে দেখা যায়।',
    probes: [],
  },
  {
    number: '015',
    filename: '20261222_015_betonhisab_public_user_id.sql',
    titleEn: 'BetonHisab Public User ID',
    titleBn: 'পাবলিক ইউজার আইডি সিস্টেম',
    summaryEn: 'Creates allocated_public_ids and adds unique public_id column to public.users.',
    summaryBn: 'ইউনিক পাবলিক ইউজার আইডি তৈরির টেবিল ও users.public_id কলাম যোগ করে।',
    category: 'core',
    required: true,
    dependsOn: ['001', '010'],
    verifyMethod: 'direct_schema',
    probes: [
      { id: 't:allocated_public_ids', kind: 'table', table: 'allocated_public_ids', label: 'public.allocated_public_ids' },
      { id: 'c:users.public_id', kind: 'column', table: 'users', column: 'public_id', label: 'users.public_id' },
    ],
  },
  {
    number: '016',
    filename: '20261223_016_sync_official_wage_grades.sql',
    titleEn: 'Sync Official Wage Grades',
    titleBn: 'সরকারি মজুরি গ্রেড সিঙ্ক',
    summaryEn: 'Idempotent upsert syncing public.grades with official 2023 RMG Gazette and Dec 2026 Draft Gazette.',
    summaryBn: '২০২৩ গেজেট ও ২০২৬ খসড়া গেজেট অনুযায়ী public.grades টেবিলের রেফারেন্স মান হালনাগাদ করে।',
    category: 'payroll',
    required: true,
    dependsOn: ['002', '011'],
    verifyMethod: 'policy_only',
    manualVerifyNoteEn: 'Idempotent reference data upsert — safe to re-run anytime. Confirm grade rows with Verification SQL.',
    manualVerifyNoteBn: 'এটি রেফারেন্স ডেটা আপসার্ট — যেকোনো সময় পুনরায় চালানো নিরাপদ। Verification SQL দিয়ে গ্রেড সারি যাচাই করুন।',
    probes: [],
  },
  {
    number: '017',
    filename: '20261223_017_effective_dated_compensation.sql',
    titleEn: 'Effective-Dated Compensation',
    titleBn: 'কার্যকর তারিখভিত্তিক রেট স্ন্যাপশট',
    summaryEn: 'Adds workplace_settings_versions and historical rate/provenance snapshot columns on overtime.',
    summaryBn: 'workplace_settings_versions টেবিল এবং overtime টেবিলে ঐতিহাসিক রেট ও প্রোভেন্যান্স স্ন্যাপশট কলাম যোগ করে।',
    category: 'payroll',
    required: true,
    dependsOn: ['004'],
    verifyMethod: 'direct_schema',
    probes: [
      { id: 't:workplace_settings_versions', kind: 'table', table: 'workplace_settings_versions', label: 'public.workplace_settings_versions' },
      { id: 'c:overtime.applied_hourly_ot_rate', kind: 'column', table: 'overtime', column: 'applied_hourly_ot_rate', label: 'overtime.applied_hourly_ot_rate' },
      { id: 'c:overtime.pure_ot_amount', kind: 'column', table: 'overtime', column: 'pure_ot_amount', label: 'overtime.pure_ot_amount' },
      { id: 'c:overtime.calculation_version', kind: 'column', table: 'overtime', column: 'calculation_version', label: 'overtime.calculation_version' },
    ],
  },
  {
    number: '018',
    filename: '20261224_018_super_admin_platform.sql',
    titleEn: 'Super Admin Platform (RBAC & Audit)',
    titleBn: 'সুপার অ্যাডমিন প্ল্যাটফর্ম (RBAC ও অডিট)',
    summaryEn: 'Creates admin_roles, admin_audit_logs, app_settings, feature flags, CMS, support tickets, holidays, designations, error logs, and admin RPCs.',
    summaryBn: 'অ্যাডমিন রোল, অডিট লগ, অ্যাপ সেটিংস, ফিচার ফ্ল্যাগ, CMS, সাপোর্ট টিকেট, ছুটি, পদবি, এরর লগ ও অ্যাডমিন RPC তৈরি করে।',
    category: 'admin',
    required: true,
    dependsOn: ['001', '015'],
    verifyMethod: 'direct_schema',
    probes: [
      { id: 't:admin_roles', kind: 'table', table: 'admin_roles', label: 'public.admin_roles' },
      { id: 't:admin_audit_logs', kind: 'table', table: 'admin_audit_logs', label: 'public.admin_audit_logs' },
      { id: 't:app_settings', kind: 'table', table: 'app_settings', label: 'public.app_settings' },
      { id: 't:app_feature_flags', kind: 'table', table: 'app_feature_flags', label: 'public.app_feature_flags' },
      { id: 't:content_items', kind: 'table', table: 'content_items', label: 'public.content_items' },
      { id: 't:support_tickets', kind: 'table', table: 'support_tickets', label: 'public.support_tickets' },
      { id: 't:support_ticket_notes', kind: 'table', table: 'support_ticket_notes', label: 'public.support_ticket_notes' },
      { id: 't:admin_user_notes', kind: 'table', table: 'admin_user_notes', label: 'public.admin_user_notes' },
      { id: 't:platform_holidays', kind: 'table', table: 'platform_holidays', label: 'public.platform_holidays' },
      { id: 't:platform_designations', kind: 'table', table: 'platform_designations', label: 'public.platform_designations' },
      { id: 't:system_error_logs', kind: 'table', table: 'system_error_logs', label: 'public.system_error_logs' },
      { id: 'rpc:get_my_admin_context', kind: 'rpc', rpcName: 'get_my_admin_context', label: 'rpc.get_my_admin_context()' },
      { id: 'rpc:admin_get_platform_stats', kind: 'rpc', rpcName: 'admin_get_platform_stats', label: 'rpc.admin_get_platform_stats()' },
      { id: 's:general', kind: 'setting', settingKey: 'general', label: 'app_settings:general' },
    ],
  },
  {
    number: '019',
    filename: '20261226_019_worker_platform_upgrades.sql',
    titleEn: 'Worker Platform Upgrades',
    titleBn: 'কর্মী প্ল্যাটফর্ম আপগ্রেড',
    summaryEn: 'Creates worker_loan_ledger, salary_disputes, push_subscriptions, account_deletion_requests, and optional support-attachments bucket.',
    summaryBn: 'লোন লেজার, বেতন অসঙ্গতি ট্র্যাকার, পুশ সাবস্ক্রিপশন ও অ্যাকাউন্ট ডিলিট রিকোয়েস্ট টেবিল (এবং ঐচ্ছিক support-attachments বাকেট)।',
    category: 'operations',
    required: true,
    dependsOn: ['001'],
    verifyMethod: 'direct_schema',
    probes: [
      { id: 't:worker_loan_ledger', kind: 'table', table: 'worker_loan_ledger', label: 'public.worker_loan_ledger' },
      { id: 't:salary_disputes', kind: 'table', table: 'salary_disputes', label: 'public.salary_disputes' },
      { id: 't:push_subscriptions', kind: 'table', table: 'push_subscriptions', label: 'public.push_subscriptions' },
      { id: 't:account_deletion_requests', kind: 'table', table: 'account_deletion_requests', label: 'public.account_deletion_requests' },
    ],
  },
  {
    number: '020',
    filename: '20261226_020_preserve_signup_language.sql',
    titleEn: 'Preserve Signup Language',
    titleBn: 'সাইন-আপের ভাষা সংরক্ষণ',
    summaryEn: 'Updates handle_new_auth_user() so English/Bengali choice at signup is preserved instead of resetting to bn.',
    summaryBn: 'handle_new_auth_user() ট্রিগার আপডেট করে যাতে সাইন-আপের সময় বেছে নেওয়া ভাষা সংরক্ষিত থাকে।',
    category: 'core',
    required: true,
    dependsOn: ['015'],
    verifyMethod: 'policy_only',
    manualVerifyNoteEn: 'Updates a trigger function body — confirm with the Verification SQL query in Supabase SQL Editor.',
    manualVerifyNoteBn: 'এটি ট্রিগার ফাংশনের কোড আপডেট করে — নিচের Verification SQL দিয়ে Supabase-এ যাচাই করুন।',
    probes: [],
  },
  {
    number: '021',
    filename: '20261226_021_admin_rls_deletion_and_attachments.sql',
    titleEn: 'Admin RLS for Deletions & Attachments',
    titleBn: 'ডিলিট কিউ ও অ্যাটাচমেন্ট অ্যাডমিন RLS',
    summaryEn: 'Grants authorized admins SELECT/UPDATE on account_deletion_requests and read access to support-attachments.',
    summaryBn: 'অ্যাডমিনদের জন্য account_deletion_requests ও support-attachments-এ সুরক্ষিত RLS নীতি যোগ করে।',
    category: 'security',
    required: true,
    dependsOn: ['018', '019'],
    verifyMethod: 'policy_only',
    manualVerifyNoteEn: 'RLS policies on deletion requests and storage bucket can only be verified via pg_policies in SQL Editor.',
    manualVerifyNoteBn: 'ডিলিট রিকোয়েস্ট ও স্টোরেজ বাকেটের RLS নীতি কেবল Supabase SQL Editor-এর pg_policies থেকে নিশ্চিত করা যায়।',
    probes: [],
  },
  {
    number: '022',
    filename: '20261226_022_admin_operations_upgrade.sql',
    titleEn: 'Admin Operations Upgrade',
    titleBn: 'অ্যাডমিন অপারেশনস আপগ্রেড',
    summaryEn: 'Adds targeted notifications, ad_events analytics, DAU/WAU/MAU retention RPC, support SLA/assignment columns, and app_version_policy seed.',
    summaryBn: 'টার্গেটেড নোটিফিকেশন, বিজ্ঞাপন অ্যানালিটিক্স (ad_events), DAU/WAU/MAU RPC, সাপোর্ট SLA ও app_version_policy যোগ করে।',
    category: 'admin',
    required: true,
    dependsOn: ['005', '007', '018'],
    verifyMethod: 'direct_schema',
    probes: [
      { id: 'c:notifications.target_scope', kind: 'column', table: 'notifications', column: 'target_scope', label: 'notifications.target_scope' },
      { id: 'c:notifications.target_filter', kind: 'column', table: 'notifications', column: 'target_filter', label: 'notifications.target_filter' },
      { id: 't:ad_events', kind: 'table', table: 'ad_events', label: 'public.ad_events' },
      { id: 'rpc:admin_get_ad_analytics', kind: 'rpc', rpcName: 'admin_get_ad_analytics', rpcArgs: { p_days: 1 }, label: 'rpc.admin_get_ad_analytics()' },
      { id: 'rpc:admin_get_analytics_summary', kind: 'rpc', rpcName: 'admin_get_analytics_summary', rpcArgs: { p_days: 7 }, label: 'rpc.admin_get_analytics_summary()' },
      { id: 'c:support_tickets.assigned_to', kind: 'column', table: 'support_tickets', column: 'assigned_to', label: 'support_tickets.assigned_to' },
      { id: 'c:support_tickets.first_responded_at', kind: 'column', table: 'support_tickets', column: 'first_responded_at', label: 'support_tickets.first_responded_at' },
      { id: 'c:support_tickets.sla_target_hours', kind: 'column', table: 'support_tickets', column: 'sla_target_hours', label: 'support_tickets.sla_target_hours' },
      { id: 's:app_version_policy', kind: 'setting', settingKey: 'app_version_policy', label: 'app_settings:app_version_policy' },
    ],
  },
  {
    number: '023',
    filename: '20261227_023_admin_migration_inspector.sql',
    titleEn: 'Server Migration Inspector RPC',
    titleBn: 'সার্ভার মাইগ্রেশন ইন্সপেক্টর RPC',
    summaryEn: 'Adds read-only admin_inspect_migrations() RPC so all 22 SQL files (including RLS, triggers, 016 grades, and 020 body) verify with 100% server accuracy.',
    summaryBn: 'রিড-অনলি admin_inspect_migrations() RPC যোগ করে যাতে RLS, ট্রিগার, ০১৬ গ্রেড ও ০২০ বডিসহ সব ২২টি SQL ১০০% সার্ভার থেকে যাচাই হয়।',
    category: 'admin',
    required: false,
    dependsOn: ['018'],
    verifyMethod: 'direct_schema',
    revision: 2,
    updatedAt: '2026-12-29',
    updateNoteEn:
      "Fixed Migration 020 check to inspect 'raw_user_meta_data' instead of 'language_pref', and added revision self-check (migration_023_v2_ok / inspector_version: 2) so outdated live SQL is detected automatically.",
    updateNoteBn:
      "মাইগ্রেশন 020-এর ভুল 'language_pref' চেক ঠিক করে 'raw_user_meta_data' যাচাই যুক্ত করা হয়েছে এবং সেলফ-চেক (migration_023_v2_ok / inspector_version: 2) যোগ করা হয়েছে যাতে পুরনো SQL স্বয়ংক্রিয়ভাবে ধরা পড়ে।",
    revisionCheckKey: 'migration_023_v2_ok',
    probes: [
      { id: 'rpc:admin_inspect_migrations', kind: 'rpc', rpcName: 'admin_inspect_migrations', label: 'rpc.admin_inspect_migrations()' },
    ],
  },
];

interface RawPostgrestError {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
}

/**
 * Classifies a PostgREST / PostgreSQL error honestly into missing vs permission vs generic error.
 * Never swallows errors or misclassifies network/auth failures as missing migrations.
 */
export function classifyPostgrestProbeError(error: RawPostgrestError | null | undefined): ProbeOutcome {
  if (!error) return 'ok';
  const code = String(error.code ?? '').toUpperCase();
  const msg = String(error.message ?? '').toLowerCase();

  // Missing relation / table / schema cache entry
  if (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    (msg.includes('relation') && msg.includes('does not exist'))
  ) {
    return 'missing';
  }

  // Missing column
  if (
    code === '42703' ||
    code === 'PGRST204' ||
    (msg.includes('could not find the') && msg.includes('column')) ||
    (msg.includes('column') && msg.includes('does not exist'))
  ) {
    return 'missing';
  }

  // Missing RPC / function
  if (
    code === '42883' ||
    code === 'PGRST202' ||
    msg.includes('could not find the function') ||
    (msg.includes('function') && msg.includes('does not exist'))
  ) {
    return 'missing';
  }

  // Permission / RLS / Auth denial — NOT a missing migration!
  if (
    code === '42501' ||
    code === 'PGRST301' ||
    msg.includes('permission denied') ||
    msg.includes('unauthorized') ||
    msg.includes('not authorized') ||
    msg.includes('jwt')
  ) {
    return 'permission_denied';
  }

  return 'error';
}

export function evaluateMigrationStatus(
  meta: MigrationMeta,
  probeResults: MigrationProbeResult[]
): MigrationDiagnosticResult {
  if (meta.verifyMethod === 'policy_only' || meta.probes.length === 0) {
    return {
      meta,
      status: 'manual_verify',
      passedCount: 0,
      totalCount: 0,
      missingItems: [],
      errorItems: [],
      probeResults,
    };
  }

  const passedCount = probeResults.filter((p) => p.outcome === 'ok').length;
  const missingItems = probeResults.filter((p) => p.outcome === 'missing');
  const errorItems = probeResults.filter(
    (p) => p.outcome === 'error' || p.outcome === 'permission_denied'
  );
  const totalCount = probeResults.length;

  let status: MigrationStatus;
  if (passedCount === totalCount) {
    status = 'applied';
  } else if (missingItems.length === totalCount) {
    status = 'missing';
  } else if (missingItems.length > 0) {
    status = 'partial';
  } else {
    status = 'error';
  }

  return {
    meta,
    status,
    passedCount,
    totalCount,
    missingItems,
    errorItems,
    probeResults,
  };
}

/**
 * Evaluates all migrations authoritatively from a single server-side
 * admin_inspect_migrations() catalog snapshot (zero guesswork, zero Manual state).
 */
export function evaluateFromInspectorSnapshot(
  snapshot: MigrationInspectorSnapshot
): MigrationDiagnosticResult[] {
  const settingsSet = new Set(snapshot.app_settings_keys ?? []);
  const isInspectorV2 = snapshot.checks?.migration_023_v2_ok === true;

  return MIGRATION_REGISTRY.map((meta) => {
    const probes: MigrationProbeResult[] = [];

    for (const p of meta.probes) {
      let ok = false;
      if (p.kind === 'table' && p.table) {
        ok = Boolean(snapshot.tables?.[p.table]);
      } else if (p.kind === 'column' && p.table && p.column) {
        ok = Boolean(snapshot.columns?.[`${p.table}.${p.column}`]);
      } else if (p.kind === 'rpc' && p.rpcName) {
        ok = Boolean(snapshot.functions?.[p.rpcName]);
      } else if (p.kind === 'setting' && p.settingKey) {
        ok = settingsSet.has(p.settingKey);
      }
      probes.push({
        id: p.id,
        kind: p.kind,
        label: p.label,
        outcome: ok ? 'ok' : 'missing',
        detail: ok ? 'Verified by PostgreSQL catalog' : 'Not found in PostgreSQL catalog',
      });
    }

    const basePassedCount = probes.filter((p) => p.outcome === 'ok').length;

    // Add authoritative server catalog checks for policy/trigger/data migrations
    if (meta.number === '010') {
      probes.push({
        id: 'chk:m010',
        kind: 'rpc',
        label: 'is_admin search_path & escalation guard',
        outcome: snapshot.checks.migration_010_ok ? 'ok' : 'missing',
      });
    } else if (meta.number === '014') {
      probes.push({
        id: 'chk:m014',
        kind: 'rpc',
        label: 'RLS policies scoped TO authenticated',
        outcome: snapshot.checks.migration_014_ok ? 'ok' : 'missing',
      });
    } else if (meta.number === '015') {
      probes.push({
        id: 'chk:m015_trg',
        kind: 'rpc',
        label: 'trg_assign_betonhisab_public_id',
        outcome: snapshot.triggers?.trg_assign_betonhisab_public_id ? 'ok' : 'missing',
      });
    } else if (meta.number === '016') {
      const c23 = snapshot.checks.grade_2023_count ?? 0;
      const c26 = snapshot.checks.grade_2026_count ?? 0;
      probes.push({
        id: 'chk:m016',
        kind: 'table',
        label: `grades (2023:${c23}, 2026:${c26})`,
        outcome: snapshot.checks.migration_016_ok ? 'ok' : 'missing',
      });
    } else if (meta.number === '018') {
      probes.push({
        id: 'chk:m018_audit_trg',
        kind: 'rpc',
        label: 'trg_prevent_audit_log_mutation',
        outcome: snapshot.triggers?.trg_prevent_audit_log_mutation ? 'ok' : 'missing',
      });
    } else if (meta.number === '019') {
      probes.push({
        id: 'chk:m019_bucket',
        kind: 'table',
        label: 'storage.support-attachments (optional)',
        outcome: snapshot.checks.migration_019_bucket_ok ? 'ok' : 'missing',
        detail: snapshot.checks.migration_019_bucket_ok
          ? 'Private bucket exists'
          : 'Optional bucket missing (deferred if migrating to Cloudflare)',
      });
    } else if (meta.number === '020') {
      probes.push({
        id: 'chk:m020',
        kind: 'rpc',
        label: 'handle_new_auth_user preserves language_pref',
        outcome: snapshot.checks.migration_020_ok ? 'ok' : 'missing',
        detail:
          !snapshot.checks.migration_020_ok && !isInspectorV2
            ? 'Outdated #023 v1 inspector running — re-run updated #023 (v2) to verify raw_user_meta_data accurately.'
            : undefined,
      });
    } else if (meta.number === '021') {
      probes.push({
        id: 'chk:m021',
        kind: 'rpc',
        label: 'Admin RLS (deletion queue & attachments)',
        outcome: snapshot.checks.migration_021_ok ? 'ok' : 'missing',
      });
    } else if (meta.number === '022') {
      probes.push(
        {
          id: 'chk:m022_chk',
          kind: 'setting',
          label: 'app_settings CHECK (app_version_policy)',
          outcome: snapshot.checks.migration_022_constraint_ok ? 'ok' : 'missing',
        },
        {
          id: 'chk:m022_trg',
          kind: 'rpc',
          label: 'trg_support_ticket_first_response',
          outcome: snapshot.triggers?.trg_support_ticket_first_response ? 'ok' : 'missing',
        }
      );
    }

    // Verify revision currency for already-installed migrations with a server revision check key.
    let isOutdatedRevision = false;
    if (meta.revisionCheckKey && basePassedCount > 0) {
      const revOk = snapshot.checks?.[meta.revisionCheckKey] === true;
      const revNum = meta.revision ?? 2;
      probes.push({
        id: `rev:${meta.number}:v${revNum}`,
        kind: 'rpc',
        label: `SQL revision v${revNum}`,
        outcome: revOk ? 'ok' : 'missing',
        detail: revOk
          ? `Latest v${revNum} verified by PostgreSQL catalog`
          : `Outdated SQL running in database — re-run updated ${meta.filename} (v${revNum})`,
      });
      if (!revOk) {
        isOutdatedRevision = true;
      }
    }

    const passedCount = probes.filter((p) => p.outcome === 'ok').length;
    const missingItems = probes.filter((p) => p.outcome === 'missing');
    const totalCount = probes.length;

    let status: MigrationStatus;
    if (passedCount === totalCount) {
      status = 'applied';
    } else if (isOutdatedRevision && passedCount > 0 && missingItems.length === 1) {
      status = 'outdated';
    } else if (missingItems.length === totalCount) {
      status = 'missing';
    } else {
      status = 'partial';
    }

    return {
      meta,
      status,
      passedCount,
      totalCount,
      missingItems,
      errorItems: [],
      probeResults: probes,
    };
  });
}

export function buildMigrationSummary(
  results: MigrationDiagnosticResult[]
): MigrationDiagnosticsSummary {
  let applied = 0;
  let outdated = 0;
  let partial = 0;
  let missing = 0;
  let manualVerify = 0;
  let error = 0;
  const pendingNumbers: string[] = [];
  const optionalPendingNumbers: string[] = [];
  let nextRecommended: MigrationDiagnosticResult | null = null;
  let hasCriticalPending = false;

  for (const r of results) {
    if (r.status === 'applied') applied += 1;
    else if (r.status === 'outdated') {
      outdated += 1;
      // An already-installed SQL file with a newer revision always requires update attention.
      pendingNumbers.push(r.meta.number);
      if (!nextRecommended) nextRecommended = r;
    } else if (r.status === 'partial') {
      partial += 1;
      if (r.meta.required) {
        pendingNumbers.push(r.meta.number);
        hasCriticalPending = true;
        if (!nextRecommended) nextRecommended = r;
      } else {
        optionalPendingNumbers.push(r.meta.number);
      }
    } else if (r.status === 'missing') {
      missing += 1;
      if (r.meta.required) {
        pendingNumbers.push(r.meta.number);
        hasCriticalPending = true;
        if (!nextRecommended) nextRecommended = r;
      } else {
        optionalPendingNumbers.push(r.meta.number);
      }
    } else if (r.status === 'manual_verify') {
      manualVerify += 1;
    } else {
      error += 1;
    }
  }

  const actionNeeded = pendingNumbers.length;
  const overallHealth: MigrationDiagnosticsSummary['overallHealth'] =
    hasCriticalPending ? 'critical' : outdated > 0 || error > 0 ? 'attention' : 'healthy';

  return {
    total: results.length,
    applied,
    outdated,
    partial,
    missing,
    manualVerify,
    error,
    actionNeeded,
    optionalPendingNumbers,
    overallHealth,
    pendingNumbers,
    nextRecommended,
  };
}

/**
 * Formats multiple SQL migration files into a single clean ordered SQL bundle
 * ready to paste into Supabase SQL Editor.
 */
export function formatPendingSqlBundle(
  items: Array<{ number: string; filename: string; sql: string }>
): string {
  const header = [
    '-- =============================================================================',
    '-- BetonHisab — Combined Pending Migrations Bundle',
    `-- Included (${items.length}): ${items.map((i) => i.number).join(', ')}`,
    '-- Paste and run in Supabase Dashboard -> SQL Editor',
    '-- All migrations are additive and designed to preserve existing user data.',
    '-- =============================================================================',
    '',
  ].join('\n');

  const body = items
    .map((item) =>
      [
        `-- -----------------------------------------------------------------------------`,
        `-- Migration ${item.number}: ${item.filename}`,
        `-- -----------------------------------------------------------------------------`,
        item.sql.trim(),
        '',
      ].join('\n')
    )
    .join('\n');

  return `${header}\n${body}`.trim() + '\n';
}

/**
 * Safe read-only SQL query for Supabase SQL Editor that confirms tables, columns,
 * RPC functions, triggers, RLS policies, and seeded app_settings rows — including
 * policy-only migrations (010, 014, 016, 020, 021).
 */
export function buildVerificationSqlQuery(): string {
  return `-- BetonHisab Read-Only Schema & Security Verification Query
-- Safe to run anytime (SELECT only — modifies zero data).

select 'table' as object_type, table_name as name, 'EXISTS' as status
from information_schema.tables
where table_schema = 'public'
  and table_name in (
    'users','companies','grades','profiles','worker_preferences',
    'attendance','overtime','pay_slips','leaves','notifications',
    'helplines','ads','ad_events','leave_category_rules',
    'leave_balance_adjustments','holiday_events','leave_policy_settings',
    'festival_compensation_inputs','allocated_public_ids',
    'workplace_settings_versions','admin_roles','admin_audit_logs',
    'app_settings','app_feature_flags','content_items','support_tickets',
    'support_ticket_notes','admin_user_notes','platform_holidays',
    'platform_designations','system_error_logs','worker_loan_ledger',
    'salary_disputes','push_subscriptions','account_deletion_requests'
  )

union all

select 'column' as object_type, table_name || '.' || column_name as name, 'EXISTS' as status
from information_schema.columns
where table_schema = 'public'
  and (table_name, column_name) in (
    ('users','public_id'),
    ('profiles','employment_category'),
    ('grades','legal_status'),
    ('attendance','duty_type'),
    ('overtime','applied_hourly_ot_rate'),
    ('overtime','calculation_version'),
    ('leaves','leave_year'),
    ('festival_compensation_inputs','da_status'),
    ('notifications','target_scope'),
    ('notifications','target_filter'),
    ('support_tickets','assigned_to'),
    ('support_tickets','first_responded_at'),
    ('support_tickets','sla_target_hours')
  )

union all

select 'function' as object_type, routine_name as name, 'EXISTS' as status
from information_schema.routines
where routine_schema = 'public'
  and routine_name in (
    'is_admin','has_admin_role','is_super_admin','get_my_admin_context',
    'admin_get_platform_stats','admin_set_user_status','handle_new_auth_user',
    'allocate_unique_betonhisab_public_id','assign_betonhisab_public_id',
    'prevent_user_privilege_escalation','prevent_admin_role_self_escalation',
    'prevent_audit_log_mutation','handle_updated_at','set_leave_holiday_updated_at',
    'record_ad_event','admin_get_ad_analytics','admin_get_analytics_summary',
    'handle_support_ticket_first_response','admin_inspect_migrations'
  )

union all

select 'migration_020_check' as object_type, 'handle_new_auth_user(language_pref)' as name,
  case when position('raw_user_meta_data' in pg_get_functiondef(p.oid)) > 0 then 'APPLIED' else 'OUTDATED' end as status
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'handle_new_auth_user'

union all

select 'migration_023_check' as object_type, 'admin_inspect_migrations(v2)' as name,
  case when position('migration_023_v2_ok' in pg_get_functiondef(p.oid)) > 0 then 'APPLIED (v2)' else 'OUTDATED (v1)' end as status
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'admin_inspect_migrations'

union all

select 'trigger' as object_type, c.relname || '.' || t.tgname as name, 'EXISTS' as status
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and not t.tgisinternal
  and t.tgname in (
    'trg_assign_betonhisab_public_id',
    'trg_prevent_user_privilege_escalation',
    'trg_prevent_admin_role_self_escalation',
    'trg_prevent_audit_log_mutation',
    'trg_support_ticket_first_response'
  )

union all

select 'storage_bucket' as object_type, id as name, case when public then 'PUBLIC' else 'PRIVATE' end as status
from storage.buckets
where id = 'support-attachments'

union all

select 'policy' as object_type, tablename || ': ' || policyname as name, array_to_string(roles, ',') as status
from pg_policies
where (schemaname = 'public' and tablename in ('account_deletion_requests','ad_events','companies','grades','ads','helplines'))
   or (schemaname = 'storage' and tablename = 'objects' and policyname like 'support_attachments%')

union all

select 'app_setting' as object_type, setting_key as name, 'SEEDED' as status
from public.app_settings

union all

select 'grade_rows' as object_type, 'public.grades' as name, count(*)::text || ' rows' as status
from public.grades

order by object_type, name;
`;
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

/**
 * Deterministic lightweight FNV-1a 32-bit hex fingerprint for SQL preview display.
 * Lets admins verify the exact revision text loaded in the panel.
 */
export function computeSqlContentFingerprint(sql: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < sql.length; i += 1) {
    hash ^= sql.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
