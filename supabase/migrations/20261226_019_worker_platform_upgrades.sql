-- Migration 019: Worker Platform Upgrades (Additive, Strict RLS)
-- Adds:
--   1. worker_loan_ledger (ongoing advance/loan & monthly installment ledger)
--   2. salary_disputes (expected vs factory paid mismatch tracker)
--   3. push_subscriptions (Web Push VAPID endpoints)
--   4. account_deletion_requests (self-service Play Store compliant deletion workflow)
--   5. support-attachments storage bucket + RLS policies (1-3 screenshots per ticket)

create table if not exists public.worker_loan_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  entry_type text not null check (entry_type in ('advance_taken', 'loan_taken', 'installment_paid')),
  amount numeric(12, 2) not null check (amount >= 0),
  entry_date date not null default current_date,
  monthly_installment numeric(12, 2) null check (monthly_installment is null or monthly_installment >= 0),
  title text not null,
  note text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_worker_loan_ledger_user_date
  on public.worker_loan_ledger (user_id, entry_date desc);

alter table public.worker_loan_ledger enable row level security;

revoke all on table public.worker_loan_ledger from public, anon;
grant select, insert, update, delete on table public.worker_loan_ledger to authenticated;

drop policy if exists "worker_loan_ledger_owner_all" on public.worker_loan_ledger;
create policy "worker_loan_ledger_owner_all"
  on public.worker_loan_ledger
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
create table if not exists public.salary_disputes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  month_year text not null,
  expected_amount numeric(12, 2) not null check (expected_amount >= 0),
  paid_amount numeric(12, 2) not null check (paid_amount >= 0),
  difference_amount numeric(12, 2) not null,
  reason_category text not null check (
    reason_category in (
      'ot_shortfall',
      'attendance_mismatch',
      'bonus_missing',
      'extra_deduction',
      'basic_rate_mismatch',
      'other'
    )
  ),
  status text not null default 'open' check (status in ('open', 'submitted', 'resolved', 'dismissed')),
  factory_note text not null default '',
  proof_doc_id text null,
  proof_doc_title text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_salary_disputes_user_month
  on public.salary_disputes (user_id, month_year desc);

alter table public.salary_disputes enable row level security;

revoke all on table public.salary_disputes from public, anon;
grant select, insert, update, delete on table public.salary_disputes to authenticated;

drop policy if exists "salary_disputes_owner_all" on public.salary_disputes;
create policy "salary_disputes_owner_all"
  on public.salary_disputes
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  user_agent text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, endpoint)
);

alter table public.push_subscriptions enable row level security;

revoke all on table public.push_subscriptions from public, anon;
grant select, insert, update, delete on table public.push_subscriptions to authenticated;

drop policy if exists "push_subscriptions_owner_all" on public.push_subscriptions;
create policy "push_subscriptions_owner_all"
  on public.push_subscriptions
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
create table if not exists public.account_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  public_id text null,
  user_email text not null default '',
  reason text not null default '',
  status text not null default 'pending' check (status in ('pending', 'processing', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_account_deletion_requests_user
  on public.account_deletion_requests (user_id, created_at desc);

alter table public.account_deletion_requests enable row level security;

revoke all on table public.account_deletion_requests from public, anon;
grant select, insert, update on table public.account_deletion_requests to authenticated;

drop policy if exists "account_deletion_requests_owner_insert" on public.account_deletion_requests;
create policy "account_deletion_requests_owner_insert"
  on public.account_deletion_requests
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "account_deletion_requests_owner_select" on public.account_deletion_requests;
create policy "account_deletion_requests_owner_select"
  on public.account_deletion_requests
  for select
  to authenticated
  using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- Optional private storage bucket for support/bug screenshot attachments
insert into storage.buckets (id, name, public)
values ('support-attachments', 'support-attachments', false)
on conflict (id) do nothing;

drop policy if exists "support_attachments_owner_upload" on storage.objects;
create policy "support_attachments_owner_upload"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'support-attachments'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "support_attachments_owner_read" on storage.objects;
create policy "support_attachments_owner_read"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'support-attachments'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
