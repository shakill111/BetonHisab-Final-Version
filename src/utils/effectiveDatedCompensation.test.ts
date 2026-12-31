import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  OFFICIAL_2023_GRADES,
  RMG_2026_DRAFT_GAZETTE_GRADES,
} from '../data/rmgReference';
import type {
  AttendanceRecord,
  OvertimeRecord,
  PaySlip,
  WorkerProfile,
  WorkplaceSettingsVersion,
} from '../types/rmg';
import { calculateLifetimeOtSummary, resolveOvertimeEntryBreakdown } from './calculations';
import { reconcileAppDataForSettlement } from './finalSettlementEngine';
import { buildMonthlyGroupedHistory } from './historyGrouping';
import {
  calculateGrossFromGrade,
  calculateHourlyOtRate,
  normalizeOvertimeRecord,
} from './salaryCore';
import { planScheduleSwitch } from './wageExperienceHelpers';
import { buildPaySlipMonthSummaries, calculateMonthSalary } from './salaryEngine';
import {
  OVERTIME_CALCULATION_VERSION,
  analyzeBackdatedVersionImpact,
  canDeleteCompensationVersion,
  classifyHistoricalOvertimeRecord,
  createBlankWorkplaceSettingsVersion,
  createCompensationVersionFromProfileChange,
  detectMidMonthCompensationChanges,
  filterVersionsByOwner,
  getMonthStartIso,
  getNextMonthStartIso,
  hasCompensationDiffAgainstTargetDate,
  hasExplicitCompensationSnapshot,
  hasJobEditCompChanged,
  mapSupabaseRowToWorkplaceVersion,
  mapWorkplaceVersionToSupabaseRow,
  mergeCloudAndLocalWorkplaceVersions,
  mergeDirtyCompFieldsOntoTarget,
  recalculateUnlockedMonthOvertimeSnapshots,
  resolveCompensationForDate,
  resolveJobEditCompensationDefaults,
} from './workplaceSettingsResolver';
import {
  enqueueOfflineSyncOp,
  readOfflineSyncQueue,
} from './offlineSyncQueue';
import { buildYearlyReportData } from './yearlyReportEngine';

const grade1 = OFFICIAL_2023_GRADES[0];

function makeProfile(overrides: Partial<WorkerProfile> = {}): WorkerProfile {
  return {
    id: 'user-a',
    full_name: 'Audit Worker',
    company_id: 'comp-1',
    branch: 'Unit 1',
    worker_id: 'W-100',
    join_date: '2026-01-01',
    wage_schedule_id: 'rmg-2023',
    grade_id: grade1.id,
    base_salary: 15000,
    custom_ot_rate: 100,
    dearness_allowance: 0,
    attendance_bonus: 900,
    target_bonus: 0,
    festival_bonus: 8000,
    snack_bill_rate: 40,
    night_bill_rate: 100,
    ...overrides,
  };
}

function makeSnapshotOt(params: {
  id: string;
  userId?: string;
  date: string;
  hours: number;
  rate: number;
  snackBill?: boolean;
  nightBill?: boolean;
  snackRate?: number;
  nightRate?: number;
  versionId?: string | null;
}): OvertimeRecord {
  const snackAmt = params.snackBill ? params.snackRate ?? 40 : 0;
  const nightAmt = params.nightBill ? params.nightRate ?? 100 : 0;
  const pureOt = Math.round(params.hours * params.rate * 100) / 100;
  return {
    id: params.id,
    user_id: params.userId ?? 'user-a',
    date: params.date,
    hours: params.hours,
    snack_bill: Boolean(params.snackBill),
    night_bill: Boolean(params.nightBill),
    calculated_amount: pureOt + snackAmt + nightAmt,
    applied_hourly_ot_rate: params.rate,
    applied_snack_rate: params.snackRate ?? 40,
    applied_night_rate: params.nightRate ?? 100,
    pure_ot_amount: pureOt,
    snack_allowance_amount: snackAmt,
    night_allowance_amount: nightAmt,
    compensation_version_id: params.versionId ?? null,
    rate_provenance: 'snapshot_verified',
    calculation_version: OVERTIME_CALCULATION_VERSION,
  };
}

// ============================================================================
// TEST A: OT rate increase 100 (10h) -> 130 (1h) = 11h, 1,130 BDT (never 1,300)
// ============================================================================
test('Test A: OT rate increase preserves historical 10h@100=1000 + 1h@130=130 => lifetime 11h, 1130 BDT', () => {
  const prevProfile = makeProfile({ custom_ot_rate: 100 });
  const nextProfile = makeProfile({ custom_ot_rate: 130 });

  const change = createCompensationVersionFromProfileChange({
    existing: [],
    userId: 'user-a',
    prevProfile,
    nextProfile,
    prevGrade: grade1,
    nextGrade: grade1,
    effectiveFrom: '2026-06-15',
    earliestHistoricalDate: '2026-06-01',
    nowIso: '2026-06-15T08:00:00.000Z',
  });

  assert.equal(change.changed, true);
  assert.ok(change.baselineVersion);
  assert.ok(change.createdVersion);
  assert.equal(change.baselineVersion.effective_to, '2026-06-14');
  assert.equal(change.createdVersion.effective_from, '2026-06-15');

  const otRecords: OvertimeRecord[] = [
    makeSnapshotOt({
      id: 'ot-1',
      date: '2026-06-10',
      hours: 10,
      rate: 100,
      versionId: change.baselineVersion.id,
    }),
    makeSnapshotOt({
      id: 'ot-2',
      date: '2026-06-15',
      hours: 1,
      rate: 130,
      versionId: change.createdVersion.id,
    }),
  ];

  // Even when evaluated under the NEW profile (130/hr), lifetime OT MUST remain 1130, NEVER 1300
  const lifetime = calculateLifetimeOtSummary({
    overtime: otRecords,
    userId: 'user-a',
    hourlyOtRate: 130,
    snackRate: 40,
    nightRate: 100,
    workplaceSettingsVersions: change.versions,
    profile: nextProfile,
    grade: grade1,
  });

  assert.equal(lifetime.totalHours, 11);
  assert.equal(lifetime.otPayOnly, 1130);
  assert.equal(lifetime.totalCombinedPay, 1130);

  // Even in 'live' mode without relying on stored amount, date-effective versions resolve 100 vs 130
  const liveMonth = calculateMonthSalary('user-a', 6, 2026, {
    profile: nextProfile,
    grade: grade1,
    attendance: [],
    overtime: otRecords,
    workplaceSettingsVersions: change.versions,
    otCalculationMode: 'live',
  });
  assert.equal(liveMonth.otHours, 11);
  assert.equal(liveMonth.otAmount, 1130);
});

// ============================================================================
// TEST B: OT rate decrease 130 (10h) -> 100 (1h) = 11h, 1,400 BDT
// ============================================================================
test('Test B: OT rate decrease preserves historical 10h@130=1300 + 1h@100=100 => lifetime 11h, 1400 BDT', () => {
  const prevProfile = makeProfile({ custom_ot_rate: 130 });
  const nextProfile = makeProfile({ custom_ot_rate: 100 });

  const change = createCompensationVersionFromProfileChange({
    existing: [],
    userId: 'user-a',
    prevProfile,
    nextProfile,
    prevGrade: grade1,
    nextGrade: grade1,
    effectiveFrom: '2026-07-10',
    earliestHistoricalDate: '2026-07-01',
  });

  const otRecords: OvertimeRecord[] = [
    makeSnapshotOt({ id: 'ot-b1', date: '2026-07-05', hours: 10, rate: 130, versionId: change.baselineVersion!.id }),
    makeSnapshotOt({ id: 'ot-b2', date: '2026-07-10', hours: 1, rate: 100, versionId: change.createdVersion!.id }),
  ];

  const lifetime = calculateLifetimeOtSummary({
    overtime: otRecords,
    userId: 'user-a',
    hourlyOtRate: 100,
    workplaceSettingsVersions: change.versions,
    profile: nextProfile,
    grade: grade1,
  });

  assert.equal(lifetime.totalHours, 11);
  assert.equal(lifetime.otPayOnly, 1400);
});

// ============================================================================
// TEST C: Multiple sequential rate changes 100 -> 130 -> 150
// ============================================================================
test('Test C: Multiple rate changes (100 -> 130 -> 150) resolve exactly by date boundary', () => {
  const p1 = makeProfile({ custom_ot_rate: 100 });
  const p2 = makeProfile({ custom_ot_rate: 130 });
  const p3 = makeProfile({ custom_ot_rate: 150 });

  const c1 = createCompensationVersionFromProfileChange({
    existing: [],
    userId: 'user-a',
    prevProfile: p1,
    nextProfile: p2,
    prevGrade: grade1,
    nextGrade: grade1,
    effectiveFrom: '2026-05-10',
    earliestHistoricalDate: '2026-05-01',
  });
  const c2 = createCompensationVersionFromProfileChange({
    existing: c1.versions,
    userId: 'user-a',
    prevProfile: p2,
    nextProfile: p3,
    prevGrade: grade1,
    nextGrade: grade1,
    effectiveFrom: '2026-05-20',
  });

  assert.equal(resolveCompensationForDate({ versions: c2.versions, referenceDate: '2026-05-09', userId: 'user-a' }).hourlyOtRate, 100);
  assert.equal(resolveCompensationForDate({ versions: c2.versions, referenceDate: '2026-05-10', userId: 'user-a' }).hourlyOtRate, 130);
  assert.equal(resolveCompensationForDate({ versions: c2.versions, referenceDate: '2026-05-19', userId: 'user-a' }).hourlyOtRate, 130);
  assert.equal(resolveCompensationForDate({ versions: c2.versions, referenceDate: '2026-05-20', userId: 'user-a' }).hourlyOtRate, 150);
});

// ============================================================================
// TEST D: Allowance changes snack 40 -> 50, night 100 -> 150
// ============================================================================
test('Test D: Snack (40->50) and night (100->150) changes preserve historical allowance snapshots', () => {
  const prevProfile = makeProfile({ snack_bill_rate: 40, night_bill_rate: 100 });
  const nextProfile = makeProfile({ snack_bill_rate: 50, night_bill_rate: 150 });
  const change = createCompensationVersionFromProfileChange({
    existing: [],
    userId: 'user-a',
    prevProfile,
    nextProfile,
    prevGrade: grade1,
    nextGrade: grade1,
    effectiveFrom: '2026-08-15',
    earliestHistoricalDate: '2026-08-01',
  });

  const otRecords: OvertimeRecord[] = [
    makeSnapshotOt({
      id: 'd-1',
      date: '2026-08-10',
      hours: 2,
      rate: 100,
      snackBill: true,
      nightBill: true,
      snackRate: 40,
      nightRate: 100,
      versionId: change.baselineVersion!.id,
    }),
    makeSnapshotOt({
      id: 'd-2',
      date: '2026-08-15',
      hours: 2,
      rate: 100,
      snackBill: true,
      nightBill: true,
      snackRate: 50,
      nightRate: 150,
      versionId: change.createdVersion!.id,
    }),
  ];

  const lifetime = calculateLifetimeOtSummary({
    overtime: otRecords,
    userId: 'user-a',
    hourlyOtRate: 100,
    snackRate: 50,
    nightRate: 150,
    workplaceSettingsVersions: change.versions,
    profile: nextProfile,
    grade: grade1,
  });

  assert.equal(lifetime.otPayOnly, 400);
  assert.equal(lifetime.snackPay, 90);
  assert.equal(lifetime.nightPay, 250);
  assert.equal(lifetime.totalCombinedPay, 740);
});

// ============================================================================
// TEST E: Mid-month salary change 15000 -> 17000 (no invented /26 or /30)
// ============================================================================
test('Test E: Mid-month salary change emits policy_required warning and transparent period ranges', () => {
  const prevProfile = makeProfile({ base_salary: 15000 });
  const nextProfile = makeProfile({ base_salary: 17000 });
  const change = createCompensationVersionFromProfileChange({
    existing: [],
    userId: 'user-a',
    prevProfile,
    nextProfile,
    prevGrade: grade1,
    nextGrade: grade1,
    effectiveFrom: '2026-09-16',
    earliestHistoricalDate: '2026-09-01',
  });

  const analysis = detectMidMonthCompensationChanges({
    versions: change.versions,
    monthYear: '2026-09',
    userId: 'user-a',
  });
  assert.equal(analysis.hasMidMonthChange, true);
  assert.equal(analysis.salaryChanged, true);
  assert.equal(analysis.prorationPolicyStatus, 'policy_required');
  assert.equal(analysis.periods.length, 2);
  assert.equal(analysis.periods[0].startDate, '2026-09-01');
  assert.equal(analysis.periods[0].endDate, '2026-09-15');
  assert.equal(analysis.periods[0].baseSalary, 15000);
  assert.equal(analysis.periods[1].startDate, '2026-09-16');
  assert.equal(analysis.periods[1].endDate, '2026-09-30');
  assert.equal(analysis.periods[1].baseSalary, 17000);

  const month = calculateMonthSalary('user-a', 9, 2026, {
    profile: nextProfile,
    grade: grade1,
    attendance: [],
    overtime: [],
    workplaceSettingsVersions: change.versions,
  });
  assert.equal(month.hasMidMonthSalaryChange, true);
  assert.ok(month.validationWarnings.includes('mid_month_salary_change_policy_required'));
});

// ============================================================================
// TEST F: Attendance bonus change 900 -> 1000
// ============================================================================
test('Test F: Attendance bonus change mid-month emits bonus policy_required warning without mutating locked months', () => {
  const prevProfile = makeProfile({ attendance_bonus: 900 });
  const nextProfile = makeProfile({ attendance_bonus: 1000 });
  const change = createCompensationVersionFromProfileChange({
    existing: [],
    userId: 'user-a',
    prevProfile,
    nextProfile,
    prevGrade: grade1,
    nextGrade: grade1,
    effectiveFrom: '2026-10-15',
    earliestHistoricalDate: '2026-08-01',
  });

  const month = calculateMonthSalary('user-a', 10, 2026, {
    profile: nextProfile,
    grade: grade1,
    attendance: [],
    overtime: [],
    workplaceSettingsVersions: change.versions,
  });
  assert.equal(month.hasMidMonthBonusChange, true);
  assert.ok(month.validationWarnings.includes('mid_month_bonus_change_policy_required'));
});

// ============================================================================
// TEST G: Combined change (salary, OT, snack, night, attendance bonus)
// ============================================================================
test('Test G: Combined compensation change snapshots all changed fields cleanly on effective date', () => {
  const prevProfile = makeProfile({
    base_salary: 15000,
    custom_ot_rate: 100,
    snack_bill_rate: 40,
    night_bill_rate: 100,
    attendance_bonus: 900,
  });
  const nextProfile = makeProfile({
    base_salary: 17000,
    custom_ot_rate: 130,
    snack_bill_rate: 55,
    night_bill_rate: 160,
    attendance_bonus: 1000,
  });
  const change = createCompensationVersionFromProfileChange({
    existing: [],
    userId: 'user-a',
    prevProfile,
    nextProfile,
    prevGrade: grade1,
    nextGrade: grade1,
    effectiveFrom: '2026-11-01',
    earliestHistoricalDate: '2026-10-01',
  });

  const before = resolveCompensationForDate({ versions: change.versions, referenceDate: '2026-10-31', userId: 'user-a' });
  const after = resolveCompensationForDate({ versions: change.versions, referenceDate: '2026-11-01', userId: 'user-a' });

  assert.equal(before.baseSalary, 15000);
  assert.equal(before.hourlyOtRate, 100);
  assert.equal(before.snackRate, 40);
  assert.equal(before.nightRate, 100);
  assert.equal(before.attendanceBonus, 900);

  assert.equal(after.baseSalary, 17000);
  assert.equal(after.hourlyOtRate, 130);
  assert.equal(after.snackRate, 55);
  assert.equal(after.nightRate, 160);
  assert.equal(after.attendanceBonus, 1000);
});

// ============================================================================
// TEST H & N: Multi-user isolation & Account switching
// ============================================================================
test('Tests H & N: Versions strictly isolated by user_id across accounts', () => {
  const userAVer = createCompensationVersionFromProfileChange({
    existing: [],
    userId: 'user-a',
    prevProfile: makeProfile({ id: 'user-a', custom_ot_rate: 100 }),
    nextProfile: makeProfile({ id: 'user-a', custom_ot_rate: 180 }),
    effectiveFrom: '2026-06-01',
    earliestHistoricalDate: '2026-05-01',
  }).versions;

  const userBVer = createCompensationVersionFromProfileChange({
    existing: [],
    userId: 'user-b',
    prevProfile: makeProfile({ id: 'user-b', custom_ot_rate: 70 }),
    nextProfile: makeProfile({ id: 'user-b', custom_ot_rate: 85 }),
    effectiveFrom: '2026-06-01',
    earliestHistoricalDate: '2026-05-01',
  }).versions;

  const combined = [...userAVer, ...userBVer];
  assert.equal(filterVersionsByOwner(combined, 'user-a').every((v) => v.user_id === 'user-a'), true);
  assert.equal(filterVersionsByOwner(combined, 'user-b').every((v) => v.user_id === 'user-b'), true);

  assert.equal(resolveCompensationForDate({ versions: combined, referenceDate: '2026-06-10', userId: 'user-a' }).hourlyOtRate, 180);
  assert.equal(resolveCompensationForDate({ versions: combined, referenceDate: '2026-06-10', userId: 'user-b' }).hourlyOtRate, 85);
});

// ============================================================================
// TEST I: Cloud mapper round-trip & Migration 017 RLS integrity
// ============================================================================
test('Test I: Cloud mapper round-trips all fields & Migration 017 enforces owner-only RLS', () => {
  const change = createCompensationVersionFromProfileChange({
    existing: [],
    userId: 'user-uuid-1',
    prevProfile: makeProfile({ id: 'user-uuid-1', custom_ot_rate: 100 }),
    nextProfile: makeProfile({ id: 'user-uuid-1', custom_ot_rate: 130, snack_bill_rate: 50 }),
    prevGrade: grade1,
    nextGrade: grade1,
    effectiveFrom: '2026-06-15',
    earliestHistoricalDate: '2026-06-01',
  });
  const row = mapWorkplaceVersionToSupabaseRow('user-uuid-1', change.createdVersion!);
  const roundTripped = mapSupabaseRowToWorkplaceVersion(row);
  assert.ok(roundTripped);
  assert.equal(roundTripped.id, change.createdVersion!.id);
  assert.equal(roundTripped.user_id, 'user-uuid-1');
  assert.equal(roundTripped.compensation.custom_ot_rate, 130);
  assert.equal(roundTripped.allowances.snack_bill_amount, 50);

  const sql = fs.readFileSync(
    'supabase/migrations/20261223_017_effective_dated_compensation.sql',
    'utf8'
  );
  assert.match(sql, /applied_hourly_ot_rate/);
  assert.match(sql, /compensation_version_id/);
  assert.match(sql, /create table if not exists public\.workplace_settings_versions/i);
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /revoke all on table public\.workplace_settings_versions from public, anon/i);
});

// ============================================================================
// TEST J: Offline / numeric string snapshot coercion
// ============================================================================
test('Test J: normalizeOvertimeRecord coerces Postgres numeric strings for all snapshot fields', () => {
  const raw = {
    id: 'ot-num-str',
    user_id: 'user-a',
    date: '2026-06-10',
    hours: '10',
    snack_bill: true,
    night_bill: false,
    calculated_amount: '1040.00',
    applied_hourly_ot_rate: '100.00',
    applied_snack_rate: '40.00',
    applied_night_rate: '100.00',
    pure_ot_amount: '1000.00',
    snack_allowance_amount: '40.00',
    night_allowance_amount: '0.00',
    compensation_version_id: 'wps-init-2026-06-01',
    rate_provenance: 'snapshot_verified',
    calculation_version: OVERTIME_CALCULATION_VERSION,
  } as unknown as OvertimeRecord;

  const normalized = normalizeOvertimeRecord(raw);
  assert.equal(normalized.applied_hourly_ot_rate, 100);
  assert.equal(normalized.pure_ot_amount, 1000);
  assert.equal(normalized.snack_allowance_amount, 40);
  assert.equal(normalized.night_allowance_amount, 0);

  const resolved = resolveOvertimeEntryBreakdown({
    entry: normalized,
    hourlyOtRate: 130, // changed profile rate must NOT overwrite verified snapshot
    snackRate: 60,
    nightRate: 150,
    mode: 'auto',
    hasGrade: true,
  });
  assert.equal(resolved.appliedHourlyOtRate, 100);
  assert.equal(resolved.pureOtPay, 1000);
  assert.equal(resolved.snackAllowance, 40);
  assert.equal(resolved.rateProvenance, 'snapshot_verified');
});

// ============================================================================
// TEST K: Locked payslips remain immutable after rate changes
// ============================================================================
test('Test K: Locked payslip net_salary and ot_hours never change after profile rate increase', () => {
  const lockedSlip: PaySlip = {
    id: 'slip-may',
    user_id: 'user-a',
    month_year: '2026-05',
    basic_salary: 15000,
    ot_hours: 10,
    ot_amount: 1000,
    allowances: 0,
    festival_bonus: 0,
    attendance_bonus: 900,
    deductions: 0,
    net_salary: 16900,
    locked: true,
  };
  const newProfile = makeProfile({ base_salary: 22000, custom_ot_rate: 180 });
  const summaries = buildPaySlipMonthSummaries({
    userId: 'user-a',
    selectedYear: 2026,
    currentMonthYear: '2026-06',
    profile: newProfile,
    grade: grade1,
    attendance: [],
    overtime: [],
    paySlips: [lockedSlip],
  });
  const may = summaries.find((m) => m.monthYear === '2026-05');
  assert.ok(may);
  assert.equal(may.isLocked, true);
  assert.equal(may.estimatedNet, 16900);
  assert.equal(may.otHours, 10);
});

// ============================================================================
// TEST L: Legacy unknown OT amounts preserved without guessing
// ============================================================================
test('Test L: Unknown legacy OT records classify accurately and never fabricate missing rate provenance', () => {
  const unknownLegacy: OvertimeRecord = {
    id: 'ot-legacy-unk',
    user_id: 'user-a',
    date: '2025-01-12',
    hours: 4,
    snack_bill: true,
    night_bill: false,
    calculated_amount: 377,
  };
  const cls = classifyHistoricalOvertimeRecord(unknownLegacy);
  assert.equal(cls.classification, 'unknown_legacy');
  assert.ok(cls.missingFields.includes('applied_hourly_ot_rate'));
  assert.ok(cls.missingFields.includes('pure_ot_amount'));

  const verified = makeSnapshotOt({
    id: 'ot-ver',
    date: '2026-06-15',
    hours: 2,
    rate: 130,
    versionId: 'wps-comp-2026-06-15',
  });
  assert.equal(classifyHistoricalOvertimeRecord(verified).classification, 'reliably_verified');
});

// ============================================================================
// TEST M: Cross-engine reconciliation (Lifetime == Monthly == Yearly == History == Settlement)
// ============================================================================
test('Test M: Lifetime, Monthly, Yearly, History, and Settlement ALL reconcile to 11h / 1,130 BDT', () => {
  const prevProfile = makeProfile({ custom_ot_rate: 100 });
  const nextProfile = makeProfile({ custom_ot_rate: 130 });
  const change = createCompensationVersionFromProfileChange({
    existing: [],
    userId: 'user-a',
    prevProfile,
    nextProfile,
    prevGrade: grade1,
    nextGrade: grade1,
    effectiveFrom: '2026-06-15',
    earliestHistoricalDate: '2026-06-01',
  });
  const attendance: AttendanceRecord[] = [
    { id: 'a1', user_id: 'user-a', date: '2026-06-10', status: 'present', note: '', is_holiday_adjustment: false },
    { id: 'a2', user_id: 'user-a', date: '2026-06-15', status: 'present', note: '', is_holiday_adjustment: false },
  ];
  const overtime: OvertimeRecord[] = [
    makeSnapshotOt({ id: 'm1', date: '2026-06-10', hours: 10, rate: 100, versionId: change.baselineVersion!.id }),
    makeSnapshotOt({ id: 'm2', date: '2026-06-15', hours: 1, rate: 130, versionId: change.createdVersion!.id }),
  ];

  const lifetime = calculateLifetimeOtSummary({
    overtime,
    userId: 'user-a',
    hourlyOtRate: 130,
    workplaceSettingsVersions: change.versions,
    profile: nextProfile,
    grade: grade1,
  });
  const monthly = calculateMonthSalary('user-a', 6, 2026, {
    profile: nextProfile,
    grade: grade1,
    attendance,
    overtime,
    workplaceSettingsVersions: change.versions,
  });
  const yearly = buildYearlyReportData({
    userId: 'user-a',
    year: 2026,
    profile: nextProfile,
    grade: grade1,
    attendance,
    overtime,
    paySlips: [],
    workplaceSettingsVersions: change.versions,
    language: 'en',
  });
  const history = buildMonthlyGroupedHistory({
    attendance,
    overtime,
    grade: grade1,
    workplaceSettingsVersions: change.versions,
    hourlyOtRate: 130,
    profile: nextProfile,
    userId: 'user-a',
  });
  const settlement = reconcileAppDataForSettlement({
    userId: 'user-a',
    joinDate: '2026-01-01',
    separationDate: '2026-06-30',
    profile: nextProfile,
    grade: grade1,
    attendance,
    overtime,
    leaves: [],
    paySlips: [],
    workplaceSettingsVersions: change.versions,
  });

  const historyOtTotal = history[0].logs.reduce(
    (sum, log) => sum + (log.otBreakdown?.pureOtPay ?? 0),
    0
  );

  assert.equal(lifetime.otPayOnly, 1130);
  assert.equal(monthly.otAmount, 1130);
  assert.equal(yearly.totalOtAndAllowances, 1130);
  assert.equal(yearly.totalOtHours, 11);
  assert.equal(historyOtTotal, 1130);
  assert.equal(settlement.lifetimeStats.totalOtAndBillPay, 1130);
  assert.equal(settlement.lifetimeStats.totalOtHours, 11);
});

// ============================================================================
// TEST O: Timezone-safe ISO date boundary lookup
// ============================================================================
test('Test O: Pure ISO YYYY-MM-DD boundary comparisons are inclusive and exact', () => {
  const versions: WorkplaceSettingsVersion[] = [
    {
      id: 'v1',
      user_id: 'user-a',
      effective_from: '2026-01-01',
      effective_to: '2026-03-31',
      shift_start: null,
      shift_end: null,
      normal_daily_working_hours: null,
      break_duration_minutes: null,
      break_intervals: [],
      is_break_paid: null,
      weekly_off_day: 5,
      shift_provenance: 'unverified',
      allowances: {
        snack_bill_amount: 40,
        snack_bill_provenance: 'user_entered',
        snack_trigger_condition: '',
        night_bill_amount: 100,
        night_bill_provenance: 'user_entered',
        night_trigger_condition: '',
      },
      compensation: {
        wage_basis: 'statutory_schedule',
        wage_basis_provenance: 'verified_source',
        basic_component: 8390,
        basic_provenance: 'verified_source',
        da_component: 0,
        da_provenance: 'user_entered',
        adhoc_interim_allowance: null,
        adhoc_interim_label: '',
        adhoc_interim_provenance: 'unverified',
        source_note: '',
        verification_status: 'verified',
        custom_ot_rate: 100,
        hourly_ot_rate: 100,
      },
    },
    {
      id: 'v2',
      user_id: 'user-a',
      effective_from: '2026-04-01',
      effective_to: null,
      shift_start: null,
      shift_end: null,
      normal_daily_working_hours: null,
      break_duration_minutes: null,
      break_intervals: [],
      is_break_paid: null,
      weekly_off_day: 5,
      shift_provenance: 'unverified',
      allowances: {
        snack_bill_amount: 55,
        snack_bill_provenance: 'user_entered',
        snack_trigger_condition: '',
        night_bill_amount: 120,
        night_bill_provenance: 'user_entered',
        night_trigger_condition: '',
      },
      compensation: {
        wage_basis: 'statutory_schedule',
        wage_basis_provenance: 'verified_source',
        basic_component: 8390,
        basic_provenance: 'verified_source',
        da_component: 0,
        da_provenance: 'user_entered',
        adhoc_interim_allowance: null,
        adhoc_interim_label: '',
        adhoc_interim_provenance: 'unverified',
        source_note: '',
        verification_status: 'verified',
        custom_ot_rate: 130,
        hourly_ot_rate: 130,
      },
    },
  ];
  assert.equal(resolveCompensationForDate({ versions, referenceDate: '2026-03-31', userId: 'user-a' }).hourlyOtRate, 100);
  assert.equal(resolveCompensationForDate({ versions, referenceDate: '2026-04-01', userId: 'user-a' }).hourlyOtRate, 130);
});

// ============================================================================
// TEST P: Idempotency, Deletion Guard, and Backdated Impact Analysis
// ============================================================================
test('Test P: Repeated identical saves are idempotent, referenced version deletion is blocked, backdated impact reports overlaps', () => {
  const prevProfile = makeProfile({ custom_ot_rate: 100 });
  const nextProfile = makeProfile({ custom_ot_rate: 130 });
  const first = createCompensationVersionFromProfileChange({
    existing: [],
    userId: 'user-a',
    prevProfile,
    nextProfile,
    prevGrade: grade1,
    nextGrade: grade1,
    effectiveFrom: '2026-06-15',
    earliestHistoricalDate: '2026-06-01',
  });
  const second = createCompensationVersionFromProfileChange({
    existing: first.versions,
    userId: 'user-a',
    prevProfile: nextProfile,
    nextProfile: nextProfile,
    prevGrade: grade1,
    nextGrade: grade1,
    effectiveFrom: '2026-06-15',
  });
  assert.equal(second.changed, false);
  assert.equal(second.versions.length, first.versions.length);

  const otRecords = [
    makeSnapshotOt({ id: 'p-1', date: '2026-06-10', hours: 5, rate: 100, versionId: first.baselineVersion!.id }),
  ];
  const deleteCheckBlocked = canDeleteCompensationVersion({
    versionId: first.baselineVersion!.id,
    overtimeRecords: otRecords,
  });
  assert.equal(deleteCheckBlocked.canDelete, false);
  assert.equal(deleteCheckBlocked.referencedOvertimeCount, 1);

  const deleteCheckAllowed = canDeleteCompensationVersion({
    versionId: first.createdVersion!.id,
    overtimeRecords: otRecords,
  });
  assert.equal(deleteCheckAllowed.canDelete, true);

  const impact = analyzeBackdatedVersionImpact({
    effectiveFrom: '2026-05-01',
    effectiveTo: '2026-06-12',
    overtimeRecords: otRecords,
    paySlips: [
      {
        id: 'sl-1',
        user_id: 'user-a',
        month_year: '2026-05',
        basic_salary: 15000,
        ot_hours: 0,
        ot_amount: 0,
        allowances: 0,
        festival_bonus: 0,
        attendance_bonus: 0,
        deductions: 0,
        net_salary: 15000,
        locked: true,
      },
    ],
  });
  assert.equal(impact.hasLockedPaySlipOverlap, true);
  assert.deepEqual(impact.lockedPaySlipMonths, ['2026-05']);
  assert.deepEqual(impact.affectedOvertimeDates, ['2026-06-10']);
});

// ============================================================================
// TEST Q: Unlocked past month, history daily earnings, and settlement monthly OT
//         preserve historical grade/salary/DA/OT rates after a later increase
// ============================================================================
test('Test Q: Unlocked past month, History daily earnings, and Settlement monthly OT keep historical rates after a raise', () => {
  const gradeLow = OFFICIAL_2023_GRADES.find((g) => g.id === 'grade-4') ?? OFFICIAL_2023_GRADES[0];
  const gradeHigh = OFFICIAL_2023_GRADES.find((g) => g.id === 'grade-1') ?? OFFICIAL_2023_GRADES[0];

  const prevProfile = makeProfile({
    grade_id: gradeLow.id,
    base_salary: 15000,
    custom_ot_rate: 100,
    dearness_allowance: 200,
    snack_bill_rate: 40,
    night_bill_rate: 100,
    attendance_bonus: 900,
  });
  const nextProfile = makeProfile({
    grade_id: gradeHigh.id,
    base_salary: 17000,
    custom_ot_rate: 130,
    dearness_allowance: 500,
    snack_bill_rate: 60,
    night_bill_rate: 150,
    attendance_bonus: 1200,
  });

  const change = createCompensationVersionFromProfileChange({
    existing: [],
    userId: 'user-a',
    prevProfile,
    nextProfile,
    prevGrade: gradeLow,
    nextGrade: gradeHigh,
    effectiveFrom: '2026-06-01',
    earliestHistoricalDate: '2026-05-01',
  });

  const attendance: AttendanceRecord[] = [
    { id: 'q-a1', user_id: 'user-a', date: '2026-05-10', status: 'present', note: '', is_holiday_adjustment: false },
    { id: 'q-a2', user_id: 'user-a', date: '2026-05-12', status: 'absent', note: '', is_holiday_adjustment: false },
    { id: 'q-a3', user_id: 'user-a', date: '2026-06-02', status: 'present', note: '', is_holiday_adjustment: false },
  ];
  // Legacy/un-snapshotted OT rows with no applied_hourly_ot_rate to verify version fallback
  const overtime: OvertimeRecord[] = [
    { id: 'q-o1', user_id: 'user-a', date: '2026-05-10', hours: 10, snack_bill: false, night_bill: true, calculated_amount: 0 },
    { id: 'q-o2', user_id: 'user-a', date: '2026-06-02', hours: 1, snack_bill: false, night_bill: true, calculated_amount: 0 },
  ];

  // 1) Unlocked past month (May 2026) evaluated under NEW profile/grade keeps old rate, grade, basic, DA, bonus
  const mayCalc = calculateMonthSalary('user-a', 5, 2026, {
    profile: nextProfile,
    grade: gradeHigh,
    attendance,
    overtime,
    workplaceSettingsVersions: change.versions,
  });
  assert.equal(mayCalc.baseSalary, 15000);
  assert.equal(mayCalc.basicWage, gradeLow.basic_wage);
  assert.equal(mayCalc.dearnessAllowance, 200);
  assert.equal(mayCalc.hourlyOtRate, 100);
  assert.equal(mayCalc.otAmount, 1000);
  assert.equal(mayCalc.nightAllowance, 100);
  assert.equal(mayCalc.absenceDeduction, Math.round((gradeLow.basic_wage / 30) * 100) / 100);

  // 2) History grouping daily earning for May 10 uses old gradeLow daily gross + old OT/night rates
  const history = buildMonthlyGroupedHistory({
    attendance,
    overtime,
    grade: gradeHigh,
    dearnessAllowance: nextProfile.dearness_allowance,
    hourlyOtRate: 130,
    snackRate: 60,
    nightRate: 150,
    workplaceSettingsVersions: change.versions,
    profile: nextProfile,
    userId: 'user-a',
  });
  const mayGroup = history.find((g) => g.monthYear === '2026-05');
  const juneGroup = history.find((g) => g.monthYear === '2026-06');
  assert.ok(mayGroup && juneGroup);
  const may10 = mayGroup.logs.find((l) => l.date === '2026-05-10');
  const june2 = juneGroup.logs.find((l) => l.date === '2026-06-02');
  assert.ok(may10 && june2);
  const oldGross = gradeLow.basic_wage + gradeLow.house_rent + gradeLow.medical + gradeLow.conveyance + gradeLow.food;
  const newGross = gradeHigh.basic_wage + gradeHigh.house_rent + gradeHigh.medical + gradeHigh.conveyance + gradeHigh.food;
  assert.equal(may10.breakdown.baseWageComponent, Math.round((oldGross / 26) * 100) / 100);
  assert.equal(may10.otBreakdown?.pureOtPay, 1000);
  assert.equal(may10.otBreakdown?.nightAllowance, 100);
  assert.equal(june2.breakdown.baseWageComponent, Math.round((newGross / 26) * 100) / 100);
  assert.equal(june2.otBreakdown?.pureOtPay, 130);
  assert.equal(june2.otBreakdown?.nightAllowance, 150);

  // 3) Settlement monthly breakdown matches lifetime OT stats (10h@100 + 1h@130 = 1130, night 100+150=250)
  const settlement = reconcileAppDataForSettlement({
    userId: 'user-a',
    joinDate: '2026-01-01',
    separationDate: '2026-06-30',
    profile: nextProfile,
    grade: gradeHigh,
    attendance,
    overtime,
    leaves: [],
    paySlips: [],
    workplaceSettingsVersions: change.versions,
  });
  assert.equal(settlement.lifetimeStats.totalOtHours, 11);
  assert.equal(settlement.lifetimeStats.totalOtAndBillPay, 1380); // (1000+100) + (130+150)
  const maySettlement = settlement.unpaid.unpaidMonths.find((r) => r.monthYear === '2026-05');
  const juneSettlement = settlement.unpaid.unpaidMonths.find((r) => r.monthYear === '2026-06');
  assert.ok(maySettlement && juneSettlement);
  assert.equal(maySettlement.otAmount, 1000);
  assert.equal(juneSettlement.otAmount, 130);
});

// ============================================================================
// TEST R: Mid-month change in May followed by a June raise MUST NOT leak June's
//         salary/bonus/rate into May, and lifetime OT stays exact (11h / 1130)
// ============================================================================
test('Test R: Mid-month change does not leak future month salary/bonus/OT into earlier unlocked month', () => {
  const gradeStart = OFFICIAL_2023_GRADES.find((g) => g.id === 'grade-4') ?? OFFICIAL_2023_GRADES[0];
  const gradeMayRaise = OFFICIAL_2023_GRADES.find((g) => g.id === 'grade-3') ?? OFFICIAL_2023_GRADES[0];
  const gradeJuneRaise = OFFICIAL_2023_GRADES.find((g) => g.id === 'grade-1') ?? OFFICIAL_2023_GRADES[0];

  const p1 = makeProfile({
    grade_id: gradeStart.id,
    base_salary: 15000,
    custom_ot_rate: 100,
    snack_bill_rate: 40,
    night_bill_rate: 100,
    attendance_bonus: 900,
  });
  const p2 = makeProfile({
    grade_id: gradeMayRaise.id,
    base_salary: 17000,
    custom_ot_rate: 130,
    snack_bill_rate: 40,
    night_bill_rate: 150,
    attendance_bonus: 1100,
  });
  const p3 = makeProfile({
    grade_id: gradeJuneRaise.id,
    base_salary: 20000,
    custom_ot_rate: 180,
    snack_bill_rate: 70,
    night_bill_rate: 220,
    attendance_bonus: 1500,
  });

  const c1 = createCompensationVersionFromProfileChange({
    existing: [],
    userId: 'user-a',
    prevProfile: p1,
    nextProfile: p2,
    prevGrade: gradeStart,
    nextGrade: gradeMayRaise,
    effectiveFrom: '2026-05-16',
    earliestHistoricalDate: '2026-05-01',
  });
  const c2 = createCompensationVersionFromProfileChange({
    existing: c1.versions,
    userId: 'user-a',
    prevProfile: p2,
    nextProfile: p3,
    prevGrade: gradeMayRaise,
    nextGrade: gradeJuneRaise,
    effectiveFrom: '2026-06-01',
    earliestHistoricalDate: '2026-05-01',
  });

  const attendance: AttendanceRecord[] = [
    { id: 'r-a1', user_id: 'user-a', date: '2026-05-10', status: 'present', note: '', is_holiday_adjustment: false },
    { id: 'r-a2', user_id: 'user-a', date: '2026-05-20', status: 'present', note: '', is_holiday_adjustment: false },
  ];
  const overtime: OvertimeRecord[] = [
    makeSnapshotOt({ id: 'r-o1', date: '2026-05-10', hours: 10, rate: 100, snackBill: true, snackRate: 40, nightBill: true, nightRate: 100 }),
    makeSnapshotOt({ id: 'r-o2', date: '2026-05-20', hours: 1, rate: 130, snackBill: true, snackRate: 40, nightBill: true, nightRate: 150 }),
  ];

  // Evaluate May under p3 (June's 20,000 salary & 1,500 bonus!)
  const mayCalc = calculateMonthSalary('user-a', 5, 2026, {
    profile: p3,
    grade: gradeJuneRaise,
    attendance,
    overtime,
    workplaceSettingsVersions: c2.versions,
  });

  // Must resolve to May's end-of-month version (17,000 / 1,100), NEVER leak June's 20,000 / 1,500
  assert.equal(mayCalc.baseSalary, 17000);
  assert.equal(mayCalc.attendanceBonusConfigured, 1100);
  assert.equal(mayCalc.otHours, 11);
  assert.equal(mayCalc.otAmount, 1130);
  assert.equal(mayCalc.nightAllowance, 250);
  assert.equal(mayCalc.snackAllowance, 80);

  // Mixed-rate flags must be true for OT (100 vs 130) and night (100 vs 150), false for snack (40 vs 40)
  assert.equal(mayCalc.hasMixedOtRates, true);
  assert.equal(mayCalc.hasMixedNightRates, true);
  assert.equal(mayCalc.hasMixedSnackRates, false);

  const lifetime = calculateLifetimeOtSummary({
    overtime,
    hourlyOtRate: 180,
    snackRate: 70,
    nightRate: 220,
    workplaceSettingsVersions: c2.versions,
    profile: p3,
    userId: 'user-a',
  });
  assert.equal(lifetime.totalHours, 11);
  assert.equal(lifetime.otPayOnly, 1130);
  assert.equal(lifetime.nightPay, 250);
  assert.equal(lifetime.snackPay, 80);
  assert.equal(lifetime.hasMixedOtRates, true);
  assert.equal(lifetime.hasMixedNightRates, true);
  assert.equal(lifetime.hasMixedSnackRates, false);
});

// ============================================================================
// TEST S: Unprotected intermediate shift_allowance_only version gets backfilled
//         with baseline compensation and returned in backfilledVersions, while
//         protected shift_allowance_only version stays untouched
// ============================================================================
test('Test S: Intermediate shift_allowance_only version is backfilled when unprotected and preserved when protected', () => {
  const prevProfile = makeProfile({
    base_salary: 15000,
    custom_ot_rate: 100,
    snack_bill_rate: 40,
    night_bill_rate: 100,
    attendance_bonus: 900,
  });
  const nextProfile = makeProfile({
    base_salary: 17000,
    custom_ot_rate: 130,
    snack_bill_rate: 50,
    night_bill_rate: 150,
    attendance_bonus: 1200,
  });

  const shiftOnlyUnprotected: WorkplaceSettingsVersion = {
    ...createBlankWorkplaceSettingsVersion({
      id: 'wps-shift-mid',
      effectiveFrom: '2026-04-10',
      weeklyOffDay: 5,
    }),
    user_id: 'user-a',
    shift_start: '08:00',
    shift_end: '17:00',
    normal_daily_working_hours: 8,
    break_duration_minutes: 60,
    shift_provenance: 'user_entered',
  };
  assert.equal(hasExplicitCompensationSnapshot(shiftOnlyUnprotected), false);

  const resUnprotected = createCompensationVersionFromProfileChange({
    existing: [shiftOnlyUnprotected],
    userId: 'user-a',
    prevProfile,
    nextProfile,
    prevGrade: grade1,
    nextGrade: grade1,
    effectiveFrom: '2026-05-01',
    earliestHistoricalDate: '2026-03-01',
  });
  assert.equal((resUnprotected.backfilledVersions ?? []).length, 1);
  assert.equal(resUnprotected.backfilledVersions?.[0].id, 'wps-shift-mid');
  assert.equal(resUnprotected.backfilledVersions?.[0].compensation.base_salary, 15000);
  assert.equal(resUnprotected.backfilledVersions?.[0].compensation.custom_ot_rate, 100);

  // Lookup on 2026-04-15 must resolve to 15000 / 100, NOT leak new 17000 / 130
  const midComp = resolveCompensationForDate({
    versions: resUnprotected.versions,
    referenceDate: '2026-04-15',
    userId: 'user-a',
    profileFallback: nextProfile,
    gradeFallback: grade1,
  });
  assert.equal(midComp.baseSalary, 15000);
  assert.equal(midComp.hourlyOtRate, 100);

  // Protected shift_allowance_only version (referenced by OT) MUST NOT be mutated
  const protectedShiftRefOt: OvertimeRecord = {
    id: 's-ot-1',
    user_id: 'user-a',
    date: '2026-04-12',
    hours: 2,
    snack_bill: false,
    night_bill: false,
    calculated_amount: 200,
    compensation_version_id: 'wps-shift-mid',
  };
  const resProtected = createCompensationVersionFromProfileChange({
    existing: [shiftOnlyUnprotected],
    userId: 'user-a',
    prevProfile,
    nextProfile,
    prevGrade: grade1,
    nextGrade: grade1,
    effectiveFrom: '2026-05-01',
    earliestHistoricalDate: '2026-03-01',
    overtimeRecords: [protectedShiftRefOt],
  });
  assert.equal((resProtected.backfilledVersions ?? []).length, 0);
  const untouched = resProtected.versions.find((v) => v.id === 'wps-shift-mid');
  assert.ok(untouched);
  assert.equal(hasExplicitCompensationSnapshot(untouched), false);
});

// ============================================================================
// TEST T: Uniform rates set all hasMixed*Rates flags to false
// ============================================================================
test('Test T: Uniform historical rates keep hasMixed*Rates flags false', () => {
  const overtime: OvertimeRecord[] = [
    makeSnapshotOt({ id: 't-o1', date: '2026-05-01', hours: 2, rate: 100, snackBill: true, snackRate: 40, nightBill: true, nightRate: 100 }),
    makeSnapshotOt({ id: 't-o2', date: '2026-05-02', hours: 3, rate: 100, snackBill: true, snackRate: 40, nightBill: true, nightRate: 100 }),
  ];
  const lifetime = calculateLifetimeOtSummary({
    overtime,
    userId: 'user-a',
    hourlyOtRate: 100,
    snackRate: 40,
    nightRate: 100,
  });
  assert.equal(lifetime.totalHours, 5);
  assert.equal(lifetime.otPayOnly, 500);
  assert.equal(lifetime.hasMixedOtRates, false);
  assert.equal(lifetime.hasMixedSnackRates, false);
  assert.equal(lifetime.hasMixedNightRates, false);
});

// ============================================================================
// TEST U: offlineSyncQueue coalesces upsert_workplace_version and
//         delete_workplace_version operations by dedupeKey
// ============================================================================
test('Test U: offlineSyncQueue enqueues and coalesces workplace version sync ops', () => {
  const store = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  };
  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = { localStorage: mockLocalStorage };
  try {
    enqueueOfflineSyncOp({
      userId: 'user-q',
      type: 'upsert_workplace_version',
      dedupeKey: 'wpsv:v-1',
      payload: { user_id: 'user-q', client_version_id: 'v-1', effective_from: '2026-05-01' },
    });
    enqueueOfflineSyncOp({
      userId: 'user-q',
      type: 'upsert_workplace_version',
      dedupeKey: 'wpsv:v-1',
      payload: { user_id: 'user-q', client_version_id: 'v-1', effective_from: '2026-05-02' },
    });
    const afterUpsert = readOfflineSyncQueue('user-q');
    assert.equal(afterUpsert.length, 1);
    assert.equal(afterUpsert[0].type, 'upsert_workplace_version');
    assert.equal(afterUpsert[0].payload.effective_from, '2026-05-02');

    enqueueOfflineSyncOp({
      userId: 'user-q',
      type: 'delete_workplace_version',
      dedupeKey: 'wpsv:v-1',
      payload: { client_version_id: 'v-1' },
    });
    const afterDelete = readOfflineSyncQueue('user-q');
    assert.equal(afterDelete.length, 1);
    assert.equal(afterDelete[0].type, 'delete_workplace_version');
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});

// ============================================================================
// TEST V: mergeCloudAndLocalWorkplaceVersions protects pending offline upserts
//         and prevents stale cloud rows from resurrecting pending deletes
// ============================================================================
test('Test V: mergeCloudAndLocalWorkplaceVersions respects pending offline upserts and deletes', () => {
  const makeVer = (id: string, effectiveFrom: string, baseSalary: number): WorkplaceSettingsVersion => ({
    ...createBlankWorkplaceSettingsVersion({ id, effectiveFrom, weeklyOffDay: 5 }),
    user_id: 'user-a',
    compensation: {
      ...createBlankWorkplaceSettingsVersion({ id, effectiveFrom, weeklyOffDay: 5 }).compensation,
      base_salary: baseSalary,
      custom_ot_rate: 100,
    },
  });

  const v1Cloud = makeVer('v1', '2026-01-01', 15000);
  const v2CloudStale = makeVer('v2', '2026-06-01', 16000);
  const v2LocalPending = makeVer('v2', '2026-06-01', 17000);
  const v3CloudToDelete = makeVer('v3', '2026-07-01', 18000);
  const v3LocalToDelete = makeVer('v3', '2026-07-01', 18000);
  const v4CloudFresh = makeVer('v4', '2026-08-01', 19000);

  const merged = mergeCloudAndLocalWorkplaceVersions({
    cloudVersions: [v1Cloud, v2CloudStale, v3CloudToDelete, v4CloudFresh],
    localVersions: [v2LocalPending, v3LocalToDelete],
    pendingUpsertIds: new Set(['v2']),
    pendingDeleteIds: new Set(['v3']),
  });

  assert.deepEqual(
    merged.map((v) => v.id),
    ['v1', 'v2', 'v4']
  );
  // Pending offline upsert keeps local 17000 over stale cloud 16000
  assert.equal(merged.find((v) => v.id === 'v2')?.compensation.base_salary, 17000);
  // Pending offline delete stays removed even though cloud still has it
  assert.equal(merged.find((v) => v.id === 'v3'), undefined);
  // Fresh cloud rows without conflicts merge cleanly
  assert.equal(merged.find((v) => v.id === 'v1')?.compensation.base_salary, 15000);
  assert.equal(merged.find((v) => v.id === 'v4')?.compensation.base_salary, 19000);
});

// ============================================================================
// TEST W: getMonthStartIso / getNextMonthStartIso (including Dec -> Jan rollover)
// ============================================================================
test('Test W: getMonthStartIso and getNextMonthStartIso normalize to month boundaries cleanly', () => {
  assert.equal(getMonthStartIso('2026-12-28'), '2026-12-01');
  assert.equal(getMonthStartIso('2026-12-01'), '2026-12-01');
  assert.equal(getMonthStartIso('2026-04'), '2026-04-01');
  assert.equal(getNextMonthStartIso('2026-11-15'), '2026-12-01');
  assert.equal(getNextMonthStartIso('2026-12-28'), '2027-01-01');
  assert.equal(getNextMonthStartIso('2026-12-01'), '2027-01-01');
  assert.equal(getNextMonthStartIso('2026-01'), '2026-02-01');
  assert.equal(getMonthStartIso('invalid'), 'invalid');
  assert.equal(getNextMonthStartIso('invalid'), 'invalid');
});

// ============================================================================
// TEST X: recalculateUnlockedMonthOvertimeSnapshots only updates target unlocked month
// ============================================================================
test('Test X: recalculateUnlockedMonthOvertimeSnapshots stays scoped to target unlocked month and respects locked PaySlips', () => {
  const otNov = makeSnapshotOt({
    id: 'ot-nov',
    userId: 'user-a',
    date: '2026-11-20',
    hours: 3,
    rate: 100,
    snackBill: true,
    snackRate: 40,
    versionId: 'v-oct',
  });
  const otDecA = makeSnapshotOt({
    id: 'ot-dec-a',
    userId: 'user-a',
    date: '2026-12-05',
    hours: 20, // should be clamped to 16
    rate: 100,
    snackBill: true,
    nightBill: true,
    snackRate: 40,
    nightRate: 100,
    versionId: 'v-oct',
  });
  const otDecOtherUser = makeSnapshotOt({
    id: 'ot-dec-b',
    userId: 'user-b',
    date: '2026-12-05',
    hours: 2,
    rate: 100,
    snackBill: true,
    snackRate: 40,
    versionId: 'v-other',
  });
  const otJanNext = makeSnapshotOt({
    id: 'ot-jan',
    userId: 'user-a',
    date: '2027-01-02',
    hours: 2,
    rate: 100,
    versionId: 'v-oct',
  });

  const unlockedRes = recalculateUnlockedMonthOvertimeSnapshots({
    overtimeRecords: [otNov, otDecA, otDecOtherUser, otJanNext],
    monthYear: '2026-12',
    userId: 'user-a',
    hourlyOtRate: 120,
    snackRate: 50,
    nightRate: 150,
    compensationVersionId: 'v-dec',
  });

  assert.equal(unlockedRes.blockedByLockedPaySlip, false);
  assert.equal(unlockedRes.changedRecords.length, 1);
  assert.equal(unlockedRes.changedRecords[0].id, 'ot-dec-a');
  // 16 clamped hours * 120 = 1920; + 50 snack + 150 night = 2120
  assert.equal(unlockedRes.changedRecords[0].applied_hourly_ot_rate, 120);
  assert.equal(unlockedRes.changedRecords[0].applied_snack_rate, 50);
  assert.equal(unlockedRes.changedRecords[0].applied_night_rate, 150);
  assert.equal(unlockedRes.changedRecords[0].pure_ot_amount, 1920);
  assert.equal(unlockedRes.changedRecords[0].snack_allowance_amount, 50);
  assert.equal(unlockedRes.changedRecords[0].night_allowance_amount, 150);
  assert.equal(unlockedRes.changedRecords[0].calculated_amount, 2120);
  assert.equal(unlockedRes.changedRecords[0].compensation_version_id, 'v-dec');
  assert.equal(unlockedRes.changedRecords[0].rate_provenance, 'snapshot_verified');

  // Earlier month, other user's row, and next month remain completely untouched
  assert.deepEqual(unlockedRes.updatedOvertime.find((r) => r.id === 'ot-nov'), otNov);
  assert.deepEqual(unlockedRes.updatedOvertime.find((r) => r.id === 'ot-dec-b'), otDecOtherUser);
  assert.deepEqual(unlockedRes.updatedOvertime.find((r) => r.id === 'ot-jan'), otJanNext);

  // Locked PaySlip strictly blocks recalculation
  const lockedPaySlip: PaySlip = {
    id: 'ps-dec',
    user_id: 'user-a',
    month_year: '2026-12',
    basic_salary: 15000,
    ot_hours: 10,
    ot_amount: 1000,
    allowances: 0,
    festival_bonus: 0,
    attendance_bonus: 900,
    deductions: 0,
    net_salary: 16900,
    locked: true,
  };
  const lockedRes = recalculateUnlockedMonthOvertimeSnapshots({
    overtimeRecords: [otNov, otDecA],
    monthYear: '2026-12',
    userId: 'user-a',
    hourlyOtRate: 150,
    snackRate: 60,
    nightRate: 180,
    compensationVersionId: 'v-dec-new',
    paySlips: [lockedPaySlip],
  });
  assert.equal(lockedRes.blockedByLockedPaySlip, true);
  assert.equal(lockedRes.changedRecords.length, 0);
  assert.deepEqual(lockedRes.updatedOvertime, [otNov, otDecA]);
});

// ============================================================================
// TEST Y: createCompensationVersionFromProfileChange with allowOverrideUnlockedMonth
// ============================================================================
test('Test Y: allowOverrideUnlockedMonth closes prior open-ended version safely and enforces locked/prior-month guards', () => {
  const previousProfile = makeProfile({
    base_salary: 15000,
    custom_ot_rate: 100,
    snack_bill_rate: 40,
    night_bill_rate: 100,
    attendance_bonus: 900,
  });
  const nextProfile = makeProfile({
    base_salary: 18000,
    custom_ot_rate: 120,
    snack_bill_rate: 50,
    night_bill_rate: 150,
    attendance_bonus: 1200,
  });

  const existingOpenEnded: WorkplaceSettingsVersion = {
    ...createBlankWorkplaceSettingsVersion({
      id: 'wps-init-2026-10-01',
      effectiveFrom: '2026-10-01',
      weeklyOffDay: 5,
    }),
    user_id: 'user-a',
    allowances: {
      snack_bill_amount: 40,
      snack_bill_provenance: 'user_entered',
      snack_trigger_condition: '',
      night_bill_amount: 100,
      night_bill_provenance: 'user_entered',
      night_trigger_condition: '',
    },
    compensation: {
      ...createBlankWorkplaceSettingsVersion({
        id: 'wps-init-2026-10-01',
        effectiveFrom: '2026-10-01',
        weeklyOffDay: 5,
      }).compensation,
      wage_basis: 'contractual',
      base_salary: 15000,
      custom_ot_rate: 100,
      attendance_bonus: 900,
      festival_bonus: 8000,
      target_bonus: 0,
    },
  };

  const otNov = makeSnapshotOt({
    id: 'ot-nov',
    date: '2026-11-18',
    hours: 2,
    rate: 100,
    versionId: 'wps-init-2026-10-01',
  });
  const otDec = makeSnapshotOt({
    id: 'ot-dec',
    date: '2026-12-03',
    hours: 4,
    rate: 100,
    versionId: 'wps-init-2026-10-01',
  });

  // 1) Allowed: closing open-ended 2026-10-01 at 2026-11-30 when Dec OT will be re-snapshotted
  const okRes = createCompensationVersionFromProfileChange({
    existing: [existingOpenEnded],
    prevProfile: previousProfile,
    nextProfile,
    effectiveFrom: '2026-12-01',
    userId: 'user-a',
    overtimeRecords: [otNov, otDec],
    paySlips: [],
    allowOverrideUnlockedMonth: '2026-12',
  });
  assert.equal(okRes.changed, true);
  assert.ok(okRes.createdVersion);
  assert.equal(okRes.createdVersion?.effective_from, '2026-12-01');
  assert.equal(
    okRes.versions.find((v) => v.id === 'wps-init-2026-10-01')?.effective_to,
    '2026-11-30'
  );

  // 2) Same-day version at 2026-12-01 referenced ONLY by Dec OT can be overridden when unlocked
  const decVersion = okRes.createdVersion!;
  const decRefOt = makeSnapshotOt({
    id: 'ot-dec-ref',
    date: '2026-12-10',
    hours: 3,
    rate: 120,
    versionId: decVersion.id,
  });
  const nextProfile2 = makeProfile({
    base_salary: 19000,
    custom_ot_rate: 130,
    snack_bill_rate: 60,
    night_bill_rate: 160,
    attendance_bonus: 1300,
  });
  const overrideRes = createCompensationVersionFromProfileChange({
    existing: okRes.versions,
    prevProfile: nextProfile,
    nextProfile: nextProfile2,
    effectiveFrom: '2026-12-01',
    userId: 'user-a',
    overtimeRecords: [otNov, decRefOt],
    paySlips: [],
    allowOverrideUnlockedMonth: '2026-12',
  });
  assert.equal(overrideRes.protectedSameDayBlocked, undefined);
  assert.equal(overrideRes.createdVersion?.compensation.custom_ot_rate, 130);

  // 3) Blocked if same-day 2026-12-01 version is somehow referenced by an earlier month OT record
  const rogueNovRef = makeSnapshotOt({
    id: 'ot-nov-rogue',
    date: '2026-11-29',
    hours: 2,
    rate: 120,
    versionId: decVersion.id,
  });
  const blockedPriorRef = createCompensationVersionFromProfileChange({
    existing: okRes.versions,
    prevProfile: nextProfile,
    nextProfile: nextProfile2,
    effectiveFrom: '2026-12-01',
    userId: 'user-a',
    overtimeRecords: [rogueNovRef, decRefOt],
    paySlips: [],
    allowOverrideUnlockedMonth: '2026-12',
  });
  assert.equal(blockedPriorRef.protectedSameDayBlocked, true);
  assert.equal(blockedPriorRef.createdVersion, null);

  // 4) Blocked if December has a locked PaySlip
  const decLockedSlip: PaySlip = {
    id: 'ps-dec-lock',
    user_id: 'user-a',
    month_year: '2026-12',
    basic_salary: 18000,
    ot_hours: 4,
    ot_amount: 480,
    allowances: 0,
    festival_bonus: 0,
    attendance_bonus: 1200,
    deductions: 0,
    net_salary: 19680,
    locked: true,
  };
  const blockedLockedRes = createCompensationVersionFromProfileChange({
    existing: okRes.versions,
    prevProfile: nextProfile,
    nextProfile: nextProfile2,
    effectiveFrom: '2026-12-01',
    userId: 'user-a',
    overtimeRecords: [otNov, decRefOt],
    paySlips: [decLockedSlip],
    allowOverrideUnlockedMonth: '2026-12',
  });
  assert.equal(blockedLockedRes.protectedSameDayBlocked, true);
  assert.equal(blockedLockedRes.createdVersion, null);
});

// ============================================================================
// TEST Z: reconcileAppDataForSettlement uses month-effective compensation
//         for holiday duty bonus, attendance bonus, and target bonus
// ============================================================================
test('Test Z: reconcileAppDataForSettlement applies effective-dated monthly compensation per unpaid month', () => {
  const baseProfile = makeProfile({
    base_salary: 15000,
    dearness_allowance: 0,
    attendance_bonus: 900,
    target_bonus: 0,
    custom_ot_rate: 100,
    snack_bill_rate: 40,
    night_bill_rate: 100,
  });

  const vOld: WorkplaceSettingsVersion = {
    ...createBlankWorkplaceSettingsVersion({
      id: 'wps-z-old',
      effectiveFrom: '2026-01-01',
      weeklyOffDay: 5,
    }),
    user_id: 'user-a',
    effective_to: '2026-12-31',
    compensation: {
      ...createBlankWorkplaceSettingsVersion({
        id: 'wps-z-old',
        effectiveFrom: '2026-01-01',
        weeklyOffDay: 5,
      }).compensation,
      wage_basis: 'contractual',
      base_salary: 15000,
      basic_component: 9000,
      da_component: 0,
      custom_ot_rate: 100,
      attendance_bonus: 900,
      target_bonus: 0,
      festival_bonus: 8000,
      verification_status: 'verified',
    },
    allowances: {
      snack_bill_amount: 40,
      snack_bill_provenance: 'user_entered',
      snack_trigger_condition: '',
      night_bill_amount: 100,
      night_bill_provenance: 'user_entered',
      night_trigger_condition: '',
    },
  };

  const vNext: WorkplaceSettingsVersion = {
    ...createBlankWorkplaceSettingsVersion({
      id: 'wps-z-next',
      effectiveFrom: '2027-01-01',
      weeklyOffDay: 5,
    }),
    user_id: 'user-a',
    effective_to: null,
    compensation: {
      ...createBlankWorkplaceSettingsVersion({
        id: 'wps-z-next',
        effectiveFrom: '2027-01-01',
        weeklyOffDay: 5,
      }).compensation,
      wage_basis: 'contractual',
      base_salary: 18000,
      basic_component: 12000,
      da_component: 1000,
      custom_ot_rate: 120,
      attendance_bonus: 1500,
      target_bonus: 500,
      festival_bonus: 10000,
      verification_status: 'verified',
    },
    allowances: {
      snack_bill_amount: 50,
      snack_bill_provenance: 'user_entered',
      snack_trigger_condition: '',
      night_bill_amount: 150,
      night_bill_provenance: 'user_entered',
      night_trigger_condition: '',
    },
  };

  const makeFullMonthAtt = (ym: string, days: number): AttendanceRecord[] =>
    Array.from({ length: days }, (_, idx) => ({
      id: `att-${ym}-${idx + 1}`,
      user_id: 'user-a',
      date: `${ym}-${String(idx + 1).padStart(2, '0')}`,
      status: idx === 15 ? 'holiday_duty' : 'present',
      note: '',
      is_holiday_adjustment: false,
    }));

  const recon = reconcileAppDataForSettlement({
    userId: 'user-a',
    joinDate: '2026-01-01',
    separationDate: '2027-01-31',
    profile: baseProfile,
    grade: { ...grade1, basic_wage: 9000 },
    attendance: [...makeFullMonthAtt('2026-12', 26), ...makeFullMonthAtt('2027-01', 26)],
    overtime: [],
    leaves: [],
    leaveRules: [],
    paySlips: [],
    workplaceSettingsVersions: [vOld, vNext],
  });

  const dec = recon.unpaid.unpaidMonths.find((m) => m.monthYear === '2026-12');
  const jan = recon.unpaid.unpaidMonths.find((m) => m.monthYear === '2027-01');
  assert.ok(dec);
  assert.ok(jan);

  // December uses old rule (basic 9000, DA 0, att bonus 900, target bonus 0)
  assert.equal(dec.attendanceBonus, 900);
  assert.equal(dec.targetBonusConfigured, 0);
  // Extra 1x daily wage on top of monthly base: 9000 / 30 = 300
  assert.equal(dec.holidayDutyBonus, 300);

  // January uses new rule effective 2027-01-01 (basic 12000, DA 1000, att bonus 1500, target bonus 500)
  assert.equal(jan.attendanceBonus, 1500);
  assert.equal(jan.targetBonusConfigured, 500);
  // Extra 1x daily wage on top of monthly base: (12000 + 1000) / 30 = 433.33
  assert.equal(jan.holidayDutyBonus, 433.33);
  assert.ok(jan.holidayDutyBonus > dec.holidayDutyBonus);

  // Mid-month separation guard: a rule starting on 2027-01-20 must NOT affect a worker leaving on 2027-01-15
  const vPostSep: WorkplaceSettingsVersion = {
    ...vNext,
    id: 'wps-z-post-sep',
    effective_from: '2027-01-20',
    effective_to: null,
    compensation: {
      ...vNext.compensation,
      base_salary: 25000,
      basic_component: 18000,
      da_component: 2000,
      attendance_bonus: 3000,
      target_bonus: 1500,
    },
  };
  const vNextClosed: WorkplaceSettingsVersion = {
    ...vNext,
    effective_to: '2027-01-19',
  };
  const midSepRecon = reconcileAppDataForSettlement({
    userId: 'user-a',
    joinDate: '2026-01-01',
    separationDate: '2027-01-15',
    profile: baseProfile,
    grade: { ...grade1, basic_wage: 9000 },
    attendance: makeFullMonthAtt('2027-01', 15),
    overtime: [],
    leaves: [],
    leaveRules: [],
    paySlips: [],
    workplaceSettingsVersions: [vOld, vNextClosed, vPostSep],
  });
  const janMid = midSepRecon.unpaid.unpaidMonths.find((m) => m.monthYear === '2027-01');
  assert.ok(janMid);
  assert.equal(janMid.targetBonusConfigured, 500);
});

// ============================================================================
// TEST AA: Repeated unlocked-month rate updates (60 -> 70 -> 80) and
//          accurate blockedExistingEndDate reporting
// ============================================================================
test('Test AA: repeated unlocked current-month edits (60 -> 70 -> 80) always apply latest value and report blockedExistingEndDate honestly', () => {
  const p60 = makeProfile({ custom_ot_rate: 60, base_salary: 15000, snack_bill_rate: 40, night_bill_rate: 100 });
  const p70 = makeProfile({ custom_ot_rate: 70, base_salary: 15000, snack_bill_rate: 40, night_bill_rate: 100 });
  const p80 = makeProfile({ custom_ot_rate: 80, base_salary: 15000, snack_bill_rate: 40, night_bill_rate: 100 });

  const vInit: WorkplaceSettingsVersion = {
    ...createBlankWorkplaceSettingsVersion({
      id: 'wps-aa-init',
      effectiveFrom: '2026-10-01',
      weeklyOffDay: 5,
    }),
    user_id: 'user-a',
    effective_to: null,
    compensation: {
      ...createBlankWorkplaceSettingsVersion({ id: 'wps-aa-init', effectiveFrom: '2026-10-01', weeklyOffDay: 5 }).compensation,
      wage_basis: 'contractual',
      base_salary: 15000,
      custom_ot_rate: 60,
      attendance_bonus: 900,
    },
    allowances: {
      snack_bill_amount: 40,
      snack_bill_provenance: 'user_entered',
      snack_trigger_condition: '',
      night_bill_amount: 100,
      night_bill_provenance: 'user_entered',
      night_trigger_condition: '',
    },
  };

  const novLocked: PaySlip = {
    id: 'ps-aa-nov',
    user_id: 'user-a',
    month_year: '2026-11',
    basic_salary: 15000,
    ot_hours: 4,
    ot_amount: 240,
    allowances: 0,
    festival_bonus: 0,
    attendance_bonus: 900,
    deductions: 0,
    net_salary: 16140,
    locked: true,
  };

  const otDec60 = makeSnapshotOt({ id: 'ot-aa-dec', date: '2026-12-05', hours: 2, rate: 60, versionId: 'wps-aa-init' });

  // Edit 1: 60 -> 70 on 2026-12-01 (even while 2026-11 is locked!)
  const r1 = createCompensationVersionFromProfileChange({
    existing: [vInit],
    prevProfile: p60,
    nextProfile: p70,
    effectiveFrom: '2026-12-01',
    userId: 'user-a',
    overtimeRecords: [otDec60],
    paySlips: [novLocked],
    allowOverrideUnlockedMonth: '2026-12',
  });
  assert.equal(r1.changed, true);
  assert.equal(r1.createdVersion?.compensation.custom_ot_rate, 70);
  assert.equal(r1.versions.find((v) => v.id === 'wps-aa-init')?.effective_to, '2026-11-30');

  const rec1 = recalculateUnlockedMonthOvertimeSnapshots({
    overtimeRecords: [otDec60],
    monthYear: '2026-12',
    userId: 'user-a',
    hourlyOtRate: 70,
    snackRate: 40,
    nightRate: 100,
    compensationVersionId: r1.createdVersion!.id,
    paySlips: [novLocked],
  });
  assert.equal(rec1.changedRecords[0].applied_hourly_ot_rate, 70);

  // Edit 2: 70 -> 80 on 2026-12-01 (same month again, now referencing r1.createdVersion.id)
  const r2 = createCompensationVersionFromProfileChange({
    existing: r1.versions,
    prevProfile: p70,
    nextProfile: p80,
    effectiveFrom: '2026-12-01',
    userId: 'user-a',
    overtimeRecords: rec1.updatedOvertime,
    paySlips: [novLocked],
    allowOverrideUnlockedMonth: '2026-12',
  });
  assert.equal(r2.changed, true);
  assert.equal(r2.protectedSameDayBlocked, undefined);
  assert.equal(r2.createdVersion?.compensation.custom_ot_rate, 80);

  // Earlier protected version with an ALREADY-SET effective_to ('2026-12-27') surfaces blockedExistingEndDate
  const vPriorClosed: WorkplaceSettingsVersion = {
    ...vInit,
    effective_to: '2026-12-27',
  };
  const blockedRes = createCompensationVersionFromProfileChange({
    existing: [vPriorClosed],
    prevProfile: p60,
    nextProfile: p70,
    effectiveFrom: '2026-12-01',
    userId: 'user-a',
    overtimeRecords: [otDec60],
    paySlips: [novLocked],
    allowOverrideUnlockedMonth: '2026-12',
  });
  assert.equal(blockedRes.effectiveDateOverlapBlocked, true);
  assert.equal(blockedRes.blockedExistingEndDate, '2026-12-27');
});

// ============================================================================
// TEST AB: Repeated edits on Next Month preserve ALL untouched saved fields
//          (e.g., Dec snack 40/OT 100 -> Jan snack 50/OT 110 -> Jan OT 120 keeps snack 50)
// ============================================================================
test('Test AB: resolveJobEditCompensationDefaults preserves untouched scheduled fields across repeated future edits', () => {
  const decProfile = makeProfile({
    base_salary: 15000,
    custom_ot_rate: 100,
    dearness_allowance: 200,
    snack_bill_rate: 40,
    night_bill_rate: 100,
    attendance_bonus: 900,
    target_bonus: 300,
    festival_bonus: 0,
  });

  // 1st edit: schedule 2027-01-01 with snack 50, OT 110, night 150, attendance_bonus 1200, base_salary 17000
  const janProfile1 = makeProfile({
    base_salary: 17000,
    custom_ot_rate: 110,
    dearness_allowance: 400,
    snack_bill_rate: 50,
    night_bill_rate: 150,
    attendance_bonus: 1200,
    target_bonus: 500,
    festival_bonus: 0,
  });
  const firstSave = createCompensationVersionFromProfileChange({
    existing: [],
    prevProfile: decProfile,
    nextProfile: janProfile1,
    effectiveFrom: '2027-01-01',
    userId: 'user-a',
  });
  assert.equal(firstSave.changed, true);

  // Reopen modal targeting 2027-01-01 (today is 2026-12-29)
  const janDefaults = resolveJobEditCompensationDefaults({
    versions: firstSave.versions,
    targetDate: '2027-01-01',
    todayIso: '2026-12-29',
    userId: 'user-a',
    profile: decProfile,
  });
  assert.equal(janDefaults.isFromFutureScheduledVersion, true);
  assert.equal(janDefaults.sourceEffectiveFrom, '2027-01-01');
  assert.equal(janDefaults.snack_bill_rate, 50);
  assert.equal(janDefaults.custom_ot_rate, 110);
  assert.equal(janDefaults.night_bill_rate, 150);
  assert.equal(janDefaults.attendance_bonus, 1200);
  assert.equal(janDefaults.target_bonus, 500);
  assert.equal(janDefaults.dearness_allowance, 400);
  assert.equal(janDefaults.base_salary, 17000);

  // 2nd edit: user ONLY changes OT 110 -> 120 without touching snack, night, salary, bonuses
  const draftOnlyOt120 = {
    wage_schedule_id: janDefaults.wage_schedule_id,
    employment_category: janDefaults.employment_category,
    grade_id: janDefaults.grade_id,
    base_salary: janDefaults.base_salary,
    contract_basic_wage: janDefaults.contract_basic_wage,
    custom_ot_rate: 120,
    dearness_allowance: janDefaults.dearness_allowance,
    snack_bill_rate: janDefaults.snack_bill_rate,
    night_bill_rate: janDefaults.night_bill_rate,
    attendance_bonus: janDefaults.attendance_bonus,
    target_bonus: janDefaults.target_bonus,
    festival_bonus: janDefaults.festival_bonus,
  };
  assert.equal(hasJobEditCompChanged(janDefaults, draftOnlyOt120), true);

  const janProfile2 = makeProfile({
    base_salary: draftOnlyOt120.base_salary,
    custom_ot_rate: draftOnlyOt120.custom_ot_rate,
    dearness_allowance: draftOnlyOt120.dearness_allowance,
    snack_bill_rate: draftOnlyOt120.snack_bill_rate,
    night_bill_rate: draftOnlyOt120.night_bill_rate,
    attendance_bonus: draftOnlyOt120.attendance_bonus,
    target_bonus: draftOnlyOt120.target_bonus,
    festival_bonus: draftOnlyOt120.festival_bonus,
  });
  const secondSave = createCompensationVersionFromProfileChange({
    existing: firstSave.versions,
    prevProfile: decProfile,
    nextProfile: janProfile2,
    effectiveFrom: '2027-01-01',
    userId: 'user-a',
  });
  const janVersion = secondSave.versions.find((v) => v.effective_from === '2027-01-01');
  assert.ok(janVersion);
  assert.equal(janVersion.compensation.custom_ot_rate, 120);
  assert.equal(janVersion.allowances.snack_bill_amount, 50); // NOT reverted to 40!
  assert.equal(janVersion.allowances.night_bill_amount, 150);
  assert.equal(janVersion.compensation.attendance_bonus, 1200);
  assert.equal(janVersion.compensation.base_salary, 17000);

  // Switching scope back to Current Month (2026-12-01) shows Dec's real active values
  const decDefaults = resolveJobEditCompensationDefaults({
    versions: secondSave.versions,
    targetDate: '2026-12-01',
    todayIso: '2026-12-29',
    userId: 'user-a',
    profile: decProfile,
  });
  assert.equal(decDefaults.isFromFutureScheduledVersion, false);
  assert.equal(decDefaults.snack_bill_rate, 40);
  assert.equal(decDefaults.custom_ot_rate, 100);
  assert.equal(decDefaults.night_bill_rate, 100);
  assert.equal(decDefaults.attendance_bonus, 900);
});

// ============================================================================
// TEST AC: Reverting a scheduled future rule back to active Dec values IS
//          detected, while editing only non-comp fields reports no comp change
// ============================================================================
test('Test AC: reverting future-scheduled rates back to active values is detected and no-op comp edits stay false', () => {
  const decProfile = makeProfile({
    base_salary: 15000,
    custom_ot_rate: 100,
    snack_bill_rate: 40,
    night_bill_rate: 100,
    attendance_bonus: 900,
  });
  const janProfile = makeProfile({
    base_salary: 15000,
    custom_ot_rate: 110,
    snack_bill_rate: 50,
    night_bill_rate: 100,
    attendance_bonus: 900,
  });
  const saved = createCompensationVersionFromProfileChange({
    existing: [],
    prevProfile: decProfile,
    nextProfile: janProfile,
    effectiveFrom: '2027-01-01',
    userId: 'user-a',
  });

  const janDefaults = resolveJobEditCompensationDefaults({
    versions: saved.versions,
    targetDate: '2027-01-01',
    todayIso: '2026-12-29',
    userId: 'user-a',
    profile: decProfile,
  });

  // No comp edit (e.g. user only changed worker_id or branch) -> false!
  assert.equal(
    hasJobEditCompChanged(janDefaults, {
      wage_schedule_id: janDefaults.wage_schedule_id,
      employment_category: janDefaults.employment_category,
      grade_id: janDefaults.grade_id,
      base_salary: janDefaults.base_salary,
      contract_basic_wage: janDefaults.contract_basic_wage,
      custom_ot_rate: janDefaults.custom_ot_rate,
      dearness_allowance: janDefaults.dearness_allowance,
      snack_bill_rate: janDefaults.snack_bill_rate,
      night_bill_rate: janDefaults.night_bill_rate,
      attendance_bonus: janDefaults.attendance_bonus,
      target_bonus: janDefaults.target_bonus,
      festival_bonus: janDefaults.festival_bonus,
    }),
    false
  );

  // Reverting Jan back to Dec values (snack 40, OT 100) -> detected as changed!
  assert.equal(
    hasCompensationDiffAgainstTargetDate({
      versions: saved.versions,
      effectiveFrom: '2027-01-01',
      todayIso: '2026-12-29',
      userId: 'user-a',
      nextProfile: decProfile,
    }),
    true
  );
});

// ============================================================================
// TEST AD & AE: Explicit zeros/nulls preserved & foreign user versions ignored
// ============================================================================
test('Test AD & AE: explicit 0/null saved on future version are preserved and foreign user versions are ignored', () => {
  const decProfile = makeProfile({
    custom_ot_rate: 100,
    snack_bill_rate: 40,
    night_bill_rate: 100,
    attendance_bonus: 900,
  });
  const zeroFutureProfile = makeProfile({
    custom_ot_rate: null,
    snack_bill_rate: 0,
    night_bill_rate: 0,
    attendance_bonus: 0,
  });
  const saved = createCompensationVersionFromProfileChange({
    existing: [],
    prevProfile: decProfile,
    nextProfile: zeroFutureProfile,
    effectiveFrom: '2027-01-01',
    userId: 'user-a',
  });

  const defaultsA = resolveJobEditCompensationDefaults({
    versions: saved.versions,
    targetDate: '2027-01-01',
    todayIso: '2026-12-29',
    userId: 'user-a',
    profile: decProfile,
  });
  assert.equal(defaultsA.snack_bill_rate, 0);
  assert.equal(defaultsA.night_bill_rate, 0);
  assert.equal(defaultsA.attendance_bonus, 0);
  assert.equal(defaultsA.custom_ot_rate, null);

  // Foreign user ('user-b') must NOT inherit user-a's scheduled version
  const defaultsB = resolveJobEditCompensationDefaults({
    versions: saved.versions,
    targetDate: '2027-01-01',
    todayIso: '2026-12-29',
    userId: 'user-b',
    profile: decProfile,
  });
  assert.equal(defaultsB.hasTargetVersion, false);
  assert.equal(defaultsB.snack_bill_rate, 40);
  assert.equal(defaultsB.custom_ot_rate, 100);
});

// ============================================================================
// TEST AF: Current-value inputs + mergeDirtyCompFieldsOntoTarget + repeated
//          unlocked next-month overrides + exact blocking metadata
// ============================================================================
test('Test AF: mergeDirtyCompFieldsOntoTarget keeps untouched scheduled next-month fields and unlocked next-month allows repeated updates', () => {
  const decProfile = makeProfile({
    base_salary: 15000,
    custom_ot_rate: 100,
    snack_bill_rate: 40,
    night_bill_rate: 100,
    attendance_bonus: 900,
  });
  const jan1 = makeProfile({
    base_salary: 17000,
    custom_ot_rate: 110,
    snack_bill_rate: 50,
    night_bill_rate: 150,
    attendance_bonus: 1200,
  });
  const saved1 = createCompensationVersionFromProfileChange({
    existing: [],
    prevProfile: decProfile,
    nextProfile: jan1,
    effectiveFrom: '2027-01-01',
    userId: 'user-a',
  });
  const janDefaults = resolveJobEditCompensationDefaults({
    versions: saved1.versions,
    targetDate: '2027-01-01',
    todayIso: '2026-12-29',
    userId: 'user-a',
    profile: decProfile,
  });

  // Form inputs display CURRENT Dec values (40, 100, 100, 15000); user only edits OT -> 120
  const merged = mergeDirtyCompFieldsOntoTarget({
    targetBaseline: janDefaults,
    draft: {
      wage_schedule_id: decProfile.wage_schedule_id ?? 'rmg_2023',
      employment_category: decProfile.employment_category ?? 'worker',
      grade_id: decProfile.grade_id ?? null,
      base_salary: 15000,
      contract_basic_wage: null,
      custom_ot_rate: 120,
      dearness_allowance: 0,
      snack_bill_rate: 40,
      night_bill_rate: 100,
      attendance_bonus: 900,
      target_bonus: 0,
      festival_bonus: 0,
    },
    dirtyFields: new Set(['custom_ot_rate']),
  });
  assert.equal(merged.custom_ot_rate, 120);
  assert.equal(merged.snack_bill_rate, 50);
  assert.equal(merged.night_bill_rate, 150);
  assert.equal(merged.base_salary, 17000);
  assert.equal(merged.attendance_bonus, 1200);
  assert.equal(hasJobEditCompChanged(janDefaults, merged), true);

  // Explicit revert: user types current Dec OT (100) into input box -> detected & preserved
  const mergedRevert = mergeDirtyCompFieldsOntoTarget({
    targetBaseline: janDefaults,
    draft: {
      ...merged,
      custom_ot_rate: 100,
    },
    dirtyFields: new Set(['custom_ot_rate']),
  });
  assert.equal(mergedRevert.custom_ot_rate, 100);
  assert.equal(mergedRevert.snack_bill_rate, 50);
  assert.equal(hasJobEditCompChanged(janDefaults, mergedRevert), true);

  // Repeated update to 2027-01-01 even when an UNLOCKED test OT entry exists in 2027-01-05
  const janVerId = saved1.createdVersion!.id;
  const janOt = makeSnapshotOt({
    id: 'ot-jan-test',
    date: '2027-01-05',
    hours: 2,
    rate: 110,
    versionId: janVerId,
  });
  const saved2 = createCompensationVersionFromProfileChange({
    existing: saved1.versions,
    prevProfile: decProfile,
    nextProfile: makeProfile({ ...jan1, custom_ot_rate: 120 }),
    effectiveFrom: '2027-01-01',
    userId: 'user-a',
    overtimeRecords: [janOt],
    paySlips: [],
    allowOverrideUnlockedMonth: '2027-01',
  });
  assert.equal(saved2.protectedSameDayBlocked, undefined);
  assert.equal(saved2.createdVersion?.compensation.custom_ot_rate, 120);

  // If blocked by a DIFFERENT month OT ref, exact referenced date is surfaced
  const rogueDecOt = makeSnapshotOt({
    id: 'ot-dec-rogue',
    date: '2026-12-28',
    hours: 2,
    rate: 110,
    versionId: janVerId,
  });
  const blocked = createCompensationVersionFromProfileChange({
    existing: saved1.versions,
    prevProfile: decProfile,
    nextProfile: makeProfile({ ...jan1, custom_ot_rate: 130 }),
    effectiveFrom: '2027-01-01',
    userId: 'user-a',
    overtimeRecords: [rogueDecOt],
    paySlips: [],
    allowOverrideUnlockedMonth: '2027-01',
  });
  assert.equal(blocked.protectedSameDayBlocked, true);
  assert.deepEqual(blocked.blockedReferencedDates, ['2026-12-28']);
});

// ============================================================================
// TEST AG: Wage schedule & grade defaults apply automatically everywhere,
//          while manual overrides and unverified employee contracts stay safe
// ============================================================================
test('Test AG: schedule/grade defaults sync automatically when not overridden and preserve custom overrides', () => {
  const g4_2023 = OFFICIAL_2023_GRADES.find((g) => g.id === 'grade-4')!;
  const g2_2023 = OFFICIAL_2023_GRADES.find((g) => g.id === 'grade-2')!;
  const g4_2026 = RMG_2026_DRAFT_GAZETTE_GRADES.find((g) => g.id === 'grade-4')!;

  // 1) Switching worker wage schedule rmg-2023 -> rmg-2026 updates gross & statutory OT defaults
  const switchTo2026 = planScheduleSwitch({
    nextScheduleRaw: 'rmg-2026',
    employmentCategory: 'worker',
    currentGradeId: 'grade-4',
    baseSalary: String(calculateGrossFromGrade(g4_2023)),
    otRate: '',
    otManuallyEdited: false,
    compensationManuallyEdited: false,
    preserveExistingCompensation: false,
  });
  assert.equal(switchTo2026.compensationPreserved, false);
  assert.equal(switchTo2026.nextScheduleId, 'rmg-2026');
  assert.equal(switchTo2026.nextGradeId, 'grade-4');
  assert.equal(switchTo2026.nextBaseSalary, String(calculateGrossFromGrade(g4_2026)));
  assert.equal(switchTo2026.nextOtRate, String(calculateHourlyOtRate(g4_2026.basic_wage)));

  // 2) With custom_ot_rate: null, switching schedule/grade + adding DA computes exact statutory OT
  const dec2023Profile = makeProfile({
    wage_schedule_id: 'rmg-2023',
    grade_id: 'grade-4',
    base_salary: calculateGrossFromGrade(g4_2023),
    custom_ot_rate: null,
    dearness_allowance: 0,
    festival_bonus: g4_2023.basic_wage,
  });
  const jan2026Profile = makeProfile({
    wage_schedule_id: 'rmg-2026',
    grade_id: 'grade-4',
    base_salary: calculateGrossFromGrade(g4_2026),
    custom_ot_rate: null,
    dearness_allowance: 500,
    festival_bonus: g4_2026.basic_wage,
  });
  const schedRes = createCompensationVersionFromProfileChange({
    existing: [],
    prevProfile: dec2023Profile,
    nextProfile: jan2026Profile,
    prevGrade: g4_2023,
    nextGrade: g4_2026,
    effectiveFrom: '2027-01-01',
    userId: 'user-a',
  });
  assert.ok(schedRes.createdVersion);
  const janComp = resolveCompensationForDate({
    versions: schedRes.versions,
    referenceDate: '2027-01-10',
    userId: 'user-a',
    profileFallback: dec2023Profile,
    gradeFallback: g4_2023,
  });
  assert.equal(janComp.baseSalary, calculateGrossFromGrade(g4_2026));
  assert.equal(janComp.customOtRate, null);
  assert.equal(janComp.hourlyOtRate, calculateHourlyOtRate(g4_2026.basic_wage, null, 500));

  // 3) Changing grade (Grade 4 -> Grade 2) updates gross & statutory OT when custom_ot_rate is null
  const g2Profile = makeProfile({
    wage_schedule_id: 'rmg-2023',
    grade_id: 'grade-2',
    base_salary: calculateGrossFromGrade(g2_2023),
    custom_ot_rate: null,
    dearness_allowance: 0,
    festival_bonus: g2_2023.basic_wage,
  });
  const g2Res = createCompensationVersionFromProfileChange({
    existing: [],
    prevProfile: dec2023Profile,
    nextProfile: g2Profile,
    prevGrade: g4_2023,
    nextGrade: g2_2023,
    effectiveFrom: '2026-12-01',
    userId: 'user-a',
  });
  const g2Comp = resolveCompensationForDate({
    versions: g2Res.versions,
    referenceDate: '2026-12-10',
    userId: 'user-a',
    profileFallback: g2Profile,
    gradeFallback: g2_2023,
  });
  assert.equal(g2Comp.baseSalary, calculateGrossFromGrade(g2_2023));
  assert.equal(g2Comp.hourlyOtRate, calculateHourlyOtRate(g2_2023.basic_wage, null, 0));

  // 4) Manual user overrides (custom salary & custom OT) win over schedule defaults
  const customOverride = makeProfile({
    wage_schedule_id: 'rmg-2026',
    grade_id: 'grade-4',
    base_salary: 19500,
    custom_ot_rate: 110,
    dearness_allowance: 500,
    festival_bonus: g4_2026.basic_wage,
  });
  const overrideRes = createCompensationVersionFromProfileChange({
    existing: schedRes.versions,
    prevProfile: dec2023Profile,
    nextProfile: customOverride,
    prevGrade: g4_2023,
    nextGrade: g4_2026,
    effectiveFrom: '2027-01-01',
    userId: 'user-a',
    allowOverrideUnlockedMonth: '2027-01',
  });
  const overrideComp = resolveCompensationForDate({
    versions: overrideRes.versions,
    referenceDate: '2027-01-15',
    userId: 'user-a',
    profileFallback: dec2023Profile,
    gradeFallback: g4_2023,
  });
  assert.equal(overrideComp.baseSalary, 19500);
  assert.equal(overrideComp.customOtRate, 110);
  assert.equal(overrideComp.hourlyOtRate, 110);

  // 5) Unverified 2026 employee schedule still preserves contractual pay untouched
  const empSwitch = planScheduleSwitch({
    nextScheduleRaw: 'rmg-2026',
    employmentCategory: 'employee',
    currentGradeId: 'staff-grade-2',
    baseSalary: '28000',
    contractBasicWage: '16000',
    otRate: '130',
    otManuallyEdited: false,
    compensationManuallyEdited: false,
    preserveExistingCompensation: false,
  });
  assert.equal(empSwitch.compensationPreserved, true);
  assert.equal(empSwitch.nextBaseSalary, '28000');
  assert.equal(empSwitch.nextOtRate, '130');

  // 6) Canonical default wage_schedule_id fallback is 'rmg-2023' (hyphen, never 'rmg_2023')
  const noScheduleDefaults = resolveJobEditCompensationDefaults({
    versions: [],
    targetDate: '2026-12-01',
    todayIso: '2026-12-29',
    userId: 'user-a',
    profile: { ...dec2023Profile, wage_schedule_id: undefined },
  });
  assert.equal(noScheduleDefaults.wage_schedule_id, 'rmg-2023');
});

// ============================================================================
// TEST AH: Legacy PaySlip rows with locked === undefined are consistently
//          treated as locked (locked !== false) across override and OT recalc
// ============================================================================
test('Test AH: legacy PaySlips without explicit locked field block override and OT recalculation while locked: false stays unlocked', () => {
  const janBase = makeProfile({ base_salary: 18000, custom_ot_rate: 110 });
  const decBase = makeProfile({ base_salary: 16000, custom_ot_rate: 100 });
  const initial = createCompensationVersionFromProfileChange({
    existing: [],
    prevProfile: decBase,
    nextProfile: janBase,
    effectiveFrom: '2027-01-01',
    userId: 'user-a',
  });
  const janVersion = initial.versions.find((v) => v.effective_from === '2027-01-01')!;
  const janOt = makeSnapshotOt({
    id: 'ot-jan-legacy',
    date: '2027-01-05',
    hours: 2,
    rate: 110,
    versionId: janVersion.id,
  });

  // Legacy slip missing `locked` property (undefined) must be treated as LOCKED
  const legacyLockedSlip: PaySlip = {
    id: 'ps-jan-legacy',
    user_id: 'user-a',
    month_year: '2027-01',
    basic_salary: 18000,
    ot_hours: 2,
    ot_amount: 220,
    allowances: 0,
    festival_bonus: 0,
    attendance_bonus: 0,
    deductions: 0,
    net_salary: 18220,
  };

  const blockedOverride = createCompensationVersionFromProfileChange({
    existing: initial.versions,
    prevProfile: janBase,
    nextProfile: makeProfile({ base_salary: 19000, custom_ot_rate: 120 }),
    effectiveFrom: '2027-01-01',
    userId: 'user-a',
    overtimeRecords: [janOt],
    paySlips: [legacyLockedSlip],
    allowOverrideUnlockedMonth: '2027-01',
  });
  assert.equal(blockedOverride.protectedSameDayBlocked, true);
  assert.deepEqual(blockedOverride.blockedLockedPaySlipMonths, ['2027-01']);

  const blockedRecalc = recalculateUnlockedMonthOvertimeSnapshots({
    overtimeRecords: [janOt],
    monthYear: '2027-01',
    userId: 'user-a',
    hourlyOtRate: 120,
    snackRate: 40,
    nightRate: 100,
    compensationVersionId: janVersion.id,
    paySlips: [legacyLockedSlip],
  });
  assert.equal(blockedRecalc.blockedByLockedPaySlip, true);
  assert.equal(blockedRecalc.changedRecords.length, 0);

  // Explicitly unlocked slip (locked: false) must remain editable & recalculable
  const unlockedSlip: PaySlip = { ...legacyLockedSlip, locked: false };
  const allowedOverride = createCompensationVersionFromProfileChange({
    existing: initial.versions,
    prevProfile: janBase,
    nextProfile: makeProfile({ base_salary: 19000, custom_ot_rate: 120 }),
    effectiveFrom: '2027-01-01',
    userId: 'user-a',
    overtimeRecords: [janOt],
    paySlips: [unlockedSlip],
    allowOverrideUnlockedMonth: '2027-01',
  });
  assert.equal(allowedOverride.protectedSameDayBlocked, undefined);
  assert.equal(allowedOverride.createdVersion?.compensation.custom_ot_rate, 120);

  const allowedRecalc = recalculateUnlockedMonthOvertimeSnapshots({
    overtimeRecords: [janOt],
    monthYear: '2027-01',
    userId: 'user-a',
    hourlyOtRate: 120,
    snackRate: 40,
    nightRate: 100,
    compensationVersionId: janVersion.id,
    paySlips: [unlockedSlip],
  });
  assert.equal(allowedRecalc.blockedByLockedPaySlip, false);
  assert.equal(allowedRecalc.changedRecords.length, 1);
  assert.equal(allowedRecalc.changedRecords[0].applied_hourly_ot_rate, 120);
});
