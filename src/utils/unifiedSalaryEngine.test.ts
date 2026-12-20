import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPaySlipMonthSummaries,
  calculateMonthSalary,
} from './salaryEngine';
import {
  calculateDailyOtAmount,
  calculateLifetimeOtSummary,
  calculateMonthlyPayroll,
  calculatePresentDaysForMonth,
} from './calculations';
import {
  getDaysInCalendarMonth,
  roundCurrency,
} from './salaryCore';
import { buildYearlyReportData } from './yearlyReportEngine';
import { OFFICIAL_2023_GRADES, RMG_2026_GRADES } from '../data/rmgReference';
import type {
  AttendanceRecord,
  HolidayEvent,
  LeaveRequest,
  OvertimeRecord,
  PaySlip,
  WageGrade,
  WorkerProfile,
} from '../types/rmg';

const grade4_2026: WageGrade = RMG_2026_GRADES[3]; // Gross 17000, Basic 9180, HR 4590, Med 900, Conv 600, Food 1730
const grade4_2023: WageGrade = OFFICIAL_2023_GRADES[3]; // Gross 12500, Basic 6700

const baseProfile: WorkerProfile = {
  id: 'u1',
  full_name: 'Karim Uddin',
  company_id: 'c1',
  branch: 'Ashulia Plant',
  worker_id: 'RMG-1001',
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

function makePresentDays(userId: string, monthYear: string, count: number, startDay = 1): AttendanceRecord[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `att-${monthYear}-${startDay + i}`,
    user_id: userId,
    date: `${monthYear}-${String(startDay + i).padStart(2, '0')}`,
    status: 'present',
    note: '',
    is_holiday_adjustment: false,
  }));
}

function makeLeave(overrides: Partial<LeaveRequest> & Pick<LeaveRequest, 'id' | 'leave_type' | 'start_date' | 'end_date'>): LeaveRequest {
  return {
    user_id: 'u1',
    total_days: 1,
    reason: 'Test leave',
    status: 'approved',
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

// Scenario 1: Full attendance month (26 present, 0 absent -> bonus earned)
test('S01: Full attendance month (26 present, 0 absent) grants attendance bonus', () => {
  const attendance = makePresentDays('u1', '2026-12', 26);
  const res = calculateMonthSalary('u1', 12, 2026, {
    profile: baseProfile,
    grade: grade4_2026,
    attendance,
    overtime: [],
  });
  assert.equal(res.presentDays, 26);
  assert.equal(res.absentDays, 0);
  assert.equal(res.attendanceBonusEligible, true);
  assert.equal(res.attendanceBonus, 500);
  assert.equal(res.deductions, 0);
  assert.equal(res.netPay, 17500);
});

// Scenario 2: Month with ordinary absence (basic/30 deduction + bonus forfeited)
test('S02: Ordinary absence deducts basic/30 and forfeits attendance bonus', () => {
  const attendance: AttendanceRecord[] = [
    ...makePresentDays('u1', '2026-12', 25, 1),
    { id: 'abs-1', user_id: 'u1', date: '2026-12-26', status: 'absent', note: 'Absent', is_holiday_adjustment: false },
  ];
  const res = calculateMonthSalary('u1', 12, 2026, {
    profile: baseProfile,
    grade: grade4_2026,
    attendance,
    overtime: [],
  });
  assert.equal(res.absentDays, 1);
  assert.equal(res.attendanceBonusEligible, false);
  assert.equal(res.attendanceBonus, 0);
  assert.equal(res.absenceDeduction, 306); // 9180 / 30 = 306 exact
  assert.equal(res.netPay, 16694);
});

// Scenario 3: Month with paid leave (no deduction, paidLeaveDays counted)
test('S03: Paid leave causes zero deduction and counts paidLeaveDays', () => {
  const attendance = makePresentDays('u1', '2026-12', 26);
  const leaves = [
    makeLeave({ id: 'lv1', leave_type: 'casual', start_date: '2026-12-27', end_date: '2026-12-28', total_days: 2 }),
  ];
  const res = calculateMonthSalary('u1', 12, 2026, {
    profile: baseProfile,
    grade: grade4_2026,
    attendance,
    overtime: [],
    leaves,
  });
  assert.equal(res.paidLeaveDays, 2);
  assert.equal(res.unpaidLeaveDays, 0);
  assert.equal(res.unpaidLeaveDeduction, 0);
  assert.equal(res.netPay, 17500);
});

// Scenario 4: Month with unpaid leave (basic/30 LWP deduction)
test('S04: Unpaid leave deducts basic/30 per day as LWP', () => {
  const attendance = makePresentDays('u1', '2026-12', 26);
  const leaves = [
    makeLeave({ id: 'lv-u1', leave_type: 'unpaid', start_date: '2026-12-27', end_date: '2026-12-28', total_days: 2 }),
  ];
  const res = calculateMonthSalary('u1', 12, 2026, {
    profile: baseProfile,
    grade: grade4_2026,
    attendance,
    overtime: [],
    leaves,
  });
  assert.equal(res.unpaidLeaveDays, 2);
  assert.equal(res.unpaidLeaveDeduction, 612); // (9180 / 30) * 2
  assert.equal(res.deductions, 612);
  assert.equal(res.netPay, 16888);
});

// Scenario 5: Month with both paid and unpaid leave (including half-day)
test('S05: Mixed paid and unpaid leave (including half-day unpaid) calculates accurately', () => {
  const attendance = makePresentDays('u1', '2026-12', 26);
  const leaves = [
    makeLeave({ id: 'lv-p', leave_type: 'sick', start_date: '2026-12-27', end_date: '2026-12-27', total_days: 1 }),
    makeLeave({
      id: 'lv-u',
      leave_type: 'unpaid',
      start_date: '2026-12-28',
      end_date: '2026-12-28',
      day_portion: 'first_half',
      total_days: 0.5,
    }),
  ];
  const res = calculateMonthSalary('u1', 12, 2026, {
    profile: baseProfile,
    grade: grade4_2026,
    attendance,
    overtime: [],
    leaves,
  });
  assert.equal(res.paidLeaveDays, 1);
  assert.equal(res.unpaidLeaveDays, 0.5);
  assert.equal(res.unpaidLeaveDeduction, 153); // (9180 / 30) * 0.5
  assert.equal(res.netPay, 17347);
});

// Scenario 6: Month with overtime ((basic + DA) / 208 * 2)
test('S06: Overtime uses (basic + dearnessAllowance) / 208 * 2 statutory formula', () => {
  const profileWithDA: WorkerProfile = { ...baseProfile, dearness_allowance: 500 };
  const ot: OvertimeRecord[] = [
    { id: 'o1', user_id: 'u1', date: '2026-12-01', hours: 4, snack_bill: false, night_bill: false, calculated_amount: 0 },
  ];
  const res = calculateMonthSalary('u1', 12, 2026, {
    profile: profileWithDA,
    grade: grade4_2026,
    attendance: makePresentDays('u1', '2026-12', 1),
    overtime: ot,
  });
  assert.equal(res.hourlyOtRate, 93.08); // ((9180 + 500) / 208) * 2 = 93.0769 -> 93.08
  assert.equal(res.otAmount, 372.32);
  assert.equal(res.allowances, 0);
  assert.equal(res.netPay, 17372.32);
});

// Scenario 7: Month with overtime and night bill
test('S07: Overtime with night bill separates OT pay and night allowance', () => {
  const ot: OvertimeRecord[] = [
    { id: 'o1', user_id: 'u1', date: '2026-12-01', hours: 7, snack_bill: false, night_bill: true, calculated_amount: 0 },
  ];
  const res = calculateMonthSalary('u1', 12, 2026, {
    profile: baseProfile,
    grade: grade4_2026,
    attendance: makePresentDays('u1', '2026-12', 1),
    overtime: ot,
  });
  assert.equal(res.hourlyOtRate, 88.27);
  assert.equal(res.otAmount, 617.89); // 7 * 88.27
  assert.equal(res.nightBillCount, 1);
  assert.equal(res.nightAllowance, 100);
  assert.equal(res.snackAndNightAllowances, 100);
  assert.equal(res.netPay, 17717.89);
});

// Scenario 8: Month with snack allowance (and historical embedded allowance stripped cleanly)
test('S08: Snack allowance is separated and never double-counted from stored calculated_amount', () => {
  // 3 * 88.27 = 264.81; embedded with 40 snack = 304.81
  const ot: OvertimeRecord[] = [
    { id: 'o1', user_id: 'u1', date: '2026-12-01', hours: 3, snack_bill: true, night_bill: false, calculated_amount: 304.81 },
  ];
  const res = calculateMonthSalary('u1', 12, 2026, {
    profile: baseProfile,
    grade: grade4_2026,
    attendance: makePresentDays('u1', '2026-12', 1),
    overtime: ot,
  });
  assert.equal(res.otAmount, 264.81);
  assert.equal(res.snackBillCount, 1);
  assert.equal(res.snackAllowance, 40);
  assert.equal(res.snackAndNightAllowances, 40);
  assert.equal(res.netPay, 17304.81);
});

// Scenario 9: Month with attendance bonus (26 days, 0 absent, explicit 0 stays 0)
test('S09: Attendance bonus uses configured value and never fakes 300 when explicitly 0 or missing', () => {
  const attendance = makePresentDays('u1', '2026-12', 26);
  const zeroBonus = calculateMonthSalary('u1', 12, 2026, {
    profile: { ...baseProfile, attendance_bonus: 0 },
    grade: grade4_2026,
    attendance,
    overtime: [],
  });
  assert.equal(zeroBonus.attendanceBonusEligible, true);
  assert.equal(zeroBonus.attendanceBonus, 0);

  const nanBonus = calculateMonthSalary('u1', 12, 2026, {
    profile: { ...baseProfile, attendance_bonus: Number.NaN },
    grade: grade4_2026,
    attendance,
    overtime: [],
  });
  assert.equal(nanBonus.attendanceBonus, 0);
});

// Scenario 10: Month without attendance bonus eligibility (25 days 0 absent, AND 26 days 1 absent)
test('S10: Attendance bonus ineligible at 25 present/0 absent and at 26 present/1 absent', () => {
  const shortMonth = calculateMonthSalary('u1', 12, 2026, {
    profile: baseProfile,
    grade: grade4_2026,
    attendance: makePresentDays('u1', '2026-12', 25),
    overtime: [],
  });
  assert.equal(shortMonth.attendanceBonusEligible, false);
  assert.equal(shortMonth.attendanceBonus, 0);

  const oneAbsent = calculateMonthSalary('u1', 12, 2026, {
    profile: baseProfile,
    grade: grade4_2026,
    attendance: [
      ...makePresentDays('u1', '2026-12', 26, 1),
      { id: 'abs-27', user_id: 'u1', date: '2026-12-27', status: 'absent', note: '', is_holiday_adjustment: false },
    ],
    overtime: [],
  });
  assert.equal(oneAbsent.attendanceBonusEligible, false);
  assert.equal(oneAbsent.attendanceBonus, 0);
});

// Scenario 11: Month with advance deduction
test('S11: Advance deduction subtracts cleanly from gross earnings', () => {
  const res = calculateMonthSalary('u1', 12, 2026, {
    profile: baseProfile,
    grade: grade4_2026,
    attendance: makePresentDays('u1', '2026-12', 26),
    overtime: [],
    advanceDeduction: 2500,
  });
  assert.equal(res.advanceDeduction, 2500);
  assert.equal(res.deductions, 2500);
  assert.equal(res.netPay, 15000);
});

// Scenario 12: Month with multiple deductions (advance + other + absence + unpaid leave)
test('S12: Multiple deductions sum accurately without drift', () => {
  const attendance: AttendanceRecord[] = [
    ...makePresentDays('u1', '2026-12', 20, 1),
    { id: 'abs-1', user_id: 'u1', date: '2026-12-21', status: 'absent', note: '', is_holiday_adjustment: false },
  ];
  const leaves = [
    makeLeave({ id: 'lv-u', leave_type: 'unpaid', start_date: '2026-12-22', end_date: '2026-12-23', total_days: 2 }),
  ];
  const res = calculateMonthSalary('u1', 12, 2026, {
    profile: baseProfile,
    grade: grade4_2026,
    attendance,
    overtime: [],
    leaves,
    advanceDeduction: 1000,
    otherDeduction: 250,
  });
  assert.equal(res.absenceDeduction, 306);
  assert.equal(res.unpaidLeaveDeduction, 612);
  assert.equal(res.deductions, 2168); // 1000 + 250 + 306 + 612
  assert.equal(res.netPay, 14832); // 17000 - 2168
});

// Scenario 13: Month containing weekly holidays (unadjusted Friday duty vs general duty)
test('S13: Unadjusted Friday duty adds (Basic + DA)/30 bonus and counts toward present days', () => {
  const attendance: AttendanceRecord[] = [
    ...makePresentDays('u1', '2026-12', 25, 1),
    { id: 'fri-1', user_id: 'u1', date: '2026-12-26', status: 'friday_duty', note: '', is_holiday_adjustment: false },
  ];
  const res = calculateMonthSalary('u1', 12, 2026, {
    profile: baseProfile,
    grade: grade4_2026,
    attendance,
    overtime: [],
  });
  assert.equal(res.presentDays, 26);
  assert.equal(res.fridayDutyDays, 1);
  assert.equal(res.unadjustedHolidayDutyDays, 1);
  assert.equal(res.holidayDutyBonus, 306); // 9180 / 30
  assert.equal(res.attendanceBonus, 500);
  assert.equal(res.netPay, 17806);
});

// Scenario 14: Month containing government holidays (paid holiday event & unadjusted holiday_duty)
test('S14: Government holiday duty earns extra (Basic+DA)/30 bonus and tracks festivalHolidayDutyDays', () => {
  const holidayEvents: HolidayEvent[] = [
    {
      id: 'h-vic',
      user_id: 'u1',
      date: '2026-12-16',
      name_en: 'Victory Day',
      name_bn: 'বিজয় দিবস',
      event_type: 'festival_holiday',
      is_paid: true,
      effective_year: 2026,
      status: 'active',
    },
  ];
  const attendance: AttendanceRecord[] = [
    { id: 'hd-1', user_id: 'u1', date: '2026-12-16', status: 'holiday_duty', note: '', is_holiday_adjustment: false },
  ];
  const res = calculateMonthSalary('u1', 12, 2026, {
    profile: baseProfile,
    grade: grade4_2026,
    attendance,
    overtime: [],
    holidayEvents,
  });
  assert.equal(res.holidayDutyDays, 1);
  assert.equal(res.holidayDutyBonus, 306);
  assert.equal(res.festivalHolidayDutyDays, 1);
  assert.equal(res.netPay, 17306);
});

// Scenario 15: Friday general duty (alternative holiday -> normal day, no extra Basic/30 bonus)
test('S15: Friday general_duty with alternative holiday grants zero extra holidayDutyBonus', () => {
  const attendance: AttendanceRecord[] = [
    {
      id: 'gd-1',
      user_id: 'u1',
      date: '2026-12-04',
      status: 'friday_duty',
      duty_type: 'general_duty',
      alternative_holiday_date: '2026-12-07',
      note: '',
      is_holiday_adjustment: false,
    },
  ];
  const res = calculateMonthSalary('u1', 12, 2026, {
    profile: baseProfile,
    grade: grade4_2026,
    attendance,
    overtime: [],
  });
  assert.equal(res.generalDutyDays, 1);
  assert.equal(res.presentDays, 1);
  assert.equal(res.unadjustedHolidayDutyDays, 0);
  assert.equal(res.holidayDutyBonus, 0);
  assert.equal(res.netPay, 17000);
});

// Scenario 16: Friday overtime duty (OT only, 0 present days, 0 bonus boost)
test('S16: Friday overtime_duty counts OT only with 0 present days and 0 holidayDutyBonus', () => {
  const overtime: OvertimeRecord[] = [
    {
      id: 'fo-1',
      user_id: 'u1',
      date: '2026-12-04',
      hours: 5,
      snack_bill: true,
      night_bill: false,
      duty_type: 'overtime_duty',
      calculated_amount: 0,
    },
  ];
  const res = calculateMonthSalary('u1', 12, 2026, {
    profile: baseProfile,
    grade: grade4_2026,
    attendance: [],
    overtime,
  });
  assert.equal(res.presentDays, 0);
  assert.equal(res.fridayOvertimeDays, 1);
  assert.equal(res.fridayOvertimeHours, 5);
  assert.equal(res.holidayDutyBonus, 0);
  assert.equal(res.otAmount, 441.35); // 5 * 88.27
  assert.equal(res.snackAllowance, 40);
  assert.equal(res.netPay, 17481.35);
});

// Scenario 17: Alternative / compensatory holiday adjustment (is_holiday_adjustment: true)
test('S17: Compensatory holiday adjustment (is_holiday_adjustment: true) earns zero extra Basic/30 bonus', () => {
  const attendance: AttendanceRecord[] = [
    {
      id: 'adj-1',
      user_id: 'u1',
      date: '2026-12-11',
      status: 'holiday_duty',
      note: 'Adjusted',
      is_holiday_adjustment: true,
    },
  ];
  const res = calculateMonthSalary('u1', 12, 2026, {
    profile: baseProfile,
    grade: grade4_2026,
    attendance,
    overtime: [],
  });
  assert.equal(res.unadjustedHolidayDutyDays, 0);
  assert.equal(res.holidayDutyBonus, 0);
  assert.equal(res.netPay, 17000);
});

// Scenario 18: Month with no attendance records
test('S18: Empty month returns base salary in direct calc and hasData: false in summaries/reports', () => {
  const direct = calculateMonthSalary('u1', 12, 2026, {
    profile: baseProfile,
    grade: grade4_2026,
    attendance: [],
    overtime: [],
  });
  assert.equal(direct.presentDays, 0);
  assert.equal(direct.attendanceBonus, 0);
  assert.equal(direct.netPay, 17000);

  const summaries = buildPaySlipMonthSummaries({
    userId: 'u1',
    selectedYear: 2026,
    currentMonthYear: '2026-12',
    profile: baseProfile,
    grade: grade4_2026,
    attendance: [],
    overtime: [],
    paySlips: [],
  });
  const dec = summaries.find((s) => s.monthYear === '2026-12')!;
  assert.equal(dec.hasData, false);
  assert.equal(dec.estimatedNet, null);

  const report = buildYearlyReportData({
    userId: 'u1',
    year: 2026,
    profile: baseProfile,
    grade: grade4_2026,
    attendance: [],
    overtime: [],
    paySlips: [],
    language: 'en',
  });
  assert.equal(report.hasAnyData, false);
  assert.equal(report.totalEarned, 0);
});

// Scenario 19: Leap-year February (2024-02 = 29, 2026-02 = 28)
test('S19: Leap-year February resolves 29 days in 2024 and 28 days in 2026', () => {
  const leap = calculateMonthSalary('u1', 2, 2024, {
    profile: baseProfile,
    grade: grade4_2026,
    attendance: [],
    overtime: [],
  });
  const nonLeap = calculateMonthSalary('u1', 2, 2026, {
    profile: baseProfile,
    grade: grade4_2026,
    attendance: [],
    overtime: [],
  });
  assert.equal(leap.calendarDaysInMonth, 29);
  assert.equal(nonLeap.calendarDaysInMonth, 28);
});

// Scenario 20: Months with different calendar days (28, 29, 30, 31)
test('S20: Calendar day counts are exact for 28, 29, 30, and 31 day months', () => {
  assert.equal(getDaysInCalendarMonth(2, 2026), 28);
  assert.equal(getDaysInCalendarMonth(2, 2024), 29);
  assert.equal(getDaysInCalendarMonth(4, 2026), 30);
  assert.equal(getDaysInCalendarMonth(12, 2026), 31);
});

// Scenario 21: Employer-overridden custom_ot_rate
test('S21: custom_ot_rate overrides statutory OT formula cleanly', () => {
  const ot: OvertimeRecord[] = [
    { id: 'o1', user_id: 'u1', date: '2026-12-01', hours: 3, snack_bill: false, night_bill: false, calculated_amount: 0 },
  ];
  const res = calculateMonthSalary('u1', 12, 2026, {
    profile: { ...baseProfile, custom_ot_rate: 110.5 },
    grade: grade4_2026,
    attendance: makePresentDays('u1', '2026-12', 1),
    overtime: ot,
  });
  assert.equal(res.hourlyOtRate, 110.5);
  assert.equal(res.otAmount, 331.5);
});

// Scenario 22: Custom base_salary differing from grade gross
test('S22: Custom profile base_salary takes precedence over grade sum', () => {
  const res = calculateMonthSalary('u1', 12, 2026, {
    profile: { ...baseProfile, base_salary: 18500 },
    grade: grade4_2026,
    attendance: makePresentDays('u1', '2026-12', 1),
    overtime: [],
  });
  assert.equal(res.baseSalary, 18500);
  assert.equal(res.basicWage, 9180);
  assert.equal(res.netPay, 18500);
});

// Scenario 23: Historical month using an older wage schedule (rmg-2023)
test('S23: Explicit wageScheduleId rmg-2023 uses 2023 wage breakdown cleanly', () => {
  const res = calculateMonthSalary('u1', 6, 2025, {
    profile: { ...baseProfile, base_salary: 0, grade_id: 'grade-4' },
    wageScheduleId: 'rmg-2023',
    attendance: makePresentDays('u1', '2025-06', 1),
    overtime: [{ id: 'o1', user_id: 'u1', date: '2025-06-01', hours: 2, snack_bill: false, night_bill: false, calculated_amount: 0 }],
  });
  assert.equal(res.baseSalary, 12500);
  assert.equal(res.basicWage, 6700);
  assert.equal(res.hourlyOtRate, 64.42);
  assert.equal(res.otAmount, 128.84);
  assert.equal(res.netPay, 12628.84);
});

// Scenario 24: Zero/negative-value validation & warnings
test('S24: Negative/NaN inputs are clamped safely and emit validationWarnings', () => {
  const res = calculateMonthSalary('u1', 12, 2026, {
    profile: { ...baseProfile, base_salary: -500, attendance_bonus: -200 },
    grade: undefined,
    attendance: makePresentDays('u1', '2026-12', 1),
    overtime: [{ id: 'o1', user_id: 'u1', date: '2026-12-01', hours: -3, snack_bill: false, night_bill: false, calculated_amount: -99 }],
    advanceDeduction: -100,
    manualTargetBonus: -50,
  });
  assert.equal(res.baseSalary, 0);
  assert.equal(res.otHours, 0);
  assert.equal(res.otAmount, 0);
  assert.equal(res.attendanceBonus, 0);
  assert.equal(res.advanceDeduction, 0);
  assert.equal(res.targetBonus, 0);
  assert.equal(res.netPay, 0);
  assert.ok(res.validationWarnings.includes('negative_input_clamped'));
});

// Scenario 25: Rounding and currency precision (no -0, exact 2-decimal BDT)
test('S25: roundCurrency eliminates -0, NaN, and floating-point artifacts', () => {
  assert.equal(Object.is(roundCurrency(-0), 0), true);
  assert.equal(Object.is(roundCurrency(-0.001), 0), true);
  assert.equal(roundCurrency(Number.NaN), 0);
  assert.equal(roundCurrency(Number.POSITIVE_INFINITY), 0);
  assert.equal(roundCurrency(1.005), 1.01);
  assert.equal(roundCurrency(0.1 + 0.2), 0.3);
});

// Cross-screen parity: calculateMonthSalary === calculateMonthlyPayroll === buildPaySlipMonthSummaries === buildYearlyReportData
test('PARITY: All four monthly payroll consumers return identical results for complex month', () => {
  const attendance: AttendanceRecord[] = [
    ...makePresentDays('u1', '2026-12', 20, 1),
    { id: 'fri-1', user_id: 'u1', date: '2026-12-22', status: 'friday_duty', note: '', is_holiday_adjustment: false },
    { id: 'hd-1', user_id: 'u1', date: '2026-12-16', status: 'holiday_duty', note: '', is_holiday_adjustment: false },
    { id: 'abs-1', user_id: 'u1', date: '2026-12-23', status: 'absent', note: 'Absent', is_holiday_adjustment: false },
  ];
  const overtime: OvertimeRecord[] = [
    { id: 'o1', user_id: 'u1', date: '2026-12-02', hours: 3, snack_bill: true, night_bill: false, calculated_amount: 0 },
    { id: 'o2', user_id: 'u1', date: '2026-12-05', hours: 7, snack_bill: true, night_bill: true, calculated_amount: 0 },
  ];
  const leaves: LeaveRequest[] = [
    makeLeave({ id: 'lv-u1', leave_type: 'unpaid', start_date: '2026-12-24', end_date: '2026-12-25', total_days: 2 }),
    makeLeave({ id: 'lv-p1', leave_type: 'casual', start_date: '2026-12-26', end_date: '2026-12-26', total_days: 1 }),
  ];
  const holidayEvents: HolidayEvent[] = [
    {
      id: 'h1',
      user_id: 'u1',
      date: '2026-12-16',
      name_en: 'Victory Day',
      name_bn: 'বিজয় দিবস',
      event_type: 'festival_holiday',
      is_paid: true,
      effective_year: 2026,
      status: 'active',
    },
  ];
  const profileWithTarget: WorkerProfile = { ...baseProfile, target_bonus: 400 };

  const engine = calculateMonthSalary('u1', 12, 2026, {
    profile: profileWithTarget,
    grade: grade4_2026,
    attendance,
    overtime,
    leaves,
    holidayEvents,
    manualTargetBonus: profileWithTarget.target_bonus,
  });

  const dashboardPayroll = calculateMonthlyPayroll({
    monthYear: '2026-12',
    userId: 'u1',
    profile: profileWithTarget,
    grade: grade4_2026,
    attendance,
    overtime,
    leaves,
    holidayEvents,
  });

  const summary = buildPaySlipMonthSummaries({
    userId: 'u1',
    selectedYear: 2026,
    currentMonthYear: '2026-12',
    profile: profileWithTarget,
    grade: grade4_2026,
    attendance,
    overtime,
    leaves,
    holidayEvents,
    paySlips: [],
  }).find((s) => s.monthYear === '2026-12')!;

  const reportRow = buildYearlyReportData({
    userId: 'u1',
    year: 2026,
    profile: profileWithTarget,
    grade: grade4_2026,
    attendance,
    overtime,
    leaves,
    holidayEvents,
    paySlips: [],
    language: 'en',
  }).months.find((m) => m.monthYear === '2026-12')!;

  // Notice hd-1 replaces 2026-12-16 (last entry wins in deduplication!)
  assert.equal(dashboardPayroll.netSalary, engine.netPay);
  assert.equal(summary.estimatedNet, engine.netPay);
  assert.equal(reportRow.netSalary, engine.netPay);
  assert.equal(dashboardPayroll.otAmount, engine.otAmount);
  assert.equal(reportRow.otAmount, engine.otAmount);
  assert.equal(reportRow.allowances, engine.allowances);
  assert.equal(dashboardPayroll.holidayDutyBonus, engine.holidayDutyBonus);
  assert.equal(dashboardPayroll.absenceDeduction, engine.absenceDeduction);
  assert.equal(dashboardPayroll.unpaidLeaveDeduction, engine.unpaidLeaveDeduction);
  assert.equal(dashboardPayroll.totalDeductions, engine.deductions);
  assert.equal(reportRow.deductions, engine.deductions);
  assert.equal(dashboardPayroll.attendanceBonusEarned, engine.attendanceBonus);
  assert.equal(reportRow.attendanceBonus, engine.attendanceBonus);
  assert.equal(summary.otHours, engine.otHours);
  assert.equal(reportRow.otHours, engine.otHours);
});

// Deduplication: duplicate attendance rows, duplicate OT rows, overlapping unpaid leave, unpaid leave on absent date
test('DEDUP: Duplicate attendance/OT rows and overlapping/absent-date unpaid leaves never double-count', () => {
  const attendance: AttendanceRecord[] = [
    { id: 'a1', user_id: 'u1', date: '2026-12-01', status: 'present', note: '', is_holiday_adjustment: false },
    { id: 'a2', user_id: 'u1', date: '2026-12-01', status: 'present', note: 'Duplicate', is_holiday_adjustment: false },
    { id: 'abs1', user_id: 'u1', date: '2026-12-05', status: 'absent', note: '', is_holiday_adjustment: false },
  ];
  const overtime: OvertimeRecord[] = [
    { id: 'o1', user_id: 'u1', date: '2026-12-01', hours: 2, snack_bill: true, night_bill: false, calculated_amount: 0 },
    { id: 'o2', user_id: 'u1', date: '2026-12-01', hours: 3, snack_bill: true, night_bill: false, calculated_amount: 0 },
  ];
  const leaves: LeaveRequest[] = [
    // Overlaps 2026-12-05 (already marked absent!) and 2026-12-06
    makeLeave({ id: 'lv1', leave_type: 'unpaid', start_date: '2026-12-05', end_date: '2026-12-06', total_days: 2 }),
    // Overlapping duplicate unpaid leave on 2026-12-06
    makeLeave({ id: 'lv2', leave_type: 'unpaid', start_date: '2026-12-06', end_date: '2026-12-06', total_days: 1 }),
  ];

  const res = calculateMonthSalary('u1', 12, 2026, {
    profile: baseProfile,
    grade: grade4_2026,
    attendance,
    overtime,
    leaves,
  });

  assert.equal(res.presentDays, 1);
  assert.equal(calculatePresentDaysForMonth(attendance, '2026-12', 'u1'), 1);
  assert.equal(res.otHours, 3); // Last OT entry wins
  assert.equal(res.snackBillCount, 1);
  assert.equal(res.absentDays, 1);
  assert.equal(res.unpaidLeaveDays, 1); // Only 2026-12-06 counted; 2026-12-05 excluded because absent
  assert.equal(res.absenceDeduction, 306);
  assert.equal(res.unpaidLeaveDeduction, 306);
  assert.ok(res.validationWarnings.includes('duplicate_attendance_dates_deduplicated'));
  assert.ok(res.validationWarnings.includes('duplicate_overtime_dates_deduplicated'));
});

// Historical snapshot preservation: locked PaySlip is never recalculated when profile changes
test('SNAPSHOT: Locked PaySlip stays immutable even after profile base_salary and grade change', () => {
  const lockedSlip: PaySlip = {
    id: 'ps-2025-11',
    user_id: 'u1',
    month_year: '2025-11',
    basic_salary: 12500,
    ot_hours: 10,
    ot_amount: 644.2,
    allowances: 240,
    attendance_bonus: 300,
    target_bonus: 0,
    festival_bonus: 0,
    deductions: 0,
    advance_deduction: 0,
    other_deduction: 0,
    net_salary: 13684.2,
    present_days: 26,
    absent_days: 0,
    locked: true,
  };

  const upgradedProfile: WorkerProfile = { ...baseProfile, base_salary: 25000, attendance_bonus: 1000 };
  const summaries = buildPaySlipMonthSummaries({
    userId: 'u1',
    selectedYear: 2025,
    currentMonthYear: '2026-12',
    profile: upgradedProfile,
    grade: grade4_2023,
    attendance: makePresentDays('u1', '2025-11', 26),
    overtime: [],
    paySlips: [lockedSlip],
  });
  const novSummary = summaries.find((s) => s.monthYear === '2025-11')!;
  assert.equal(novSummary.isLocked, true);
  assert.equal(novSummary.estimatedNet, 13684.2);
  assert.equal(novSummary.otHours, 10);

  const reportRow = buildYearlyReportData({
    userId: 'u1',
    year: 2025,
    profile: upgradedProfile,
    grade: grade4_2023,
    attendance: makePresentDays('u1', '2025-11', 26),
    overtime: [],
    paySlips: [lockedSlip],
    language: 'en',
  }).months.find((m) => m.monthYear === '2025-11')!;
  assert.equal(reportRow.isLocked, true);
  assert.equal(reportRow.netSalary, 13684.2);
  assert.equal(reportRow.baseSalary, 12500);
});

// >16h daily OT clamp consistency across all helpers
test('CLAMP: Daily OT > 16h is clamped consistently across engine, wrapper, daily calc, and lifetime summary', () => {
  const ot: OvertimeRecord[] = [
    { id: 'o-big', user_id: 'u1', date: '2026-12-01', hours: 25, snack_bill: true, night_bill: true, calculated_amount: 0 },
  ];
  const engine = calculateMonthSalary('u1', 12, 2026, {
    profile: baseProfile,
    grade: grade4_2026,
    attendance: makePresentDays('u1', '2026-12', 1),
    overtime: ot,
    otCalculationMode: 'live',
  });
  const wrapper = calculateMonthlyPayroll({
    monthYear: '2026-12',
    userId: 'u1',
    profile: baseProfile,
    grade: grade4_2026,
    attendance: makePresentDays('u1', '2026-12', 1),
    overtime: ot,
    otCalculationMode: 'live',
  });
  const daily = calculateDailyOtAmount({
    hours: 25,
    hourlyOtRate: engine.hourlyOtRate,
    snackBill: true,
    nightBill: true,
  });
  const lifetime = calculateLifetimeOtSummary({
    overtime: ot,
    userId: 'u1',
    hourlyOtRate: engine.hourlyOtRate,
    snackRate: 40,
    nightRate: 100,
  });

  const expectedOtPay = roundCurrency(16 * 88.27);
  assert.equal(engine.otHours, 16);
  assert.equal(wrapper.totalOtHours, 16);
  assert.equal(lifetime.totalHours, 16);
  assert.equal(engine.otAmount, expectedOtPay);
  assert.equal(wrapper.otAmount, expectedOtPay);
  assert.equal(daily.otPay, expectedOtPay);
  assert.equal(lifetime.otPayOnly, expectedOtPay);
});

// CalculatorPage preview encoding parity (>16h monthly OT split across synthetic day slots)
test('CALC-PREVIEW: Synthetic day-slot chunking in CalculatorPage produces exact parity with engine', () => {
  const totalMonthlyOt = 42; // > 16h -> 16 + 16 + 10
  const snackCount = 5;
  const nightCount = 2;
  const otSlots = Math.max(Math.ceil(totalMonthlyOt / 16), snackCount, nightCount);
  let remainingOt = totalMonthlyOt;
  let remainingSnack = snackCount;
  let remainingNight = nightCount;
  const previewOvertime: OvertimeRecord[] = [];
  for (let i = 0; i < otSlots; i += 1) {
    const chunkHrs = Math.min(16, Math.max(0, remainingOt));
    remainingOt = roundCurrency(remainingOt - chunkHrs);
    const hasSnack = remainingSnack > 0;
    const hasNight = remainingNight > 0;
    if (hasSnack) remainingSnack -= 1;
    if (hasNight) remainingNight -= 1;
    previewOvertime.push({
      id: `p-ot-${i}`,
      user_id: 'calc-preview',
      date: `2026-01-ot-${String(i + 1).padStart(3, '0')}`,
      hours: chunkHrs,
      snack_bill: hasSnack,
      night_bill: hasNight,
      calculated_amount: 0,
    });
  }

  const calc = calculateMonthSalary('calc-preview', 1, 2026, {
    profile: { ...baseProfile, id: 'calc-preview' },
    grade: grade4_2026,
    attendance: makePresentDays('calc-preview', '2026-01', 26),
    overtime: previewOvertime,
    manualTargetBonus: 300,
    targetBonusEligible: true,
    advanceDeduction: 1000,
    includeFestivalBonus: true,
    otCalculationMode: 'live',
  });

  assert.equal(calc.otHours, 42);
  assert.equal(calc.otAmount, roundCurrency(42 * 88.27)); // 3707.34
  assert.equal(calc.snackBillCount, 5);
  assert.equal(calc.nightBillCount, 2);
  assert.equal(calc.snackAndNightAllowances, 400); // 200 + 200
  assert.equal(calc.attendanceBonus, 500);
  assert.equal(calc.targetBonus, 300);
  assert.equal(calc.festivalBonus, 9180);
  assert.equal(calc.deductions, 1000);
  // 17000 + 3707.34 + 400 + 500 + 300 + 9180 - 1000 = 30087.34
  assert.equal(calc.netPay, 30087.34);
});
