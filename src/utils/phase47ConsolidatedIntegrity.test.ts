import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  AttendanceRecord,
  LeaveCategoryRule,
  LeavePolicySettings,
  LeaveRequest,
  OvertimeRecord,
  PaySlip,
  WageGrade,
  WorkerProfile,
  WorkplaceSettingsVersion,
} from '../types/rmg';
import {
  calculateDailyEarningBreakdown,
  calculateLifetimeOtSummary,
  calculateMonthlyPayroll,
  calculateOtFromEndTime,
  calculatePresentDaysForMonth,
} from './calculations';
import {
  buildMonthlyGroupedHistory,
} from './historyGrouping';
import {
  computeAllLeaveBalances,
  createDefaultLeavePolicySettings,
  getEligibleWorkedDatesForEarnedLeave,
  resolveEffectiveLeaveRules,
} from './leaveHolidayEngine';
import {
  matchesScopedUser,
  reconcileMonthLeaveDays,
  scopeRecordsByOwner,
} from './salaryCore';
import {
  buildPaySlipMonthSummaries,
  calculateMonthSalary,
} from './salaryEngine';
import { buildYearlyReportData } from './yearlyReportEngine';
import { createBlankWorkplaceSettingsVersion } from './workplaceSettingsResolver';

const USER_ID = 'worker-p47';
const FOREIGN_ID = 'worker-foreign';

const BASE_GRADE: WageGrade = {
  id: 'grade-4',
  grade_name: 'Grade 4',
  grade_name_bn: 'গ্রেড ৪',
  basic_wage: 8000,
  house_rent: 4000,
  medical: 750,
  conveyance: 450,
  food: 1250,
  default_ot_rate: 76.92,
};

function makeProfile(overrides: Partial<WorkerProfile> = {}): WorkerProfile {
  return {
    id: USER_ID,
    full_name: 'Rahim Uddin',
    company_id: 'comp-1',
    custom_company_name: 'Desh Knitwear',
    branch: 'Sewing',
    worker_id: 'DK-470',
    designation: 'Operator',
    join_date: '2025-01-01',
    date_of_birth: '1995-05-10',
    grade_id: BASE_GRADE.id,
    wage_schedule_id: 'rmg-2023',
    employment_category: 'worker',
    base_salary: 14450,
    dearness_allowance: 0,
    custom_ot_rate: null,
    snack_bill_rate: 40,
    night_bill_rate: 100,
    attendance_bonus: 1000,
    target_bonus: 500,
    festival_bonus: 8000,
    ...overrides,
  };
}

function makeLeave(overrides: Partial<LeaveRequest> = {}): LeaveRequest {
  return {
    id: `lv-${Math.random().toString(36).slice(2, 8)}`,
    user_id: USER_ID,
    leave_type: 'casual',
    start_date: '2026-06-10',
    end_date: '2026-06-10',
    status: 'approved',
    reason: 'Personal',
    ...overrides,
  };
}

function makeCustomLeaveRule(overrides: Partial<LeaveCategoryRule> = {}): LeaveCategoryRule {
  return {
    id: 'rule-custom-unpaid',
    user_id: USER_ID,
    leave_type: 'custom',
    label_en: 'Special Unpaid Leave',
    label_bn: 'বিশেষ অবৈতনিক ছুটি',
    source_type: 'company_policy',
    is_paid: false,
    annual_entitlement: 5,
    accrual_method: 'company_defined',
    accrual_rate: 0,
    min_service_months: 0,
    carry_forward_allowed: false,
    max_accumulation: 0,
    encashment_eligible: false,
    requires_medical_doc: false,
    partial_day_allowed: true,
    effective_from: '2025-01-01',
    effective_to: null,
    is_active: true,
    establishment_types: ['factory'],
    legal_source: 'Company Policy',
    legal_section: 'Internal',
    verification_status: 'company_policy',
    verification_note_en: '',
    verification_note_bn: '',
    ...overrides,
  };
}

test('reconcileMonthLeaveDays caps overlapping paid + unpaid leave at 1.0 per calendar date', () => {
  const result = reconcileMonthLeaveDays({
    monthYear: '2026-06',
    userId: USER_ID,
    absentDateSet: new Set(),
    leaves: [
      makeLeave({ id: 'l1', leave_type: 'casual', start_date: '2026-06-10', end_date: '2026-06-10' }),
      makeLeave({ id: 'l2', leave_type: 'unpaid', start_date: '2026-06-10', end_date: '2026-06-10' }),
    ],
  });
  assert.equal(result.paidLeaveDays, 1);
  assert.equal(result.unpaidLeaveDays, 0);
});

test('reconcileMonthLeaveDays handles complementary half-days, duplicate half-days, full+half overlap, and absent dates', () => {
  const result = reconcileMonthLeaveDays({
    monthYear: '2026-06',
    userId: USER_ID,
    absentDateSet: new Set(['2026-06-14']),
    leaves: [
      // Complementary mixed halves on 2026-06-10 => 0.5 paid + 0.5 unpaid = 1.0
      makeLeave({ id: 'h1', leave_type: 'casual', start_date: '2026-06-10', end_date: '2026-06-10', day_portion: 'first_half' }),
      makeLeave({ id: 'h2', leave_type: 'unpaid', start_date: '2026-06-10', end_date: '2026-06-10', day_portion: 'second_half' }),
      // Duplicate conflicting same half on 2026-06-11 => 0.5 paid + 0 unpaid = 0.5
      makeLeave({ id: 'h3', leave_type: 'sick', start_date: '2026-06-11', end_date: '2026-06-11', day_portion: 'first_half' }),
      makeLeave({ id: 'h4', leave_type: 'unpaid', start_date: '2026-06-11', end_date: '2026-06-11', day_portion: 'first_half' }),
      // Half paid + full unpaid on 2026-06-12 => 0.5 paid + 0.5 unpaid = 1.0
      makeLeave({ id: 'h5', leave_type: 'casual', start_date: '2026-06-12', end_date: '2026-06-12', day_portion: 'first_half' }),
      makeLeave({ id: 'f1', leave_type: 'unpaid', start_date: '2026-06-12', end_date: '2026-06-12' }),
      // Duplicate identical unpaid full_day on 2026-06-13 => 1.0 unpaid
      makeLeave({ id: 'f2', leave_type: 'unpaid', start_date: '2026-06-13', end_date: '2026-06-13' }),
      makeLeave({ id: 'f3', leave_type: 'unpaid', start_date: '2026-06-13', end_date: '2026-06-13' }),
      // Absent date 2026-06-14 with mixed halves => 0.5 paid, 0 unpaid (avoid double deduction)
      makeLeave({ id: 'a1', leave_type: 'casual', start_date: '2026-06-14', end_date: '2026-06-14', day_portion: 'first_half' }),
      makeLeave({ id: 'a2', leave_type: 'unpaid', start_date: '2026-06-14', end_date: '2026-06-14', day_portion: 'second_half' }),
    ],
  });
  assert.equal(result.paidLeaveDays, 2);
  assert.equal(result.unpaidLeaveDays, 2);
});

test('reconcileMonthLeaveDays and downstream payroll engines respect owner-scoped custom unpaid leave rules', () => {
  const customUnpaidRule = makeCustomLeaveRule({ id: 'rule-unpaid-own', user_id: USER_ID, is_paid: false });
  const foreignPaidOverride = makeCustomLeaveRule({ id: 'rule-unpaid-own', user_id: FOREIGN_ID, is_paid: true });
  const leaves: LeaveRequest[] = [
    makeLeave({
      id: 'custom-l1',
      leave_type: 'custom',
      custom_category_id: 'rule-unpaid-own',
      start_date: '2026-06-15',
      end_date: '2026-06-15',
    }),
  ];
  const attendance: AttendanceRecord[] = [
    { id: 'att-1', user_id: USER_ID, date: '2026-06-01', status: 'present', note: '', is_holiday_adjustment: false },
  ];
  const profile = makeProfile();

  const recon = reconcileMonthLeaveDays({
    monthYear: '2026-06',
    userId: USER_ID,
    leaves,
    absentDateSet: new Set(),
    leaveRules: [foreignPaidOverride, customUnpaidRule],
  });
  assert.equal(recon.paidLeaveDays, 0);
  assert.equal(recon.unpaidLeaveDays, 1);

  const monthCalc = calculateMonthSalary(USER_ID, 6, 2026, {
    profile,
    grade: BASE_GRADE,
    attendance,
    overtime: [],
    leaves,
    leaveRules: [foreignPaidOverride, customUnpaidRule],
  });
  const payroll = calculateMonthlyPayroll({
    monthYear: '2026-06',
    userId: USER_ID,
    profile,
    grade: BASE_GRADE,
    attendance,
    overtime: [],
    leaves,
    leaveRules: [foreignPaidOverride, customUnpaidRule],
  });
  const summaries = buildPaySlipMonthSummaries({
    userId: USER_ID,
    selectedYear: 2026,
    currentMonthYear: '2026-06',
    profile,
    grade: BASE_GRADE,
    attendance,
    overtime: [],
    leaves,
    leaveRules: [foreignPaidOverride, customUnpaidRule],
    paySlips: [],
  });
  const report = buildYearlyReportData({
    userId: USER_ID,
    year: 2026,
    profile,
    grade: BASE_GRADE,
    attendance,
    overtime: [],
    leaves,
    leaveRules: [foreignPaidOverride, customUnpaidRule],
    paySlips: [],
    language: 'en',
  });

  assert.equal(monthCalc.unpaidLeaveDays, 1);
  assert.equal(monthCalc.paidLeaveDays, 0);
  assert.equal(payroll.unpaidLeaveDays, 1);
  assert.equal(payroll.netSalary, monthCalc.netPay);
  assert.equal(summaries.find((m) => m.monthYear === '2026-06')?.estimatedNet, monthCalc.netPay);
  assert.equal(report.months.find((m) => m.month === 6)?.netSalary, monthCalc.netPay);
});

test('computeAllLeaveBalances honors workplaceSettingsVersions weekly-off day changes matching getEligibleWorkedDatesForEarnedLeave', () => {
  const basePolicy: LeavePolicySettings = createDefaultLeavePolicySettings();
  const v1: WorkplaceSettingsVersion = {
    ...createBlankWorkplaceSettingsVersion({ id: 'ws-fri', effectiveFrom: '2026-01-01', weeklyOffDay: 5 }),
    effective_to: '2026-03-31',
  };
  const v2: WorkplaceSettingsVersion = {
    ...createBlankWorkplaceSettingsVersion({ id: 'ws-sat', effectiveFrom: '2026-04-01', weeklyOffDay: 6 }),
    effective_to: null,
  };
  // 2026-04-04 is Saturday (weekly off under v2) with a non-working holiday event
  const attendance: AttendanceRecord[] = [
    ...Array.from({ length: 17 }, (_, i) => ({
      id: `a-jan-${i}`,
      user_id: USER_ID,
      date: `2026-01-${String(i + 1).padStart(2, '0')}`,
      status: 'present' as const,
      note: '',
      is_holiday_adjustment: false,
    })),
    {
      id: 'a-sat-ot',
      user_id: USER_ID,
      date: '2026-04-04', // Saturday (weekly off in v2)
      status: 'present',
      note: '',
      is_holiday_adjustment: false,
    },
  ];
  const overtime: OvertimeRecord[] = [
    {
      id: 'ot-sat',
      user_id: USER_ID,
      date: '2026-04-04',
      hours: 4,
      duty_type: 'overtime_duty',
      calculated_amount: 307.68,
      snack_bill: false,
      night_bill: false,
    },
  ];
  const holidayEvents = [
    {
      id: 'h-sat',
      user_id: USER_ID,
      date: '2026-04-04',
      name_en: 'Factory Holiday',
      name_bn: 'কারখানা ছুটি',
      event_type: 'government_holiday' as const,
      is_paid: true,
      effective_year: 2026,
      status: 'active' as const,
    },
  ];
  const rules = resolveEffectiveLeaveRules({ year: 2026, policy: basePolicy });
  const versions = [v1, v2];

  const eligibleWithVersions = getEligibleWorkedDatesForEarnedLeave({
    attendance,
    overtime,
    holidayEvents,
    joinDate: '2025-01-01',
    asOfDate: '2026-12-31',
    weeklyOffDay: basePolicy.weekly_off_day,
    workplaceSettingsVersions: versions,
  });
  const eligibleWithoutVersions = getEligibleWorkedDatesForEarnedLeave({
    attendance,
    overtime,
    holidayEvents,
    joinDate: '2025-01-01',
    asOfDate: '2026-12-31',
    weeklyOffDay: basePolicy.weekly_off_day,
  });
  // Saturday 2026-04-04 is excluded when v2 sets weekly_off_day = 6 alongside the non-working holiday event
  assert.equal(eligibleWithVersions.length, 17);
  assert.equal(eligibleWithoutVersions.length, 18);

  const balancesWithVersions = computeAllLeaveBalances({
    rules,
    year: 2026,
    leaves: [],
    adjustments: [],
    attendance,
    overtime,
    holidayEvents,
    policy: basePolicy,
    joinDate: '2025-01-01',
    dateOfBirth: '1995-05-10',
    asOfDate: '2026-12-31',
    userId: USER_ID,
    workplaceSettingsVersions: versions,
  });
  const balancesWithoutVersions = computeAllLeaveBalances({
    rules,
    year: 2026,
    leaves: [],
    adjustments: [],
    attendance,
    overtime,
    holidayEvents,
    policy: basePolicy,
    joinDate: '2025-01-01',
    dateOfBirth: '1995-05-10',
    asOfDate: '2026-12-31',
    userId: USER_ID,
  });
  const elWith = balancesWithVersions.find((s) => s.leave_type === 'annual');
  const elWithout = balancesWithoutVersions.find((s) => s.leave_type === 'annual');
  assert.ok(elWith);
  assert.ok(elWithout);
  assert.equal(elWith.accrued_leave, 0); // 17 / 18 floored = 0
  assert.equal(elWithout.accrued_leave, 1); // 18 / 18 floored = 1
});

test('calculateDailyEarningBreakdown validates alternativeHolidayDate, handles unallocated_gross, and preserves absent=0 contract', () => {
  const whitespaceAlt = calculateDailyEarningBreakdown({
    status: 'friday_duty',
    alternativeHolidayDate: '   ',
    grade: BASE_GRADE,
    otEarned: 100,
  });
  assert.equal(whitespaceAlt.formulaType, 'friday_or_holiday');
  assert.equal(whitespaceAlt.baseWageComponent, 266.67); // 8000 / 30

  const malformedAlt = calculateDailyEarningBreakdown({
    status: 'friday_duty',
    alternativeHolidayDate: '2026-99-99',
    grade: BASE_GRADE,
    otEarned: 100,
  });
  assert.equal(malformedAlt.formulaType, 'friday_or_holiday');

  const validAlt = calculateDailyEarningBreakdown({
    status: 'friday_duty',
    alternativeHolidayDate: '2026-06-08',
    grade: BASE_GRADE,
    otEarned: 100,
  });
  assert.equal(validAlt.formulaType, 'present');
  assert.equal(validAlt.baseWageComponent, 555.77); // 14450 / 26

  const unallocated = calculateDailyEarningBreakdown({
    status: 'present',
    grade: { basic_wage: 0, house_rent: 0, medical: 0, conveyance: 0, food: 0, unallocated_gross: 26000 },
    otEarned: 0,
  });
  assert.equal(unallocated.baseWageComponent, 1000); // 26000 / 26

  const absentWithOt = calculateDailyEarningBreakdown({
    status: 'absent',
    grade: BASE_GRADE,
    otEarned: 200,
  });
  assert.equal(absentWithOt.total, 0);
});

test('presentCount stays consistent across salaryEngine, calculateMonthlyPayroll, calculatePresentDaysForMonth, and historyGrouping for general duty', () => {
  const profile = makeProfile();
  const attendance: AttendanceRecord[] = [
    { id: 'a1', user_id: USER_ID, date: '2026-06-01', status: 'present', note: '', is_holiday_adjustment: false },
    {
      id: 'a2',
      user_id: USER_ID,
      date: '2026-06-05',
      status: 'friday_duty',
      duty_type: 'general_duty',
      alternative_holiday_date: '2026-06-08',
      note: '',
      is_holiday_adjustment: false,
    },
    {
      id: 'a3',
      user_id: USER_ID,
      date: '2026-06-08',
      status: 'holiday_duty',
      note: '',
      is_holiday_adjustment: true,
    },
    {
      id: 'a4',
      user_id: USER_ID,
      date: '2026-06-12',
      status: 'absent',
      duty_type: 'general_duty',
      note: '',
      is_holiday_adjustment: false,
    },
  ];
  const calc = calculateMonthSalary(USER_ID, 6, 2026, { profile, grade: BASE_GRADE, attendance, overtime: [] });
  const payroll = calculateMonthlyPayroll({ monthYear: '2026-06', userId: USER_ID, profile, grade: BASE_GRADE, attendance, overtime: [] });
  const monthlyPresent = calculatePresentDaysForMonth(attendance, '2026-06', USER_ID);
  const grouped = buildMonthlyGroupedHistory({
    attendance,
    overtime: [],
    grade: BASE_GRADE,
    hourlyOtRate: calc.hourlyOtRate,
  });

  // Only a1 (present) and a2 (general_duty); a3 is holiday adjustment; a4 is absent
  assert.equal(calc.presentDays, 2);
  assert.equal(payroll.presentDays, 2);
  assert.equal(monthlyPresent, 2);
  assert.equal(grouped[0].presentCount, 2);
});

test('calculateLifetimeOtSummary respects explicit hasGrade=false for contractual employees with custom_ot_rate', () => {
  const ot: OvertimeRecord[] = [
    {
      id: 'ot-c1',
      user_id: USER_ID,
      date: '2026-06-10',
      hours: 2,
      // Ambiguous stored amount not matching 2 * 100 = 200 or 200 + 40 / 200 + 100
      calculated_amount: 175,
      snack_bill: true,
      night_bill: false,
    },
  ];
  const contractualSummary = calculateLifetimeOtSummary({
    overtime: ot,
    userId: USER_ID,
    hourlyOtRate: 100,
    snackRate: 40,
    nightRate: 100,
    hasGrade: false,
  });
  const grouped = buildMonthlyGroupedHistory({
    attendance: [],
    overtime: ot,
    grade: { ...BASE_GRADE, is_contractual_unverified: true },
    hourlyOtRate: 100,
    snackRate: 40,
    nightRate: 100,
  });
  assert.deepEqual(contractualSummary.uncertainOtDates, ['2026-06-10']);
  assert.equal(contractualSummary.snackCount, 0);
  assert.equal(contractualSummary.snackPay, 0);
  assert.equal(contractualSummary.otPayOnly, 175);
  assert.equal(grouped[0].uncertainOtCount, 1);
  assert.equal(grouped[0].logs[0].otBreakdown?.pureOtPay, 175);
});

test('strict owner scoping rejects missing and foreign user_id records across helpers and engines', () => {
  assert.equal(matchesScopedUser('', USER_ID), false);
  assert.equal(matchesScopedUser(undefined, USER_ID), false);
  assert.equal(matchesScopedUser(FOREIGN_ID, USER_ID), false);
  assert.equal(matchesScopedUser(USER_ID, USER_ID), true);

  const mixedAtt: AttendanceRecord[] = [
    { id: 'own', user_id: USER_ID, date: '2026-06-01', status: 'present', note: '', is_holiday_adjustment: false },
    { id: 'blank', user_id: '', date: '2026-06-02', status: 'present', note: '', is_holiday_adjustment: false },
    { id: 'foreign', user_id: FOREIGN_ID, date: '2026-06-03', status: 'present', note: '', is_holiday_adjustment: false },
  ];
  assert.equal(scopeRecordsByOwner(mixedAtt, USER_ID).length, 1);

  const profile = makeProfile();
  const calc = calculateMonthSalary(USER_ID, 6, 2026, { profile, grade: BASE_GRADE, attendance: mixedAtt, overtime: [] });
  assert.equal(calc.presentDays, 1);
  assert.ok(calc.validationWarnings.includes('unowned_records_excluded'));
});

test('cross-system parity: locked PaySlip preservation, unverified Target Bonus, and overnight 06:00 OT boundary', () => {
  const lockedSlip: PaySlip = {
    id: 'ps-locked-2026-05',
    user_id: USER_ID,
    month_year: '2026-05',
    basic_salary: 7500,
    ot_amount: 500,
    allowances: 200,
    festival_bonus: 0,
    attendance_bonus: 0,
    deductions: 0,
    net_salary: 8200,
    ot_hours: 6,
    present_days: 24,
    absent_days: 0,
    locked: true,
  };
  const profile = makeProfile({ target_bonus: 750 });
  const attMay: AttendanceRecord[] = [
    { id: 'may-1', user_id: USER_ID, date: '2026-05-02', status: 'present', note: '', is_holiday_adjustment: false },
  ];
  const attJune: AttendanceRecord[] = [
    { id: 'jun-1', user_id: USER_ID, date: '2026-06-02', status: 'present', note: '', is_holiday_adjustment: false },
  ];

  const summaries = buildPaySlipMonthSummaries({
    userId: USER_ID,
    selectedYear: 2026,
    currentMonthYear: '2026-06',
    profile,
    grade: BASE_GRADE,
    attendance: [...attMay, ...attJune],
    overtime: [],
    paySlips: [lockedSlip],
  });
  const mayRow = summaries.find((m) => m.monthYear === '2026-05');
  const juneRow = summaries.find((m) => m.monthYear === '2026-06');
  assert.equal(mayRow?.isLocked, true);
  assert.equal(mayRow?.estimatedNet, 8200); // Locked snapshot preserved verbatim
  assert.equal(juneRow?.targetBonusUnverifiedAmount, 750);

  const juneCalc = calculateMonthSalary(USER_ID, 6, 2026, {
    profile,
    grade: BASE_GRADE,
    attendance: attJune,
    overtime: [],
    manualTargetBonus: 750,
  });
  assert.equal(juneCalc.targetBonus, 0);
  assert.equal(juneCalc.targetBonusUnverifiedAmount, 750);

  const boundary = calculateOtFromEndTime('06:00', 18 * 60);
  assert.equal(boundary.hours, 12);
  assert.equal(boundary.endsAfterMidnight, true);
});
