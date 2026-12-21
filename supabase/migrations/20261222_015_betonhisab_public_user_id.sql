-- =============================================================================
-- BetonHisab — Migration 015: Permanent 9-Digit BetonHisab Public User ID
-- Purely additive & idempotent. Does NOT modify migrations 001–014, drop tables,
-- or delete/overwrite existing user data.
--
-- DESIGN OVERVIEW:
-- 1. Canonical column: public.users.public_id (text, 9 ASCII digits: 100000000–999999999).
--    UUID (public.users.id) remains the sole internal primary key & RLS ownership key.
-- 2. Permanent non-reuse registry: public.allocated_public_ids has NO foreign key
--    ON DELETE CASCADE, so a deleted user's 9-digit ID can NEVER be reused.
--    RLS is enabled with zero client policies and privileges revoked from
--    public, anon, and authenticated (accessed solely by SECURITY DEFINER logic).
-- 3. Cryptographically secure generation: pgcrypto gen_random_bytes(4) with
--    rejection sampling (no modulo bias), atomic reservation via PK conflict
--    handling, and bounded retry (64 attempts) with explicit error if exhausted.
-- 4. Automatic assignment: BEFORE INSERT trigger on public.users ignores any
--    client-supplied public_id and always assigns a unique generated value.
--    Works identically for email/password signups, Google OAuth signups, and
--    direct server-side inserts.
-- 5. Strict immutability: BEFORE UPDATE trigger rejects ANY modification once
--    public_id is non-null (and rejects manual client assignment if somehow null).
-- 6. Safe, idempotent backfill: assigns IDs to all pre-existing public.users
--    rows with public_id IS NULL, then enforces NOT NULL, UNIQUE, and CHECK.
-- 7. Must be applied manually in Supabase SQL Editor and verified with live
--    authenticated/anon JWTs before marking live DB verification complete.
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. Permanent non-reuse reservation table (internal; no client access)
-- -----------------------------------------------------------------------------
create table if not exists public.allocated_public_ids (
  public_id text primary key check (public_id ~ '^[1-9][0-9]{8}$'),
  allocated_at timestamptz not null default now()
);

alter table public.allocated_public_ids enable row level security;
revoke all on table public.allocated_public_ids from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Add public_id column to canonical public.users table (nullable for backfill)
-- -----------------------------------------------------------------------------
alter table public.users
  add column if not exists public_id text;

-- -----------------------------------------------------------------------------
-- 3. Cryptographically secure, collision-safe, non-reusable 9-digit allocator
--    Range: 100000000–999999999 (900,000,000 values)
--    Rejection sampling cutoff: 3,600,000,000 = floor(2^32 / 900,000,000) * 900,000,000
-- -----------------------------------------------------------------------------
create or replace function public.allocate_unique_betonhisab_public_id()
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_range_size constant bigint := 900000000;
  v_cutoff     constant bigint := 3600000000;
  v_max_tries  constant integer := 64;
  v_bytes      bytea;
  v_raw        bigint;
  v_candidate  text;
  v_attempt    integer;
begin
  for v_attempt in 1..v_max_tries loop
    v_bytes := gen_random_bytes(4);
    v_raw :=
      (get_byte(v_bytes, 0)::bigint << 24) |
      (get_byte(v_bytes, 1)::bigint << 16) |
      (get_byte(v_bytes, 2)::bigint << 8)  |
      get_byte(v_bytes, 3)::bigint;

    -- Eliminate modulo bias cleanly
    if v_raw >= v_cutoff then
      continue;
    end if;

    v_candidate := (100000000 + (v_raw % v_range_size))::text;

    -- Atomically reserve ID forever (safe under concurrent signups)
    insert into public.allocated_public_ids (public_id)
    values (v_candidate)
    on conflict (public_id) do nothing;

    if found and not exists (
      select 1 from public.users u where u.public_id = v_candidate
    ) then
      return v_candidate;
    end if;
  end loop;

  raise exception 'Unable to allocate unique BetonHisab Public ID after % attempts', v_max_tries;
end;
$$;

revoke all on function public.allocate_unique_betonhisab_public_id() from public, anon, authenticated;
grant execute on function public.allocate_unique_betonhisab_public_id() to service_role;

-- -----------------------------------------------------------------------------
-- 4. BEFORE INSERT trigger: always generate on DB side, ignore client input
-- -----------------------------------------------------------------------------
create or replace function public.assign_betonhisab_public_id()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  -- Unconditionally generate a permanent DB-side ID on insert so clients
  -- cannot choose, predict, or inject their own public_id.
  new.public_id := public.allocate_unique_betonhisab_public_id();
  return new;
end;
$$;

revoke all on function public.assign_betonhisab_public_id() from public, anon, authenticated;

drop trigger if exists trg_assign_betonhisab_public_id on public.users;
create trigger trg_assign_betonhisab_public_id
  before insert on public.users
  for each row execute function public.assign_betonhisab_public_id();

-- -----------------------------------------------------------------------------
-- 5. Strengthen prevent_user_privilege_escalation() with strict public_id immutability
--    Preserves existing id, role, is_banned protections and updated_at trigger.
-- -----------------------------------------------------------------------------
create or replace function public.prevent_user_privilege_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Permanent immutability: once assigned, public_id can NEVER be altered
  -- by users, admins, or service calls.
  if old.public_id is not null and new.public_id is distinct from old.public_id then
    raise exception 'Cannot modify permanent BetonHisab Public ID';
  end if;

  -- Prevent non-privileged manual assignment if an existing row ever had NULL public_id
  if old.public_id is null
     and new.public_id is not null
     and auth.role() is distinct from 'service_role'
     and current_user not in ('postgres', 'supabase_admin') then
    raise exception 'Cannot manually assign BetonHisab Public ID';
  end if;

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

-- Re-attach trigger idempotently (same name from Migration 010)
drop trigger if exists trg_prevent_user_privilege_escalation on public.users;
create trigger trg_prevent_user_privilege_escalation
  before update on public.users
  for each row execute function public.prevent_user_privilege_escalation();

-- -----------------------------------------------------------------------------
-- 6. Safe, idempotent backfill for all pre-existing users
-- -----------------------------------------------------------------------------
do $$
declare
  v_row record;
  v_new_id text;
begin
  -- Ensure any already-assigned valid IDs are recorded in the permanent registry
  insert into public.allocated_public_ids (public_id)
  select u.public_id
  from public.users u
  where u.public_id is not null
    and u.public_id ~ '^[1-9][0-9]{8}$'
  on conflict (public_id) do nothing;

  -- Backfill every row lacking a public_id in deterministic order
  for v_row in
    select id
    from public.users
    where public_id is null
    order by created_at asc, id asc
  loop
    v_new_id := public.allocate_unique_betonhisab_public_id();
    update public.users
    set public_id = v_new_id
    where id = v_row.id
      and public_id is null;
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 7. Enforce NOT NULL, format CHECK, and UNIQUE constraints after backfill
-- -----------------------------------------------------------------------------
alter table public.users
  alter column public_id set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'users_public_id_format_check'
      and conrelid = 'public.users'::regclass
  ) then
    alter table public.users
      add constraint users_public_id_format_check
      check (public_id ~ '^[1-9][0-9]{8}$');
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'users_public_id_key'
      and conrelid = 'public.users'::regclass
  ) then
    alter table public.users
      add constraint users_public_id_key
      unique (public_id);
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 8. Keep handle_new_auth_user() safe for email/password & Google OAuth signups
--    (Inserts rely on trg_assign_betonhisab_public_id; ON CONFLICT never alters
--     an existing public_id.)
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.users (id, email, role, language_pref, is_banned)
  values (
    new.id,
    coalesce(new.email, ''),
    'worker',
    'bn',
    false
  )
  on conflict (id) do update
    set email = excluded.email;
  return new;
end;
$$;
