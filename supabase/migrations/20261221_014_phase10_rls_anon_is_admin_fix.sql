-- =============================================================================
-- BetonHisab — Migration 014: Phase 10 RLS Anon/is_admin() & Format Hardening
-- Purely additive & idempotent. Does NOT drop tables, modify migrations 001–013,
-- or alter/delete any existing user data.
--
-- WHY THIS MIGRATION IS NEEDED:
-- Migration 010 revoked EXECUTE on public.is_admin() from PUBLIC and anon.
-- Policies on public.companies, public.ads, public.helplines, public.grades,
-- and storage.objects (bucket 'ads') still referenced public.is_admin() without
-- `TO authenticated`, which can trigger `permission denied for function is_admin`
-- for anonymous requests in PostgreSQL.
--
-- SAFETY NOTES:
-- 1. Zero destructive operations (no DROP TABLE, no TRUNCATE, no DELETE).
-- 2. Keeps public read access strictly for intentionally public records:
--    - starter companies where created_by IS NULL
--    - active welfare notices (public.ads where is_active = true)
--    - official helplines & wage grade reference tables
--    - public banner images in storage bucket 'ads'
-- 3. Adds pay_slips_month_year_format_check as NOT VALID so pre-existing rows
--    are never invalidated while future writes must match YYYY-MM.
-- 4. Must be applied manually in Supabase SQL Editor and verified against live
--    anon/authenticated JWTs before marking live RLS verified.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. public.companies: separate anon public read from authenticated read/write
-- -----------------------------------------------------------------------------
drop policy if exists "Anyone reads public or own companies" on public.companies;
drop policy if exists "Anon reads public starter companies" on public.companies;
create policy "Anon reads public starter companies"
  on public.companies for select
  to anon
  using (created_by is null);

drop policy if exists "Authenticated reads public or own companies" on public.companies;
create policy "Authenticated reads public or own companies"
  on public.companies for select
  to authenticated
  using (created_by is null or auth.uid() = created_by or public.is_admin());

drop policy if exists "Authenticated workers or admins insert companies" on public.companies;
create policy "Authenticated workers or admins insert companies"
  on public.companies for insert
  to authenticated
  with check (public.is_admin() or auth.uid() = created_by);

drop policy if exists "Creators or admins update companies" on public.companies;
create policy "Creators or admins update companies"
  on public.companies for update
  to authenticated
  using (public.is_admin() or auth.uid() = created_by)
  with check (public.is_admin() or auth.uid() = created_by);

drop policy if exists "Creators or admins delete companies" on public.companies;
create policy "Creators or admins delete companies"
  on public.companies for delete
  to authenticated
  using (public.is_admin() or auth.uid() = created_by);

-- -----------------------------------------------------------------------------
-- 2. public.ads: separate anon active-only read from authenticated admin read
-- -----------------------------------------------------------------------------
drop policy if exists "Public read active ads" on public.ads;
drop policy if exists "Anon reads active ads" on public.ads;
create policy "Anon reads active ads"
  on public.ads for select
  to anon
  using (is_active = true);

drop policy if exists "Authenticated reads active ads or admins read all" on public.ads;
create policy "Authenticated reads active ads or admins read all"
  on public.ads for select
  to authenticated
  using (is_active = true or public.is_admin());

drop policy if exists "Admins insert ads" on public.ads;
create policy "Admins insert ads"
  on public.ads for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "Admins update ads" on public.ads;
create policy "Admins update ads"
  on public.ads for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins delete ads" on public.ads;
create policy "Admins delete ads"
  on public.ads for delete
  to authenticated
  using (public.is_admin());

-- -----------------------------------------------------------------------------
-- 3. public.helplines & public.grades: scope admin write policies TO authenticated
-- -----------------------------------------------------------------------------
drop policy if exists "Admins insert helplines" on public.helplines;
create policy "Admins insert helplines"
  on public.helplines for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "Admins update helplines" on public.helplines;
create policy "Admins update helplines"
  on public.helplines for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins delete helplines" on public.helplines;
create policy "Admins delete helplines"
  on public.helplines for delete
  to authenticated
  using (public.is_admin());

drop policy if exists "Admins insert grades" on public.grades;
create policy "Admins insert grades"
  on public.grades for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "Admins update grades" on public.grades;
create policy "Admins update grades"
  on public.grades for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins delete grades" on public.grades;
create policy "Admins delete grades"
  on public.grades for delete
  to authenticated
  using (public.is_admin());

-- -----------------------------------------------------------------------------
-- 4. storage.objects (ads bucket): keep public read, scope admin writes TO authenticated
-- -----------------------------------------------------------------------------
drop policy if exists "Admins upload or delete ads images" on storage.objects;
drop policy if exists "Admins insert ads images" on storage.objects;
create policy "Admins insert ads images"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'ads' and public.is_admin());

drop policy if exists "Admins update ads images" on storage.objects;
create policy "Admins update ads images"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'ads' and public.is_admin())
  with check (bucket_id = 'ads' and public.is_admin());

drop policy if exists "Admins delete ads images" on storage.objects;
create policy "Admins delete ads images"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'ads' and public.is_admin());

-- -----------------------------------------------------------------------------
-- 5. public.pay_slips: additive NOT VALID month_year format constraint (YYYY-MM)
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'pay_slips_month_year_format_check'
      and conrelid = 'public.pay_slips'::regclass
  ) then
    alter table public.pay_slips
      add constraint pay_slips_month_year_format_check
      check (month_year ~ '^\d{4}-(0[1-9]|1[0-2])$') not valid;
  end if;
end $$;
