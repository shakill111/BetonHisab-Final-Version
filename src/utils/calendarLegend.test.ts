import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CALENDAR_LEGEND_GROUPS,
  CALENDAR_LEGEND_ITEMS,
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
