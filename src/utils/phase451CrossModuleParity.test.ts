import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  calculateDailyEarningBreakdown,
  calculateDailyTotalEarned,
  calculateLifetimeOtSummary,
} from './calculations';
import { evaluateWorkingHoursSummary } from './fridayDutyEngine';
import { buildMonthlyGroupedHistory } from './historyGrouping';
import { classifyFestivalHolidayDutyProvenance } from './leaveHolidayEngine';
import {
  calculateHolidayDutyBonus,
  deduplicateAttendanceByDate,
  deduplicateOvertimeByDate,
  reconcileMonthlyPaySlips,
  roundCurrency,
  scopeRecordsByOwner,
} from './salaryCore';
import {
  buildPaySlipMonthSummaries,
  calculateMonthSalary,
} from './salaryEngine';
import {
  buildYearlyReportData,
  generateYearlyReportCsv,
} from './yearlyReportEngine';
import { reconcileAppDataForSettlement } from './finalSettlementEngine';
import {
  createBlankWorkplaceSettingsVersion,
  resolveWeeklyOffDayForDate,
} from './workplaceSettingsResolver';
import type {
  AttendanceRecord,
  HolidayEvent,
  OvertimeRecord,
  PaySlip,
  WageGrade,
  WorkerProfile,
  WorkplaceSettingsVersion,
} from '../types/rmg';

const USER_A = 'user-p451-a';
const USER_B = 'user-p451-b';

const baseGrade: WageGrade = {
  id: 'g-p451',
  grade_name: 'Grade 4',
  basic_wage: 9000,
  house_rent: 4500,
  medical: 750,
  conveyance: 450,
  food: 1250,
  default_ot_rate: 86.54,
};

const baseProfile = (overrides: Partial<WorkerProfile> = {}): WorkerProfile =>
  ({
    id: USER_A,
    full_name: 'Worker P451',
    worker_id: 'W-451',
    company_id: 'comp-1',
    grade_id: 'g-p451',
    employment_category: 'garments_rmg',
    wage_schedule_id: 'rmg-2023',
    base_salary: 15950,
    dearness_allowance: 0,
    join_date: '2025-01-01',
    date_of_birth: '1994-03-10',
    attendance_bonus: 500,
    target_bonus: 0,
    snack_bill_rate: 40,
    night_bill_rate: 100,
    ...overrides,
  }) as unknown as WorkerProfile;

function makeVersion(params: {
  id: string;
  userId?: string;
  effectiveFrom: string;
  effectiveTo?: string | null;
  weeklyOffDay?: number;
  snackBill?: number | null;
  nightBill?: number | null;
}): WorkplaceSettingsVersion {
  const base = createBlankWorkplaceSettingsVersion({
    id: params.id,
    effectiveFrom: params.effectiveFrom,
    weeklyOffDay: params.weeklyOffDay ?? 5,
  });
  return {
    ...base,
    user_id: params.userId ?? USER_A,
    effective_to: params.effectiveTo ?? null,
    allowances: {
      ...base.allowances,
      snack_bill_amount: params.snackBill ?? null,
      snack_bill_provenance: params.snackBill != null ? 'user_entered' : 'unverified',
      night_bill_amount: params.nightBill ?? null,
      night_bill_provenance: params.nightBill != null ? 'user_entered' : 'unverified',
    },
  };
}

function makeAtt(
  userId: string,
  date: string,
  status: AttendanceRecord['status'],
  overrides: Partial<AttendanceRecord> = {}
): AttendanceRecord {
  return {
    id: `att-${userId}-${date}`,
    user_id: userId,
    date,
    status,
    is_holiday_adjustment: false,
    note: '',
    ...overrides,
  };
}

function makeOt(
  userId: string,
  date: string,
  hours: number,
  overrides: Partial<OvertimeRecord> = {}
): OvertimeRecord {
  return {
    id: `ot-${userId}-${date}`,
    user_id: userId,
    date,
    hours,
    calculated_amount: 0,
    snack_bill: false,
    night_bill: false,
    ...overrides,
  };
}

function makeSlip(
  userId: string,
  monthYear: string,
  overrides: Partial<PaySlip> = {}
): PaySlip {
  return {
    id: `slip-${userId}-${monthYear}`,
    user_id: userId,
    month_year: monthYear,
    basic_salary: 9000,
    ot_amount: 1000,
    allowances: 200,
    festival_bonus: 0,
    attendance_bonus: 500,
    deductions: 0,
    net_salary: 17650,
    target_bonus: 0,
    advance_deduction: 0,
    other_deduction: 0,
    ot_hours: 10,
    present_days: 26,
    absent_days: 0,
    locked: true,
    ...overrides,
  };
}

// =============================================================================
// D1 — Date-effective weekly-off resolution
// =============================================================================

test('P451-D1-01: resolveWeeklyOffDayForDate respects ranges, validates 0..6, never invents history', () => {
  const versions: WorkplaceSettingsVersion[] = [
    makeVersion({ id: 'v1', effectiveFrom: '2026-03-01', effectiveTo: '2026-03-14', weeklyOffDay: 5 }),
    makeVersion({ id: 'v2', effectiveFrom: '2026-03-15', weeklyOffDay: 4 }),
  ];

  // Before first effective_from -> fallback default (validated)
  assert.equal(
    resolveWeeklyOffDayForDate({ versions, referenceDate: '2026-02-28', defaultWeeklyOffDay: 5 }),
    5
  );
  // First window (Friday=5)
  assert.equal(
    resolveWeeklyOffDayForDate({ versions, referenceDate: '2026-03-06', defaultWeeklyOffDay: 4 }),
    5
  );
  // Second window (Thursday=4)
  assert.equal(
    resolveWeeklyOffDayForDate({ versions, referenceDate: '2026-03-19', defaultWeeklyOffDay: 5 }),
    4
  );
  // Invalid default falls back safely to Friday (5)
  assert.equal(
    resolveWeeklyOffDayForDate({ versions: [], referenceDate: '2026-03-19', defaultWeeklyOffDay: 9 }),
    5
  );
  assert.equal(
    resolveWeeklyOffDayForDate({ versions: [], referenceDate: '2026-03-19', defaultWeeklyOffDay: -1 }),
    5
  );
  // Invalid versioned weekly_off_day falls back safely to default
  const badVersions: WorkplaceSettingsVersion[] = [
    { ...makeVersion({ id: 'vbad', effectiveFrom: '2026-03-01', weeklyOffDay: 5 }), weekly_off_day: 99 },
  ];
  assert.equal(
    resolveWeeklyOffDayForDate({ versions: badVersions, referenceDate: '2026-03-10', defaultWeeklyOffDay: 4 }),
    4
  );
});

test('P451-D1-02: Mid-month Friday->Thursday change stays aligned across salaryEngine, historyGrouping, workingHours, and settlement', () => {
  const versions = [
    makeVersion({ id: 'v1', effectiveFrom: '2026-03-01', effectiveTo: '2026-03-14', weeklyOffDay: 5 }),
    makeVersion({ id: 'v2', effectiveFrom: '2026-03-15', weeklyOffDay: 4 }),
  ];
  // 2026-03-06 is Friday (off in v1)
  // 2026-03-19 is Thursday (off in v2)
  // 2026-03-20 is Friday (working day in v2 -> explicit overtime_duty conflicts!)
  const attendance = [
    makeAtt(USER_A, '2026-03-02', 'present'),
    makeAtt(USER_A, '2026-03-16', 'present'),
  ];
  const overtime = [
    makeOt(USER_A, '2026-03-06', 4, { duty_type: 'overtime_duty' }),
    makeOt(USER_A, '2026-03-19', 4, { duty_type: 'overtime_duty' }),
    makeOt(USER_A, '2026-03-20', 4, { duty_type: 'overtime_duty' }),
  ];

  const salary = calculateMonthSalary(USER_A, 3, 2026, {
    profile: baseProfile(),
    grade: baseGrade,
    attendance,
    overtime,
    weeklyOffDay: 5,
    workplaceSettingsVersions: versions,
  });

  assert.equal(salary.fridayOvertimeDays, 2);
  assert.deepEqual(salary.needsReviewDates, ['2026-03-20']);

  const groups = buildMonthlyGroupedHistory({
    attendance,
    overtime,
    grade: baseGrade,
    weeklyOffDay: 5,
    workplaceSettingsVersions: versions,
  });
  assert.equal(groups.length, 1);
  assert.equal(groups[0].fridayOvertimeOnlyCount, 2);
  assert.equal(groups[0].needsReviewCount, 1);

  const wh = evaluateWorkingHoursSummary({
    attendance,
    overtime,
    startDate: '2026-03-01',
    endDate: '2026-03-31',
    weeklyOffDay: 5,
    workplaceSettingsVersions: versions,
  });
  const day06 = wh.dailyRecords.find((d) => d.date === '2026-03-06');
  const day19 = wh.dailyRecords.find((d) => d.date === '2026-03-19');
  const day20 = wh.dailyRecords.find((d) => d.date === '2026-03-20');
  assert.equal(day06?.classification, 'weekly_off_overtime_duty');
  assert.equal(day19?.classification, 'weekly_off_overtime_duty');
  assert.equal(day20?.classification, 'unknown_needs_review');

  // Final settlement paid weekly-off count inside 2026-03-01..2026-03-31:
  // Fridays in [01..14]: Mar 6 (has OT? attByDate doesn't have it!), Mar 13 -> 2
  // Thursdays in [15..31]: Mar 19, Mar 26 -> 2
  // Total = 4 (NOT 4 Fridays from static weeklyOffDay=5!)
  const recon = reconcileAppDataForSettlement({
    userId: USER_A,
    profile: baseProfile({ join_date: '2026-03-01' }),
    grade: baseGrade,
    joinDate: '2026-03-01',
    separationDate: '2026-03-31',
    attendance,
    overtime,
    leaves: [],
    paySlips: [],
    weeklyOffDay: 5,
    workplaceSettingsVersions: versions,
  });
  // Unlogged weekly off days in March: Mar 6, Mar 13 (Fridays) + Mar 19, Mar 26 (Thursdays) = 4
  assert.equal(recon.unpaid.pendingPaidFridaysIncluded, 4);
});

// =============================================================================
// D2 — Legacy holiday/Friday daily bonus includes DA via calculateHolidayDutyBonus
// =============================================================================

test('P451-D2-01: calculateDailyEarningBreakdown delegates holiday_duty/friday_duty to calculateHolidayDutyBonus with DA', () => {
  for (const da of [0, 1500, -500, Number.NaN]) {
    const safeDa = typeof da === 'number' && Number.isFinite(da) && da > 0 ? da : 0;
    const expected = calculateHolidayDutyBonus(baseGrade.basic_wage, safeDa, 1);

    const hol = calculateDailyEarningBreakdown({
      status: 'holiday_duty',
      grade: baseGrade,
      dearnessAllowance: da,
      otEarned: 200,
    });
    assert.equal(hol.formulaType, 'friday_or_holiday');
    assert.equal(hol.baseWageComponent, expected);
    assert.equal(hol.total, roundCurrency(expected + 200));

    const fri = calculateDailyTotalEarned({
      status: 'friday_duty',
      grade: baseGrade,
      dearnessAllowance: da,
      otEarned: 0,
    });
    assert.equal(fri, expected);
  }

  // Normal present day must NOT double-add DA
  const p0 = calculateDailyEarningBreakdown({ status: 'present', grade: baseGrade, dearnessAllowance: 0 });
  const p1500 = calculateDailyEarningBreakdown({ status: 'present', grade: baseGrade, dearnessAllowance: 1500 });
  assert.equal(p0.baseWageComponent, p1500.baseWageComponent);
});

test('P451-D2-02: buildMonthlyGroupedHistory forwards dearnessAllowance cleanly', () => {
  const attendance = [makeAtt(USER_A, '2026-03-10', 'holiday_duty')];
  const g0 = buildMonthlyGroupedHistory({ attendance, overtime: [], grade: baseGrade, dearnessAllowance: 0 });
  const g1500 = buildMonthlyGroupedHistory({ attendance, overtime: [], grade: baseGrade, dearnessAllowance: 1500 });
  assert.equal(g0[0].totalEarned, 300);
  assert.equal(g1500[0].totalEarned, 350);
});

// =============================================================================
// D3 — Date-effective snack & night bill rates across modules + unknown_legacy protection
// =============================================================================

test('P451-D3-01: Mid-month snack 40->60 and independent night 120 match across salary, history, and lifetime OT summary', () => {
  const versions = [
    makeVersion({ id: 'r1', effectiveFrom: '2026-03-01', effectiveTo: '2026-03-14', snackBill: 40, nightBill: 100 }),
    makeVersion({ id: 'r2', effectiveFrom: '2026-03-15', snackBill: 60, nightBill: 120 }),
  ];
  const overtime = [
    makeOt(USER_A, '2026-03-10', 3, { snack_bill: true, night_bill: true }),
    makeOt(USER_A, '2026-03-20', 3, { snack_bill: true, night_bill: true }),
  ];

  const salary = calculateMonthSalary(USER_A, 3, 2026, {
    profile: baseProfile({ snack_bill_rate: 40, night_bill_rate: 100 }),
    grade: baseGrade,
    attendance: [],
    overtime,
    workplaceSettingsVersions: versions,
  });
  const history = buildMonthlyGroupedHistory({
    attendance: [],
    overtime,
    grade: baseGrade,
    snackRate: 40,
    nightRate: 100,
    workplaceSettingsVersions: versions,
  });
  const lifetime = calculateLifetimeOtSummary({
    overtime,
    userId: USER_A,
    hourlyOtRate: salary.hourlyOtRate,
    snackRate: 40,
    nightRate: 100,
    workplaceSettingsVersions: versions,
  });

  // Expected snack = 40 + 60 = 100; night = 100 + 120 = 220; total allowances = 320
  assert.equal(salary.snackAllowance, 100);
  assert.equal(salary.nightAllowance, 220);
  assert.equal(lifetime.snackPay, 100);
  assert.equal(lifetime.nightPay, 220);
  assert.equal(
    history[0].totalEarned,
    roundCurrency(salary.otAmount + salary.allowances)
  );
  assert.equal(lifetime.totalCombinedPay, roundCurrency(salary.otAmount + salary.allowances));
});

test('P451-D3-02: unknown_legacy stored OT amount preserved without adding allowances on top', () => {
  const versions = [makeVersion({ id: 'r2', effectiveFrom: '2026-03-01', snackBill: 60, nightBill: 120 })];
  const overtime = [
    makeOt(USER_A, '2026-03-10', 2, {
      calculated_amount: 555,
      snack_bill: true,
      night_bill: true,
    }),
  ];
  const lifetime = calculateLifetimeOtSummary({
    overtime,
    userId: USER_A,
    hourlyOtRate: 86.54,
    snackRate: 40,
    nightRate: 100,
    workplaceSettingsVersions: versions,
  });
  assert.equal(lifetime.otPayOnly, 555);
  assert.equal(lifetime.snackPay, 0);
  assert.equal(lifetime.nightPay, 0);
  assert.equal(lifetime.totalCombinedPay, 555);
  assert.deepEqual(lifetime.uncertainOtDates, ['2026-03-10']);
});

// =============================================================================
// D4 — Scoped & deduplicated History calendar consistency
// =============================================================================

test('P451-D4-01: Scoped deduplication isolates users and is deterministic regardless of order', () => {
  const attForward: AttendanceRecord[] = [
    makeAtt(USER_B, '2026-03-10', 'absent', { id: 'att-b' }),
    makeAtt(USER_A, '2026-03-10', 'present', { id: 'att-a-1' }),
    makeAtt(USER_A, '2026-03-10', 'holiday_duty', { id: 'att-a-2' }),
  ];
  const otForward: OvertimeRecord[] = [
    makeOt(USER_B, '2026-03-10', 9, { id: 'ot-b' }),
    makeOt(USER_A, '2026-03-10', 2, { id: 'ot-a-1' }),
    makeOt(USER_A, '2026-03-10', 4, { id: 'ot-a-2' }),
  ];

  const scopedAttF = deduplicateAttendanceByDate(scopeRecordsByOwner(attForward, USER_A));
  const scopedAttR = deduplicateAttendanceByDate(scopeRecordsByOwner([...attForward].reverse(), USER_A));
  const scopedOtF = deduplicateOvertimeByDate(scopeRecordsByOwner(otForward, USER_A));
  const scopedOtR = deduplicateOvertimeByDate(scopeRecordsByOwner([...otForward].reverse(), USER_A));

  assert.equal(scopedAttF.get('2026-03-10')?.user_id, USER_A);
  assert.equal(scopedAttF.get('2026-03-10')?.id, scopedAttR.get('2026-03-10')?.id);
  assert.equal(scopedOtF.get('2026-03-10')?.user_id, USER_A);
  assert.equal(scopedOtF.get('2026-03-10')?.hours, scopedOtR.get('2026-03-10')?.hours);
});

// =============================================================================
// D5 — Festival Holiday Duty (Sec. 118(3)) provenance & no unverified 2-day payout
// =============================================================================

test('P451-D5-01: classifyFestivalHolidayDutyProvenance separates festival events from legacy 1-day bonus without adding 2-day payout', () => {
  const festEvent: HolidayEvent = {
    id: 'h-fest-1',
    user_id: USER_A,
    date: '2026-03-26',
    name_en: 'Festival',
    name_bn: 'উৎসব ছুটি',
    event_type: 'festival_holiday',
    is_paid: true,
    effective_year: 2026,
    status: 'scheduled',
  };

  // present on active festival_holiday
  const presentFest = classifyFestivalHolidayDutyProvenance({
    attendance: makeAtt(USER_A, '2026-03-26', 'present'),
    holidayEvents: [festEvent],
  });
  assert.deepEqual(presentFest, {
    isActiveFestivalHolidayEvent: true,
    hasLegacyOneDayBonus: false,
    isStatutorySec118ReviewRequired: true,
    statutoryCompensationStatus: 'UNVERIFIED',
  });

  // holiday_duty on active festival_holiday
  const holDutyFest = classifyFestivalHolidayDutyProvenance({
    attendance: makeAtt(USER_A, '2026-03-26', 'holiday_duty'),
    holidayEvents: [festEvent],
  });
  assert.deepEqual(holDutyFest, {
    isActiveFestivalHolidayEvent: true,
    hasLegacyOneDayBonus: true,
    isStatutorySec118ReviewRequired: true,
    statutoryCompensationStatus: 'UNVERIFIED',
  });

  // legacy friday_duty with NO festival holiday event
  const legacyFri = classifyFestivalHolidayDutyProvenance({
    attendance: makeAtt(USER_A, '2026-03-20', 'friday_duty'),
    holidayEvents: [festEvent],
  });
  assert.deepEqual(legacyFri, {
    isActiveFestivalHolidayEvent: false,
    hasLegacyOneDayBonus: true,
    isStatutorySec118ReviewRequired: false,
    statutoryCompensationStatus: 'NOT_APPLICABLE',
  });

  // holiday adjustment & absent
  assert.equal(
    classifyFestivalHolidayDutyProvenance({
      attendance: makeAtt(USER_A, '2026-03-26', 'holiday_duty', { is_holiday_adjustment: true }),
      holidayEvents: [festEvent],
    }).statutoryCompensationStatus,
    'NOT_APPLICABLE'
  );
  assert.equal(
    classifyFestivalHolidayDutyProvenance({
      attendance: makeAtt(USER_A, '2026-03-26', 'absent'),
      holidayEvents: [festEvent],
    }).statutoryCompensationStatus,
    'NOT_APPLICABLE'
  );

  // Salary calculation: NO automatic 2-day payout added for 'present' on festival holiday
  const salPresentFest = calculateMonthSalary(USER_A, 3, 2026, {
    profile: baseProfile({ dearness_allowance: 1500 }),
    grade: baseGrade,
    attendance: [makeAtt(USER_A, '2026-03-26', 'present')],
    overtime: [],
    holidayEvents: [festEvent],
  });
  assert.equal(salPresentFest.festivalHolidayDutyDays, 1);
  assert.equal(salPresentFest.holidayDutyBonus, 0);

  // Salary calculation: legacy holiday_duty still pays exact 1-day (Basic+DA)/30
  const salHolDuty = calculateMonthSalary(USER_A, 3, 2026, {
    profile: baseProfile({ dearness_allowance: 1500 }),
    grade: baseGrade,
    attendance: [makeAtt(USER_A, '2026-03-26', 'holiday_duty')],
    overtime: [],
    holidayEvents: [festEvent],
  });
  assert.equal(salHolDuty.holidayDutyBonus, 350);
});

test('P451-D5-02: i18n retains ৳0/৳০ notice for present festival duty and adds distinct legacy bonus keys', () => {
  const en = JSON.parse(fs.readFileSync('src/i18n/en.json', 'utf8'));
  const bn = JSON.parse(fs.readFileSync('src/i18n/bn.json', 'utf8'));
  assert.ok(en.festivalDuty.unverifiedPayoutNotice.includes('৳0'));
  assert.ok(bn.festivalDuty.unverifiedPayoutNotice.includes('৳০'));
  assert.ok(en.festivalDuty.legacyBonusDistinctTitle);
  assert.ok(bn.festivalDuty.legacyBonusDistinctTitle);
  assert.ok(!en.festivalDuty.legacyBonusDistinctNotice.includes('৳0'));
  assert.ok(!bn.festivalDuty.legacyBonusDistinctNotice.includes('৳০'));
});

test('P451.1-D5-03: Unlinked legacy holiday_duty and friday_duty do not infer statutory Sec. 118(3) festival duty', () => {
  const unlinkedHoliday = classifyFestivalHolidayDutyProvenance({
    attendance: makeAtt(USER_A, '2026-03-18', 'holiday_duty'),
    holidayEvents: [],
  });
  assert.deepEqual(unlinkedHoliday, {
    isActiveFestivalHolidayEvent: false,
    hasLegacyOneDayBonus: true,
    isStatutorySec118ReviewRequired: false,
    statutoryCompensationStatus: 'NOT_APPLICABLE',
  });

  const unlinkedFriday = classifyFestivalHolidayDutyProvenance({
    attendance: makeAtt(USER_A, '2026-03-20', 'friday_duty'),
    holidayEvents: [],
  });
  assert.deepEqual(unlinkedFriday, {
    isActiveFestivalHolidayEvent: false,
    hasLegacyOneDayBonus: true,
    isStatutorySec118ReviewRequired: false,
    statutoryCompensationStatus: 'NOT_APPLICABLE',
  });

  // Existing legacy 1-day ((Basic+DA)/30) bonus formula remains unchanged for unlinked holiday_duty
  const salUnlinkedHoliday = calculateMonthSalary(USER_A, 3, 2026, {
    profile: baseProfile({ dearness_allowance: 1500 }),
    grade: baseGrade,
    attendance: [makeAtt(USER_A, '2026-03-18', 'holiday_duty')],
    overtime: [],
    holidayEvents: [],
  });
  assert.equal(salUnlinkedHoliday.festivalHolidayDutyDays, 0);
  assert.equal(salUnlinkedHoliday.holidayDutyBonus, 350);
});

test('P451.1-D5-04: Active festival holiday + friday_duty sets both flags unless general duty; cancelled event is ignored', () => {
  const activeFest: HolidayEvent = {
    id: 'h-fest-active',
    user_id: USER_A,
    date: '2026-03-26',
    name_en: 'Festival Day',
    name_bn: 'উৎসব ছুটি',
    event_type: 'festival_holiday',
    is_paid: true,
    effective_year: 2026,
    status: 'scheduled',
  };
  const cancelledFest: HolidayEvent = {
    ...activeFest,
    id: 'h-fest-cancelled',
    status: 'cancelled',
  };

  // Active festival holiday + non-general-duty friday_duty -> BOTH flags true
  const friOnFest = classifyFestivalHolidayDutyProvenance({
    attendance: makeAtt(USER_A, '2026-03-26', 'friday_duty'),
    holidayEvents: [activeFest],
  });
  assert.deepEqual(friOnFest, {
    isActiveFestivalHolidayEvent: true,
    hasLegacyOneDayBonus: true,
    isStatutorySec118ReviewRequired: true,
    statutoryCompensationStatus: 'UNVERIFIED',
  });

  // Active festival holiday + general_duty -> legacy bonus false, statutory review true
  const generalOnFest = classifyFestivalHolidayDutyProvenance({
    attendance: makeAtt(USER_A, '2026-03-26', 'friday_duty', { duty_type: 'general_duty' }),
    holidayEvents: [activeFest],
  });
  assert.deepEqual(generalOnFest, {
    isActiveFestivalHolidayEvent: true,
    hasLegacyOneDayBonus: false,
    isStatutorySec118ReviewRequired: true,
    statutoryCompensationStatus: 'UNVERIFIED',
  });

  // Cancelled festival holiday + holiday_duty -> NO statutory review, legacy bonus preserved
  const cancelledHolDuty = classifyFestivalHolidayDutyProvenance({
    attendance: makeAtt(USER_A, '2026-03-26', 'holiday_duty'),
    holidayEvents: [cancelledFest],
  });
  assert.deepEqual(cancelledHolDuty, {
    isActiveFestivalHolidayEvent: false,
    hasLegacyOneDayBonus: true,
    isStatutorySec118ReviewRequired: false,
    statutoryCompensationStatus: 'NOT_APPLICABLE',
  });

  // Cancelled festival holiday + present -> both false, NOT_APPLICABLE
  const cancelledPresent = classifyFestivalHolidayDutyProvenance({
    attendance: makeAtt(USER_A, '2026-03-26', 'present'),
    holidayEvents: [cancelledFest],
  });
  assert.deepEqual(cancelledPresent, {
    isActiveFestivalHolidayEvent: false,
    hasLegacyOneDayBonus: false,
    isStatutorySec118ReviewRequired: false,
    statutoryCompensationStatus: 'NOT_APPLICABLE',
  });

  // Holiday adjustment & absent -> both false, NOT_APPLICABLE
  assert.deepEqual(
    classifyFestivalHolidayDutyProvenance({
      attendance: makeAtt(USER_A, '2026-03-26', 'holiday_duty', { is_holiday_adjustment: true }),
      holidayEvents: [activeFest],
    }),
    {
      isActiveFestivalHolidayEvent: false,
      hasLegacyOneDayBonus: false,
      isStatutorySec118ReviewRequired: false,
      statutoryCompensationStatus: 'NOT_APPLICABLE',
    }
  );
  assert.deepEqual(
    classifyFestivalHolidayDutyProvenance({
      attendance: makeAtt(USER_A, '2026-03-26', 'absent'),
      holidayEvents: [activeFest],
    }),
    {
      isActiveFestivalHolidayEvent: false,
      hasLegacyOneDayBonus: false,
      isStatutorySec118ReviewRequired: false,
      statutoryCompensationStatus: 'NOT_APPLICABLE',
    }
  );
});

test('P451.1-D5-05: HistoryPage renders legacy and statutory Sec. 118(3) notices independently (never hiding either)', () => {
  const historySrc = fs.readFileSync('src/pages/HistoryPage.tsx', 'utf8');
  assert.ok(historySrc.includes('if (!prov.hasLegacyOneDayBonus && !prov.isStatutorySec118ReviewRequired)'));
  assert.ok(historySrc.includes('{prov.hasLegacyOneDayBonus && ('));
  assert.ok(historySrc.includes('data-notice-type="legacy-duty-bonus"'));
  assert.ok(historySrc.includes("t('festivalDuty.legacyBonusDistinctTitle')"));
  assert.ok(historySrc.includes("t('festivalDuty.legacyBonusDistinctNotice')"));
  assert.ok(historySrc.includes('{prov.isStatutorySec118ReviewRequired && ('));
  assert.ok(historySrc.includes('data-notice-type="statutory-sec118-unverified"'));
  assert.ok(historySrc.includes("t('festivalDuty.unverifiedPayoutTitle')"));
  assert.ok(historySrc.includes("t('festivalDuty.unverifiedPayoutNotice')"));
  // Confirm old mutually exclusive ternary pattern is gone
  assert.ok(!historySrc.includes("prov.hasLegacyOneDayBonus\n                    ? 'festivalDuty.legacyBonusDistinctTitle'"));
  assert.ok(!historySrc.includes("const titleKey = prov.hasLegacyOneDayBonus"));
});

// =============================================================================
// D6 — Deterministic Monthly PaySlip Reconciliation across Salary, Reports & Final Settlement
// =============================================================================

test('P451-D6-01: Identical duplicate PaySlips collapse safely and deterministically', () => {
  const s1 = makeSlip(USER_A, '2026-01', { id: 'slip-2' });
  const s2 = makeSlip(USER_A, '2026-01', { id: 'slip-1' });
  const r1 = reconcileMonthlyPaySlips([s1, s2], USER_A);
  const r2 = reconcileMonthlyPaySlips([s2, s1], USER_A);

  assert.equal(r1.hasConflict, false);
  assert.equal(r1.identicalDuplicatesCollapsed, 1);
  assert.equal(r1.resolvedByMonth.get('2026-01')?.id, 'slip-1');
  assert.equal(r2.resolvedByMonth.get('2026-01')?.id, 'slip-1');
  assert.equal(r1.lockedMonths.has('2026-01'), true);
});

test('P451-D6-02: Conflicting duplicates on any financial field or locked flag block selection, summing, averaging, and mutation', () => {
  const cases: Array<{ name: string; diff: Partial<PaySlip>; field: string }> = [
    { name: 'present_days', diff: { present_days: 22 }, field: 'present_days' },
    { name: 'net_salary', diff: { net_salary: 18500 }, field: 'net_salary' },
    { name: 'ot_amount_and_allowances', diff: { ot_amount: 1400, allowances: 300 }, field: 'ot_amount' },
    { name: 'locked_status', diff: { locked: false }, field: 'locked' },
  ];

  for (const c of cases) {
    const a = Object.freeze(makeSlip(USER_A, '2026-02', { id: 'slip-a' }));
    const b = Object.freeze(makeSlip(USER_A, '2026-02', { id: 'slip-b', ...c.diff }));
    const rFwd = reconcileMonthlyPaySlips([a, b], USER_A);
    const rRev = reconcileMonthlyPaySlips([b, a], USER_A);

    assert.equal(rFwd.hasConflict, true, c.name);
    assert.deepEqual(rFwd.conflictingMonths, ['2026-02'], c.name);
    assert.deepEqual(rRev.conflictingMonths, ['2026-02'], c.name);
    assert.equal(rFwd.resolvedByMonth.has('2026-02'), false, c.name);
    assert.equal(rFwd.lockedMonths.has('2026-02'), false, c.name);
    assert.ok(rFwd.conflictDetails[0].differingFields.includes(c.field as any), c.name);
    assert.deepEqual(rFwd.conflictDetails, rRev.conflictDetails, c.name);
  }
});

test('P451-D6-03: Cross-user PaySlips never cause false conflict', () => {
  const sA = makeSlip(USER_A, '2026-02', { net_salary: 17000 });
  const sB = makeSlip(USER_B, '2026-02', { net_salary: 25000 });
  const r = reconcileMonthlyPaySlips([sA, sB], USER_A);
  assert.equal(r.hasConflict, false);
  assert.equal(r.resolvedByMonth.get('2026-02')?.net_salary, 17000);
});

test('P451-D6-04: Salary, Reports (incl. CSV), and Final Settlement handle conflicting duplicates identically regardless of order', () => {
  const janOk = makeSlip(USER_A, '2026-01', { net_salary: 15000, ot_hours: 5, ot_amount: 500, allowances: 100 });
  const febA = Object.freeze(makeSlip(USER_A, '2026-02', { id: 'feb-1', net_salary: 17000, present_days: 25 }));
  const febB = Object.freeze(makeSlip(USER_A, '2026-02', { id: 'feb-2', net_salary: 19000, present_days: 26 }));

  const slipsFwd = [janOk, febA, febB];
  const slipsRev = [febB, janOk, febA];

  // Salary summaries
  const salFwd = buildPaySlipMonthSummaries({
    userId: USER_A,
    selectedYear: 2026,
    currentMonthYear: '2026-03',
    profile: baseProfile(),
    grade: baseGrade,
    attendance: [],
    overtime: [],
    paySlips: slipsFwd,
  });
  const salRev = buildPaySlipMonthSummaries({
    userId: USER_A,
    selectedYear: 2026,
    currentMonthYear: '2026-03',
    profile: baseProfile(),
    grade: baseGrade,
    attendance: [],
    overtime: [],
    paySlips: slipsRev,
  });
  const febSal = salFwd.find((r) => r.monthYear === '2026-02')!;
  assert.equal(febSal.hasConflict, true);
  assert.equal(febSal.isLocked, false);
  assert.equal(febSal.estimatedNet, null);
  assert.equal(febSal.savedSlip, undefined);
  assert.deepEqual(salFwd, salRev);

  // Yearly report + CSV
  const repFwd = buildYearlyReportData({
    userId: USER_A,
    year: 2026,
    profile: baseProfile(),
    grade: baseGrade,
    attendance: [],
    overtime: [],
    paySlips: slipsFwd,
    language: 'en',
  });
  const repRev = buildYearlyReportData({
    userId: USER_A,
    year: 2026,
    profile: baseProfile(),
    grade: baseGrade,
    attendance: [],
    overtime: [],
    paySlips: slipsRev,
    language: 'en',
  });
  assert.equal(repFwd.hasPaySlipConflict, true);
  assert.deepEqual(repFwd.paySlipConflictMonths, ['2026-02']);
  assert.equal(repFwd.totalEarned, 15000); // Only Jan included; Feb NOT picked/summed/averaged
  assert.equal(repFwd.months.find((m) => m.monthYear === '2026-02')?.hasConflict, true);
  assert.deepEqual(repFwd, repRev);

  const csv = generateYearlyReportCsv(repFwd, {
    workerName: 'Worker P451',
    workerId: 'W-451',
    companyName: 'Test Factory',
    branch: 'Main',
  });
  assert.ok(csv.includes('PaySlip Conflict'));

  // Final settlement reconciliation
  const setFwd = reconcileAppDataForSettlement({
    userId: USER_A,
    profile: baseProfile({ join_date: '2026-01-01' }),
    grade: baseGrade,
    joinDate: '2026-01-01',
    separationDate: '2026-03-31',
    attendance: [],
    overtime: [],
    leaves: [],
    paySlips: slipsFwd,
  });
  const setRev = reconcileAppDataForSettlement({
    userId: USER_A,
    profile: baseProfile({ join_date: '2026-01-01' }),
    grade: baseGrade,
    joinDate: '2026-01-01',
    separationDate: '2026-03-31',
    attendance: [],
    overtime: [],
    leaves: [],
    paySlips: slipsRev,
  });
  assert.equal(setFwd.hasPaySlipConflict, true);
  assert.deepEqual(setFwd.paySlipConflictMonths, ['2026-02']);
  assert.equal(setFwd.unpaid.paidMonthsExcludedCount, 1); // Only Jan counted as locked paid month
  assert.equal(setFwd.unpaid.unpaidMonthCount, 0); // Conflicted Feb NOT fabricated as unpaid
  assert.deepEqual(setFwd.paySlipConflictDetails, setRev.paySlipConflictDetails);
  assert.equal(setFwd.earnedLeave.hasDuplicateMonthConflict, true);
});
