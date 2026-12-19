import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deduplicateAttendanceByDate,
  deduplicateOvertimeByDate,
  matchesScopedUser,
  normalizeOwnerId,
  resolveLegacyRecordsOwnership,
  roundCurrency,
  selectAuthoritativeRecord,
} from './salaryCore';
import {
  buildPaySlipMonthSummaries,
  calculateMonthSalary,
} from './salaryEngine';
import {
  calculateLifetimeOtHours,
  calculateLifetimeOtSummary,
  calculateMonthlyPayroll,
  calculatePresentDaysForMonth,
  countCompletedHolidayAdjustments,
} from './calculations';
import { buildYearlyReportData } from './yearlyReportEngine';
import { reconcileAppDataForSettlement } from './finalSettlementEngine';
import { sanitizeAndMigrateLegacyState } from './authSessionHelpers';
import { validateAndBuildMonthlyPreview } from './calculatorPreview';
import { RMG_2026_GRADES } from '../data/rmgReference';
import type {
  AttendanceRecord,
  HolidayEvent,
  LeaveRequest,
  OvertimeRecord,
  PaySlip,
  WageGrade,
  WorkerProfile,
} from '../types/rmg';

const grade4: WageGrade = RMG_2026_GRADES[3]; // Gross 17000, Basic 9180, OT rate 88.27

const profileB: WorkerProfile = {
  id: 'user-b',
  full_name: 'User B',
  company_id: 'c1',
  branch: 'Unit-2',
  worker_id: 'RMG-B',
  join_date: '2024-01-01',
  grade_id: 'grade-4',
  wage_schedule_id: 'rmg-2026',
  base_salary: 17000,
  custom_ot_rate: null,
  attendance_bonus: 500,
  target_bonus: 0,
  festival_bonus: 9180,
  dearness_allowance: 0,
  snack_bill_rate: 40,
  night_bill_rate: 100,
};

function makeLeave(overrides: Partial<LeaveRequest> & Pick<LeaveRequest, 'id' | 'user_id' | 'leave_type' | 'start_date' | 'end_date'>): LeaveRequest {
  return {
    total_days: 1,
    reason: 'Personal',
    status: 'approved',
    ...overrides,
  };
}

// 1. Cross-user attendance isolation
test('P2.1-01: User A attendance cannot affect User B in any monthly, helper, or settlement path', () => {
  const mixedAttendance: AttendanceRecord[] = [
    { id: 'a-1', user_id: 'user-a', date: '2026-12-01', status: 'absent', note: '', is_holiday_adjustment: false },
    { id: 'a-2', user_id: 'user-a', date: '2026-12-02', status: 'friday_duty', note: '', is_holiday_adjustment: false },
    { id: 'a-3', user_id: 'user-a', date: '2026-12-03', status: 'holiday_duty', note: '', is_holiday_adjustment: true },
    { id: 'b-1', user_id: 'user-b', date: '2026-12-01', status: 'present', note: '', is_holiday_adjustment: false },
  ];

  const engine = calculateMonthSalary('user-b', 12, 2026, {
    profile: profileB,
    grade: grade4,
    attendance: mixedAttendance,
    overtime: [],
  });
  assert.equal(engine.presentDays, 1);
  assert.equal(engine.absentDays, 0);
  assert.equal(engine.holidayDutyBonus, 0);
  assert.equal(engine.absenceDeduction, 0);
  assert.equal(engine.netPay, 17000);
  assert.ok(engine.validationWarnings.includes('unowned_records_excluded'));

  const wrapper = calculateMonthlyPayroll({
    monthYear: '2026-12',
    userId: 'user-b',
    profile: profileB,
    grade: grade4,
    attendance: mixedAttendance,
    overtime: [],
  });
  assert.equal(wrapper.netSalary, engine.netPay);
  assert.equal(wrapper.presentDays, 1);
  assert.equal(wrapper.absentDays, 0);

  assert.equal(calculatePresentDaysForMonth(mixedAttendance, '2026-12', 'user-b'), 1);
  assert.equal(countCompletedHolidayAdjustments(mixedAttendance, '2026-12', 'user-b'), 0);

  const recon = reconcileAppDataForSettlement({
    userId: 'user-b',
    joinDate: '2026-12-01',
    separationDate: '2026-12-31',
    profile: profileB,
    grade: grade4,
    attendance: mixedAttendance,
    overtime: [],
    leaves: [],
    paySlips: [],
  });
  assert.equal(recon.lifetimeStats.presentDays, 1);
  const dec = recon.unpaid.unpaidMonths.find((m) => m.monthYear === '2026-12')!;
  assert.equal(dec.absentDays, 0);
  assert.equal(dec.holidayDutyBonus, 0);
});

// 2. Cross-user overtime isolation
test('P2.1-02: User A overtime cannot affect User B in engine, lifetime OT helpers, reports, or settlement', () => {
  const mixedOt: OvertimeRecord[] = [
    { id: 'oa-1', user_id: 'user-a', date: '2026-12-01', hours: 8, snack_bill: true, night_bill: true, calculated_amount: 0 },
    { id: 'ob-1', user_id: 'user-b', date: '2026-12-02', hours: 2, snack_bill: false, night_bill: false, calculated_amount: 0 },
  ];

  const engine = calculateMonthSalary('user-b', 12, 2026, {
    profile: profileB,
    grade: grade4,
    attendance: [],
    overtime: mixedOt,
  });
  assert.equal(engine.otHours, 2);
  assert.equal(engine.snackBillCount, 0);
  assert.equal(engine.nightBillCount, 0);
  assert.equal(engine.otAmount, roundCurrency(2 * 88.27));
  assert.ok(engine.validationWarnings.includes('unowned_records_excluded'));

  assert.equal(calculateLifetimeOtHours(mixedOt, 'user-b'), 2);
  const lifetime = calculateLifetimeOtSummary({
    overtime: mixedOt,
    userId: 'user-b',
    hourlyOtRate: 88.27,
  });
  assert.equal(lifetime.totalHours, 2);
  assert.equal(lifetime.snackCount, 0);
  assert.equal(lifetime.nightCount, 0);

  const reportRow = buildYearlyReportData({
    userId: 'user-b',
    year: 2026,
    profile: profileB,
    grade: grade4,
    attendance: [],
    overtime: mixedOt,
    paySlips: [],
    language: 'en',
  }).months.find((m) => m.monthYear === '2026-12')!;
  assert.equal(reportRow.otHours, 2);

  const recon = reconcileAppDataForSettlement({
    userId: 'user-b',
    joinDate: '2026-12-01',
    separationDate: '2026-12-31',
    profile: profileB,
    grade: grade4,
    attendance: [],
    overtime: mixedOt,
    leaves: [],
    paySlips: [],
  });
  assert.equal(recon.lifetimeStats.totalOtHours, 2);
  assert.equal(recon.lifetimeStats.snackCount, 0);
  assert.equal(recon.lifetimeStats.nightCount, 0);
});

// 3. Cross-user leave isolation
test('P2.1-03: User A paid/unpaid leave and holidays cannot affect User B calculations', () => {
  const mixedLeaves: LeaveRequest[] = [
    makeLeave({ id: 'la-1', user_id: 'user-a', leave_type: 'unpaid', start_date: '2026-12-10', end_date: '2026-12-12' }),
    makeLeave({ id: 'la-2', user_id: 'user-a', leave_type: 'casual', start_date: '2026-12-15', end_date: '2026-12-15' }),
    makeLeave({ id: 'lb-1', user_id: 'user-b', leave_type: 'unpaid', start_date: '2026-12-20', end_date: '2026-12-20' }),
  ];
  const mixedHolidays: HolidayEvent[] = [
    {
      id: 'ha-1',
      user_id: 'user-a',
      date: '2026-12-16',
      name_en: 'Festival A',
      name_bn: 'উৎসব এ',
      event_type: 'festival_holiday',
      is_paid: true,
      effective_year: 2026,
      status: 'active',
    },
  ];
  const attB: AttendanceRecord[] = [
    { id: 'hb-1', user_id: 'user-b', date: '2026-12-16', status: 'holiday_duty', note: '', is_holiday_adjustment: false },
  ];

  const engine = calculateMonthSalary('user-b', 12, 2026, {
    profile: profileB,
    grade: grade4,
    attendance: attB,
    overtime: [],
    leaves: mixedLeaves,
    holidayEvents: mixedHolidays,
  });
  assert.equal(engine.unpaidLeaveDays, 1);
  assert.equal(engine.paidLeaveDays, 0);
  assert.equal(engine.unpaidLeaveDeduction, 306);
  assert.equal(engine.festivalHolidayDutyDays, 0);

  const recon = reconcileAppDataForSettlement({
    userId: 'user-b',
    joinDate: '2026-12-01',
    separationDate: '2026-12-31',
    profile: profileB,
    grade: grade4,
    attendance: attB,
    overtime: [],
    leaves: mixedLeaves,
    paySlips: [],
  });
  const dec = recon.unpaid.unpaidMonths.find((m) => m.monthYear === '2026-12')!;
  assert.equal(dec.paidApprovedLeaveDays, 0);
});

// 4. Cross-user locked payslip isolation
test('P2.1-04: User A locked PaySlip never leaks into User B summaries, reports, or settlement', () => {
  const slipA: PaySlip = {
    id: 'ps-a',
    user_id: 'user-a',
    month_year: '2026-11',
    basic_salary: 25000,
    ot_amount: 4000,
    allowances: 500,
    festival_bonus: 0,
    attendance_bonus: 1000,
    deductions: 0,
    net_salary: 30500,
    present_days: 26,
    ot_hours: 40,
    locked: true,
  };

  const summariesB = buildPaySlipMonthSummaries({
    userId: 'user-b',
    selectedYear: 2026,
    currentMonthYear: '2026-12',
    profile: profileB,
    grade: grade4,
    attendance: [],
    overtime: [],
    paySlips: [slipA],
  });
  const novB = summariesB.find((s) => s.monthYear === '2026-11')!;
  assert.equal(novB.hasData, false);
  assert.equal(novB.isLocked, false);
  assert.equal(novB.estimatedNet, null);

  const reportB = buildYearlyReportData({
    userId: 'user-b',
    year: 2026,
    profile: profileB,
    grade: grade4,
    attendance: [],
    overtime: [],
    paySlips: [slipA],
    language: 'en',
  });
  assert.equal(reportB.hasAnyData, false);
  assert.equal(reportB.totalEarned, 0);

  const reconB = reconcileAppDataForSettlement({
    userId: 'user-b',
    joinDate: '2026-11-01',
    separationDate: '2026-11-30',
    profile: profileB,
    grade: grade4,
    attendance: [],
    overtime: [],
    leaves: [],
    paySlips: [slipA],
  });
  assert.equal(reconB.unpaid.paidMonthsExcludedCount, 0);
  assert.equal(reconB.lifetimeStats.presentDays, 0);
});

// 5. Missing / null / invalid user ownership + safe legacy migration quarantine
test('P2.1-05: Missing, null, undefined, whitespace, and sentinel user_id values are strictly rejected and legacy migration quarantines foreign rows without deleting', () => {
  assert.equal(normalizeOwnerId(''), null);
  assert.equal(normalizeOwnerId('   '), null);
  assert.equal(normalizeOwnerId(null), null);
  assert.equal(normalizeOwnerId(undefined), null);
  assert.equal(normalizeOwnerId('null'), null);
  assert.equal(normalizeOwnerId('undefined'), null);
  assert.equal(normalizeOwnerId(12345), null);
  assert.equal(normalizeOwnerId(' user-b '), 'user-b');

  assert.equal(matchesScopedUser(undefined, 'user-b'), false);
  assert.equal(matchesScopedUser(null, 'user-b'), false);
  assert.equal(matchesScopedUser('', 'user-b'), false);
  assert.equal(matchesScopedUser('   ', 'user-b'), false);
  assert.equal(matchesScopedUser('null', 'user-b'), false);
  assert.equal(matchesScopedUser('user-b', ''), false);
  assert.equal(matchesScopedUser('user-b', null), false);
  assert.equal(matchesScopedUser('user-a', 'user-b'), false);
  assert.equal(matchesScopedUser('user-b', 'user-b'), true);

  const malformedAtt = [
    { id: 'm1', user_id: '' as string, date: '2026-12-01', status: 'absent', note: '', is_holiday_adjustment: false },
    { id: 'm2', user_id: null as unknown as string, date: '2026-12-02', status: 'absent', note: '', is_holiday_adjustment: false },
    { id: 'm3', user_id: undefined as unknown as string, date: '2026-12-03', status: 'friday_duty', note: '', is_holiday_adjustment: false },
    { id: 'm4', user_id: 'undefined', date: '2026-12-04', status: 'absent', note: '', is_holiday_adjustment: false },
  ] as AttendanceRecord[];

  const engine = calculateMonthSalary('user-b', 12, 2026, {
    profile: profileB,
    grade: grade4,
    attendance: malformedAtt,
    overtime: [
      { id: 'om1', user_id: '', date: '2026-12-01', hours: 5, snack_bill: true, night_bill: true, calculated_amount: 0 },
    ],
    leaves: [
      makeLeave({ id: 'lm1', user_id: '' as string, leave_type: 'unpaid', start_date: '2026-12-05', end_date: '2026-12-05' }),
    ],
  });
  assert.equal(engine.presentDays, 0);
  assert.equal(engine.absentDays, 0);
  assert.equal(engine.otHours, 0);
  assert.equal(engine.unpaidLeaveDays, 0);
  assert.equal(engine.netPay, 17000);
  assert.ok(engine.validationWarnings.includes('unowned_records_excluded'));

  // Empty target userId also yields zero matched records
  const emptyTarget = calculateMonthSalary('', 12, 2026, {
    profile: { ...profileB, id: '' },
    grade: grade4,
    attendance: [{ id: 'b-1', user_id: 'user-b', date: '2026-12-01', status: 'absent', note: '', is_holiday_adjustment: false }],
    overtime: [],
  });
  assert.equal(emptyTarget.absentDays, 0);

  // Safe legacy ownership resolution binds missing user_id to verified owner and quarantines foreign rows
  const resolved = resolveLegacyRecordsOwnership(
    [
      { id: 'leg-1', user_id: undefined, date: '2026-12-01' },
      { id: 'leg-2', user_id: 'user-b', date: '2026-12-02' },
      { id: 'for-1', user_id: 'user-a', date: '2026-12-03' },
    ],
    'user-b'
  );
  assert.equal(resolved.owned.length, 2);
  assert.equal(resolved.owned[0].user_id, 'user-b');
  assert.equal(resolved.owned[1].user_id, 'user-b');
  assert.equal(resolved.quarantined.length, 1);
  assert.equal(resolved.quarantined[0].user_id, 'user-a');

  // Legacy state migration quarantines foreign records while keeping owner's legacy rows intact
  const mig = sanitizeAndMigrateLegacyState({
    user: { id: 'user-b', email: 'b@example.com', role: 'worker', language_pref: 'en' },
    attendance: [
      { id: 'l1', date: '2026-12-01', status: 'present', note: '', is_holiday_adjustment: false },
      { id: 'l2', user_id: 'user-a', date: '2026-12-02', status: 'absent', note: '', is_holiday_adjustment: false },
    ],
    overtime: [
      { id: 'o1', user_id: null, date: '2026-12-01', hours: 2, snack_bill: false, night_bill: false, calculated_amount: 0 },
      { id: 'o2', user_id: 'user-a', date: '2026-12-02', hours: 4, snack_bill: true, night_bill: true, calculated_amount: 0 },
    ],
  });
  assert.equal(mig.quarantinedRecordCount, 2);
  assert.equal(mig.migratedUserCache?.state.attendance.length, 1);
  assert.equal(mig.migratedUserCache?.state.attendance[0].user_id, 'user-b');
  assert.equal(mig.migratedUserCache?.state.overtime.length, 1);
  assert.equal(mig.migratedUserCache?.state.overtime[0].user_id, 'user-b');
});

// 6. Deterministic duplicate record selection regardless of array ordering
test('P2.1-06: Duplicate attendance and OT deduplication is strictly order-independent across updated_at, created_at, and fallback', () => {
  // Case A: updated_at wins regardless of order
  const attOld: AttendanceRecord = {
    id: 'z-old',
    user_id: 'user-b',
    date: '2026-12-01',
    status: 'absent',
    note: 'old',
    is_holiday_adjustment: false,
    updated_at: '2026-12-01T10:00:00Z',
  };
  const attNew: AttendanceRecord = {
    id: 'a-new',
    user_id: 'user-b',
    date: '2026-12-01',
    status: 'present',
    note: 'new',
    is_holiday_adjustment: false,
    updated_at: '2026-12-01T12:00:00Z',
  };
  assert.equal(deduplicateAttendanceByDate([attOld, attNew]).get('2026-12-01')?.id, 'a-new');
  assert.equal(deduplicateAttendanceByDate([attNew, attOld]).get('2026-12-01')?.id, 'a-new');

  // Case B: created_at wins when updated_at absent
  const otEarly: OvertimeRecord = {
    id: 'o-z',
    user_id: 'user-b',
    date: '2026-12-02',
    hours: 2,
    snack_bill: false,
    night_bill: false,
    calculated_amount: 0,
    created_at: '2026-12-02T08:00:00Z',
  };
  const otLate: OvertimeRecord = {
    id: 'o-a',
    user_id: 'user-b',
    date: '2026-12-02',
    hours: 4,
    snack_bill: true,
    night_bill: false,
    calculated_amount: 0,
    created_at: '2026-12-02T20:00:00Z',
  };
  assert.equal(deduplicateOvertimeByDate([otEarly, otLate]).get('2026-12-02')?.id, 'o-a');
  assert.equal(deduplicateOvertimeByDate([otLate, otEarly]).get('2026-12-02')?.id, 'o-a');

  // Case C: No timestamps -> deterministic canonical fallback produces identical output in BOTH orders
  const otNoTs1: OvertimeRecord = {
    id: 'dup-1',
    user_id: 'user-b',
    date: '2026-12-03',
    hours: 2,
    snack_bill: true,
    night_bill: false,
    calculated_amount: 0,
  };
  const otNoTs2: OvertimeRecord = {
    id: 'dup-2',
    user_id: 'user-b',
    date: '2026-12-03',
    hours: 3,
    snack_bill: true,
    night_bill: true,
    calculated_amount: 0,
  };
  const runAB = calculateMonthSalary('user-b', 12, 2026, {
    profile: profileB,
    grade: grade4,
    attendance: [],
    overtime: [otNoTs1, otNoTs2],
  });
  const runBA = calculateMonthSalary('user-b', 12, 2026, {
    profile: profileB,
    grade: grade4,
    attendance: [],
    overtime: [otNoTs2, otNoTs1],
  });
  assert.deepEqual(runAB, runBA);
  assert.equal(runAB.snackBillCount, 1);
  assert.equal(runAB.nightBillCount, 1);
  assert.equal(selectAuthoritativeRecord(otNoTs1, otNoTs2).id, 'dup-2');
  assert.equal(selectAuthoritativeRecord(otNoTs2, otNoTs1).id, 'dup-2');

  // Same order independence in lifetime summary
  const lifeAB = calculateLifetimeOtSummary({ overtime: [otNoTs1, otNoTs2], userId: 'user-b', hourlyOtRate: 88.27 });
  const lifeBA = calculateLifetimeOtSummary({ overtime: [otNoTs2, otNoTs1], userId: 'user-b', hourlyOtRate: 88.27 });
  assert.deepEqual(lifeAB, lifeBA);
});

// 7. Impossible monthly attendance combinations in Calculator preview
test('P2.1-07: Impossible or malformed Calculator monthly inputs return valid=false and null estimate', () => {
  const base = {
    previewMonthYear: '2026-04', // 30 days
    presentDaysInput: '26',
    absentDaysInput: '0',
    fridayDaysInput: '0',
    monthlyOtInput: '40',
    snackCountInput: '10',
    nightCountInput: '0',
    extraBonusInput: '0',
    advanceInput: '0',
    includeFestivalBonus: false,
    profile: profileB,
    grade: grade4,
    basicWage: 9180,
    grossSalary: 17000,
    dearnessAllowance: 0,
    snackRate: 40,
    nightRate: 100,
    festivalBonus: 9180,
  };

  // present + absent = 31 > 30 (April)
  const overMonth = validateAndBuildMonthlyPreview({ ...base, presentDaysInput: '26', absentDaysInput: '5' });
  assert.equal(overMonth.valid, false);
  assert.equal(overMonth.summary, null);
  assert.ok(overMonth.errors.includes('days_exceed_calendar_month'));

  // friday > present
  const friOver = validateAndBuildMonthlyPreview({ ...base, presentDaysInput: '3', fridayDaysInput: '4' });
  assert.equal(friOver.valid, false);
  assert.equal(friOver.summary, null);
  assert.ok(friOver.errors.includes('friday_exceeds_present'));

  // negative input
  const neg = validateAndBuildMonthlyPreview({ ...base, absentDaysInput: '-1' });
  assert.equal(neg.valid, false);
  assert.ok(neg.errors.includes('negative_value'));

  // malformed / NaN / Infinity
  const nanVal = validateAndBuildMonthlyPreview({ ...base, monthlyOtInput: 'abc' });
  assert.equal(nanVal.valid, false);
  assert.ok(nanVal.errors.includes('invalid_number'));

  const infVal = validateAndBuildMonthlyPreview({ ...base, monthlyOtInput: Number.POSITIVE_INFINITY });
  assert.equal(infVal.valid, false);
  assert.ok(infVal.errors.includes('invalid_number'));

  // non-integer day count
  const fracDay = validateAndBuildMonthlyPreview({ ...base, presentDaysInput: '25.5' });
  assert.equal(fracDay.valid, false);
  assert.ok(fracDay.errors.includes('non_integer_days'));

  // snack/night > days in month
  const tooManySnacks = validateAndBuildMonthlyPreview({ ...base, snackCountInput: '31' });
  assert.equal(tooManySnacks.valid, false);
  assert.ok(tooManySnacks.errors.includes('snack_exceeds_month_days'));

  const tooManyNights = validateAndBuildMonthlyPreview({ ...base, nightCountInput: '31' });
  assert.equal(tooManyNights.valid, false);
  assert.ok(tooManyNights.errors.includes('night_exceeds_month_days'));

  // monthly OT > 16 * calendarDays (480h in 30-day April)
  const tooMuchOt = validateAndBuildMonthlyPreview({ ...base, monthlyOtInput: '481' });
  assert.equal(tooMuchOt.valid, false);
  assert.ok(tooMuchOt.errors.includes('ot_exceeds_month_capacity'));
});

// 8. Valid 28, 29, 30, and 31-day month boundary inputs
test('P2.1-08: Calculator preview enforces exact 28, 29, 30, and 31 calendar-day bounds', () => {
  const cases = [
    { month: '2026-02', days: 28 },
    { month: '2024-02', days: 29 },
    { month: '2026-04', days: 30 },
    { month: '2026-01', days: 31 },
  ];

  for (const c of cases) {
    const exactOk = validateAndBuildMonthlyPreview({
      previewMonthYear: c.month,
      presentDaysInput: c.days,
      absentDaysInput: 0,
      fridayDaysInput: 0,
      monthlyOtInput: 0,
      snackCountInput: 0,
      nightCountInput: 0,
      extraBonusInput: 0,
      advanceInput: 0,
      includeFestivalBonus: false,
      profile: profileB,
      grade: grade4,
      basicWage: 9180,
      grossSalary: 17000,
      dearnessAllowance: 0,
      snackRate: 40,
      nightRate: 100,
      festivalBonus: 9180,
    });
    assert.equal(exactOk.valid, true, `${c.month} exact ${c.days} days should be valid`);
    assert.equal(exactOk.calendarDaysInMonth, c.days);
    assert.equal(exactOk.summary?.presentDays, c.days);

    const overOne = validateAndBuildMonthlyPreview({
      previewMonthYear: c.month,
      presentDaysInput: c.days,
      absentDaysInput: 1,
      fridayDaysInput: 0,
      monthlyOtInput: 0,
      snackCountInput: 0,
      nightCountInput: 0,
      extraBonusInput: 0,
      advanceInput: 0,
      includeFestivalBonus: false,
      profile: profileB,
      grade: grade4,
      basicWage: 9180,
      grossSalary: 17000,
      dearnessAllowance: 0,
      snackRate: 40,
      nightRate: 100,
      festivalBonus: 9180,
    });
    assert.equal(overOne.valid, false, `${c.month} ${c.days + 1} days must fail`);
    assert.ok(overOne.errors.includes('days_exceed_calendar_month'));
  }
});

// 9. Monthly OT > 16h with valid daily chunking & accurate snack/night bills
test('P2.1-09: Calculator preview splits monthly OT > 16h accurately without clipping or losing bills', () => {
  const res = validateAndBuildMonthlyPreview({
    previewMonthYear: '2026-02', // 28 days (max 448h OT)
    presentDaysInput: 26,
    absentDaysInput: 0,
    fridayDaysInput: 2,
    monthlyOtInput: 100, // 6*16 + 4 = 100h across 7 valid Feb dates
    snackCountInput: 12,
    nightCountInput: 5,
    extraBonusInput: 200,
    advanceInput: 500,
    includeFestivalBonus: true,
    profile: profileB,
    grade: grade4,
    basicWage: 9180,
    grossSalary: 17000,
    dearnessAllowance: 0,
    snackRate: 40,
    nightRate: 100,
    festivalBonus: 9180,
  });

  assert.equal(res.valid, true);
  assert.ok(res.summary);
  assert.equal(res.summary!.otHours, 100);
  assert.equal(res.summary!.otPay, roundCurrency(100 * 88.27)); // 8827
  assert.equal(res.summary!.snackNightPay, 12 * 40 + 5 * 100); // 980
  assert.equal(res.summary!.holidayDutyPay, 2 * 306); // 612
  assert.equal(res.summary!.attendanceBonus, 500);
  assert.equal(res.summary!.extraBonus, 200);
  assert.equal(res.summary!.festivalBonus, 9180);
  assert.equal(res.summary!.totalDeductions, 500);
  assert.equal(res.summary!.netSalary, roundCurrency(17000 + 8827 + 980 + 612 + 500 + 200 + 9180 - 500));
});

// 10. Parity + locked snapshot immutability under profile change
test('P2.1-10: Parity and locked PaySlip immutability hold strictly under profile/grade change', () => {
  const locked: PaySlip = {
    id: 'ps-b-2025-12',
    user_id: 'user-b',
    month_year: '2025-12',
    basic_salary: 12500,
    ot_amount: 1288.4,
    allowances: 400,
    attendance_bonus: 300,
    target_bonus: 0,
    festival_bonus: 0,
    deductions: 0,
    net_salary: 14488.4,
    present_days: 26,
    absent_days: 0,
    ot_hours: 20,
    locked: true,
  };

  const raisedProfile: WorkerProfile = { ...profileB, base_salary: 28000, attendance_bonus: 1500 };
  const sum = buildPaySlipMonthSummaries({
    userId: 'user-b',
    selectedYear: 2025,
    currentMonthYear: '2026-12',
    profile: raisedProfile,
    grade: grade4,
    attendance: [{ id: 'a1', user_id: 'user-b', date: '2025-12-01', status: 'absent', note: '', is_holiday_adjustment: false }],
    overtime: [],
    paySlips: [locked],
  }).find((s) => s.monthYear === '2025-12')!;

  const rep = buildYearlyReportData({
    userId: 'user-b',
    year: 2025,
    profile: raisedProfile,
    grade: grade4,
    attendance: [{ id: 'a1', user_id: 'user-b', date: '2025-12-01', status: 'absent', note: '', is_holiday_adjustment: false }],
    overtime: [],
    paySlips: [locked],
    language: 'bn',
  }).months.find((m) => m.monthYear === '2025-12')!;

  assert.equal(sum.isLocked, true);
  assert.equal(sum.estimatedNet, 14488.4);
  assert.equal(sum.otHours, 20);
  assert.equal(rep.isLocked, true);
  assert.equal(rep.netSalary, 14488.4);
  assert.equal(rep.otHours, 20);
});
