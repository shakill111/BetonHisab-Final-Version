import test from 'node:test';
import assert from 'node:assert/strict';
import { RMG_2026_GRADES } from '../data/rmgReference';
import type { AttendanceRecord, OvertimeRecord, WorkerProfile } from '../types/rmg';
import { calculateDailyEarningBreakdown } from './calculations';
import { reconcileAppDataForSettlement } from './finalSettlementEngine';
import {
  SECTION_105_SPREAD_OVER_LEGAL_STATUS,
  classifyDayDuty,
  isOvertimeOnlyDutyRecord,
} from './fridayDutyEngine';
import { buildMonthlyGroupedHistory } from './historyGrouping';
import { classifyCalendarDay } from './leaveHolidayEngine';
import { calculateMonthSalary } from './salaryEngine';

const grade4_2026 = RMG_2026_GRADES[3]; // ৳17,000 gross, ৳9,180 basic, ৳88.27/hr OT

const profile: WorkerProfile = {
  id: 'u-p421',
  full_name: 'Phase 4.2.1 Worker',
  company_id: 'comp-1',
  branch: 'Main',
  worker_id: 'RMG-P421',
  join_date: '2024-01-01',
  wage_schedule_id: 'rmg-2026',
  grade_id: grade4_2026.id,
  base_salary: 17000,
  custom_ot_rate: null,
  attendance_bonus: 300,
  target_bonus: 0,
  festival_bonus: 9180,
};

test('P4.2.1-01: Friday + attendance-less + explicit overtime_duty = weekly-off OT', () => {
  const friday = '2026-12-11';
  const otFriday: OvertimeRecord = {
    id: 'ot-fri-1',
    user_id: 'u-p421',
    date: friday,
    hours: 5,
    snack_bill: true,
    night_bill: false,
    calculated_amount: 481.35, // 5 * 88.27 + 40
    duty_type: 'overtime_duty',
  };

  assert.equal(isOvertimeOnlyDutyRecord(otFriday, null, 5), true);
  assert.equal(isOvertimeOnlyDutyRecord(otFriday, null, 6), false); // Saturday off-day != Friday

  const cls = classifyDayDuty({ date: friday, attendance: null, overtime: otFriday, weeklyOffDay: 5 });
  assert.equal(cls.classification, 'weekly_off_overtime_duty');
  assert.equal(cls.reason, 'explicit_weekly_off_overtime_duty');
  assert.equal(cls.isWeeklyOffOtOnly, true);
  assert.equal(cls.needsReview, false);

  assert.equal(
    classifyCalendarDay({ isoDate: friday, ot: otFriday, weeklyOffDay: 5 }),
    'overtime_only_duty'
  );
  assert.equal(
    calculateDailyEarningBreakdown({
      date: friday,
      overtimeDutyType: otFriday.duty_type,
      weeklyOffDay: 5,
      grade: grade4_2026,
      otEarned: otFriday.calculated_amount,
    }).formulaType,
    'overtime_only'
  );
});

test('P4.2.1-02: Tuesday + attendance-less + explicit overtime_duty = unknown_needs_review, NOT Friday OT (OT pay preserved)', () => {
  const tuesday = '2026-12-08';
  const otTuesday: OvertimeRecord = {
    id: 'ot-tue-conflict',
    user_id: 'u-p421',
    date: tuesday,
    hours: 3,
    snack_bill: true,
    night_bill: false,
    calculated_amount: 304.81, // 3 * 88.27 + 40
    duty_type: 'overtime_duty',
  };

  assert.equal(isOvertimeOnlyDutyRecord(otTuesday, null, 5), false);

  const cls = classifyDayDuty({ date: tuesday, attendance: null, overtime: otTuesday, weeklyOffDay: 5 });
  assert.equal(cls.classification, 'unknown_needs_review');
  assert.equal(cls.reason, 'overtime_duty_on_non_weekly_off_date');
  assert.equal(cls.needsReview, true);
  assert.equal(cls.isWeeklyOffOtOnly, false);
  assert.equal(cls.isOrdinaryWeekdayOtOnly, false);

  assert.equal(
    classifyCalendarDay({ isoDate: tuesday, ot: otTuesday, weeklyOffDay: 5 }),
    'none'
  );

  const breakdown = calculateDailyEarningBreakdown({
    date: tuesday,
    overtimeDutyType: otTuesday.duty_type,
    weeklyOffDay: 5,
    grade: grade4_2026,
    otEarned: otTuesday.calculated_amount,
  });
  assert.equal(breakdown.formulaType, 'needs_review');
  assert.equal(breakdown.otComponent, 304.81);
  assert.equal(breakdown.total, 304.81);

  const sal = calculateMonthSalary('u-p421', 12, 2026, {
    profile,
    grade: grade4_2026,
    attendance: [],
    overtime: [otTuesday],
    weeklyOffDay: 5,
  });
  assert.equal(sal.fridayOvertimeDays, 0);
  assert.equal(sal.fridayOvertimeHours, 0);
  assert.equal(sal.presentDays, 0);
  assert.ok(sal.needsReviewDates.includes(tuesday));
  // Original OT hours and payment preserved intact!
  assert.equal(sal.otHours, 3);
  assert.equal(sal.otAmount, 264.81);
  assert.equal(sal.snackAllowance, 40);

  const grouped = buildMonthlyGroupedHistory({
    attendance: [],
    overtime: [otTuesday],
    grade: grade4_2026,
    weeklyOffDay: 5,
  });
  assert.equal(grouped[0].fridayOvertimeOnlyCount, 0);
  assert.equal(grouped[0].needsReviewCount, 1);
  assert.equal(grouped[0].totalOtHours, 3);
});

test('P4.2.1-03: Friday + attendance-less + regular_ot = unknown_needs_review, NOT Friday OT', () => {
  const friday = '2026-12-18';
  const otFriReg: OvertimeRecord = {
    id: 'ot-fri-reg',
    user_id: 'u-p421',
    date: friday,
    hours: 4,
    snack_bill: false,
    night_bill: false,
    calculated_amount: 353.08,
    duty_type: 'regular_ot',
  };

  assert.equal(isOvertimeOnlyDutyRecord(otFriReg, null, 5), false);

  const cls = classifyDayDuty({ date: friday, attendance: null, overtime: otFriReg, weeklyOffDay: 5 });
  assert.equal(cls.classification, 'unknown_needs_review');
  assert.equal(cls.reason, 'ambiguous_weekly_off_ot_missing_duty_type');
  assert.equal(cls.needsReview, true);
  assert.equal(cls.isWeeklyOffOtOnly, false);

  const sal = calculateMonthSalary('u-p421', 12, 2026, {
    profile,
    grade: grade4_2026,
    attendance: [],
    overtime: [otFriReg],
    weeklyOffDay: 5,
  });
  assert.equal(sal.fridayOvertimeDays, 0);
  assert.equal(sal.fridayOvertimeHours, 0);
  assert.ok(sal.needsReviewDates.includes(friday));
  assert.equal(sal.otHours, 4);
  assert.equal(sal.otAmount, 353.08);
});

test('P4.2.1-04: Friday + absent attendance + positive explicit overtime_duty = unknown_needs_review, NOT confirmed Friday OT', () => {
  const friday = '2026-12-25';
  const absAtt: AttendanceRecord = {
    id: 'att-abs-fri',
    user_id: 'u-p421',
    date: friday,
    status: 'absent',
    note: '',
    is_holiday_adjustment: false,
  };
  const otFri: OvertimeRecord = {
    id: 'ot-fri-pos',
    user_id: 'u-p421',
    date: friday,
    hours: 4,
    snack_bill: true,
    night_bill: false,
    calculated_amount: 393.08,
    duty_type: 'overtime_duty',
  };

  assert.equal(isOvertimeOnlyDutyRecord(otFri, absAtt, 5), false);

  const cls = classifyDayDuty({ date: friday, attendance: absAtt, overtime: otFri, weeklyOffDay: 5 });
  assert.equal(cls.classification, 'unknown_needs_review');
  assert.equal(cls.reason, 'absent_with_positive_overtime');
  assert.equal(cls.needsReview, true);
  assert.equal(cls.isWeeklyOffOtOnly, false);

  const sal = calculateMonthSalary('u-p421', 12, 2026, {
    profile,
    grade: grade4_2026,
    attendance: [absAtt],
    overtime: [otFri],
    weeklyOffDay: 5,
  });
  assert.equal(sal.fridayOvertimeDays, 0);
  assert.equal(sal.fridayOvertimeHours, 0);
  assert.ok(sal.needsReviewDates.includes(friday));
  // Original OT preserved without silent deletion
  assert.equal(sal.otHours, 4);
  assert.equal(sal.otAmount, 353.08);
  assert.equal(sal.snackAllowance, 40);
});

test('P4.2.1-05: Ordinary weekday regular_ot remains weekday OT (not Friday OT, not needs_review)', () => {
  const wednesday = '2026-12-09';
  const otWed: OvertimeRecord = {
    id: 'ot-wed-reg',
    user_id: 'u-p421',
    date: wednesday,
    hours: 2,
    snack_bill: false,
    night_bill: false,
    calculated_amount: 176.54,
    duty_type: 'regular_ot',
  };

  assert.equal(isOvertimeOnlyDutyRecord(otWed, null, 5), false);
  const cls = classifyDayDuty({ date: wednesday, attendance: null, overtime: otWed, weeklyOffDay: 5 });
  assert.equal(cls.classification, 'weekday_ot_only');
  assert.equal(cls.isOrdinaryWeekdayOtOnly, true);
  assert.equal(cls.isWeeklyOffOtOnly, false);
  assert.equal(cls.needsReview, false);

  const sal = calculateMonthSalary('u-p421', 12, 2026, {
    profile,
    grade: grade4_2026,
    attendance: [],
    overtime: [otWed],
    weeklyOffDay: 5,
  });
  assert.equal(sal.weekdayOtOnlyDays, 1);
  assert.equal(sal.weekdayOtOnlyHours, 2);
  assert.equal(sal.fridayOvertimeDays, 0);
  assert.equal(sal.needsReviewDates.length, 0);
});

test('P4.2.1-06: SalaryEngine, HistoryGrouping, and FinalSettlement remain fully consistent across mixed records', () => {
  const attendance: AttendanceRecord[] = [
    {
      id: 'att-normal',
      user_id: 'u-p421',
      date: '2026-12-07', // Mon present
      status: 'present',
      duty_type: 'normal',
      note: '',
      is_holiday_adjustment: false,
    },
    {
      id: 'att-abs-fri',
      user_id: 'u-p421',
      date: '2026-12-25', // Fri absent conflicting with positive OT
      status: 'absent',
      note: '',
      is_holiday_adjustment: false,
    },
  ];
  const overtime: OvertimeRecord[] = [
    {
      id: 'ot-tue-bad',
      user_id: 'u-p421',
      date: '2026-12-08', // Tue explicit overtime_duty -> needs review
      hours: 2,
      snack_bill: false,
      night_bill: false,
      calculated_amount: 176.54,
      duty_type: 'overtime_duty',
    },
    {
      id: 'ot-wed-ok',
      user_id: 'u-p421',
      date: '2026-12-09', // Wed regular_ot -> ordinary weekday OT
      hours: 3,
      snack_bill: true,
      night_bill: false,
      calculated_amount: 304.81,
      duty_type: 'regular_ot',
    },
    {
      id: 'ot-fri-ok',
      user_id: 'u-p421',
      date: '2026-12-11', // Fri explicit overtime_duty -> confirmed Friday OT
      hours: 4,
      snack_bill: true,
      night_bill: false,
      calculated_amount: 393.08,
      duty_type: 'overtime_duty',
    },
    {
      id: 'ot-fri-abs',
      user_id: 'u-p421',
      date: '2026-12-25', // Fri absent + positive overtime_duty -> needs review
      hours: 5,
      snack_bill: false,
      night_bill: false,
      calculated_amount: 441.35,
      duty_type: 'overtime_duty',
    },
  ];

  const sal = calculateMonthSalary('u-p421', 12, 2026, {
    profile,
    grade: grade4_2026,
    attendance,
    overtime,
    weeklyOffDay: 5,
  });
  const grouped = buildMonthlyGroupedHistory({
    attendance,
    overtime,
    grade: grade4_2026,
    weeklyOffDay: 5,
  });
  const recon = reconcileAppDataForSettlement({
    userId: 'u-p421',
    joinDate: '2024-01-01',
    separationDate: '2026-12-31',
    profile,
    grade: grade4_2026,
    attendance,
    overtime,
    leaves: [],
    paySlips: [],
    weeklyOffDay: 5,
  });

  // Confirmed present days = 1 across every engine
  assert.equal(sal.presentDays, 1);
  assert.equal(grouped[0].presentCount, 1);
  assert.equal(recon.lifetimeStats.presentDays, 1);

  // Total OT hours = 2 + 3 + 4 + 5 = 14 preserved across every engine
  assert.equal(sal.otHours, 14);
  assert.equal(grouped[0].totalOtHours, 14);
  assert.equal(recon.lifetimeStats.totalOtHours, 14);

  // Only Dec 11 (4h) is confirmed Friday OT-only
  assert.equal(sal.fridayOvertimeDays, 1);
  assert.equal(sal.fridayOvertimeHours, 4);
  assert.equal(grouped[0].fridayOvertimeOnlyCount, 1);

  // Only Dec 9 (3h) is ordinary weekday OT-only
  assert.equal(sal.weekdayOtOnlyDays, 1);
  assert.equal(sal.weekdayOtOnlyHours, 3);
  assert.equal(grouped[0].weekdayOtOnlyCount, 1);

  // Both conflicting records (Dec 8 Tue overtime_duty & Dec 25 Fri absent+OT) flagged
  assert.deepEqual(sal.needsReviewDates, ['2026-12-08', '2026-12-25']);
  assert.equal(grouped[0].needsReviewCount, 2);

  // Section 105 legal status remains UNVERIFIED
  assert.equal(SECTION_105_SPREAD_OVER_LEGAL_STATUS, 'UNVERIFIED');
});

test('P4.2.1-07: Custom weeklyOffDay (Saturday=6) verifies configured weekly-off date accurately', () => {
  const saturday = '2026-12-12';
  const friday = '2026-12-11';
  const otSat: OvertimeRecord = {
    id: 'ot-sat',
    user_id: 'u-p421',
    date: saturday,
    hours: 4,
    snack_bill: false,
    night_bill: false,
    calculated_amount: 353.08,
    duty_type: 'overtime_duty',
  };
  const otFri: OvertimeRecord = {
    id: 'ot-fri',
    user_id: 'u-p421',
    date: friday,
    hours: 4,
    snack_bill: false,
    night_bill: false,
    calculated_amount: 353.08,
    duty_type: 'overtime_duty',
  };

  // With Saturday configured as weeklyOffDay: Saturday is confirmed weekly-off OT, Friday is conflict!
  assert.equal(isOvertimeOnlyDutyRecord(otSat, null, 6), true);
  assert.equal(isOvertimeOnlyDutyRecord(otFri, null, 6), false);
  assert.equal(
    classifyDayDuty({ date: saturday, overtime: otSat, weeklyOffDay: 6 }).classification,
    'weekly_off_overtime_duty'
  );
  assert.equal(
    classifyDayDuty({ date: friday, overtime: otFri, weeklyOffDay: 6 }).reason,
    'overtime_duty_on_non_weekly_off_date'
  );
});
