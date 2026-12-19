import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { OFFICIAL_2023_GRADES } from '../data/rmgReference';
import type {
  AttendanceRecord,
  HolidayEvent,
  OvertimeRecord,
  WageGrade,
  WorkerProfile,
} from '../types/rmg';
import { calculatePresentDaysForMonth } from './calculations';
import {
  getDefaultEarnedLeaveCap,
  getDefaultEarnedLeaveDivisor,
  reconcileAppDataForSettlement,
  resolveSettlementPrefs,
  SETTLEMENT_PREFS_VERSION,
} from './finalSettlementEngine';
import { buildMonthlyGroupedHistory } from './historyGrouping';
import {
  calculateAuthoritativeEarnedLeave,
  countEligibleWorkedDaysForEarnedLeave,
  findAmbiguousOffDayAttendanceDates,
  getDefaultEarnedLeaveCapForEstablishment,
} from './leaveHolidayEngine';
import { calculateMonthSalary } from './salaryEngine';

const workerGrade: WageGrade = OFFICIAL_2023_GRADES[3];

const unverifiedEmployeeGrade: WageGrade = {
  ...workerGrade,
  id: 'emp-unverified',
  grade_name: 'Supervisor (Unverified)',
  grade_name_bn: 'সুপারভাইজার (অযাচাইকৃত)',
  basic_wage: 15000,
  is_contractual_unverified: true,
};

const baseProfile: WorkerProfile = {
  id: 'u-p41',
  full_name: 'Test Worker',
  company_id: 'comp-1',
  custom_company_name: 'Test Factory',
  branch: 'Main',
  worker_id: 'W-P41',
  join_date: '2024-01-01',
  wage_schedule_id: 'rmg-2023',
  grade_id: workerGrade.id,
  designation: 'Operator',
  gender: 'female',
  base_salary: 12500,
  custom_ot_rate: null,
  dearness_allowance: 0,
  snack_bill_rate: 50,
  night_bill_rate: 100,
  attendance_bonus: 500,
  target_bonus: 0,
  festival_bonus: 6700,
};

function makeAtt(
  overrides: Partial<AttendanceRecord> & Pick<AttendanceRecord, 'id' | 'date'>
): AttendanceRecord {
  return {
    user_id: 'u-p41',
    status: 'present',
    note: '',
    is_holiday_adjustment: false,
    ...overrides,
  };
}

function flattenKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      keys.push(...flattenKeys(v as Record<string, unknown>, full));
    } else {
      keys.push(full);
    }
  }
  return keys.sort();
}

test('P4.1-01: Adult factory default Earned Leave divisor is 18 and cap is 40', () => {
  assert.equal(getDefaultEarnedLeaveDivisor(), 18);
  assert.equal(getDefaultEarnedLeaveCap(), 40);
});

test('P4.1-02: Establishment default EL caps follow BLA Sec. 117(5) including tea_plantation = 60', () => {
  assert.equal(getDefaultEarnedLeaveCapForEstablishment('factory'), 40);
  assert.equal(getDefaultEarnedLeaveCapForEstablishment('road_transport'), 40);
  assert.equal(getDefaultEarnedLeaveCapForEstablishment('tea_plantation'), 60);
  assert.equal(getDefaultEarnedLeaveCapForEstablishment('shop'), 60);
  assert.equal(getDefaultEarnedLeaveCapForEstablishment('commercial_industrial'), 60);
});

test('P4.1-03: resolveSettlementPrefs handles v1 -> v2 provenance without silent overwrite', () => {
  const empty = resolveSettlementPrefs({
    rawPrefs: null,
    policyDivisor: 18,
    policyMaxCap: 40,
  });
  assert.equal(empty.leaveDivisor, 18);
  assert.equal(empty.leaveDivisorSource, 'default');
  assert.equal(empty.leaveMaxCap, 40);
  assert.equal(empty.leaveMaxCapSource, 'default');
  assert.equal(empty.needsLegacyDivisorConfirmation, false);
  assert.equal(empty.needsLegacyCapConfirmation, false);

  // Legacy v1 14 flags confirmation and preserves 14
  const legacy14 = resolveSettlementPrefs({
    rawPrefs: { leaveDivisor: 14, leaveMaxCap: 40 },
    policyDivisor: 18,
    policyMaxCap: 40,
  });
  assert.equal(legacy14.leaveDivisor, 14);
  assert.equal(legacy14.leaveDivisorSource, 'legacy_unconfirmed');
  assert.equal(legacy14.needsLegacyDivisorConfirmation, true);
  assert.equal(legacy14.leaveMaxCap, 40);
  assert.equal(legacy14.leaveMaxCapSource, 'legacy_unconfirmed');
  assert.equal(legacy14.needsLegacyCapConfirmation, false);

  // Legacy v1 18 does not trigger divisor confirmation
  const legacy18 = resolveSettlementPrefs({
    rawPrefs: { leaveDivisor: 18 },
    policyDivisor: 18,
    policyMaxCap: 40,
  });
  assert.equal(legacy18.leaveDivisor, 18);
  assert.equal(legacy18.leaveDivisorSource, 'legacy_unconfirmed');
  assert.equal(legacy18.needsLegacyDivisorConfirmation, false);

  // Legacy v1 cap differing from current Leave Policy flags confirmation and preserves value
  const legacyCapDiff = resolveSettlementPrefs({
    rawPrefs: { leaveMaxCap: 60 },
    policyDivisor: 18,
    policyMaxCap: 40,
  });
  assert.equal(legacyCapDiff.leaveMaxCap, 60);
  assert.equal(legacyCapDiff.leaveMaxCapSource, 'legacy_unconfirmed');
  assert.equal(legacyCapDiff.needsLegacyCapConfirmation, true);

  // V2 explicit choices never trigger confirmation banners
  const v2Explicit = resolveSettlementPrefs({
    rawPrefs: {
      prefsVersion: SETTLEMENT_PREFS_VERSION,
      leaveDivisor: 14,
      leaveDivisorSource: 'explicit',
      leaveMaxCap: 60,
      leaveMaxCapSource: 'explicit',
    },
    policyDivisor: 18,
    policyMaxCap: 40,
  });
  assert.equal(v2Explicit.leaveDivisor, 14);
  assert.equal(v2Explicit.leaveDivisorSource, 'explicit');
  assert.equal(v2Explicit.leaveMaxCap, 60);
  assert.equal(v2Explicit.leaveMaxCapSource, 'explicit');
  assert.equal(v2Explicit.needsLegacyDivisorConfirmation, false);
  assert.equal(v2Explicit.needsLegacyCapConfirmation, false);
});

test('P4.1-04: calculateAuthoritativeEarnedLeave distinguishes missing/invalid join date vs under-tenure vs eligible', () => {
  const missingJoin = calculateAuthoritativeEarnedLeave({
    joinDate: '',
    asOfDate: '2026-12-10',
    eligibleWorkedDays: 300,
    divisor: 18,
    maxAccumulationCap: 40,
  });
  assert.equal(missingJoin.serviceEligibilityStatus, 'unverified_join_date');
  assert.equal(missingJoin.serviceMonths, 0);
  assert.equal(missingJoin.eligibleServiceCompleted, false);
  assert.equal(missingJoin.grossAccruedDays, 0);

  const invalidJoin = calculateAuthoritativeEarnedLeave({
    joinDate: 'not-a-date',
    asOfDate: '2026-12-10',
    eligibleWorkedDays: 300,
    divisor: 18,
    maxAccumulationCap: 40,
  });
  assert.equal(invalidJoin.serviceEligibilityStatus, 'unverified_join_date');
  assert.equal(invalidJoin.eligibleServiceCompleted, false);
  assert.equal(invalidJoin.grossAccruedDays, 0);

  const invalidAsOf = calculateAuthoritativeEarnedLeave({
    joinDate: '2024-01-01',
    asOfDate: 'invalid',
    eligibleWorkedDays: 300,
    divisor: 18,
    maxAccumulationCap: 40,
  });
  assert.equal(invalidAsOf.serviceEligibilityStatus, 'unverified_join_date');
  assert.equal(invalidAsOf.eligibleServiceCompleted, false);
  assert.equal(invalidAsOf.grossAccruedDays, 0);

  const underTenure = calculateAuthoritativeEarnedLeave({
    joinDate: '2026-06-01',
    asOfDate: '2026-12-01',
    eligibleWorkedDays: 140,
    divisor: 18,
    maxAccumulationCap: 40,
  });
  assert.equal(underTenure.serviceEligibilityStatus, 'under_tenure');
  assert.equal(underTenure.eligibleServiceCompleted, false);
  assert.equal(underTenure.grossAccruedDays, 0);

  const eligible = calculateAuthoritativeEarnedLeave({
    joinDate: '2025-01-01',
    asOfDate: '2026-12-01',
    eligibleWorkedDays: 180,
    divisor: 18,
    maxAccumulationCap: 40,
  });
  assert.equal(eligible.serviceEligibilityStatus, 'eligible');
  assert.equal(eligible.eligibleServiceCompleted, true);
  assert.equal(eligible.grossAccruedDays, 10);
});

test('P4.1-05: is_holiday_adjustment records are excluded from presentDays, attendance bonus, historyGrouping, and presentForBonus', () => {
  // 25 normal present + 1 holiday adjustment in 30-day Nov 2026
  const attendance: AttendanceRecord[] = [];
  for (let d = 1; d <= 25; d++) {
    attendance.push(
      makeAtt({
        id: `p-${d}`,
        date: `2026-11-${String(d).padStart(2, '0')}`,
      })
    );
  }
  attendance.push(
    makeAtt({
      id: 'adj-26',
      date: '2026-11-26',
      is_holiday_adjustment: true,
    })
  );

  // calculations.ts
  assert.equal(calculatePresentDaysForMonth(attendance, '2026-11', 'u-p41'), 25);

  // salaryEngine.ts
  const sal = calculateMonthSalary('u-p41', 11, 2026, {
    profile: baseProfile,
    grade: workerGrade,
    attendance,
    overtime: [],
    leaves: [],
  });
  assert.equal(sal.presentDays, 25);
  assert.equal(sal.attendanceBonus, 0);

  // historyGrouping.ts
  const grouped = buildMonthlyGroupedHistory({
    attendance,
    overtime: [],
    grade: workerGrade,
  });
  assert.equal(grouped[0].presentCount, 25);

  // finalSettlementEngine.ts: 25 normal + 1 adjustment must NOT qualify for 26-day bonus
  const recon = reconcileAppDataForSettlement({
    userId: 'u-p41',
    joinDate: '2024-01-01',
    separationDate: '2026-11-30',
    profile: baseProfile,
    grade: workerGrade,
    attendance,
    overtime: [],
    leaves: [],
    paySlips: [],
  });
  assert.equal(recon.unpaid.pendingAllowances, 0);
});

test('P4.1-06: historyGrouping uses deterministic dedup and preserves quarter-hour OT precision (1.25h)', () => {
  const attendance: AttendanceRecord[] = [
    makeAtt({
      id: 'att-authoritative',
      date: '2026-12-01',
      status: 'present',
      updated_at: '2026-12-01T18:00:00Z',
    }),
    makeAtt({
      id: 'att-stale',
      date: '2026-12-01',
      status: 'absent',
      updated_at: '2026-12-01T08:00:00Z',
    }),
  ];
  const overtime: OvertimeRecord[] = [
    {
      id: 'ot-authoritative',
      user_id: 'u-p41',
      date: '2026-12-01',
      hours: 1.25,
      snack_bill: false,
      night_bill: false,
      calculated_amount: 80.53,
      updated_at: '2026-12-01T20:00:00Z',
    },
    {
      id: 'ot-stale',
      user_id: 'u-p41',
      date: '2026-12-01',
      hours: 4.0,
      snack_bill: false,
      night_bill: false,
      calculated_amount: 257.68,
      updated_at: '2026-12-01T09:00:00Z',
    },
  ];

  const grouped = buildMonthlyGroupedHistory({
    attendance,
    overtime,
    grade: workerGrade,
  });
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].presentCount, 1);
  assert.equal(grouped[0].logs[0].att?.id, 'att-authoritative');
  assert.equal(grouped[0].logs[0].ot?.id, 'ot-authoritative');
  assert.equal(grouped[0].totalOtHours, 1.25);
});

test('P4.1-07: reconcileAppDataForSettlement respects unverified contractual Employee OT rate (0 without custom rate) and clamps OT > 16h', () => {
  const attendance: AttendanceRecord[] = [
    makeAtt({ id: 'a-1', date: '2026-12-02' }),
  ];
  const overtime: OvertimeRecord[] = [
    {
      id: 'o-20h',
      user_id: 'u-p41',
      date: '2026-12-02',
      hours: 20, // should clamp to 16
      snack_bill: true,
      night_bill: true,
      calculated_amount: 0,
    },
  ];

  const recon = reconcileAppDataForSettlement({
    userId: 'u-p41',
    joinDate: '2024-01-01',
    separationDate: '2026-12-31',
    profile: { ...baseProfile, custom_ot_rate: null, snack_bill_rate: 50, night_bill_rate: 100 },
    grade: unverifiedEmployeeGrade,
    attendance,
    overtime,
    leaves: [],
    paySlips: [],
  });

  // Clamped to 16h via resolveOvertimeEntryBreakdown
  assert.equal(recon.unpaid.pendingOtHours, 16);
  // Snack (50) + Night (100) still tracked separately
  assert.equal(recon.unpaid.pendingAllowances, 150);
  // Unverified employee without custom_ot_rate must NOT use Worker statutory OT formula
  assert.equal(recon.lifetimeStats.totalOtHours, 16);
  assert.equal(recon.lifetimeStats.totalOtAndBillPay, 150);
});

test('P4.1-08: findAmbiguousOffDayAttendanceDates flags ambiguous off-day plain present logs non-destructively', () => {
  // 2026-12-04 is a Friday (weekly off day = 5); 2026-12-16 is a festival holiday
  const attendance: AttendanceRecord[] = [
    makeAtt({ id: 'amb-fri', date: '2026-12-04' }),
    makeAtt({ id: 'amb-hol', date: '2026-12-16' }),
    makeAtt({ id: 'clear-gd', date: '2026-12-11', duty_type: 'general_duty' }),
    makeAtt({ id: 'clear-alt', date: '2026-12-18', alternative_holiday_date: '2026-12-20' }),
    makeAtt({ id: 'clear-adj', date: '2026-12-25', is_holiday_adjustment: true }),
    makeAtt({ id: 'clear-normal', date: '2026-12-01' }),
  ];
  const holidays: HolidayEvent[] = [
    {
      id: 'h-1',
      user_id: 'u-p41',
      date: '2026-12-16',
      name_en: 'Victory Day',
      name_bn: 'বিজয় দিবস',
      event_type: 'festival_holiday',
      is_paid: true,
      effective_year: 2026,
      status: 'scheduled',
    },
    {
      id: 'h-cancelled',
      user_id: 'u-p41',
      date: '2026-12-01',
      name_en: 'Cancelled',
      name_bn: 'বাতিল',
      event_type: 'factory_declared_holiday',
      is_paid: true,
      effective_year: 2026,
      status: 'cancelled',
    },
  ];

  const snapshot = JSON.stringify(attendance);
  const flagged = findAmbiguousOffDayAttendanceDates({
    attendance,
    holidayEvents: holidays,
    weeklyOffDay: 5,
  });

  assert.deepEqual(flagged, ['2026-12-04', '2026-12-16']);
  // Input array must remain untouched
  assert.equal(JSON.stringify(attendance), snapshot);

  // Diagnostic must not silently alter countEligibleWorkedDaysForEarnedLeave behavior
  const eligibleDays = countEligibleWorkedDaysForEarnedLeave({
    attendance,
    overtime: [],
    leaves: [],
    holidayEvents: holidays,
    joinDate: '2024-01-01',
    asOfDate: '2026-12-31',
    weeklyOffDay: 5,
  });
  assert.ok(eligibleDays >= 1);
});

test('P4.1-09: Source guards for DailyLogBottomSheet, HistoryPage, and FinalSettlementPage', () => {
  const dailyLogSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/DailyLogBottomSheet.tsx'),
    'utf8'
  );
  assert.ok(dailyLogSrc.includes('resolveEffectiveHourlyOtRate'));
  assert.ok(dailyLogSrc.includes('festivalDuty.unverifiedPayoutNotice'));
  assert.ok(!dailyLogSrc.includes('attendance,\n      overtime,'));

  const historySrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/pages/HistoryPage.tsx'),
    'utf8'
  );
  assert.ok(historySrc.includes('deduplicateAttendanceByDate'));
  assert.ok(historySrc.includes('deduplicateOvertimeByDate'));
  assert.ok(historySrc.includes('festivalDuty.unverifiedPayoutNotice'));

  const settlementSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/pages/FinalSettlementPage.tsx'),
    'utf8'
  );
  assert.ok(!settlementSrc.includes("'2024-02-01'"));
  assert.ok(settlementSrc.includes('resolveEffectiveHourlyOtRate'));
  assert.ok(settlementSrc.includes('resolveSettlementPrefs'));
  assert.ok(settlementSrc.includes('bh_settlement_prefs_v1_backup_'));
  assert.ok(settlementSrc.includes('voluntaryUnder1YearToggle'));
});

test('P4.1-10: EN/BN i18n parity and legal accuracy guards for Sec. 117 & Sec. 118(3)', () => {
  const en = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'src/i18n/en.json'), 'utf8'));
  const bn = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'src/i18n/bn.json'), 'utf8'));

  assert.deepEqual(flattenKeys(en), flattenKeys(bn));
  assert.ok(!String(en.settlement.leaveDivisor['14']).includes('2026 Factory'));
  assert.ok(!String(bn.settlement.leaveDivisor['14']).includes('২০২৬ ফ্যাক্টরি'));
  assert.ok(String(en.settlement.leaveDivisor['18']).includes('117(1)(a)'));
  assert.ok(String(bn.settlement.leaveDivisor['18']).includes('১১৭(১)(ক)'));
  assert.ok(String(en.festivalDuty.unverifiedPayoutNotice).includes('৳0'));
  assert.ok(String(bn.festivalDuty.unverifiedPayoutNotice).includes('৳০'));
});
