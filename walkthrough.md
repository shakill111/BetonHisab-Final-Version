# Security Summary

**BetonHisab Final Version** — Follow-up security, historical compensation, and payroll integrity review.

- **Key source & SQL files reviewed**: `workplaceSettingsResolver.ts`, `salaryEngine.ts`, `salaryCore.ts`, `calculations.ts`, `yearlyReportEngine.ts`, `WorkplaceSettingsSection.tsx`, `AppContext.tsx`, `FinalSettlementPage.tsx`, and repository migrations `001`–`017`.
- **Database changes executed**: None. No migrations were re-run, and no production data, locked pay slips, or existing overtime records were modified.

## Issues Resolved in Code

| Area | Issue Found | Fix Applied |
| --- | --- | --- |
| Account Isolation (Settings Versions) | Ownerless workplace/compensation rules could pass through default owner filtering and cloud hydration merge. | `filterVersionsByOwner` now fails closed (excludes missing/invalid `user_id` values). Added `filterCloudVersionsByOwner` for Supabase responses and `bindLegacyLocalVersionsToOwner` for verified owner-scoped local storage records (quarantining foreign rows). |
| Account Isolation (Salary Engine) | Secondary lookups inside `calculateMonthSalary` (adhoc interim allowance, snack/night rates, weekly off day) received unfiltered `workplaceSettingsVersions`. | Derived `scopedVersions = filterVersionsByOwner(workplaceSettingsVersions, userId)` once and passed it to every date-effective lookup inside `calculateMonthSalary`. |
| Historical Compensation Completeness | Partial or shift/allowance-only versions silently inherited newer current-profile salary, OT rate, and bonuses. | Added `classifyCompensationSnapshot` and updated `resolveCompensationForDate` to return `null` with `missingComponents` and explicit `unknown_legacy` / `incomplete_snapshot` provenance instead of newer profile values. Preserves explicit `0` as configured zero. |
| Baseline History Creation | Modifying profile compensation skipped seeding a historical baseline if *any* earlier shift/allowance-only rule existed. | Updated `createCompensationVersionFromProfileChange` to check for an earlier version with an *explicit* compensation snapshot (`hasExplicitCompensationSnapshot`), while preserving prior shift/allowance rules on the upgraded baseline. |
| Historical Version Edit Protection | Editing an existing rule in `WorkplaceSettingsSection` could wipe saved compensation snapshot fields or rewrite dates/rates tied to historical overtime or locked pay slips. | Preserved existing `compensation` snapshot fields on edit and added `canModifyCompensationVersion` guards in both `WorkplaceSettingsSection` and `AppContext.saveWorkplaceSettingsVersion`. |
| Monthly Payroll Accuracy & Warnings | Single-month `calculateMonthSalary` did not resolve monthly base salary and bonuses from a single complete historical version covering the month, nor warn on incomplete rules. | Resolved monthly `base_salary`, `dearness_allowance`, `attendance_bonus`, `target_bonus`, and `festival_bonus` from a covering `complete_snapshot` version, and added the `'historical_compensation_incomplete'` warning. |

## Safeguards Verified

| Safeguard | Status | Notes |
| --- | --- | --- |
| Owner isolation on cloud & mixed-owner arrays | Verified (unit tests) | Verified in `followUpAuditSecurity.test.ts` (Sections 1–3, 8). |
| Historical rate immutability on partial/shift-only rules | Verified (unit tests) | Verified in `followUpAuditSecurity.test.ts` (Sections 4–6, 9). |
| Modification lock on referenced versions & locked pay slips | Verified (unit tests) | Verified in `followUpAuditSecurity.test.ts` (Section 7). |
| CSV export formula neutralization | Verified (existing tests) | `generateYearlyReportCsv` neutralizes leading `=`, `+`, `-`, `@`, tab, CR. |
| Build-time dependency audit | Noted (non-runtime) | `bun audit` reported 3 moderate advisories limited to build tooling (`vite-plugin-pwa > workbox-build > glob/minimatch`); no forced breaking upgrades applied. |
| Live database triggers & Auth settings | Requires live check | Optional DB-level immutability trigger SQL provided separately as `PENDING USER APPROVAL`; `enforce_locked_payslip_immutability`, live RLS, Security Advisor, and Leaked Password Protection require verification inside Supabase. |

## PoC Verification

### 1. Ownerless or Foreign Cloud Rule Injection Blocked
- **Scenario**: A Supabase response or mixed-owner array includes a valid rule for User A (`user_id = USER_A`), a foreign rule for User B (`user_id = USER_B`), and ownerless/malformed rows (`undefined`, `'   '`, `'null'`, `'undefined'`).
- **Expected**: Only User A's rule is returned; invalid target IDs return `[]`. Foreign snack rate `999` cannot alter User A's payroll.
- **Verification**: `filterVersionsByOwner`, `filterCloudVersionsByOwner`, and `calculateMonthSalary` passed automated assertions in `src/utils/followUpAuditSecurity.test.ts` (`Follow-Up Sec 1`, `Follow-Up Sec 2`, `Follow-Up Sec 3`, `Follow-Up Sec 8`).

### 2. Silent Current-Profile Fallback on Shift-Only / Partial Historical Rules Blocked
- **Scenario**: User A has an older shift/allowance-only rule (`2026-01-01`, snack `45`), then later updates profile salary to `22000` and OT rate to `150`. Separately, a partial snapshot sets `attendance_bonus: 0` while leaving `target_bonus` and `festival_bonus` unset.
- **Expected**: Looking up `2026-02-15` classifies the shift-only rule as `shift_allowance_only` / `unknown_legacy` with `policyRequired: true` and `baseSalary: null`, `hourlyOtRate: null`. The partial snapshot preserves `attendance_bonus: 0` and leaves missing bonuses as `null`. `calculateMonthSalary` emits `'historical_compensation_incomplete'`.
- **Verification**: Passed in `src/utils/followUpAuditSecurity.test.ts` (`Follow-Up Sec 4`, `Follow-Up Sec 5`, `Follow-Up Sec 9`).

### 3. Rewriting Historical Rates or Dates on Protected Rules Blocked
- **Scenario**: User attempts to change `hourly_ot_rate` or `effective_from` on a version linked to a saved overtime record (`compensation_version_id = 'v-hist'`), or overlapping a locked `PaySlip` month (`2026-02`).
- **Expected**: `canModifyCompensationVersion` returns `canModify: false` with reason `'referenced_by_overtime'` or `'overlaps_locked_payslip'`, while non-compensation note edits remain permitted.
- **Verification**: Passed in `src/utils/followUpAuditSecurity.test.ts` (`Follow-Up Sec 7`).

## Regression Test & Build Results
- **Unit tests** (`npx tsx --test src/utils/*.test.ts`): **617/617 passed** (0 failed, 25 suites).
- **Type check** (`tsc --noEmit` / `lint_applet`): **0 errors**.
- **Production build** (`compile_applet`): **Succeeded**.
