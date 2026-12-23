-- =============================================================================
-- Migration: 20261223_017_effective_dated_compensation
-- Effective-Dated Compensation Versioning & Overtime Rate Provenance Snapshots
--
-- SAFETY & BACKWARD COMPATIBILITY NOTES:
-- 1. Purely additive, forward-only, idempotent migration.
--    Does NOT alter or delete migrations 001–016, existing user rows, or
--    locked PaySlip snapshots.
-- 2. Adds nullable historical rate/provenance snapshot columns to public.overtime
--    so new & updated OT entries permanently record the exact rate, snack/night
--    allowance amounts, compensation version ID, and provenance active on the
--    work date. Legacy rows keep NULL snapshot columns and preserve their exact
--    saved `calculated_amount` untouched (never guessed or overwritten).
-- 3. Creates public.workplace_settings_versions for owner-scoped cross-device
--    cloud persistence of date-effective shift, allowance, and full compensation
--    versions (salary, OT rate, snack, night, bonuses, grade/schedule metadata).
-- 4. Strict Row-Level Security (owner-only isolation):
--    `revoke all ... from public, anon;`
--    `grant select, insert, update, delete ... to authenticated;`
--    All 4 policies use `to authenticated` with `auth.uid() = user_id`
--    (no anonymous access, no cross-user access, no admin override on personal
--    compensation history).
-- 5. NOTE: Do NOT run against production without explicit authorization.
--    Live Supabase execution & live JWT/RLS verification remain required.
-- =============================================================================

-- 1. Additive historical rate & provenance snapshot columns on public.overtime
alter table public.overtime
  add column if not exists applied_hourly_ot_rate numeric(10, 2) null
    check (applied_hourly_ot_rate is null or applied_hourly_ot_rate >= 0),
  add column if not exists applied_snack_rate numeric(10, 2) null
    check (applied_snack_rate is null or applied_snack_rate >= 0),
  add column if not exists applied_night_rate numeric(10, 2) null
    check (applied_night_rate is null or applied_night_rate >= 0),
  add column if not exists pure_ot_amount numeric(10, 2) null
    check (pure_ot_amount is null or pure_ot_amount >= 0),
  add column if not exists snack_allowance_amount numeric(10, 2) null
    check (snack_allowance_amount is null or snack_allowance_amount >= 0),
  add column if not exists night_allowance_amount numeric(10, 2) null
    check (night_allowance_amount is null or night_allowance_amount >= 0),
  add column if not exists compensation_version_id text null,
  add column if not exists rate_provenance text null
    check (
      rate_provenance is null
      or rate_provenance in (
        'snapshot_verified',
        'effective_version',
        'legacy_verified',
        'unknown_legacy'
      )
    ),
  add column if not exists calculation_version text null;

create index if not exists idx_overtime_user_comp_version
  on public.overtime (user_id, compensation_version_id)
  where compensation_version_id is not null;

-- 2. Cloud-backed date-effective workplace & compensation versions
create table if not exists public.workplace_settings_versions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  client_version_id text not null,
  effective_from date not null,
  effective_to date null,
  shift_start text null,
  shift_end text null,
  normal_daily_working_hours numeric(5, 2) null
    check (normal_daily_working_hours is null or (normal_daily_working_hours >= 0 and normal_daily_working_hours <= 24)),
  break_duration_minutes integer null
    check (break_duration_minutes is null or (break_duration_minutes >= 0 and break_duration_minutes <= 720)),
  break_intervals jsonb not null default '[]'::jsonb,
  is_break_paid boolean null,
  weekly_off_day integer not null default 5
    check (weekly_off_day >= 0 and weekly_off_day <= 6),
  shift_provenance text not null default 'unverified'
    check (shift_provenance in ('user_entered', 'verified_source', 'system_default', 'unverified')),
  allowances jsonb not null default '{}'::jsonb,
  compensation jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint wpsv_user_client_version_unique
    unique (user_id, client_version_id),
  constraint wpsv_effective_range_check
    check (effective_to is null or effective_to >= effective_from)
);

-- Keep updated_at current using search_path-hardened trigger function from migration 010
drop trigger if exists trg_wpsv_updated_at on public.workplace_settings_versions;
create trigger trg_wpsv_updated_at
  before update on public.workplace_settings_versions
  for each row execute function public.set_leave_holiday_updated_at();

create index if not exists idx_wpsv_user_effective_from
  on public.workplace_settings_versions (user_id, effective_from desc);

create index if not exists idx_wpsv_user_effective_range
  on public.workplace_settings_versions (user_id, effective_from, effective_to);

-- Explicit privileges: deny anon/public, allow authenticated subject to RLS
revoke all on table public.workplace_settings_versions from public, anon;
grant select, insert, update, delete on table public.workplace_settings_versions to authenticated;

-- Strict Row-Level Security (owner-only isolation)
alter table public.workplace_settings_versions enable row level security;

drop policy if exists "Users read own workplace settings versions" on public.workplace_settings_versions;
create policy "Users read own workplace settings versions"
  on public.workplace_settings_versions for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users insert own workplace settings versions" on public.workplace_settings_versions;
create policy "Users insert own workplace settings versions"
  on public.workplace_settings_versions for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users update own workplace settings versions" on public.workplace_settings_versions;
create policy "Users update own workplace settings versions"
  on public.workplace_settings_versions for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users delete own workplace settings versions" on public.workplace_settings_versions;
create policy "Users delete own workplace settings versions"
  on public.workplace_settings_versions for delete
  to authenticated
  using (auth.uid() = user_id);
