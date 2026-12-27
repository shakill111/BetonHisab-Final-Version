-- =============================================================================
-- Migration 021: Admin RLS policies for account deletion requests & support attachments
-- Additive & backward-compatible security hardening (follows Migration 018 pattern)
-- =============================================================================
-- Ensures:
--   1. Existing owner-only policies from Migration 019 remain completely intact.
--   2. Authorized admins can SELECT and UPDATE public.account_deletion_requests
--      (with explicit WITH CHECK and restricted strictly TO authenticated).
--   3. Authorized admins can SELECT screenshots in private bucket 'support-attachments'
--      (restricted strictly TO authenticated).
--   4. No anonymous/public access is granted to either resource.
-- =============================================================================

alter table public.account_deletion_requests enable row level security;

revoke all on table public.account_deletion_requests from public, anon;
grant select, insert, update on table public.account_deletion_requests to authenticated;

-- Admin read access for deletion queue & audits
drop policy if exists "account_deletion_requests_admin_select" on public.account_deletion_requests;
create policy "account_deletion_requests_admin_select"
  on public.account_deletion_requests
  for select
  to authenticated
  using (
    public.has_admin_role(array['super_admin', 'admin', 'support_admin', 'auditor'])
  );

-- Admin status update access (explicit USING + WITH CHECK)
drop policy if exists "account_deletion_requests_admin_update" on public.account_deletion_requests;
create policy "account_deletion_requests_admin_update"
  on public.account_deletion_requests
  for update
  to authenticated
  using (
    public.has_admin_role(array['super_admin', 'admin', 'support_admin'])
  )
  with check (
    public.has_admin_role(array['super_admin', 'admin', 'support_admin'])
  );

-- Admin read access for private support/bug screenshot attachments
drop policy if exists "support_attachments_admin_read" on storage.objects;
create policy "support_attachments_admin_read"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'support-attachments'
    and public.has_admin_role(array['super_admin', 'admin', 'support_admin', 'auditor'])
  );
