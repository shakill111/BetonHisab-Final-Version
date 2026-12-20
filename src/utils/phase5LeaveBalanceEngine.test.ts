import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  STATUTORY_LEAVE_RULE_DEFAULTS,
  calculateAuthoritativeEarnedLeave,
  computeAllLeaveBalances,
  computeCarryForwardToNextYear,
  computeLeaveBalanceForRule,
  createDefaultLeavePolicySettings,
  getStatutoryMinimumForLeaveType,
  planYearTransitionCarryForward,
  reconcileLeaveDaysByDate,
  resolveEffectiveLeaveRules,
  validateLeaveApplication,
} from './leaveHolidayEngine.ts';
import type {
  AttendanceRecord,
  HolidayEvent,
  LeaveBalanceAdjustment,
  LeaveCategoryRule,
  LeaveRequest,
} from '../types/rmg.ts';

function makeLeave(overrides: Partial<LeaveRequest> = {}): LeaveRequest {
  return {
    id: overrides.id ?? `lv-${Math.random().toString(36).slice(2, 8)}`,
    user_id: overrides.user_id ?? 'user-a',
    leave_type: overrides.leave_type ?? 'casual',
    start_date: overrides.start_date ?? '2026-06-10',
    end_date: overrides.end_date ?? '2026-06-10',
    status: overrides.status ?? 'taken',
    reason: overrides.reason ?? 'Personal',
    day_portion: overrides.day_portion ?? 'full_day',
    ...overrides,
  };
}

function makeAdjustment(overrides: Partial<LeaveBalanceAdjustment> = {}): LeaveBalanceAdjustment {
  return {
    id: overrides.id ?? `adj-${Math.random().toString(36).slice(2, 8)}`,
    user_id: overrides.user_id ?? 'user-a',
    leave_type: overrides.leave_type ?? 'annual',
    custom_category_id: overrides.custom_category_id ?? null,
    leave_year: overrides.leave_year ?? 2026,
    adjustment_type: overrides.adjustment_type ?? 'opening_balance',
    days: overrides.days ?? 0,
    reason: overrides.reason ?? 'Test',
    effective_date: overrides.effective_date ?? '2026-01-01',
  };
}

function generateWorkdays(startIso: string, count: number): AttendanceRecord[] {
  const out: AttendanceRecord[] = [];
  const start = new Date(`${startIso}T00:00:00Z`);
  let cursor = new Date(start);
  while (out.length < count) {
    // Skip Friday (5) so days are ordinary working days
    if (cursor.getUTCDay() !== 5) {
      const iso = cursor.toISOString().slice(0, 10);
      out.push({
        id: `att-${iso}`,
        user_id: 'user-a',
        date: iso,
        status: 'present',
        note: '',
        is_holiday_adjustment: false,
      });
    }
    cursor = new Date(cursor.getTime() + 86400_000);
  }
  return out;
}

test('Phase 5: overlap-safe per-date reconciliation caps duplicate and overlapping active leaves at 1.0/day', () => {
  const casualRule = STATUTORY_LEAVE_RULE_DEFAULTS.find((r) => r.id === 'rule-casual-2006')!;
  const leaves: LeaveRequest[] = [
    // Duplicate identical full-day casual leave on 2026-05-03
    makeLeave({ id: 'l1', start_date: '2026-05-03', end_date: '2026-05-03', status: 'taken' }),
    makeLeave({ id: 'l2', start_date: '2026-05-03', end_date: '2026-05-03', status: 'approved' }),
    // Complementary halves on 2026-05-04 (= 1.0)
    makeLeave({ id: 'l3', start_date: '2026-05-04', end_date: '2026-05-04', day_portion: 'first_half', status: 'taken' }),
    makeLeave({ id: 'l4', start_date: '2026-05-04', end_date: '2026-05-04', day_portion: 'second_half', status: 'taken' }),
    // Full + half overlap on 2026-05-05 (= 1.0)
    makeLeave({ id: 'l5', start_date: '2026-05-05', end_date: '2026-05-05', day_portion: 'full_day', status: 'taken' }),
    makeLeave({ id: 'l6', start_date: '2026-05-05', end_date: '2026-05-05', day_portion: 'first_half', status: 'partially_taken' }),
    // Non-deducting statuses MUST never deduct
    makeLeave({ id: 'l7', start_date: '2026-05-06', end_date: '2026-05-06', status: 'rejected' }),
    makeLeave({ id: 'l8', start_date: '2026-05-07', end_date: '2026-05-07', status: 'cancelled' }),
    makeLeave({ id: 'l9', start_date: '2026-05-08', end_date: '2026-05-08', status: 'draft' }),
  ];

  const snap = computeLeaveBalanceForRule({
    rule: casualRule,
    year: 2026,
    leaves,
    adjustments: [],
    todayIso: '2026-12-20',
    userId: 'user-a',
  });

  assert.equal(snap.used_leave, 3, 'Duplicate/overlapping dates must cap at 1.0/day');
  assert.equal(snap.remaining_balance, 7);
  assert.equal(snap.rejected_leave, 1);
  assert.equal(snap.cancelled_leave, 1);
  assert.deepEqual(snap.overlap_conflict_dates, ['2026-05-03', '2026-05-05']);
});

test('Phase 5: cross-category active overlap is flagged without losing conflict evidence', () => {
  const casualRule = STATUTORY_LEAVE_RULE_DEFAULTS.find((r) => r.id === 'rule-casual-2006')!;
  const leaves: LeaveRequest[] = [
    makeLeave({ id: 'cl1', leave_type: 'casual', start_date: '2026-07-06', end_date: '2026-07-06', status: 'taken' }),
    makeLeave({ id: 'sl1', leave_type: 'sick', start_date: '2026-07-06', end_date: '2026-07-06', status: 'taken' }),
  ];
  const snap = computeLeaveBalanceForRule({
    rule: casualRule,
    year: 2026,
    leaves,
    adjustments: [],
    todayIso: '2026-12-20',
    userId: 'user-a',
  });
  assert.deepEqual(snap.overlap_conflict_dates, ['2026-07-06']);
  assert.ok(snap.warnings?.some((w) => w.startsWith('overlapping_active_leave:2026-07-06')));
});

test('Phase 5: Rule 106 detects weekly-off and festival holidays strictly inside a multi-day CL/SL block', () => {
  const casualRule = STATUTORY_LEAVE_RULE_DEFAULTS.find((r) => r.id === 'rule-casual-2006')!;
  // 2026-03-19 (Thu) .. 2026-03-21 (Sat) -> 2026-03-20 is Friday (weekly off)
  const leaves: LeaveRequest[] = [
    makeLeave({ id: 'cl-block', leave_type: 'casual', start_date: '2026-03-19', end_date: '2026-03-21', status: 'taken' }),
  ];
  const holidays: HolidayEvent[] = [
    {
      id: 'h1',
      user_id: 'user-a',
      date: '2026-03-20',
      name_en: 'Eid',
      name_bn: 'ঈদ',
      event_type: 'festival_holiday',
      is_paid: true,
      effective_year: 2026,
      status: 'active',
    },
  ];
  const snap = computeLeaveBalanceForRule({
    rule: casualRule,
    year: 2026,
    leaves,
    adjustments: [],
    holidayEvents: holidays,
    weeklyOffDay: 5,
    todayIso: '2026-12-20',
    userId: 'user-a',
  });
  assert.deepEqual(snap.holiday_inside_leave_dates, ['2026-03-20']);
  assert.ok(snap.warnings?.some((w) => w.startsWith('holiday_inside_leave_rule106:')));
});

test('Phase 5: cross-year leave splits accurately across 2026 and 2027', () => {
  const casualRule = STATUTORY_LEAVE_RULE_DEFAULTS.find((r) => r.id === 'rule-casual-2006')!;
  const leaves: LeaveRequest[] = [
    makeLeave({ id: 'cy1', leave_type: 'casual', start_date: '2026-12-30', end_date: '2027-01-03', status: 'approved' }),
  ];
  const snap2026 = computeLeaveBalanceForRule({
    rule: casualRule,
    year: 2026,
    leaves,
    adjustments: [],
    todayIso: '2026-12-20',
    userId: 'user-a',
  });
  const snap2027 = computeLeaveBalanceForRule({
    rule: casualRule,
    year: 2027,
    leaves,
    adjustments: [],
    todayIso: '2026-12-20',
    userId: 'user-a',
  });
  assert.equal(snap2026.used_leave, 2); // Dec 30, Dec 31
  assert.equal(snap2027.used_leave, 3); // Jan 1, Jan 2, Jan 3
  assert.equal(snap2027.is_future_projection, true);
  assert.equal(snap2026.is_future_projection, false);
});

test('Phase 5: expired non-carry-forward CL/SL lapses in past year while pending reservation toggles cleanly', () => {
  const casualRule = STATUTORY_LEAVE_RULE_DEFAULTS.find((r) => r.id === 'rule-casual-2006')!;
  const leaves: LeaveRequest[] = [
    makeLeave({ id: 'p1', start_date: '2025-04-01', end_date: '2025-04-03', status: 'taken' }),
    makeLeave({ id: 'p2', start_date: '2025-08-01', end_date: '2025-08-02', status: 'pending' }),
  ];

  const noReserve = computeLeaveBalanceForRule({
    rule: casualRule,
    year: 2025,
    leaves,
    adjustments: [],
    reservePendingBalance: false,
    todayIso: '2026-12-20',
    userId: 'user-a',
  });
  assert.equal(noReserve.used_leave, 3);
  assert.equal(noReserve.pending_reserved, 0);
  assert.equal(noReserve.remaining_balance, 7);
  assert.equal(noReserve.expired_leave, 7);

  const withReserve = computeLeaveBalanceForRule({
    rule: casualRule,
    year: 2025,
    leaves,
    adjustments: [],
    reservePendingBalance: true,
    todayIso: '2026-12-20',
    userId: 'user-a',
  });
  assert.equal(withReserve.pending_reserved, 2);
  assert.equal(withReserve.remaining_balance, 5);
  assert.equal(withReserve.expired_leave, 5);
});

test('Phase 5: Sec. 117(7) refused leave is preserved beyond normal cap in BOTH balance and carry-forward', () => {
  const annualRule = STATUTORY_LEAVE_RULE_DEFAULTS.find((r) => r.id === 'rule-annual-2006')!;
  const attendance = generateWorkdays('2025-01-01', 180); // 10 days accrued at 1:18
  const adjustments: LeaveBalanceAdjustment[] = [
    makeAdjustment({ leave_year: 2026, adjustment_type: 'opening_balance', days: 38 }),
    makeAdjustment({ leave_year: 2026, adjustment_type: 'refused_leave_adjustment', days: 7 }),
  ];
  const snap = computeLeaveBalanceForRule({
    rule: annualRule,
    year: 2026,
    leaves: [],
    adjustments,
    workedDatesForYear: attendance.map((a) => a.date),
    joinDate: '2024-01-01',
    asOfDate: '2026-12-20',
    todayIso: '2026-12-20',
    dateOfBirth: '1995-01-01',
    establishmentType: 'factory',
    userId: 'user-a',
  });

  // Normal pool = 38 opening + 10 accrued = 48 -> capped at 40 (8 expired); refused 7 preserved separately
  assert.equal(snap.normal_cap_days, 40);
  assert.equal(snap.normal_remaining_days, 40);
  assert.equal(snap.refused_leave_preserved, 7);
  assert.equal(snap.expired_leave, 8);
  assert.equal(snap.remaining_balance, 47);

  const cf = computeCarryForwardToNextYear({ rule: annualRule, fromYearSnapshot: snap });
  assert.equal(cf, 47, 'Carry-forward MUST preserve Sec. 117(7) refused leave beyond normal cap');
  assert.equal(snap.carry_forward_to_next_year, 47);
});

test('Phase 5: planYearTransitionCarryForward enforces idempotency, protects opening balances, and blocks unverified zeros', () => {
  const casualRule = STATUTORY_LEAVE_RULE_DEFAULTS.find((r) => r.id === 'rule-casual-2006')!;
  const annualRule = STATUTORY_LEAVE_RULE_DEFAULTS.find((r) => r.id === 'rule-annual-2006')!;

  const elUnverified = computeLeaveBalanceForRule({
    rule: annualRule,
    year: 2026,
    leaves: [],
    adjustments: [],
    workedDatesForYear: generateWorkdays('2025-01-01', 100).map((a) => a.date),
    joinDate: '2024-01-01',
    asOfDate: '2026-12-20',
    todayIso: '2026-12-20',
    dateOfBirth: null, // missing DOB -> UNVERIFIED_AGE
    establishmentType: 'factory',
    userId: 'user-a',
  });
  const clSnap = computeLeaveBalanceForRule({
    rule: casualRule,
    year: 2026,
    leaves: [],
    adjustments: [],
    todayIso: '2026-12-20',
    userId: 'user-a',
  });

  const planUnverified = planYearTransitionCarryForward({
    fromYear: 2026,
    rules: [casualRule, annualRule],
    fromYearSnapshots: [clSnap, elUnverified],
    existingAdjustments: [],
    userId: 'user-a',
  });
  assert.equal(planUnverified.find((i) => i.ruleId === casualRule.id)?.status, 'not_eligible_lapses');
  assert.equal(planUnverified.find((i) => i.ruleId === casualRule.id)?.expiredDays, 10);
  const elItem = planUnverified.find((i) => i.ruleId === annualRule.id)!;
  assert.equal(elItem.status, 'insufficient_data');
  assert.equal(elItem.carryForwardDays, null, 'Unverified EL must NEVER emit fabricated 0');

  // Verified EL with existing carry_forward -> already_carried_forward
  const elVerified = computeLeaveBalanceForRule({
    rule: annualRule,
    year: 2026,
    leaves: [],
    adjustments: [makeAdjustment({ leave_year: 2026, adjustment_type: 'opening_balance', days: 12 })],
    workedDatesForYear: generateWorkdays('2025-01-01', 18).map((a) => a.date),
    joinDate: '2024-01-01',
    asOfDate: '2026-12-20',
    todayIso: '2026-12-20',
    dateOfBirth: '1995-01-01',
    establishmentType: 'factory',
    userId: 'user-a',
  });

  const planDup = planYearTransitionCarryForward({
    fromYear: 2026,
    rules: [annualRule],
    fromYearSnapshots: [elVerified],
    existingAdjustments: [makeAdjustment({ leave_year: 2027, adjustment_type: 'carry_forward', days: 13 })],
    userId: 'user-a',
  });
  assert.equal(planDup[0].status, 'already_carried_forward');

  const planOpenExists = planYearTransitionCarryForward({
    fromYear: 2026,
    rules: [annualRule],
    fromYearSnapshots: [elVerified],
    existingAdjustments: [makeAdjustment({ leave_year: 2027, adjustment_type: 'opening_balance', days: 5 })],
    userId: 'user-a',
  });
  assert.equal(planOpenExists[0].status, 'opening_balance_exists');
});

test('Phase 5: custom rule below statutory minimum is flagged and custom_category_id is isolated', () => {
  assert.equal(getStatutoryMinimumForLeaveType('casual', '2026-06-01', 'factory'), 10);
  assert.equal(getStatutoryMinimumForLeaveType('casual', '2026-06-01', 'tea_plantation'), null);
  assert.equal(getStatutoryMinimumForLeaveType('sick', '2026-06-01', 'factory'), 14);
  assert.equal(getStatutoryMinimumForLeaveType('sick', '2026-06-01', 'newspaper'), null);
  assert.equal(getStatutoryMinimumForLeaveType('maternity', '2026-06-01', 'factory'), 120);
  assert.equal(getStatutoryMinimumForLeaveType('maternity', '2025-10-01', 'factory'), 112);

  const lowCasualOverride: LeaveCategoryRule = {
    ...STATUTORY_LEAVE_RULE_DEFAULTS.find((r) => r.id === 'rule-casual-2006')!,
    source_type: 'company_policy',
    annual_entitlement: 5,
    verification_status: 'company_policy',
  };
  const snap = computeLeaveBalanceForRule({
    rule: lowCasualOverride,
    year: 2026,
    leaves: [],
    adjustments: [],
    establishmentType: 'factory',
    todayIso: '2026-12-20',
    userId: 'user-a',
  });
  assert.equal(snap.below_statutory_minimum, true);
  assert.equal(snap.statutory_minimum_days, 10);

  // reconcileLeaveDaysByDate must isolate custom categories cleanly
  const mapA = reconcileLeaveDaysByDate({
    leaves: [
      makeLeave({ id: 'ca', leave_type: 'custom', custom_category_id: 'cat-a', start_date: '2026-04-01', end_date: '2026-04-01' }),
      makeLeave({ id: 'cb', leave_type: 'custom', custom_category_id: 'cat-b', start_date: '2026-04-02', end_date: '2026-04-02' }),
    ],
    userId: 'user-a',
    filterType: 'custom',
    filterCustomCategoryId: 'cat-a',
  });
  assert.equal(mapA.has('2026-04-01'), true);
  assert.equal(mapA.has('2026-04-02'), false);
});

test('Phase 5: validateLeaveApplication does not credit custom category A when editing into custom category B', () => {
  const catA: LeaveCategoryRule = {
    ...STATUTORY_LEAVE_RULE_DEFAULTS[0],
    id: 'cat-a',
    leave_type: 'custom',
    source_type: 'company_policy',
    annual_entitlement: 5,
  };
  const catB: LeaveCategoryRule = {
    ...STATUTORY_LEAVE_RULE_DEFAULTS[0],
    id: 'cat-b',
    leave_type: 'custom',
    source_type: 'company_policy',
    annual_entitlement: 2,
  };
  const prevLeave = makeLeave({
    id: 'edit-1',
    leave_type: 'custom',
    custom_category_id: 'cat-a',
    start_date: '2026-08-01',
    end_date: '2026-08-04', // 4 days
    status: 'taken',
  });
  const balB = computeLeaveBalanceForRule({
    rule: catB,
    year: 2026,
    leaves: [prevLeave],
    adjustments: [],
    userId: 'user-a',
  });
  const res = validateLeaveApplication({
    editingId: 'edit-1',
    leaveType: 'custom',
    customCategoryId: 'cat-b',
    startDate: '2026-08-01',
    endDate: '2026-08-04',
    dayPortion: 'full_day',
    status: 'taken',
    reason: 'Switch category',
    rules: [catA, catB],
    balances: [balB],
    existingLeaves: [prevLeave],
    attendance: [],
  });
  assert.equal(res.availableBalance, 2);
  assert.ok(res.warnings.includes('insufficient_balance'));
});

test('Phase 5: owner isolation and cross-screen parity between computeAllLeaveBalances and calculateAuthoritativeEarnedLeave', () => {
  const policy = { ...createDefaultLeavePolicySettings(), reserve_pending_balance: true };
  const rules = resolveEffectiveLeaveRules({ year: 2026, policy });
  const attendance = generateWorkdays('2025-01-01', 90);
  const leaves: LeaveRequest[] = [
    makeLeave({ id: 'u1', user_id: 'user-a', leave_type: 'annual', start_date: '2026-06-01', end_date: '2026-06-02', status: 'taken' }),
    makeLeave({ id: 'u2', user_id: 'user-a', leave_type: 'annual', start_date: '2026-07-01', end_date: '2026-07-01', status: 'pending' }),
    // Foreign user row MUST be ignored
    makeLeave({ id: 'uf', user_id: 'user-b', leave_type: 'annual', start_date: '2026-08-01', end_date: '2026-08-05', status: 'taken' }),
  ];
  const adjustments: LeaveBalanceAdjustment[] = [
    makeAdjustment({ user_id: 'user-a', leave_type: 'annual', leave_year: 2026, adjustment_type: 'opening_balance', days: 4 }),
    makeAdjustment({ user_id: 'user-b', leave_type: 'annual', leave_year: 2026, adjustment_type: 'opening_balance', days: 30 }),
  ];

  const allSnaps = computeAllLeaveBalances({
    rules,
    year: 2026,
    leaves,
    adjustments,
    attendance,
    policy,
    joinDate: '2024-01-01',
    asOfDate: '2026-12-20',
    todayIso: '2026-12-20',
    dateOfBirth: '1995-01-01',
    userId: 'user-a',
  });
  const elSnap = allSnaps.find((s) => s.leave_type === 'annual')!;
  assert.equal(elSnap.used_leave, 2);
  assert.equal(elSnap.pending_reserved, 1);
  assert.equal(elSnap.opening_balance, 4);

  const direct = calculateAuthoritativeEarnedLeave({
    joinDate: '2024-01-01',
    asOfDate: '2026-12-20',
    dateOfBirth: '1995-01-01',
    establishmentType: 'factory',
    eligibleWorkedDays: attendance.length,
    workedDates: attendance.map((a) => a.date),
    openingBalance: elSnap.opening_balance,
    carryForwardDays: elSnap.carry_forward,
    usedDays: elSnap.used_leave + (elSnap.pending_reserved ?? 0),
    encashedDays: elSnap.encashment,
  });
  assert.equal(elSnap.remaining_balance, direct.remainingDays);
  assert.equal(elSnap.accrued_leave, direct.grossAccruedDays);
});

test('Phase 5: static audit confirms owner scoping, unverified masking, and hydration error checks', () => {
  const leavesPage = fs.readFileSync(path.resolve('src/pages/LeavesPage.tsx'), 'utf8');
  const heroCard = fs.readFileSync(path.resolve('src/components/LeaveSummaryHeroCard.tsx'), 'utf8');
  const appCtx = fs.readFileSync(path.resolve('src/context/AppContext.tsx'), 'utf8');

  assert.match(leavesPage, /existingLeaves:\s*scopedLeaves/);
  assert.match(leavesPage, /attendance:\s*scopedAttendance/);
  assert.match(leavesPage, /existingEvents:\s*scopedHolidayEvents/);
  assert.match(leavesPage, /usedDays:\s*\(annualBalance\?\.used_leave \?\? 0\) \+ \(annualBalance\?\.pending_reserved \?\? 0\)/);
  assert.match(leavesPage, /source_type:\s*'company_policy'/);
  assert.match(leavesPage, /planYearTransitionCarryForward/);

  assert.match(heroCard, /isMaskedUnverified/);
  assert.match(heroCard, /leavePartialTotalNote/);
  assert.doesNotMatch(heroCard, /'Duplicate conflict'/);

  assert.match(appCtx, /hasLeaveAuxQueryError/);
  assert.match(appCtx, /l\.id === leaveId && \(!userId \|\| l\.user_id === userId\)/);
  assert.match(appCtx, /a\.id === adjustmentId && \(!userId \|\| a\.user_id === userId\)/);
});

test('Phase 5.1: computeCarryForwardToNextYear preserves null for unverified snapshots and distinguishes verified 0', () => {
  const annualRule = STATUTORY_LEAVE_RULE_DEFAULTS.find((r) => r.id === 'rule-annual-2006')!;
  const casualRule = STATUTORY_LEAVE_RULE_DEFAULTS.find((r) => r.id === 'rule-casual-2006')!;

  // 1. Unverified EL snapshot (missing DOB -> UNVERIFIED_AGE) must return null, NEVER 0
  const unverifiedSnap = computeLeaveBalanceForRule({
    rule: annualRule,
    year: 2026,
    leaves: [],
    adjustments: [],
    workedDatesForYear: generateWorkdays('2025-01-01', 100).map((a) => a.date),
    joinDate: '2024-01-01',
    asOfDate: '2026-12-20',
    todayIso: '2026-12-20',
    dateOfBirth: null,
    establishmentType: 'factory',
    userId: 'user-a',
  });
  assert.equal(unverifiedSnap.has_unverified_calculation, true);
  assert.equal(
    computeCarryForwardToNextYear({ rule: annualRule, fromYearSnapshot: unverifiedSnap }),
    null,
    'Unverified carry-forward MUST return null'
  );
  assert.equal(unverifiedSnap.carry_forward_to_next_year, null);

  // planYearTransitionCarryForward must match computeCarryForwardToNextYear exactly
  const unverifiedPlan = planYearTransitionCarryForward({
    fromYear: 2026,
    rules: [annualRule],
    fromYearSnapshots: [unverifiedSnap],
    existingAdjustments: [],
    userId: 'user-a',
  });
  assert.equal(unverifiedPlan[0].status, 'insufficient_data');
  assert.equal(unverifiedPlan[0].carryForwardDays, null);
  assert.equal(unverifiedPlan[0].sourceVerified, false);

  // 2. Verified EL snapshot with genuine 0 remaining balance must return numeric 0 (not null)
  const verifiedZeroSnap = computeLeaveBalanceForRule({
    rule: annualRule,
    year: 2026,
    leaves: [],
    adjustments: [],
    workedDatesForYear: [], // 0 worked days in verified adult factory profile -> 0 remaining
    joinDate: '2024-01-01',
    asOfDate: '2026-12-20',
    todayIso: '2026-12-20',
    dateOfBirth: '1995-01-01',
    establishmentType: 'factory',
    userId: 'user-a',
  });
  assert.equal(Boolean(verifiedZeroSnap.has_unverified_calculation), false);
  const verifiedZeroCf = computeCarryForwardToNextYear({
    rule: annualRule,
    fromYearSnapshot: verifiedZeroSnap,
  });
  assert.equal(typeof verifiedZeroCf, 'number');
  assert.equal(verifiedZeroCf, 0);
  assert.equal(verifiedZeroSnap.carry_forward_to_next_year, 0);

  const zeroPlan = planYearTransitionCarryForward({
    fromYear: 2026,
    rules: [annualRule],
    fromYearSnapshots: [verifiedZeroSnap],
    existingAdjustments: [],
    userId: 'user-a',
  });
  assert.equal(zeroPlan[0].status, 'nothing_to_carry');
  assert.equal(zeroPlan[0].carryForwardDays, 0);
  assert.equal(zeroPlan[0].sourceVerified, true);

  // 3. Non-carry-forward category returns numeric 0
  const casualSnap = computeLeaveBalanceForRule({
    rule: casualRule,
    year: 2026,
    leaves: [],
    adjustments: [],
    todayIso: '2026-12-20',
    userId: 'user-a',
  });
  assert.equal(computeCarryForwardToNextYear({ rule: casualRule, fromYearSnapshot: casualSnap }), 0);

  // 4. Verified positive normal balance respects normal cap (40 days for factory adult)
  const verifiedOverCapSnap = computeLeaveBalanceForRule({
    rule: annualRule,
    year: 2026,
    leaves: [],
    adjustments: [makeAdjustment({ leave_year: 2026, adjustment_type: 'opening_balance', days: 38 })],
    workedDatesForYear: generateWorkdays('2025-01-01', 90).map((a) => a.date), // +5 accrued -> 43 total
    joinDate: '2024-01-01',
    asOfDate: '2026-12-20',
    todayIso: '2026-12-20',
    dateOfBirth: '1995-01-01',
    establishmentType: 'factory',
    userId: 'user-a',
  });
  assert.equal(
    computeCarryForwardToNextYear({ rule: annualRule, fromYearSnapshot: verifiedOverCapSnap }),
    40
  );
  assert.equal(verifiedOverCapSnap.expired_leave, 3);

  // 5. Sec. 117(7) refused leave remains preserved beyond normal cap
  const refusedSnap = computeLeaveBalanceForRule({
    rule: annualRule,
    year: 2026,
    leaves: [],
    adjustments: [
      makeAdjustment({ leave_year: 2026, adjustment_type: 'opening_balance', days: 38 }),
      makeAdjustment({ leave_year: 2026, adjustment_type: 'refused_leave_adjustment', days: 6 }),
    ],
    workedDatesForYear: generateWorkdays('2025-01-01', 90).map((a) => a.date), // +5 accrued -> 43 normal -> capped 40 + 6 refused
    joinDate: '2024-01-01',
    asOfDate: '2026-12-20',
    todayIso: '2026-12-20',
    dateOfBirth: '1995-01-01',
    establishmentType: 'factory',
    userId: 'user-a',
  });
  assert.equal(
    computeCarryForwardToNextYear({ rule: annualRule, fromYearSnapshot: refusedSnap }),
    46
  );

  // 6. Static check: no ?? 0 coercion in carry-forward helper, planner, or LeavesPage apply guard
  const engineSrc = fs.readFileSync(path.resolve('src/utils/leaveHolidayEngine.ts'), 'utf8');
  const leavesPageSrc = fs.readFileSync(path.resolve('src/pages/LeavesPage.tsx'), 'utf8');
  assert.doesNotMatch(engineSrc, /computeCarryForwardNullable/);
  assert.doesNotMatch(engineSrc, /computeCarryForwardToNextYear\([^)]*\)\s*\?\?\s*0/);
  assert.match(
    leavesPageSrc,
    /item\.status === 'ready_to_apply'\s*&&\s*typeof item\.carryForwardDays === 'number'\s*&&\s*item\.carryForwardDays > 0/
  );
  assert.doesNotMatch(leavesPageSrc, /\(item\.carryForwardDays \?\? 0\) > 0/);
});

