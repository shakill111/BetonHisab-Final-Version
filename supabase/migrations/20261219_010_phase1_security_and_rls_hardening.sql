-- =============================================================================
-- BetonHisab — Migration 010: Phase 1 Security & RLS Hardening
-- Additive, idempotent migration. Does NOT drop tables or delete user data.
-- NOTE: Must be applied manually in Supabase SQL Editor and tested against
--       live authenticated/anon JWTs before marking live RLS verified.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Harden helper trigger functions with explicit search_path
-- -----------------------------------------------------------------------------
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.set_leave_holiday_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Restrict is_admin() execution to authenticated users and service_role
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. Prevent privilege escalation & self-unban on public.users
--    (Fixes critical gap where a banned user could UPDATE is_banned = false)
-- -----------------------------------------------------------------------------
create or replace function public.prevent_user_privilege_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() = 'service_role' or public.is_admin() then
    return new;
  end if;

  if new.id is distinct from old.id then
    raise exception 'Cannot change user id';
  end if;

  if new.role is distinct from old.role then
    raise exception 'Cannot change user role';
  end if;

  if new.is_banned is distinct from old.is_banned then
    raise exception 'Cannot change ban status';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_prevent_user_privilege_escalation on public.users;
create trigger trg_prevent_user_privilege_escalation
before update on public.users
for each row execute function public.prevent_user_privilege_escalation();

drop policy if exists "Users view own record or admins view all" on public.users;
create policy "Users view own record or admins view all"
  on public.users for select
  to authenticated
  using (auth.uid() = id or public.is_admin());

drop policy if exists "Users insert own record" on public.users;
create policy "Users insert own record"
  on public.users for insert
  to authenticated
  with check (auth.uid() = id and role = 'worker' and is_banned = false);

drop policy if exists "Users update own language preference" on public.users;
create policy "Users update own language preference"
  on public.users for update
  to authenticated
  using ((auth.uid() = id and is_banned = false) or public.is_admin())
  with check (
    public.is_admin()
    or (auth.uid() = id and role = 'worker' and is_banned = false)
  );

drop policy if exists "Admins delete users" on public.users;
create policy "Admins delete users"
  on public.users for delete
  to authenticated
  using (public.is_admin());

-- -----------------------------------------------------------------------------
-- 3. Prevent workers from promoting notifications to global broadcasts
--    (Fixes high gap in notifications UPDATE policy missing is_global = false)
-- -----------------------------------------------------------------------------
drop policy if exists "Workers read own and global notifications" on public.notifications;
create policy "Workers read own and global notifications"
  on public.notifications for select
  to authenticated
  using (auth.uid() = user_id or is_global = true or public.is_admin());

drop policy if exists "Workers insert own or admins broadcast global" on public.notifications;
create policy "Workers insert own or admins broadcast global"
  on public.notifications for insert
  to authenticated
  with check ((auth.uid() = user_id and is_global = false) or public.is_admin());

drop policy if exists "Workers update own or admins update all notifications" on public.notifications;
create policy "Workers update own or admins update all notifications"
  on public.notifications for update
  to authenticated
  using ((auth.uid() = user_id and is_global = false) or public.is_admin())
  with check ((auth.uid() = user_id and is_global = false) or public.is_admin());

drop policy if exists "Workers delete own or admins delete notifications" on public.notifications;
create policy "Workers delete own or admins delete notifications"
  on public.notifications for delete
  to authenticated
  using ((auth.uid() = user_id and is_global = false) or public.is_admin());

-- -----------------------------------------------------------------------------
-- 4. Enforce explicit TO authenticated and owner immutability on user-owned tables
-- -----------------------------------------------------------------------------

-- profiles
drop policy if exists "Workers view own profile or admins view all" on public.profiles;
create policy "Workers view own profile or admins view all"
  on public.profiles for select
  to authenticated
  using (auth.uid() = id or public.is_admin());

drop policy if exists "Workers insert own profile" on public.profiles;
create policy "Workers insert own profile"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "Workers update own profile or admins update all" on public.profiles;
create policy "Workers update own profile or admins update all"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id or public.is_admin())
  with check (auth.uid() = id or public.is_admin());

drop policy if exists "Workers delete own profile or admins delete all" on public.profiles;
create policy "Workers delete own profile or admins delete all"
  on public.profiles for delete
  to authenticated
  using (auth.uid() = id or public.is_admin());

-- worker_preferences
drop policy if exists "Workers manage own preferences" on public.worker_preferences;
create policy "Workers manage own preferences"
  on public.worker_preferences for all
  to authenticated
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

-- attendance
drop policy if exists "Workers read own attendance" on public.attendance;
create policy "Workers read own attendance"
  on public.attendance for select
  to authenticated
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Workers insert own attendance" on public.attendance;
create policy "Workers insert own attendance"
  on public.attendance for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Workers update own attendance" on public.attendance;
create policy "Workers update own attendance"
  on public.attendance for update
  to authenticated
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

drop policy if exists "Workers delete own attendance" on public.attendance;
create policy "Workers delete own attendance"
  on public.attendance for delete
  to authenticated
  using (auth.uid() = user_id or public.is_admin());

-- overtime
drop policy if exists "Workers read own overtime" on public.overtime;
create policy "Workers read own overtime"
  on public.overtime for select
  to authenticated
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Workers insert own overtime" on public.overtime;
create policy "Workers insert own overtime"
  on public.overtime for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Workers update own overtime" on public.overtime;
create policy "Workers update own overtime"
  on public.overtime for update
  to authenticated
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

drop policy if exists "Workers delete own overtime" on public.overtime;
create policy "Workers delete own overtime"
  on public.overtime for delete
  to authenticated
  using (auth.uid() = user_id or public.is_admin());

-- pay_slips
drop policy if exists "Workers view own pay slips or admins view all" on public.pay_slips;
create policy "Workers view own pay slips or admins view all"
  on public.pay_slips for select
  to authenticated
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Workers insert own pay slips" on public.pay_slips;
create policy "Workers insert own pay slips"
  on public.pay_slips for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Workers update own pay slips or admins update" on public.pay_slips;
create policy "Workers update own pay slips or admins update"
  on public.pay_slips for update
  to authenticated
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

drop policy if exists "Workers delete own pay slips or admins delete" on public.pay_slips;
create policy "Workers delete own pay slips or admins delete"
  on public.pay_slips for delete
  to authenticated
  using (auth.uid() = user_id or public.is_admin());

-- leaves
drop policy if exists "Workers read own leaves or admins read all" on public.leaves;
create policy "Workers read own leaves or admins read all"
  on public.leaves for select
  to authenticated
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Workers submit own leave requests" on public.leaves;
create policy "Workers submit own leave requests"
  on public.leaves for insert
  to authenticated
  with check (auth.uid() = user_id or public.is_admin());

drop policy if exists "Workers update own leaves or admins review" on public.leaves;
create policy "Workers update own leaves or admins review"
  on public.leaves for update
  to authenticated
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

drop policy if exists "Workers delete own leaves or admins delete" on public.leaves;
create policy "Workers delete own leaves or admins delete"
  on public.leaves for delete
  to authenticated
  using (auth.uid() = user_id or public.is_admin());

-- Tables introduced in migration 009 (only harden if they exist)
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'leave_category_rules') then
    execute 'drop policy if exists "Users read own leave rules" on public.leave_category_rules';
    execute 'create policy "Users read own leave rules" on public.leave_category_rules for select to authenticated using (auth.uid() = user_id or public.is_admin())';
    execute 'drop policy if exists "Users insert own leave rules" on public.leave_category_rules';
    execute 'create policy "Users insert own leave rules" on public.leave_category_rules for insert to authenticated with check (auth.uid() = user_id or public.is_admin())';
    execute 'drop policy if exists "Users update own leave rules" on public.leave_category_rules';
    execute 'create policy "Users update own leave rules" on public.leave_category_rules for update to authenticated using (auth.uid() = user_id or public.is_admin()) with check (auth.uid() = user_id or public.is_admin())';
    execute 'drop policy if exists "Users delete own leave rules" on public.leave_category_rules';
    execute 'create policy "Users delete own leave rules" on public.leave_category_rules for delete to authenticated using (auth.uid() = user_id or public.is_admin())';
  end if;

  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'leave_balance_adjustments') then
    execute 'drop policy if exists "Users read own leave adjustments" on public.leave_balance_adjustments';
    execute 'create policy "Users read own leave adjustments" on public.leave_balance_adjustments for select to authenticated using (auth.uid() = user_id or public.is_admin())';
    execute 'drop policy if exists "Users insert own leave adjustments" on public.leave_balance_adjustments';
    execute 'create policy "Users insert own leave adjustments" on public.leave_balance_adjustments for insert to authenticated with check (auth.uid() = user_id or public.is_admin())';
    execute 'drop policy if exists "Users update own leave adjustments" on public.leave_balance_adjustments';
    execute 'create policy "Users update own leave adjustments" on public.leave_balance_adjustments for update to authenticated using (auth.uid() = user_id or public.is_admin()) with check (auth.uid() = user_id or public.is_admin())';
    execute 'drop policy if exists "Users delete own leave adjustments" on public.leave_balance_adjustments';
    execute 'create policy "Users delete own leave adjustments" on public.leave_balance_adjustments for delete to authenticated using (auth.uid() = user_id or public.is_admin())';
  end if;

  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'holiday_events') then
    execute 'drop policy if exists "Users read own holiday events" on public.holiday_events';
    execute 'create policy "Users read own holiday events" on public.holiday_events for select to authenticated using (auth.uid() = user_id or public.is_admin())';
    execute 'drop policy if exists "Users insert own holiday events" on public.holiday_events';
    execute 'create policy "Users insert own holiday events" on public.holiday_events for insert to authenticated with check (auth.uid() = user_id or public.is_admin())';
    execute 'drop policy if exists "Users update own holiday events" on public.holiday_events';
    execute 'create policy "Users update own holiday events" on public.holiday_events for update to authenticated using (auth.uid() = user_id or public.is_admin()) with check (auth.uid() = user_id or public.is_admin())';
    execute 'drop policy if exists "Users delete own holiday events" on public.holiday_events';
    execute 'create policy "Users delete own holiday events" on public.holiday_events for delete to authenticated using (auth.uid() = user_id or public.is_admin())';
  end if;

  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'leave_policy_settings') then
    execute 'drop policy if exists "Users read own leave policy settings" on public.leave_policy_settings';
    execute 'create policy "Users read own leave policy settings" on public.leave_policy_settings for select to authenticated using (auth.uid() = user_id or public.is_admin())';
    execute 'drop policy if exists "Users insert own leave policy settings" on public.leave_policy_settings';
    execute 'create policy "Users insert own leave policy settings" on public.leave_policy_settings for insert to authenticated with check (auth.uid() = user_id or public.is_admin())';
    execute 'drop policy if exists "Users update own leave policy settings" on public.leave_policy_settings';
    execute 'create policy "Users update own leave policy settings" on public.leave_policy_settings for update to authenticated using (auth.uid() = user_id or public.is_admin()) with check (auth.uid() = user_id or public.is_admin())';
    execute 'drop policy if exists "Users delete own leave policy settings" on public.leave_policy_settings';
    execute 'create policy "Users delete own leave policy settings" on public.leave_policy_settings for delete to authenticated using (auth.uid() = user_id or public.is_admin())';
  end if;
end $$;
