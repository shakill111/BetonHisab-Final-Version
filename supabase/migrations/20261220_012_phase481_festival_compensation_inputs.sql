-- =============================================================================
-- Migration: 20261220_012_phase481_festival_compensation_inputs
-- Phase 4.8.1: Dedicated user-owned persistence for BLA Sec. 119(1) preceding-
--              month festival-duty compensatory wage inputs & manual payouts.
--
-- SAFETY & BACKWARD COMPATIBILITY NOTES:
-- 1. Purely additive migration. Does NOT modify migrations 001–011 or any
--    existing table, column, policy, or locked PaySlip snapshot.
-- 2. Strict owner isolation: SELECT, INSERT, UPDATE, and DELETE policies are
--    scoped strictly to `to authenticated` with `auth.uid() = user_id` (no
--    anonymous access, no cross-user access, no admin override on personal
--    wage attestation records).
-- 3. `food_grain_cash_equivalent` cannot be positive unless
--    `food_grain_applicable = true`.
-- 4. `source_verified = true` requires explicit user-attested provenance
--    (`user_attested_payroll_record`), positive full-time wages, and positive
--    actual preceding-month worked days (never assumes /26 or /30).
-- 5. NOTE: Live Supabase execution and live JWT/RLS testing must be performed
--    in the target Supabase project after applying this migration.
-- =============================================================================

create table if not exists public.festival_compensation_inputs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  festival_date date not null,
  preceding_month_year text not null
    check (preceding_month_year ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  full_time_wages_paid numeric(12,2) null
    check (full_time_wages_paid is null or full_time_wages_paid >= 0),
  dearness_allowance_paid numeric(12,2) null
    check (dearness_allowance_paid is null or dearness_allowance_paid >= 0),
  adhoc_interim_wage_paid numeric(12,2) null
    check (adhoc_interim_wage_paid is null or adhoc_interim_wage_paid >= 0),
  food_grain_applicable boolean not null default false,
  food_grain_cash_equivalent numeric(12,2) null
    check (food_grain_cash_equivalent is null or food_grain_cash_equivalent >= 0),
  actual_worked_days_in_preceding_month numeric(5,2) null
    check (
      actual_worked_days_in_preceding_month is null
      or (actual_worked_days_in_preceding_month > 0 and actual_worked_days_in_preceding_month <= 31)
    ),
  source_verified boolean not null default false,
  verification_provenance text not null default 'unverified'
    check (verification_provenance in ('user_attested_payroll_record', 'unverified')),
  source_note text not null default '',
  manual_confirmed_amount numeric(12,2) null
    check (manual_confirmed_amount is null or manual_confirmed_amount >= 0),
  manual_confirmation_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint festival_comp_inputs_user_date_unique
    unique (user_id, festival_date),
  constraint festival_comp_inputs_food_grain_proviso_check
    check (
      food_grain_applicable = true
      or food_grain_cash_equivalent is null
      or food_grain_cash_equivalent = 0
    ),
  constraint festival_comp_inputs_verified_basis_check
    check (
      source_verified = false
      or (
        verification_provenance = 'user_attested_payroll_record'
        and full_time_wages_paid is not null
        and full_time_wages_paid > 0
        and actual_worked_days_in_preceding_month is not null
        and actual_worked_days_in_preceding_month > 0
      )
    )
);

-- Keep updated_at current using the search_path-hardened trigger function from migration 010
drop trigger if exists trg_festival_comp_inputs_updated_at on public.festival_compensation_inputs;
create trigger trg_festival_comp_inputs_updated_at
  before update on public.festival_compensation_inputs
  for each row execute function public.set_leave_holiday_updated_at();

create index if not exists idx_festival_comp_inputs_user_date
  on public.festival_compensation_inputs (user_id, festival_date desc);

create index if not exists idx_festival_comp_inputs_user_prev_month
  on public.festival_compensation_inputs (user_id, preceding_month_year);

-- Explicit privileges: deny anon/public, allow authenticated subject to RLS
revoke all on table public.festival_compensation_inputs from public, anon;
grant select, insert, update, delete on table public.festival_compensation_inputs to authenticated;

-- Strict Row-Level Security (owner-only isolation)
alter table public.festival_compensation_inputs enable row level security;

drop policy if exists "Users read own festival compensation inputs" on public.festival_compensation_inputs;
create policy "Users read own festival compensation inputs"
  on public.festival_compensation_inputs for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users insert own festival compensation inputs" on public.festival_compensation_inputs;
create policy "Users insert own festival compensation inputs"
  on public.festival_compensation_inputs for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users update own festival compensation inputs" on public.festival_compensation_inputs;
create policy "Users update own festival compensation inputs"
  on public.festival_compensation_inputs for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users delete own festival compensation inputs" on public.festival_compensation_inputs;
create policy "Users delete own festival compensation inputs"
  on public.festival_compensation_inputs for delete
  to authenticated
  using (auth.uid() = user_id);
