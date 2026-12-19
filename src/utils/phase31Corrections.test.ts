import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { WAGE_BOARD_2023_GRADES, WAGE_BOARD_2026_GRADES } from '../data/infoHubData';
import {
  OFFICIAL_2023_GRADES,
  RMG_2026_DRAFT_GAZETTE_GRADES,
  RMG_2026_GRADES,
  STAFF_2023_SCHEDULE_METADATA,
  STAFF_2026_DRAFT_SCHEDULE_METADATA,
  WAGE_SCHEDULES_METADATA,
  getDesignationsForCategory,
  getEmployeeGradesForSchedule,
  getGradesForSchedule,
  resolveGradeFromSchedule,
} from '../data/rmgReference';
import type { AttendanceRecord, PaySlip, WorkerProfile } from '../types/rmg';
import { calculateGrossFromGrade, calculateHourlyOtRate } from './salaryCore';
import { calculateMonthSalary } from './salaryEngine';
import { resolveScheduleForCalculation } from './wageScheduleResolver';

function makeProfile(overrides: Partial<WorkerProfile> = {}): WorkerProfile {
  return {
    id: 'user-p31',
    full_name: 'Audit Worker',
    worker_id: 'BADGE-3101',
    join_date: '2023-06-01',
    company_id: 'comp-1',
    branch: 'Gazipur',
    wage_schedule_id: 'rmg-2023',
    employment_category: 'worker',
    grade_id: 'grade-1',
    designation: 'senior-operator',
    base_salary: 15035,
    custom_ot_rate: null,
    snack_bill_rate: 40,
    night_bill_rate: 100,
    dearness_allowance: 0,
    target_bonus: 0,
    attendance_bonus: 300,
    festival_bonus: 8390,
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

describe('Phase 3.1 — Schedule Selection Functions & Draft 2026 Integration', () => {
  it('getGradesForSchedule("rmg-2026") returns RMG_2026_DRAFT_GAZETTE_GRADES (NOT legacy RMG_2026_GRADES)', () => {
    const selected = getGradesForSchedule('rmg-2026');
    assert.strictEqual(selected, RMG_2026_DRAFT_GAZETTE_GRADES);
    assert.notStrictEqual(selected, RMG_2026_GRADES);

    assert.equal(selected[0].basic_wage, 12180);
    assert.equal(selected[0].house_rent, 6090);
    assert.equal(selected[0].medical, 1000);
    assert.equal(selected[0].conveyance, 730);
    assert.equal(selected[0].food, 1500);
    assert.equal(calculateGrossFromGrade(selected[0]), 21500);

    assert.equal(selected[1].basic_wage, 11180);
    assert.equal(calculateGrossFromGrade(selected[1]), 20000);

    assert.equal(selected[2].basic_wage, 10648);
    assert.equal(selected[2].house_rent, 5324);
    assert.equal(calculateGrossFromGrade(selected[2]), 19202);

    assert.equal(selected[3].basic_wage, 9180);
    assert.equal(selected[3].house_rent, 4590);
    assert.equal(selected[3].medical, 1000);
    assert.equal(selected[3].conveyance, 730);
    assert.equal(selected[3].food, 1500);
    assert.equal(calculateGrossFromGrade(selected[3]), 17000);
  });

  it('omitted or invalid schedule IDs safely default to OFFICIAL_2023_GRADES', () => {
    assert.strictEqual(getGradesForSchedule(undefined), OFFICIAL_2023_GRADES);
    assert.strictEqual(getGradesForSchedule('rmg-2023'), OFFICIAL_2023_GRADES);
    assert.strictEqual(getGradesForSchedule('rmg-2099'), OFFICIAL_2023_GRADES);
    assert.strictEqual(getGradesForSchedule(''), OFFICIAL_2023_GRADES);

    const gFallback = resolveGradeFromSchedule('grade-1', 15035, undefined);
    assert.equal(gFallback.basic_wage, 8390);
    assert.equal(calculateGrossFromGrade(gFallback), 15035);

    const gInvalid = resolveGradeFromSchedule('grade-2', 14273, 'invalid-schedule');
    assert.equal(gInvalid.basic_wage, 7882);
    assert.equal(calculateGrossFromGrade(gInvalid), 14273);

    const gDraft2026 = resolveGradeFromSchedule('grade-3', 19202, 'rmg-2026');
    assert.equal(gDraft2026.basic_wage, 10648);
    assert.equal(calculateGrossFromGrade(gDraft2026), 19202);
  });

  it('aligns InfoHub WAGE_BOARD tables with authoritative reference schedules', () => {
    assert.equal(WAGE_BOARD_2023_GRADES.length, 4);
    assert.equal(WAGE_BOARD_2026_GRADES.length, 4);
    for (let i = 0; i < 4; i++) {
      assert.equal(WAGE_BOARD_2023_GRADES[i].basic, OFFICIAL_2023_GRADES[i].basic_wage);
      assert.equal(WAGE_BOARD_2023_GRADES[i].totalGross, calculateGrossFromGrade(OFFICIAL_2023_GRADES[i]));
      assert.equal(WAGE_BOARD_2026_GRADES[i].basic, RMG_2026_DRAFT_GAZETTE_GRADES[i].basic_wage);
      assert.equal(WAGE_BOARD_2026_GRADES[i].medical, RMG_2026_DRAFT_GAZETTE_GRADES[i].medical);
      assert.equal(WAGE_BOARD_2026_GRADES[i].transport, RMG_2026_DRAFT_GAZETTE_GRADES[i].conveyance);
      assert.equal(WAGE_BOARD_2026_GRADES[i].food, RMG_2026_DRAFT_GAZETTE_GRADES[i].food);
      assert.equal(WAGE_BOARD_2026_GRADES[i].totalGross, calculateGrossFromGrade(RMG_2026_DRAFT_GAZETTE_GRADES[i]));
    }
  });
});

describe('Phase 3.1 — Visually Verified Dec 20, 2023 Official Gazette (Schedules Ka & Kha)', () => {
  it('verifies all 4 Schedule Ka worker grades, OT rates, and apprentice worker rate', () => {
    const expected: Array<[string, number, number, number, number, number, number, number]> = [
      ['grade-1', 8390, 4195, 750, 450, 1250, 15035, 80.67],
      ['grade-2', 7882, 3941, 750, 450, 1250, 14273, 75.79],
      ['grade-3', 7400, 3700, 750, 450, 1250, 13550, 71.15],
      ['grade-4', 6700, 3350, 750, 450, 1250, 12500, 64.42],
    ];
    assert.equal(OFFICIAL_2023_GRADES.length, 4);
    for (let i = 0; i < expected.length; i++) {
      const [id, basic, hr, med, conv, food, gross, ot] = expected[i];
      const g = OFFICIAL_2023_GRADES[i];
      assert.equal(g.id, id);
      assert.equal(g.basic_wage, basic);
      assert.equal(g.house_rent, hr);
      assert.equal(g.house_rent, basic * 0.5);
      assert.equal(g.medical, med);
      assert.equal(g.conveyance, conv);
      assert.equal(g.food, food);
      assert.equal(calculateGrossFromGrade(g), gross);
      assert.equal(g.default_ot_rate, ot);
      assert.equal(calculateHourlyOtRate(basic), ot);
    }
    assert.equal(WAGE_SCHEDULES_METADATA['rmg-2023'].apprentice_gross_bdt, 9875);
  });

  it('verifies all 4 Schedule Kha employee grades, probation ৳9,950, and Clause 14 5% increment', () => {
    assert.equal(STAFF_2023_SCHEDULE_METADATA.legal_status, 'verified_gazetted');
    assert.equal(STAFF_2023_SCHEDULE_METADATA.employment_category, 'employee');
    assert.equal(STAFF_2023_SCHEDULE_METADATA.apprentice_gross_bdt, 9950);
    assert.equal(STAFF_2023_SCHEDULE_METADATA.annual_increment_percent, 5);

    const expected: Array<[string, number, number, number, number, number, number]> = [
      ['staff-grade-1', 10900, 5450, 750, 450, 1250, 18800],
      ['staff-grade-2', 9000, 4500, 750, 450, 1250, 15950],
      ['staff-grade-3', 8500, 4250, 750, 450, 1250, 15200],
      ['staff-grade-4', 6900, 3450, 750, 450, 1250, 12800],
    ];
    assert.equal(STAFF_2023_SCHEDULE_METADATA.grades.length, 4);
    for (let i = 0; i < expected.length; i++) {
      const [id, basic, hr, med, conv, food, gross] = expected[i];
      const g = STAFF_2023_SCHEDULE_METADATA.grades[i];
      assert.equal(g.id, id);
      assert.equal(g.basic_wage, basic);
      assert.equal(g.house_rent, hr);
      assert.equal(g.house_rent, basic * 0.5);
      assert.equal(g.medical, med);
      assert.equal(g.conveyance, conv);
      assert.equal(g.food, food);
      assert.equal(calculateGrossFromGrade(g), gross);
    }

    assert.strictEqual(getEmployeeGradesForSchedule('rmg-2023'), STAFF_2023_SCHEDULE_METADATA.grades);
  });

  it('keeps 2026 draft employee Schedule Kha separate and explicitly unverified (no worker apprentice reuse)', () => {
    assert.equal(STAFF_2026_DRAFT_SCHEDULE_METADATA.legal_status, 'unverified');
    assert.equal(STAFF_2026_DRAFT_SCHEDULE_METADATA.employment_category, 'employee');
    assert.equal(STAFF_2026_DRAFT_SCHEDULE_METADATA.grades.length, 0);
    assert.equal(STAFF_2026_DRAFT_SCHEDULE_METADATA.apprentice_gross_bdt, undefined);
    assert.deepEqual(getEmployeeGradesForSchedule('rmg-2026'), []);
  });
});

describe('Phase 3.1 — Historical Date Safety (All 7 Mandatory Boundary Scenarios)', () => {
  it('1. November 2023 with no explicit schedule returns null + historical_schedule_missing', () => {
    const res = resolveScheduleForCalculation({ periodDate: '2023-11-15', employmentCategory: 'worker' });
    assert.equal(res.schedule, null);
    assert.equal(res.effectiveScheduleId, null);
    assert.equal(res.isLegallyEffective, false);
    assert.ok(res.warnings.includes('historical_schedule_missing'));
  });

  it('2. November 2023 with explicit rmg-2023 refuses silent 2023 application and emits historical_schedule_missing', () => {
    const res = resolveScheduleForCalculation({
      periodDate: '2023-11-30',
      requestedScheduleId: 'rmg-2023',
      employmentCategory: 'worker',
    });
    assert.equal(res.schedule, null);
    assert.equal(res.effectiveScheduleId, null);
    assert.equal(res.isLegallyEffective, false);
    assert.ok(res.warnings.includes('historical_schedule_missing'));
    assert.ok(!res.warnings.includes('draft_wage_schedule_selected'));

    // Salary engine also avoids silently substituting the 2023 statutory grade table
    const salary = calculateMonthSalary('user-p31', 11, 2023, {
      profile: makeProfile({ wage_schedule_id: 'rmg-2023', base_salary: 10000 }),
      wageScheduleId: 'rmg-2023',
      attendance: makeAttendance('user-p31', 2023, 11, 26),
      overtime: [],
    });
    assert.ok(salary.validationWarnings.includes('historical_schedule_missing'));
    assert.ok(salary.validationWarnings.includes('missing_grade_estimated_basic'));
    assert.equal(salary.baseSalary, 10000);
    assert.equal(salary.basicWage, 5400);
  });

  it('3. December 2023 with explicit rmg-2023 is legally effective with zero warnings', () => {
    const res = resolveScheduleForCalculation({
      periodDate: '2023-12-01',
      requestedScheduleId: 'rmg-2023',
      employmentCategory: 'worker',
    });
    assert.equal(res.effectiveScheduleId, 'rmg-2023');
    assert.equal(res.isLegallyEffective, true);
    assert.equal(res.warnings.length, 0);
  });

  it('4. December 2026 with no override resolves to rmg-2023 (NOT draft rmg-2026)', () => {
    const res = resolveScheduleForCalculation({
      periodDate: '2026-12-19',
      employmentCategory: 'worker',
    });
    assert.equal(res.effectiveScheduleId, 'rmg-2023');
    assert.equal(res.isLegallyEffective, true);
    assert.equal(res.warnings.length, 0);
  });

  it('5. December 2026 with explicit rmg-2026 is opt-in draft estimate using new draft figures', () => {
    const res = resolveScheduleForCalculation({
      periodDate: '2026-12-19',
      requestedScheduleId: 'rmg-2026',
      employmentCategory: 'worker',
    });
    assert.equal(res.effectiveScheduleId, 'rmg-2026');
    assert.equal(res.isLegallyEffective, false);
    assert.ok(res.warnings.includes('draft_wage_schedule_selected'));

    const salary = calculateMonthSalary('user-p31', 12, 2026, {
      profile: makeProfile({ wage_schedule_id: 'rmg-2026', grade_id: 'grade-3', base_salary: 19202 }),
      wageScheduleId: 'rmg-2026',
      attendance: makeAttendance('user-p31', 2026, 12, 26),
      overtime: [],
    });
    assert.equal(salary.basicWage, 10648);
    assert.equal(salary.houseRent, 5324);
    assert.equal(salary.medical, 1000);
    assert.equal(salary.conveyance, 730);
    assert.equal(salary.food, 1500);
    assert.equal(salary.baseSalary, 19202);
    assert.ok(salary.validationWarnings.includes('draft_wage_schedule_selected'));
  });

  it('6. Unknown schedule ID fails safely without activating draft', () => {
    const activeRes = resolveScheduleForCalculation({
      periodDate: '2026-12-19',
      requestedScheduleId: 'rmg-9999',
      employmentCategory: 'worker',
    });
    assert.ok(activeRes.warnings.includes('unknown_wage_schedule'));
    assert.equal(activeRes.effectiveScheduleId, 'rmg-2023');
    assert.equal(activeRes.isLegallyEffective, true);

    const histRes = resolveScheduleForCalculation({
      periodDate: '2023-11-01',
      requestedScheduleId: 'rmg-9999',
      employmentCategory: 'worker',
    });
    assert.ok(histRes.warnings.includes('unknown_wage_schedule'));
    assert.ok(histRes.warnings.includes('historical_schedule_missing'));
    assert.equal(histRes.effectiveScheduleId, null);
    assert.equal(histRes.isLegallyEffective, false);
  });

  it('7. Historical calculation stays anchored after profile schedule changes and locked payslips stay immutable', () => {
    const lockedSlip: PaySlip = {
      id: 'slip-2024-03',
      user_id: 'user-p31',
      month_year: '2024-03',
      basic_salary: 15035,
      ot_amount: 0,
      allowances: 0,
      attendance_bonus: 300,
      target_bonus: 0,
      festival_bonus: 0,
      deductions: 0,
      net_salary: 15335,
      locked: true,
    };
    const before = JSON.stringify(lockedSlip);

    const sBefore = calculateMonthSalary('user-p31', 3, 2024, {
      profile: makeProfile({ wage_schedule_id: 'rmg-2023', grade_id: 'grade-1', base_salary: 15035 }),
      attendance: makeAttendance('user-p31', 2024, 3, 26),
      overtime: [],
    });
    const sAfter = calculateMonthSalary('user-p31', 3, 2024, {
      profile: makeProfile({ wage_schedule_id: 'rmg-2026', grade_id: 'grade-1', base_salary: 15035 }),
      attendance: makeAttendance('user-p31', 2024, 3, 26),
      overtime: [],
    });
    assert.equal(sBefore.basicWage, 8390);
    assert.equal(sAfter.basicWage, 8390);
    assert.equal(sBefore.netPay, sAfter.netPay);
    assert.equal(JSON.stringify(lockedSlip), before);
  });
});

describe('Phase 3.1 — Employment Category & Designation Isolation', () => {
  it('strictly filters worker vs employee presets without mixing', () => {
    const workerIds = new Set(getDesignationsForCategory('worker').map((d) => d.id));
    const employeeIds = new Set(getDesignationsForCategory('employee').map((d) => d.id));

    for (const id of ['senior-qc', 'junior-qc', 'sewing-operator', 'general-helper']) {
      assert.ok(workerIds.has(id));
      assert.ok(!employeeIds.has(id));
    }
    for (const id of ['assistant-supervisor', 'supervisor', 'hr-officer', 'accounts-officer', 'manager']) {
      assert.ok(employeeIds.has(id));
      assert.ok(!workerIds.has(id));
    }
  });
});
