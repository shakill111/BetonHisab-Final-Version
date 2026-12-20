import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  DEFAULT_ATTENDANCE_BONUS_MIN_PRESENT_DAYS,
  STANDARD_SHIFT_END_MINUTES,
  calculateOtFromEndTime,
  getSmartAllowancesForOt,
  resolveAttendanceBonusBannerState,
} from './calculations';
import {
  DEFAULT_GENERAL_DUTY_BREAK_MINUTES,
  SECTION_105_SPREAD_OVER_LEGAL_STATUS,
  STANDARD_NORMAL_SHIFT_HOURS,
  WORKING_TIME_LEGAL_METADATA,
  calculateGeneralDutyOtFromTimeRange,
  parseHHMMToMinutes,
} from './fridayDutyEngine';
import { calculateMonthSalary } from './salaryEngine';
import {
  createBlankWorkplaceSettingsVersion,
  resolveWorkplaceSettingsForDate,
} from './workplaceSettingsResolver';
import type {
  AttendanceRecord,
  WageGrade,
  WorkerProfile,
  WorkplaceSettingsVersion,
} from '../types/rmg';

const baseGrade: WageGrade = {
  id: 'g-p461',
  grade_name: 'Grade 4',
  basic_wage: 9000,
  house_rent: 4500,
  medical: 750,
  conveyance: 450,
  food: 1250,
  default_ot_rate: 86.54,
};

const baseProfile: WorkerProfile = {
  id: 'u-p461',
  full_name: 'Test Worker',
  company_id: 'custom',
  custom_company_name: 'Test Factory',
  branch: 'Main',
  worker_id: 'W-461',
  join_date: '2025-01-01',
  employment_category: 'worker',
  grade_id: baseGrade.id,
  designation: 'operator',
  gender: 'female',
  blood_group: '',
  height: '',
  weight: null,
  address: '',
  base_salary: 12500,
  contract_basic_wage: null,
  custom_ot_rate: null,
  dearness_allowance: 0,
  snack_bill_rate: 40,
  night_bill_rate: 100,
  attendance_bonus: 500,
  target_bonus: 0,
  festival_bonus: 0,
  emergency_contact_name: '',
  emergency_contact_phone: '',
} as WorkerProfile;

function makeAttendance(monthYear: string, presentCount: number, absentCount = 0): AttendanceRecord[] {
  const rows: AttendanceRecord[] = [];
  let day = 1;
  for (let i = 0; i < presentCount; i++) {
    rows.push({
      id: `att-p-${day}`,
      user_id: baseProfile.id,
      date: `${monthYear}-${String(day).padStart(2, '0')}`,
      status: 'present',
      note: '',
      is_holiday_adjustment: false,
      duty_type: 'normal',
    });
    day++;
  }
  for (let i = 0; i < absentCount; i++) {
    rows.push({
      id: `att-a-${day}`,
      user_id: baseProfile.id,
      date: `${monthYear}-${String(day).padStart(2, '0')}`,
      status: 'absent',
      note: '',
      is_holiday_adjustment: false,
      duty_type: 'normal',
    });
    day++;
  }
  return rows;
}

// ============================================================================
// P46-A1 — End-time OT calculation with effective shift end
// ============================================================================

test('P46.1-A1-01: calculateOtFromEndTime respects configured shift end at 17:00, 18:00, and 19:00', () => {
  assert.equal(calculateOtFromEndTime('20:00', 17 * 60).hours, 3);
  assert.equal(calculateOtFromEndTime('20:00', 18 * 60).hours, 2);
  assert.equal(calculateOtFromEndTime('21:30', 19 * 60).hours, 2.5);
  assert.equal(calculateOtFromEndTime('18:00', 18 * 60).hours, 0);
});

test('P46.1-A1-02: overnight end-time calculation relative to configured shift end', () => {
  const res18To02 = calculateOtFromEndTime('02:00', 18 * 60);
  assert.equal(res18To02.hours, 8);
  assert.equal(res18To02.endsAfterMidnight, true);
  assert.equal(res18To02.endsAfter8Pm, true);

  const res17To00 = calculateOtFromEndTime('00:00', 17 * 60);
  assert.equal(res17To00.hours, 7);
  assert.equal(res17To00.endsAfterMidnight, true);

  // Night shift ending after midnight (02:00 -> 04:00 = 2h, must NOT wrap to 26h)
  const resNightShift = calculateOtFromEndTime('04:00', 2 * 60);
  assert.equal(resNightShift.hours, 2);
  assert.equal(resNightShift.endsAfterMidnight, false);

  // Ordinary earlier same-day times must NOT wrap as overnight extensions
  const earlier16 = calculateOtFromEndTime('16:00', 18 * 60);
  assert.equal(earlier16.hours, 0);
  assert.equal(earlier16.endsAfterMidnight, false);

  const earlier09 = calculateOtFromEndTime('09:00', 18 * 60);
  assert.equal(earlier09.hours, 0);
  assert.equal(earlier09.endsAfterMidnight, false);

  // Late night shift wrapping across midnight
  const lateShift = calculateOtFromEndTime('01:00', 23 * 60);
  assert.equal(lateShift.hours, 2);
  assert.equal(lateShift.endsAfterMidnight, true);
});

test('P46.1-A1-03: missing/invalid configured shift end falls back safely to 17:00', () => {
  assert.equal(STANDARD_SHIFT_END_MINUTES, 17 * 60);
  assert.equal(calculateOtFromEndTime('20:00').hours, 3);
  assert.equal(calculateOtFromEndTime('20:00', undefined).hours, 3);
  assert.equal(calculateOtFromEndTime('20:00', null).hours, 3);
  assert.equal(calculateOtFromEndTime('20:00', Number.NaN).hours, 3);
  assert.equal(calculateOtFromEndTime('20:00', -60).hours, 3);
  assert.equal(calculateOtFromEndTime('20:00', 24 * 60).hours, 3);
});

test('P46.1-A1-04: invalid time inputs return zero OT safely', () => {
  for (const bad of ['', '25:00', '12:60', 'abc', '9:00', '20:00:00']) {
    const res = calculateOtFromEndTime(bad, 18 * 60);
    assert.deepEqual(res, { hours: 0, endsAfter8Pm: false, endsAfterMidnight: false });
  }
});

test('P46.1-A1-05: getSmartAllowancesForOt forwards shiftEndMinutes without altering allowance rules', () => {
  // Backward compatible 1-arg / omitted shiftEndMinutes
  assert.deepEqual(getSmartAllowancesForOt({ mode: 'endTime', hours: 3, endTime: '20:00' }), {
    snackBill: true,
    nightBill: false,
  });
  // With configured 18:00 shift end, 02:00 next day still triggers snack + night
  assert.deepEqual(
    getSmartAllowancesForOt({ mode: 'endTime', hours: 8, endTime: '02:00', shiftEndMinutes: 18 * 60 }),
    { snackBill: true, nightBill: true }
  );
  // Early-morning night shift ending at 02:00, leaving at 04:00 is NOT post-midnight extension
  assert.deepEqual(
    getSmartAllowancesForOt({ mode: 'endTime', hours: 2, endTime: '04:00', shiftEndMinutes: 2 * 60 }),
    { snackBill: false, nightBill: false }
  );
  // Hours mode remains completely unchanged
  assert.deepEqual(getSmartAllowancesForOt({ mode: 'hours', hours: 2.5 }), {
    snackBill: false,
    nightBill: false,
  });
  assert.deepEqual(getSmartAllowancesForOt({ mode: 'hours', hours: 3 }), {
    snackBill: true,
    nightBill: false,
  });
  assert.deepEqual(getSmartAllowancesForOt({ mode: 'hours', hours: 7 }), {
    snackBill: true,
    nightBill: true,
  });
});

// ============================================================================
// P46-A2 — Date-effective normal working hours & break for General Duty OT
// ============================================================================

test('P46.1-A2-01: General Duty time-range OT regression examples match exact expectations', () => {
  assert.equal(
    calculateGeneralDutyOtFromTimeRange({
      startTime: '08:00',
      endTime: '22:00',
      breakMinutes: 60,
      regularShiftHours: 8,
    }).otHours,
    5
  );
  assert.equal(
    calculateGeneralDutyOtFromTimeRange({
      startTime: '08:00',
      endTime: '22:00',
      breakMinutes: 30,
      regularShiftHours: 8,
    }).otHours,
    5.5
  );
  assert.equal(
    calculateGeneralDutyOtFromTimeRange({
      startTime: '09:00',
      endTime: '22:00',
      breakMinutes: 60,
      regularShiftHours: 8,
    }).otHours,
    4
  );
  assert.equal(
    calculateGeneralDutyOtFromTimeRange({
      startTime: '09:00',
      endTime: '22:00',
      breakMinutes: 60,
      regularShiftHours: 7,
    }).otHours,
    5
  );
});

test('P46.1-A2-02: resolveWorkplaceSettingsForDate feeds date-effective shift end, regular hours, and break cleanly', () => {
  const v1: WorkplaceSettingsVersion = {
    ...createBlankWorkplaceSettingsVersion({ id: 'v1', effectiveFrom: '2026-01-01', weeklyOffDay: 5 }),
    effective_to: '2026-05-31',
    shift_start: '08:00',
    shift_end: '17:00',
    normal_daily_working_hours: 8,
    break_duration_minutes: 60,
    shift_provenance: 'user_entered',
  };
  const v2: WorkplaceSettingsVersion = {
    ...createBlankWorkplaceSettingsVersion({ id: 'v2', effectiveFrom: '2026-06-01', weeklyOffDay: 5 }),
    shift_start: '09:00',
    shift_end: '18:00',
    normal_daily_working_hours: 7,
    break_duration_minutes: 30,
    shift_provenance: 'user_entered',
  };

  const may = resolveWorkplaceSettingsForDate({ versions: [v1, v2], referenceDate: '2026-05-15' });
  const jun = resolveWorkplaceSettingsForDate({ versions: [v1, v2], referenceDate: '2026-06-15' });
  const missing = resolveWorkplaceSettingsForDate({ versions: [], referenceDate: '2026-06-15' });

  assert.equal(may.shiftDataStatus, 'configured');
  assert.equal(parseHHMMToMinutes(may.shiftEnd), 17 * 60);
  assert.equal(may.normalDailyWorkingHours, 8);
  assert.equal(may.breakDurationMinutes, 60);

  assert.equal(jun.shiftDataStatus, 'configured');
  assert.equal(parseHHMMToMinutes(jun.shiftEnd), 18 * 60);
  assert.equal(jun.normalDailyWorkingHours, 7);
  assert.equal(jun.breakDurationMinutes, 30);

  // Missing settings never fabricate verified company settings
  assert.equal(missing.shiftDataStatus, 'insufficient_data');
  assert.equal(missing.shiftEnd, null);
  assert.equal(missing.normalDailyWorkingHours, null);
  assert.equal(missing.breakDurationMinutes, null);

  // Fallback remains backward compatible (8h regular, 60m break)
  assert.equal(STANDARD_NORMAL_SHIFT_HOURS, 8);
  assert.equal(DEFAULT_GENERAL_DUTY_BREAK_MINUTES, 60);

  // User-edited break overrides the configured default cleanly
  const userEditedCalc = calculateGeneralDutyOtFromTimeRange({
    startTime: '09:00',
    endTime: '22:00',
    breakMinutes: 45,
    regularShiftHours: jun.normalDailyWorkingHours ?? STANDARD_NORMAL_SHIFT_HOURS,
  });
  assert.equal(userEditedCalc.otHours, 5.25);
});

test('P46.1-A2-03: DailyLogBottomSheet wires effective settings on all paths, preserves saved break, and keeps Sec 105 UNVERIFIED', () => {
  const sheetSrc = fs.readFileSync('src/components/DailyLogBottomSheet.tsx', 'utf8');

  // Reuses existing resolver directly
  assert.match(sheetSrc, /resolveWorkplaceSettingsForDate\(/);

  // Every calculateOtFromEndTime call passes effectiveShiftEndMinutes
  const otEndCalls = sheetSrc.match(/calculateOtFromEndTime\([^)]*\)/g) ?? [];
  assert.ok(otEndCalls.length >= 4, `Expected >= 4 calculateOtFromEndTime calls, got ${otEndCalls.length}`);
  for (const call of otEndCalls) {
    assert.match(call, /effectiveShiftEndMinutes/, `Missing effectiveShiftEndMinutes in: ${call}`);
  }

  // Every calculateGeneralDutyOtFromTimeRange call passes effectiveRegularShiftHours
  const gdCalls = sheetSrc.match(/calculateGeneralDutyOtFromTimeRange\(\{[\s\S]*?\}\)/g) ?? [];
  assert.ok(gdCalls.length >= 4, `Expected >= 4 calculateGeneralDutyOtFromTimeRange calls, got ${gdCalls.length}`);
  for (const call of gdCalls) {
    assert.match(call, /regularShiftHours:\s*effectiveRegularShiftHours/, `Missing regularShiftHours in: ${call}`);
  }

  // Smart allowance endTime calls forward effectiveShiftEndMinutes
  assert.match(sheetSrc, /shiftEndMinutes:\s*effectiveShiftEndMinutes/);

  // Existing time_range record preserves saved overtime_break_duration on hydration & input-method toggle
  assert.match(sheetSrc, /setBreakMinutesInput\(String\(existingOt\.overtime_break_duration \?\? 0\)\)/);
  assert.match(sheetSrc, /existingOtForDate\.overtime_entry_method !== 'time_range'/);

  // Historical save uses computedOtHours directly
  assert.match(sheetSrc, /otHours:\s*hasOt \? computedOtHours : 0/);
  assert.match(sheetSrc, /otHours:\s*isAbsentMode \|\| !hasOt \? 0 : computedOtHours/);

  // Section 105 legal status remains UNVERIFIED with enforcedHours: null
  assert.equal(SECTION_105_SPREAD_OVER_LEGAL_STATUS, 'UNVERIFIED');
  assert.equal(WORKING_TIME_LEGAL_METADATA.section105SpreadOver.enforcedHours, null);
});

// ============================================================================
// P46-E1 — Dashboard Attendance Bonus UI state & EN/BN i18n parity
// ============================================================================

test('P46.1-E1-01: resolveAttendanceBonusBannerState enforces green eligible only when 0 absences AND eligible', () => {
  assert.equal(
    resolveAttendanceBonusBannerState({ absentDays: 0, attendanceBonusEligible: true }),
    'eligible'
  );
  assert.equal(
    resolveAttendanceBonusBannerState({ absentDays: 0, attendanceBonusEligible: false }),
    'in_progress'
  );
  assert.equal(
    resolveAttendanceBonusBannerState({ absentDays: 1, attendanceBonusEligible: false }),
    'missed'
  );
  // Defensive: even if eligible flag were true alongside an absence, never show green eligible
  assert.equal(
    resolveAttendanceBonusBannerState({ absentDays: 1, attendanceBonusEligible: true }),
    'missed'
  );
});

test('P46.1-E1-02: salaryEngine output maps cleanly to missed / in_progress / eligible banner states', () => {
  assert.equal(DEFAULT_ATTENDANCE_BONUS_MIN_PRESENT_DAYS, 26);

  const eligiblePayroll = calculateMonthSalary(baseProfile.id, 3, 2026, {
    profile: baseProfile,
    grade: baseGrade,
    attendance: makeAttendance('2026-03', 26, 0),
    overtime: [],
    leaves: [],
  });
  assert.equal(eligiblePayroll.absentDays, 0);
  assert.equal(eligiblePayroll.attendanceBonusEligible, true);
  assert.equal(
    resolveAttendanceBonusBannerState({
      absentDays: eligiblePayroll.absentDays,
      attendanceBonusEligible: eligiblePayroll.attendanceBonusEligible,
    }),
    'eligible'
  );

  const progressPayroll = calculateMonthSalary(baseProfile.id, 3, 2026, {
    profile: baseProfile,
    grade: baseGrade,
    attendance: makeAttendance('2026-03', 15, 0),
    overtime: [],
    leaves: [],
  });
  assert.equal(progressPayroll.absentDays, 0);
  assert.equal(progressPayroll.attendanceBonusEligible, false);
  assert.equal(progressPayroll.attendanceBonus, 0);
  assert.equal(
    resolveAttendanceBonusBannerState({
      absentDays: progressPayroll.absentDays,
      attendanceBonusEligible: progressPayroll.attendanceBonusEligible,
    }),
    'in_progress'
  );

  const missedPayroll = calculateMonthSalary(baseProfile.id, 3, 2026, {
    profile: baseProfile,
    grade: baseGrade,
    attendance: makeAttendance('2026-03', 26, 1),
    overtime: [],
    leaves: [],
  });
  assert.equal(missedPayroll.absentDays, 1);
  assert.equal(missedPayroll.attendanceBonusEligible, false);
  assert.equal(
    resolveAttendanceBonusBannerState({
      absentDays: missedPayroll.absentDays,
      attendanceBonusEligible: missedPayroll.attendanceBonusEligible,
    }),
    'missed'
  );
});

test('P46.1-E1-03: DashboardPage uses all three explicit banner states and EN/BN translations exist with matching placeholders', () => {
  const dashSrc = fs.readFileSync('src/pages/DashboardPage.tsx', 'utf8');
  assert.match(dashSrc, /resolveAttendanceBonusBannerState\(/);
  assert.match(dashSrc, /bannerState === 'missed'/);
  assert.match(dashSrc, /bannerState === 'eligible'/);
  assert.match(dashSrc, /dashboard\.bonusMissedTitle/);
  assert.match(dashSrc, /dashboard\.bonusWillGetTitle/);
  assert.match(dashSrc, /dashboard\.bonusProgressTitle/);
  assert.match(dashSrc, /dashboard\.bonusProgressDesc/);

  const en = JSON.parse(fs.readFileSync('src/i18n/en.json', 'utf8')) as Record<string, Record<string, string>>;
  const bn = JSON.parse(fs.readFileSync('src/i18n/bn.json', 'utf8')) as Record<string, Record<string, string>>;

  const keysToVerify: Array<[string, string, string[]]> = [
    ['dashboard', 'bonusProgressTitle', []],
    ['dashboard', 'bonusProgressDesc', ['{{present}}', '{{target}}']],
    ['dailyLog', 'endTimeLabelConfigured', ['{{shiftEnd}}']],
    ['dailyLog', 'endTimeHintConfigured', ['{{shiftEnd}}', '{{hours}}']],
    ['dailyLog', 'endTimeHintFallback', ['{{hours}}']],
    ['dailyLog', 'shiftScheduleLineConfigured', ['{{startTime}}', '{{shiftEnd}}', '{{endTime}}']],
    ['dailyLog', 'fallbackShiftNote', []],
    ['fridayDuty', 'generalOtRangeSummaryDynamic', ['{{net}}', '{{regular}}', '{{ot}}']],
  ];

  for (const [ns, key, placeholders] of keysToVerify) {
    assert.ok(en[ns]?.[key]?.trim(), `Missing EN key ${ns}.${key}`);
    assert.ok(bn[ns]?.[key]?.trim(), `Missing BN key ${ns}.${key}`);
    for (const ph of placeholders) {
      assert.ok(en[ns][key].includes(ph), `EN ${ns}.${key} missing placeholder ${ph}`);
      assert.ok(bn[ns][key].includes(ph), `BN ${ns}.${key} missing placeholder ${ph}`);
    }
  }
});
