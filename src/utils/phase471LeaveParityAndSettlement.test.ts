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
  calculateMonthlyPayroll,
  calculateOtFromEndTime,
} from './calculations';
import { reconcileAppDataForSettlement } from './finalSettlementEngine';
import {
  buildEarnedLeaveWorkedDateWeights,
  calculateAuthoritativeEarnedLeave,
  computeAllLeaveBalances,
  countEligibleWorkedDaysForEarnedLeave,
  createDefaultLeavePolicySettings,
  getEligibleWorkedDatesForEarnedLeave,
  isLeaveTypePaid,
  reconcileLeaveDaysByDate,
  resolveEffectiveLeaveRules,
} from './leaveHolidayEngine';
import { reconcileMonthLeaveDays } from './salaryCore';
import {
  buildPaySlipMonthSummaries,
  calculateMonthSalary,
} from './salaryEngine';
import { buildYearlyReportData } from './yearlyReportEngine';
import { createBlankWorkplaceSettingsVersion } from './workplaceSettingsResolver';

const USER_ID = 'worker-p471';
const FOREIGN_ID = 'worker-other-p471';

const BASE_GRADE: WageGrade = {
  id: 'grade-4',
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
    id: USER_ID,
    full_name: 'Sajjad Hossain',
    company_id: 'comp-1',
    custom_company_name: 'Desh Knitwear',
    branch: 'Sewing',
    worker_id: 'DK-471',
    designation: 'Operator',
    join_date: '2025-01-01',
    date_of_birth: '1995-05-10',
    grade_id: BASE_GRADE.id,
    wage_schedule_id: 'rmg-2023',
    employment_category: 'worker',
    base_salary: 15950,
    dearness_allowance: 0,
    custom_ot_rate: null,
    snack_bill_rate: 40,
    night_bill_rate: 100,
    attendance_bonus: 1000,
    target_bonus: 0,
    festival_bonus: 9000,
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

function makeCustomRule(overrides: Partial<LeaveCategoryRule> = {}): LeaveCategoryRule {
  return {
    id: 'rule-custom-1',
    user_id: USER_ID,
    leave_type: 'custom',
    label_en: 'Special Leave',
    label_bn: 'বিশেষ ছুটি',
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

function makePresentDays(yearMonth: string, dayNumbers: number[], userId = USER_ID): AttendanceRecord[] {
  return dayNumbers.map((d) => ({
    id: `att-${userId}-${yearMonth}-${d}`,
    user_id: userId,
    date: `${yearMonth}-${String(d).padStart(2, '0')}`,
    status: 'present',
    note: '',
    is_holiday_adjustment: false,
  }));
}

test('01. Standard unpaid leave with present attendance excludes EL date and deducts basic/30', () => {
  const profile = makeProfile();
  const attendance = makePresentDays('2026-06', [1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 13, 14, 15, 16, 17, 18, 20, 21]);
  const leaves: LeaveRequest[] = [
    makeLeave({ id: 'std-lwp', leave_type: 'unpaid', start_date: '2026-06-10', end_date: '2026-06-10' }),
  ];

  const eligible = getEligibleWorkedDatesForEarnedLeave({
    attendance,
    leaves,
    joinDate: '2025-01-01',
    asOfDate: '2026-06-30',
    userId: USER_ID,
  });
  assert.equal(eligible.includes('2026-06-10'), false);
  assert.equal(eligible.length, 17);
  assert.equal(
    countEligibleWorkedDaysForEarnedLeave({
      attendance,
      leaves,
      joinDate: '2025-01-01',
      asOfDate: '2026-06-30',
      userId: USER_ID,
    }),
    17
  );

  const calc = calculateMonthSalary(USER_ID, 6, 2026, {
    profile,
    grade: BASE_GRADE,
    attendance,
    overtime: [],
    leaves,
  });
  assert.equal(calc.unpaidLeaveDays, 1);
  assert.equal(calc.unpaidLeaveDeduction, 300); // 9000 / 30
  assert.equal(calc.paidLeaveDays, 0);
});

test('02. Custom unpaid leave with present attendance is excluded from EL and deducts basic/30 consistently', () => {
  const profile = makeProfile();
  const ruleUnpaid = makeCustomRule({ id: 'custom-lwp', is_paid: false });
  const attendance = makePresentDays('2026-06', [1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 13, 14, 15, 16, 17, 18, 20, 21]);
  const leaves: LeaveRequest[] = [
    makeLeave({
      id: 'c-lwp',
      leave_type: 'custom',
      custom_category_id: 'custom-lwp',
      start_date: '2026-06-10',
      end_date: '2026-06-10',
    }),
  ];

  const eligible = getEligibleWorkedDatesForEarnedLeave({
    attendance,
    leaves,
    leaveRules: [ruleUnpaid],
    userId: USER_ID,
    joinDate: '2025-01-01',
    asOfDate: '2026-06-30',
  });
  assert.equal(eligible.includes('2026-06-10'), false);
  assert.equal(eligible.length, 17);

  const calc = calculateMonthSalary(USER_ID, 6, 2026, {
    profile,
    grade: BASE_GRADE,
    attendance,
    overtime: [],
    leaves,
    leaveRules: [ruleUnpaid],
  });
  assert.equal(calc.unpaidLeaveDays, 1);
  assert.equal(calc.unpaidLeaveDeduction, 300);
  assert.equal(calc.paidLeaveDays, 0);
});

test('03. Custom paid leave with present attendance remains paid and retains EL worked date', () => {
  const profile = makeProfile();
  const rulePaid = makeCustomRule({ id: 'custom-paid', is_paid: true });
  const attendance = makePresentDays('2026-06', [1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 13, 14, 15, 16, 17, 18, 20, 21]);
  const leaves: LeaveRequest[] = [
    makeLeave({
      id: 'c-paid',
      leave_type: 'custom',
      custom_category_id: 'custom-paid',
      start_date: '2026-06-10',
      end_date: '2026-06-10',
    }),
  ];

  const eligible = getEligibleWorkedDatesForEarnedLeave({
    attendance,
    leaves,
    leaveRules: [rulePaid],
    userId: USER_ID,
    joinDate: '2025-01-01',
    asOfDate: '2026-06-30',
  });
  assert.equal(eligible.length, 18);

  const calc = calculateMonthSalary(USER_ID, 6, 2026, {
    profile,
    grade: BASE_GRADE,
    attendance,
    overtime: [],
    leaves,
    leaveRules: [rulePaid],
  });
  assert.equal(calc.paidLeaveDays, 1);
  assert.equal(calc.unpaidLeaveDays, 0);
  assert.equal(calc.unpaidLeaveDeduction, 0);
});

test('04. Foreign user custom unpaid rule never affects active user records across engines', () => {
  const profile = makeProfile();
  const foreignUnpaid = makeCustomRule({ id: 'shared-cat', user_id: FOREIGN_ID, is_paid: false });
  const ownPaid = makeCustomRule({ id: 'shared-cat', user_id: USER_ID, is_paid: true });
  const attendance = makePresentDays('2026-06', Array.from({ length: 18 }, (_, i) => i + 1));
  const leaves: LeaveRequest[] = [
    makeLeave({
      id: 'own-c-paid',
      leave_type: 'custom',
      custom_category_id: 'shared-cat',
      start_date: '2026-06-10',
      end_date: '2026-06-10',
    }),
    // Foreign user unpaid leave must also be ignored
    makeLeave({
      id: 'foreign-lwp',
      user_id: FOREIGN_ID,
      leave_type: 'unpaid',
      start_date: '2026-06-11',
      end_date: '2026-06-12',
    }),
  ];

  const rules = [foreignUnpaid, ownPaid];
  const monthCalc = calculateMonthSalary(USER_ID, 6, 2026, {
    profile,
    grade: BASE_GRADE,
    attendance,
    overtime: [],
    leaves,
    leaveRules: rules,
  });
  assert.equal(monthCalc.paidLeaveDays, 1);
  assert.equal(monthCalc.unpaidLeaveDays, 0);

  const eligible = countEligibleWorkedDaysForEarnedLeave({
    attendance,
    leaves,
    leaveRules: rules,
    userId: USER_ID,
    joinDate: '2025-01-01',
    asOfDate: '2026-06-30',
  });
  assert.equal(eligible, 18);

  const recon = reconcileAppDataForSettlement({
    userId: USER_ID,
    joinDate: '2025-01-01',
    separationDate: '2026-06-30',
    profile,
    grade: BASE_GRADE,
    attendance,
    overtime: [],
    leaves: [
      ...leaves,
      makeLeave({
        id: 'own-c-paid-no-att',
        leave_type: 'custom',
        custom_category_id: 'shared-cat',
        start_date: '2026-06-22',
        end_date: '2026-06-22',
      }),
    ],
    leaveRules: rules,
    paySlips: [],
  });
  const jun = recon.unpaid.unpaidMonths.find((m) => m.monthYear === '2026-06');
  assert.equal(jun?.paidApprovedLeaveDays, 1);
});

test('05. Custom unpaid half-day leave with other half worked keeps 0.5 EL worked weight instead of wiping whole day', () => {
  const ruleUnpaid = makeCustomRule({ id: 'half-lwp', is_paid: false });
  const attendance = makePresentDays('2026-06', [1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 13, 14, 15, 16, 17, 18, 20, 21]);
  const leaves: LeaveRequest[] = [
    makeLeave({
      id: 'h-lwp',
      leave_type: 'custom',
      custom_category_id: 'half-lwp',
      start_date: '2026-06-10',
      end_date: '2026-06-10',
      day_portion: 'first_half',
    }),
  ];

  const dates = getEligibleWorkedDatesForEarnedLeave({
    attendance,
    leaves,
    leaveRules: [ruleUnpaid],
    userId: USER_ID,
    joinDate: '2025-01-01',
    asOfDate: '2026-06-30',
  });
  // Half-day unpaid must NOT wipe the whole date from eligible worked dates
  assert.equal(dates.includes('2026-06-10'), true);
  assert.equal(dates.length, 18);

  const weighted = countEligibleWorkedDaysForEarnedLeave({
    attendance,
    leaves,
    leaveRules: [ruleUnpaid],
    userId: USER_ID,
    joinDate: '2025-01-01',
    asOfDate: '2026-06-30',
  });
  assert.equal(weighted, 17.5);

  const weights = buildEarnedLeaveWorkedDateWeights({
    leaves,
    leaveRules: [ruleUnpaid],
    userId: USER_ID,
    joinDate: '2025-01-01',
    asOfDate: '2026-06-30',
  });
  const authEl = calculateAuthoritativeEarnedLeave({
    joinDate: '2025-01-01',
    asOfDate: '2026-06-30',
    dateOfBirth: '1995-05-10',
    establishmentType: 'factory',
    eligibleWorkedDays: weighted,
    workedDates: dates,
    workedDateWeights: weights,
  });
  assert.equal(authEl.eligibleWorkedDays, 17.5);
  assert.equal(authEl.grossAccruedDays, 0); // floor(17.5 / 18) = 0

  const monthCalc = calculateMonthSalary(USER_ID, 6, 2026, {
    profile: makeProfile(),
    grade: BASE_GRADE,
    attendance,
    overtime: [],
    leaves,
    leaveRules: [ruleUnpaid],
  });
  assert.equal(monthCalc.unpaidLeaveDays, 0.5);
  assert.equal(monthCalc.unpaidLeaveDeduction, 150); // 0.5 * (9000 / 30)
});

test('06-09. Complementary halves, duplicate custom unpaid, full+half overlap, and absent overlap stay exact', () => {
  const ruleUnpaid = makeCustomRule({ id: 'c-unpaid', is_paid: false });
  const leaves: LeaveRequest[] = [
    // 06: Complementary paid + unpaid halves on 2026-06-10 => 0.5 paid + 0.5 unpaid = 1.0
    makeLeave({ id: 'h-p', leave_type: 'casual', start_date: '2026-06-10', end_date: '2026-06-10', day_portion: 'first_half' }),
    makeLeave({ id: 'h-u', leave_type: 'custom', custom_category_id: 'c-unpaid', start_date: '2026-06-10', end_date: '2026-06-10', day_portion: 'second_half' }),
    // 07: Duplicate custom unpaid first_half on 2026-06-11 => idempotent 0.5 unpaid (NOT 1.0!)
    makeLeave({ id: 'dup-1', leave_type: 'custom', custom_category_id: 'c-unpaid', start_date: '2026-06-11', end_date: '2026-06-11', day_portion: 'first_half' }),
    makeLeave({ id: 'dup-2', leave_type: 'custom', custom_category_id: 'c-unpaid', start_date: '2026-06-11', end_date: '2026-06-11', day_portion: 'first_half' }),
    // 08: Full-day custom unpaid overlapping half-day paid on 2026-06-12 => 0.5 paid + 0.5 unpaid = 1.0
    makeLeave({ id: 'full-u', leave_type: 'custom', custom_category_id: 'c-unpaid', start_date: '2026-06-12', end_date: '2026-06-12' }),
    makeLeave({ id: 'half-p', leave_type: 'sick', start_date: '2026-06-12', end_date: '2026-06-12', day_portion: 'first_half' }),
    // 09: Absent date 2026-06-13 overlapping full-day custom unpaid => 0 unpaid leave deduction (no double deduction)
    makeLeave({ id: 'abs-u', leave_type: 'custom', custom_category_id: 'c-unpaid', start_date: '2026-06-13', end_date: '2026-06-13' }),
  ];

  const byDate = reconcileLeaveDaysByDate({
    leaves,
    leaveRules: [ruleUnpaid],
    userId: USER_ID,
    monthYear: '2026-06',
    absentDateSet: new Set(['2026-06-13']),
    strictUserScope: true,
  });
  assert.deepEqual(
    { paid: byDate.get('2026-06-10')?.paid, unpaid: byDate.get('2026-06-10')?.unpaid },
    { paid: 0.5, unpaid: 0.5 }
  );
  assert.deepEqual(
    { paid: byDate.get('2026-06-11')?.paid, unpaid: byDate.get('2026-06-11')?.unpaid },
    { paid: 0, unpaid: 0.5 }
  );
  assert.deepEqual(
    { paid: byDate.get('2026-06-12')?.paid, unpaid: byDate.get('2026-06-12')?.unpaid },
    { paid: 0.5, unpaid: 0.5 }
  );
  assert.deepEqual(
    { paid: byDate.get('2026-06-13')?.paid, unpaid: byDate.get('2026-06-13')?.unpaid },
    { paid: 0, unpaid: 0 }
  );

  const monthRecon = reconcileMonthLeaveDays({
    monthYear: '2026-06',
    userId: USER_ID,
    leaves,
    leaveRules: [ruleUnpaid],
    absentDateSet: new Set(['2026-06-13']),
  });
  assert.equal(monthRecon.paidLeaveDays, 1);
  assert.equal(monthRecon.unpaidLeaveDays, 1.5);

  const calc = calculateMonthSalary(USER_ID, 6, 2026, {
    profile: makeProfile(),
    grade: BASE_GRADE,
    attendance: [
      { id: 'abs-13', user_id: USER_ID, date: '2026-06-13', status: 'absent', note: '', is_holiday_adjustment: false },
    ],
    overtime: [],
    leaves,
    leaveRules: [ruleUnpaid],
  });
  assert.equal(calc.absenceDeduction, 300); // 1 absent day
  assert.equal(calc.unpaidLeaveDeduction, 450); // 1.5 unpaid leave days (NOT 2.5!)
  assert.equal(calc.deductions, 750);
});

test('10-12. Full monthly salary, payroll, PaySlip summary, and yearly report parity with coexisting custom rules & leaves', () => {
  const profile = makeProfile();
  const ruleUnpaid = makeCustomRule({ id: 'c-unpaid', is_paid: false });
  const rulePaid = makeCustomRule({ id: 'c-paid', is_paid: true });
  const attendance = [
    ...makePresentDays('2026-06', [1, 2, 3, 4, 6, 7, 8, 9]),
    { id: 'abs-14', user_id: USER_ID, date: '2026-06-14', status: 'absent' as const, note: '', is_holiday_adjustment: false },
  ];
  const overtime: OvertimeRecord[] = [
    { id: 'ot-1', user_id: USER_ID, date: '2026-06-02', hours: 2, calculated_amount: 173.08, snack_bill: false, night_bill: false },
  ];
  const leaves: LeaveRequest[] = [
    makeLeave({ id: 'l-cp', leave_type: 'custom', custom_category_id: 'c-paid', start_date: '2026-06-10', end_date: '2026-06-10' }),
    makeLeave({ id: 'l-cu', leave_type: 'custom', custom_category_id: 'c-unpaid', start_date: '2026-06-11', end_date: '2026-06-11' }),
    makeLeave({ id: 'l-abs', leave_type: 'custom', custom_category_id: 'c-unpaid', start_date: '2026-06-14', end_date: '2026-06-14' }),
  ];
  const leaveRules = [ruleUnpaid, rulePaid];

  const salary = calculateMonthSalary(USER_ID, 6, 2026, { profile, grade: BASE_GRADE, attendance, overtime, leaves, leaveRules });
  const payroll = calculateMonthlyPayroll({ monthYear: '2026-06', userId: USER_ID, profile, grade: BASE_GRADE, attendance, overtime, leaves, leaveRules });
  const summaries = buildPaySlipMonthSummaries({
    userId: USER_ID,
    selectedYear: 2026,
    currentMonthYear: '2026-06',
    profile,
    grade: BASE_GRADE,
    attendance,
    overtime,
    leaves,
    leaveRules,
    paySlips: [],
  });
  const report = buildYearlyReportData({
    userId: USER_ID,
    year: 2026,
    profile,
    grade: BASE_GRADE,
    attendance,
    overtime,
    leaves,
    leaveRules,
    paySlips: [],
    language: 'en',
  });

  assert.equal(salary.paidLeaveDays, 1);
  assert.equal(salary.unpaidLeaveDays, 1);
  assert.equal(payroll.paidLeaveDays, salary.paidLeaveDays);
  assert.equal(payroll.unpaidLeaveDays, salary.unpaidLeaveDays);
  assert.equal(payroll.netSalary, salary.netPay);
  assert.equal(summaries.find((m) => m.monthYear === '2026-06')?.estimatedNet, salary.netPay);
  assert.equal(report.months.find((m) => m.month === 6)?.netSalary, salary.netPay);
});

test('13-14. Earned Leave eligible worked dates and balance parity between LeavesPage and Dashboard Hero Card', () => {
  const policy: LeavePolicySettings = createDefaultLeavePolicySettings();
  const ruleUnpaid = makeCustomRule({ id: 'c-unpaid', is_paid: false });
  const effectiveRules = resolveEffectiveLeaveRules({ year: 2026, policy, customRules: [ruleUnpaid] });
  const attendance = makePresentDays('2026-06', [1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 13, 14, 15, 16, 17, 18, 20, 21]);
  const leaves: LeaveRequest[] = [
    makeLeave({ id: 'el-half-u', leave_type: 'custom', custom_category_id: 'c-unpaid', start_date: '2026-06-10', end_date: '2026-06-10', day_portion: 'first_half' }),
  ];

  // Both LeavesPage and Dashboard pass full owner-scoped leaveRules into computeAllLeaveBalances
  const leavesPageSnap = computeAllLeaveBalances({
    rules: effectiveRules,
    leaveRules: [ruleUnpaid],
    year: 2026,
    leaves,
    adjustments: [],
    attendance,
    policy,
    joinDate: '2025-01-01',
    dateOfBirth: '1995-05-10',
    asOfDate: '2026-06-30',
    userId: USER_ID,
  });
  const dashboardSnap = computeAllLeaveBalances({
    rules: effectiveRules,
    leaveRules: [ruleUnpaid],
    year: 2026,
    leaves,
    adjustments: [],
    attendance,
    policy,
    joinDate: '2025-01-01',
    dateOfBirth: '1995-05-10',
    asOfDate: '2026-06-30',
    userId: USER_ID,
  });

  const lpAnnual = leavesPageSnap.find((s) => s.leave_type === 'annual')!;
  const dbAnnual = dashboardSnap.find((s) => s.leave_type === 'annual')!;
  assert.equal(lpAnnual.accrued_leave, 0); // 17.5 / 18 floored = 0
  assert.equal(dbAnnual.accrued_leave, lpAnnual.accrued_leave);
  assert.equal(lpAnnual.remaining_balance, dbAnnual.remaining_balance);
});

test('15-17. Final Settlement paid approved leave parity, custom unpaid exclusion, and unpaid-month payable day parity', () => {
  const profile = makeProfile();
  const ruleUnpaid = makeCustomRule({ id: 'fs-unpaid', is_paid: false });
  const rulePaid = makeCustomRule({ id: 'fs-paid', is_paid: true });
  const attendance = makePresentDays('2026-06', [1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 13, 14, 15, 16, 17, 18, 20, 21]);
  const leaves: LeaveRequest[] = [
    // No attendance on 22 (custom paid -> +1 paidApprovedLeaveDay)
    makeLeave({ id: 'fs-p', leave_type: 'custom', custom_category_id: 'fs-paid', start_date: '2026-06-22', end_date: '2026-06-22' }),
    // No attendance on 23 (custom unpaid -> excluded from paidApprovedLeaveDays!)
    makeLeave({ id: 'fs-u', leave_type: 'custom', custom_category_id: 'fs-unpaid', start_date: '2026-06-23', end_date: '2026-06-23' }),
    // Attendance present on 20 (full custom unpaid -> excluded from EL worked dates!)
    makeLeave({ id: 'fs-u-el', leave_type: 'custom', custom_category_id: 'fs-unpaid', start_date: '2026-06-20', end_date: '2026-06-20' }),
    // Duplicate complementary halves on 24 (custom paid first_half + custom unpaid second_half -> +0.5 paidApprovedLeaveDays)
    makeLeave({ id: 'fs-mp', leave_type: 'custom', custom_category_id: 'fs-paid', start_date: '2026-06-24', end_date: '2026-06-24', day_portion: 'first_half' }),
    makeLeave({ id: 'fs-mu', leave_type: 'custom', custom_category_id: 'fs-unpaid', start_date: '2026-06-24', end_date: '2026-06-24', day_portion: 'second_half' }),
    // Duplicate identical custom paid first_half on 25 (idempotent +0.5, NOT +1.0!)
    makeLeave({ id: 'fs-dp1', leave_type: 'custom', custom_category_id: 'fs-paid', start_date: '2026-06-25', end_date: '2026-06-25', day_portion: 'first_half' }),
    makeLeave({ id: 'fs-dp2', leave_type: 'custom', custom_category_id: 'fs-paid', start_date: '2026-06-25', end_date: '2026-06-25', day_portion: 'first_half' }),
  ];

  const recon = reconcileAppDataForSettlement({
    userId: USER_ID,
    joinDate: '2025-01-01',
    separationDate: '2026-06-30',
    profile,
    grade: BASE_GRADE,
    attendance,
    overtime: [],
    leaves,
    leaveRules: [ruleUnpaid, rulePaid],
    paySlips: [],
  });
  const jun = recon.unpaid.unpaidMonths.find((m) => m.monthYear === '2026-06')!;
  assert.equal(jun.paidApprovedLeaveDays, 2); // 1 (22nd) + 0.5 (24th) + 0.5 (25th idempotent)
  assert.equal(jun.loggedWorkingDays, 18);
  assert.equal(recon.earnedLeave.appLoggedWorkedDays, 18);
  assert.equal(recon.earnedLeave.authoritativeResult?.eligibleWorkedDays, 17); // 20th excluded by full-day custom unpaid
  assert.equal(recon.earnedLeave.authoritativeResult?.grossAccruedDays, 0); // floor(17 / 18) = 0
  assert.equal(jun.payableDays, jun.loggedWorkingDays + jun.paidApprovedLeaveDays + jun.paidWeeklyFridays);
});

test('18-19. Effective-date custom rule transitions and missing/inactive leave rules behave safely', () => {
  const versionPaid: LeaveCategoryRule = makeCustomRule({
    id: 'ver-cat',
    effective_from: '2026-01-01',
    effective_to: '2026-06-30',
    is_paid: true,
    is_active: true,
  });
  const versionUnpaid: LeaveCategoryRule = makeCustomRule({
    id: 'ver-cat',
    effective_from: '2026-07-01',
    effective_to: null,
    is_paid: false,
    is_active: true,
  });
  const futureOnlyUnpaid: LeaveCategoryRule = makeCustomRule({
    id: 'future-cat',
    effective_from: '2026-09-01',
    effective_to: null,
    is_paid: false,
    is_active: true,
  });
  const inactiveUnpaid: LeaveCategoryRule = makeCustomRule({
    id: 'inactive-cat',
    effective_from: '2025-01-01',
    effective_to: null,
    is_paid: false,
    is_active: false,
  });

  const allRules = [versionPaid, versionUnpaid, futureOnlyUnpaid, inactiveUnpaid];
  assert.equal(isLeaveTypePaid('custom', 'ver-cat', allRules, '2026-06-15'), true);
  assert.equal(isLeaveTypePaid('custom', 'ver-cat', allRules, '2026-07-15'), false);
  // Future unpaid rule must NOT apply retroactively
  assert.equal(isLeaveTypePaid('custom', 'future-cat', allRules, '2026-06-15'), true);
  // Inactive unpaid rule must NOT apply
  assert.equal(isLeaveTypePaid('custom', 'inactive-cat', allRules, '2026-06-15'), true);
  // Standard unpaid is ALWAYS unpaid even with empty rules
  assert.equal(isLeaveTypePaid('unpaid', null, [], '2026-06-15'), false);
  // Unknown custom category falls back to existing safe default (paid=true)
  assert.equal(isLeaveTypePaid('custom', 'does-not-exist', allRules, '2026-06-15'), true);

  // Full-year check across effective-date transition inside reconcileLeaveDaysByDate
  const byDate = reconcileLeaveDaysByDate({
    leaves: [
      makeLeave({ id: 'jun-ver', leave_type: 'custom', custom_category_id: 'ver-cat', start_date: '2026-06-15', end_date: '2026-06-15' }),
      makeLeave({ id: 'jul-ver', leave_type: 'custom', custom_category_id: 'ver-cat', start_date: '2026-07-15', end_date: '2026-07-15' }),
    ],
    leaveRules: allRules,
    userId: USER_ID,
    rangeStart: '2026-01-01',
    rangeEnd: '2026-12-31',
    strictUserScope: true,
  });
  assert.equal(byDate.get('2026-06-15')?.paid, 1);
  assert.equal(byDate.get('2026-06-15')?.unpaid, 0);
  assert.equal(byDate.get('2026-07-15')?.paid, 0);
  assert.equal(byDate.get('2026-07-15')?.unpaid, 1);
});

test('20-21. Locked PaySlip preservation and strict owner isolation on new leave pathways', () => {
  const lockedSlip: PaySlip = {
    id: 'ps-locked-may',
    user_id: USER_ID,
    month_year: '2026-05',
    basic_salary: 8000,
    ot_amount: 400,
    allowances: 100,
    festival_bonus: 0,
    attendance_bonus: 0,
    deductions: 0,
    net_salary: 8500,
    ot_hours: 4,
    present_days: 22,
    absent_days: 0,
    locked: true,
  };
  const ruleUnpaid = makeCustomRule({ id: 'own-u', is_paid: false });
  const summaries = buildPaySlipMonthSummaries({
    userId: USER_ID,
    selectedYear: 2026,
    currentMonthYear: '2026-06',
    profile: makeProfile(),
    grade: BASE_GRADE,
    attendance: makePresentDays('2026-05', [1, 2, 3]),
    overtime: [],
    leaves: [makeLeave({ id: 'may-u', leave_type: 'custom', custom_category_id: 'own-u', start_date: '2026-05-10', end_date: '2026-05-10' })],
    leaveRules: [ruleUnpaid],
    paySlips: [lockedSlip],
  });
  const mayRow = summaries.find((m) => m.monthYear === '2026-05');
  assert.equal(mayRow?.isLocked, true);
  assert.equal(mayRow?.estimatedNet, 8500);

  // Strict owner isolation rejects blank/foreign userId
  const blankMap = reconcileLeaveDaysByDate({
    leaves: [makeLeave({ id: 'no-owner', user_id: '', leave_type: 'unpaid', start_date: '2026-06-10', end_date: '2026-06-10' })],
    userId: USER_ID,
    monthYear: '2026-06',
    strictUserScope: true,
  });
  assert.equal(blankMap.size, 0);
});

test('22-25. Section 117 continuity/age accrual, weekly-off versioning, overnight 06:00 OT boundary, and unverified Target Bonus', () => {
  // 22: Adult vs Adolescent statutory EL accrual (divisor 18 vs 14) with paid & unpaid leave present
  const adultEl = calculateAuthoritativeEarnedLeave({
    joinDate: '2025-01-01',
    asOfDate: '2026-06-30',
    dateOfBirth: '1995-05-10',
    establishmentType: 'factory',
    eligibleWorkedDays: 18,
  });
  // Crossing 2026-04-10 (adolescent divisor 15 -> 14) without exact workedDates safely returns 0 / INSUFFICIENT_DATA
  const adolescentUnverifiedSpan = calculateAuthoritativeEarnedLeave({
    joinDate: '2025-01-01',
    asOfDate: '2026-06-30',
    dateOfBirth: '2010-05-10',
    establishmentType: 'factory',
    eligibleWorkedDays: 18,
  });
  assert.equal(adolescentUnverifiedSpan.grossAccruedDays, 0);
  // With exact post-2026-04-10 workedDates, adolescent factory uses divisor 14 -> floor(18 / 14) = 1
  const adolescentEl = calculateAuthoritativeEarnedLeave({
    joinDate: '2025-01-01',
    asOfDate: '2026-06-30',
    dateOfBirth: '2010-05-10', // 16 years old in June 2026 -> adolescent (divisor 14)
    establishmentType: 'factory',
    eligibleWorkedDays: 18,
    workedDates: makePresentDays('2026-05', Array.from({ length: 18 }, (_, i) => i + 1)).map((a) => a.date),
  });
  assert.equal(adultEl.grossAccruedDays, 1); // 18 / 18
  assert.equal(adultEl.divisor, 18);
  assert.equal(adolescentEl.grossAccruedDays, 1); // floor(18 / 14) = 1
  assert.equal(adolescentEl.divisor, 14);
  // Under-12-month tenure => 0 statutory EL
  const underTenureEl = calculateAuthoritativeEarnedLeave({
    joinDate: '2026-01-01',
    asOfDate: '2026-06-30',
    dateOfBirth: '1995-05-10',
    establishmentType: 'factory',
    eligibleWorkedDays: 36,
  });
  assert.equal(underTenureEl.grossAccruedDays, 0);

  // 23: Weekly-off versioning stays consistent with custom unpaid rules
  const v1: WorkplaceSettingsVersion = {
    ...createBlankWorkplaceSettingsVersion({ id: 'ws-1', effectiveFrom: '2026-01-01', weeklyOffDay: 5 }),
    effective_to: '2026-03-31',
  };
  const v2: WorkplaceSettingsVersion = {
    ...createBlankWorkplaceSettingsVersion({ id: 'ws-2', effectiveFrom: '2026-04-01', weeklyOffDay: 6 }),
    effective_to: null,
  };
  const att = [
    ...makePresentDays('2026-01', Array.from({ length: 17 }, (_, i) => i + 1)),
    { id: 'sat-hol', user_id: USER_ID, date: '2026-04-04', status: 'present' as const, note: '', is_holiday_adjustment: false },
  ];
  const elWithVer = getEligibleWorkedDatesForEarnedLeave({
    attendance: att,
    holidayEvents: [
      {
        id: 'hol-sat',
        user_id: USER_ID,
        date: '2026-04-04',
        name_en: 'Holiday',
        name_bn: 'ছুটি',
        event_type: 'government_holiday',
        is_paid: true,
        effective_year: 2026,
        status: 'active',
      },
    ],
    joinDate: '2025-01-01',
    asOfDate: '2026-12-31',
    weeklyOffDay: 5,
    workplaceSettingsVersions: [v1, v2],
  });
  assert.equal(elWithVer.length, 17);

  // 24: Overnight 06:00 OT boundary (Phase 4.6.1.1)
  assert.equal(calculateOtFromEndTime('06:00', 18 * 60).hours, 12);
  assert.equal(calculateOtFromEndTime('06:00', 6 * 60).hours, 0);

  // 25: Unverified Target Bonus excluded from confirmed monthly & Final Settlement totals (Phase 4.6.2.1)
  const targetProfile = makeProfile({ target_bonus: 600 });
  const targetCalc = calculateMonthSalary(USER_ID, 6, 2026, {
    profile: targetProfile,
    grade: BASE_GRADE,
    attendance: makePresentDays('2026-06', [1, 2, 3]),
    overtime: [],
    manualTargetBonus: 600,
  });
  assert.equal(targetCalc.targetBonus, 0);
  assert.equal(targetCalc.targetBonusUnverifiedAmount, 600);

  const targetRecon = reconcileAppDataForSettlement({
    userId: USER_ID,
    joinDate: '2025-01-01',
    separationDate: '2026-06-30',
    profile: targetProfile,
    grade: BASE_GRADE,
    attendance: makePresentDays('2026-06', [1, 2, 3]),
    overtime: [],
    leaves: [],
    paySlips: [],
  });
  assert.equal(targetRecon.unpaid.targetBonusIncluded, 0);
  assert.equal(targetRecon.unpaid.targetBonusUnverifiedTotal, 600);
});
