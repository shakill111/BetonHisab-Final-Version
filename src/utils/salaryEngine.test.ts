import test from 'node:test';
import assert from 'node:assert/strict';
import { OFFICIAL_2023_GRADES } from '../data/rmgReference.ts';
import type { AttendanceRecord, OvertimeRecord, WorkerProfile } from '../types/rmg.ts';
import { calculateMonthSalary } from './salaryEngine.ts';

const grade4 = OFFICIAL_2023_GRADES[3];

const sampleProfile: WorkerProfile = {
  id: 'worker-1',
  full_name: 'Rahima Akter',
  company_id: 'comp-1',
  branch: 'Gazipur Unit-1',
  worker_id: 'DKL-2024-4082',
  join_date: '2024-02-01',
  grade_id: grade4.id,
  base_salary: 12500,
  custom_ot_rate: null,
  attendance_bonus: 300,
  target_bonus: 250,
  festival_bonus: 6700,
};

function makeAttendanceDays(userId: string, monthYear: string, count: number): AttendanceRecord[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `att-${idx + 1}`,
    user_id: userId,
    date: `${monthYear}-${String(idx + 1).padStart(2, '0')}`,
    status: 'present' as const,
    note: '',
    is_holiday_adjustment: false,
  }));
}

test('calculateMonthSalary grants 300 Tk attendance bonus only when absent_days == 0 and present_days >= 26', () => {
  const fullMonth = makeAttendanceDays('worker-1', '2026-11', 26);
  const resFull = calculateMonthSalary('worker-1', 11, 2026, {
    profile: sampleProfile,
    grade: grade4,
    attendance: fullMonth,
    overtime: [],
  });
  assert.equal(resFull.presentDays, 26);
  assert.equal(resFull.absentDays, 0);
  assert.equal(resFull.attendanceBonusEligible, true);
  assert.equal(resFull.attendanceBonus, 300);
  assert.equal(resFull.netPay, 12800);

  // 25 present days -> not eligible
  const shortMonth = makeAttendanceDays('worker-1', '2026-11', 25);
  const resShort = calculateMonthSalary('worker-1', 11, 2026, {
    profile: sampleProfile,
    grade: grade4,
    attendance: shortMonth,
    overtime: [],
  });
  assert.equal(resShort.attendanceBonusEligible, false);
  assert.equal(resShort.attendanceBonus, 0);
  assert.equal(resShort.netPay, 12500);

  // 26 present days + 1 absent day -> not eligible
  const withAbsence: AttendanceRecord[] = [
    ...makeAttendanceDays('worker-1', '2026-11', 26),
    {
      id: 'att-abs',
      user_id: 'worker-1',
      date: '2026-11-28',
      status: 'absent',
      note: 'Sick',
      is_holiday_adjustment: false,
    },
  ];
  const resAbsent = calculateMonthSalary('worker-1', 11, 2026, {
    profile: sampleProfile,
    grade: grade4,
    attendance: withAbsence,
    overtime: [],
  });
  assert.equal(resAbsent.attendanceBonusEligible, false);
  assert.equal(resAbsent.attendanceBonus, 0);
});

test('calculateMonthSalary sums OT, 40 Tk snack, 100 Tk night bills, target bonus, and deductions accurately', () => {
  const fullMonth = makeAttendanceDays('worker-1', '2026-11', 26);
  const overtime: OvertimeRecord[] = [
    // Case A: calculated_amount includes snack bill (128.84 + 40 = 168.84)
    {
      id: 'ot-1',
      user_id: 'worker-1',
      date: '2026-11-01',
      hours: 2,
      snack_bill: true,
      night_bill: false,
      calculated_amount: 168.84,
    },
    // Case B: calculated_amount stores pure OT only (8 * 64.42 = 515.36), plus snack 40 + night 100
    {
      id: 'ot-2',
      user_id: 'worker-1',
      date: '2026-11-02',
      hours: 8,
      snack_bill: true,
      night_bill: true,
      calculated_amount: 515.36,
    },
    // Different user record should be ignored
    {
      id: 'ot-other',
      user_id: 'worker-99',
      date: '2026-11-03',
      hours: 4,
      snack_bill: true,
      night_bill: false,
      calculated_amount: 297.68,
    },
  ];

  const res = calculateMonthSalary('worker-1', 11, 2026, {
    profile: sampleProfile,
    grade: grade4,
    attendance: fullMonth,
    overtime,
    manualTargetBonus: 500,
    advanceDeduction: 1000,
    otherDeduction: 200,
  });

  // Pure OT = 128.84 + 515.36 = 644.20
  assert.equal(res.otHours, 10);
  assert.equal(res.otAmount, 644.2);
  // Allowances = 2 * 40 + 1 * 100 = 180
  assert.equal(res.snackAllowance, 80);
  assert.equal(res.nightAllowance, 100);
  assert.equal(res.allowances, 180);
  // Deductions = 1000 + 200 = 1200
  assert.equal(res.deductions, 1200);
  // Net = 12500 + 644.20 + 180 + 300 + 500 - 1200 = 12924.20
  assert.equal(res.netPay, 12924.2);
});
