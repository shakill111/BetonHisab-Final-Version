import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { RMG_2026_GRADES } from '../data/rmgReference';
import type {
  AttendanceRecord,
  HolidayEvent,
  OvertimeRecord,
  WorkerProfile,
} from '../types/rmg';
import { calculateDailyEarningBreakdown, calculateMonthlyPayroll } from './calculations';
import { reconcileAppDataForSettlement } from './finalSettlementEngine';
import {
  SECTION_105_SPREAD_OVER_LEGAL_STATUS,
  WORKING_TIME_LEGAL_METADATA,
  buildAlternativeHolidayLinks,
  checkOvertimeDutyConflict,
  classifyDayDuty,
  evaluateWorkingHoursSummary,
  isOvertimeOnlyDutyRecord,
  resolveAlternativeHolidayStatus,
  resolveDayHolidayPrecedence,
  validateGeneralDutyInput,
} from './fridayDutyEngine';
import { buildMonthlyGroupedHistory } from './historyGrouping';
import { classifyCalendarDay } from './leaveHolidayEngine';
import { calculateMonthSalary } from './salaryEngine';
import { buildYearlyReportData } from './yearlyReportEngine';

const grade4_2026 = RMG_2026_GRADES[3]; // ৳17,000 gross, ৳9,180 basic, ৳88.27/hr OT

const profile: WorkerProfile = {
  id: 'u-p42',
  full_name: 'Phase 4.2 Worker',
  company_id: 'comp-1',
  branch: 'Main',
  worker_id: 'RMG-P42',
  join_date: '2024-01-01',
  wage_schedule_id: 'rmg-2026',
  grade_id: grade4_2026.id,
  base_salary: 17000,
  custom_ot_rate: null,
  attendance_bonus: 300,
  target_bonus: 0,
  festival_bonus: 9180,
};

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

test('P4.2-01: Attendance-less weekday OT stays ordinary OT, never Friday overtime or present day', () => {
  const tuesday = '2026-12-08'; // Tuesday
  const otWeekday: OvertimeRecord = {
    id: 'ot-wd-1',
    user_id: 'u-p42',
    date: tuesday,
    hours: 3,
    snack_bill: true,
    night_bill: false,
    calculated_amount: 304.81, // 3 * 88.27 + 40
    duty_type: 'regular_ot',
  };

  assert.equal(isOvertimeOnlyDutyRecord(otWeekday, null), false);

  const cls = classifyDayDuty({ date: tuesday, attendance: null, overtime: otWeekday });
  assert.equal(cls.classification, 'weekday_ot_only');
  assert.equal(cls.isOrdinaryWeekdayOtOnly, true);
  assert.equal(cls.isWeeklyOffOtOnly, false);
  assert.equal(cls.needsReview, false);

  const breakdown = calculateDailyEarningBreakdown({
    date: tuesday,
    overtimeDutyType: otWeekday.duty_type,
    grade: grade4_2026,
    otEarned: otWeekday.calculated_amount,
  });
  assert.equal(breakdown.formulaType, 'weekday_ot_only');
  assert.equal(breakdown.baseWageComponent, 0);

  const salary = calculateMonthSalary('u-p42', 12, 2026, {
    profile,
    grade: grade4_2026,
    attendance: [],
    overtime: [otWeekday],
  });
  assert.equal(salary.presentDays, 0);
  assert.equal(salary.fridayOvertimeDays, 0);
  assert.equal(salary.fridayOvertimeHours, 0);
  assert.equal(salary.weekdayOtOnlyDays, 1);
  assert.equal(salary.weekdayOtOnlyHours, 3);
  assert.equal(salary.otHours, 3);
  assert.equal(salary.otAmount, 264.81);
  assert.equal(salary.snackAllowance, 40);

  const grouped = buildMonthlyGroupedHistory({
    attendance: [],
    overtime: [otWeekday],
    grade: grade4_2026,
  });
  assert.equal(grouped[0].fridayOvertimeOnlyCount, 0);
  assert.equal(grouped[0].weekdayOtOnlyCount, 1);
  assert.equal(grouped[0].presentCount, 0);
});

test('P4.2-02: Attendance-less Friday OT with explicit duty_type=overtime_duty stays Friday OT-only', () => {
  const friday = '2026-12-11';
  const otFriday: OvertimeRecord = {
    id: 'ot-fri-exp',
    user_id: 'u-p42',
    date: friday,
    hours: 5,
    snack_bill: true,
    night_bill: false,
    calculated_amount: 481.35,
    duty_type: 'overtime_duty',
  };

  assert.equal(isOvertimeOnlyDutyRecord(otFriday, null), true);

  const cls = classifyDayDuty({ date: friday, attendance: null, overtime: otFriday });
  assert.equal(cls.classification, 'weekly_off_overtime_duty');
  assert.equal(cls.isWeeklyOffOtOnly, true);
  assert.equal(cls.needsReview, false);

  const salary = calculateMonthSalary('u-p42', 12, 2026, {
    profile,
    grade: grade4_2026,
    attendance: [],
    overtime: [otFriday],
  });
  assert.equal(salary.presentDays, 0);
  assert.equal(salary.fridayOvertimeDays, 1);
  assert.equal(salary.fridayOvertimeHours, 5);
  assert.equal(salary.weekdayOtOnlyDays, 0);
});

test('P4.2-03: Friday General Duty follows normal working-day rules with alt holiday link', () => {
  const friday = '2026-12-18';
  const gd: AttendanceRecord = {
    id: 'att-gd-p42',
    user_id: 'u-p42',
    date: friday,
    status: 'present',
    duty_type: 'general_duty',
    alternative_holiday_date: '2026-12-24',
    note: '',
    is_holiday_adjustment: false,
  };

  const cls = classifyDayDuty({ date: friday, attendance: gd, overtime: null });
  assert.equal(cls.classification, 'general_duty');
  assert.equal(cls.needsReview, false);

  const salary = calculateMonthSalary('u-p42', 12, 2026, {
    profile,
    grade: grade4_2026,
    attendance: [gd],
    overtime: [],
  });
  assert.equal(salary.generalDutyDays, 1);
  assert.equal(salary.presentDays, 1);
  assert.equal(salary.holidayDutyBonus, 0);
});

test('P4.2-04: Normal weekday OT with attendance counts both normal present and OT cleanly', () => {
  const wednesday = '2026-12-09';
  const att: AttendanceRecord = {
    id: 'att-wd',
    user_id: 'u-p42',
    date: wednesday,
    status: 'present',
    duty_type: 'normal',
    note: '',
    is_holiday_adjustment: false,
  };
  const ot: OvertimeRecord = {
    id: 'ot-wd',
    user_id: 'u-p42',
    date: wednesday,
    hours: 2,
    snack_bill: false,
    night_bill: false,
    calculated_amount: 176.54,
    duty_type: 'regular_ot',
  };

  assert.equal(isOvertimeOnlyDutyRecord(ot, att), false);
  const cls = classifyDayDuty({ date: wednesday, attendance: att, overtime: ot });
  assert.equal(cls.classification, 'normal_workday');
  assert.equal(cls.needsReview, false);

  const salary = calculateMonthSalary('u-p42', 12, 2026, {
    profile,
    grade: grade4_2026,
    attendance: [att],
    overtime: [ot],
  });
  assert.equal(salary.normalPresentDays, 1);
  assert.equal(salary.presentDays, 1);
  assert.equal(salary.otHours, 2);
  assert.equal(salary.fridayOvertimeDays, 0);
  assert.equal(salary.weekdayOtOnlyDays, 0);
});

test('P4.2-05: Ambiguous Friday & conflicting records remain UNKNOWN / NEEDS_REVIEW', () => {
  const friday = '2026-12-11';
  const ambiguousOt: OvertimeRecord = {
    id: 'ot-fri-amb',
    user_id: 'u-p42',
    date: friday,
    hours: 4,
    snack_bill: false,
    night_bill: false,
    calculated_amount: 353.08,
  };
  assert.equal(isOvertimeOnlyDutyRecord(ambiguousOt, null), false);

  const clsOt = classifyDayDuty({ date: friday, attendance: null, overtime: ambiguousOt });
  assert.equal(clsOt.classification, 'unknown_needs_review');
  assert.equal(clsOt.reason, 'ambiguous_weekly_off_ot_missing_duty_type');
  assert.equal(clsOt.needsReview, true);

  const ambiguousPresent: AttendanceRecord = {
    id: 'att-fri-amb',
    user_id: 'u-p42',
    date: friday,
    status: 'present',
    note: '',
    is_holiday_adjustment: false,
  };
  const clsPresent = classifyDayDuty({ date: friday, attendance: ambiguousPresent });
  assert.equal(clsPresent.classification, 'unknown_needs_review');
  assert.equal(clsPresent.reason, 'ambiguous_weekly_off_present_missing_duty_type');
  assert.equal(clsPresent.needsReview, true);

  const absentWithOt: AttendanceRecord = {
    id: 'att-abs',
    user_id: 'u-p42',
    date: '2026-12-10',
    status: 'absent',
    note: '',
    is_holiday_adjustment: false,
  };
  const clsConflict = classifyDayDuty({
    date: '2026-12-10',
    attendance: absentWithOt,
    overtime: { ...ambiguousOt, date: '2026-12-10' },
  });
  assert.equal(clsConflict.classification, 'unknown_needs_review');
  assert.equal(clsConflict.reason, 'absent_with_positive_overtime');
  assert.equal(clsConflict.needsReview, true);

  const salary = calculateMonthSalary('u-p42', 12, 2026, {
    profile,
    grade: grade4_2026,
    attendance: [],
    overtime: [ambiguousOt],
  });
  assert.equal(salary.fridayOvertimeDays, 0);
  assert.ok(salary.needsReviewDates.includes(friday));
});

test('P4.2-06: Overlapping holiday events follow deterministic precedence with no double counting', () => {
  const friday = '2026-12-25';
  const holidays: HolidayEvent[] = [
    {
      id: 'h-fac',
      user_id: 'u-p42',
      date: friday,
      name_en: 'Factory',
      name_bn: 'কারখানা',
      event_type: 'factory_declared_holiday',
      is_paid: true,
      effective_year: 2026,
      status: 'active',
    },
    {
      id: 'h-gov',
      user_id: 'u-p42',
      date: friday,
      name_en: 'Govt',
      name_bn: 'সরকারি',
      event_type: 'government_holiday',
      is_paid: true,
      effective_year: 2026,
      status: 'active',
    },
    {
      id: 'h-cwh',
      user_id: 'u-p42',
      date: friday,
      name_en: 'Compensatory',
      name_bn: 'ক্ষতিপূরণ',
      event_type: 'compensatory_weekly_holiday',
      is_paid: true,
      effective_year: 2026,
      status: 'scheduled',
    },
  ];

  const prec = resolveDayHolidayPrecedence({
    date: friday,
    holidayEvents: holidays,
    weeklyOffDay: 5,
    todayIso: '2026-12-26',
  });
  assert.equal(prec.primaryType, 'compensatory_weekly_holiday');
  assert.equal(prec.hasOverlap, true);
  assert.equal(prec.allActiveEvents.length, 3);
  assert.equal(prec.compensatoryStatus, 'pending_confirmation');

  // Reversing event order must produce the exact same primary classification
  const cal1 = classifyCalendarDay({ isoDate: friday, holidayEventsForDate: holidays });
  const cal2 = classifyCalendarDay({
    isoDate: friday,
    holidayEventsForDate: [...holidays].reverse(),
  });
  assert.equal(cal1, 'compensatory_weekly_holiday');
  assert.equal(cal2, 'compensatory_weekly_holiday');
});

test('P4.2-07: Compensatory holiday without explicit evidence is never silently marked taken', () => {
  const pastDate = '2026-12-01';
  const todayIso = '2026-12-19';

  assert.equal(resolveAlternativeHolidayStatus(pastDate, todayIso), 'pending_confirmation');
  assert.equal(
    resolveAlternativeHolidayStatus(pastDate, todayIso, { explicitlyTaken: true }),
    'taken'
  );
  assert.equal(resolveAlternativeHolidayStatus('2026-12-25', todayIso), 'scheduled');

  const compEvent: HolidayEvent = {
    id: 'cwh-1',
    user_id: 'u-p42',
    date: pastDate,
    name_en: 'CWH',
    name_bn: 'ক্ষতিপূরণ ছুটি',
    event_type: 'compensatory_weekly_holiday',
    is_paid: true,
    effective_year: 2026,
    status: 'scheduled',
  };
  assert.equal(
    resolveDayHolidayPrecedence({
      date: pastDate,
      holidayEvents: [compEvent],
      todayIso,
    }).compensatoryStatus,
    'pending_confirmation'
  );
  assert.equal(
    resolveDayHolidayPrecedence({
      date: pastDate,
      holidayEvents: [{ ...compEvent, status: 'taken' }],
      todayIso,
    }).compensatoryStatus,
    'taken'
  );
});

test('P4.2-08: Duplicate attendance and OT records resolve deterministically independent of order', () => {
  const staleAtt: AttendanceRecord = {
    id: 'att-1',
    user_id: 'u-p42',
    date: '2026-12-11',
    status: 'present',
    duty_type: 'general_duty',
    alternative_holiday_date: '2026-12-17',
    note: '',
    is_holiday_adjustment: false,
    updated_at: '2026-12-11T09:00:00Z',
  };
  const latestAtt: AttendanceRecord = {
    id: 'att-2',
    user_id: 'u-p42',
    date: '2026-12-11',
    status: 'present',
    duty_type: 'general_duty',
    alternative_holiday_date: '2026-12-24',
    note: '',
    is_holiday_adjustment: false,
    updated_at: '2026-12-11T18:00:00Z',
  };
  const staleOt: OvertimeRecord = {
    id: 'ot-1',
    user_id: 'u-p42',
    date: '2026-12-11',
    hours: 2,
    snack_bill: false,
    night_bill: false,
    calculated_amount: 176.54,
    updated_at: '2026-12-11T10:00:00Z',
  };
  const latestOt: OvertimeRecord = {
    id: 'ot-2',
    user_id: 'u-p42',
    date: '2026-12-11',
    hours: 4,
    snack_bill: true,
    night_bill: false,
    calculated_amount: 393.08,
    updated_at: '2026-12-11T20:00:00Z',
  };

  const linksAB = buildAlternativeHolidayLinks([staleAtt, latestAtt], '2026-12-12');
  const linksBA = buildAlternativeHolidayLinks([latestAtt, staleAtt], '2026-12-12');
  assert.equal(linksAB.byWorkDate.get('2026-12-11')?.holidayDate, '2026-12-24');
  assert.equal(linksBA.byWorkDate.get('2026-12-11')?.holidayDate, '2026-12-24');
  assert.equal(linksAB.links.length, 1);

  const conflictAB = checkOvertimeDutyConflict({
    workDate: '2026-12-11',
    attendance: [staleAtt, latestAtt],
    overtime: [staleOt, latestOt],
  });
  const conflictBA = checkOvertimeDutyConflict({
    workDate: '2026-12-11',
    attendance: [latestAtt, staleAtt],
    overtime: [latestOt, staleOt],
  });
  assert.equal(conflictAB.existingAttendance?.alternative_holiday_date, '2026-12-24');
  assert.equal(conflictBA.existingAttendance?.alternative_holiday_date, '2026-12-24');
  assert.equal(conflictAB.existingOvertime?.hours, 4);
  assert.equal(conflictBA.existingOvertime?.hours, 4);

  const valAB = validateGeneralDutyInput({
    workDate: '2026-12-18',
    alternativeHolidayDate: '2026-12-17',
    attendance: [staleAtt, latestAtt],
    overtime: [],
  });
  // Latest authoritative record moved off Dec 17 to Dec 24, so Dec 17 is NOT a conflict
  assert.equal(valAB.holidayConflictWith, null);

  const settlementRecon = reconcileAppDataForSettlement({
    userId: 'u-p42',
    joinDate: '2024-01-01',
    separationDate: '2026-12-31',
    profile,
    grade: grade4_2026,
    attendance: [staleAtt, latestAtt],
    overtime: [staleOt, latestOt],
    leaves: [],
    paySlips: [],
  });
  assert.equal(settlementRecon.lifetimeStats.presentDays, 1);
  assert.equal(settlementRecon.lifetimeStats.totalOtHours, 4);
});

test('P4.2-09: Weekly working-hour calculations succeed only with complete explicit source data', () => {
  const attendance: AttendanceRecord[] = [
    {
      id: 'w-1',
      user_id: 'u-p42',
      date: '2026-12-07',
      status: 'present',
      duty_type: 'normal',
      note: '',
      is_holiday_adjustment: false,
    },
    {
      id: 'w-2',
      user_id: 'u-p42',
      date: '2026-12-08',
      status: 'present',
      duty_type: 'normal',
      note: '',
      is_holiday_adjustment: false,
    },
  ];
  const overtime: OvertimeRecord[] = [
    {
      id: 'wo-1',
      user_id: 'u-p42',
      date: '2026-12-07',
      hours: 2,
      snack_bill: false,
      night_bill: false,
      calculated_amount: 176.54,
      overtime_entry_method: 'time_range',
      overtime_start_time: '17:00',
      overtime_end_time: '19:00',
      overtime_break_duration: 0,
    },
  ];

  const evalComplete = evaluateWorkingHoursSummary({
    attendance,
    overtime,
    startDate: '2026-12-07',
    endDate: '2026-12-13',
    recordedNormalHoursByDate: { '2026-12-07': 8, '2026-12-08': 8 },
    recordedBreakMinutesByDate: { '2026-12-07': 60, '2026-12-08': 60 },
  });
  assert.equal(evalComplete.status, 'complete');
  assert.equal(evalComplete.totalNormalHours, 16);
  assert.equal(evalComplete.totalOvertimeHours, 2);
  assert.equal(evalComplete.totalBreakMinutes, 120);
  assert.equal(evalComplete.totalWorkingHours, 18);
  assert.equal(evalComplete.averageWeeklyHours, 18);
  // Fewer than 52 complete weeks -> annual average must stay null
  assert.equal(evalComplete.annualAverageWeeklyHours, null);
  assert.ok(evalComplete.insufficientReasons.includes('insufficient_weeks_for_annual_average'));
});

test('P4.2-10: Missing normal shift hours or breaks returns insufficient_data without fabricating 8h/60m', () => {
  const attendance: AttendanceRecord[] = [
    {
      id: 'i-1',
      user_id: 'u-p42',
      date: '2026-12-07',
      status: 'present',
      duty_type: 'normal',
      note: '',
      is_holiday_adjustment: false,
    },
  ];
  const overtime: OvertimeRecord[] = [
    {
      id: 'io-1',
      user_id: 'u-p42',
      date: '2026-12-07',
      hours: 2,
      snack_bill: false,
      night_bill: false,
      calculated_amount: 176.54,
    },
  ];

  const res = evaluateWorkingHoursSummary({
    attendance,
    overtime,
    startDate: '2026-12-01',
    endDate: '2026-12-31',
  });
  assert.equal(res.status, 'insufficient_data');
  assert.equal(res.totalNormalHours, null);
  assert.equal(res.totalBreakMinutes, null);
  assert.equal(res.totalWorkingHours, null);
  assert.equal(res.averageWeeklyHours, null);
  assert.equal(res.totalOvertimeHours, 2); // Logged OT is still reported truthfully
  assert.ok(res.insufficientReasons.includes('missing_normal_shift_hours'));
  assert.ok(res.insufficientReasons.includes('missing_break_duration'));
});

test('P4.2-11: No double counting across salaryEngine, calculations, historyGrouping, reports, and settlement', () => {
  const attendance: AttendanceRecord[] = [
    {
      id: 'c-1',
      user_id: 'u-p42',
      date: '2026-12-07',
      status: 'present',
      duty_type: 'normal',
      note: '',
      is_holiday_adjustment: false,
    },
    {
      id: 'c-gd',
      user_id: 'u-p42',
      date: '2026-12-11',
      status: 'present',
      duty_type: 'general_duty',
      alternative_holiday_date: '2026-12-17',
      note: '',
      is_holiday_adjustment: false,
    },
  ];
  const overtime: OvertimeRecord[] = [
    {
      id: 'co-wd',
      user_id: 'u-p42',
      date: '2026-12-08', // attendance-less Tuesday OT
      hours: 3,
      snack_bill: true,
      night_bill: false,
      calculated_amount: 304.81,
      duty_type: 'regular_ot',
    },
    {
      id: 'co-fri',
      user_id: 'u-p42',
      date: '2026-12-18', // explicit Friday OT-only
      hours: 4,
      snack_bill: true,
      night_bill: false,
      calculated_amount: 393.08,
      duty_type: 'overtime_duty',
    },
  ];

  const sal = calculateMonthSalary('u-p42', 12, 2026, {
    profile,
    grade: grade4_2026,
    attendance,
    overtime,
  });
  const payroll = calculateMonthlyPayroll({
    monthYear: '2026-12',
    userId: 'u-p42',
    profile,
    grade: grade4_2026,
    attendance,
    overtime,
  });
  const grouped = buildMonthlyGroupedHistory({
    attendance,
    overtime,
    grade: grade4_2026,
  });
  const report = buildYearlyReportData({
    userId: 'u-p42',
    year: 2026,
    profile,
    grade: grade4_2026,
    attendance,
    overtime,
    paySlips: [],
    language: 'en',
  });
  const recon = reconcileAppDataForSettlement({
    userId: 'u-p42',
    joinDate: '2024-01-01',
    separationDate: '2026-12-31',
    profile,
    grade: grade4_2026,
    attendance,
    overtime,
    leaves: [],
    paySlips: [],
  });

  // Present days = 2 (c-1 + c-gd). Neither attendance-less Tuesday OT nor Friday OT-only adds a present day.
  assert.equal(sal.presentDays, 2);
  assert.equal(payroll.presentDays, 2);
  assert.equal(grouped[0].presentCount, 2);
  assert.equal(report.months[11].presentDays, 2);
  assert.equal(recon.lifetimeStats.presentDays, 2);

  // Total OT hours = 7 (3 weekday + 4 Friday OT-only) across every module
  assert.equal(sal.otHours, 7);
  assert.equal(payroll.totalOtHours, 7);
  assert.equal(grouped[0].totalOtHours, 7);
  assert.equal(report.totalOtHours, 7);
  assert.equal(recon.lifetimeStats.totalOtHours, 7);

  // Friday OT-only = 1 (4h); ordinary weekday OT-only = 1 (3h)
  assert.equal(sal.fridayOvertimeDays, 1);
  assert.equal(sal.fridayOvertimeHours, 4);
  assert.equal(sal.weekdayOtOnlyDays, 1);
  assert.equal(sal.weekdayOtOnlyHours, 3);
  assert.equal(grouped[0].fridayOvertimeOnlyCount, 1);
  assert.equal(grouped[0].weekdayOtOnlyCount, 1);

  // Yearly report working hours summary honestly reports insufficient_data
  assert.equal(report.workingHoursSummary.status, 'insufficient_data');
});

test('P4.2-12: Legal verification guard (Sec. 105 is UNVERIFIED, never 11h) and EN/BN parity', () => {
  assert.equal(SECTION_105_SPREAD_OVER_LEGAL_STATUS, 'UNVERIFIED');
  assert.equal(WORKING_TIME_LEGAL_METADATA.section105SpreadOver.enforcedHours, null);
  assert.equal(WORKING_TIME_LEGAL_METADATA.section105SpreadOver.status, 'UNVERIFIED');

  const en = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'src/i18n/en.json'), 'utf8'));
  const bn = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'src/i18n/bn.json'), 'utf8'));
  assert.deepEqual(flattenKeys(en), flattenKeys(bn));
});
