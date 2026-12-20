import test from 'node:test';
import assert from 'node:assert/strict';
import type {
  AttendanceRecord,
  HolidayEvent,
  LeaveCategoryRule,
  LeaveRequest,
  OvertimeRecord,
  PaySlip,
  WageGrade,
  WorkerProfile,
  WorkplaceSettingsVersion,
} from '../types/rmg';
import {
  BLA_SEC_118_FESTIVAL_HOLIDAY_DAYS_2026,
  evaluateFestivalHolidayDutyMonth,
  resolveSec119TwoDayCompensatoryWage,
} from './festivalHolidayEngine';
import {
  calculateMonthlyPayroll,
  calculateOtFromEndTime,
} from './calculations';
import {
  buildPaySlipMonthSummaries,
  calculateMonthSalary,
} from './salaryEngine';
import { buildMonthlyGroupedHistory } from './historyGrouping';
import { buildYearlyReportData } from './yearlyReportEngine';
import {
  calculateFinalSettlement,
  reconcileAppDataForSettlement,
} from './finalSettlementEngine';
import {
  calculateAuthoritativeEarnedLeave,
  classifyFestivalHolidayDutyProvenance,
  countFestivalHolidayDutiesInMonth,
  getEligibleWorkedDatesForEarnedLeave,
} from './leaveHolidayEngine';
import { reconcileMonthlyPaySlips } from './salaryCore';
import { createBlankWorkplaceSettingsVersion } from './workplaceSettingsResolver';

const USER_A = 'user-48-a';
const USER_B = 'user-48-b';

const BASE_GRADE: WageGrade = {
  id: 'g4-test',
  grade_name: 'Grade 4',
  grade_name_bn: 'গ্রেড ৪',
  basic_wage: 9000,
  house_rent: 4500,
  medical: 750,
  conveyance: 450,
  food: 1250,
  default_ot_rate: 86.54,
};

function makeProfile(overrides: Partial<WorkerProfile> = {}): WorkerProfile {
  return {
    id: USER_A,
    full_name: 'Karim Mia',
    worker_id: 'BH-4801',
    company_id: 'comp-1',
    custom_company_name: 'Delta Garments',
    branch: 'Gazipur',
    designation: 'Operator',
    grade_id: BASE_GRADE.id,
    wage_schedule_id: 'rmg-2023',
    base_salary: 15950,
    dearness_allowance: 0,
    custom_ot_rate: null,
    attendance_bonus: 500,
    target_bonus: 0,
    festival_bonus: 0,
    snack_bill_rate: 50,
    night_bill_rate: 100,
    join_date: '2025-01-01',
    date_of_birth: '1994-03-10',
    employment_category: 'worker',
    ...overrides,
  };
}

function makeFestivalEvent(overrides: Partial<HolidayEvent> = {}): HolidayEvent {
  return {
    id: 'ev-fest-1',
    user_id: USER_A,
    date: '2026-06-15',
    name_en: 'Eid Festival',
    name_bn: 'ঈদ উৎসব',
    event_type: 'festival_holiday',
    is_paid: true,
    effective_year: 2026,
    status: 'active',
    ...overrides,
  };
}

function makeAtt(overrides: Partial<AttendanceRecord> = {}): AttendanceRecord {
  return {
    id: 'att-1',
    user_id: USER_A,
    date: '2026-06-15',
    status: 'holiday_duty',
    note: '',
    is_holiday_adjustment: false,
    ...overrides,
  };
}

function makeOt(overrides: Partial<OvertimeRecord> = {}): OvertimeRecord {
  return {
    id: 'ot-1',
    user_id: USER_A,
    date: '2026-06-15',
    hours: 2,
    snack_bill: false,
    night_bill: false,
    calculated_amount: 0,
    ...overrides,
  };
}

function makePresentDays(ym: string, days: number[], userId = USER_A): AttendanceRecord[] {
  return days.map((d) => ({
    id: `att-${ym}-${d}`,
    user_id: userId,
    date: `${ym}-${String(d).padStart(2, '0')}`,
    status: 'present',
    note: '',
    is_holiday_adjustment: false,
  }));
}

test('01-04. Qualifying festival duty vs no attendance, absent, and OT-only ambiguity', () => {
  assert.equal(BLA_SEC_118_FESTIVAL_HOLIDAY_DAYS_2026, 13);
  const fest = makeFestivalEvent({ date: '2026-06-15' });

  // 01: Active festival holiday + verified actual duty
  const q = evaluateFestivalHolidayDutyMonth({
    userId: USER_A,
    monthYear: '2026-06',
    attendance: [makeAtt({ date: '2026-06-15', status: 'present' })],
    overtime: [],
    holidayEvents: [fest],
    todayIso: '2026-06-20',
  });
  assert.equal(q.qualifiedDutyDays, 1);
  assert.equal(q.records[0].dutyStatus, 'qualified_duty');
  assert.equal(q.substituteHolidaysPendingCount, 1);
  assert.equal(q.festivalCompensationPendingDays, 1);
  assert.equal(q.festivalCompensationConfirmed, 0);

  // 02: Festival holiday with no attendance
  const noAtt = evaluateFestivalHolidayDutyMonth({
    userId: USER_A,
    monthYear: '2026-06',
    attendance: [],
    overtime: [],
    holidayEvents: [fest],
  });
  assert.equal(noAtt.qualifiedDutyDays, 0);
  assert.equal(noAtt.records[0].dutyStatus, 'not_worked');

  // 03: Festival holiday with absent attendance
  const abs = evaluateFestivalHolidayDutyMonth({
    userId: USER_A,
    monthYear: '2026-06',
    attendance: [makeAtt({ date: '2026-06-15', status: 'absent' })],
    overtime: [],
    holidayEvents: [fest],
  });
  assert.equal(abs.qualifiedDutyDays, 0);
  assert.equal(abs.records[0].dutyStatus, 'absent_not_qualifying');

  // 04: Festival holiday with OT only and no verified duty
  const otOnly = evaluateFestivalHolidayDutyMonth({
    userId: USER_A,
    monthYear: '2026-06',
    attendance: [],
    overtime: [makeOt({ date: '2026-06-15', hours: 4 })],
    holidayEvents: [fest],
  });
  assert.equal(otOnly.qualifiedDutyDays, 0);
  assert.equal(otOnly.records[0].dutyStatus, 'ambiguous_ot_only_needs_review');
  assert.deepEqual(otOnly.ambiguousOtOnlyDates, ['2026-06-15']);
  assert.ok(otOnly.warnings.includes('festival_ot_only_needs_review'));
});

test('05-09. Cancelled, govt/factory non-festival exclusion, duplicate festival events, and duplicate attendance', () => {
  // 05: Cancelled festival holiday
  const cancelled = evaluateFestivalHolidayDutyMonth({
    userId: USER_A,
    monthYear: '2026-06',
    attendance: [makeAtt({ date: '2026-06-15', status: 'holiday_duty' })],
    overtime: [],
    holidayEvents: [makeFestivalEvent({ status: 'cancelled' })],
  });
  assert.equal(cancelled.qualifiedDutyDays, 0);

  // 06: Government holiday without festival classification
  const govt = evaluateFestivalHolidayDutyMonth({
    userId: USER_A,
    monthYear: '2026-06',
    attendance: [makeAtt({ date: '2026-06-15', status: 'holiday_duty' })],
    overtime: [],
    holidayEvents: [makeFestivalEvent({ event_type: 'government_holiday' })],
  });
  assert.equal(govt.qualifiedDutyDays, 0);

  // 07: Factory-declared holiday without festival classification
  const factory = evaluateFestivalHolidayDutyMonth({
    userId: USER_A,
    monthYear: '2026-06',
    attendance: [makeAtt({ date: '2026-06-15', status: 'holiday_duty' })],
    overtime: [],
    holidayEvents: [makeFestivalEvent({ event_type: 'factory_declared_holiday' })],
  });
  assert.equal(factory.qualifiedDutyDays, 0);

  // 08: Duplicate festival event records
  const dupEv = evaluateFestivalHolidayDutyMonth({
    userId: USER_A,
    monthYear: '2026-06',
    attendance: [makeAtt({ date: '2026-06-15', status: 'present' })],
    overtime: [],
    holidayEvents: [
      makeFestivalEvent({ id: 'e1' }),
      makeFestivalEvent({ id: 'e2' }),
    ],
  });
  assert.equal(dupEv.qualifiedDutyDays, 1);
  assert.equal(dupEv.records[0].duplicateEventCount, 2);
  assert.ok(dupEv.warnings.includes('duplicate_festival_event_deduplicated'));

  // 09: Duplicate attendance records on festival date (both engine and countFestivalHolidayDutiesInMonth)
  const dupAtt = [
    makeAtt({ id: 'a1', date: '2026-06-15', status: 'present' }),
    makeAtt({ id: 'a2', date: '2026-06-15', status: 'holiday_duty' }),
  ];
  const dupAttEval = evaluateFestivalHolidayDutyMonth({
    userId: USER_A,
    monthYear: '2026-06',
    attendance: dupAtt,
    overtime: [],
    holidayEvents: [makeFestivalEvent()],
  });
  assert.equal(dupAttEval.qualifiedDutyDays, 1);
  assert.ok(dupAttEval.warnings.includes('duplicate_attendance_deduplicated'));
  assert.equal(
    countFestivalHolidayDutiesInMonth(dupAtt, [makeFestivalEvent()], '2026-06'),
    1
  );
});

test('10-13. Substitute holiday linkage: linked, missing, invalid date, duplicate conflict, and Sec. 104 separation', () => {
  const fest = makeFestivalEvent({ date: '2026-06-15' });

  // 10: One substitute holiday correctly linked (and marked taken)
  const linked = evaluateFestivalHolidayDutyMonth({
    userId: USER_A,
    monthYear: '2026-06',
    attendance: [makeAtt({ date: '2026-06-15', status: 'present' })],
    overtime: [],
    holidayEvents: [
      fest,
      {
        id: 'sub-1',
        user_id: USER_A,
        date: '2026-06-20',
        name_en: 'Substitute Holiday',
        name_bn: 'বিকল্প ছুটি',
        event_type: 'alternative_holiday',
        is_paid: true,
        effective_year: 2026,
        linked_duty_date: '2026-06-15',
        status: 'taken',
      },
    ],
    todayIso: '2026-06-25',
  });
  assert.equal(linked.substituteHolidaysLinkedCount, 1);
  assert.equal(linked.substituteHolidaysTakenCount, 1);
  assert.equal(linked.substituteHolidaysPendingCount, 0);
  assert.equal(linked.records[0].substituteHoliday.status, 'taken');
  assert.equal(linked.records[0].substituteHoliday.linkedDate, '2026-06-20');

  // 11: Missing substitute holiday remains pending
  const missing = evaluateFestivalHolidayDutyMonth({
    userId: USER_A,
    monthYear: '2026-06',
    attendance: [makeAtt({ date: '2026-06-15', status: 'present' })],
    overtime: [],
    holidayEvents: [fest],
  });
  assert.equal(missing.records[0].substituteHoliday.status, 'pending_missing');
  assert.equal(missing.substituteHolidaysPendingCount, 1);

  // 12: Invalid substitute holiday date (bad ISO or same date)
  const invalid = evaluateFestivalHolidayDutyMonth({
    userId: USER_A,
    monthYear: '2026-06',
    attendance: [makeAtt({ date: '2026-06-15', status: 'present', alternative_holiday_date: '2026-06-15' })],
    overtime: [],
    holidayEvents: [fest],
  });
  assert.equal(invalid.records[0].substituteHoliday.status, 'invalid_date');
  assert.ok(invalid.warnings.includes('invalid_substitute_holiday_date'));

  // 13: Duplicate substitute-holiday linkage shared across two qualifying festival duties
  const dupLink = evaluateFestivalHolidayDutyMonth({
    userId: USER_A,
    monthYear: '2026-06',
    attendance: [
      makeAtt({ id: 'a1', date: '2026-06-15', status: 'present', alternative_holiday_date: '2026-06-22' }),
      makeAtt({ id: 'a2', date: '2026-06-16', status: 'present', alternative_holiday_date: '2026-06-22' }),
    ],
    overtime: [],
    holidayEvents: [
      makeFestivalEvent({ id: 'f1', date: '2026-06-15' }),
      makeFestivalEvent({ id: 'f2', date: '2026-06-16' }),
    ],
  });
  assert.equal(dupLink.records[0].substituteHoliday.status, 'duplicate_conflict');
  assert.equal(dupLink.records[1].substituteHoliday.status, 'duplicate_conflict');
  assert.ok(dupLink.warnings.includes('duplicate_substitute_holiday_link'));

  // Sec. 104 compensatory weekly holiday must NOT satisfy Sec. 118(3) substitute holiday
  const sec104 = evaluateFestivalHolidayDutyMonth({
    userId: USER_A,
    monthYear: '2026-06',
    attendance: [makeAtt({ date: '2026-06-15', status: 'present' })],
    overtime: [],
    holidayEvents: [
      fest,
      {
        id: 'cwh-1',
        user_id: USER_A,
        date: '2026-06-20',
        name_en: 'Compensatory Weekly Off',
        name_bn: 'সাপ্তাহিক ক্ষতিপূরণ ছুটি',
        event_type: 'compensatory_weekly_holiday',
        is_paid: true,
        effective_year: 2026,
        linked_duty_date: '2026-06-15',
        status: 'taken',
      },
    ],
  });
  assert.equal(sec104.records[0].substituteHoliday.status, 'pending_missing');
  assert.ok(sec104.warnings.includes('distinct_sec104_not_counted'));
});

test('14-20. Sec. 119(1) two-day wage basis, exclusions, DA/ad-hoc, food-grain proviso, pending state, and manual override', () => {
  // 14-17: Full-time wages + DA + ad-hoc/interim, actual worked days = 20 (NOT /26 or /30), excluding OT & bonus
  const res = resolveSec119TwoDayCompensatoryWage({
    festivalDate: '2026-06-15',
    input: {
      fullTimeWagesPaid: 10000,
      dearnessAllowancePaid: 1000,
      daStatus: 'amount_entered',
      adhocInterimWagePaid: 500,
      adhocStatus: 'amount_entered',
      foodGrainApplicable: false,
      foodGrainApplicabilityStatus: 'not_applicable',
      foodGrainCashEquivalent: 400, // Contradictory positive grain while not_applicable MUST be blocked & excluded!
      actualWorkedDaysInPrecedingMonth: 20,
      sourceVerified: true,
    },
  });
  assert.equal(res.status, 'pending_unverified_wage_basis');
  assert.equal(res.confirmedAmount, 0);
  assert.ok(res.missingInputs.includes('contradictory_food_grain_status'));
  assert.ok(res.excludedComponents.includes('food_grain_unverified_or_not_applicable'));

  const resClean = resolveSec119TwoDayCompensatoryWage({
    festivalDate: '2026-06-15',
    input: {
      fullTimeWagesPaid: 10000,
      dearnessAllowancePaid: 1000,
      daStatus: 'amount_entered',
      adhocInterimWagePaid: 500,
      adhocStatus: 'amount_entered',
      foodGrainApplicable: false,
      foodGrainApplicabilityStatus: 'not_applicable',
      actualWorkedDaysInPrecedingMonth: 20,
      sourceVerified: true,
    },
  });
  // (10000 + 1000 + 500) / 20 = 575 -> * 2 = 1150
  assert.equal(resClean.status, 'verified_statutory');
  assert.equal(resClean.precedingMonthYear, '2026-05');
  assert.equal(resClean.dailyAverageWage, 575);
  assert.equal(resClean.statutoryTwoDayAmount, 1150);
  assert.equal(resClean.confirmedAmount, 1150);
  assert.equal(resClean.numeratorFoodGrainCashEquivalent, 0);
  assert.ok(resClean.excludedComponents.includes('overtime_allowance'));
  assert.ok(resClean.excludedComponents.includes('attendance_bonus'));

  // 18: Food-grain cash equivalent included ONLY when applicable & verified
  const withGrain = resolveSec119TwoDayCompensatoryWage({
    festivalDate: '2026-06-15',
    input: {
      fullTimeWagesPaid: 10000,
      dearnessAllowancePaid: 1000,
      daStatus: 'amount_entered',
      adhocInterimWagePaid: 500,
      adhocStatus: 'amount_entered',
      foodGrainApplicable: true,
      foodGrainApplicabilityStatus: 'applicable',
      foodGrainCashEquivalent: 500,
      actualWorkedDaysInPrecedingMonth: 20,
      sourceVerified: true,
    },
  });
  // (10000 + 1000 + 500 + 500) / 20 = 600 -> * 2 = 1200
  assert.equal(withGrain.dailyAverageWage, 600);
  assert.equal(withGrain.confirmedAmount, 1200);
  assert.equal(withGrain.numeratorFoodGrainCashEquivalent, 500);

  // 19: Insufficient wage data produces pending/unverified compensation (0 confirmed)
  const missingData = resolveSec119TwoDayCompensatoryWage({
    festivalDate: '2026-06-15',
    input: { sourceVerified: false, fullTimeWagesPaid: 10000 },
  });
  assert.equal(missingData.status, 'pending_unverified_wage_basis');
  assert.equal(missingData.confirmedAmount, 0);
  assert.ok(missingData.missingInputs.includes('preceding_month_actual_worked_days'));

  // 20: Manual/company-confirmed compensation remains separately traceable
  const manual = resolveSec119TwoDayCompensatoryWage({
    festivalDate: '2026-06-15',
    input: { manualConfirmedAmount: 1300, note: 'HR approved voucher #88' },
  });
  assert.equal(manual.status, 'manual_company_confirmed');
  assert.equal(manual.statutoryTwoDayAmount, 0);
  assert.equal(manual.manualConfirmedAmount, 1300);
  assert.equal(manual.confirmedAmount, 1300);
});

test('21-27. Anti-double-counting (legacy bonus, unlocked PaySlip, locked PaySlip) & cross-system parity', () => {
  const profile = makeProfile({ dearness_allowance: 1000 });
  const fest = makeFestivalEvent({ date: '2026-06-15' });
  const att = [
    ...makePresentDays('2026-06', [1, 2, 3, 4]),
    makeAtt({ id: 'hd-fest', date: '2026-06-15', status: 'holiday_duty' }),
  ];
  const inputsByDate = {
    '2026-06-15': {
      fullTimeWagesPaid: 11000,
      dearnessAllowancePaid: 1000,
      daStatus: 'amount_entered' as const,
      adhocInterimWagePaid: 0,
      adhocStatus: 'confirmed_zero' as const,
      foodGrainApplicable: false,
      foodGrainApplicabilityStatus: 'not_applicable' as const,
      actualWorkedDaysInPrecedingMonth: 20,
      sourceVerified: true,
    },
  };
  // Sec. 119(1): (11000 + 1000) / 20 = 600/day -> 2 days = 1200

  // 21: Legacy 1-day holidayDutyBonus ((9000+1000)/30 = 333.33) MUST be suppressed on 2026-06-15!
  const sal = calculateMonthSalary(USER_A, 6, 2026, {
    profile,
    grade: BASE_GRADE,
    attendance: att,
    overtime: [],
    holidayEvents: [fest],
    festivalCompensationInputsByDate: inputsByDate,
    todayIso: '2026-06-25',
  });
  assert.equal(sal.holidayDutyBonus, 0);
  assert.equal(sal.festivalCompensationStatutoryConfirmed, 1200);
  assert.equal(sal.festivalCompensationConfirmed, 1200);
  assert.equal(sal.netPay, 15950 + 1200);

  // 24: Monthly salary vs Dashboard wrapper vs PaySlip summary parity
  const dash = calculateMonthlyPayroll({
    monthYear: '2026-06',
    userId: USER_A,
    profile,
    grade: BASE_GRADE,
    attendance: att,
    overtime: [],
    holidayEvents: [fest],
    festivalCompensationInputsByDate: inputsByDate,
    todayIso: '2026-06-25',
  });
  assert.equal(dash.netSalary, sal.netPay);
  assert.equal(dash.festivalCompensationConfirmed, 1200);
  assert.equal(dash.holidayDutyBonus, 0);

  const slipSummaries = buildPaySlipMonthSummaries({
    userId: USER_A,
    selectedYear: 2026,
    currentMonthYear: '2026-06',
    profile,
    grade: BASE_GRADE,
    attendance: att,
    overtime: [],
    holidayEvents: [fest],
    paySlips: [],
    festivalCompensationInputsByDate: inputsByDate,
    todayIso: '2026-06-25',
  });
  const junSlip = slipSummaries.find((s) => s.monthYear === '2026-06')!;
  assert.equal(junSlip.estimatedNet, sal.netPay);
  assert.equal(junSlip.festivalCompensationConfirmed, 1200);

  // 25: History grouping stays consistent on attendance/OT counts & provenance
  const history = buildMonthlyGroupedHistory({
    attendance: att,
    overtime: [],
    grade: BASE_GRADE,
    holidayEvents: [fest],
  });
  assert.equal(history[0].presentCount, 5);
  assert.equal(
    classifyFestivalHolidayDutyProvenance({
      attendance: att[4],
      holidayEvents: [fest],
    }).isStatutorySec118ReviewRequired,
    true
  );

  // 26: Yearly report parity
  const yearly = buildYearlyReportData({
    userId: USER_A,
    year: 2026,
    profile,
    grade: BASE_GRADE,
    attendance: att,
    overtime: [],
    holidayEvents: [fest],
    paySlips: [],
    festivalCompensationInputsByDate: inputsByDate,
    todayIso: '2026-06-25',
    language: 'en',
  });
  const junRep = yearly.months.find((m) => m.monthYear === '2026-06')!;
  assert.equal(junRep.netSalary, sal.netPay);
  assert.equal(junRep.festivalCompensationConfirmed, 1200);

  // 27: Final Settlement parity (unpaid June)
  const fsRecon = reconcileAppDataForSettlement({
    userId: USER_A,
    joinDate: '2025-01-01',
    separationDate: '2026-06-30',
    profile,
    grade: BASE_GRADE,
    attendance: att,
    overtime: [],
    leaves: [],
    holidayEvents: [fest],
    paySlips: [],
    festivalCompensationInputsByDate: inputsByDate,
    todayIso: '2026-06-25',
  });
  assert.equal(fsRecon.unpaid.holidayDutyBonusIncluded, 0);
  assert.equal(fsRecon.unpaid.festivalCompensationConfirmedIncluded, 1200);
  assert.equal(fsRecon.unpaid.pendingAllowances, 1200);

  const fsCalc = calculateFinalSettlement({
    joinDate: '2025-01-01',
    separationDate: '2026-06-30',
    basicWage: BASE_GRADE.basic_wage,
    dearnessAllowance: 1000,
    grossSalary: 15950,
    hourlyOtRate: 0,
    separationReason: 'retirement',
    noticeServedOrGiven: true,
    gratuityPolicy: 'statutory',
    unavailedEarnedLeaveDays: 0,
    pendingWorkedDays: fsRecon.unpaid.pendingWorkedDays,
    pendingOtHours: 0,
    pendingAllowances: fsRecon.unpaid.pendingAllowances,
  });
  assert.equal(fsCalc.pendingAllowances, 1200);

  // 22: No double-counting with saved unlocked PaySlip that already bundles allowances > 0
  const unlockedSlip: PaySlip = {
    id: 'ps-jun-unlock',
    user_id: USER_A,
    month_year: '2026-06',
    basic_salary: 15950,
    ot_amount: 0,
    allowances: 1200,
    festival_bonus: 0,
    attendance_bonus: 0,
    deductions: 0,
    net_salary: 17150,
    present_days: 5,
    absent_days: 0,
    locked: false,
  };
  const fsWithUnlocked = reconcileAppDataForSettlement({
    userId: USER_A,
    joinDate: '2025-01-01',
    separationDate: '2026-06-30',
    profile,
    grade: BASE_GRADE,
    attendance: att,
    overtime: [],
    leaves: [],
    holidayEvents: [fest],
    paySlips: [unlockedSlip],
    festivalCompensationInputsByDate: inputsByDate,
    todayIso: '2026-06-25',
  });
  const junUnpaid = fsWithUnlocked.unpaid.unpaidMonths.find((m) => m.monthYear === '2026-06')!;
  assert.equal(junUnpaid.festivalCompensationConfirmed, 0);
  assert.ok(junUnpaid.festivalCompensationWarnings.includes('saved_unlocked_payslip_festival_review'));

  // 23: Locked PaySlip remains 100% unchanged
  const lockedSlip: PaySlip = { ...unlockedSlip, id: 'ps-jun-lock', net_salary: 16500, locked: true };
  const lockedSummary = buildPaySlipMonthSummaries({
    userId: USER_A,
    selectedYear: 2026,
    currentMonthYear: '2026-06',
    profile,
    grade: BASE_GRADE,
    attendance: att,
    overtime: [],
    holidayEvents: [fest],
    paySlips: [lockedSlip],
    festivalCompensationInputsByDate: inputsByDate,
  }).find((s) => s.monthYear === '2026-06')!;
  assert.equal(lockedSummary.isLocked, true);
  assert.equal(lockedSummary.estimatedNet, 16500);
});

test('28-35. Owner isolation, date-effective settings, Phase 4.7.1 custom unpaid EL, Sec. 117, overnight 06:00 OT, unverified Target Bonus, and duplicate PaySlip conflict', () => {
  // 28: Foreign user festival event never leaks into USER_A
  const foreignFestEval = evaluateFestivalHolidayDutyMonth({
    userId: USER_A,
    monthYear: '2026-06',
    attendance: [makeAtt({ user_id: USER_A, date: '2026-06-15', status: 'present' })],
    overtime: [],
    holidayEvents: [makeFestivalEvent({ user_id: USER_B, date: '2026-06-15' })],
  });
  assert.equal(foreignFestEval.qualifiedDutyDays, 0);

  // 29-30: Date-effective workplace settings + Sec. 118 pending warning when wage basis missing
  const wsVer: WorkplaceSettingsVersion = {
    ...createBlankWorkplaceSettingsVersion({ id: 'ws-48', effectiveFrom: '2026-01-01', weeklyOffDay: 6 }),
    effective_to: null,
  };
  const salPending = calculateMonthSalary(USER_A, 6, 2026, {
    profile: makeProfile(),
    grade: BASE_GRADE,
    attendance: [makeAtt({ date: '2026-06-15', status: 'present' })],
    overtime: [],
    holidayEvents: [makeFestivalEvent({ date: '2026-06-15' })],
    workplaceSettingsVersions: [wsVer],
  });
  assert.equal(salPending.festivalCompensationConfirmed, 0);
  assert.equal(salPending.festivalCompensationPendingDays, 1);
  assert.equal(salPending.festivalSubstituteHolidaysPending, 1);
  assert.ok(salPending.validationWarnings.includes('festival_compensation_unverified'));
  assert.ok(salPending.validationWarnings.includes('festival_substitute_holiday_pending'));

  // 31: Custom unpaid leave regression (Phase 4.7.1 parity)
  const customUnpaidRule: LeaveCategoryRule = {
    id: 'cu-48',
    user_id: USER_A,
    leave_type: 'custom',
    label_en: 'Unpaid Personal',
    label_bn: 'বিনা বেতন ছুটি',
    source_type: 'company_policy',
    is_paid: false,
    annual_entitlement: 0,
    accrual_method: 'company_defined',
    accrual_rate: 0,
    min_service_months: 0,
    carry_forward_allowed: false,
    max_accumulation: 0,
    encashment_eligible: false,
    requires_medical_doc: false,
    partial_day_allowed: true,
    effective_from: '2026-01-01',
    effective_to: null,
    is_active: true,
    establishment_types: ['factory'],
    legal_source: 'Company policy',
    legal_section: '',
    verification_status: 'company_policy',
    verification_note_en: '',
    verification_note_bn: '',
  };
  const leaveUnpaid: LeaveRequest = {
    id: 'lv-u-48',
    user_id: USER_A,
    leave_type: 'custom',
    custom_category_id: 'cu-48',
    start_date: '2026-06-10',
    end_date: '2026-06-10',
    status: 'approved',
    reason: 'Personal',
    day_portion: 'full_day',
    total_days: 1,
  };
  const elDates = getEligibleWorkedDatesForEarnedLeave({
    attendance: makePresentDays('2026-06', [10, 11]),
    leaves: [leaveUnpaid],
    leaveRules: [customUnpaidRule],
    userId: USER_A,
    joinDate: '2025-01-01',
    asOfDate: '2026-06-30',
  });
  assert.deepEqual(elDates, ['2026-06-11']);

  // 32: Sec. 117 adult vs adolescent post-2026-04-10 divisor
  const adultEl = calculateAuthoritativeEarnedLeave({
    joinDate: '2025-01-01',
    asOfDate: '2026-06-30',
    dateOfBirth: '1994-03-10',
    establishmentType: 'factory',
    eligibleWorkedDays: 18,
  });
  const adolescentEl = calculateAuthoritativeEarnedLeave({
    joinDate: '2025-01-01',
    asOfDate: '2026-06-30',
    dateOfBirth: '2010-03-10',
    establishmentType: 'factory',
    eligibleWorkedDays: 14,
    workedDates: makePresentDays('2026-05', Array.from({ length: 14 }, (_, i) => i + 1)).map((a) => a.date),
  });
  assert.equal(adultEl.divisor, 18);
  assert.equal(adultEl.grossAccruedDays, 1);
  assert.equal(adolescentEl.divisor, 14);
  assert.equal(adolescentEl.grossAccruedDays, 1);

  // 33: Phase 4.6.1.1 overnight 06:00 OT boundary
  const ot06 = calculateOtFromEndTime('06:00', 18 * 60);
  assert.equal(ot06.hours, 12);
  assert.equal(ot06.endsAfterMidnight, true);

  // 34: Phase 4.6.2.1 unverified Target Bonus excluded from confirmed net pay
  const salTarget = calculateMonthSalary(USER_A, 6, 2026, {
    profile: makeProfile({ target_bonus: 700 }),
    grade: BASE_GRADE,
    attendance: makePresentDays('2026-06', [1, 2, 3]),
    overtime: [],
    manualTargetBonus: 700,
  });
  assert.equal(salTarget.targetBonus, 0);
  assert.equal(salTarget.targetBonusUnverifiedAmount, 700);

  // 35: Duplicate conflicting PaySlip handling blocks preceding-month statutory verification
  const slipConflict1: PaySlip = {
    id: 'ps-may-1',
    user_id: USER_A,
    month_year: '2026-05',
    basic_salary: 15950,
    ot_amount: 0,
    allowances: 0,
    festival_bonus: 0,
    attendance_bonus: 0,
    deductions: 0,
    net_salary: 15950,
    present_days: 22,
    locked: true,
  };
  const slipConflict2: PaySlip = { ...slipConflict1, id: 'ps-may-2', net_salary: 16200, present_days: 24 };
  assert.equal(reconcileMonthlyPaySlips([slipConflict1, slipConflict2], USER_A).hasConflict, true);
  const blockedEval = evaluateFestivalHolidayDutyMonth({
    userId: USER_A,
    monthYear: '2026-06',
    attendance: [makeAtt({ date: '2026-06-15', status: 'present' })],
    overtime: [],
    holidayEvents: [makeFestivalEvent({ date: '2026-06-15' })],
    paySlips: [slipConflict1, slipConflict2],
    precedingMonthInputsByDate: {
      '2026-06-15': {
        fullTimeWagesPaid: 15950,
        daStatus: 'confirmed_zero',
        adhocStatus: 'confirmed_zero',
        foodGrainApplicabilityStatus: 'not_applicable',
        actualWorkedDaysInPrecedingMonth: 22,
        sourceVerified: true,
      },
    },
  });
  assert.equal(blockedEval.festivalCompensationConfirmed, 0);
  assert.equal(blockedEval.festivalCompensationPendingDays, 1);
  assert.ok(blockedEval.warnings.includes('conflicting_preceding_month_payslip'));
});
