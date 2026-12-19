-- ============================================================================
-- Migration: 20261219_011_phase3_wage_schedule_and_category
-- Phase 3: Employment category separation (worker vs employee) & legal wage
--          schedule metadata columns (forward-only, zero data loss).
--
-- SAFETY NOTES:
-- 1. Never edits already-applied migrations (001 through 010 remain intact).
-- 2. Never drops/recreates tables and never modifies existing user records.
-- 3. Does NOT introduce or modify the future 9-digit public user ID (Phase 4+).
--    `auth.uid()` (UUID) and `profiles.worker_id` (factory badge text) stay separate.
-- 4. Rollback: drop added columns if needed (`employment_category` on profiles,
--    and legal metadata columns on grades). Existing rows remain intact.
-- ============================================================================

-- 1. Add optional employment category to worker/employee profiles (default: 'worker')
alter table public.profiles
  add column if not exists employment_category text not null default 'worker';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_employment_category_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_employment_category_check
      check (employment_category in ('worker', 'employee'));
  end if;
end $$;

-- Forward-only default for NEW profiles: legally effective 2023 RMG Gazette (NOT 2026 draft).
-- Existing rows retain their saved `wage_schedule_id` unchanged.
alter table public.profiles
  alter column wage_schedule_id set default 'rmg-2023';

create index if not exists idx_profiles_employment_category
  on public.profiles (employment_category);

-- 2. Add legal verification & effective-date metadata columns to public.grades
alter table public.grades
  add column if not exists legal_status text not null default 'unverified';

alter table public.grades
  add column if not exists effective_from date;

alter table public.grades
  add column if not exists effective_to date;

alter table public.grades
  add column if not exists source_reference text not null default '';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'grades_legal_status_check'
      and conrelid = 'public.grades'::regclass
  ) then
    alter table public.grades
      add constraint grades_legal_status_check
      check (legal_status in ('verified_gazetted', 'draft', 'proposed', 'superseded', 'unverified'));
  end if;
end $$;

-- Tag seeded schedule metadata accurately without altering any wage numbers or user profiles
update public.grades
set
  legal_status = 'verified_gazetted',
  effective_from = '2023-12-01',
  effective_to = null,
  source_reference = 'Bangladesh Gazette Extraordinary, Dec 20, 2023 (Schedule "Ka")'
where schedule_id = 'rmg-2023';

update public.grades
set
  legal_status = 'draft',
  effective_from = null,
  effective_to = null,
  source_reference = 'Draft Gazette Notification No. 40.04.0000.000.002.36.0008.26.243 (Dec 12, 2026)'
where schedule_id = 'rmg-2026';
