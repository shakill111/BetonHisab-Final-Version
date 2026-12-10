-- ============================================================================
-- ShromikMate: Bangladesh RMG Worker Management Schema (Supabase / PostgreSQL)
-- Reflects Bangladesh Labour Act 2006 (Sec. 108) & RMG Minimum Wage Gazette 2023
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. ENUMERATIONS & CONSTRAINTS
-- ----------------------------------------------------------------------------
create type public.user_role as enum ('worker', 'admin');
create type public.language_code as enum ('bn', 'en');
create type public.attendance_status as enum ('present', 'absent', 'friday_duty', 'holiday_duty');
create type public.leave_category as enum ('casual', 'sick', 'annual', 'maternity');
create type public.leave_approval_status as enum ('pending', 'approved', 'rejected');

-- ----------------------------------------------------------------------------
-- 2. CORE TABLES
-- ----------------------------------------------------------------------------

-- Application users (linked to Supabase auth.users)
create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique not null,
  role public.user_role not null default 'worker',
  language_pref public.language_code not null default 'bn',
  is_banned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Garment factories / companies and their branches
create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  branches text[] not null default '{}',
  min_wage_grade text not null default 'Grade 4',
  created_at timestamptz not null default now()
);

-- Official 2023 Bangladesh RMG Minimum Wage Grades
-- Standard 208-hour OT rule: default_ot_rate = ROUND((basic_wage / 208.0) * 2, 2)
-- Note: House rent, medical, conveyance, and food are excluded from OT base.
create table if not exists public.grades (
  id uuid primary key default gen_random_uuid(),
  grade_name text unique not null,
  basic_wage numeric(10, 2) not null check (basic_wage > 0),
  house_rent numeric(10, 2) not null default 0 check (house_rent >= 0),
  medical numeric(10, 2) not null default 750 check (medical >= 0),
  conveyance numeric(10, 2) not null default 450 check (conveyance >= 0),
  food numeric(10, 2) not null default 1250 check (food >= 0),
  default_ot_rate numeric(10, 2) generated always as (round((basic_wage / 208.0) * 2.0, 2)) stored,
  created_at timestamptz not null default now()
);

-- Worker employment & salary profile
create table if not exists public.profiles (
  id uuid primary key references public.users(id) on delete cascade,
  full_name text not null,
  company_id uuid references public.companies(id) on delete set null,
  branch text not null default '',
  worker_id text not null,
  join_date date not null default current_date,
  grade_id uuid references public.grades(id) on delete set null,
  base_salary numeric(10, 2) not null default 12500 check (base_salary >= 0),
  custom_ot_rate numeric(10, 2) check (custom_ot_rate is null or custom_ot_rate >= 0),
  attendance_bonus numeric(10, 2) not null default 300 check (attendance_bonus >= 0),
  target_bonus numeric(10, 2) not null default 0 check (target_bonus >= 0),
  festival_bonus numeric(10, 2) not null default 0 check (festival_bonus >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Daily attendance log (including Friday & Govt Holiday duty + compensatory adjustment)
create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  date date not null,
  status public.attendance_status not null default 'present',
  note text not null default '',
  is_holiday_adjustment boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, date)
);

-- Daily overtime log with Bangladesh RMG snack/night bill flags
create table if not exists public.overtime (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  date date not null,
  hours numeric(5, 2) not null default 0 check (hours >= 0 and hours <= 16),
  snack_bill boolean not null default false,
  night_bill boolean not null default false,
  calculated_amount numeric(10, 2) not null default 0 check (calculated_amount >= 0),
  created_at timestamptz not null default now(),
  unique (user_id, date)
);

-- Leave management (Casual 10d, Sick 14d, Annual, Maternity 112d)
create table if not exists public.leaves (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  leave_type public.leave_category not null,
  start_date date not null,
  end_date date not null,
  status public.leave_approval_status not null default 'pending',
  reason text not null default '',
  created_at timestamptz not null default now(),
  check (end_date >= start_date)
);

-- Monthly itemized pay slips
create table if not exists public.pay_slips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  month_year text not null, -- Format: YYYY-MM
  basic_salary numeric(10, 2) not null check (basic_salary >= 0),
  ot_amount numeric(10, 2) not null default 0 check (ot_amount >= 0),
  allowances numeric(10, 2) not null default 0 check (allowances >= 0),
  festival_bonus numeric(10, 2) not null default 0 check (festival_bonus >= 0),
  attendance_bonus numeric(10, 2) not null default 0 check (attendance_bonus >= 0),
  deductions numeric(10, 2) not null default 0 check (deductions >= 0),
  net_salary numeric(10, 2) not null check (net_salary >= 0),
  created_at timestamptz not null default now(),
  unique (user_id, month_year)
);

-- Welfare / partner notices & banner placements
create table if not exists public.ads (
  id uuid primary key default gen_random_uuid(),
  title text not null default '',
  description text not null default '',
  image_url text not null default '',
  target_url text not null,
  placement text not null default 'dashboard',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Verified Bangladesh RMG worker helplines
create table if not exists public.helplines (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  number text not null,
  category text not null default 'labor_rights',
  created_at timestamptz not null default now()
);

-- Worker & global admin-broadcast notifications
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete cascade,
  title text not null,
  title_bn text,
  message text not null,
  message_bn text,
  type text not null default 'general' check (type in ('general', 'ot', 'salary', 'attendance', 'holiday')),
  is_read boolean not null default false,
  is_global boolean not null default false,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 3. INDEXES & TRIGGERS
-- ----------------------------------------------------------------------------
create index if not exists idx_attendance_user_date on public.attendance(user_id, date desc);
create index if not exists idx_overtime_user_date on public.overtime(user_id, date desc);
create index if not exists idx_leaves_user_status on public.leaves(user_id, status);
create index if not exists idx_payslips_user_month on public.pay_slips(user_id, month_year desc);
create index if not exists idx_notifications_user_created on public.notifications(user_id, created_at desc);

create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_users_updated_at on public.users;
create trigger set_users_updated_at
  before update on public.users
  for each row execute function public.handle_updated_at();

drop trigger if exists set_profiles_updated_at on public.profiles;
create trigger set_profiles_updated_at
  before update on public.profiles
  for each row execute function public.handle_updated_at();

-- Helper function to check admin role safely inside RLS policies
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.users
    where id = auth.uid() and role = 'admin'
  );
$$;

-- ----------------------------------------------------------------------------
-- 4. ROW LEVEL SECURITY (RLS)
-- ----------------------------------------------------------------------------
alter table public.users enable row level security;
alter table public.companies enable row level security;
alter table public.grades enable row level security;
alter table public.profiles enable row level security;
alter table public.attendance enable row level security;
alter table public.overtime enable row level security;
alter table public.leaves enable row level security;
alter table public.pay_slips enable row level security;
alter table public.ads enable row level security;
alter table public.helplines enable row level security;
alter table public.notifications enable row level security;

-- USERS policies
create policy "Users view own record or admins view all"
  on public.users for select
  using (auth.uid() = id or public.is_admin());

create policy "Users insert own record"
  on public.users for insert
  with check (auth.uid() = id and role = 'worker' and is_banned = false);

create policy "Users update own language preference"
  on public.users for update
  using (auth.uid() = id or public.is_admin())
  with check (
    public.is_admin()
    or (auth.uid() = id and role = 'worker' and is_banned = false)
  );

create policy "Admins delete users"
  on public.users for delete
  using (public.is_admin());

-- COMPANIES policies (authenticated read; admins full write)
create policy "Authenticated users read companies"
  on public.companies for select
  to authenticated
  using (true);

create policy "Admins insert companies"
  on public.companies for insert
  with check (public.is_admin());

create policy "Admins update companies"
  on public.companies for update
  using (public.is_admin())
  with check (public.is_admin());

create policy "Admins delete companies"
  on public.companies for delete
  using (public.is_admin());

-- GRADES policies (authenticated read; admins full write)
create policy "Authenticated users read grades"
  on public.grades for select
  to authenticated
  using (true);

create policy "Admins insert grades"
  on public.grades for insert
  with check (public.is_admin());

create policy "Admins update grades"
  on public.grades for update
  using (public.is_admin())
  with check (public.is_admin());

create policy "Admins delete grades"
  on public.grades for delete
  using (public.is_admin());

-- PROFILES policies (workers CRUD own profile where id = auth.uid(); admins full access)
create policy "Workers view own profile or admins view all"
  on public.profiles for select
  using (auth.uid() = id or public.is_admin());

create policy "Workers insert own profile"
  on public.profiles for insert
  with check (auth.uid() = id or public.is_admin());

create policy "Workers update own profile or admins update all"
  on public.profiles for update
  using (auth.uid() = id or public.is_admin())
  with check (auth.uid() = id or public.is_admin());

create policy "Workers delete own profile or admins delete all"
  on public.profiles for delete
  using (auth.uid() = id or public.is_admin());

-- ATTENDANCE policies (workers CRUD own rows where user_id = auth.uid(); admins full access)
create policy "Workers read own attendance"
  on public.attendance for select
  using (auth.uid() = user_id or public.is_admin());

create policy "Workers insert own attendance"
  on public.attendance for insert
  with check (auth.uid() = user_id or public.is_admin());

create policy "Workers update own attendance"
  on public.attendance for update
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

create policy "Workers delete own attendance"
  on public.attendance for delete
  using (auth.uid() = user_id or public.is_admin());

-- OVERTIME policies (workers CRUD own rows where user_id = auth.uid(); admins full access)
create policy "Workers read own overtime"
  on public.overtime for select
  using (auth.uid() = user_id or public.is_admin());

create policy "Workers insert own overtime"
  on public.overtime for insert
  with check (auth.uid() = user_id or public.is_admin());

create policy "Workers update own overtime"
  on public.overtime for update
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

create policy "Workers delete own overtime"
  on public.overtime for delete
  using (auth.uid() = user_id or public.is_admin());

-- LEAVES policies (workers CRUD own rows where user_id = auth.uid(); admins full access)
create policy "Workers read own leaves or admins read all"
  on public.leaves for select
  using (auth.uid() = user_id or public.is_admin());

create policy "Workers submit own leave requests"
  on public.leaves for insert
  with check ((auth.uid() = user_id and status = 'pending') or public.is_admin());

create policy "Workers update own pending leaves or admins review"
  on public.leaves for update
  using ((auth.uid() = user_id and status = 'pending') or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

create policy "Workers delete own leaves or admins delete"
  on public.leaves for delete
  using (auth.uid() = user_id or public.is_admin());

-- PAY SLIPS policies (workers CRUD own rows where user_id = auth.uid(); admins full access)
create policy "Workers view own pay slips or admins view all"
  on public.pay_slips for select
  using (auth.uid() = user_id or public.is_admin());

create policy "Workers insert own pay slips"
  on public.pay_slips for insert
  with check (auth.uid() = user_id or public.is_admin());

create policy "Workers update own pay slips or admins update"
  on public.pay_slips for update
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

create policy "Workers delete own pay slips or admins delete"
  on public.pay_slips for delete
  using (auth.uid() = user_id or public.is_admin());

-- ADS policies (public/authenticated read only active ads; admins full write)
create policy "Public read active ads"
  on public.ads for select
  using (is_active = true or public.is_admin());

create policy "Admins insert ads"
  on public.ads for insert
  with check (public.is_admin());

create policy "Admins update ads"
  on public.ads for update
  using (public.is_admin())
  with check (public.is_admin());

create policy "Admins delete ads"
  on public.ads for delete
  using (public.is_admin());

-- HELPLINES policies (authenticated & public read; admins full write)
create policy "Authenticated users read helplines"
  on public.helplines for select
  to authenticated
  using (true);

create policy "Public read helplines"
  on public.helplines for select
  to anon
  using (true);

create policy "Admins insert helplines"
  on public.helplines for insert
  with check (public.is_admin());

create policy "Admins update helplines"
  on public.helplines for update
  using (public.is_admin())
  with check (public.is_admin());

create policy "Admins delete helplines"
  on public.helplines for delete
  using (public.is_admin());

-- NOTIFICATIONS policies (workers read own + global; admins broadcast & manage all)
create policy "Workers read own and global notifications"
  on public.notifications for select
  using (auth.uid() = user_id or is_global = true or public.is_admin());

create policy "Workers insert own or admins broadcast global"
  on public.notifications for insert
  with check (auth.uid() = user_id or public.is_admin());

create policy "Workers update own or admins update all notifications"
  on public.notifications for update
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

create policy "Workers delete own or admins delete notifications"
  on public.notifications for delete
  using (auth.uid() = user_id or public.is_admin());

-- STORAGE BUCKET & RLS FOR ADS
insert into storage.buckets (id, name, public)
values ('ads', 'ads', true)
on conflict (id) do nothing;

create policy "Public read ads images"
  on storage.objects for select
  using (bucket_id = 'ads');

create policy "Admins upload or delete ads images"
  on storage.objects for all
  using (bucket_id = 'ads' and public.is_admin())
  with check (bucket_id = 'ads' and public.is_admin());

-- ----------------------------------------------------------------------------
-- 5. SEED DATA: 2023 BANGLADESH RMG MINIMUM WAGE GAZETTE & HELPLINES
-- ----------------------------------------------------------------------------
insert into public.grades (grade_name, basic_wage, house_rent, medical, conveyance, food)
values
  ('Grade 1 (Senior Master / Inspector)', 8200, 4100, 750, 450, 1250),
  ('Grade 2 (Senior Sewing Operator)', 7750, 3875, 750, 450, 1250),
  ('Grade 3 (Junior Operator / Ironman)', 7250, 3625, 750, 450, 1250),
  ('Grade 4 (General Helper - Entry)', 6700, 3350, 750, 450, 1250)
on conflict (grade_name) do nothing;

insert into public.companies (name, branches, min_wage_grade)
values
  ('Desh Knitwear & Apparels Ltd.', array['Gazipur Unit-1', 'Ashulia Unit-2', 'Savar EPZ'], 'Grade 4'),
  ('Padma Denim & Garments Ltd.', array['Chattogram CEPZ', 'Narayanganj BSCIC'], 'Grade 4'),
  ('Jamuna Green Textile Mills', array['Bhaluka Mymensingh', 'Tongi Industrial Area'], 'Grade 3')
on conflict do nothing;

insert into public.helplines (title, number, category)
values
  ('DIFE Labor Inspection & Wage Helpline', '16357', 'wage_dispute'),
  ('Women & Children Abuse Prevention', '109', 'safety'),
  ('National Emergency Service', '999', 'emergency'),
  ('Legal Aid & Worker Rights (BLAST)', '01715220220', 'legal_aid')
on conflict do nothing;
