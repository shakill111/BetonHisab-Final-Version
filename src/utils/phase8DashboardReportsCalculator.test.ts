import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  calculateLifetimeOtSummary,
  calculateMonthlyPayroll,
  resolveOvertimeEntryBreakdown,
} from './calculations';
import { calculateMonthSalary } from './salaryEngine';
import { reconcileMonthlyPaySlips, scopeRecordsByOwner } from './salaryCore';
import {
  buildYearlyReportData,
  formatYearLocalized,
  generateYearlyReportCsv,
} from './yearlyReportEngine';
import {
  validateAndBuildMonthlyPreview,
  validateDailyCalculatorInput,
} from './calculatorPreview';
import type {
  AttendanceRecord,
  HolidayEvent,
  OvertimeRecord,
  PaySlip,
  WageGrade,
  WorkerProfile,
  WorkplaceSettingsVersion,
} from '../types/rmg';

const WORKER_ID = 'user-p8-a';
const FOREIGN_ID = 'user-p8-b';

const GRADE_4: WageGrade = {
  id: 'grade-4',
  grade_name: 'Grade 4 — General Operator',
  basic_wage: 6700,
  house_rent: 3350,
  medical: 750,
  conveyance: 450,
  food: 1250,
  default_ot_rate: 64.42,
};

const EMPLOYEE_UNVERIFIED_GRADE: WageGrade = {
  id: 'custom-staff',
  grade_name: 'Custom Staff',
  basic_wage: 15000,
  house_rent: 0,
  medical: 0,
  conveyance: 0,
  food: 0,
  default_ot_rate: 0,
  is_contractual_unverified: true,
};

const BASE_PROFILE: WorkerProfile = {
  id: WORKER_ID,
  full_name: 'Rahima Begum',
  company_id: 'comp-1',
  branch: 'Unit-1',
  worker_id: 'BH-8001',
  join_date: '2024-01-01',
  grade_id: 'grade-4',
  base_salary: 12500,
  custom_ot_rate: null,
  attendance_bonus: 500,
  target_bonus: 300,
  festival_bonus: 6700,
  wage_schedule_id: 'rmg-2023',
  employment_category: 'worker',
};

const SETTINGS_V1: WorkplaceSettingsVersion[] = [
  {
    id: 'wps-2026-h1',
    user_id: WORKER_ID,
    effective_from: '2026-01-01',
    effective_to: '2026-06-30',
    shift_start: '08:00',
    shift_end: '17:00',
    normal_daily_working_hours: 8,
    break_duration_minutes: 60,
    break_intervals: [],
    is_break_paid: false,
    weekly_off_day: 5,
    shift_provenance: 'user_entered',
    allowances: {
      snack_bill_amount: 50,
      snack_bill_provenance: 'user_entered',
      snack_trigger_condition: '>=3h',
      night_bill_amount: 120,
      night_bill_provenance: 'user_entered',
      night_trigger_condition: '>=7h',
    },
    compensation: {
      wage_basis: 'statutory_schedule',
      wage_basis_provenance: 'user_entered',
      basic_component: 6700,
      basic_provenance: 'verified_source',
      da_component: 0,
      da_provenance: 'user_entered',
      adhoc_interim_allowance: null,
      adhoc_interim_label: '',
      adhoc_interim_provenance: 'unverified',
      source_note: '',
      verification_status: 'verified',
    },
  },
  {
    id: 'wps-2026-h2',
    user_id: WORKER_ID,
    effective_from: '2026-07-01',
    effective_to: null,
    shift_start: '09:00',
    shift_end: '18:00',
    normal_daily_working_hours: 8,
    break_duration_minutes: 60,
    break_intervals: [],
    is_break_paid: false,
    weekly_off_day: 5,
    shift_provenance: 'user_entered',
    allowances: {
      snack_bill_amount: 70,
      snack_bill_provenance: 'user_entered',
      snack_trigger_condition: '>=3h',
      night_bill_amount: 150,
      night_bill_provenance: 'user_entered',
      night_trigger_condition: '>=7h',
    },
    compensation: {
      wage_basis: 'statutory_schedule',
      wage_basis_provenance: 'user_entered',
      basic_component: 6700,
      basic_provenance: 'verified_source',
      da_component: 0,
      da_provenance: 'user_entered',
      adhoc_interim_allowance: null,
      adhoc_interim_label: '',
      adhoc_interim_provenance: 'unverified',
      source_note: '',
      verification_status: 'verified',
    },
  },
];

test('Phase 8 (1 & 16): Dashboard payroll, Salary engine, and Yearly Report agree on the same scenario', () => {
  const attendance: AttendanceRecord[] = [
    { id: 'a1', user_id: WORKER_ID, date: '2026-03-01', status: 'present', note: '', is_holiday_adjustment: false },
    { id: 'a2', user_id: WORKER_ID, date: '2026-03-02', status: 'present', note: '', is_holiday_adjustment: false },
  ];
  const overtime: OvertimeRecord[] = [
    { id: 'o1', user_id: WORKER_ID, date: '2026-03-01', hours: 4, snack_bill: true, night_bill: false, calculated_amount: 307.68 },
  ];

  const dashboardPayroll = calculateMonthlyPayroll({
    monthYear: '2026-03',
    userId: WORKER_ID,
    profile: BASE_PROFILE,
    grade: GRADE_4,
    attendance,
    overtime,
    workplaceSettingsVersions: SETTINGS_V1,
  });

  const salaryCalc = calculateMonthSalary(WORKER_ID, 3, 2026, {
    profile: BASE_PROFILE,
    grade: GRADE_4,
    wageScheduleId: BASE_PROFILE.wage_schedule_id,
    attendance,
    overtime,
    manualTargetBonus: BASE_PROFILE.target_bonus ?? 0,
    workplaceSettingsVersions: SETTINGS_V1,
  });

  const report = buildYearlyReportData({
    userId: WORKER_ID,
    year: 2026,
    profile: BASE_PROFILE,
    grade: GRADE_4,
    wageScheduleId: BASE_PROFILE.wage_schedule_id,
    attendance,
    overtime,
    workplaceSettingsVersions: SETTINGS_V1,
    paySlips: [],
    language: 'en',
  });

  const marchRow = report.months[2];
  assert.equal(dashboardPayroll.netSalary, salaryCalc.netPay);
  assert.equal(marchRow.netSalary, salaryCalc.netPay);
  assert.equal(dashboardPayroll.otAmount, salaryCalc.otAmount);
  assert.equal(marchRow.otAmount, salaryCalc.otAmount);
  assert.equal(dashboardPayroll.snackAllowance, 50); // from H1 workplace settings
  assert.equal(marchRow.targetBonus, 0); // unverified target bonus excluded
  assert.equal(marchRow.targetBonusUnverifiedAmount, 300);
  assert.equal(report.targetBonusUnverifiedTotal, 300);
});

test('Phase 8 (2): Ownership scoping isolates foreign attendance, overtime, and pay slips', () => {
  const attendance: AttendanceRecord[] = [
    { id: 'own-a', user_id: WORKER_ID, date: '2026-04-10', status: 'present', note: '', is_holiday_adjustment: false },
    { id: 'for-a', user_id: FOREIGN_ID, date: '2026-04-10', status: 'absent', note: 'leak', is_holiday_adjustment: false },
  ];
  const overtime: OvertimeRecord[] = [
    { id: 'for-o', user_id: FOREIGN_ID, date: '2026-04-10', hours: 8, snack_bill: true, night_bill: true, calculated_amount: 999 },
  ];

  assert.equal(scopeRecordsByOwner(attendance, WORKER_ID).length, 1);
  assert.equal(scopeRecordsByOwner(attendance, WORKER_ID)[0].status, 'present');
  assert.equal(scopeRecordsByOwner(overtime, WORKER_ID).length, 0);

  const lifetime = calculateLifetimeOtSummary({
    overtime,
    userId: WORKER_ID,
    hourlyOtRate: 64.42,
    snackRate: 40,
    nightRate: 100,
    hasGrade: true,
  });
  assert.equal(lifetime.totalHours, 0);
  assert.equal(lifetime.totalCombinedPay, 0);
});

test('Phase 8 (4 & 17): Uncertain legacy OT provenance is tracked separately and never fabricated as confirmed', () => {
  const legacyOt: OvertimeRecord = {
    id: 'ot-legacy',
    user_id: WORKER_ID,
    date: '2026-03-05',
    hours: 0,
    snack_bill: false,
    night_bill: false,
    calculated_amount: 0,
  };
  const breakdown = resolveOvertimeEntryBreakdown({
    entry: legacyOt,
    hourlyOtRate: 64.42,
    snackRate: 40,
    nightRate: 100,
    mode: 'auto',
    hasGrade: true,
  });
  assert.equal(breakdown.storedAmountProvenance, 'live_computed');
  assert.equal(breakdown.finalRecognizedOtAmount, 0);

  const unknownLegacy: OvertimeRecord = {
    id: 'ot-unk',
    user_id: WORKER_ID,
    date: '2026-03-06',
    hours: 2,
    snack_bill: false,
    night_bill: false,
    calculated_amount: 250, // mismatches live 2 * 64.42
  };
  const unkResolved = resolveOvertimeEntryBreakdown({
    entry: unknownLegacy,
    hourlyOtRate: 64.42,
    snackRate: 40,
    nightRate: 100,
    mode: 'auto',
    hasGrade: true,
  });
  assert.equal(unkResolved.storedAmountProvenance, 'unknown_legacy');

  const report = buildYearlyReportData({
    userId: WORKER_ID,
    year: 2026,
    profile: BASE_PROFILE,
    grade: GRADE_4,
    attendance: [],
    overtime: [unknownLegacy],
    paySlips: [],
    language: 'en',
  });
  assert.equal(report.uncertainOtDaysCount, 1);
  assert.deepEqual(report.months[2].uncertainOtDates, ['2026-03-06']);
  const csv = generateYearlyReportCsv(report, {
    workerName: 'Test',
    workerId: 'BH-1',
    companyName: '',
    branch: '',
  });
  assert.ok(csv.includes('Unverified OT Days,1'));
});

test('Phase 8 (5 & 6 & 7): Locked snapshots stay immutable and conflicting PaySlips are excluded from totals & CSV', () => {
  const paySlips: PaySlip[] = [
    {
      id: 'ps-jan-locked',
      user_id: WORKER_ID,
      month_year: '2026-01',
      basic_salary: 12500,
      ot_amount: 500,
      allowances: 100,
      festival_bonus: 0,
      attendance_bonus: 500,
      target_bonus: 0,
      deductions: 0,
      net_salary: 13600,
      ot_hours: 8,
      present_days: 26,
      absent_days: 0,
      locked: true,
    },
    {
      id: 'ps-feb-1',
      user_id: WORKER_ID,
      month_year: '2026-02',
      basic_salary: 12500,
      ot_amount: 400,
      allowances: 0,
      festival_bonus: 0,
      attendance_bonus: 0,
      target_bonus: 0,
      deductions: 0,
      net_salary: 12900,
      ot_hours: 6,
      present_days: 24,
      absent_days: 0,
      locked: true,
    },
    {
      id: 'ps-feb-2',
      user_id: WORKER_ID,
      month_year: '2026-02',
      basic_salary: 12500,
      ot_amount: 900,
      allowances: 0,
      festival_bonus: 0,
      attendance_bonus: 0,
      target_bonus: 0,
      deductions: 0,
      net_salary: 13400,
      ot_hours: 14,
      present_days: 25,
      absent_days: 0,
      locked: true,
    },
  ];

  // Even with mutated profile base_salary, locked Jan snapshot stays 13600
  const mutatedProfile: WorkerProfile = { ...BASE_PROFILE, base_salary: 20000 };
  const report = buildYearlyReportData({
    userId: WORKER_ID,
    year: 2026,
    profile: mutatedProfile,
    grade: GRADE_4,
    attendance: [],
    overtime: [],
    paySlips,
    language: 'en',
  });

  assert.equal(report.hasPaySlipConflict, true);
  assert.deepEqual(report.paySlipConflictMonths, ['2026-02']);
  assert.equal(report.months[0].isLocked, true);
  assert.equal(report.months[0].netSalary, 13600);
  assert.equal(report.months[1].hasConflict, true);
  assert.equal(report.months[1].netSalary, 0);
  assert.equal(report.activeMonthsCount, 1);
  assert.equal(report.totalEarned, 13600);

  const recon = reconcileMonthlyPaySlips(paySlips, WORKER_ID, { yearPrefix: '2026-' });
  assert.equal(recon.conflictingMonths.includes('2026-02'), true);
  assert.equal(recon.resolvedByMonth.get('2026-01')?.net_salary, 13600);

  const csv = generateYearlyReportCsv(report, {
    workerName: '=Evil',
    workerId: '+123',
    companyName: '',
    branch: 'Unit-1',
  });
  assert.ok(csv.includes('Conflict Months (excluded from totals),2026-02'));
  assert.ok(csv.includes('Feb 2026,PaySlip Conflict'));
  assert.ok(csv.includes('Worker Name,\'=Evil'));
  assert.ok(csv.includes('Worker ID,\'+123'));
});

test('Phase 8 (8): Date-effective workplace allowance rates apply accurately across H1 and H2', () => {
  const attendance: AttendanceRecord[] = [
    { id: 'h1-a', user_id: WORKER_ID, date: '2026-02-10', status: 'present', note: '', is_holiday_adjustment: false },
    { id: 'h2-a', user_id: WORKER_ID, date: '2026-08-10', status: 'present', note: '', is_holiday_adjustment: false },
  ];
  const overtime: OvertimeRecord[] = [
    { id: 'h1-o', user_id: WORKER_ID, date: '2026-02-10', hours: 3, snack_bill: true, night_bill: false, calculated_amount: 0 },
    { id: 'h2-o', user_id: WORKER_ID, date: '2026-08-10', hours: 3, snack_bill: true, night_bill: false, calculated_amount: 0 },
  ];
  const feb = calculateMonthSalary(WORKER_ID, 2, 2026, {
    profile: BASE_PROFILE,
    grade: GRADE_4,
    attendance,
    overtime,
    workplaceSettingsVersions: SETTINGS_V1,
  });
  const aug = calculateMonthSalary(WORKER_ID, 8, 2026, {
    profile: BASE_PROFILE,
    grade: GRADE_4,
    attendance,
    overtime,
    workplaceSettingsVersions: SETTINGS_V1,
  });
  assert.equal(feb.snackAllowance, 50);
  assert.equal(aug.snackAllowance, 70);
});

test('Phase 8 (11, 12, 13 & 15): Calculator validates daily/monthly extreme inputs, employee category, and draft warnings', () => {
  const badDaily = validateDailyCalculatorInput({
    basicWageInput: '-500',
    dailyOtHoursInput: '20',
    useCustomOtRate: true,
    customOtInput: '0',
  });
  assert.equal(badDaily.valid, false);
  assert.ok(badDaily.errors.includes('invalid_basic_wage'));
  assert.ok(badDaily.errors.includes('invalid_daily_ot_hours'));
  assert.ok(badDaily.errors.includes('invalid_custom_ot_rate'));

  const badNanDaily = validateDailyCalculatorInput({
    basicWageInput: 'abc',
    dailyOtHoursInput: 'Infinity',
    useCustomOtRate: false,
    customOtInput: '',
  });
  assert.equal(badNanDaily.valid, false);
  assert.ok(badNanDaily.errors.includes('invalid_basic_wage'));
  assert.ok(badNanDaily.errors.includes('invalid_daily_ot_hours'));

  // Monthly rejects invalid custom OT rate instead of silently reverting to statutory /208 * 2
  const badMonthlyCustomOt = validateAndBuildMonthlyPreview({
    previewMonthYear: '2026-02',
    presentDaysInput: '24',
    absentDaysInput: '0',
    fridayDaysInput: '0',
    monthlyOtInput: '10',
    snackCountInput: '0',
    nightCountInput: '0',
    extraBonusInput: '0',
    advanceInput: '0',
    includeFestivalBonus: false,
    profile: BASE_PROFILE,
    grade: GRADE_4,
    basicWage: 6700,
    grossSalary: 12500,
    dearnessAllowance: 0,
    useCustomOtRate: true,
    customOtInput: '',
    customOtRate: null,
    snackRate: 40,
    nightRate: 100,
    festivalBonus: 6700,
  });
  assert.equal(badMonthlyCustomOt.valid, false);
  assert.ok(badMonthlyCustomOt.errors.includes('invalid_custom_ot_rate'));
  assert.equal(badMonthlyCustomOt.calculation, null);

  // Draft schedule warning propagates through Calculator preview
  const draftPreview = validateAndBuildMonthlyPreview({
    previewMonthYear: '2026-03',
    presentDaysInput: '26',
    absentDaysInput: '0',
    fridayDaysInput: '0',
    monthlyOtInput: '10',
    snackCountInput: '0',
    nightCountInput: '0',
    extraBonusInput: '0',
    advanceInput: '0',
    includeFestivalBonus: false,
    profile: BASE_PROFILE,
    grade: GRADE_4,
    wageScheduleId: 'rmg-2026',
    workplaceSettingsVersions: SETTINGS_V1,
    basicWage: 6700,
    grossSalary: 12500,
    dearnessAllowance: 0,
    snackRate: 50,
    nightRate: 120,
    festivalBonus: 6700,
  });
  assert.equal(draftPreview.valid, true);
  assert.ok(draftPreview.calculation?.validationWarnings.includes('draft_wage_schedule_selected'));
  assert.equal(draftPreview.calculation?.baseSalary, 12500);

  // Employee category without custom OT rate must NOT invent statutory OT
  const employeePreview = validateAndBuildMonthlyPreview({
    previewMonthYear: '2026-03',
    presentDaysInput: '26',
    absentDaysInput: '0',
    fridayDaysInput: '0',
    monthlyOtInput: '10',
    snackCountInput: '0',
    nightCountInput: '0',
    extraBonusInput: '0',
    advanceInput: '0',
    includeFestivalBonus: false,
    profile: { ...BASE_PROFILE, employment_category: 'employee', custom_ot_rate: null, base_salary: 15000 },
    grade: EMPLOYEE_UNVERIFIED_GRADE,
    basicWage: 15000,
    grossSalary: 15000,
    dearnessAllowance: 0,
    snackRate: 0,
    nightRate: 0,
    festivalBonus: 0,
  });
  assert.equal(employeePreview.valid, true);
  assert.equal(employeePreview.summary?.otPay, 0);
});

test('Phase 8 (19 & 20): Bengali/English formatting and festival pending days stay outside confirmed totals', () => {
  assert.equal(formatYearLocalized(2026, 'bn'), '২০২৬');
  assert.equal(formatYearLocalized(2026, 'en'), '2026');

  const holidayEvents: HolidayEvent[] = [
    {
      id: 'hol-eid',
      user_id: WORKER_ID,
      date: '2026-03-20',
      event_type: 'festival_holiday',
      name_en: 'Eid',
      name_bn: 'ঈদ',
      is_paid: true,
      effective_year: 2026,
      status: 'scheduled',
    },
  ];
  const attendance: AttendanceRecord[] = [
    {
      id: 'att-eid',
      user_id: WORKER_ID,
      date: '2026-03-20',
      status: 'holiday_duty',
      note: '',
      is_holiday_adjustment: false,
    },
  ];
  const report = buildYearlyReportData({
    userId: WORKER_ID,
    year: 2026,
    profile: BASE_PROFILE,
    grade: GRADE_4,
    attendance,
    overtime: [],
    holidayEvents,
    paySlips: [],
    language: 'bn',
  });
  assert.equal(report.festivalCompensationPendingDaysTotal, 1);
  assert.equal(report.months[2].festivalCompensationConfirmed, 0);
  assert.equal(report.months[2].festivalCompensationPendingDays, 1);
});

test('Phase 8 (Source Safety Contracts): Verify Dashboard, Reports, Calculator & AppContext fixes', () => {
  const dashboardSrc = fs.readFileSync('src/pages/DashboardPage.tsx', 'utf8');
  const reportsSrc = fs.readFileSync('src/pages/ReportsPage.tsx', 'utf8');
  const calcSrc = fs.readFileSync('src/pages/CalculatorPage.tsx', 'utf8');
  const appCtxSrc = fs.readFileSync('src/context/AppContext.tsx', 'utf8');

  // Dashboard owner-scopes today records & checks locked/conflicting slips
  assert.ok(dashboardSrc.includes("scopeRecordsByOwner(attendance, activeUserId).find((a) => a.date === today)"));
  assert.ok(dashboardSrc.includes("scopeRecordsByOwner(overtime, activeUserId).find((o) => o.date === today)"));
  assert.ok(dashboardSrc.includes('reconcileMonthlyPaySlips(paySlips, activeUserId'));

  // Reports has no hardcoded invented factory fallback and excludes conflicts from peakMonth
  assert.equal(reportsSrc.includes("'Desh Knitwear & Apparels Ltd.'"), false);
  assert.ok(reportsSrc.includes('m.hasData && !m.hasConflict'));
  assert.ok(reportsSrc.includes('row.hasConflict'));

  // Calculator uses engine baseSalary, workplace settings, and catches save failures
  assert.ok(calcSrc.includes('monthlyPreview.calculation?.baseSalary'));
  assert.ok(calcSrc.includes('resolveWorkplaceSettingsForDate'));
  assert.ok(calcSrc.includes('validateDailyCalculatorInput'));
  assert.ok(calcSrc.includes('catch {'));
  assert.ok(calcSrc.includes("result.status === 'cancelled_account_changed'"));
  assert.ok(calcSrc.includes("result.status === 'partial_saved_reconcile_required'"));

  // AppContext guards mid-flight account switches & owner-scopes upserts via coordinators
  assert.ok(appCtxSrc.includes('isSameActiveSession,'));
  assert.ok(appCtxSrc.includes('commitOwnerScopedState({'));
  assert.ok(appCtxSrc.includes('executeAttendanceAndOtSave({'));
  assert.ok(appCtxSrc.includes('executeOvertimeOnlySave({'));
  assert.ok(appCtxSrc.includes('matchesScopedUser(a.user_id, userId)'));
  assert.ok(appCtxSrc.includes('matchesScopedUser(o.user_id, userId)'));
});
