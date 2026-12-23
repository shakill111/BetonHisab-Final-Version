import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  OFFICIAL_2023_GRADES,
  RMG_2026_DRAFT_GAZETTE_GRADES,
  RMG_2026_GRADES,
} from '../data/rmgReference';
import type { AttendanceRecord, OvertimeRecord, PaySlip, WorkerProfile } from '../types/rmg';
import { calculateLifetimeOtSummary, resolveOvertimeEntryBreakdown, roundCurrency } from './calculations';
import {
  normalizeOvertimeRecord,
  normalizePaySlipRecord,
  toFiniteNumberOrNull,
} from './salaryCore';
import { calculateMonthSalary } from './salaryEngine';
import { reconcileAppDataForSettlement } from './finalSettlementEngine';
import { mergeHydratedProfile } from './profileHydrationHelpers';

const draft2026Grade1 = RMG_2026_DRAFT_GAZETTE_GRADES[0]; // 117.12/hr
const official2023Grade1 = OFFICIAL_2023_GRADES[0]; // 80.67/hr
const official2023Grade4 = OFFICIAL_2023_GRADES[3]; // 64.42/hr

function makeWorkerProfile(overrides: Partial<WorkerProfile> = {}): WorkerProfile {
  return {
    id: 'u-legacy-check',
    full_name: 'Legacy Check Worker',
    company_id: 'comp-1',
    branch: 'Unit 1',
    worker_id: 'W-001',
    join_date: '2024-01-01',
    wage_schedule_id: 'rmg-2023',
    grade_id: official2023Grade1.id,
    base_salary: 15035,
    custom_ot_rate: null,
    attendance_bonus: 500,
    target_bonus: 0,
    festival_bonus: 8390,
    snack_bill_rate: 40,
    night_bill_rate: 100,
    ...overrides,
  };
}

test('Legacy Parity (1): OT saved under legacy RMG_2026_GRADES (114.42/hr) splits snack & night accurately without altering total', () => {
  const legacyRate = RMG_2026_GRADES[0].default_ot_rate; // 114.42
  assert.equal(legacyRate, 114.42);
  const stored = roundCurrency(3 * legacyRate + 40 + 100); // 483.26

  const entry: OvertimeRecord = {
    id: 'o-legacy-2026',
    user_id: 'u-legacy-check',
    date: '2026-12-05',
    hours: 3,
    snack_bill: true,
    night_bill: true,
    calculated_amount: stored,
  };

  const res = resolveOvertimeEntryBreakdown({
    entry,
    hourlyOtRate: draft2026Grade1.default_ot_rate, // 117.12 current draft gazette rate
    snackRate: 40,
    nightRate: 100,
    mode: 'auto',
    hasGrade: true,
  });

  assert.equal(res.storedAmountProvenance, 'ot_plus_both_allowances');
  assert.equal(res.snackAllowance, 40);
  assert.equal(res.nightAllowance, 100);
  assert.equal(res.pureOtPay, roundCurrency(3 * legacyRate));
  assert.equal(res.finalRecognizedOtAmount, stored);
  assert.equal(res.isUncertain, false);
  assert.ok(res.warnings.includes('stored_amount_rate_mismatch'));
});

test('Legacy Parity (2): OT saved under old Migration 002 rmg-2023 rates (78.85, 74.52, 69.71) recovers allowance split cleanly', () => {
  const cases = [
    { oldRate: 78.85, hours: 2, snack: true, night: false, expectedProv: 'ot_plus_snack' as const },
    { oldRate: 74.52, hours: 4, snack: false, night: true, expectedProv: 'ot_plus_night' as const },
    { oldRate: 69.71, hours: 5, snack: true, night: true, expectedProv: 'ot_plus_both_allowances' as const },
    { oldRate: 78.85, hours: 2, snack: false, night: false, expectedProv: 'pure_ot_only' as const },
  ];

  for (const c of cases) {
    const stored = roundCurrency(c.hours * c.oldRate + (c.snack ? 40 : 0) + (c.night ? 100 : 0));
    const res = resolveOvertimeEntryBreakdown({
      entry: {
        hours: c.hours,
        snack_bill: c.snack,
        night_bill: c.night,
        calculated_amount: stored,
      },
      hourlyOtRate: official2023Grade1.default_ot_rate, // 80.67
      snackRate: 40,
      nightRate: 100,
      mode: 'auto',
      hasGrade: true,
    });
    assert.equal(res.storedAmountProvenance, c.expectedProv);
    assert.equal(res.snackAllowance, c.snack ? 40 : 0);
    assert.equal(res.nightAllowance, c.night ? 100 : 0);
    assert.equal(res.finalRecognizedOtAmount, stored);
    assert.equal(res.isUncertain, false);
    assert.ok(res.warnings.includes('stored_amount_rate_mismatch'));
  }
});

test('Legacy Parity (3): Arbitrary unknown amounts and hasGrade=false stay unknown_legacy', () => {
  const unknowns = [
    { hours: 2, snack: true, night: true, stored: 180, hasGrade: true },
    { hours: 2, snack: true, night: false, stored: 195.5, hasGrade: true },
    { hours: 2, snack: true, night: true, stored: 199.99, hasGrade: true },
    { hours: 2, snack: false, night: false, stored: 150, hasGrade: true },
    { hours: 2, snack: true, night: true, stored: 555, hasGrade: true },
    { hours: 2, snack: false, night: false, stored: 250, hasGrade: true },
    { hours: 2, snack: true, night: false, stored: 216.54, hasGrade: false },
  ];

  for (const u of unknowns) {
    const res = resolveOvertimeEntryBreakdown({
      entry: {
        hours: u.hours,
        snack_bill: u.snack,
        night_bill: u.night,
        calculated_amount: u.stored,
      },
      hourlyOtRate: 88.27,
      snackRate: 40,
      nightRate: 100,
      mode: 'auto',
      hasGrade: u.hasGrade,
    });
    assert.equal(res.storedAmountProvenance, 'unknown_legacy');
    assert.equal(res.snackAllowance, 0);
    assert.equal(res.nightAllowance, 0);
    assert.equal(res.finalRecognizedOtAmount, u.stored);
    assert.equal(res.isUncertain, true);
  }
});

test('Legacy Parity (4): PostgreSQL numeric strings on OT, PaySlip, and profile do not drop to defaults or concatenate', () => {
  assert.equal(toFiniteNumberOrNull(''), null);
  assert.equal(toFiniteNumberOrNull('   '), null);
  assert.equal(toFiniteNumberOrNull(null), null);
  assert.equal(toFiniteNumberOrNull(undefined), null);
  assert.equal(toFiniteNumberOrNull('125.50'), 125.5);

  const rawOt = {
    id: 'o-str',
    user_id: 'u-legacy-check',
    date: '2026-12-02',
    hours: '3.5',
    snack_bill: true,
    night_bill: true,
    calculated_amount: '442.35',
    overtime_break_duration: '30',
  } as unknown as OvertimeRecord;
  const normOt = normalizeOvertimeRecord(rawOt);
  assert.strictEqual(normOt.hours, 3.5);
  assert.strictEqual(normOt.calculated_amount, 442.35);
  assert.strictEqual(normOt.overtime_break_duration, 30);

  const rawSlip = {
    id: 's-str',
    user_id: 'u-legacy-check',
    month_year: '2026-11',
    basic_salary: '15035.00',
    ot_amount: '800.50',
    allowances: '240.00',
    festival_bonus: '0.00',
    attendance_bonus: '500.00',
    target_bonus: '300.00',
    deductions: '100.00',
    net_salary: '16775.50',
    ot_hours: '10.00',
    present_days: '26',
    absent_days: '0',
    locked: true,
  } as unknown as PaySlip;
  const normSlip = normalizePaySlipRecord(rawSlip);
  assert.strictEqual(normSlip.basic_salary, 15035);
  assert.strictEqual(normSlip.ot_amount, 800.5);
  assert.strictEqual(normSlip.allowances, 240);
  assert.strictEqual(normSlip.target_bonus, 300);
  assert.strictEqual(normSlip.net_salary, 16775.5);
  assert.strictEqual(normSlip.ot_hours, 10);

  // Profile numeric strings (e.g., custom snack=60, night=120, custom_ot_rate=95)
  const stringProfile = makeWorkerProfile({
    base_salary: '16000' as unknown as number,
    custom_ot_rate: '95' as unknown as number,
    snack_bill_rate: '60' as unknown as number,
    night_bill_rate: '120' as unknown as number,
  });
  const att: AttendanceRecord[] = [
    { id: 'a1', user_id: 'u-legacy-check', date: '2026-12-01', status: 'present', note: '', is_holiday_adjustment: false },
  ];
  const ot: OvertimeRecord[] = [
    {
      id: 'o1',
      user_id: 'u-legacy-check',
      date: '2026-12-01',
      hours: 2,
      snack_bill: true,
      night_bill: true,
      calculated_amount: 370, // 2*95 + 60 + 120
    },
  ];

  const sal = calculateMonthSalary('u-legacy-check', 12, 2026, {
    profile: stringProfile,
    grade: official2023Grade1,
    attendance: att,
    overtime: ot,
  });
  assert.equal(sal.hourlyOtRate, 95);
  assert.equal(sal.baseSalary, 16000);
  assert.equal(sal.snackAllowance, 60);
  assert.equal(sal.nightAllowance, 120);
  assert.equal(sal.otAmount, 190);
  assert.equal(sal.snackBillCount, 1);
  assert.equal(sal.nightBillCount, 1);

  const lifetime = calculateLifetimeOtSummary({
    overtime: ot,
    userId: 'u-legacy-check',
    hourlyOtRate: 95,
    snackRate: '60' as unknown as number,
    nightRate: '120' as unknown as number,
    hasGrade: true,
  });
  assert.equal(lifetime.snackRate, 60);
  assert.equal(lifetime.nightRate, 120);
  assert.equal(lifetime.snackPay, 60);
  assert.equal(lifetime.nightPay, 120);
  assert.equal(lifetime.otPayOnly, 190);

  const settlement = reconcileAppDataForSettlement({
    userId: 'u-legacy-check',
    joinDate: '2024-01-01',
    separationDate: '2026-12-31',
    profile: stringProfile,
    grade: official2023Grade1,
    attendance: att,
    overtime: ot,
    leaves: [],
    paySlips: [],
  });
  assert.equal(settlement.grossSalary, 16000);
  assert.equal(settlement.hourlyOtRate, 95);
  assert.equal(settlement.unpaid.pendingSnackAllowance, 60);
  assert.equal(settlement.unpaid.pendingNightAllowance, 120);
  assert.equal(settlement.unpaid.pendingOtAmount, 190);
});

test('Legacy Parity (5): Migration 016 matches OFFICIAL_2023_GRADES and RMG_2026_DRAFT_GAZETTE_GRADES without modifying user data or generated default_ot_rate', () => {
  const sql = fs.readFileSync('supabase/migrations/20261223_016_sync_official_wage_grades.sql', 'utf8');

  // Must not attempt to write to generated column default_ot_rate in INSERT/UPDATE SET
  assert.ok(!/\bdefault_ot_rate\s*=/i.test(sql), 'Must not update generated column default_ot_rate');
  assert.ok(/on conflict \(schedule_id, grade_code\) do update/i.test(sql));
  // Must not touch user tables with DML
  assert.ok(!/\b(update|delete\s+from|insert\s+into)\s+public\.(profiles|attendance|overtime|leaves|pay_slips)\b/i.test(sql));

  for (const g of RMG_2026_DRAFT_GAZETTE_GRADES) {
    const pattern = new RegExp(
      `'rmg-2026',[\\s\\S]*?'${g.id}',[\\s\\S]*?${g.basic_wage},[\\s\\S]*?${g.house_rent},[\\s\\S]*?${g.medical},[\\s\\S]*?${g.conveyance},[\\s\\S]*?${g.food}`
    );
    assert.ok(pattern.test(sql), `Migration 016 missing exact rmg-2026 ${g.id} values`);
  }
  for (const g of OFFICIAL_2023_GRADES) {
    const pattern = new RegExp(
      `'rmg-2023',[\\s\\S]*?'${g.id}',[\\s\\S]*?${g.basic_wage},[\\s\\S]*?${g.house_rent},[\\s\\S]*?${g.medical},[\\s\\S]*?${g.conveyance},[\\s\\S]*?${g.food}`
    );
    assert.ok(pattern.test(sql), `Migration 016 missing exact rmg-2023 ${g.id} values`);
  }
});

test('Legacy Parity (6): Resolved grade_code from UUID grade_id prevents Grade 1-3 downgrade to Grade 4', () => {
  const merged = mergeHydratedProfile({
    uid: 'u-uuid-grade',
    dbProfile: {
      id: 'u-uuid-grade',
      full_name: 'Grade 1 Worker',
      grade_id: '11111111-2222-3333-4444-555555555555',
      grade_code: 'grade-1', // AppContext resolves UUID -> grade_code before calling mergeHydratedProfile
      wage_schedule_id: 'rmg-2023',
      base_salary: 15035,
    },
    meta: undefined,
    localProfile: null,
    preferLocalOrMeta: false,
  });
  assert.equal(merged.grade_id, 'grade-1');
  assert.notEqual(merged.grade_id, official2023Grade4.id);
});
