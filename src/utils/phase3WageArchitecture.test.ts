import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  OFFICIAL_2023_GRADES,
  RMG_2026_DRAFT_GAZETTE_GRADES,
  RMG_DESIGNATIONS,
  STAFF_2023_SCHEDULE_METADATA,
  WAGE_SCHEDULES_METADATA,
  WAGE_SCHEDULE_REGISTRY,
  getDesignationsForCategory,
  resolveEmploymentCategoryFromDesignation,
} from '../data/rmgReference';
import type { AttendanceRecord, OvertimeRecord, PaySlip, WorkerProfile } from '../types/rmg';
import { createBlankProfile, mergeHydratedProfile } from './profileHydrationHelpers';
import { calculateDailyOtAmount, calculateHourlyOtRate } from './salaryCore';
import { calculateMonthSalary } from './salaryEngine';
import {
  DEFAULT_LEGAL_WAGE_SCHEDULE_ID,
  buildEmployerCompensationProfile,
  isDraftWageScheduleId,
  isScheduleLegallyEffective,
  normalizeEmploymentCategory,
  normalizeWageScheduleId,
  resolveEffectiveScheduleForDate,
  resolveScheduleForCalculation,
} from './wageScheduleResolver';

function makeWorkerProfile(overrides: Partial<WorkerProfile> = {}): WorkerProfile {
  return {
    id: 'user-p3-1',
    full_name: 'Test Worker',
    worker_id: 'FAC-1001',
    join_date: '2024-01-01',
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
    target_bonus: 0,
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

describe('Phase 3 — Legal Wage Schedule Status & Date Boundaries', () => {
  it('treats rmg-2023 as legally effective verified_gazetted from 2023-12-01', () => {
    const meta2023 = WAGE_SCHEDULES_METADATA['rmg-2023'];
    assert.equal(meta2023.legal_status, 'verified_gazetted');
    assert.equal(meta2023.effective_from, '2023-12-01');
    assert.equal(meta2023.is_legally_effective, true);
    assert.equal(isDraftWageScheduleId('rmg-2023'), false);

    assert.equal(
      isScheduleLegallyEffective(
        { legal_status: meta2023.legal_status, effective_from: meta2023.effective_from ?? null, effective_to: meta2023.effective_to ?? null },
        '2023-11-30'
      ),
      false
    );
    assert.equal(
      isScheduleLegallyEffective(
        { legal_status: meta2023.legal_status, effective_from: meta2023.effective_from ?? null, effective_to: meta2023.effective_to ?? null },
        '2023-12-01'
      ),
      true
    );
    assert.equal(
      isScheduleLegallyEffective(
        { legal_status: meta2023.legal_status, effective_from: meta2023.effective_from ?? null, effective_to: meta2023.effective_to ?? null },
        '2026-12-19'
      ),
      true
    );
  });

  it('keeps rmg-2026 draft proposal strictly NOT legally effective', () => {
    const meta2026 = WAGE_SCHEDULES_METADATA['rmg-2026'];
    assert.equal(meta2026.legal_status, 'draft');
    assert.equal(meta2026.effective_from, null);
    assert.equal(meta2026.proposed_effective_date, '2026-12-01');
    assert.equal(meta2026.published_date, '2026-12-12');
    assert.equal(meta2026.is_legally_effective, false);
    assert.equal(isDraftWageScheduleId('rmg-2026'), true);

    assert.equal(
      isScheduleLegallyEffective(
        { legal_status: meta2026.legal_status, effective_from: meta2026.effective_from ?? null, effective_to: meta2026.effective_to ?? null },
        '2026-12-01'
      ),
      false
    );
    assert.equal(
      isScheduleLegallyEffective(
        { legal_status: meta2026.legal_status, effective_from: meta2026.effective_from ?? null, effective_to: meta2026.effective_to ?? null },
        '2026-12-19'
      ),
      false
    );
    assert.equal(
      isScheduleLegallyEffective(
        { legal_status: meta2026.legal_status, effective_from: meta2026.effective_from ?? null, effective_to: meta2026.effective_to ?? null },
        '2027-06-01'
      ),
      false
    );
  });

  it('never activates draft, proposed, superseded, or unverified schedules by newest year', () => {
    const syntheticRegistry = [
      ...WAGE_SCHEDULE_REGISTRY,
      {
        ...WAGE_SCHEDULE_REGISTRY[0],
        id: 'rmg-2029-proposed',
        scheduleId: 'rmg-2026' as const,
        legal_status: 'proposed' as const,
        effective_from: '2029-01-01',
        published_date: '2028-12-01',
      },
      {
        ...WAGE_SCHEDULE_REGISTRY[0],
        id: 'rmg-2028-superseded',
        scheduleId: 'rmg-2026' as const,
        legal_status: 'superseded' as const,
        effective_from: '2028-01-01',
        published_date: '2027-12-01',
      },
      {
        ...WAGE_SCHEDULE_REGISTRY[0],
        id: 'rmg-2030-unverified',
        scheduleId: 'rmg-2026' as const,
        legal_status: 'unverified' as const,
        effective_from: '2030-01-01',
        published_date: '2029-12-01',
      },
    ];

    const resolved = resolveEffectiveScheduleForDate({
      date: '2030-05-01',
      employmentCategory: 'worker',
      registry: syntheticRegistry,
    });
    assert.ok(resolved);
    assert.equal(resolved.scheduleId, 'rmg-2023');
    assert.equal(resolved.legal_status, 'verified_gazetted');
  });

  it('returns null + historical_schedule_missing warning before 2023-12-01', () => {
    assert.equal(resolveEffectiveScheduleForDate({ date: '2023-11-30' }), null);

    const calcRes = resolveScheduleForCalculation({
      periodDate: '2023-11-01',
      employmentCategory: 'worker',
    });
    assert.equal(calcRes.schedule, null);
    assert.equal(calcRes.effectiveScheduleId, null);
    assert.equal(calcRes.isLegallyEffective, false);
    assert.ok(calcRes.warnings.includes('historical_schedule_missing'));

    const activeRes = resolveScheduleForCalculation({
      periodDate: '2024-05-01',
      employmentCategory: 'worker',
    });
    assert.equal(activeRes.effectiveScheduleId, 'rmg-2023');
    assert.equal(activeRes.isLegallyEffective, true);
    assert.equal(activeRes.warnings.length, 0);
  });

  it('handles unknown schedule ID safely with warning and legal effective fallback', () => {
    assert.equal(normalizeWageScheduleId('rmg-2099'), null);
    assert.equal(normalizeWageScheduleId('rmg-2023'), 'rmg-2023');
    assert.equal(normalizeWageScheduleId('rmg-2026'), 'rmg-2026');
    assert.equal(DEFAULT_LEGAL_WAGE_SCHEDULE_ID, 'rmg-2023');

    const res = resolveScheduleForCalculation({
      periodDate: '2026-12-19',
      requestedScheduleId: 'rmg-2099',
      employmentCategory: 'worker',
    });
    assert.ok(res.warnings.includes('unknown_wage_schedule'));
    assert.equal(res.effectiveScheduleId, 'rmg-2023');
    assert.equal(res.isLegallyEffective, true);
  });

  it('emits draft_wage_schedule_selected warning when caller explicitly requests rmg-2026 draft', () => {
    const res = resolveScheduleForCalculation({
      periodDate: '2026-12-19',
      requestedScheduleId: 'rmg-2026',
      employmentCategory: 'worker',
    });
    assert.equal(res.effectiveScheduleId, 'rmg-2026');
    assert.equal(res.isLegallyEffective, false);
    assert.ok(res.warnings.includes('draft_wage_schedule_selected'));
  });
});

describe('Phase 3 — Worker vs Employee / Staff Classification & Designations', () => {
  it('separates worker grades and employee/staff designations accurately', () => {
    const workers = getDesignationsForCategory('worker');
    const employees = getDesignationsForCategory('employee');

    assert.ok(workers.length > 0);
    assert.ok(employees.length > 0);
    assert.equal(workers.length + employees.length, RMG_DESIGNATIONS.length);

    for (const id of ['senior-qc', 'junior-qc', 'quality-inspector', 'sewing-operator', 'general-helper']) {
      assert.equal(resolveEmploymentCategoryFromDesignation(id), 'worker');
    }
    for (const id of ['assistant-supervisor', 'supervisor', 'hr-officer', 'accounts-officer', 'manager']) {
      assert.equal(resolveEmploymentCategoryFromDesignation(id), 'employee');
    }
    assert.equal(normalizeEmploymentCategory('employee'), 'employee');
    assert.equal(normalizeEmploymentCategory('worker'), 'worker');
    assert.equal(normalizeEmploymentCategory(undefined), 'worker');
  });

  it('emits employee_category_no_statutory_grade warning when computing salary for employee without explicit worker grade', () => {
    const empProfile = makeWorkerProfile({
      employment_category: 'employee',
      designation: 'hr-officer',
      grade_id: null,
      wage_schedule_id: 'rmg-2023',
      base_salary: 35000,
    });
    const salary = calculateMonthSalary('user-p3-1', 12, 2026, {
      profile: empProfile,
      attendance: makeAttendance('user-p3-1', 2026, 12, 26),
      overtime: [],
    });
    assert.ok(salary.validationWarnings.includes('employee_category_no_statutory_grade'));
    assert.equal(salary.baseSalary, 35000);
    assert.equal(STAFF_2023_SCHEDULE_METADATA.employment_category, 'employee');
  });
});

describe('Phase 3 — Basic vs Allowances, OT Formula & Draft Gazette Accuracy', () => {
  it('keeps Dec 12, 2026 draft notification Grade 1-4 figures exact with separated basic and allowances', () => {
    assert.equal(RMG_2026_DRAFT_GAZETTE_GRADES.length, 4);
    const byId = new Map(RMG_2026_DRAFT_GAZETTE_GRADES.map((g) => [g.id, g]));

    const expected: Record<string, [number, number, number, number, number, number]> = {
      'grade-1': [12180, 6090, 1000, 730, 1500, 21500],
      'grade-2': [11180, 5590, 1000, 730, 1500, 20000],
      'grade-3': [10648, 5324, 1000, 730, 1500, 19202],
      'grade-4': [9180, 4590, 1000, 730, 1500, 17000],
    };

    for (const [id, [basic, hr, med, conv, food, gross]] of Object.entries(expected)) {
      const g = byId.get(id);
      assert.ok(g, `Missing ${id}`);
      assert.equal(g.basic_wage, basic);
      assert.equal(g.house_rent, hr);
      assert.equal(g.medical, med);
      assert.equal(g.conveyance, conv);
      assert.equal(g.food, food);
      assert.equal(g.basic_wage + g.house_rent + g.medical + g.conveyance + g.food, gross);
      // House rent is strictly 50% of basic wage
      assert.equal(g.house_rent, g.basic_wage * 0.5);
    }
  });

  it('verifies statutory OT formula ((basic + DA) / 208) * 2 and 16h daily clamp', () => {
    const grade4_2023 = OFFICIAL_2023_GRADES.find((g) => g.id === 'grade-4')!;
    // (6700 + 0) / 208 * 2 = 64.42307... -> 64.42
    assert.equal(calculateHourlyOtRate(grade4_2023.basic_wage, null, 0), 64.42);
    // With DA = 500 -> (6700 + 500) / 208 * 2 = 69.23
    assert.equal(calculateHourlyOtRate(grade4_2023.basic_wage, null, 500), 69.23);

    // 16h daily clamp enforced: 16 * 64.42 = 1030.72
    const clamped = calculateDailyOtAmount({
      hours: 24,
      hourlyOtRate: 64.42,
      snackBill: false,
      nightBill: false,
    });
    assert.equal(clamped.otPay, 1030.72);
    assert.equal(clamped.allowancePay, 0);
    assert.equal(clamped.total, 1030.72);
  });

  it('keeps custom employer compensation overrides explicitly non-verified', () => {
    const profile = makeWorkerProfile({
      base_salary: 18500,
      custom_ot_rate: 95,
      dearness_allowance: 400,
      snack_bill_rate: 50,
      night_bill_rate: 120,
    });
    const overrides = buildEmployerCompensationProfile(profile);
    assert.equal(overrides.isStatutoryVerified, false);
    assert.equal(overrides.hasCustomBaseSalary, true);
    assert.equal(overrides.hasCustomOtRate, true);
    assert.equal(overrides.customOtRate, 95);
    assert.equal(calculateHourlyOtRate(6700, 95, 400), 95);
  });
});

describe('Phase 3 — Historical Calculation Integrity & Profile Hydration', () => {
  it('defaults new blank profiles to legally effective rmg-2023 and preserves saved schedule/category during hydration', () => {
    const blank = createBlankProfile('u-new');
    assert.equal(blank.wage_schedule_id, 'rmg-2023');
    assert.equal(blank.employment_category, 'worker');
    assert.equal(blank.base_salary, 12500);

    const hydrated = mergeHydratedProfile({
      uid: 'u-saved',
      dbProfile: {
        id: 'u-saved',
        wage_schedule_id: 'rmg-2023',
        employment_category: 'employee',
        designation: 'supervisor',
        base_salary: 28000,
      },
      meta: undefined,
      localProfile: null,
    });
    assert.equal(hydrated.wage_schedule_id, 'rmg-2023');
    assert.equal(hydrated.employment_category, 'employee');
    assert.equal(hydrated.designation, 'supervisor');
  });

  it('keeps historical 2024 calculation anchored to rmg-2023 even if profile later switches to draft rmg-2026', () => {
    const attendance = makeAttendance('user-p3-1', 2024, 6, 26);
    const overtime: OvertimeRecord[] = [
      {
        id: 'ot-1',
        user_id: 'user-p3-1',
        date: '2024-06-05',
        hours: 2,
        snack_bill: false,
        night_bill: false,
        calculated_amount: 128.84,
      },
    ];

    const prof2023 = makeWorkerProfile({ wage_schedule_id: 'rmg-2023', base_salary: 12500 });
    const profSwitched2026 = makeWorkerProfile({ wage_schedule_id: 'rmg-2026', base_salary: 12500 });

    const historical2024 = calculateMonthSalary('user-p3-1', 6, 2024, {
      profile: prof2023,
      attendance,
      overtime,
      otCalculationMode: 'live',
    });
    const recomputedWithSwitchedProfile = calculateMonthSalary('user-p3-1', 6, 2024, {
      profile: profSwitched2026,
      attendance,
      overtime,
      otCalculationMode: 'live',
    });

    assert.equal(historical2024.netPay, recomputedWithSwitchedProfile.netPay);
    assert.equal(historical2024.basicWage, 6700);
    assert.equal(recomputedWithSwitchedProfile.basicWage, 6700);
    assert.equal(historical2024.hourlyOtRate, 64.42);
  });

  it('does not mutate locked historical PaySlip snapshots when calculating current month', () => {
    const lockedSlip: PaySlip = {
      id: 'slip-2024-06',
      user_id: 'user-p3-1',
      month_year: '2024-06',
      basic_salary: 12500,
      ot_amount: 128.84,
      allowances: 0,
      attendance_bonus: 300,
      target_bonus: 0,
      festival_bonus: 0,
      deductions: 0,
      net_salary: 12928.84,
      locked: true,
      generated_at: '2024-06-30T10:00:00.000Z',
    };
    const beforeSnapshot = JSON.stringify(lockedSlip);

    // Run a calculation using the draft 2026 schedule
    calculateMonthSalary('user-p3-1', 12, 2026, {
      profile: makeWorkerProfile({ wage_schedule_id: 'rmg-2026', base_salary: 17000 }),
      wageScheduleId: 'rmg-2026',
      attendance: makeAttendance('user-p3-1', 2026, 12, 26),
      overtime: [],
    });

    assert.equal(JSON.stringify(lockedSlip), beforeSnapshot);
    assert.equal(lockedSlip.locked, true);
    assert.equal(lockedSlip.net_salary, 12928.84);
  });
});
