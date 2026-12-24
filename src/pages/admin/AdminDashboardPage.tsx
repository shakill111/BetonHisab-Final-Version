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
import { RefreshCw, ArrowRight, ClipboardList, LifeBuoy, Bell } from 'lucide-react';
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

export const AdminDashboardPage: React.FC = () => {
  const { i18n } = useTranslation();
  const isBn = i18n.language === 'bn';
  const { can } = useAdminAuth();

  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [recentLogs, setRecentLogs] = useState<AdminAuditLog[]>([]);
  const [openTickets, setOpenTickets] = useState<SupportTicket[]>([]);
  const [announcements, setAnnouncements] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const [statsRes, logsRes, ticketsRes, notifRes] = await Promise.all([
      fetchPlatformStats(),
      can('view_audit_logs') ? fetchAuditLogs({ limit: 6 }) : Promise.resolve({ ok: true, data: [] }),
      can('view_support') ? fetchSupportTickets({ status: 'new' }) : Promise.resolve({ ok: true, data: [] }),
      can('manage_notifications') ? fetchNotificationsAdmin() : Promise.resolve({ ok: true, data: [] }),
    ]);

    if (statsRes.ok && statsRes.data) {
      setStats(statsRes.data);
    } else {
      setErrorMsg(statsRes.message ?? 'Unable to load platform metrics.');
    }
    if (logsRes.ok && logsRes.data) setRecentLogs(logsRes.data.slice(0, 6));
    if (ticketsRes.ok && ticketsRes.data) setOpenTickets(ticketsRes.data.slice(0, 5));
    if (notifRes.ok && notifRes.data) setAnnouncements(notifRes.data.slice(0, 4));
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
        { name: isBn ? 'সক্রিয়' : 'Active', value: stats.active_users, color: '#22C55E' },
        { name: isBn ? 'স্থগিত' : 'Suspended', value: stats.banned_users, color: '#FF303B' },
      ]
    : [];

  const registrationSeries = stats?.registration_series ?? [];

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title={isBn ? 'প্ল্যাটফর্ম ওভারভিউ' : 'Platform Overview'}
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
            className="inline-flex items-center gap-2 rounded-xl border border-[#2C313B] bg-[#15181D] px-4 py-2 text-sm font-semibold text-white hover:border-[#FF303B]/50 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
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
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <AdminStatCard
          label={isBn ? 'মোট নিবন্ধিত ব্যবহারকারী' : 'Total Registered Users'}
          value={stats ? stats.total_users.toLocaleString() : '—'}
          hint={stats ? `${stats.new_users_30d} ${isBn ? 'গত ৩০ দিনে নতুন' : 'new in 30d'}` : undefined}
        />
        <AdminStatCard
          label={isBn ? 'সক্রিয় অ্যাকাউন্ট' : 'Active Accounts'}
          value={stats ? stats.active_users.toLocaleString() : '—'}
          hint={stats ? `${stats.new_users_7d} ${isBn ? 'গত ৭ দিনে নতুন' : 'new in 7d'}` : undefined}
          accent="green"
        />
        <AdminStatCard
          label={isBn ? 'স্থগিত অ্যাকাউন্ট' : 'Suspended Accounts'}
          value={stats ? stats.banned_users.toLocaleString() : '—'}
          accent={stats && stats.banned_users > 0 ? 'red' : 'neutral'}
        />
        <AdminStatCard
          label={isBn ? 'খোলা সাপোর্ট টিকেট' : 'Open Support Tickets'}
          value={stats ? stats.open_tickets.toLocaleString() : '—'}
          accent={stats && stats.open_tickets > 0 ? 'amber' : 'neutral'}
        />
      </div>

      {/* Secondary Record Counts */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
        <AdminStatCard label={isBn ? 'হাজিরা রেকর্ড' : 'Attendance'} value={stats ? stats.total_attendance.toLocaleString() : '—'} />
        <AdminStatCard label={isBn ? 'ওভারটাইম রেকর্ড' : 'Overtime'} value={stats ? stats.total_overtime.toLocaleString() : '—'} />
        <AdminStatCard label={isBn ? 'ছুটির আবেদন' : 'Leaves'} value={stats ? stats.total_leaves.toLocaleString() : '—'} />
        <AdminStatCard label={isBn ? 'তৈরি পে-স্লিপ' : 'PaySlips'} value={stats ? stats.total_payslips.toLocaleString() : '—'} />
        <AdminStatCard label={isBn ? 'কারখানা' : 'Companies'} value={stats ? stats.total_companies.toLocaleString() : '—'} />
        <AdminStatCard label={isBn ? 'সক্রিয় বিজ্ঞাপন' : 'Active Ads'} value={stats ? stats.active_ads.toLocaleString() : '—'} />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <AdminCard
          title={isBn ? 'দৈনিক নিবন্ধন প্রবণতা (১৪ দিন)' : 'Registration Trend (14 Days)'}
          subtitle={isBn ? 'auth / users টেবিল থেকে আসল গণনা' : 'Actual daily signups from public.users'}
          className="lg:col-span-2"
        >
          {loading ? (
            <AdminLoadingRows rows={4} />
          ) : registrationSeries.length > 0 ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={registrationSeries} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="adminRedArea" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#FF303B" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#FF303B" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#242830" vertical={false} />
                  <XAxis
                    dataKey="day"
                    tick={{ fill: '#767D89', fontSize: 11 }}
                    tickFormatter={(v: string) => v.slice(5)}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis allowDecimals={false} tick={{ fill: '#767D89', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#101216',
                      border: '1px solid #2C313B',
                      borderRadius: '10px',
                      color: '#FFFFFF',
                      fontSize: '12px',
                    }}
                  />
                  <Area type="monotone" dataKey="count" stroke="#FF303B" strokeWidth={2} fill="url(#adminRedArea)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <AdminEmptyState
              icon={<ClipboardList className="h-5 w-5" />}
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
                      outerRadius={72}
                      stroke="none"
                      paddingAngle={2}
                    >
                      {accountStatusData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#101216',
                        border: '1px solid #2C313B',
                        borderRadius: '10px',
                        color: '#FFFFFF',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="grid grid-cols-2 gap-3 text-center text-xs">
                <div className="rounded-lg bg-[#101216] border border-[#242830] py-2.5">
                  <p className="text-[#A7ADB7]">{isBn ? 'সক্রিয়' : 'Active'}</p>
                  <p className="mt-0.5 text-base font-bold text-[#22C55E] tabular-nums">{stats.active_users}</p>
                </div>
                <div className="rounded-lg bg-[#101216] border border-[#242830] py-2.5">
                  <p className="text-[#A7ADB7]">{isBn ? 'স্থগিত' : 'Suspended'}</p>
                  <p className="mt-0.5 text-base font-bold text-[#FF303B] tabular-nums">{stats.banned_users}</p>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-[#767D89] py-12 text-center">
              {isBn ? 'এখনো কোনো নিবন্ধিত অ্যাকাউন্ট নেই।' : 'No registered accounts found yet.'}
            </p>
          )}
        </AdminCard>
      </div>

      {/* Module Usage Bar Chart + Recent Lists */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <AdminCard
          title={isBn ? 'মডিউল ব্যবহারের পরিসংখ্যান' : 'Stored Records by Module'}
          subtitle={isBn ? 'ব্যক্তিগত তথ্য প্রকাশ ছাড়াই শুধুমাত্র মোট সংখ্যা' : 'Aggregate counts only — individual payroll data stays private'}
        >
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={moduleUsageData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#242830" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: '#A7ADB7', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: '#767D89', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#101216',
                    border: '1px solid #2C313B',
                    borderRadius: '10px',
                    color: '#FFFFFF',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" fill="#FF303B" radius={[6, 6, 0, 0]} maxBarSize={52} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </AdminCard>

        <AdminCard
          title={isBn ? 'সাম্প্রতিক অ্যাডমিন অ্যাক্টিভিটি' : 'Recent Admin Activity'}
          right={
            can('view_audit_logs') ? (
              <Link
                to="/admin/system/audit"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#FF303B] hover:underline whitespace-nowrap"
              >
                <span>{isBn ? 'সব দেখুন' : 'View all'}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : undefined
          }
        >
          {recentLogs.length === 0 ? (
            <AdminEmptyState
              icon={<ClipboardList className="h-5 w-5" />}
              title={isBn ? 'কোনো অডিট লগ নেই' : 'No audit events recorded yet'}
              description={
                isBn
                  ? 'অ্যাডমিন কার্যক্রম এখানে স্বয়ংক্রিয়ভাবে সংরক্ষিত হবে।'
                  : 'Administrative actions will appear here once recorded.'
              }
            />
          ) : (
            <div className="divide-y divide-[#242830]">
              {recentLogs.map((log) => (
                <div key={log.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-white truncate">{log.action}</p>
                    <p className="text-[#767D89] truncate">
                      {log.admin_email || 'system'} · {log.target_table}
                    </p>
                  </div>
                  <span className="text-[#767D89] tabular-nums shrink-0">
                    {new Date(log.created_at).toLocaleDateString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </AdminCard>
      </div>

      {/* Bottom Split: Pending Support + Recent Announcements */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <AdminCard
          title={isBn ? 'নতুন সাপোর্ট টিকেট' : 'New Support Requests'}
          right={
            <Link to="/admin/support" className="text-xs font-semibold text-[#FF303B] hover:underline whitespace-nowrap">
              {isBn ? 'ম্যানেজ করুন' : 'Manage'}
            </Link>
          }
        >
          {openTickets.length === 0 ? (
            <div className="py-6 text-center text-xs text-[#767D89] flex flex-col items-center gap-2">
              <LifeBuoy className="h-5 w-5 opacity-60" />
              <span>{isBn ? 'কোনো নতুন টিকেট নেই।' : 'No pending support requests.'}</span>
            </div>
          ) : (
            <div className="divide-y divide-[#242830]">
              {openTickets.map((tk) => (
                <div key={tk.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-white truncate">{tk.subject}</p>
                    <p className="text-[#767D89] truncate">
                      {tk.user_email} · {tk.priority}
                    </p>
                  </div>
                  <span className="text-[#F59E0B] font-semibold shrink-0">{tk.status}</span>
                </div>
              ))}
            </div>
          )}
        </AdminCard>

        <AdminCard
          title={isBn ? 'সাম্প্রতিক ঘোষণা' : 'Recent Global Announcements'}
          right={
            <Link to="/admin/notifications" className="text-xs font-semibold text-[#FF303B] hover:underline whitespace-nowrap">
              {isBn ? 'নতুন পাঠান' : 'Send new'}
            </Link>
          }
        >
          {announcements.length === 0 ? (
            <div className="py-6 text-center text-xs text-[#767D89] flex flex-col items-center gap-2">
              <Bell className="h-5 w-5 opacity-60" />
              <span>{isBn ? 'কোনো গ্লোবাল ঘোষণা নেই।' : 'No global announcements published yet.'}</span>
            </div>
          ) : (
            <div className="divide-y divide-[#242830]">
              {announcements.map((n) => (
                <div key={n.id} className="py-2.5 text-xs space-y-0.5">
                  <p className="font-semibold text-white truncate">{isBn && n.title_bn ? n.title_bn : n.title}</p>
                  <p className="text-[#767D89] truncate">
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
