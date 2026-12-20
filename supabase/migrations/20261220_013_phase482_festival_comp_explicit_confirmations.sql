-- =============================================================================
-- Migration: 20261220_013_phase482_festival_comp_explicit_confirmations
-- Phase 4.8.2: Additive explicit confirmation states for BLA Sec. 119(1)
--              dearness allowance (DA), ad-hoc/interim wage, and food-grain
--              proviso on public.festival_compensation_inputs.
--
-- SAFETY & BACKWARD COMPATIBILITY NOTES:
-- 1. Purely additive migration. Does NOT modify migrations 001–012, existing
--    saved rows, RLS policies, grants, or locked PaySlip snapshots.
-- 2. All three new status columns default to 'unknown' so pre-existing saved
--    rows are NEVER silently upgraded to 'confirmed_zero' or 'not_applicable'.
-- 3. New CHECK constraints are added with NOT VALID so existing rows created
--    before this migration are never invalidated or rejected during deployment,
--    while all subsequent INSERT/UPDATE writes strictly enforce consistency.
-- 4. Strict owner-only RLS policies from migration 012 remain unchanged.
-- 5. NOTE: Live Supabase execution and live JWT/RLS testing must be performed
--    in the target Supabase project after applying this migration.
-- =============================================================================

alter table public.festival_compensation_inputs
  add column if not exists da_status text not null default 'unknown',
  add column if not exists adhoc_status text not null default 'unknown',
  add column if not exists food_grain_status text not null default 'unknown';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'festival_comp_inputs_da_status_check'
      and conrelid = 'public.festival_compensation_inputs'::regclass
  ) then
    alter table public.festival_compensation_inputs
      add constraint festival_comp_inputs_da_status_check
      check (
        da_status = 'unknown'
        or (
          da_status = 'confirmed_zero'
          and (dearness_allowance_paid is null or dearness_allowance_paid = 0)
        )
        or (
          da_status = 'amount_entered'
          and dearness_allowance_paid is not null
          and dearness_allowance_paid >= 0
        )
      ) not valid;
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'festival_comp_inputs_adhoc_status_check'
      and conrelid = 'public.festival_compensation_inputs'::regclass
  ) then
    alter table public.festival_compensation_inputs
      add constraint festival_comp_inputs_adhoc_status_check
      check (
        adhoc_status = 'unknown'
        or (
          adhoc_status = 'confirmed_zero'
          and (adhoc_interim_wage_paid is null or adhoc_interim_wage_paid = 0)
        )
        or (
          adhoc_status = 'amount_entered'
          and adhoc_interim_wage_paid is not null
          and adhoc_interim_wage_paid >= 0
        )
      ) not valid;
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'festival_comp_inputs_food_grain_status_check'
      and conrelid = 'public.festival_compensation_inputs'::regclass
  ) then
    alter table public.festival_compensation_inputs
      add constraint festival_comp_inputs_food_grain_status_check
      check (
        food_grain_status = 'unknown'
        or (
          food_grain_status = 'not_applicable'
          and food_grain_applicable = false
          and (food_grain_cash_equivalent is null or food_grain_cash_equivalent = 0)
        )
        or (
          food_grain_status = 'applicable'
          and food_grain_applicable = true
          and food_grain_cash_equivalent is not null
          and food_grain_cash_equivalent > 0
        )
      ) not valid;
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'festival_comp_inputs_verified_explicit_check'
      and conrelid = 'public.festival_compensation_inputs'::regclass
  ) then
    alter table public.festival_compensation_inputs
      add constraint festival_comp_inputs_verified_explicit_check
      check (
        source_verified = false
        or (
          verification_provenance = 'user_attested_payroll_record'
          and full_time_wages_paid is not null
          and full_time_wages_paid > 0
          and actual_worked_days_in_preceding_month is not null
          and actual_worked_days_in_preceding_month > 0
          and da_status in ('confirmed_zero', 'amount_entered')
          and adhoc_status in ('confirmed_zero', 'amount_entered')
          and food_grain_status in ('not_applicable', 'applicable')
        )
      ) not valid;
  end if;
end $$;
