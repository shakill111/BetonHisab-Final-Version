-- =============================================================================
-- BetonHisab — Migration 018: Complete Super Admin Platform Infrastructure
-- Purely additive, idempotent migration. Does NOT alter or drop migrations 001–017,
-- does NOT modify existing user payroll/attendance/leave records, and does NOT
-- weaken any existing user-ownership RLS policy.
--
-- SECURITY GUARANTEES:
-- 1. Zero plaintext passwords or secrets stored anywhere.
-- 2. Admin authorization is strictly server/database-verified via public.admin_roles
--    and public.users.role = 'admin'. Public signup ALWAYS creates 'worker'.
-- 3. Every policy calling public.is_admin() / public.has_admin_role() is strictly
--    scoped TO authenticated (zero anon evaluation).
-- 4. All SECURITY DEFINER functions lock `set search_path = public`.
-- 5. public.admin_audit_logs is append-only (no UPDATE or DELETE policies; trigger
--    blocks mutations).
-- 6. public.festival_compensation_inputs and public.workplace_settings_versions
--    remain strictly owner-only with zero admin bypass.
-- 7. Internal admin notes (support_ticket_notes, admin_user_notes) are strictly
--    admin-only and unreadable by ordinary users.
--
-- NOTE: Do NOT execute against production automatically. Apply manually in the
-- Supabase SQL Editor after reviewing, then provision the initial Super Admin
-- account securely using the commented steps at the bottom of this file.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Admin RBAC table (multi-role future-proof, least-privilege)
-- -----------------------------------------------------------------------------
create table if not exists public.admin_roles (
  user_id uuid primary key references public.users(id) on delete cascade,
  admin_role text not null default 'support_admin'
    check (admin_role in ('super_admin', 'admin', 'support_admin', 'content_manager', 'auditor')),
  is_active boolean not null default true,
  assigned_by uuid references public.users(id) on delete set null,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists set_admin_roles_updated_at on public.admin_roles;
create trigger set_admin_roles_updated_at
  before update on public.admin_roles
  for each row execute function public.handle_updated_at();

create index if not exists idx_admin_roles_active on public.admin_roles (is_active, admin_role);

alter table public.admin_roles enable row level security;
revoke all on table public.admin_roles from public, anon;
grant select, insert, update, delete on table public.admin_roles to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Server-controlled authorization helper functions (search_path locked)
-- -----------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.users u
    where u.id = auth.uid()
      and u.is_banned = false
      and (
        u.role = 'admin'
        or exists (
          select 1
          from public.admin_roles ar
          where ar.user_id = u.id
            and ar.is_active = true
        )
      )
  );
$$;

revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated, service_role;

create or replace function public.has_admin_role(allowed_roles text[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.users u
    left join public.admin_roles ar
      on ar.user_id = u.id and ar.is_active = true
    where u.id = auth.uid()
      and u.is_banned = false
      and (
        (ar.admin_role is not null and ar.admin_role = any(allowed_roles))
        or (ar.admin_role is null and u.role = 'admin' and 'super_admin' = any(allowed_roles))
      )
  );
$$;

revoke execute on function public.has_admin_role(text[]) from public, anon;
grant execute on function public.has_admin_role(text[]) to authenticated, service_role;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_admin_role(array['super_admin']);
$$;

revoke execute on function public.is_super_admin() from public, anon;
grant execute on function public.is_super_admin() to authenticated, service_role;

-- Prevent any non-super-admin from assigning or altering admin_roles
create or replace function public.prevent_admin_role_self_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() = 'service_role' or current_user in ('postgres', 'supabase_admin') then
    return new;
  end if;

  if not public.is_super_admin() then
    raise exception 'Only an active super_admin can modify admin role assignments';
  end if;

  if tg_op = 'UPDATE' and old.user_id = auth.uid() and (new.admin_role <> old.admin_role or new.is_active = false) then
    raise exception 'Super admin cannot self-demote or self-deactivate';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_prevent_admin_role_self_escalation on public.admin_roles;
create trigger trg_prevent_admin_role_self_escalation
  before insert or update on public.admin_roles
  for each row execute function public.prevent_admin_role_self_escalation();

drop policy if exists "Admins read own or all admin roles" on public.admin_roles;
create policy "Admins read own or all admin roles"
  on public.admin_roles for select
  to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists "Super admins insert admin roles" on public.admin_roles;
create policy "Super admins insert admin roles"
  on public.admin_roles for insert
  to authenticated
  with check (public.is_super_admin());

drop policy if exists "Super admins update admin roles" on public.admin_roles;
create policy "Super admins update admin roles"
  on public.admin_roles for update
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

drop policy if exists "Super admins delete admin roles" on public.admin_roles;
create policy "Super admins delete admin roles"
  on public.admin_roles for delete
  to authenticated
  using (public.is_super_admin() and user_id <> auth.uid());

-- -----------------------------------------------------------------------------
-- 3. Immutable Admin Audit Logs (append-only)
-- -----------------------------------------------------------------------------
create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references public.users(id) on delete set null,
  admin_email text not null default '',
  admin_role text not null default '',
  action text not null,
  target_table text not null default '',
  target_id text not null default '',
  previous_value jsonb null,
  new_value jsonb null,
  reason text not null default '',
  result text not null default 'success' check (result in ('success', 'denied', 'failed')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_audit_logs_created on public.admin_audit_logs (created_at desc);
create index if not exists idx_admin_audit_logs_action on public.admin_audit_logs (action, created_at desc);
create index if not exists idx_admin_audit_logs_admin on public.admin_audit_logs (admin_id, created_at desc);

create or replace function public.prevent_audit_log_mutation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_user in ('postgres', 'supabase_admin') then
    return coalesce(new, old);
  end if;
  raise exception 'admin_audit_logs is append-only and cannot be modified or deleted';
end;
$$;

drop trigger if exists trg_prevent_audit_log_mutation on public.admin_audit_logs;
create trigger trg_prevent_audit_log_mutation
  before update or delete on public.admin_audit_logs
  for each row execute function public.prevent_audit_log_mutation();

alter table public.admin_audit_logs enable row level security;
revoke all on table public.admin_audit_logs from public, anon;
grant select, insert on table public.admin_audit_logs to authenticated;

drop policy if exists "Admins read audit logs" on public.admin_audit_logs;
create policy "Admins read audit logs"
  on public.admin_audit_logs for select
  to authenticated
  using (public.has_admin_role(array['super_admin', 'admin', 'auditor']));

drop policy if exists "Admins insert own audit logs" on public.admin_audit_logs;
create policy "Admins insert own audit logs"
  on public.admin_audit_logs for insert
  to authenticated
  with check (public.is_admin() and admin_id = auth.uid());

-- -----------------------------------------------------------------------------
-- 4. Platform Application Settings & Feature Flags
-- -----------------------------------------------------------------------------
create table if not exists public.app_settings (
  setting_key text primary key check (
    setting_key in (
      'general',
      'branding',
      'registration',
      'maintenance',
      'attendance_defaults',
      'overtime_defaults',
      'leave_defaults',
      'ads_config'
    )
  ),
  value jsonb not null default '{}'::jsonb,
  is_public boolean not null default false,
  updated_by uuid references public.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

drop trigger if exists set_app_settings_updated_at on public.app_settings;
create trigger set_app_settings_updated_at
  before update on public.app_settings
  for each row execute function public.handle_updated_at();

alter table public.app_settings enable row level security;
revoke all on table public.app_settings from public, anon;
grant select on table public.app_settings to anon;
grant select, insert, update on table public.app_settings to authenticated;

drop policy if exists "Anon reads public app settings" on public.app_settings;
create policy "Anon reads public app settings"
  on public.app_settings for select
  to anon
  using (is_public = true);

drop policy if exists "Authenticated reads public settings or admins read all" on public.app_settings;
create policy "Authenticated reads public settings or admins read all"
  on public.app_settings for select
  to authenticated
  using (is_public = true or public.is_admin());

drop policy if exists "Admins insert app settings" on public.app_settings;
create policy "Admins insert app settings"
  on public.app_settings for insert
  to authenticated
  with check (public.has_admin_role(array['super_admin', 'admin']));

drop policy if exists "Admins update app settings" on public.app_settings;
create policy "Admins update app settings"
  on public.app_settings for update
  to authenticated
  using (public.has_admin_role(array['super_admin', 'admin']))
  with check (public.has_admin_role(array['super_admin', 'admin']));

create table if not exists public.app_feature_flags (
  feature_key text primary key,
  label_en text not null,
  label_bn text not null default '',
  description_en text not null default '',
  description_bn text not null default '',
  is_enabled boolean not null default true,
  sort_order integer not null default 0,
  updated_by uuid references public.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

drop trigger if exists set_app_feature_flags_updated_at on public.app_feature_flags;
create trigger set_app_feature_flags_updated_at
  before update on public.app_feature_flags
  for each row execute function public.handle_updated_at();

alter table public.app_feature_flags enable row level security;
revoke all on table public.app_feature_flags from public, anon;
grant select on table public.app_feature_flags to anon;
grant select, insert, update on table public.app_feature_flags to authenticated;

drop policy if exists "Anon reads feature flags" on public.app_feature_flags;
create policy "Anon reads feature flags"
  on public.app_feature_flags for select
  to anon
  using (true);

drop policy if exists "Authenticated reads feature flags" on public.app_feature_flags;
create policy "Authenticated reads feature flags"
  on public.app_feature_flags for select
  to authenticated
  using (true);

drop policy if exists "Admins insert feature flags" on public.app_feature_flags;
create policy "Admins insert feature flags"
  on public.app_feature_flags for insert
  to authenticated
  with check (public.has_admin_role(array['super_admin', 'admin']));

drop policy if exists "Admins update feature flags" on public.app_feature_flags;
create policy "Admins update feature flags"
  on public.app_feature_flags for update
  to authenticated
  using (public.has_admin_role(array['super_admin', 'admin']))
  with check (public.has_admin_role(array['super_admin', 'admin']));

-- -----------------------------------------------------------------------------
-- 5. Content Management (Privacy Policy, Terms, FAQ, Help, Notices)
-- -----------------------------------------------------------------------------
create table if not exists public.content_items (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  content_type text not null default 'notice'
    check (content_type in ('policy', 'terms', 'faq', 'help', 'info_hub', 'notice', 'guide')),
  title_en text not null,
  title_bn text not null default '',
  body_en text not null default '',
  body_bn text not null default '',
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  version integer not null default 1 check (version >= 1),
  updated_by uuid references public.users(id) on delete set null,
  published_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists set_content_items_updated_at on public.content_items;
create trigger set_content_items_updated_at
  before update on public.content_items
  for each row execute function public.handle_updated_at();

create index if not exists idx_content_items_type_status on public.content_items (content_type, status);

alter table public.content_items enable row level security;
revoke all on table public.content_items from public, anon;
grant select on table public.content_items to anon;
grant select, insert, update, delete on table public.content_items to authenticated;

drop policy if exists "Anon reads published content" on public.content_items;
create policy "Anon reads published content"
  on public.content_items for select
  to anon
  using (status = 'published');

drop policy if exists "Authenticated reads published content or admins read all" on public.content_items;
create policy "Authenticated reads published content or admins read all"
  on public.content_items for select
  to authenticated
  using (status = 'published' or public.is_admin());

drop policy if exists "Content admins insert content" on public.content_items;
create policy "Content admins insert content"
  on public.content_items for insert
  to authenticated
  with check (public.has_admin_role(array['super_admin', 'admin', 'content_manager']));

drop policy if exists "Content admins update content" on public.content_items;
create policy "Content admins update content"
  on public.content_items for update
  to authenticated
  using (public.has_admin_role(array['super_admin', 'admin', 'content_manager']))
  with check (public.has_admin_role(array['super_admin', 'admin', 'content_manager']));

drop policy if exists "Content admins delete content" on public.content_items;
create policy "Content admins delete content"
  on public.content_items for delete
  to authenticated
  using (public.has_admin_role(array['super_admin', 'admin', 'content_manager']));

-- -----------------------------------------------------------------------------
-- 6. Support Tickets, Internal Ticket Notes, & Admin User Notes
-- -----------------------------------------------------------------------------
create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete set null,
  public_id text null,
  user_email text not null default '',
  category text not null default 'support'
    check (category in ('support', 'feedback', 'bug_report', 'feature_request', 'contact')),
  subject text not null,
  message text not null,
  status text not null default 'new'
    check (status in ('new', 'open', 'in_progress', 'waiting', 'resolved', 'closed')),
  priority text not null default 'normal'
    check (priority in ('low', 'normal', 'high', 'urgent')),
  admin_response text not null default '',
  resolved_by uuid references public.users(id) on delete set null,
  resolved_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists set_support_tickets_updated_at on public.support_tickets;
create trigger set_support_tickets_updated_at
  before update on public.support_tickets
  for each row execute function public.handle_updated_at();

create index if not exists idx_support_tickets_status_created on public.support_tickets (status, created_at desc);
create index if not exists idx_support_tickets_user on public.support_tickets (user_id, created_at desc);

alter table public.support_tickets enable row level security;
revoke all on table public.support_tickets from public, anon;
grant select, insert, update on table public.support_tickets to authenticated;

drop policy if exists "Users read own tickets or support admins read all" on public.support_tickets;
create policy "Users read own tickets or support admins read all"
  on public.support_tickets for select
  to authenticated
  using (
    auth.uid() = user_id
    or public.has_admin_role(array['super_admin', 'admin', 'support_admin', 'auditor'])
  );

drop policy if exists "Users create own support tickets" on public.support_tickets;
create policy "Users create own support tickets"
  on public.support_tickets for insert
  to authenticated
  with check (auth.uid() = user_id and status = 'new');

drop policy if exists "Support admins update tickets" on public.support_tickets;
create policy "Support admins update tickets"
  on public.support_tickets for update
  to authenticated
  using (public.has_admin_role(array['super_admin', 'admin', 'support_admin']))
  with check (public.has_admin_role(array['super_admin', 'admin', 'support_admin']));

create table if not exists public.support_ticket_notes (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  admin_id uuid references public.users(id) on delete set null,
  admin_email text not null default '',
  note text not null,
  created_at timestamptz not null default now()
);

alter table public.support_ticket_notes enable row level security;
revoke all on table public.support_ticket_notes from public, anon;
grant select, insert on table public.support_ticket_notes to authenticated;

drop policy if exists "Support admins read ticket internal notes" on public.support_ticket_notes;
create policy "Support admins read ticket internal notes"
  on public.support_ticket_notes for select
  to authenticated
  using (public.has_admin_role(array['super_admin', 'admin', 'support_admin', 'auditor']));

drop policy if exists "Support admins insert ticket internal notes" on public.support_ticket_notes;
create policy "Support admins insert ticket internal notes"
  on public.support_ticket_notes for insert
  to authenticated
  with check (
    public.has_admin_role(array['super_admin', 'admin', 'support_admin'])
    and admin_id = auth.uid()
  );

create table if not exists public.admin_user_notes (
  id uuid primary key default gen_random_uuid(),
  target_user_id uuid not null references public.users(id) on delete cascade,
  admin_id uuid references public.users(id) on delete set null,
  admin_email text not null default '',
  note text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_user_notes_target on public.admin_user_notes (target_user_id, created_at desc);

alter table public.admin_user_notes enable row level security;
revoke all on table public.admin_user_notes from public, anon;
grant select, insert on table public.admin_user_notes to authenticated;

drop policy if exists "Admins read user internal notes" on public.admin_user_notes;
create policy "Admins read user internal notes"
  on public.admin_user_notes for select
  to authenticated
  using (public.has_admin_role(array['super_admin', 'admin', 'support_admin', 'auditor']));

drop policy if exists "Admins insert user internal notes" on public.admin_user_notes;
create policy "Admins insert user internal notes"
  on public.admin_user_notes for insert
  to authenticated
  with check (
    public.has_admin_role(array['super_admin', 'admin', 'support_admin'])
    and admin_id = auth.uid()
  );

-- -----------------------------------------------------------------------------
-- 7. Centralized RMG Reference Data: Platform Holidays & Designations
--    (Completely separate from personal user holiday_events/profiles)
-- -----------------------------------------------------------------------------
create table if not exists public.platform_holidays (
  id uuid primary key default gen_random_uuid(),
  holiday_date date not null,
  name_en text not null,
  name_bn text not null default '',
  holiday_type text not null default 'government_holiday'
    check (holiday_type in ('government_holiday', 'festival_holiday', 'factory_declared_holiday', 'weekly_off', 'alternative_holiday')),
  is_paid boolean not null default true,
  effective_year integer not null,
  source_ref text not null default '',
  is_active boolean not null default true,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (holiday_date, holiday_type)
);

drop trigger if exists set_platform_holidays_updated_at on public.platform_holidays;
create trigger set_platform_holidays_updated_at
  before update on public.platform_holidays
  for each row execute function public.handle_updated_at();

alter table public.platform_holidays enable row level security;
revoke all on table public.platform_holidays from public, anon;
grant select on table public.platform_holidays to anon;
grant select, insert, update, delete on table public.platform_holidays to authenticated;

drop policy if exists "Anon reads active platform holidays" on public.platform_holidays;
create policy "Anon reads active platform holidays"
  on public.platform_holidays for select
  to anon
  using (is_active = true);

drop policy if exists "Authenticated reads active platform holidays or admins read all" on public.platform_holidays;
create policy "Authenticated reads active platform holidays or admins read all"
  on public.platform_holidays for select
  to authenticated
  using (is_active = true or public.is_admin());

drop policy if exists "Admins insert platform holidays" on public.platform_holidays;
create policy "Admins insert platform holidays"
  on public.platform_holidays for insert
  to authenticated
  with check (public.has_admin_role(array['super_admin', 'admin']));

drop policy if exists "Admins update platform holidays" on public.platform_holidays;
create policy "Admins update platform holidays"
  on public.platform_holidays for update
  to authenticated
  using (public.has_admin_role(array['super_admin', 'admin']))
  with check (public.has_admin_role(array['super_admin', 'admin']));

drop policy if exists "Admins delete platform holidays" on public.platform_holidays;
create policy "Admins delete platform holidays"
  on public.platform_holidays for delete
  to authenticated
  using (public.has_admin_role(array['super_admin', 'admin']));

create table if not exists public.platform_designations (
  id uuid primary key default gen_random_uuid(),
  designation_code text unique not null,
  label_en text not null,
  label_bn text not null default '',
  default_grade_id text not null default 'grade-4',
  employment_category text not null default 'worker' check (employment_category in ('worker', 'employee')),
  category_en text not null default '',
  category_bn text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists set_platform_designations_updated_at on public.platform_designations;
create trigger set_platform_designations_updated_at
  before update on public.platform_designations
  for each row execute function public.handle_updated_at();

alter table public.platform_designations enable row level security;
revoke all on table public.platform_designations from public, anon;
grant select on table public.platform_designations to anon;
grant select, insert, update, delete on table public.platform_designations to authenticated;

drop policy if exists "Anon reads active platform designations" on public.platform_designations;
create policy "Anon reads active platform designations"
  on public.platform_designations for select
  to anon
  using (is_active = true);

drop policy if exists "Authenticated reads active designations or admins read all" on public.platform_designations;
create policy "Authenticated reads active designations or admins read all"
  on public.platform_designations for select
  to authenticated
  using (is_active = true or public.is_admin());

drop policy if exists "Admins insert platform designations" on public.platform_designations;
create policy "Admins insert platform designations"
  on public.platform_designations for insert
  to authenticated
  with check (public.has_admin_role(array['super_admin', 'admin']));

drop policy if exists "Admins update platform designations" on public.platform_designations;
create policy "Admins update platform designations"
  on public.platform_designations for update
  to authenticated
  using (public.has_admin_role(array['super_admin', 'admin']))
  with check (public.has_admin_role(array['super_admin', 'admin']));

drop policy if exists "Admins delete platform designations" on public.platform_designations;
create policy "Admins delete platform designations"
  on public.platform_designations for delete
  to authenticated
  using (public.has_admin_role(array['super_admin', 'admin']));

-- -----------------------------------------------------------------------------
-- 8. Sanitized System Error Logs (optional runtime telemetry, no secrets)
-- -----------------------------------------------------------------------------
create table if not exists public.system_error_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete set null,
  level text not null default 'error' check (level in ('warn', 'error', 'fatal')),
  source text not null default 'client',
  message text not null,
  route text not null default '',
  app_version text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_system_error_logs_created on public.system_error_logs (created_at desc);

alter table public.system_error_logs enable row level security;
revoke all on table public.system_error_logs from public, anon;
grant select, insert on table public.system_error_logs to authenticated;

drop policy if exists "Authenticated inserts own sanitized error log" on public.system_error_logs;
create policy "Authenticated inserts own sanitized error log"
  on public.system_error_logs for insert
  to authenticated
  with check (user_id is null or user_id = auth.uid());

drop policy if exists "Admins read system error logs" on public.system_error_logs;
create policy "Admins read system error logs"
  on public.system_error_logs for select
  to authenticated
  using (public.has_admin_role(array['super_admin', 'admin', 'auditor']));

-- -----------------------------------------------------------------------------
-- 9. Secure Server-Side RPCs (no personal payroll dumps; auth verified)
-- -----------------------------------------------------------------------------
create or replace function public.get_my_admin_context()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_role text;
  v_banned boolean;
  v_admin_role text;
  v_ar_active boolean;
begin
  if v_uid is null then
    return jsonb_build_object('is_admin', false, 'admin_role', null, 'is_banned', false, 'email', null);
  end if;

  select u.email, u.role::text, u.is_banned
    into v_email, v_role, v_banned
  from public.users u
  where u.id = v_uid;

  select ar.admin_role, ar.is_active
    into v_admin_role, v_ar_active
  from public.admin_roles ar
  where ar.user_id = v_uid;

  if coalesce(v_banned, false) = true then
    return jsonb_build_object('is_admin', false, 'admin_role', null, 'is_banned', true, 'email', v_email);
  end if;

  if v_ar_active = true and v_admin_role is not null then
    return jsonb_build_object('is_admin', true, 'admin_role', v_admin_role, 'is_banned', false, 'email', v_email);
  end if;

  if v_role = 'admin' then
    return jsonb_build_object('is_admin', true, 'admin_role', 'super_admin', 'is_banned', false, 'email', v_email);
  end if;

  return jsonb_build_object('is_admin', false, 'admin_role', null, 'is_banned', false, 'email', v_email);
end;
$$;

revoke execute on function public.get_my_admin_context() from public, anon;
grant execute on function public.get_my_admin_context() to authenticated, service_role;

create or replace function public.admin_get_platform_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_total_users bigint := 0;
  v_active_users bigint := 0;
  v_banned_users bigint := 0;
  v_new_7d bigint := 0;
  v_new_30d bigint := 0;
  v_total_attendance bigint := 0;
  v_total_overtime bigint := 0;
  v_total_leaves bigint := 0;
  v_total_payslips bigint := 0;
  v_total_companies bigint := 0;
  v_total_helplines bigint := 0;
  v_active_ads bigint := 0;
  v_open_tickets bigint := 0;
  v_global_notifications bigint := 0;
  v_registration_series jsonb := '[]'::jsonb;
begin
  if not public.is_admin() then
    raise exception 'Unauthorized: admin access required';
  end if;

  select
    count(*),
    count(*) filter (where is_banned = false),
    count(*) filter (where is_banned = true),
    count(*) filter (where created_at >= now() - interval '7 days'),
    count(*) filter (where created_at >= now() - interval '30 days')
  into v_total_users, v_active_users, v_banned_users, v_new_7d, v_new_30d
  from public.users;

  select count(*) into v_total_attendance from public.attendance;
  select count(*) into v_total_overtime from public.overtime;
  select count(*) into v_total_leaves from public.leaves;
  select count(*) into v_total_payslips from public.pay_slips;
  select count(*) into v_total_companies from public.companies;
  select count(*) into v_total_helplines from public.helplines;
  select count(*) into v_active_ads from public.ads where is_active = true;
  select count(*) into v_open_tickets from public.support_tickets where status in ('new', 'open', 'in_progress', 'waiting');
  select count(*) into v_global_notifications from public.notifications where is_global = true;

  select coalesce(jsonb_agg(jsonb_build_object('day', d::text, 'count', c) order by d), '[]'::jsonb)
  into v_registration_series
  from (
    select gs::date as d, count(u.id) as c
    from generate_series((current_date - interval '13 days')::date, current_date, interval '1 day') as gs
    left join public.users u on u.created_at::date = gs::date
    group by gs::date
    order by gs::date
  ) s;

  return jsonb_build_object(
    'total_users', v_total_users,
    'active_users', v_active_users,
    'banned_users', v_banned_users,
    'new_users_7d', v_new_7d,
    'new_users_30d', v_new_30d,
    'total_attendance', v_total_attendance,
    'total_overtime', v_total_overtime,
    'total_leaves', v_total_leaves,
    'total_payslips', v_total_payslips,
    'total_companies', v_total_companies,
    'total_helplines', v_total_helplines,
    'active_ads', v_active_ads,
    'open_tickets', v_open_tickets,
    'global_notifications', v_global_notifications,
    'registration_series', v_registration_series,
    'collected_at', now()
  );
end;
$$;

revoke execute on function public.admin_get_platform_stats() from public, anon;
grant execute on function public.admin_get_platform_stats() to authenticated, service_role;

create or replace function public.admin_set_user_status(
  p_target_user_id uuid,
  p_is_banned boolean,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin_uid uuid := auth.uid();
  v_admin_email text;
  v_admin_role text;
  v_target_email text;
  v_prev_banned boolean;
  v_target_is_super boolean;
begin
  if not public.has_admin_role(array['super_admin', 'admin']) then
    raise exception 'Unauthorized: admin or super_admin role required';
  end if;

  if p_target_user_id is null then
    raise exception 'Target user ID is required';
  end if;

  if p_target_user_id = v_admin_uid then
    raise exception 'Admins cannot suspend or ban their own account';
  end if;

  select email, is_banned into v_target_email, v_prev_banned
  from public.users
  where id = p_target_user_id;

  if not found then
    raise exception 'Target user not found';
  end if;

  select exists (
    select 1 from public.admin_roles
    where user_id = p_target_user_id and admin_role = 'super_admin' and is_active = true
  ) into v_target_is_super;

  if v_target_is_super and not public.is_super_admin() then
    raise exception 'Only a super_admin can change another super_admin account status';
  end if;

  select email into v_admin_email from public.users where id = v_admin_uid;
  select coalesce(
    (select admin_role from public.admin_roles where user_id = v_admin_uid and is_active = true),
    'super_admin'
  ) into v_admin_role;

  update public.users
  set is_banned = p_is_banned,
      updated_at = now()
  where id = p_target_user_id;

  insert into public.admin_audit_logs (
    admin_id, admin_email, admin_role, action, target_table, target_id,
    previous_value, new_value, reason, result
  ) values (
    v_admin_uid,
    coalesce(v_admin_email, ''),
    coalesce(v_admin_role, ''),
    case when p_is_banned then 'user_suspended' else 'user_restored' end,
    'public.users',
    p_target_user_id::text,
    jsonb_build_object('is_banned', v_prev_banned, 'email', v_target_email),
    jsonb_build_object('is_banned', p_is_banned, 'email', v_target_email),
    coalesce(nullif(trim(p_reason), ''), 'No reason provided'),
    'success'
  );

  return jsonb_build_object(
    'ok', true,
    'user_id', p_target_user_id,
    'is_banned', p_is_banned
  );
end;
$$;

revoke execute on function public.admin_set_user_status(uuid, boolean, text) from public, anon;
grant execute on function public.admin_set_user_status(uuid, boolean, text) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 10. Idempotent Seed Defaults (safe non-destructive inserts)
-- -----------------------------------------------------------------------------
insert into public.app_settings (setting_key, value, is_public)
values
  ('general', '{"app_name":"BetonHisab","description":"Bangladesh RMG Wage & Duty Companion","support_email":"support@betonhisab.bd","contact_phone":"","default_language":"bn","default_currency":"BDT","timezone":"Asia/Dhaka","date_format":"DD/MM/YYYY","number_format":"en-US","app_status":"operational"}'::jsonb, true),
  ('branding', '{"brand_text":"BetonHisab","logo_url":"","icon_url":"","favicon_url":"","primary_color":"#B8FF35","admin_accent_color":"#FF303B","login_announcement_en":"","login_announcement_bn":"","footer_text":"BetonHisab · RMG Worker Companion"}'::jsonb, true),
  ('registration', '{"signup_enabled":true,"require_email_verification":true,"restriction_mode":"open","notice_en":"","notice_bn":""}'::jsonb, true),
  ('maintenance', '{"enabled":false,"message_en":"Scheduled maintenance in progress. Please check back shortly.","message_bn":"সিস্টেমের রক্ষণাবেক্ষণ চলছে। কিছুক্ষণ পর আবার চেষ্টা করুন।","start_at":"","end_at":""}'::jsonb, true),
  ('attendance_defaults', '{"weekly_off_day":5,"normal_daily_hours":8,"default_break_minutes":60,"allow_friday_duty":true,"allow_holiday_duty":true,"default_duty_types":["normal","general_duty","holiday_duty"]}'::jsonb, false),
  ('overtime_defaults', '{"statutory_divisor":208,"ot_multiplier":2,"max_daily_ot_hours":2,"default_snack_bill":40,"default_night_bill":100,"enforce_historical_snapshots":true}'::jsonb, false),
  ('leave_defaults', '{"default_casual_days":10,"default_sick_days":14,"default_festival_holidays":13,"default_maternity_days":112,"earned_leave_divisor":14,"earned_leave_max_cap":40,"leave_year_type":"calendar"}'::jsonb, false),
  ('ads_config', '{"enabled":false,"max_frequency_per_day":3,"allowed_devices":["mobile","tablet","desktop"],"show_in_demo":false}'::jsonb, true)
on conflict (setting_key) do nothing;

insert into public.app_feature_flags (feature_key, label_en, label_bn, description_en, description_bn, is_enabled, sort_order)
values
  ('attendance', 'Attendance', 'হাজিরা', 'Daily attendance tracking and duty status logging.', 'দৈনিক হাজিরা ও ডিউটি স্ট্যাটাস রেকর্ড।', true, 1),
  ('overtime', 'Overtime', 'ওভারটাইম', '208-hour OT tracking with historical rate snapshots.', '২০৮-ঘণ্টা ওভারটাইম ও পুরনো রেট স্ন্যাপশট।', true, 2),
  ('salary', 'Salary Engine', 'বেতন হিসাব', 'Monthly gross, basic, bonus, and deduction engine.', 'মাসিক বেতন, বোনাস ও কর্তনের হিসাব।', true, 3),
  ('payslip', 'PaySlip', 'পে-স্লিপ', 'Monthly locked PaySlip generation and print view.', 'মাসিক লক করা পে-স্লিপ তৈরি ও প্রিন্ট।', true, 4),
  ('leaves', 'Leaves & Holidays', 'ছুটি ও উৎসব', 'Leave requests, balances, and holiday calendar.', 'ছুটির আবেদন, ব্যালেন্স ও ছুটির তালিকা।', true, 5),
  ('reports', 'Reports', 'রিপোর্ট', 'Yearly salary and overtime analytical reports.', 'বার্ষিক বেতন ও ওভারটাইম রিপোর্ট।', true, 6),
  ('settlement', 'Final Settlement', 'চূড়ান্ত পাওনা', 'Exit benefit and gratuity reconciliation engine.', 'চাকরি অবসানের পাওনা ও গ্র্যাচুইটি হিসাব।', true, 7),
  ('calculator', 'Calculator', 'ক্যালকুলেটর', 'Quick OT and salary estimation tool.', 'তাৎক্ষণিক ওটি ও বেতন ক্যালকুলেটর।', true, 8),
  ('info_hub', 'Info Hub', 'তথ্য ভাণ্ডার', 'Bangladesh labor law guides and helplines.', 'শ্রম আইন গাইড ও সরকারি হেল্পলাইন।', true, 9),
  ('notifications', 'Notifications', 'নোটিফিকেশন', 'In-app reminders and admin announcements.', 'রিমাইন্ডার ও অ্যাডমিন ঘোষণা।', true, 10),
  ('profile', 'Profile', 'প্রোফাইল', 'Worker profile, Digital ID, and workplace rules.', 'প্রোফাইল, ডিজিটাল আইডি ও কাজের নিয়ম।', true, 11),
  ('demo_mode', 'Demo Mode', 'ডেমো মোড', 'Permanent local-only interactive demo worker account.', 'অফলাইন লোকাল ডেমো শ্রমিক অ্যাকাউন্ট।', true, 12)
on conflict (feature_key) do nothing;

-- =============================================================================
-- MANUAL SECURE INITIAL SUPER ADMIN PROVISIONING INSTRUCTIONS (DO NOT COMMIT PASSWORD):
--
-- 1. Open Supabase Dashboard → Authentication → Users → "Add user".
-- 2. Enter email: admin@gmail.com
-- 3. Set a strong, unique password directly in Supabase (enable "Auto Confirm User").
-- 4. Run this SQL in the Supabase SQL Editor (replacing zero passwords):
--
--    update public.users
--    set role = 'admin', is_banned = false
--    where lower(email) = 'admin@gmail.com';
--
--    insert into public.admin_roles (user_id, admin_role, is_active, notes)
--    select id, 'super_admin', true, 'Initial platform Super Admin'
--    from public.users
--    where lower(email) = 'admin@gmail.com'
--    on conflict (user_id) do update
--      set admin_role = 'super_admin', is_active = true, updated_at = now();
--
-- ROLLBACK NOTE:
-- If rollback is ever required, drop the newly added tables (admin_user_notes,
-- support_ticket_notes, support_tickets, content_items, app_feature_flags,
-- app_settings, admin_audit_logs, platform_holidays, platform_designations,
-- system_error_logs, admin_roles) and RPCs. Existing worker tables remain untouched.
-- =============================================================================
