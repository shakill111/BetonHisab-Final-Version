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
import { useTheme } from '../../context/ThemeContext';
import {
  buildMonthlyOtBarSeries,
  buildSignupTrend7Days,
  computeAdminKpis,
} from '../../utils/adminAnalytics';
import { getCurrentMonthYear, getTodayIsoDate } from '../../utils/dateHelpers';

export const AdminAnalyticsView: React.FC = () => {
  const { managedUsers, companies, overtime, ads } = useApp();
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';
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

  const gridStroke = isDark ? '#28312A' : '#E1E8D9';
  const axisStroke = isDark ? '#879188' : '#5C675E';
  const tooltipStyle = {
    backgroundColor: isDark ? '#141A16' : '#FFFFFF',
    borderColor: isDark ? '#28312A' : '#E1E8D9',
    borderRadius: '14px',
    color: isDark ? '#FFFFFF' : '#090D0A',
    fontSize: '12px',
    boxShadow: '0 12px 28px -10px rgba(9, 13, 10, 0.35)',
  };

  const cards = [
    {
      label: 'Total Users',
      value: kpis.totalUsers.toLocaleString('en-US'),
      sub: `${managedUsers.filter((u) => !u.is_banned).length} active accounts`,
      icon: Users,
      hero: true,
      accent: 'bg-[#B8FF35]/15 text-[#B8FF35] border-[#B8FF35]/35',
    },
    {
      label: 'Active Companies',
      value: kpis.activeCompanies.toLocaleString('en-US'),
      sub: 'RMG partner factories',
      icon: Building2,
      hero: false,
      accent: 'bg-[#FF8A24]/14 text-[#C85A00] dark:text-[#FF8A24] border-[#FF8A24]/30',
    },
    {
      label: 'Total OT Logged',
      value: `${kpis.totalOtHoursAppWide.toLocaleString('en-US')} hrs`,
      sub: `Month: ${monthYear}`,
      icon: Clock,
      hero: false,
      accent: 'bg-[#B8FF35]/20 text-accent-neon border-[#75E900]/35',
    },
    {
      label: 'Total Active Ads',
      value: kpis.totalActiveAds.toLocaleString('en-US'),
      sub: `${ads.length} configured placements`,
      icon: Megaphone,
      hero: false,
      accent: 'bg-[#090D0A] text-[#B8FF35] dark:bg-[#1B231E] border-[#28312A]',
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
              className={card.hero ? 'glossy-hero rounded-3xl p-5' : 'glossy-card rounded-3xl p-5'}
            >
              <div className="relative z-10 flex items-start justify-between gap-3">
                <div>
                  <p
                    className={`text-xs font-semibold uppercase tracking-wider ${
                      card.hero ? 'text-[#B8FF35]' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {card.label}
                  </p>
                  <p
                    className={`mt-2 text-2xl font-extrabold tabular-nums ${
                      card.hero ? 'text-white' : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {card.value}
                  </p>
                  <p
                    className={`mt-1 text-xs tabular-nums ${
                      card.hero ? 'text-white/70' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {card.sub}
                  </p>
                </div>
                <span
                  className={`flex h-10 w-10 items-center justify-center rounded-2xl border shrink-0 ${card.accent}`}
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
        <section className="glossy-card rounded-3xl p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                User Signups (Last 7 Days)
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Daily worker registrations across linked factories
              </p>
            </div>
          </div>

          <div className="h-64 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={signupSeries} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="label"
                  stroke={axisStroke}
                  fontSize={12}
                  tickLine={false}
                  axisLine={{ stroke: gridStroke }}
                />
                <YAxis
                  allowDecimals={false}
                  stroke={axisStroke}
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip contentStyle={tooltipStyle} />
                <Line
                  type="monotone"
                  dataKey="signups"
                  name="Signups"
                  stroke={isDark ? '#B8FF35' : '#5BB800'}
                  strokeWidth={2.75}
                  dot={{ r: 4, fill: isDark ? '#B8FF35' : '#5BB800', strokeWidth: 0 }}
                  activeDot={{ r: 6, fill: '#FF8A24' }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Bar Chart: App-wide OT Hours Logged This Month */}
        <section className="glossy-card rounded-3xl p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                App-Wide OT Hours This Month
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Monthly overtime hours aggregated per factory
              </p>
            </div>
          </div>

          <div className="h-64 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={otBarSeries} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="label"
                  stroke={axisStroke}
                  fontSize={11}
                  tickLine={false}
                  axisLine={{ stroke: gridStroke }}
                />
                <YAxis
                  stroke={axisStroke}
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  cursor={{
                    fill: isDark ? 'rgba(184, 255, 53, 0.08)' : 'rgba(117, 233, 0, 0.08)',
                  }}
                  contentStyle={tooltipStyle}
                />
                <Bar
                  dataKey="hours"
                  name="OT Hours"
                  fill={isDark ? '#B8FF35' : '#75E900'}
                  radius={[8, 8, 0, 0]}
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
