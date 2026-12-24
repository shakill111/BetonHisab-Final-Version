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
  const { loading, isAdmin, adminRole, isBanned, userId, email, error: authError, signOutAdmin } = useAdminAuth();

  if (authLoading || loading) {
    return (
      <div className="admin-theme min-h-screen flex items-center justify-center px-4">
        <div className="text-center space-y-3">
          <div className="mx-auto h-8 w-8 rounded-full border-2 border-[#232329] border-t-[#E5484D] animate-spin" />
          <p className="text-[13px] font-medium text-[#A1A1AA]">
            {isBn ? 'অ্যাডমিন অনুমোদন যাচাই করা হচ্ছে...' : 'Verifying admin authorization...'}
          </p>
        </div>
      </div>
    );
  }

  if (!isSupabaseConfigured) {
    return (
      <div className="admin-theme min-h-screen flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-[var(--admin-radius-card)] border border-[#232329] bg-[#141418] p-6 text-center space-y-4">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-[var(--admin-radius-control)] border border-[#E5484D]/25 bg-[#E5484D]/10 text-[#E5484D]">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="text-lg font-semibold text-[#F4F4F5]">
            {isBn ? 'Supabase সংযুক্ত নয়' : 'Cloud Auth Not Configured'}
          </h1>
          <p className="text-[13px] text-[#A1A1AA] leading-relaxed">
            {isBn
              ? 'অ্যাডমিন প্যানেলে নিরাপদে লগইন করতে VITE_SUPABASE_URL এবং VITE_SUPABASE_ANON_KEY কনফিগার করুন। ব্রাউজারে কোনো ফেক অ্যাডমিন লগইন অনুমোদিত নয়।'
              : 'Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to verify real server-side admin access. Client-only mock admin logins are disabled for security.'}
          </p>
          <div className="pt-1 flex justify-center">
            <Link
              to="/login"
              className="admin-primary-btn inline-flex items-center gap-2 px-4 py-2 text-[13px] font-medium whitespace-nowrap"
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
        <div className="w-full max-w-md rounded-[var(--admin-radius-card)] border border-[#2A2A32] bg-[#141418] p-6 text-center space-y-5">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-[var(--admin-radius-control)] border border-[#E5484D]/25 bg-[#E5484D]/10 text-[#E5484D]">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <h1 className="text-lg font-semibold text-[#F4F4F5]">{title}</h1>
            <p className="text-[13px] text-[#A1A1AA] leading-relaxed">{desc}</p>
            {authError && (
              <p className="text-xs text-[#F27E82] border border-[#E5484D]/25 bg-[#E5484D]/[0.07] rounded-[var(--admin-radius-control)] px-3 py-2 text-left">
                {authError}
              </p>
            )}
          </div>
          <div className="flex flex-col sm:flex-row gap-2 justify-center pt-1">
            <Link
              to={isAdmin ? '/admin' : '/'}
              className="admin-secondary-btn inline-flex items-center justify-center gap-2 px-4 py-2 text-[13px] font-medium whitespace-nowrap"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>{isAdmin ? (isBn ? 'ড্যাশবোর্ডে যান' : 'Admin Dashboard') : isBn ? 'মূল অ্যাপে ফিরুন' : 'Return to App'}</span>
            </Link>
            <button
              type="button"
              onClick={() => void signOutAdmin()}
              className="admin-primary-btn inline-flex items-center justify-center gap-2 px-4 py-2 text-[13px] font-medium whitespace-nowrap"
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
