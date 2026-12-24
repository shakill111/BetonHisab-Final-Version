import React from 'react';
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, LogOut, ShieldAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useApp } from '../../context/AppContext';
import { resolveAdminRouteAccess, type AdminPermission } from '../../services/adminAuthHelpers';
import { isSupabaseConfigured } from '../../lib/supabase';

interface AdminProtectedRouteProps {
  requiredPermission?: AdminPermission;
}

export const AdminProtectedRoute: React.FC<AdminProtectedRouteProps> = ({ requiredPermission }) => {
  const { i18n } = useTranslation();
  const isBn = i18n.language === 'bn';
  const location = useLocation();
  const { user, authLoading } = useApp();
  const { loading, isAdmin, adminRole, isBanned, userId, email, signOutAdmin } = useAdminAuth();

  if (authLoading || loading) {
    return (
      <div className="admin-theme min-h-screen flex items-center justify-center px-4">
        <div className="text-center space-y-4">
          <div className="mx-auto h-10 w-10 rounded-full border-2 border-[#FF303B]/25 border-t-[#FF303B] animate-spin" />
          <p className="text-sm font-semibold text-[#A7ADB7]">
            {isBn ? 'অ্যাডমিন অনুমোদন যাচাই করা হচ্ছে...' : 'Verifying admin authorization...'}
          </p>
        </div>
      </div>
    );
  }

  if (!isSupabaseConfigured) {
    return (
      <div className="admin-theme min-h-screen flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-2xl border border-[#2A2D35] bg-[#15181D] p-7 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#FF303B]/15 text-[#FF303B]">
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-bold text-white">
            {isBn ? 'Supabase সংযুক্ত নয়' : 'Cloud Auth Not Configured'}
          </h1>
          <p className="text-sm text-[#A7ADB7] leading-relaxed">
            {isBn
              ? 'অ্যাডমিন প্যানেলে নিরাপদে লগইন করতে VITE_SUPABASE_URL এবং VITE_SUPABASE_ANON_KEY কনফিগার করুন। ব্রাউজারে কোনো ফেক অ্যাডমিন লগইন অনুমোদিত নয়।'
              : 'Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to verify real server-side admin access. Client-only mock admin logins are disabled for security.'}
          </p>
          <div className="pt-2 flex justify-center">
            <Link
              to="/login"
              className="inline-flex items-center gap-2 rounded-xl bg-[#FF303B] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#FF1744] transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>{isBn ? 'লগইনে ফিরে যান' : 'Back to Login'}</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const hasSession = Boolean(userId || (user && user.id !== 'worker-local-01'));
  const access = resolveAdminRouteAccess({
    hasSession,
    isAdmin,
    adminRole,
    isBanned,
    requiredPermission,
  });

  if (access === 'redirect_login') {
    return <Navigate to="/login" state={{ from: location, adminIntent: true }} replace />;
  }

  if (access !== 'allow') {
    const title =
      access === 'deny_banned'
        ? isBn
          ? 'অ্যাকাউন্ট স্থগিত'
          : 'Account Suspended'
        : access === 'deny_permission'
          ? isBn
            ? 'অনুমতি সীমিত'
            : 'Insufficient Permissions'
          : isBn
            ? 'অ্যাডমিন অ্যাক্সেস অনুমোদিত নয়'
            : 'Admin Access Denied';

    const desc =
      access === 'deny_permission'
        ? isBn
          ? 'আপনার বর্তমান অ্যাডমিন রোলের এই অংশটি দেখার বা পরিবর্তন করার অনুমতি নেই।'
          : 'Your current admin role does not have permission to access this section.'
        : isBn
          ? `${email || user?.email || ''} অ্যাকাউন্টে সার্ভার-যাচাইকৃত অ্যাডমিন অনুমোদন নেই। শুধুমাত্র অনুমোদিত সুপার অ্যাডমিন এই প্যানেল ব্যবহার করতে পারবেন।`
          : `The account ${email || user?.email || ''} does not have server-verified admin authorization. Ordinary accounts cannot access the Admin Panel.`;

    return (
      <div className="admin-theme min-h-screen flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-2xl border border-[#FF303B]/35 bg-[#15181D] p-7 text-center space-y-5 shadow-[0_0_40px_rgba(255,48,59,0.14)]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#FF303B]/15 text-[#FF303B]">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-bold text-white">{title}</h1>
            <p className="text-sm text-[#A7ADB7] leading-relaxed">{desc}</p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5 justify-center pt-1">
            <Link
              to={isAdmin ? '/admin' : '/'}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#2A2D35] bg-[#101216] px-4 py-2.5 text-sm font-semibold text-white hover:border-[#FF303B]/50 transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>{isAdmin ? (isBn ? 'ড্যাশবোর্ডে যান' : 'Admin Dashboard') : isBn ? 'মূল অ্যাপে ফিরুন' : 'Return to App'}</span>
            </Link>
            <button
              type="button"
              onClick={() => void signOutAdmin()}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF303B] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#FF1744] transition-colors whitespace-nowrap"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>{isBn ? 'লগআউট' : 'Sign Out'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return <Outlet />;
};
