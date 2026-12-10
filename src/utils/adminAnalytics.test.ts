import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_COMPANIES } from '../data/rmgReference';
import type { AdPlacement, ManagedUserRecord, OvertimeRecord } from '../types/rmg';
import {
  buildMonthlyOtBarSeries,
  buildSignupTrend7Days,
  computeAdminKpis,
  filterAndPaginateUsers,
  normalizeAdPlacement,
} from './adminAnalytics';

const SAMPLE_USERS: ManagedUserRecord[] = [
  {
    id: 'worker-local-01',
    email: 'rahima.worker@shromikmate.bd',
    role: 'worker',
    is_banned: false,
    created_at: '2026-12-09',
    full_name: 'Rahima Akter',
    company_id: 'comp-1',
    branch: 'Gazipur Unit-1',
    grade_id: 'grade-4',
    join_date: '2024-02-01',
    monthly_ot_hours: 10,
  },
  {
    id: 'worker-02',
    email: 'sumon@factory.bd',
    role: 'worker',
    is_banned: false,
    created_at: '2026-12-09',
    full_name: 'Sumon Mia',
    company_id: 'comp-2',
    branch: 'Chattogram CEPZ',
    grade_id: 'grade-3',
    join_date: '2024-05-12',
    monthly_ot_hours: 24,
  },
  {
    id: 'worker-03',
    email: 'taslima@factory.bd',
    role: 'worker',
    is_banned: true,
    created_at: '2026-12-05',
    full_name: 'Taslima Begum',
    company_id: 'comp-1',
    branch: 'Ashulia Unit-2',
    grade_id: 'grade-4',
    join_date: '2024-08-01',
    monthly_ot_hours: 14,
  },
];

test('normalizeAdPlacement maps legacy dashboard_bottom and new placements accurately', () => {
  assert.equal(normalizeAdPlacement('dashboard_bottom'), 'dashboard');
  assert.equal(normalizeAdPlacement('Dashboard'), 'dashboard');
  assert.equal(normalizeAdPlacement('history'), 'history');
  assert.equal(normalizeAdPlacement('payslip'), 'payslip');
  assert.equal(normalizeAdPlacement('Pay Slip'), 'payslip');
});

test('buildSignupTrend7Days aggregates daily signups over the trailing 7 days', () => {
  const series = buildSignupTrend7Days(SAMPLE_USERS, '2026-12-09');
  assert.equal(series.length, 7);
  assert.equal(series[6].date, '2026-12-09');
  assert.equal(series[6].signups, 2);
  assert.equal(series[2].date, '2026-12-05');
  assert.equal(series[2].signups, 1);
});

test('filterAndPaginateUsers filters by name/email and paginates accurately', () => {
  const res1 = filterAndPaginateUsers(SAMPLE_USERS, '', 1, 2);
  assert.equal(res1.filteredCount, 3);
  assert.equal(res1.totalPages, 2);
  assert.equal(res1.items.length, 2);

  const res2 = filterAndPaginateUsers(SAMPLE_USERS, 'taslima', 1, 2);
  assert.equal(res2.filteredCount, 1);
  assert.equal(res2.items[0].email, 'taslima@factory.bd');
});

test('computeAdminKpis and buildMonthlyOtBarSeries reflect active ads, OT totals, and companies', () => {
  const overtime: OvertimeRecord[] = [
    {
      id: 'ot-1',
      user_id: 'worker-local-01',
      date: '2026-12-02',
      hours: 7.5,
      snack_bill: true,
      night_bill: false,
      calculated_amount: 523,
    },
  ];
  const ads: AdPlacement[] = [
    { id: 'ad-1', image_url: '', target_url: '/info', placement: 'dashboard', is_active: true },
    { id: 'ad-2', image_url: '', target_url: '/info', placement: 'history', is_active: false },
  ];

  const kpis = computeAdminKpis({
    users: SAMPLE_USERS,
    companies: INITIAL_COMPANIES,
    overtime,
    ads,
    monthYear: '2026-12',
  });

  assert.equal(kpis.totalUsers, 3);
  assert.equal(kpis.activeCompanies, 3);
  assert.equal(kpis.totalActiveAds, 1);
  // worker-local-01 uses live 7.5 + sumon 24 + taslima 14 = 45.5
  assert.equal(kpis.totalOtHoursAppWide, 45.5);

  const barSeries = buildMonthlyOtBarSeries({
    overtime,
    managedUsers: SAMPLE_USERS,
    companies: INITIAL_COMPANIES,
    monthYear: '2026-12',
  });
  assert.equal(barSeries.length, 3);
  assert.equal(barSeries[0].hours, 7.5); // taslima is banned so excluded from active bar sum
  assert.equal(barSeries[1].hours, 24);
});
