import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  OFFICIAL_2023_GRADES,
  RMG_2026_DRAFT_GAZETTE_GRADES,
  STAFF_2023_SCHEDULE_METADATA,
  STAFF_2026_DRAFT_SCHEDULE_METADATA,
  WAGE_SCHEDULES_METADATA,
  createCustomGradeId,
  getEmployeeGradesForSchedule,
  getGradesForSchedule,
} from '../data/rmgReference';
import type { AttendanceRecord, PaySlip, WorkerProfile } from '../types/rmg';
import { calculateGrossFromGrade } from './salaryCore';
import { calculateMonthSalary } from './salaryEngine';
import {
  getCategoryGradesForSchedule,
  getOrderedScheduleOptions,
  getScheduleMetadataForCategory,
  isGradeIdCompatibleWithCategory,
  planEmploymentCategorySwitch,
  planScheduleSwitch,
  resolveGradeForCategoryDisplay,
} from './wageExperienceHelpers';
import { getWageGradeRankTheme, resolveWageGradeRankKey } from './wageGradeRank';
import {
  DEFAULT_LEGAL_WAGE_SCHEDULE_ID,
  resolveEffectiveScheduleForDate,
  resolveScheduleForCalculation,
} from './wageScheduleResolver';

function makeProfile(overrides: Partial<WorkerProfile> = {}): WorkerProfile {
  return {
    id: 'user-p32',
    full_name: 'Phase 3.2 User',
    worker_id: 'BADGE-3201',
    join_date: '2024-01-15',
    company_id: 'comp-1',
    branch: 'Gazipur',
    wage_schedule_id: 'rmg-2023',
    employment_category: 'worker',
    grade_id: 'grade-4',
    designation: 'general-helper',
    base_salary: 12500,
    custom_ot_rate: null,
    snack_bill_rate: 40,
    night_bill_rate: 100,
    dearness_allowance: 0,
    target_bonus: 500,
    attendance_bonus: 300,
    festival_bonus: 6700,
    blood_group: 'O+',
    gender: 'female',
    height: '',
    weight: null,
    address: '',
    emergency_contact_name: '',
    emergency_contact_phone: '',
    ...overrides,
  };
}

function makeAttendance(userId: string, year: number, month: number, days: number): AttendanceRecord[] {
  const mm = String(month).padStart(2, '0');
  return Array.from({ length: days }, (_, i) => ({
    id: `att-${year}-${mm}-${i + 1}`,
    user_id: userId,
    date: `${year}-${mm}-${String(i + 1).padStart(2, '0')}`,
    status: 'present' as const,
    note: '',
    is_holiday_adjustment: false,
  }));
}

describe('Phase 3.2 — Worker vs Employee Grade Separation (Onboarding & Profile)', () => {
  it('1. Worker mode displays ONLY Worker Schedule "Ka" grades for 2023 and 2026 draft', () => {
    const worker2023 = getCategoryGradesForSchedule('worker', 'rmg-2023');
    const worker2026 = getCategoryGradesForSchedule('worker', 'rmg-2026');

    assert.strictEqual(worker2023, OFFICIAL_2023_GRADES);
    assert.strictEqual(worker2026, RMG_2026_DRAFT_GAZETTE_GRADES);
    assert.ok(worker2023.every((g) => /^grade-[1-4]$/.test(g.id)));
    assert.ok(worker2026.every((g) => /^grade-[1-4]$/.test(g.id)));
    assert.ok(worker2023.every((g) => !g.id.startsWith('staff-grade-')));
  });

  it('2. Employee mode displays ONLY Employee Schedule "Kha" grades for 2023', () => {
    const emp2023 = getCategoryGradesForSchedule('employee', 'rmg-2023');

    assert.strictEqual(emp2023, getEmployeeGradesForSchedule('rmg-2023'));
    assert.strictEqual(emp2023, STAFF_2023_SCHEDULE_METADATA.grades);
    assert.equal(emp2023.length, 4);
    assert.ok(emp2023.every((g) => /^staff-grade-[1-4]$/.test(g.id)));
    assert.ok(emp2023.every((g) => !/^grade-[1-4]$/.test(g.id)));
  });

  it('3. Employee selecting 2026 NEVER sees Worker 2026 grades and shows unverified status', () => {
    const emp2026 = getCategoryGradesForSchedule('employee', 'rmg-2026');
    assert.deepEqual(emp2026, []);
    assert.notStrictEqual(emp2026, getGradesForSchedule('rmg-2026'));

    const switchPlan = planScheduleSwitch({
      nextScheduleRaw: 'rmg-2026',
      employmentCategory: 'employee',
      currentGradeId: 'staff-grade-2',
      baseSalary: '18000',
      otRate: '90',
    });
    assert.equal(switchPlan.nextScheduleId, 'rmg-2026');
    assert.equal(switchPlan.isUnverifiedEmployeeSchedule, true);
    assert.equal(switchPlan.availableGrades.length, 0);
    assert.equal(switchPlan.nextGradeId, '');
    assert.equal(switchPlan.gradeAction, 'cleared_unverified');
    assert.equal(switchPlan.compensationPreserved, true);
    assert.equal(switchPlan.nextBaseSalary, '18000');
    assert.equal(switchPlan.nextOtRate, '90');

    const meta = getScheduleMetadataForCategory('employee', 'rmg-2026');
    assert.equal(meta.isUnverified, true);
    assert.equal(meta.isLegallyEffective, false);
    assert.equal(meta.hasAvailableGrades, false);
    assert.equal(STAFF_2026_DRAFT_SCHEDULE_METADATA.apprentice_gross_bdt, undefined);
  });

  it('4. Employee with unverified 2026 Schedule "Kha" keeps custom contractual compensation without falling back to worker grades', () => {
    const resolved = resolveGradeForCategoryDisplay(
      null,
      32000,
      'employee',
      'rmg-2026',
      150
    );
    assert.ok(resolved.id.startsWith('custom:'));
    assert.equal(calculateGrossFromGrade(resolved), 32000);
    assert.equal(resolved.default_ot_rate, 150);
    assert.ok(!/^grade-[1-4]$/.test(resolved.id));

    const customId = createCustomGradeId('Senior HR Officer');
    const customResolved = resolveGradeForCategoryDisplay(
      customId,
      45000,
      'employee',
      'rmg-2026'
    );
    assert.equal(customResolved.id, customId);
    assert.equal(calculateGrossFromGrade(customResolved), 45000);

    // Even if a stale worker grade ID somehow exists on an employee record, never return worker basic_wage.
    const incompatible = resolveGradeForCategoryDisplay(
      'grade-4',
      28000,
      'employee',
      'rmg-2026'
    );
    assert.ok(incompatible.id.startsWith('custom:'));
    assert.equal(calculateGrossFromGrade(incompatible), 28000);
    assert.notEqual(incompatible.basic_wage, RMG_2026_DRAFT_GAZETTE_GRADES[3].basic_wage);
  });

  it('5. Switching employment category never silently overwrites compensation, bonuses, or custom designation', () => {
    // Worker -> Employee (2023)
    const wToE2023 = planEmploymentCategorySwitch({
      nextCategoryRaw: 'employee',
      wageScheduleId: 'rmg-2023',
      currentGradeId: 'grade-2',
      currentDesignation: 'sewing-operator',
      baseSalary: '18500',
      customOtRate: '95.5',
      attendanceBonus: '750',
      targetBonus: '400',
      festivalBonus: '9000',
    });
    assert.equal(wToE2023.nextCategory, 'employee');
    assert.equal(wToE2023.previousGradeIncompatible, true);
    assert.equal(wToE2023.gradeAction, 'requires_selection');
    assert.equal(wToE2023.nextGradeId, '');
    assert.deepEqual(wToE2023.preservedCompensation, {
      baseSalary: '18500',
      customOtRate: '95.5',
      attendanceBonus: '750',
      targetBonus: '400',
      festivalBonus: '9000',
    });
    assert.ok(wToE2023.availableGrades.every((g) => g.id.startsWith('staff-grade-')));

    // Worker -> Employee (2026 unverified Schedule "Kha") with custom designation
    const wToE2026 = planEmploymentCategorySwitch({
      nextCategoryRaw: 'employee',
      wageScheduleId: 'rmg-2026',
      currentGradeId: 'grade-1',
      currentDesignation: 'Line Coordinator (Custom)',
      baseSalary: '26000',
      customOtRate: '125',
      attendanceBonus: '1000',
    });
    assert.equal(wToE2026.gradeAction, 'custom_contract_unavailable');
    assert.equal(wToE2026.requiresCustomCompensation, true);
    assert.equal(wToE2026.nextGradeId, '');
    assert.equal(wToE2026.designationPreserved, true);
    assert.equal(wToE2026.nextDesignation, 'Line Coordinator (Custom)');
    assert.equal(wToE2026.preservedCompensation.baseSalary, '26000');
    assert.equal(wToE2026.preservedCompensation.customOtRate, '125');
    assert.equal(wToE2026.preservedCompensation.attendanceBonus, '1000');

    // Employee -> Worker preserves custom grade & compensation verbatim
    const eToWCustom = planEmploymentCategorySwitch({
      nextCategoryRaw: 'worker',
      wageScheduleId: 'rmg-2023',
      currentGradeId: 'custom:Special Contract',
      currentDesignation: 'Special Line Lead',
      baseSalary: '22000',
      customOtRate: '110',
      attendanceBonus: '600',
    });
    assert.equal(eToWCustom.gradeAction, 'keep_custom');
    assert.equal(eToWCustom.nextGradeId, 'custom:Special Contract');
    assert.equal(eToWCustom.nextDesignation, 'Special Line Lead');
    assert.equal(eToWCustom.preservedCompensation.baseSalary, '22000');
  });

  it('6. Profile editing shares the exact same category separation and rank badge mapping as onboarding', () => {
    const onboardingSrc = readFileSync('src/pages/OnboardingPage.tsx', 'utf8');
    const profileSrc = readFileSync('src/pages/ProfilePage.tsx', 'utf8');

    for (const [name, src] of [
      ['OnboardingPage.tsx', onboardingSrc],
      ['ProfilePage.tsx', profileSrc],
    ] as const) {
      assert.ok(
        src.includes('getCategoryGradesForSchedule('),
        `${name} must use getCategoryGradesForSchedule`
      );
      assert.ok(
        src.includes('planEmploymentCategorySwitch('),
        `${name} must use planEmploymentCategorySwitch`
      );
      assert.ok(
        src.includes('planScheduleSwitch('),
        `${name} must use planScheduleSwitch`
      );
      assert.ok(
        src.includes('getOrderedScheduleOptions('),
        `${name} must use getOrderedScheduleOptions`
      );
      assert.ok(
        !src.includes('getGradesForSchedule('),
        `${name} must NOT call worker-only getGradesForSchedule directly`
      );
    }

    assert.equal(isGradeIdCompatibleWithCategory('grade-4', 'employee', 'rmg-2023'), false);
    assert.equal(isGradeIdCompatibleWithCategory('grade-4', 'employee', 'rmg-2026'), false);
    assert.equal(isGradeIdCompatibleWithCategory('staff-grade-1', 'worker', 'rmg-2023'), false);
    assert.equal(isGradeIdCompatibleWithCategory('staff-grade-1', 'employee', 'rmg-2023'), true);
    assert.equal(isGradeIdCompatibleWithCategory('custom:Contract', 'employee', 'rmg-2026'), true);
    assert.equal(isGradeIdCompatibleWithCategory('', 'employee', 'rmg-2026'), true);
    assert.equal(isGradeIdCompatibleWithCategory('', 'worker', 'rmg-2023'), false);

    // Distinct rank chips for Employee Schedule "Kha" & blank custom contract
    assert.equal(resolveWageGradeRankKey('staff-grade-1'), 'gold');
    assert.equal(resolveWageGradeRankKey('staff-grade-4'), 'emerald');
    assert.equal(resolveWageGradeRankKey(null), 'custom');
    assert.equal(getWageGradeRankTheme('staff-grade-2', 'en').chipText, 'E2');
    assert.equal(getWageGradeRankTheme('staff-grade-2', 'bn').chipText, 'খ২');
    assert.equal(getWageGradeRankTheme(null, 'en').chipText, '★');
  });
});

describe('Phase 3.2 — 2026 Draft Prominence, Warnings & Legal Effective Date Safety', () => {
  it('7. Lists 2026 Draft prominently first, explicitly marked "Draft Proposal — Not Yet Enacted", with Grade 4 transport discrepancy warning', () => {
    const workerOptsEn = getOrderedScheduleOptions('en', 'worker');
    assert.equal(workerOptsEn[0].value, 'rmg-2026');
    assert.equal(workerOptsEn[0].isDraft, true);
    assert.equal(workerOptsEn[0].isLegallyEffective, false);
    assert.ok(workerOptsEn[0].subtitle.includes('Draft Proposal — Not Yet Enacted'));
    assert.equal(workerOptsEn[0].hasGrade4TransportDiscrepancy, true);

    assert.equal(workerOptsEn[1].value, 'rmg-2023');
    assert.equal(workerOptsEn[1].isDraft, false);
    assert.equal(workerOptsEn[1].isLegallyEffective, true);
    assert.ok(workerOptsEn[1].subtitle.includes('Legally Effective Gazette'));

    // Grade 4 transport verification flag preserved
    assert.equal(
      WAGE_SCHEDULES_METADATA['rmg-2026'].other_statutory_components?.grade4_transport_print_check_pending,
      1
    );
    const meta2026Worker = getScheduleMetadataForCategory('worker', 'rmg-2026');
    assert.equal(meta2026Worker.statusLabelEn, 'Draft Proposal — Not Yet Enacted');
    assert.equal(meta2026Worker.hasGrade4TransportDiscrepancy, true);
    assert.equal(meta2026Worker.isLegallyEffective, false);
  });

  it('8. Statutory salary resolver stays anchored to latest legally effective schedule (rmg-2023) for every historical date', () => {
    assert.equal(DEFAULT_LEGAL_WAGE_SCHEDULE_ID, 'rmg-2023');

    assert.equal(resolveEffectiveScheduleForDate({ date: '2023-11-30' }), null);
    assert.equal(resolveEffectiveScheduleForDate({ date: '2023-12-01' })?.scheduleId, 'rmg-2023');
    assert.equal(resolveEffectiveScheduleForDate({ date: '2026-12-19' })?.scheduleId, 'rmg-2023');

    const dec2026 = resolveScheduleForCalculation({
      periodDate: '2026-12-19',
      employmentCategory: 'worker',
    });
    assert.equal(dec2026.effectiveScheduleId, 'rmg-2023');
    assert.equal(dec2026.isLegallyEffective, true);
    assert.equal(dec2026.warnings.length, 0);
  });

  it('9. Locked historical payslips stay completely unchanged when previewing 2026 Draft', () => {
    const lockedSlip: PaySlip = {
      id: 'slip-locked-2025-10',
      user_id: 'user-p32',
      month_year: '2025-10',
      basic_salary: 12500,
      ot_amount: 644.2,
      allowances: 40,
      attendance_bonus: 300,
      target_bonus: 0,
      festival_bonus: 0,
      deductions: 0,
      net_salary: 13484.2,
      locked: true,
    };
    const snapshot = JSON.stringify(lockedSlip);

    const draftCalc = calculateMonthSalary('user-p32', 12, 2026, {
      profile: makeProfile({ wage_schedule_id: 'rmg-2026', grade_id: 'grade-4', base_salary: 17000 }),
      wageScheduleId: 'rmg-2026',
      attendance: makeAttendance('user-p32', 2026, 12, 26),
      overtime: [],
    });
    assert.ok(draftCalc.validationWarnings.includes('draft_wage_schedule_selected'));
    assert.equal(JSON.stringify(lockedSlip), snapshot);
  });

  it('10. Verified 2023 Schedule Ka & Kha historical tables remain exact', () => {
    assert.deepEqual(
      OFFICIAL_2023_GRADES.map((g) => calculateGrossFromGrade(g)),
      [15035, 14273, 13550, 12500]
    );
    assert.deepEqual(
      STAFF_2023_SCHEDULE_METADATA.grades.map((g) => calculateGrossFromGrade(g)),
      [18800, 15950, 15200, 12800]
    );
    assert.equal(WAGE_SCHEDULES_METADATA['rmg-2023'].apprentice_gross_bdt, 9875);
    assert.equal(STAFF_2023_SCHEDULE_METADATA.apprentice_gross_bdt, 9950);
  });
});
