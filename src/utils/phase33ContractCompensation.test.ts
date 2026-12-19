import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it } from 'node:test';
import {
  OFFICIAL_2023_GRADES,
  RMG_2026_DRAFT_GAZETTE_GRADES,
  STAFF_2023_SCHEDULE_METADATA,
  buildContractualEmployeeGrade,
  createCustomGradeId,
} from '../data/rmgReference';
import type { AttendanceRecord, OvertimeRecord, PaySlip, WorkerProfile } from '../types/rmg';
import { calculateGrossFromGrade, calculateHourlyOtRate } from './calculations';
import {
  buildSupabaseProfilePayload,
  extractProfileMeta,
  mergeHydratedProfile,
} from './profileHydrationHelpers';
import { buildPaySlipMonthSummaries, calculateMonthSalary } from './salaryEngine';
import {
  isEmployeeContractWithoutVerifiedGrade,
  planEmploymentCategorySwitch,
  planScheduleSwitch,
  resolveGradeForCategoryDisplay,
} from './wageExperienceHelpers';

function makeProfile(overrides: Partial<WorkerProfile> = {}): WorkerProfile {
  return {
    id: 'user-p33',
    full_name: 'Test Person',
    company_id: 'comp-1',
    branch: 'Unit 1',
    worker_id: 'ID-3301',
    join_date: '2025-01-01',
    wage_schedule_id: 'rmg-2023',
    employment_category: 'worker',
    grade_id: 'grade-4',
    designation: 'sewing-operator',
    base_salary: 12500,
    contract_basic_wage: null,
    custom_ot_rate: null,
    dearness_allowance: 0,
    snack_bill_rate: 40,
    night_bill_rate: 100,
    attendance_bonus: 300,
    target_bonus: 0,
    festival_bonus: 0,
    ...overrides,
  };
}

function makeAttendance(userId: string, year: number, month: number, days: number): AttendanceRecord[] {
  const mm = String(month).padStart(2, '0');
  const rows: AttendanceRecord[] = [];
  for (let d = 1; d <= days; d++) {
    rows.push({
      id: `att-${year}-${mm}-${d}`,
      user_id: userId,
      date: `${year}-${mm}-${String(d).padStart(2, '0')}`,
      status: 'present',
      note: '',
      is_holiday_adjustment: false,
    });
  }
  return rows;
}

function makeOt(userId: string, date: string, hours: number): OvertimeRecord {
  return {
    id: `ot-${date}`,
    user_id: userId,
    date,
    hours,
    snack_bill: false,
    night_bill: false,
    calculated_amount: 0,
  };
}

describe('Phase 3.3 — Employee Contract Compensation Accuracy & Component Integrity', () => {
  it('1. Custom Employee gross salary is NOT converted into a 54% Basic Wage or Worker allowance splits', () => {
    const built = buildContractualEmployeeGrade({
      gradeId: createCustomGradeId('HR Contract'),
      baseSalary: 40000,
      contractBasicWage: null,
      customOtRate: null,
    });

    assert.equal(built.basic_wage, 0);
    assert.notEqual(built.basic_wage, Math.round(40000 * 0.54));
    assert.equal(built.house_rent, 0);
    assert.equal(built.medical, 0);
    assert.equal(built.conveyance, 0);
    assert.equal(built.food, 0);
    assert.equal(built.unallocated_gross, 40000);
    assert.equal(built.default_ot_rate, 0);
    assert.equal(built.is_contractual_unverified, true);
    assert.equal(built.is_basic_unknown, true);
    assert.equal(calculateGrossFromGrade(built), 40000);

    const resolved = resolveGradeForCategoryDisplay(null, 40000, 'employee', 'rmg-2026', null, null);
    assert.equal(resolved.basic_wage, 0);
    assert.equal(resolved.house_rent, 0);
    assert.equal(resolved.medical, 0);
    assert.equal(resolved.conveyance, 0);
    assert.equal(resolved.food, 0);
    assert.equal(resolved.unallocated_gross, 40000);
    assert.equal(resolved.is_contractual_unverified, true);
    assert.equal(calculateGrossFromGrade(resolved), 40000);
  });

  it('2. Phase 3.3.1: Employee with gross 35,000 and contract Basic Wage 20,800 does NOT auto-derive Worker /208*2 OT rate', () => {
    const builtNoCustomOt = buildContractualEmployeeGrade({
      gradeId: createCustomGradeId('Supervisor Contract'),
      baseSalary: 35000,
      contractBasicWage: 20800,
      customOtRate: null,
    });
    assert.equal(builtNoCustomOt.basic_wage, 20800);
    assert.equal(builtNoCustomOt.unallocated_gross, 14200);
    assert.equal(builtNoCustomOt.default_ot_rate, 0);
    assert.equal(builtNoCustomOt.is_contractual_unverified, true);
    assert.equal(builtNoCustomOt.is_basic_unknown, false);

    const empWithBasicOnly = makeProfile({
      employment_category: 'employee',
      designation: 'supervisor',
      wage_schedule_id: 'rmg-2026',
      grade_id: null,
      base_salary: 35000,
      contract_basic_wage: 20800,
      custom_ot_rate: null,
    });
    const resBasicOnly = calculateMonthSalary('user-p33', 12, 2026, {
      profile: empWithBasicOnly,
      grade: resolveGradeForCategoryDisplay(null, 35000, 'employee', 'rmg-2026', null, 20800),
      attendance: makeAttendance('user-p33', 2026, 12, 26),
      overtime: [makeOt('user-p33', '2026-12-05', 2)],
      otCalculationMode: 'live',
    });
    assert.equal(resBasicOnly.basicWage, 20800);
    assert.equal(resBasicOnly.hourlyOtRate, 0);
    assert.equal(resBasicOnly.otAmount, 0);
    assert.equal(resBasicOnly.houseRent, 0);
    assert.ok(resBasicOnly.validationWarnings.includes('employee_contract_compensation_unverified'));
    assert.ok(!resBasicOnly.validationWarnings.includes('employee_contract_basic_missing'));
    assert.ok(resBasicOnly.validationWarnings.includes('employee_ot_requires_contract_info'));

    // Same Employee with explicit custom OT rate 150 -> hourly OT rate = 150, 2 hrs = 300
    const empWithBasicAndCustomOt = makeProfile({
      ...empWithBasicOnly,
      custom_ot_rate: 150,
    });
    const resExplicitOt = calculateMonthSalary('user-p33', 12, 2026, {
      profile: empWithBasicAndCustomOt,
      grade: resolveGradeForCategoryDisplay(null, 35000, 'employee', 'rmg-2026', 150, 20800),
      attendance: makeAttendance('user-p33', 2026, 12, 26),
      overtime: [makeOt('user-p33', '2026-12-05', 2)],
      otCalculationMode: 'live',
    });
    assert.equal(resExplicitOt.basicWage, 20800);
    assert.equal(resExplicitOt.hourlyOtRate, 150);
    assert.equal(resExplicitOt.otAmount, 300);
    assert.ok(resExplicitOt.validationWarnings.includes('employee_contract_compensation_unverified'));
    assert.ok(!resExplicitOt.validationWarnings.includes('employee_contract_basic_missing'));
    assert.ok(!resExplicitOt.validationWarnings.includes('employee_ot_requires_contract_info'));

    // Employee with no Basic Wage but explicit custom OT rate 150 -> manual OT preserved, basic missing warning remains
    const empWithManualOtOnly = makeProfile({
      employment_category: 'employee',
      designation: 'accounts-officer',
      wage_schedule_id: 'rmg-2026',
      grade_id: null,
      base_salary: 35000,
      contract_basic_wage: null,
      custom_ot_rate: 150,
    });
    const resManual = calculateMonthSalary('user-p33', 12, 2026, {
      profile: empWithManualOtOnly,
      grade: resolveGradeForCategoryDisplay(null, 35000, 'employee', 'rmg-2026', 150, null),
      attendance: makeAttendance('user-p33', 2026, 12, 26),
      overtime: [makeOt('user-p33', '2026-12-05', 3)],
      otCalculationMode: 'live',
    });
    assert.equal(resManual.basicWage, 0);
    assert.equal(resManual.hourlyOtRate, 150);
    assert.equal(resManual.otAmount, 450);
    assert.ok(resManual.validationWarnings.includes('employee_contract_basic_missing'));
    assert.ok(!resManual.validationWarnings.includes('employee_ot_requires_contract_info'));
  });

  it('3. Missing Employee Basic Wage without custom OT rate emits warnings and does NOT invent OT pay', () => {
    const empMissing = makeProfile({
      employment_category: 'employee',
      designation: 'hr-officer',
      wage_schedule_id: 'rmg-2026',
      grade_id: null,
      base_salary: 35000,
      contract_basic_wage: null,
      custom_ot_rate: null,
    });
    const res = calculateMonthSalary('user-p33', 12, 2026, {
      profile: empMissing,
      attendance: makeAttendance('user-p33', 2026, 12, 26),
      overtime: [makeOt('user-p33', '2026-12-06', 4)],
      otCalculationMode: 'live',
    });
    assert.equal(res.baseSalary, 35000);
    assert.equal(res.basicWage, 0);
    assert.equal(res.hourlyOtRate, 0);
    assert.equal(res.otAmount, 0);
    assert.ok(res.validationWarnings.includes('employee_category_no_statutory_grade'));
    assert.ok(res.validationWarnings.includes('employee_contract_compensation_unverified'));
    assert.ok(res.validationWarnings.includes('employee_contract_basic_missing'));
    assert.ok(res.validationWarnings.includes('employee_ot_requires_contract_info'));
    assert.ok(!res.validationWarnings.includes('missing_grade_estimated_basic'));
  });

  it('4. Employee festival bonus preserves explicit value and never inherits an estimated 54% Basic Wage', () => {
    const empZeroBonus = makeProfile({
      employment_category: 'employee',
      grade_id: null,
      wage_schedule_id: 'rmg-2026',
      base_salary: 30000,
      contract_basic_wage: null,
      festival_bonus: 0,
    });
    const resZero = calculateMonthSalary('user-p33', 12, 2026, {
      profile: empZeroBonus,
      attendance: makeAttendance('user-p33', 2026, 12, 26),
      overtime: [],
      includeFestivalBonus: true,
    });
    assert.equal(resZero.festivalBonus, 0);
    assert.notEqual(resZero.festivalBonus, Math.round(30000 * 0.54));

    const empExplicitBonus = makeProfile({
      ...empZeroBonus,
      festival_bonus: 15000,
    });
    const resExplicit = calculateMonthSalary('user-p33', 12, 2026, {
      profile: empExplicitBonus,
      attendance: makeAttendance('user-p33', 2026, 12, 26),
      overtime: [],
      includeFestivalBonus: true,
    });
    assert.equal(resExplicit.festivalBonus, 15000);
  });

  it('5. New Employee onboarding clears unedited Worker Grade 4 defaults on unverified 2026 Schedule "Kha"', () => {
    const switchToEmp = planEmploymentCategorySwitch({
      nextCategoryRaw: 'employee',
      wageScheduleId: 'rmg-2026',
      currentGradeId: 'grade-4',
      currentDesignation: 'sewing-operator',
      baseSalary: '17000',
      contractBasicWage: '',
      customOtRate: '88.27',
      attendanceBonus: '300',
      compensationManuallyEdited: false,
      isOnboardingDefault: true,
    });
    assert.equal(switchToEmp.nextCategory, 'employee');
    assert.equal(switchToEmp.nextGradeId, '');
    assert.equal(switchToEmp.clearedWorkerDefaults, true);
    assert.equal(switchToEmp.preservedCompensation.baseSalary, '');
    assert.equal(switchToEmp.preservedCompensation.customOtRate, '');
    assert.equal(switchToEmp.preservedCompensation.contractBasicWage, '');
    assert.equal(switchToEmp.preservedCompensation.festivalBonus, '');
    assert.equal(switchToEmp.preservedCompensation.attendanceBonus, '0');

    const schedSwitch = planScheduleSwitch({
      nextScheduleRaw: 'rmg-2026',
      employmentCategory: 'employee',
      currentGradeId: '',
      baseSalary: '12500',
      otRate: '64.42',
      compensationManuallyEdited: false,
      isOnboardingDefault: true,
    });
    assert.equal(schedSwitch.clearedWorkerDefaults, true);
    assert.equal(schedSwitch.nextBaseSalary, '');
    assert.equal(schedSwitch.nextOtRate, '');
  });

  it('6. Switching Worker/Employee preserves explicitly entered compensation, contract basic, OT, bonuses, and custom designation', () => {
    const plan = planEmploymentCategorySwitch({
      nextCategoryRaw: 'employee',
      wageScheduleId: 'rmg-2026',
      currentGradeId: 'grade-4',
      currentDesignation: 'Lead Merchandiser',
      baseSalary: '42000',
      contractBasicWage: '24000',
      customOtRate: '180',
      attendanceBonus: '500',
      targetBonus: '1200',
      festivalBonus: '20000',
      compensationManuallyEdited: true,
      isOnboardingDefault: true,
    });
    assert.equal(plan.clearedWorkerDefaults, false);
    assert.equal(plan.designationPreserved, true);
    assert.equal(plan.nextDesignation, 'Lead Merchandiser');
    assert.equal(plan.preservedCompensation.baseSalary, '42000');
    assert.equal(plan.preservedCompensation.contractBasicWage, '24000');
    assert.equal(plan.preservedCompensation.customOtRate, '180');
    assert.equal(plan.preservedCompensation.attendanceBonus, '500');
    assert.equal(plan.preservedCompensation.targetBonus, '1200');
    assert.equal(plan.preservedCompensation.festivalBonus, '20000');
  });

  it('7. Existing Employee profile payload and hydration preserve null grade_id, contract_basic_wage, and festival_bonus without coercing to grade-4', () => {
    const emp = makeProfile({
      employment_category: 'employee',
      grade_id: null,
      designation: 'hr-officer',
      wage_schedule_id: 'rmg-2026',
      base_salary: 38000,
      contract_basic_wage: 22000,
      custom_ot_rate: 175,
      festival_bonus: 18000,
    });
    const payload = buildSupabaseProfilePayload(emp);
    assert.equal(payload.grade_code, '');
    assert.equal(payload.designation, 'hr-officer');

    const meta = extractProfileMeta(emp, true, { dbSynced: true });
    assert.equal(meta.contract_basic_wage, 22000);
    assert.equal(meta.festival_bonus, 18000);

    const hydrated = mergeHydratedProfile({
      uid: emp.id,
      dbProfile: {
        id: emp.id,
        full_name: emp.full_name,
        employment_category: 'employee',
        wage_schedule_id: 'rmg-2026',
        grade_code: '',
        designation: 'hr-officer',
        base_salary: 38000,
        custom_ot_rate: 175,
        festival_bonus: 18000,
      },
      meta,
      localProfile: emp,
    });
    assert.equal(hydrated.grade_id, null);
    assert.equal(hydrated.contract_basic_wage, 22000);
    assert.equal(hydrated.festival_bonus, 18000);
    assert.equal(hydrated.base_salary, 38000);
    assert.equal(hydrated.custom_ot_rate, 175);
    assert.equal(
      isEmployeeContractWithoutVerifiedGrade(hydrated.employment_category, hydrated.grade_id, hydrated.wage_schedule_id),
      true
    );
  });

  it('8. Worker calculations under 2023 Gazette and 2026 Draft preview remain unchanged', () => {
    const g4_2023 = OFFICIAL_2023_GRADES.find((g) => g.id === 'grade-4')!;
    const worker2023 = makeProfile({
      employment_category: 'worker',
      wage_schedule_id: 'rmg-2023',
      grade_id: 'grade-4',
      base_salary: calculateGrossFromGrade(g4_2023),
    });
    const res2023 = calculateMonthSalary('user-p33', 12, 2026, {
      profile: worker2023,
      attendance: makeAttendance('user-p33', 2026, 12, 26),
      overtime: [makeOt('user-p33', '2026-12-03', 2)],
      otCalculationMode: 'live',
    });
    assert.equal(res2023.baseSalary, 12500);
    assert.equal(res2023.basicWage, 6700);
    assert.equal(res2023.hourlyOtRate, calculateHourlyOtRate(6700));
    assert.equal(res2023.otAmount, 128.84);
    assert.equal(res2023.validationWarnings.length, 0);

    const g4_2026 = RMG_2026_DRAFT_GAZETTE_GRADES.find((g) => g.id === 'grade-4')!;
    const worker2026 = makeProfile({
      employment_category: 'worker',
      wage_schedule_id: 'rmg-2026',
      grade_id: 'grade-4',
      base_salary: calculateGrossFromGrade(g4_2026),
    });
    const res2026 = calculateMonthSalary('user-p33', 12, 2026, {
      profile: worker2026,
      wageScheduleId: 'rmg-2026',
      attendance: makeAttendance('user-p33', 2026, 12, 26),
      overtime: [],
    });
    assert.equal(res2026.baseSalary, 17000);
    assert.equal(res2026.basicWage, 9180);
    assert.ok(res2026.validationWarnings.includes('draft_wage_schedule_selected'));
  });

  it('9. Locked historical payslips remain untouched even when Employee contractual profile changes', () => {
    const lockedSlip: PaySlip = {
      id: 'slip-locked-2026-10',
      user_id: 'user-p33',
      month_year: '2026-10',
      basic_salary: 18000,
      ot_hours: 5,
      ot_amount: 865.4,
      allowances: 0,
      attendance_bonus: 0,
      target_bonus: 0,
      festival_bonus: 15000,
      advance_deduction: 0,
      other_deduction: 0,
      deductions: 0,
      net_salary: 45865.4,
      present_days: 26,
      absent_days: 0,
      locked: true,
      generated_at: '2026-11-01T00:00:00.000Z',
    };
    const beforeSnapshot = JSON.stringify(lockedSlip);
    const updatedEmp = makeProfile({
      employment_category: 'employee',
      grade_id: null,
      wage_schedule_id: 'rmg-2026',
      base_salary: 50000,
      contract_basic_wage: null,
      festival_bonus: 0,
    });
    const summaries = buildPaySlipMonthSummaries({
      userId: 'user-p33',
      selectedYear: 2026,
      currentMonthYear: '2026-12',
      profile: updatedEmp,
      attendance: makeAttendance('user-p33', 2026, 10, 26),
      overtime: [],
      paySlips: [lockedSlip],
    });
    const oct = summaries.find((s) => s.monthYear === '2026-10')!;
    assert.equal(oct.isLocked, true);
    assert.equal(oct.estimatedNet, 45865.4);
    assert.equal(oct.otHours, 5);
    assert.equal(JSON.stringify(oct.savedSlip), beforeSnapshot);
  });

  it('10. OnboardingPage and ProfilePage source guards use contractual helpers and never assign estimated basic to Employee festival_bonus', () => {
    const onboarding = readFileSync(resolve(process.cwd(), 'src/pages/OnboardingPage.tsx'), 'utf8');
    const profile = readFileSync(resolve(process.cwd(), 'src/pages/ProfilePage.tsx'), 'utf8');

    assert.ok(onboarding.includes('isEmployeeContractWithoutVerifiedGrade'));
    assert.ok(onboarding.includes('buildContractualEmployeeGrade'));
    assert.ok(onboarding.includes('isEmployeeCustom ? explicitFestivalNum : resolvedGrade.basic_wage'));
    assert.ok(onboarding.includes('isOnboardingDefault: true'));

    assert.ok(profile.includes('isEmployeeContractWithoutVerifiedGrade'));
    assert.ok(profile.includes('buildContractualEmployeeGrade'));
    assert.ok(profile.includes('edit-contract-basic'));
    assert.ok(profile.includes('edit-festival-bonus'));
    assert.ok(profile.includes('otRequiresContractInfoShort'));
  });

  it('11. Phase 3.3.1: Verified applicable Employee Schedule "Kha" grade keeps its statutory OT behavior unchanged', () => {
    const staffGrade1 = STAFF_2023_SCHEDULE_METADATA.grades.find((g) => g.id === 'staff-grade-1')!;
    assert.ok(staffGrade1);
    assert.equal(staffGrade1.basic_wage, 10900);
    assert.equal(staffGrade1.default_ot_rate, 104.81);
    assert.equal(staffGrade1.is_contractual_unverified, undefined);

    const verifiedStaff = makeProfile({
      employment_category: 'employee',
      wage_schedule_id: 'rmg-2023',
      grade_id: 'staff-grade-1',
      designation: 'store-keeper',
      base_salary: calculateGrossFromGrade(staffGrade1),
      contract_basic_wage: null,
      custom_ot_rate: null,
    });
    const res = calculateMonthSalary('user-p33', 12, 2026, {
      profile: verifiedStaff,
      grade: staffGrade1,
      attendance: makeAttendance('user-p33', 2026, 12, 26),
      overtime: [makeOt('user-p33', '2026-12-05', 2)],
      otCalculationMode: 'live',
    });

    assert.equal(res.basicWage, 10900);
    assert.equal(res.houseRent, 5450);
    assert.equal(res.hourlyOtRate, 104.81);
    assert.equal(res.otAmount, 209.62);
    assert.ok(!res.validationWarnings.includes('employee_contract_compensation_unverified'));
    assert.ok(!res.validationWarnings.includes('employee_ot_requires_contract_info'));
  });

  it('12. Phase 3.3.1: Cross-module source guards prevent automatic Worker /208*2 OT for unverified contractual Employees', () => {
    const read = (rel: string) => readFileSync(resolve(process.cwd(), rel), 'utf8');
    const onboarding = read('src/pages/OnboardingPage.tsx');
    const profile = read('src/pages/ProfilePage.tsx');
    const appCtx = read('src/context/AppContext.tsx');
    const dailySheet = read('src/components/DailyLogBottomSheet.tsx');
    const calculator = read('src/pages/CalculatorPage.tsx');
    const settlementEngine = read('src/utils/finalSettlementEngine.ts');
    const settlementPage = read('src/pages/FinalSettlementPage.tsx');
    const enJson = read('src/i18n/en.json');
    const bnJson = read('src/i18n/bn.json');

    // Onboarding must never auto-populate OT rate from ob-contract-basic
    const contractBasicStart = onboarding.indexOf('id="ob-contract-basic"');
    assert.ok(contractBasicStart > -1);
    const contractBasicBlock = onboarding.slice(contractBasicStart, contractBasicStart + 700);
    assert.ok(!contractBasicBlock.includes('calculateHourlyOtRate'));
    assert.ok(!contractBasicBlock.includes('setOtRate('));
    assert.ok(onboarding.includes('isEmployeeCustom\n      ? 0\n      : calculateHourlyOtRate'));
    assert.ok(onboarding.includes('isUnverifiedEmployeeContract ? ('));

    // Profile must guard effectiveOtRate and missing-details banner for unverified contractual employees
    assert.ok(profile.includes('profileGradeIsUnverifiedContract'));
    assert.ok(profile.includes('profileOtNeedsContractInfo'));
    assert.ok(profile.includes('formIsUnverifiedEmployeeContract'));

    // Runtime OT calculation surfaces must guard activeGrade/selectedGrade.is_contractual_unverified
    assert.ok(appCtx.includes('activeGrade.is_contractual_unverified'));
    assert.ok(dailySheet.includes('activeGrade.is_contractual_unverified'));
    assert.ok(calculator.includes('selectedGrade.is_contractual_unverified'));
    assert.ok(settlementEngine.includes('grade.is_contractual_unverified'));
    assert.ok(settlementPage.includes('activeGrade.is_contractual_unverified'));

    // Copy must distinguish "not configured / unknown" from "not entitled"
    assert.ok(enJson.includes('does not mean you have no entitlement'));
    assert.ok(enJson.includes('/208 × 2'));
    assert.ok(bnJson.includes('/২০৮ × ২'));
    assert.ok(bnJson.includes('অর্থ এই নয় যে আপনি ওটির অধিকারী নন'));
  });
});
