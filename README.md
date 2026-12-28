# BetonHisab (বেতন হিসাব) — Personal RMG Worker Salary, Attendance & Pay Slip PWA

**BetonHisab** is a bilingual (**Bengali default** / **English**) mobile-first Progressive Web App designed for **individual** Bangladeshi Readymade Garment (RMG) workers and applicable employees to track daily attendance, overtime hours, allowances, holiday compensations, leave balances, verified labor laws/helplines, final settlement estimates, and export A4 PDF pay slips—backed by Supabase Auth, PostgreSQL with Row-Level Security (RLS), and Storage, with seamless offline `localStorage` fallback.

> **Important Product Principle:** BetonHisab is an **individual-first personal record app**, NOT a company HR management platform or employer-controlled dashboard.

---

## Core Tech Stack

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4, Framer Motion (`motion/react`), React Router DOM v7
- **Localization**: `i18next` + `react-i18next` (`bn` default, `en` secondary)
- **Backend & Security**: Supabase Auth, PostgreSQL with strict Row-Level Security (`supabase/migrations/*.sql`), Supabase Storage (`ads` public bucket, `support-attachments` private bucket)
- **Pay Slip PDF & Charts**: `html2canvas` + `jspdf` (A4 print engine), `recharts` (Admin Analytics)
- **PWA & Mobile**: `vite-plugin-pwa` (Workbox offline cache) + Capacitor (`capacitor.config.ts`)

---

## 1. Environment Variables (`.env`)

Create a `.env` file at the project root (matching `.env.example`):

```env
VITE_SUPABASE_URL="https://YOUR_PROJECT_ID.supabase.co"
VITE_SUPABASE_ANON_KEY="YOUR_SUPABASE_ANON_KEY"
VITE_VAPID_PUBLIC_KEY=""
```

- **No Project Lock-In:** The app does **not** hardcode any Supabase project URL or key in `src/lib/supabase.ts`. You can connect a brand-new production Supabase project at any time by updating `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (locally in `.env` and in your hosting provider such as Vercel/Netlify) and running the migrations below.
- **Offline Fallback:** When `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are empty, worker features fall back to local `localStorage` mode. Admin login strictly requires real Supabase credentials—client-side mock admin login is disabled.

---

## 2. Fresh Supabase Project Setup (From Scratch)

Follow these steps whenever launching BetonHisab on a **new Supabase project**:

1. **Run All 22 SQL Migrations in Numeric Order** inside Supabase Dashboard → **SQL Editor**:
   - Currently `supabase/migrations/` contains **22 files** (`001`–`005` and `007`–`023`; there is intentionally no `006` file):
     - `20261210_001_core_auth_and_users.sql`
     - `20261210_002_companies_and_wage_grades.sql`
     - `20261210_003_worker_profiles_and_preferences.sql`
     - `20261210_004_attendance_overtime_and_payslips.sql`
     - `20261210_005_leaves_and_notifications.sql`
     - `20261210_007_infohub_helplines_and_ads.sql` *(also provisions public `ads` storage bucket)*
     - `20261212_008_friday_duty_classification.sql`
     - `20261218_009_leave_and_holiday_management.sql`
     - `20261219_010_phase1_security_and_rls_hardening.sql`
     - `20261219_011_phase3_wage_schedule_and_category.sql`
     - `20261220_012_phase481_festival_compensation_inputs.sql`
     - `20261220_013_phase482_festival_comp_explicit_confirmations.sql`
     - `20261221_014_phase10_rls_anon_is_admin_fix.sql`
     - `20261222_015_betonhisab_public_user_id.sql`
     - `20261223_016_sync_official_wage_grades.sql`
     - `20261223_017_effective_dated_compensation.sql`
     - `20261224_018_super_admin_platform.sql`
     - `20261226_019_worker_platform_upgrades.sql` *(also provisions private `support-attachments` storage bucket)*
     - `20261226_020_preserve_signup_language.sql`
     - `20261226_021_admin_rls_deletion_and_attachments.sql`
     - `20261226_022_admin_operations_upgrade.sql`
     - `20261227_023_admin_migration_inspector.sql` *(read-only server inspector RPC `admin_inspect_migrations()`)*
   - **Note on Admin Panel SQL Copy:** The Admin Console (`/admin/system/migrations`) lets authorized admins **inspect status, preview, copy, and download `.sql` files** (including a combined pending bundle). For security, it does **not** execute DDL SQL directly from the browser—paste copied SQL into Supabase → **SQL Editor**.
   - **Before** you have promoted your first `super_admin`, copy the SQL files directly from `supabase/migrations/` in the repository.

2. **Provision Your First `super_admin` Account** (never commit passwords):
   - Open Supabase Dashboard → **Authentication → Users → Add user**, enter your admin email, set a strong password, and enable **Auto Confirm User** (or sign up through `/login`).
   - Run this in **Supabase SQL Editor** (replacing the email):
     ```sql
     update public.users
     set role = 'admin', is_banned = false
     where lower(email) = 'your-admin@example.com';

     insert into public.admin_roles (user_id, admin_role, is_active, notes)
     select id, 'super_admin', true, 'Initial platform Super Admin'
     from public.users
     where lower(email) = 'your-admin@example.com'
     on conflict (user_id) do update
       set admin_role = 'super_admin', is_active = true, updated_at = now();
     ```

3. **Verify Auth Redirect URLs & Providers**:
   - In Supabase Dashboard → **Authentication → URL Configuration**, add your production domain (e.g. `https://yourdomain.com/**`) to **Redirect URLs**.
   - If using Google Login, configure the Google provider callback URL for the **new** Supabase project.

4. **Verify in Admin Console**:
   - Log in to `/admin/system/migrations` → confirm all 22 migrations report **Applied** (`Server-verified (#023)`).
   - Open `/admin/system/diagnostics` (**A-to-Z Audit**) → run a live scan across all 32 Admin Panel sections.

---

## 3. SQL Idempotency & Re-Run Safety

All 22 existing SQL files in `supabase/migrations/` are **idempotent** (safe to re-run without causing duplicate-table, duplicate-policy, duplicate-trigger, or duplicate-row errors):

- Tables & indexes use `create table if not exists` and `create index if not exists`.
- Functions use `create or replace function` with locked `set search_path = public`.
- Triggers & policies use `drop trigger if exists` / `drop policy if exists` immediately before recreating.
- Columns use `add column if not exists` (or `information_schema` guards inside `do $$ ... end $$;`).
- Seed data uses `on conflict (...) do nothing` (or `where not exists`) so existing customized settings are **not** overwritten.
- **One deliberate exception to know:** `20261223_016_sync_official_wage_grades.sql` intentionally uses `on conflict (schedule_id, grade_code) do update` on the reference table `public.grades` to keep official 2023/2026 RMG Gazette rates synced. Re-running `016` will reset manually edited rows in `public.grades` back to official gazette values, while never touching user tables (`profiles`, `attendance`, `overtime`, `leaves`, `pay_slips`).

> **Note:** On a new Supabase project, schema & default seed data are created fresh. Existing user records, uploaded files, and Auth users from an old Supabase project are **not** transferred automatically just by changing `.env`—you must export/migrate data separately if you ever need to move live users.

---

## 4. AI & Developer Constitution (Mandatory Project Rules)

Any developer or AI assistant modifying **BetonHisab** MUST strictly follow these rules:

### A. Brand Identity & Design System (Anti-AI-Slop)
- **Worker App Official Brand Colors**:
  - Graphite Black: `#0B0D0E` (dark foundation)
  - Neon Lime Green: `#39FF14` (official brand accent — use purposefully, not everywhere)
  - Pure White: `#FFFFFF` (high-contrast text/surfaces)
  - Default configurable worker accent token: `#B8FF35`
- **Admin Console Palette** (`/admin/*` — flat, utilitarian, high-density AdminUI):
  - Base Canvas: `#09090B`
  - Card Surface: `#141418`
  - Border Hairline: `#232329`
  - Primary Accent (Red): `#E5484D`
  - Success: `#30A46C`
  - Warning: `#E5A000`
  - Info: `#3B82F6`
- **Anti-AI-Slop Rules**:
  - Never invent a random new primary color palette or unrelated page style.
  - Avoid gratuitous glowing pills, nested decorative cards, glassmorphism clutter, fake telemetry, or empty marketing filler.
  - Reuse existing components and tokens (`src/components/admin/AdminUI.tsx`, `src/components/admin/AdminShell.tsx`, Tailwind v4 tokens).
  - Support both **mobile-first** (`390×844` with zero horizontal overflow) and desktop viewports, comfortable touch targets, safe areas, and both light/dark themes where supported.
  - Keep every UI strictly bilingual (**Bengali `bn`** and **English `en`**) via `src/i18n/bn.json` and `src/i18n/en.json`.

### B. SQL Migration Standard (Mandatory for Every New `.sql` File)
Every new migration added to `supabase/migrations/` MUST be:
1. **Forward-only & strictly additive** — never drop/truncate/overwrite historical user records (`attendance`, `overtime`, `leaves`, `pay_slips`, `profiles`, `users`).
2. **100% Idempotent (safe to re-run multiple times)**:
   - `create table if not exists ...`
   - `alter table ... add column if not exists ...`
   - `create index if not exists ...`
   - `drop trigger if exists ...; create trigger ...`
   - `drop policy if exists ...; create policy ...`
   - `create or replace function ...` with `security definer` + `set search_path = public` (and explicit `revoke all from public, anon` when privileged)
   - `insert into ... on conflict (...) do nothing` (or `where not exists`) for default seeds—never overwrite user-modified settings. Only use `do update` when intentionally resyncing official reference data, and document that clearly in the SQL header comment.
   - Guard `create type` / `add constraint` with `drop constraint if exists` or a `do $$ ... end $$;` catalog check.
3. **RLS & User Data Isolation** — enable Row-Level Security on every user table; enforce `auth.uid() = user_id` on `select`/`insert`/`update`/`delete`; use `public.has_admin_role(...)` / `public.is_admin()` for admin-only operations; never expose `service_role` keys in client code.
4. **Keep Inspector & Diagnostics in Sync** — whenever adding a migration:
   - Register it in `src/utils/migrationDiagnostics.ts` and `supabase/migrations/20261227_023_admin_migration_inspector.sql` (if verified via RPC).
   - Ensure every probed `table.column` matches the real SQL file **exactly** (enforced by `src/utils/migrationDiagnostics.test.ts`).
   - Run `src/utils/phase10AuditIntegrity.test.ts` and update expected migration counts only intentionally.

### C. Architecture, Calculation Integrity & Admin Parity
- **Single Source of Truth:** Never duplicate salary, overtime, leave, holiday, or final-settlement formulas inside UI components. Centralize logic in shared utilities/services and preserve historical snapshots (`applied_hourly_ot_rate`, `pure_ot_amount`, locked PaySlips).
- **Separate Rules Clearly:** Keep statutory labor law, employer policy, user-custom settings, and estimated vs confirmed figures clearly separated.
- **Zero Fake/Demo Production Data:** Never ship placeholder charts, fake logs, buttons that do nothing, or mock admin bypasses.
- **Admin 32-Section Parity:** Any change to `NAV_GROUPS` in `src/components/admin/AdminShell.tsx` MUST stay synced 1:1 with `ADMIN_SECTION_CATALOG` in `src/utils/adminDiagnostics.ts` (enforced by `src/utils/adminDiagnostics.test.ts`).
- **No Unnecessary Rebuilds:** Audit existing modules first, preserve working code, make minimal targeted changes, and verify before reporting completion.

### D. Communication & Reporting Standard
- **Project owner communication language:** Communicate explanations, audits, and reports in **Bengali** (code, identifiers, SQL, and technical prompts may use English).
- Never claim a feature, migration, or live database change is complete without actually verifying it; clearly report anything not tested.

---

## 5. Running Locally & Verification Commands

```bash
# 1. Install dependencies
npm install

# 2. Start dev server on port 3000
npm run dev

# 3. Run unit & integrity tests (salary engine, OT, leaves, settlement, SQL parity, 32-section Admin audit)
npx --yes tsx --test src/utils/*.test.ts

# 4. TypeScript type-check & production build
npm run lint
npm run build
```

---

## 6. Production Deployment

### Option A: Vercel
1. Push repository to GitHub/GitLab/Bitbucket and import into **Vercel**.
2. Settings: **Framework Preset** `Vite`, **Build Command** `npm run build`, **Output Directory** `dist`.
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (and optional `VITE_VAPID_PUBLIC_KEY`).
4. Ensure `vercel.json` contains SPA rewrites to `/index.html`.

### Option B: Netlify
1. **Build Command**: `npm run build`, **Publish Directory**: `dist`.
2. Add `public/_redirects`: `/* /index.html 200`.
3. Configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.

### Option C: Android / iOS via Capacitor
`capacitor.config.ts` uses `appId: 'com.betonhisab.workerapp'` and `webDir: 'dist'` with master assets in `assets/icon-only.png` (`1024x1024`) and `assets/splash.png` (`2732x2732`):

```bash
npx @capacitor/assets generate --iconBackgroundColor '#000000' --splashBackgroundColor '#000000'
npm run build
npx cap add android
npx cap sync
npx cap open android
```

---

## 7. Pre-Launch Checklist

1. `npx --yes tsx --test src/utils/*.test.ts` passes cleanly.
2. `npm run lint && npm run build` passes with zero errors.
3. Fresh Supabase project has all 22 SQL migrations applied (`001`–`005`, `007`–`023`) and `super_admin` added to `public.admin_roles`.
4. Hosting environment variables point to the final Supabase project URL & anon key.
5. Verify `/login`, `/onboarding`, `/` Dashboard, `/history`, `/leaves`, `/payslip` PDF export, `/profile`, `/info`, and public `/privacy-policy`.
6. Sign in to `/admin/system/migrations` (confirm all 22 **Applied**) and `/admin/system/diagnostics` (confirm all 32 sections healthy or resolved).
