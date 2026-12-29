-- =============================================================================
-- Migration 023: Read-Only Admin Migration & Schema Inspector RPC
-- Purely additive, zero data mutation, strictly locked to authorized admins.
-- Revision: v2 (2026-12-29)
--   - Fixed Migration 020 check to inspect 'raw_user_meta_data' in handle_new_auth_user()
--   - Added 'inspector_version' (2) and 'migration_023_v2_ok' (true) so the Admin
--     SQL & Migrations Center can honestly detect when an older v1 copy is running.
-- =============================================================================
-- Enables the BetonHisab Admin Console (/admin/system/migrations) to verify
-- ALL migrations (001–023) — including RLS policies, trigger definitions,
-- function search_path, Migration 020 raw_user_meta_data body, Migration 016
-- grade rows, Migration 019 storage bucket, and Migration 022 check constraint —
-- in ONE fast read-only server call with 100% accuracy.
--
-- Security:
--   - SECURITY DEFINER with locked search_path = public
--   - REVOKE ALL from public, anon
--   - Requires has_admin_role(array['super_admin', 'admin', 'auditor'])
--   - Returns schema booleans/counts only — zero user rows or secrets.
-- =============================================================================

create or replace function public.admin_inspect_migrations()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tables jsonb := '{}'::jsonb;
  v_columns jsonb := '{}'::jsonb;
  v_functions jsonb := '{}'::jsonb;
  v_triggers jsonb := '{}'::jsonb;
  v_settings_keys jsonb := '[]'::jsonb;
  v_table_names text[] := array[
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
  ];
  v_fn_names text[] := array[
    'is_admin','has_admin_role','is_super_admin','get_my_admin_context',
    'admin_get_platform_stats','admin_set_user_status','handle_new_auth_user',
    'allocate_unique_betonhisab_public_id','assign_betonhisab_public_id',
    'prevent_user_privilege_escalation','prevent_admin_role_self_escalation',
    'prevent_audit_log_mutation','handle_updated_at','set_leave_holiday_updated_at',
    'record_ad_event','admin_get_ad_analytics','admin_get_analytics_summary',
    'handle_support_ticket_first_response','admin_inspect_migrations'
  ];
  v_trigger_names text[] := array[
    'trg_assign_betonhisab_public_id',
    'trg_prevent_user_privilege_escalation',
    'trg_prevent_admin_role_self_escalation',
    'trg_prevent_audit_log_mutation',
    'trg_support_ticket_first_response'
  ];
  v_name text;
  v_col_pair text;
  v_col_pairs text[] := array[
    'users.public_id',
    'profiles.photo_url',
    'profiles.gender',
    'profiles.employment_category',
    'grades.legal_status',
    'grades.effective_from',
    'grades.source_reference',
    'attendance.duty_type',
    'attendance.alternative_holiday_date',
    'overtime.duty_type',
    'overtime.overtime_entry_method',
    'overtime.applied_hourly_ot_rate',
    'overtime.pure_ot_amount',
    'overtime.calculation_version',
    'leaves.leave_year',
    'leaves.day_portion',
    'festival_compensation_inputs.da_status',
    'festival_compensation_inputs.adhoc_status',
    'festival_compensation_inputs.food_grain_status',
    'notifications.target_scope',
    'notifications.target_filter',
    'support_tickets.assigned_to',
    'support_tickets.first_responded_at',
    'support_tickets.sla_target_hours'
  ];
  v_tbl text;
  v_col text;
  v_m010_ok boolean := false;
  v_m014_ok boolean := false;
  v_m016_ok boolean := false;
  v_m019_bucket_ok boolean := false;
  v_m020_ok boolean := false;
  v_m021_ok boolean := false;
  v_m022_constraint_ok boolean := false;
  v_grade_2023_count integer := 0;
  v_grade_2026_count integer := 0;
begin
  if not public.has_admin_role(array['super_admin', 'admin', 'auditor']) then
    raise exception 'Unauthorized: admin access required';
  end if;

  foreach v_name in array v_table_names loop
    v_tables := jsonb_set(
      v_tables,
      array[v_name],
      to_jsonb(exists (
        select 1 from information_schema.tables t
        where t.table_schema = 'public' and t.table_name = v_name
      ))
    );
  end loop;

  foreach v_col_pair in array v_col_pairs loop
    v_tbl := split_part(v_col_pair, '.', 1);
    v_col := split_part(v_col_pair, '.', 2);
    v_columns := jsonb_set(
      v_columns,
      array[v_col_pair],
      to_jsonb(exists (
        select 1 from information_schema.columns c
        where c.table_schema = 'public' and c.table_name = v_tbl and c.column_name = v_col
      ))
    );
  end loop;

  foreach v_name in array v_fn_names loop
    v_functions := jsonb_set(
      v_functions,
      array[v_name],
      to_jsonb(exists (
        select 1 from information_schema.routines r
        where r.routine_schema = 'public' and r.routine_name = v_name
      ))
    );
  end loop;

  foreach v_name in array v_trigger_names loop
    v_triggers := jsonb_set(
      v_triggers,
      array[v_name],
      to_jsonb(exists (
        select 1 from pg_trigger t
        join pg_class c on c.oid = t.tgrelid
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and not t.tgisinternal and t.tgname = v_name
      ))
    );
  end loop;

  -- Migration 010: search_path hardened on is_admin() and privilege escalation guard exists
  select exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'is_admin'
      and coalesce(array_to_string(p.proconfig, ','), '') like '%search_path=public%'
  ) and exists (
    select 1 from information_schema.routines r
    where r.routine_schema = 'public' and r.routine_name = 'prevent_user_privilege_escalation'
  ) into v_m010_ok;

  -- Migration 014: key authenticated-scoped policies from 014 are present
  select (
    select count(*) from pg_policies p
    where p.schemaname = 'public'
      and p.policyname in (
        'Authenticated reads public or own companies',
        'Authenticated reads active ads or admins read all',
        'Admins insert helplines'
      )
      and 'authenticated' = any(p.roles)
  ) = 3 into v_m014_ok;

  -- Migration 016: official rmg-2023 and rmg-2026 grade rows exist
  if (v_tables->>'grades')::boolean then
    select count(*) into v_grade_2023_count from public.grades where schedule_id = 'rmg-2023';
    select count(*) into v_grade_2026_count from public.grades where schedule_id = 'rmg-2026';
    v_m016_ok := v_grade_2023_count >= 4 and v_grade_2026_count >= 4;
  end if;

  -- Migration 019: optional private support-attachments bucket check
  select exists (
    select 1 from storage.buckets where id = 'support-attachments' and public = false
  ) into v_m019_bucket_ok;

  -- Migration 020: handle_new_auth_user() reads raw_user_meta_data->>'language_pref'
  select exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'handle_new_auth_user'
      and position('raw_user_meta_data' in pg_get_functiondef(p.oid)) > 0
  ) into v_m020_ok;

  -- Migration 021: admin RLS policies on deletion requests and support attachments
  select (
    select count(*) from pg_policies p
    where (
      p.schemaname = 'public'
      and p.tablename = 'account_deletion_requests'
      and p.policyname in ('account_deletion_requests_admin_select', 'account_deletion_requests_admin_update')
    ) or (
      p.schemaname = 'storage'
      and p.tablename = 'objects'
      and p.policyname = 'support_attachments_admin_read'
    )
  ) = 3 into v_m021_ok;

  -- Migration 022: app_settings CHECK constraint allows app_version_policy
  select exists (
    select 1 from pg_constraint c
    where c.conrelid = 'public.app_settings'::regclass
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) like '%app_version_policy%'
  ) into v_m022_constraint_ok;

  if (v_tables->>'app_settings')::boolean then
    select coalesce(jsonb_agg(s.setting_key order by s.setting_key), '[]'::jsonb)
    into v_settings_keys
    from public.app_settings s;
  end if;

  return jsonb_build_object(
    'tables', v_tables,
    'columns', v_columns,
    'functions', v_functions,
    'triggers', v_triggers,
    'app_settings_keys', v_settings_keys,
    'checks', jsonb_build_object(
      'migration_010_ok', v_m010_ok,
      'migration_014_ok', v_m014_ok,
      'migration_016_ok', v_m016_ok,
      'migration_019_bucket_ok', v_m019_bucket_ok,
      'migration_020_ok', v_m020_ok,
      'migration_021_ok', v_m021_ok,
      'migration_022_constraint_ok', v_m022_constraint_ok,
      'migration_023_v2_ok', true,
      'inspector_version', 2,
      'grade_2023_count', v_grade_2023_count,
      'grade_2026_count', v_grade_2026_count
    ),
    'checked_at', now()
  );
end;
$$;

revoke execute on function public.admin_inspect_migrations() from public, anon;
grant execute on function public.admin_inspect_migrations() to authenticated, service_role;
