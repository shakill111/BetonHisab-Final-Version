import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STANDARD_SHIFT_END_MINUTES,
  calculateOtFromEndTime,
  getSmartAllowancesForOt,
  roundCurrency,
} from './calculations';
import {
  SECTION_105_SPREAD_OVER_LEGAL_STATUS,
  WORKING_TIME_LEGAL_METADATA,
} from './fridayDutyEngine';

test('P46.1.1-01: 18:00 daytime shift wraps 05:59, exactly 06:00, and 06:01 accurately', () => {
  const at0559 = calculateOtFromEndTime('05:59', 18 * 60);
  assert.deepEqual(at0559, {
    hours: roundCurrency(719 / 60), // 11h 59m = 11.98h
    endsAfter8Pm: true,
    endsAfterMidnight: true,
  });

  const at0600 = calculateOtFromEndTime('06:00', 18 * 60);
  assert.deepEqual(at0600, {
    hours: 12,
    endsAfter8Pm: true,
    endsAfterMidnight: true,
  });

  const at0601 = calculateOtFromEndTime('06:01', 18 * 60);
  assert.deepEqual(at0601, {
    hours: roundCurrency(721 / 60), // 12h 1m = 12.02h
    endsAfter8Pm: true,
    endsAfterMidnight: true,
  });
});

test('P46.1.1-02: night shift ending at 02:00 does not wrap or trigger night/snack allowances', () => {
  const res = calculateOtFromEndTime('04:00', 2 * 60);
  assert.deepEqual(res, {
    hours: 2,
    endsAfter8Pm: false,
    endsAfterMidnight: false,
  });
  assert.deepEqual(
    getSmartAllowancesForOt({
      mode: 'endTime',
      hours: res.hours,
      endTime: '04:00',
      shiftEndMinutes: 2 * 60,
    }),
    { snackBill: false, nightBill: false }
  );
});

test('P46.1.1-03: shift ending at exactly 06:00 never wraps same-day times', () => {
  const same0600 = calculateOtFromEndTime('06:00', 6 * 60);
  assert.deepEqual(same0600, {
    hours: 0,
    endsAfter8Pm: false,
    endsAfterMidnight: false,
  });

  const after0700 = calculateOtFromEndTime('07:00', 6 * 60);
  assert.deepEqual(after0700, {
    hours: 1,
    endsAfter8Pm: false,
    endsAfterMidnight: false,
  });

  const early0559 = calculateOtFromEndTime('05:59', 6 * 60);
  assert.deepEqual(early0559, {
    hours: 0,
    endsAfter8Pm: false,
    endsAfterMidnight: false,
  });
});

test('P46.1.1-04: late shift ending at 23:00 wraps 01:00 and triggers overnight allowances', () => {
  const late = calculateOtFromEndTime('01:00', 23 * 60);
  assert.deepEqual(late, {
    hours: 2,
    endsAfter8Pm: true,
    endsAfterMidnight: true,
  });
  assert.deepEqual(
    getSmartAllowancesForOt({
      mode: 'endTime',
      hours: late.hours,
      endTime: '01:00',
      shiftEndMinutes: 23 * 60,
    }),
    { snackBill: true, nightBill: true }
  );
});

test('P46.1.1-05: smart allowance classification at the corrected 06:00 boundary', () => {
  for (const endTime of ['05:59', '06:00', '06:01']) {
    assert.deepEqual(
      getSmartAllowancesForOt({
        mode: 'endTime',
        hours: 12,
        endTime,
        shiftEndMinutes: 18 * 60,
      }),
      { snackBill: true, nightBill: true },
      `Expected snack + night for 18:00 shift ending at ${endTime}`
    );
  }

  for (const [endTime, shiftEnd] of [
    ['06:00', 6 * 60],
    ['07:00', 6 * 60],
    ['04:00', 2 * 60],
  ] as const) {
    assert.deepEqual(
      getSmartAllowancesForOt({
        mode: 'endTime',
        hours: 1,
        endTime,
        shiftEndMinutes: shiftEnd,
      }),
      { snackBill: false, nightBill: false },
      `Expected no auto-allowance for shift end ${shiftEnd} -> ${endTime}`
    );
  }
});

test('P46.1.1-06: same-day earlier times, fallback shift end, >16h guard, and Sec 105 UNVERIFIED preservation', () => {
  // Ordinary earlier same-day times after 18:00 shift do not wrap
  assert.deepEqual(calculateOtFromEndTime('09:00', 18 * 60), {
    hours: 0,
    endsAfter8Pm: false,
    endsAfterMidnight: false,
  });
  assert.deepEqual(calculateOtFromEndTime('16:00', 18 * 60), {
    hours: 0,
    endsAfter8Pm: false,
    endsAfterMidnight: false,
  });

  // Early leave on a 07:00 night shift must not wrap to 23h OT (> MAX_DAILY_OT_HOURS)
  assert.deepEqual(calculateOtFromEndTime('06:00', 7 * 60), {
    hours: 0,
    endsAfter8Pm: false,
    endsAfterMidnight: false,
  });

  // Fallback when shiftEndMinutes is missing/invalid still uses 17:00
  assert.equal(STANDARD_SHIFT_END_MINUTES, 17 * 60);
  for (const badShiftEnd of [undefined, null, Number.NaN, -1, 24 * 60]) {
    assert.deepEqual(calculateOtFromEndTime('06:00', badShiftEnd), {
      hours: 13,
      endsAfter8Pm: true,
      endsAfterMidnight: true,
    });
  }

  // Section 105 legal status remains UNVERIFIED with enforcedHours: null
  assert.equal(SECTION_105_SPREAD_OVER_LEGAL_STATUS, 'UNVERIFIED');
  assert.equal(WORKING_TIME_LEGAL_METADATA.section105SpreadOver.enforcedHours, null);
});
