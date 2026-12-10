import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Building2, Clock, Megaphone, Users } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  buildMonthlyOtBarSeries,
  buildSignupTrend7Days,
  computeAdminKpis,
} from '../../utils/adminAnalytics';
import { getCurrentMonthYear, getTodayIsoDate } from '../../utils/dateHelpers';

export const AdminAnalyticsView: React.FC = () => {
  const { managedUsers, companies, overtime, ads } = useApp();
  const todayIso = getTodayIsoDate();
  const monthYear = getCurrentMonthYear();

  const kpis = useMemo(
    () =>
      computeAdminKpis({
        users: managedUsers,
        companies,
        overtime,
        ads,
        monthYear,
      }),
    [ads, companies, managedUsers, monthYear, overtime]
  );

  const signupSeries = useMemo(
    () => buildSignupTrend7Days(managedUsers, todayIso),
    [managedUsers, todayIso]
  );

  const otBarSeries = useMemo(
    () =>
      buildMonthlyOtBarSeries({
        overtime,
        managedUsers,
        companies,
        monthYear,
      }),
    [companies, managedUsers, monthYear, overtime]
  );

  const cards = [
    {
      label: 'Total Users',
      value: kpis.totalUsers.toLocaleString('en-US'),
      sub: `${managedUsers.filter((u) => !u.is_banned).length} active accounts`,
      icon: Users,
      accent: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
    },
    {
      label: 'Active Companies',
      value: kpis.activeCompanies.toLocaleString('en-US'),
      sub: 'RMG partner factories',
      icon: Building2,
      accent: 'text-sky-400 bg-sky-500/10 border-sky-500/20',
    },
    {
      label: 'Total OT Logged',
      value: `${kpis.totalOtHoursAppWide.toLocaleString('en-US')} hrs`,
      sub: `Month: ${monthYear}`,
      icon: Clock,
      accent: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
    },
    {
      label: 'Total Active Ads',
      value: kpis.totalActiveAds.toLocaleString('en-US'),
      sub: `${ads.length} configured placements`,
      icon: Megaphone,
      accent: 'text-violet-400 bg-violet-500/10 border-violet-500/20',
    },
  ];

  return (
    <div className="space-y-6">
      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-2xl border border-slate-800 bg-[#111827] p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                    {card.label}
                  </p>
                  <p className="mt-2 text-2xl font-bold text-slate-50 tabular-nums">
                    {card.value}
                  </p>
                  <p className="mt-1 text-xs text-slate-400 tabular-nums">{card.sub}</p>
                </div>
                <span
                  className={`flex h-10 w-10 items-center justify-center rounded-xl border ${card.accent}`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Recharts Analytics Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Line Chart: User Signups Last 7 Days */}
        <section className="rounded-2xl border border-slate-800 bg-[#111827] p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                User Signups (Last 7 Days)
              </h2>
              <p className="text-xs text-slate-400">
                Daily worker registrations across linked factories
              </p>
            </div>
          </div>

          <div className="h-64 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={signupSeries} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="label"
                  stroke="#94A3B8"
                  fontSize={12}
                  tickLine={false}
                  axisLine={{ stroke: '#334155' }}
                />
                <YAxis
                  allowDecimals={false}
                  stroke="#94A3B8"
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#334155',
                    borderRadius: '12px',
                    color: '#F8FAFC',
                    fontSize: '12px',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="signups"
                  name="Signups"
                  stroke="#00C853"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#00C853', strokeWidth: 0 }}
                  activeDot={{ r: 6, fill: '#34D399' }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Bar Chart: App-wide OT Hours Logged This Month */}
        <section className="rounded-2xl border border-slate-800 bg-[#111827] p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                App-Wide OT Hours This Month
              </h2>
              <p className="text-xs text-slate-400">
                Monthly overtime hours aggregated per factory
              </p>
            </div>
          </div>

          <div className="h-64 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={otBarSeries} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="label"
                  stroke="#94A3B8"
                  fontSize={11}
                  tickLine={false}
                  axisLine={{ stroke: '#334155' }}
                />
                <YAxis
                  stroke="#94A3B8"
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#334155',
                    borderRadius: '12px',
                    color: '#F8FAFC',
                    fontSize: '12px',
                  }}
                />
                <Bar
                  dataKey="hours"
                  name="OT Hours"
                  fill="#38BDF8"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={44}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>
    </div>
  );
};
