import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CALENDAR_LEGEND_GROUPS,
  CALENDAR_LEGEND_ITEMS,
  buildMonthlyAttendanceStrip,
  countCalendarLegendMatches,
  resolveCalendarLegendKey,
  toggleCalendarLegendFilter,
} from './calendarLegend';

test('calendar legend groups cover all 12 items symmetrically with zero duplicates', () => {
  const groupedKeys = CALENDAR_LEGEND_GROUPS.flatMap((g) => g.items.map((i) => i.key));
  assert.equal(groupedKeys.length, CALENDAR_LEGEND_ITEMS.length);
  assert.equal(new Set(groupedKeys).size, 12);
  // Every group is balanced for a 2-column mobile/desktop grid
  for (const group of CALENDAR_LEGEND_GROUPS) {
    assert.equal(group.items.length % 2, 0, `Group ${group.key} should have an even count`);
  }
});

test('resolveCalendarLegendKey maps every calendar day classification consistently', () => {
  const base = { hasLinkedAltHoliday: false, isApprovedLeave: false, isWeeklyOff: false };

  assert.equal(resolveCalendarLegendKey({ ...base, dayClass: 'general_duty' }), 'general_duty');
  assert.equal(resolveCalendarLegendKey({ ...base, dayClass: 'overtime_only_duty' }), 'friday_ot');
  assert.equal(resolveCalendarLegendKey({ ...base, dayClass: 'friday_duty_legacy' }), 'friday_ot');
  assert.equal(resolveCalendarLegendKey({ ...base, dayClass: 'present' }), 'present');
  assert.equal(resolveCalendarLegendKey({ ...base, dayClass: 'absent' }), 'absent');
  assert.equal(resolveCalendarLegendKey({ ...base, dayClass: 'holiday_duty_legacy' }), 'govt_holiday');
  assert.equal(resolveCalendarLegendKey({ ...base, dayClass: 'government_holiday' }), 'govt_holiday');
  assert.equal(resolveCalendarLegendKey({ ...base, dayClass: 'festival_holiday' }), 'festival_holiday');
  assert.equal(resolveCalendarLegendKey({ ...base, dayClass: 'factory_declared_holiday' }), 'factory_holiday');
  assert.equal(
    resolveCalendarLegendKey({ ...base, dayClass: 'compensatory_weekly_holiday' }),
    'comp_weekly_holiday'
  );
  assert.equal(resolveCalendarLegendKey({ ...base, dayClass: 'alternative_holiday' }), 'alt_holiday');
  assert.equal(resolveCalendarLegendKey({ ...base, dayClass: 'unpaid_leave' }), 'unpaid_leave');
  assert.equal(resolveCalendarLegendKey({ ...base, dayClass: 'casual_leave' }), 'leave');
  assert.equal(resolveCalendarLegendKey({ ...base, dayClass: 'sick_leave' }), 'leave');
  assert.equal(resolveCalendarLegendKey({ ...base, dayClass: 'earned_leave' }), 'leave');
  assert.equal(resolveCalendarLegendKey({ ...base, dayClass: 'maternity_leave' }), 'leave');
  assert.equal(resolveCalendarLegendKey({ ...base, dayClass: 'custom_leave' }), 'leave');
  assert.equal(resolveCalendarLegendKey({ ...base, dayClass: 'weekly_off' }), 'weekly_off');
  assert.equal(resolveCalendarLegendKey({ ...base, dayClass: 'none' }), null);
});

test('resolveCalendarLegendKey honors fallback flags and duty precedence', () => {
  assert.equal(
    resolveCalendarLegendKey({
      dayClass: 'none',
      hasLinkedAltHoliday: true,
      isApprovedLeave: false,
      isWeeklyOff: true,
    }),
    'alt_holiday'
  );

  assert.equal(
    resolveCalendarLegendKey({
      dayClass: 'none',
      hasLinkedAltHoliday: false,
      isApprovedLeave: true,
      isWeeklyOff: true,
    }),
    'leave'
  );

  assert.equal(
    resolveCalendarLegendKey({
      dayClass: 'none',
      hasLinkedAltHoliday: false,
      isApprovedLeave: false,
      isWeeklyOff: true,
    }),
    'weekly_off'
  );

  assert.equal(
    resolveCalendarLegendKey({
      dayClass: 'present',
      hasLinkedAltHoliday: true,
      isApprovedLeave: true,
      isWeeklyOff: true,
    }),
    'present'
  );
});

test('countCalendarLegendMatches counts all categories and ignores nulls', () => {
  const counts = countCalendarLegendMatches([
    'present',
    'present',
    'general_duty',
    'weekly_off',
    'leave',
    null,
    'absent',
    null,
    'friday_ot',
  ]);
  assert.equal(counts.present, 2);
  assert.equal(counts.general_duty, 1);
  assert.equal(counts.weekly_off, 1);
  assert.equal(counts.leave, 1);
  assert.equal(counts.absent, 1);
  assert.equal(counts.friday_ot, 1);
  assert.equal(counts.festival_holiday, 0);
  assert.equal(counts.unpaid_leave, 0);
});

test('toggleCalendarLegendFilter toggles off on second click and switches cleanly', () => {
  assert.equal(toggleCalendarLegendFilter(null, 'general_duty'), 'general_duty');
  assert.equal(toggleCalendarLegendFilter('general_duty', 'general_duty'), null);
  assert.equal(toggleCalendarLegendFilter('general_duty', 'weekly_off'), 'weekly_off');
});

test('buildMonthlyAttendanceStrip returns exact day count for 28, 29, 30, and 31 day months', () => {
  const feb2023 = buildMonthlyAttendanceStrip({
    monthYear: '2023-02',
    todayIso: '2023-02-10',
    userId: 'u1',
    attendance: [],
  });
  const feb2024 = buildMonthlyAttendanceStrip({
    monthYear: '2024-02',
    todayIso: '2024-02-10',
    userId: 'u1',
    attendance: [],
  });
  const apr2026 = buildMonthlyAttendanceStrip({
    monthYear: '2026-04',
    todayIso: '2026-04-10',
    userId: 'u1',
    attendance: [],
  });
  const jan2026 = buildMonthlyAttendanceStrip({
    monthYear: '2026-01',
    todayIso: '2026-01-10',
    userId: 'u1',
    attendance: [],
  });

  assert.equal(feb2023.length, 28);
  assert.equal(feb2024.length, 29);
  assert.equal(apr2026.length, 30);
  assert.equal(jan2026.length, 31);
  assert.equal(apr2026[0].day, 1);
  assert.equal(apr2026[29].day, 30);
  assert.equal(apr2026[9].isToday, true);
  assert.equal(apr2026[10].isToday, false);
});

test('buildMonthlyAttendanceStrip maps present, absent, leave, holiday, off, unmarked, future and isolates owners', () => {
  const strip = buildMonthlyAttendanceStrip({
    monthYear: '2026-04',
    todayIso: '2026-04-06',
    userId: 'user-a',
    weeklyOffDay: 5, // Friday (2026-04-03 is Friday)
    attendance: [
      { id: '1', user_id: 'user-a', date: '2026-04-01', status: 'present', note: '', is_holiday_adjustment: false },
      { id: '2', user_id: 'user-a', date: '2026-04-02', status: 'absent', note: '', is_holiday_adjustment: false },
      { id: '3', user_id: 'user-a', date: '2026-04-03', status: 'friday_duty', note: '', is_holiday_adjustment: false },
      // Cross-user record must be ignored completely
      { id: '4', user_id: 'user-b', date: '2026-04-04', status: 'absent', note: '', is_holiday_adjustment: false },
      { id: '5', user_id: 'user-a', date: '2026-04-06', status: 'present', note: '', is_holiday_adjustment: false },
      // Duplicate date should resolve consistently without adding extra items
      { id: '6', user_id: 'user-a', date: '2026-04-06', status: 'present', note: '', is_holiday_adjustment: false },
    ],
    leaves: [
      {
        id: 'l1',
        user_id: 'user-a',
        leave_type: 'casual',
        start_date: '2026-04-05',
        end_date: '2026-04-05',
        total_days: 1,
        reason: 'Personal work',
        status: 'approved',
      },
    ],
    holidayEvents: [
      {
        id: 'h1',
        user_id: 'user-a',
        date: '2026-04-14',
        name_en: 'Pahela Baishakh',
        name_bn: 'পহেলা বৈশাখ',
        event_type: 'government_holiday',
        is_paid: true,
        effective_year: 2026,
        status: 'active',
      },
    ],
  });

  const byDay = new Map(strip.map((item) => [item.day, item]));
  assert.equal(strip.length, 30);
  assert.equal(byDay.get(1)?.status, 'present');
  assert.equal(byDay.get(2)?.status, 'absent');
  assert.equal(byDay.get(3)?.status, 'present'); // friday_duty counts as worked/present
  assert.equal(byDay.get(4)?.status, 'unmarked'); // user-b absent ignored
  assert.equal(byDay.get(5)?.status, 'leave');
  assert.equal(byDay.get(6)?.status, 'present');
  assert.equal(byDay.get(6)?.isToday, true);
  assert.equal(byDay.get(7)?.status, 'future');
  assert.equal(byDay.get(10)?.status, 'off'); // Friday weekly off
  assert.equal(byDay.get(14)?.status, 'holiday');
});
