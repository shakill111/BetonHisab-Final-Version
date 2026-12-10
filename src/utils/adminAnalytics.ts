import type { AdPlacement, AdPlacementSlot, Company, ManagedUserRecord, OvertimeRecord } from '../types/rmg';
import { parseIsoDateParts } from './dateHelpers';

export function normalizeAdPlacement(raw: string): AdPlacementSlot {
  const clean = raw.trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (clean === 'history') return 'history';
  if (clean === 'payslip' || clean === 'salary') return 'payslip';
  return 'dashboard';
}

export function buildSignupTrend7Days(
  users: ManagedUserRecord[],
  todayIso: string
): Array<{ date: string; label: string; signups: number }> {
  const parts = parseIsoDateParts(todayIso);
  const anchorMs = parts
    ? Date.UTC(parts.year, parts.month - 1, parts.day)
    : Date.now();

  const buckets = new Map<string, number>();
  const days: Array<{ date: string; label: string }> = [];

  for (let offset = 6; offset >= 0; offset--) {
    const dt = new Date(anchorMs - offset * 86400000);
    const iso = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
      dt.getUTCDate()
    ).padStart(2, '0')}`;
    const shortMonth = dt.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
    const label = `${shortMonth} ${dt.getUTCDate()}`;
    buckets.set(iso, 0);
    days.push({ date: iso, label });
  }

  for (const user of users) {
    const dayKey = user.created_at.slice(0, 10);
    if (buckets.has(dayKey)) {
      buckets.set(dayKey, (buckets.get(dayKey) ?? 0) + 1);
    }
  }

  return days.map((d) => ({
    date: d.date,
    label: d.label,
    signups: buckets.get(d.date) ?? 0,
  }));
}

export function buildMonthlyOtBarSeries(params: {
  overtime: OvertimeRecord[];
  managedUsers: ManagedUserRecord[];
  companies: Company[];
  monthYear: string;
}): Array<{ label: string; hours: number }> {
  const { overtime, managedUsers, companies, monthYear } = params;
  const companyHours = new Map<string, number>();

  for (const c of companies) {
    companyHours.set(c.id, 0);
  }

  // Sum active local overtime for worker-local-01 + directory worker monthly hours
  const liveMonthOt = overtime
    .filter((o) => o.date.startsWith(monthYear))
    .reduce((acc, o) => acc + o.hours, 0);

  for (const u of managedUsers) {
    if (u.role === 'admin' || u.is_banned) continue;
    const compId = u.company_id ?? companies[0]?.id;
    if (!compId) continue;
    const hours = u.id === 'worker-local-01' ? liveMonthOt : u.monthly_ot_hours;
    companyHours.set(compId, Number(((companyHours.get(compId) ?? 0) + hours).toFixed(1)));
  }

  return companies.map((c) => {
    const shortName = c.name.split(' ').slice(0, 2).join(' ');
    return {
      label: shortName,
      hours: Number((companyHours.get(c.id) ?? 0).toFixed(1)),
    };
  });
}

export function filterAndPaginateUsers(
  users: ManagedUserRecord[],
  query: string,
  page: number,
  pageSize: number
): {
  filteredCount: number;
  totalPages: number;
  currentPage: number;
  items: ManagedUserRecord[];
} {
  const clean = query.trim().toLowerCase();
  const filtered = clean
    ? users.filter(
        (u) =>
          u.full_name.toLowerCase().includes(clean) ||
          u.email.toLowerCase().includes(clean) ||
          u.branch.toLowerCase().includes(clean)
      )
    : users;

  const totalPages = Math.max(1, Math.ceil(filtered.length / Math.max(1, pageSize)));
  const currentPage = Math.min(Math.max(1, page), totalPages);
  const start = (currentPage - 1) * pageSize;

  return {
    filteredCount: filtered.length,
    totalPages,
    currentPage,
    items: filtered.slice(start, start + pageSize),
  };
}

export function computeAdminKpis(params: {
  users: ManagedUserRecord[];
  companies: Company[];
  overtime: OvertimeRecord[];
  ads: AdPlacement[];
  monthYear: string;
}): {
  totalUsers: number;
  activeCompanies: number;
  totalOtHoursAppWide: number;
  totalActiveAds: number;
} {
  const { users, companies, overtime, ads, monthYear } = params;
  const liveWorkerMonthHours = overtime
    .filter((o) => o.date.startsWith(monthYear))
    .reduce((sum, o) => sum + o.hours, 0);

  const totalOtHoursAppWide = users.reduce((sum, u) => {
    if (u.role === 'admin') return sum;
    return sum + (u.id === 'worker-local-01' ? liveWorkerMonthHours : u.monthly_ot_hours);
  }, 0);

  return {
    totalUsers: users.length,
    activeCompanies: companies.length,
    totalOtHoursAppWide: Number(totalOtHoursAppWide.toFixed(1)),
    totalActiveAds: ads.filter((a) => a.is_active).length,
  };
}
