-- =============================================================================
-- Migration 022: Admin Panel Operations Upgrade
-- Additive, backward-compatible migration with strict RLS & locked search_path
-- =============================================================================
-- Adds:
--   1. Targeted notification columns (target_scope, target_filter) on public.notifications
--   2. Real ad analytics table public.ad_events + record_ad_event & admin_get_ad_analytics RPCs
--   3. Aggregate user analytics & retention RPC admin_get_analytics_summary (DAU/WAU/MAU,
--      feature usage, grade & area breakdowns, daily active series)
--   4. Support SLA & assignee columns + first-response trigger on public.support_tickets
--   5. App version / force update policy seed row ('app_version_policy') in public.app_settings
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Targeted Notifications (backward-compatible columns on public.notifications)
--    Single-user targeted notices stay owner-only (is_global = false, user_id = <uid>).
--    Segment notices (company, grade, area) use is_global = true + target_filter jsonb
--    so existing RLS works safely without exposing private single-user messages.
-- -----------------------------------------------------------------------------
alter table public.notifications
  add column if not exists target_scope text not null default 'global';

alter table public.notifications
  add column if not exists target_filter jsonb not null default '{}'::jsonb;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'notifications_target_scope_check'
      and conrelid = 'public.notifications'::regclass
  ) then
    alter table public.notifications
      add constraint notifications_target_scope_check
      check (target_scope in ('global', 'user', 'company', 'grade', 'area'));
  end if;
end
$$;

create index if not exists idx_notifications_target_scope
  on public.notifications (target_scope, created_at desc);

-- -----------------------------------------------------------------------------
-- 2. Real Ad Analytics (public.ad_events + atomic RPCs)
-- -----------------------------------------------------------------------------
create table if not exists public.ad_events (
  id uuid primary key default gen_random_uuid(),
  ad_id uuid not null references public.ads(id) on delete cascade,
  user_id uuid references public.users(id) on delete set null,
  event_type text not null check (event_type in ('impression', 'click')),
  placement text not null default 'dashboard' check (placement in ('dashboard', 'history', 'payslip')),
  created_at timestamptz not null default now()
);

create index if not exists idx_ad_events_ad_type_created
  on public.ad_events (ad_id, event_type, created_at desc);

create index if not exists idx_ad_events_created
  on public.ad_events (created_at desc);

alter table public.ad_events enable row level security;
revoke all on table public.ad_events from public, anon;
grant select, insert on table public.ad_events to authenticated;

drop policy if exists "Authenticated inserts own ad event" on public.ad_events;
create policy "Authenticated inserts own ad event"
  on public.ad_events for insert
  to authenticated
  with check (user_id is null or user_id = auth.uid());

drop policy if exists "Admins read ad events" on public.ad_events;
create policy "Admins read ad events"
  on public.ad_events for select
  to authenticated
  using (public.has_admin_role(array['super_admin', 'admin', 'content_manager', 'auditor']));

create or replace function public.record_ad_event(
  p_ad_id uuid,
  p_event_type text,
  p_placement text default 'dashboard'
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_placement text := coalesce(nullif(trim(p_placement), ''), 'dashboard');
begin
  if v_uid is null then
    return false;
  end if;

  if p_event_type not in ('impression', 'click') then
    return false;
  end if;

  if v_placement not in ('dashboard', 'history', 'payslip') then
    v_placement := 'dashboard';
  end if;

  if not exists (
    select 1 from public.ads where id = p_ad_id and is_active = true
  ) then
    return false;
  end if;

  -- Lightweight dedupe guard: avoid double-counting rapid duplicate impressions within 60s
  if p_event_type = 'impression' and exists (
    select 1
    from public.ad_events
    where ad_id = p_ad_id
      and user_id = v_uid
      and event_type = 'impression'
      and placement = v_placement
      and created_at >= now() - interval '60 seconds'
  ) then
    return false;
  end if;

  insert into public.ad_events (ad_id, user_id, event_type, placement)
  values (p_ad_id, v_uid, p_event_type, v_placement);

  return true;
end;
$$;

revoke execute on function public.record_ad_event(uuid, text, text) from public, anon;
grant execute on function public.record_ad_event(uuid, text, text) to authenticated, service_role;

create or replace function public.admin_get_ad_analytics(p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_days integer := greatest(1, least(365, coalesce(p_days, 30)));
  v_total_imp bigint := 0;
  v_total_click bigint := 0;
  v_total_ctr numeric := 0;
  v_by_ad jsonb := '[]'::jsonb;
begin
  if not public.has_admin_role(array['super_admin', 'admin', 'content_manager', 'auditor']) then
    raise exception 'Unauthorized: admin access required';
  end if;

  select
    count(*) filter (where event_type = 'impression'),
    count(*) filter (where event_type = 'click')
  into v_total_imp, v_total_click
  from public.ad_events
  where created_at >= now() - make_interval(days => v_days);

  if v_total_imp > 0 then
    v_total_ctr := round((v_total_click::numeric / v_total_imp::numeric) * 100, 2);
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'ad_id', s.ad_id,
        'impressions', s.impressions,
        'clicks', s.clicks,
        'ctr', case when s.impressions > 0 then round((s.clicks::numeric / s.impressions::numeric) * 100, 2) else 0 end
      )
      order by s.impressions desc, s.clicks desc
    ),
    '[]'::jsonb
  )
  into v_by_ad
  from (
    select
      e.ad_id,
      count(*) filter (where e.event_type = 'impression') as impressions,
      count(*) filter (where e.event_type = 'click') as clicks
    from public.ad_events e
    where e.created_at >= now() - make_interval(days => v_days)
    group by e.ad_id
  ) s;

  return jsonb_build_object(
    'days', v_days,
    'totals', jsonb_build_object(
      'impressions', v_total_imp,
      'clicks', v_total_click,
      'ctr', v_total_ctr
    ),
    'by_ad', v_by_ad,
    'collected_at', now()
  );
end;
$$;

revoke execute on function public.admin_get_ad_analytics(integer) from public, anon;
grant execute on function public.admin_get_ad_analytics(integer) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. Aggregate User Analytics & Retention RPC (zero personal payroll exposure)
-- -----------------------------------------------------------------------------
create or replace function public.admin_get_analytics_summary(p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_days integer := greatest(7, least(90, coalesce(p_days, 30)));
  v_dau bigint := 0;
  v_wau bigint := 0;
  v_mau bigint := 0;
  v_stickiness numeric := 0;
  v_wau_mau_ratio numeric := 0;
  v_att_count bigint := 0;
  v_ot_count bigint := 0;
  v_leave_count bigint := 0;
  v_slip_count bigint := 0;
  v_ticket_count bigint := 0;
  v_dispute_count bigint := 0;
  v_loan_count bigint := 0;
  v_grades jsonb := '[]'::jsonb;
  v_areas jsonb := '[]'::jsonb;
  v_daily_series jsonb := '[]'::jsonb;
begin
  if not public.has_admin_role(array['super_admin', 'admin', 'auditor']) then
    raise exception 'Unauthorized: admin access required';
  end if;

  with activity as (
    select user_id, created_at as ts from public.attendance where created_at >= now() - interval '90 days'
    union all
    select user_id, created_at as ts from public.overtime where created_at >= now() - interval '90 days'
    union all
    select user_id, created_at as ts from public.leaves where created_at >= now() - interval '90 days'
    union all
    select user_id, generated_at as ts from public.pay_slips where generated_at >= now() - interval '90 days'
    union all
    select user_id, created_at as ts from public.support_tickets where user_id is not null and created_at >= now() - interval '90 days'
    union all
    select id as user_id, updated_at as ts from public.users where updated_at >= now() - interval '90 days'
  )
  select
    count(distinct user_id) filter (where ts >= now() - interval '24 hours'),
    count(distinct user_id) filter (where ts >= now() - interval '7 days'),
    count(distinct user_id) filter (where ts >= now() - interval '30 days')
  into v_dau, v_wau, v_mau
  from activity;

  if v_mau > 0 then
    v_stickiness := round((v_dau::numeric / v_mau::numeric) * 100, 1);
    v_wau_mau_ratio := round((v_wau::numeric / v_mau::numeric) * 100, 1);
  end if;

  select count(*) into v_att_count from public.attendance;
  select count(*) into v_ot_count from public.overtime;
  select count(*) into v_leave_count from public.leaves;
  select count(*) into v_slip_count from public.pay_slips;
  select count(*) into v_ticket_count from public.support_tickets;

  if to_regclass('public.salary_disputes') is not null then
    execute 'select count(*) from public.salary_disputes' into v_dispute_count;
  end if;

  if to_regclass('public.worker_loan_ledger') is not null then
    execute 'select count(*) from public.worker_loan_ledger' into v_loan_count;
  end if;

  select coalesce(
    jsonb_agg(jsonb_build_object('label', s.grade_label, 'count', s.cnt) order by s.cnt desc, s.grade_label asc),
    '[]'::jsonb
  )
  into v_grades
  from (
    select coalesce(nullif(trim(grade_code), ''), 'unspecified') as grade_label, count(*) as cnt
    from public.profiles
    group by 1
    order by 2 desc
    limit 10
  ) s;

  select coalesce(
    jsonb_agg(jsonb_build_object('label', s.area_label, 'count', s.cnt) order by s.cnt desc, s.area_label asc),
    '[]'::jsonb
  )
  into v_areas
  from (
    select coalesce(nullif(trim(branch), ''), nullif(trim(address), ''), 'unspecified') as area_label, count(*) as cnt
    from public.profiles
    group by 1
    order by 2 desc
    limit 10
  ) s;

  with activity_days as (
    select user_id, created_at::date as d from public.attendance where created_at >= now() - make_interval(days => v_days)
    union all
    select user_id, created_at::date as d from public.overtime where created_at >= now() - make_interval(days => v_days)
    union all
    select user_id, created_at::date as d from public.leaves where created_at >= now() - make_interval(days => v_days)
    union all
    select user_id, generated_at::date as d from public.pay_slips where generated_at >= now() - make_interval(days => v_days)
    union all
    select user_id, created_at::date as d from public.support_tickets where user_id is not null and created_at >= now() - make_interval(days => v_days)
    union all
    select id as user_id, updated_at::date as d from public.users where updated_at >= now() - make_interval(days => v_days)
  )
  select coalesce(
    jsonb_agg(jsonb_build_object('day', s.d::text, 'active_users', s.cnt) order by s.d asc),
    '[]'::jsonb
  )
  into v_daily_series
  from (
    select gs::date as d, count(distinct a.user_id) as cnt
    from generate_series((current_date - (least(v_days, 30) - 1))::date, current_date, interval '1 day') as gs
    left join activity_days a on a.d = gs::date
    group by gs::date
    order by gs::date
  ) s;

  return jsonb_build_object(
    'days', v_days,
    'dau', v_dau,
    'wau', v_wau,
    'mau', v_mau,
    'stickiness_pct', v_stickiness,
    'retention_ratio_pct', v_wau_mau_ratio,
    'feature_usage', jsonb_build_array(
      jsonb_build_object('key', 'attendance', 'count', v_att_count),
      jsonb_build_object('key', 'overtime', 'count', v_ot_count),
      jsonb_build_object('key', 'leaves', 'count', v_leave_count),
      jsonb_build_object('key', 'payslips', 'count', v_slip_count),
      jsonb_build_object('key', 'tickets', 'count', v_ticket_count),
      jsonb_build_object('key', 'disputes', 'count', v_dispute_count),
      jsonb_build_object('key', 'loans', 'count', v_loan_count)
    ),
    'grade_breakdown', v_grades,
    'area_breakdown', v_areas,
    'daily_active_series', v_daily_series,
    'collected_at', now()
  );
end;
$$;

revoke execute on function public.admin_get_analytics_summary(integer) from public, anon;
grant execute on function public.admin_get_analytics_summary(integer) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. Support SLA, Assignee & First-Response Tracking
-- -----------------------------------------------------------------------------
alter table public.support_tickets
  add column if not exists assigned_to uuid references public.users(id) on delete set null;

alter table public.support_tickets
  add column if not exists assigned_email text not null default '';

alter table public.support_tickets
  add column if not exists first_responded_at timestamptz null;

alter table public.support_tickets
  add column if not exists sla_target_hours integer not null default 24;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'support_tickets_sla_target_hours_check'
      and conrelid = 'public.support_tickets'::regclass
  ) then
    alter table public.support_tickets
      add constraint support_tickets_sla_target_hours_check
      check (sla_target_hours >= 1 and sla_target_hours <= 720);
  end if;
end
$$;

create index if not exists idx_support_tickets_assigned
  on public.support_tickets (assigned_to, status);

create or replace function public.handle_support_ticket_first_response()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.first_responded_at is null
     and trim(coalesce(old.admin_response, '')) = ''
     and trim(coalesce(new.admin_response, '')) <> '' then
    new.first_responded_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists trg_support_ticket_first_response on public.support_tickets;
create trigger trg_support_ticket_first_response
  before update on public.support_tickets
  for each row execute function public.handle_support_ticket_first_response();

-- -----------------------------------------------------------------------------
-- 5. App Version Policy / Force Update seed in public.app_settings
--    Migration 018 restricted setting_key to 8 keys; safely expand the CHECK
--    constraint to include 'app_version_policy' before seeding the row.
-- -----------------------------------------------------------------------------
do $$
declare
  v_conname text;
begin
  for v_conname in
    select c.conname
    from pg_constraint c
    join pg_attribute a
      on a.attrelid = c.conrelid
     and a.attnum = any(c.conkey)
    where c.conrelid = 'public.app_settings'::regclass
      and c.contype = 'c'
      and a.attname = 'setting_key'
  loop
    execute format('alter table public.app_settings drop constraint if exists %I', v_conname);
  end loop;

  alter table public.app_settings
    add constraint app_settings_setting_key_check
    check (
      setting_key in (
        'general',
        'branding',
        'registration',
        'maintenance',
        'attendance_defaults',
        'overtime_defaults',
        'leave_defaults',
        'ads_config',
        'app_version_policy'
      )
    );
end
$$;

insert into public.app_settings (setting_key, value, is_public)
values (
  'app_version_policy',
  jsonb_build_object(
    'enabled', false,
    'latest_version', '1.0.0',
    'min_supported_version', '1.0.0',
    'force_update', false,
    'message_en', 'A new version of BetonHisab is available. Please update for the latest fixes and improvements.',
    'message_bn', 'বেতন হিসাবের নতুন ভার্সন এসেছে। সর্বশেষ সুবিধা ও সংশোধনের জন্য আপডেট করুন।',
    'update_url', ''
  ),
  true
)
on conflict (setting_key) do nothing;
