import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  BarChart3,
  Bell,
  Building2,
  CalendarCheck,
  CalendarOff,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileSpreadsheet,
  LayoutDashboard,
  LifeBuoy,
  Megaphone,
  PieChart as PieChartIcon,
  RefreshCw,
  ShieldBan,
  TrendingUp,
  UserCheck,
  Users,
  UserX,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  AdminCard,
  AdminEmptyState,
  AdminErrorBanner,
  AdminLoadingRows,
  AdminPageHeader,
  AdminStatCard,
} from '../../components/admin/AdminUI';
import { useAdminAuth } from '../../context/AdminAuthContext';
import {
  fetchAuditLogs,
  fetchNotificationsAdmin,
  fetchPlatformStats,
  fetchSupportTickets,
} from '../../services/adminService';
import type { AdminAuditLog, PlatformStats, SupportTicket } from '../../types/admin';
import type { AppNotification } from '../../types/rmg';

const TOOLTIP_STYLE: React.CSSProperties = {
  backgroundColor: '#141418',
  border: '1px solid #2C2C35',
  borderRadius: 'var(--admin-radius-control)',
  color: '#F4F4F5',
  fontSize: '12px',
  padding: '8px 10px',
};

export const AdminDashboardPage: React.FC = () => {
  const { i18n } = useTranslation();
  const isBn = i18n.language === 'bn';
  const { can } = useAdminAuth();

  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [recentLogs, setRecentLogs] = useState<AdminAuditLog[]>([]);
  const [logsError, setLogsError] = useState<string | null>(null);
  const [openTickets, setOpenTickets] = useState<SupportTicket[]>([]);
  const [ticketsError, setTicketsError] = useState<string | null>(null);
  const [announcements, setAnnouncements] = useState<AppNotification[]>([]);
  const [notifError, setNotifError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    setLogsError(null);
    setTicketsError(null);
    setNotifError(null);
    const [statsRes, logsRes, ticketsRes, notifRes] = await Promise.all([
      fetchPlatformStats(),
      can('view_audit_logs') ? fetchAuditLogs({ limit: 6 }) : Promise.resolve({ ok: true, data: [] }),
      can('view_support') ? fetchSupportTickets({ openOnly: true }) : Promise.resolve({ ok: true, data: [] }),
      can('manage_notifications') ? fetchNotificationsAdmin({ scope: 'global' }) : Promise.resolve({ ok: true, data: [] }),
    ]);

    if (statsRes.ok && statsRes.data) {
      setStats(statsRes.data);
    } else {
      setErrorMsg(statsRes.message ?? 'Unable to load platform metrics.');
    }
    if (logsRes.ok && logsRes.data) setRecentLogs(logsRes.data.slice(0, 6));
    else if (!logsRes.ok) setLogsError(('message' in logsRes ? logsRes.message : undefined) ?? 'Failed to load audit logs.');
    if (ticketsRes.ok && ticketsRes.data) setOpenTickets(ticketsRes.data.slice(0, 5));
    else if (!ticketsRes.ok) setTicketsError(('message' in ticketsRes ? ticketsRes.message : undefined) ?? 'Failed to load support tickets.');
    if (notifRes.ok && notifRes.data) setAnnouncements(notifRes.data.slice(0, 4));
    else if (!notifRes.ok) setNotifError(('message' in notifRes ? notifRes.message : undefined) ?? 'Failed to load announcements.');
    setLoading(false);
  }, [can]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const moduleUsageData = stats
    ? [
        { name: isBn ? 'হাজিরা' : 'Attendance', count: stats.total_attendance },
        { name: isBn ? 'ওভারটাইম' : 'Overtime', count: stats.total_overtime },
        { name: isBn ? 'ছুটি' : 'Leaves', count: stats.total_leaves },
        { name: isBn ? 'পে-স্লিপ' : 'PaySlips', count: stats.total_payslips },
      ]
    : [];

  const accountStatusData = stats
    ? [
        { name: isBn ? 'সক্রিয়' : 'Active', value: stats.active_users, color: '#30A46C' },
        { name: isBn ? 'স্থগিত' : 'Suspended', value: stats.banned_users, color: '#E5484D' },
      ]
    : [];

  const registrationSeries = stats?.registration_series ?? [];

  const statusTone = (status: string) => {
    if (status === 'new') return 'text-[#F27E82]';
    if (status === 'in_progress' || status === 'open') return 'text-[#F0B429]';
    return 'text-[#A1A1AA]';
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title={isBn ? 'প্ল্যাটফর্ম ওভারভিউ' : 'Platform Overview'}
        icon={<LayoutDashboard className="h-4.5 w-4.5" />}
        iconAccent="red"
        description={
          isBn
            ? 'Supabase ডাটাবেস থেকে সংগৃহীত আসল ব্যবহারকারী, হাজিরা, ওটি ও সিস্টেম তথ্য।'
            : 'Real database-backed counts and operational activity across BetonHisab.'
        }
        actions={
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="admin-secondary-btn inline-flex items-center gap-1.5 px-3 py-1.5"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{isBn ? 'রিফ্রেশ' : 'Refresh'}</span>
          </button>
        }
      />

      {errorMsg && (
        <AdminErrorBanner
          variant="error"
          title={isBn ? 'মেট্রিক্স লোড ব্যর্থ' : 'Failed to load metrics'}
          message={errorMsg}
        />
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <Link to="/admin/users" className="block rounded-[var(--admin-radius-card)] focus:outline-none focus:ring-2 focus:ring-[#E5484D]">
          <AdminStatCard
            label={isBn ? 'মোট নিবন্ধিত ব্যবহারকারী' : 'Total Registered Users'}
            value={stats ? stats.total_users.toLocaleString() : '—'}
            hint={stats ? `${stats.new_users_30d} ${isBn ? 'গত ৩০ দিনে নতুন' : 'new in 30d'}` : undefined}
            icon={<Users className="h-3.5 w-3.5" />}
            accent="blue"
          />
        </Link>
        <Link to="/admin/users/active" className="block rounded-[var(--admin-radius-card)] focus:outline-none focus:ring-2 focus:ring-[#E5484D]">
          <AdminStatCard
            label={isBn ? 'সক্রিয় অ্যাকাউন্ট' : 'Active Accounts'}
            value={stats ? stats.active_users.toLocaleString() : '—'}
            hint={stats ? `${stats.new_users_7d} ${isBn ? 'গত ৭ দিনে নতুন' : 'new in 7d'}` : undefined}
            icon={<UserCheck className="h-3.5 w-3.5" />}
            accent="green"
          />
        </Link>
        <Link to="/admin/users/suspended" className="block rounded-[var(--admin-radius-card)] focus:outline-none focus:ring-2 focus:ring-[#E5484D]">
          <AdminStatCard
            label={isBn ? 'স্থগিত অ্যাকাউন্ট' : 'Suspended Accounts'}
            value={stats ? stats.banned_users.toLocaleString() : '—'}
            icon={<UserX className="h-3.5 w-3.5" />}
            accent={stats && stats.banned_users > 0 ? 'red' : 'neutral'}
          />
        </Link>
        <Link to="/admin/support" className="block rounded-[var(--admin-radius-card)] focus:outline-none focus:ring-2 focus:ring-[#E5484D]">
          <AdminStatCard
            label={isBn ? 'খোলা সাপোর্ট টিকেট' : 'Open Support Tickets'}
            value={stats ? stats.open_tickets.toLocaleString() : '—'}
            icon={<LifeBuoy className="h-3.5 w-3.5" />}
            accent={stats && stats.open_tickets > 0 ? 'amber' : 'neutral'}
          />
        </Link>
      </div>

      {/* Secondary Record Counts */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <AdminStatCard
          label={isBn ? 'হাজিরা রেকর্ড' : 'Attendance'}
          value={stats ? stats.total_attendance.toLocaleString() : '—'}
          icon={<CalendarCheck className="h-3.5 w-3.5" />}
          accent="green"
        />
        <AdminStatCard
          label={isBn ? 'ওভারটাইম রেকর্ড' : 'Overtime'}
          value={stats ? stats.total_overtime.toLocaleString() : '—'}
          icon={<Clock className="h-3.5 w-3.5" />}
          accent="amber"
        />
        <AdminStatCard
          label={isBn ? 'ছুটির আবেদন' : 'Leaves'}
          value={stats ? stats.total_leaves.toLocaleString() : '—'}
          icon={<CalendarOff className="h-3.5 w-3.5" />}
          accent="blue"
        />
        <AdminStatCard
          label={isBn ? 'তৈরি পে-স্লিপ' : 'PaySlips'}
          value={stats ? stats.total_payslips.toLocaleString() : '—'}
          icon={<FileSpreadsheet className="h-3.5 w-3.5" />}
          accent="neutral"
        />
        <Link to="/admin/rmg/companies" className="block rounded-[var(--admin-radius-card)] focus:outline-none focus:ring-2 focus:ring-[#E5484D]">
          <AdminStatCard
            label={isBn ? 'কারখানা' : 'Companies'}
            value={stats ? stats.total_companies.toLocaleString() : '—'}
            icon={<Building2 className="h-3.5 w-3.5" />}
            accent="blue"
          />
        </Link>
        <Link to="/admin/ads" className="block rounded-[var(--admin-radius-card)] focus:outline-none focus:ring-2 focus:ring-[#E5484D]">
          <AdminStatCard
            label={isBn ? 'সক্রিয় বিজ্ঞাপন' : 'Active Ads'}
            value={stats ? stats.active_ads.toLocaleString() : '—'}
            icon={<Megaphone className="h-3.5 w-3.5" />}
            accent="red"
          />
        </Link>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <AdminCard
          title={isBn ? 'দৈনিক নিবন্ধন প্রবণতা (১৪ দিন)' : 'Registration Trend (14 Days)'}
          subtitle={isBn ? 'public.users টেবিল থেকে দৈনিক সাইন-আপ গণনা' : 'Daily signups from public.users'}
          icon={<TrendingUp className="h-3.5 w-3.5" />}
          iconAccent="red"
          className="lg:col-span-2"
        >
          {loading ? (
            <AdminLoadingRows rows={4} />
          ) : registrationSeries.length > 0 ? (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={registrationSeries} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="adminCrimsonArea" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#E5484D" stopOpacity={0.18} />
                      <stop offset="95%" stopColor="#E5484D" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#232329" vertical={false} />
                  <XAxis
                    dataKey="day"
                    tick={{ fill: '#71717A', fontSize: 11 }}
                    tickFormatter={(v: string) => v.slice(5)}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis allowDecimals={false} tick={{ fill: '#71717A', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ stroke: '#32323B', strokeWidth: 1 }} />
                  <Area
                    type="monotone"
                    dataKey="count"
                    stroke="#E5484D"
                    strokeWidth={1.75}
                    fill="url(#adminCrimsonArea)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <AdminEmptyState
              icon={<ClipboardList className="h-4 w-4" />}
              title={isBn ? 'ট্রেন্ড ডেটা পাওয়া যায়নি' : 'No trend series available'}
              description={
                isBn
                  ? '১৪ দিনের দৈনিক চার্ট দেখতে মাইগ্রেশন ০১৮ প্রয়োগ করুন।'
                  : 'Apply Migration 018 to enable the 14-day daily signup trend RPC.'
              }
            />
          )}
        </AdminCard>

        <AdminCard
          title={isBn ? 'অ্যাকাউন্ট স্ট্যাটাস' : 'Account Status'}
          subtitle={isBn ? 'সক্রিয় বনাম স্থগিত' : 'Active vs suspended accounts'}
          icon={<PieChartIcon className="h-3.5 w-3.5" />}
          iconAccent="green"
        >
          {stats && stats.total_users > 0 ? (
            <div className="space-y-4">
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={accountStatusData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={68}
                      stroke="none"
                      paddingAngle={2}
                    >
                      {accountStatusData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-[var(--admin-radius-control)] bg-[#0F0F12] border border-[#232329] px-3 py-2.5">
                  <p className="text-[#A1A1AA] flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#5DC491]" aria-hidden="true" />
                    <span>{isBn ? 'সক্রিয়' : 'Active'}</span>
                  </p>
                  <p className="mt-0.5 text-base font-semibold text-[#5DC491] tabular-nums">{stats.active_users}</p>
                </div>
                <div className="rounded-[var(--admin-radius-control)] bg-[#0F0F12] border border-[#232329] px-3 py-2.5">
                  <p className="text-[#A1A1AA] flex items-center gap-1.5">
                    <ShieldBan className="h-3.5 w-3.5 text-[#F27E82]" aria-hidden="true" />
                    <span>{isBn ? 'স্থগিত' : 'Suspended'}</span>
                  </p>
                  <p className="mt-0.5 text-base font-semibold text-[#F27E82] tabular-nums">{stats.banned_users}</p>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-[#71717A] py-16 text-center">
              {isBn ? 'এখনো কোনো নিবন্ধিত অ্যাকাউন্ট নেই।' : 'No registered accounts found yet.'}
            </p>
          )}
        </AdminCard>
      </div>

      {/* Module Usage Bar Chart + Recent Lists */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <AdminCard
          title={isBn ? 'মডিউল ব্যবহারের পরিসংখ্যান' : 'Stored Records by Module'}
          subtitle={isBn ? 'ব্যক্তিগত তথ্য প্রকাশ ছাড়াই শুধুমাত্র মোট সংখ্যা' : 'Aggregate counts only — individual payroll data stays private'}
          icon={<BarChart3 className="h-3.5 w-3.5" />}
          iconAccent="blue"
        >
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={moduleUsageData} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#232329" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: '#A1A1AA', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: '#71717A', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
                <Bar dataKey="count" fill="#E5484D" radius={[4, 4, 0, 0]} maxBarSize={44} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </AdminCard>

        <AdminCard
          title={isBn ? 'সাম্প্রতিক অ্যাডমিন অ্যাক্টিভিটি' : 'Recent Admin Activity'}
          icon={<ClipboardList className="h-3.5 w-3.5" />}
          iconAccent="neutral"
          right={
            can('view_audit_logs') ? (
              <Link
                to="/admin/system/audit"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#F27E82] hover:text-[#F4F4F5] transition-colors whitespace-nowrap"
              >
                <span>{isBn ? 'সব দেখুন' : 'View all'}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : undefined
          }
        >
          {logsError ? (
            <AdminErrorBanner variant="warning" title={isBn ? 'অডিট লগ লোড ব্যর্থ' : 'Audit Logs Unavailable'} message={logsError} />
          ) : recentLogs.length === 0 ? (
            <AdminEmptyState
              icon={<ClipboardList className="h-4 w-4" />}
              title={isBn ? 'কোনো অডিট লগ নেই' : 'No audit events recorded yet'}
              description={
                isBn
                  ? 'অ্যাডমিন কার্যক্রম এখানে স্বয়ংক্রিয়ভাবে সংরক্ষিত হবে।'
                  : 'Administrative actions will appear here once recorded.'
              }
            />
          ) : (
            <div className="divide-y divide-[#232329]">
              {recentLogs.map((log) => (
                <div key={log.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-[#F4F4F5] truncate">{log.action}</p>
                    <p className="text-[#A1A1AA] truncate mt-0.5">
                      {log.admin_email || 'system'} · {log.target_table}
                    </p>
                  </div>
                  <span className="text-[#A1A1AA] tabular-nums shrink-0">
                    {new Date(log.created_at).toLocaleDateString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </AdminCard>
      </div>

      {/* Bottom Split: All Active Support Tickets + Recent Announcements */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <AdminCard
          title={isBn ? 'খোলা সাপোর্ট টিকেট' : 'Active Support Requests'}
          subtitle={isBn ? 'নতুন, খোলা ও চলমান সব অনুরোধ' : 'All open, in-progress, and waiting requests'}
          icon={<LifeBuoy className="h-3.5 w-3.5" />}
          iconAccent="amber"
          right={
            can('view_support') ? (
              <Link to="/admin/support" className="text-xs font-medium text-[#F27E82] hover:text-[#F4F4F5] transition-colors whitespace-nowrap">
                {isBn ? 'ম্যানেজ করুন' : 'Manage'}
              </Link>
            ) : undefined
          }
        >
          {ticketsError ? (
            <AdminErrorBanner variant="warning" title={isBn ? 'টিকেট লোড ব্যর্থ' : 'Support Tickets Unavailable'} message={ticketsError} />
          ) : openTickets.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#A1A1AA] flex flex-col items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-[var(--admin-radius-control)] bg-[#E5A000] text-[#09090B]">
                <LifeBuoy className="h-4 w-4" />
              </span>
              <span>{isBn ? 'কোনো খোলা টিকেট নেই।' : 'No active support requests.'}</span>
            </div>
          ) : (
            <div className="divide-y divide-[#232329]">
              {openTickets.map((tk) => (
                <Link
                  key={tk.id}
                  to="/admin/support"
                  className="py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-[#1A1A20]/50 -mx-2 px-2 rounded-[var(--admin-radius-control)] transition-colors"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-[#F4F4F5] truncate">{tk.subject}</p>
                    <p className="text-[#71717A] truncate mt-0.5">
                      {tk.user_email} · {tk.priority}
                    </p>
                  </div>
                  <span className={`font-medium shrink-0 capitalize ${statusTone(tk.status)}`}>
                    {tk.status.replace('_', ' ')}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </AdminCard>

        <AdminCard
          title={isBn ? 'সাম্প্রতিক ঘোষণা' : 'Recent Global Announcements'}
          icon={<Bell className="h-3.5 w-3.5" />}
          iconAccent="red"
          right={
            can('manage_notifications') ? (
              <Link to="/admin/notifications" className="text-xs font-medium text-[#F27E82] hover:text-[#F4F4F5] transition-colors whitespace-nowrap">
                {isBn ? 'নতুন পাঠান' : 'Send new'}
              </Link>
            ) : undefined
          }
        >
          {notifError ? (
            <AdminErrorBanner variant="warning" title={isBn ? 'ঘোষণা লোড ব্যর্থ' : 'Announcements Unavailable'} message={notifError} />
          ) : announcements.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#A1A1AA] flex flex-col items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-[var(--admin-radius-control)] bg-[#E5484D] text-white">
                <Bell className="h-4 w-4" />
              </span>
              <span>{isBn ? 'কোনো গ্লোবাল ঘোষণা নেই।' : 'No global announcements published yet.'}</span>
            </div>
          ) : (
            <div className="divide-y divide-[#232329]">
              {announcements.map((n) => (
                <div key={n.id} className="py-2.5 text-xs space-y-0.5">
                  <p className="font-medium text-[#F4F4F5] truncate">{isBn && n.title_bn ? n.title_bn : n.title}</p>
                  <p className="text-[#71717A] truncate">
                    {n.type} · {new Date(n.created_at).toLocaleDateString()}
                  </p>
                </div>
              ))}
            </div>
          )}
        </AdminCard>
      </div>
    </div>
  );
};
