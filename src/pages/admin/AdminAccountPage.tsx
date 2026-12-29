import React, { useCallback, useEffect, useState } from 'react';
import {
  BadgeCheck,
  Eye,
  EyeOff,
  Hash,
  KeyRound,
  LogOut,
  Mail,
  RefreshCw,
  Shield,
  ShieldAlert,
  UserCircle,
  UserCog,
  UserPlus,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AdminCard,
  AdminConfirmDialog,
  AdminEmptyState,
  AdminErrorBanner,
  AdminLoadingRows,
  AdminPageHeader,
  AdminTabs,
} from '../../components/admin/AdminUI';
import { ModernSelect } from '../../components/ModernSelect';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useApp } from '../../context/AppContext';
import { ADMIN_ROLES, getAdminRoleLabel } from '../../services/adminAuthHelpers';
import { assignAdminRoleByEmail, fetchAdminRoleRecords } from '../../services/adminService';
import type { AdminRole, AdminRoleRecord } from '../../types/admin';

type AccountTab = 'profile' | 'access' | 'security';

const ACCOUNT_TAB_ROUTES: Record<AccountTab, string> = {
  profile: '/admin/account/profile',
  access: '/admin/account/access',
  security: '/admin/account/security',
};

export const AdminAccountPage: React.FC<{ initialTab?: AccountTab }> = ({ initialTab = 'profile' }) => {
  const { i18n } = useTranslation();
  const isBn = i18n.language === 'bn';
  const location = useLocation();
  const navigate = useNavigate();
  const {
    email,
    userId,
    adminRole,
    error: authError,
    can,
    signOutAdmin,
    signOutOtherSessions,
    changeAdminPassword,
    requestAdminPasswordReset,
  } = useAdminAuth();
  const { signOut: signOutApp } = useApp();

  const [tab, setTab] = useState<AccountTab>(initialTab);
  const [roles, setRoles] = useState<AdminRoleRecord[]>([]);
  const [loadingRoles, setLoadingRoles] = useState(false);
  const [rolesError, setRolesError] = useState<string | null>(null);

  const [assignEmail, setAssignEmail] = useState('');
  const [assignRole, setAssignRole] = useState<AdminRole>('support_admin');
  const [assignNote, setAssignNote] = useState('');

  const [revokeTarget, setRevokeTarget] = useState<AdminRoleRecord | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const loadRoles = useCallback(async () => {
    if (!can('manage_admin_roles')) return;
    setLoadingRoles(true);
    setRolesError(null);
    const res = await fetchAdminRoleRecords();
    if (res.ok && res.data) setRoles(res.data);
    else setRolesError(res.message ?? (isBn ? 'মাল্টি-রোল RBAC এর জন্য মাইগ্রেশন ০১৮ প্রয়োজন।' : 'Apply Migration 018 to manage multi-role admin access.'));
    setLoadingRoles(false);
  }, [can, isBn]);

  useEffect(() => {
    if (tab === 'access') void loadRoles();
  }, [loadRoles, tab]);

  const handleAssignRole = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedEmail = assignEmail.trim();
    if (!cleanedEmail) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanedEmail)) {
      toast.error(isBn ? 'সঠিক ইমেইল ঠিকানা লিখুন।' : 'Please enter a valid email address.');
      return;
    }
    setBusy(true);
    const res = await assignAdminRoleByEmail({
      email: cleanedEmail,
      adminRole: assignRole,
      notes: assignNote,
      isActive: true,
      meta: { adminEmail: email ?? '', adminRole: adminRole ?? '' },
    });
    setBusy(false);
    if (res.ok) {
      toast.success(isBn ? 'অ্যাডমিন রোল সংরক্ষিত হয়েছে।' : 'Admin role saved.');
      setAssignEmail('');
      setAssignNote('');
      void loadRoles();
    } else toast.error(res.message ?? (isBn ? 'রোল নির্ধারণ ব্যর্থ।' : 'Could not assign role.'));
  };

  const handleInlineRoleChange = async (rec: AdminRoleRecord, nextRole: AdminRole) => {
    if (!rec.email || rec.user_id === userId) return;
    setBusy(true);
    const res = await assignAdminRoleByEmail({
      email: rec.email,
      adminRole: nextRole,
      notes: rec.notes || 'Role updated by super_admin',
      isActive: rec.is_active,
      meta: { adminEmail: email ?? '', adminRole: adminRole ?? '' },
    });
    setBusy(false);
    if (res.ok) {
      toast.success(isBn ? 'রোল আপডেট হয়েছে।' : 'Role updated.');
      void loadRoles();
    } else toast.error(res.message ?? (isBn ? 'আপডেট ব্যর্থ।' : 'Failed to update role.'));
  };

  const handleConfirmToggleActive = async (rec: AdminRoleRecord, reason?: string) => {
    if (!rec.email || rec.user_id === userId) return;
    setBusy(true);
    const res = await assignAdminRoleByEmail({
      email: rec.email,
      adminRole: rec.admin_role,
      notes: reason || rec.notes || 'Status toggled by super_admin',
      isActive: !rec.is_active,
      meta: { adminEmail: email ?? '', adminRole: adminRole ?? '' },
    });
    setBusy(false);
    setRevokeTarget(null);
    if (res.ok) {
      toast.success(
        rec.is_active
          ? isBn ? 'অ্যাডমিন অ্যাক্সেস বাতিল করা হয়েছে।' : 'Admin access revoked.'
          : isBn ? 'অ্যাডমিন অ্যাক্সেস পুনরুদ্ধার করা হয়েছে।' : 'Admin access restored.'
      );
      void loadRoles();
    } else toast.error(res.message ?? (isBn ? 'স্ট্যাটাস আপডেট ব্যর্থ।' : 'Failed to update role.'));
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.trim().length < 8) {
      toast.error(isBn ? 'পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।' : 'Password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error(isBn ? 'পাসওয়ার্ড দুটি মেলেনি।' : 'Passwords do not match.');
      return;
    }
    setBusy(true);
    const res = await changeAdminPassword(newPassword);
    setBusy(false);
    if (res.ok) {
      setNewPassword('');
      setConfirmPassword('');
      toast.success(isBn ? 'অ্যাডমিন পাসওয়ার্ড আপডেট হয়েছে' : 'Admin password updated.');
    } else toast.error(res.error ?? (isBn ? 'পাসওয়ার্ড পরিবর্তন ব্যর্থ।' : 'Failed to change password.'));
  };

  const handleLogout = async () => {
    await signOutAdmin();
    await signOutApp();
    navigate('/login', { replace: true });
  };

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title={isBn ? 'অ্যাডমিন অ্যাকাউন্ট ও অ্যাক্সেস' : 'Admin Account & Access'}
        icon={<UserCog className="h-4.5 w-4.5" />}
        iconAccent="red"
        description={
          isBn
            ? 'অ্যাডমিন প্রোফাইল, RBAC রোল ব্যবস্থাপনা, পাসওয়ার্ড পরিবর্তন ও সেশন নিয়ন্ত্রণ।'
            : 'Manage your authorized admin credentials, active sessions, and least-privilege role assignments.'
        }
      />

      {authError && (
        <AdminErrorBanner variant="error" title={isBn ? 'অনুমোদন সতর্কতা' : 'Authorization Notice'} message={authError} />
      )}

      <AdminTabs
        items={[
          { key: 'profile', label: isBn ? 'প্রোফাইল' : 'Profile', icon: <UserCircle className="h-3.5 w-3.5" /> },
          ...(can('manage_admin_roles') ? [{ key: 'access', label: isBn ? 'অ্যাডমিন অ্যাক্সেস' : 'RBAC Roles', count: roles.length || undefined, icon: <ShieldAlert className="h-3.5 w-3.5" /> }] : []),
          { key: 'security', label: isBn ? 'পাসওয়ার্ড ও সেশন' : 'Password & Security', icon: <KeyRound className="h-3.5 w-3.5" /> },
        ]}
        activeKey={tab}
        onChange={(k) => {
          const nextTab = k as AccountTab;
          const targetPath = ACCOUNT_TAB_ROUTES[nextTab];
          if (targetPath !== location.pathname) {
            navigate(targetPath);
          } else {
            setTab(nextTab);
          }
        }}
      />

      {tab === 'profile' ? (
        <AdminCard
          title={isBn ? 'বর্তমান অ্যাডমিন পরিচয়' : 'Current Admin Session'}
          icon={<BadgeCheck className="h-3.5 w-3.5" />}
          iconAccent="green"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[13px]">
            <div className="rounded-[var(--admin-radius-control)] border border-[#232329] bg-[#0F0F12] p-3.5">
              <p className="text-xs text-[#A1A1AA] flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-chip bg-[#3B82F6] text-white shrink-0" aria-hidden="true">
                  <Mail className="h-3 w-3" />
                </span>
                <span>{isBn ? 'ইমেইল' : 'Email'}</span>
              </p>
              <p className="mt-2 font-medium text-[#F4F4F5] truncate">{email || '—'}</p>
            </div>
            <div className="rounded-[var(--admin-radius-control)] border border-[#232329] bg-[#0F0F12] p-3.5">
              <p className="text-xs text-[#A1A1AA] flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-chip bg-[#E5484D] text-white shrink-0" aria-hidden="true">
                  <Shield className="h-3 w-3" />
                </span>
                <span>{isBn ? 'অনুমোদিত রোল' : 'Authorized Role'}</span>
              </p>
              <p className="mt-2 font-medium text-[#FF4D54]">{getAdminRoleLabel(adminRole, isBn)}</p>
            </div>
            <div className="rounded-[var(--admin-radius-control)] border border-[#232329] bg-[#0F0F12] p-3.5">
              <p className="text-xs text-[#A1A1AA] flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-chip bg-[#30A46C] text-white shrink-0" aria-hidden="true">
                  <Hash className="h-3 w-3" />
                </span>
                <span>User UUID</span>
              </p>
              <p className="mt-2 font-mono text-xs text-[#D4D4D8] truncate">{userId || '—'}</p>
            </div>
          </div>
          <div className="mt-5">
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="admin-primary-btn inline-flex items-center gap-2 px-4 py-2"
            >
              <LogOut className="h-4 w-4" />
              <span>{isBn ? 'লগআউট' : 'Sign Out'}</span>
            </button>
          </div>
        </AdminCard>
      ) : tab === 'access' ? (
        <div className="space-y-4">
          {rolesError && <AdminErrorBanner variant="warning" title={isBn ? 'সেটআপ প্রয়োজন' : 'Setup Required'} message={rolesError} />}
          <AdminCard
            title={isBn ? 'অ্যাডমিন রোল নির্ধারণ (Super Admin)' : 'Assign Admin Role (Super Admin Only)'}
            icon={<UserPlus className="h-3.5 w-3.5" />}
            iconAccent="red"
          >
            <p className="text-xs text-[#71717A] mb-3 leading-relaxed">
              {isBn
                ? 'ব্যবহারকারীর অ্যাকাউন্টটি আগে Supabase Auth-এ নিবন্ধিত থাকতে হবে। এখানে কখনোই পাসওয়ার্ড সংরক্ষণ করা হয় না।'
                : 'Users must already exist via Supabase Auth. No public admin signup exists, and plain passwords are never handled here.'}
            </p>
            <form onSubmit={handleAssignRole} className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <input type="email" className="admin-input" placeholder={isBn ? 'নিবন্ধিত ইমেইল' : 'Registered user email'} value={assignEmail} onChange={(e) => setAssignEmail(e.target.value)} />
              <ModernSelect
                variant="admin"
                ariaLabel={isBn ? 'রোল নির্বাচন' : 'Assign role'}
                value={assignRole}
                onChange={(val) => setAssignRole(val as AdminRole)}
                options={ADMIN_ROLES.map((r) => ({
                  value: r,
                  label: getAdminRoleLabel(r, isBn),
                }))}
                menuMinWidth={190}
              />
              <input className="admin-input" placeholder={isBn ? 'নোট / কারণ' : 'Note / reason'} value={assignNote} onChange={(e) => setAssignNote(e.target.value)} />
              <button type="submit" disabled={busy || !assignEmail.trim()} className="admin-primary-btn inline-flex items-center justify-center gap-1.5 px-3.5 py-2">
                <UserPlus className="h-3.5 w-3.5" />
                <span>{isBn ? 'রোল দিন' : 'Assign Role'}</span>
              </button>
            </form>
          </AdminCard>

          <AdminCard
            title={`${isBn ? 'অনুমোদিত অ্যাডমিনবৃন্দ' : 'Authorized Admins'} (${roles.length})`}
            icon={<Shield className="h-3.5 w-3.5" />}
            iconAccent="blue"
            right={
              <button
                type="button"
                onClick={() => void loadRoles()}
                aria-label={isBn ? 'অ্যাডমিন তালিকা রিফ্রেশ করুন' : 'Refresh authorized admins'}
                className="admin-secondary-btn p-1.5"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingRoles ? 'animate-spin' : ''}`} />
              </button>
            }
          >
            {loadingRoles ? (
              <AdminLoadingRows rows={3} />
            ) : roles.length === 0 ? (
              <AdminEmptyState
                icon={<Shield className="h-4 w-4" />}
                title={isBn ? 'কোনো অ্যাডমিন রোল রেকর্ড নেই' : 'No admin role records found'}
                description={isBn ? 'উপর থেকে নতুন অ্যাডমিন রোল নির্ধারণ করুন।' : 'Assign an authorized admin role using the form above.'}
              />
            ) : (
              <div className="divide-y divide-[#232329]">
                {roles.map((r) => (
                  <div key={r.user_id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-[#F4F4F5] truncate">{r.email || r.user_id}</p>
                      <p className="text-xs text-[#71717A] mt-0.5">
                        <span className={r.is_active ? 'text-[#5DC491]' : 'text-[#F27E82]'}>
                          {r.is_active ? (isBn ? 'সক্রিয়' : 'Active') : (isBn ? 'বাতিল' : 'Revoked')}
                        </span>
                        {r.notes ? ` · ${r.notes}` : ''}
                        {r.created_at ? ` · ${new Date(r.created_at).toLocaleDateString()}` : ''}
                      </p>
                    </div>
                    {r.user_id !== userId ? (
                      <div className="flex items-center gap-2 shrink-0">
                        <ModernSelect
                          variant="admin"
                          disabled={busy}
                          ariaLabel={isBn ? 'রোল পরিবর্তন' : 'Change role'}
                          value={r.admin_role}
                          onChange={(val) => void handleInlineRoleChange(r, val as AdminRole)}
                          options={ADMIN_ROLES.map((roleOpt) => ({
                            value: roleOpt,
                            label: getAdminRoleLabel(roleOpt, isBn),
                          }))}
                          className="w-40 min-h-[32px] py-1 text-xs"
                          menuMinWidth={190}
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => (r.is_active ? setRevokeTarget(r) : void handleConfirmToggleActive(r))}
                          className="admin-secondary-btn px-2.5 py-1.5 whitespace-nowrap"
                        >
                          {r.is_active ? (isBn ? 'বাতিল' : 'Revoke') : (isBn ? 'পুনরুদ্ধার' : 'Restore')}
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs text-[#71717A] shrink-0">
                        {getAdminRoleLabel(r.admin_role, isBn)} ({isBn ? 'আপনি' : 'You'})
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </AdminCard>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <AdminCard
            title={isBn ? 'পাসওয়ার্ড পরিবর্তন' : 'Change Admin Password'}
            icon={<KeyRound className="h-3.5 w-3.5" />}
            iconAccent="amber"
          >
            <form onSubmit={handlePasswordChange} className="space-y-3">
              <div className="relative">
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  className="admin-input pr-10"
                  placeholder={isBn ? 'নতুন পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)' : 'New password (min 8 chars)'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
                <button
                  type="button"
                  aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowNewPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#D4D4D8] hover:text-white transition-colors"
                >
                  {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <div className="relative">
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  className="admin-input pr-10"
                  placeholder={isBn ? 'পাসওয়ার্ড পুনরায় লিখুন' : 'Confirm new password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
                <button
                  type="button"
                  aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowConfirmPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#D4D4D8] hover:text-white transition-colors"
                >
                  {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <p className="text-[11px] text-[#71717A]">
                {newPassword.length > 0 && newPassword.trim().length < 8
                  ? isBn ? 'কমপক্ষে ৮ অক্ষর প্রয়োজন।' : 'Minimum 8 characters required.'
                  : confirmPassword.length > 0 && newPassword !== confirmPassword
                    ? isBn ? 'পাসওয়ার্ড মিলছে না।' : 'Passwords do not match.'
                    : isBn ? 'আপনার পাসওয়ার্ড সরাসরি Supabase Auth-এ আপডেট হবে।' : 'Updated directly via Supabase Auth.'}
              </p>
              <button
                type="submit"
                disabled={busy || newPassword.trim().length < 8 || newPassword !== confirmPassword}
                className="admin-primary-btn inline-flex items-center gap-1.5 px-3.5 py-2"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>{isBn ? 'পাসওয়ার্ড আপডেট' : 'Update Password'}</span>
              </button>
            </form>
          </AdminCard>

          <AdminCard
            title={isBn ? 'সেশন ও পুনরুদ্ধার' : 'Sessions & Recovery'}
            icon={<ShieldAlert className="h-3.5 w-3.5" />}
            iconAccent="red"
          >
            <div className="space-y-2.5">
              <button
                type="button"
                disabled={busy || !email}
                onClick={async () => {
                  if (!email) return;
                  const res = await requestAdminPasswordReset(email);
                  if (res.ok) toast.success(isBn ? 'রিসেট লিংক আপনার ইমেইলে পাঠানো হয়েছে।' : 'Recovery email sent to your admin inbox.');
                  else toast.error(res.error ?? (isBn ? 'ইমেইল পাঠানো ব্যর্থ।' : 'Failed to send reset email.'));
                }}
                className="admin-secondary-btn w-full px-3.5 py-2.5 text-left flex items-center gap-2"
              >
                <Mail className="h-4 w-4 shrink-0 text-[#D4D4D8]" aria-hidden="true" />
                <span className="truncate">{isBn ? `পাসওয়ার্ড রিসেট ইমেইল পাঠান (${email})` : `Send Password Reset Email (${email})`}</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  const res = await signOutOtherSessions();
                  if (res.ok) toast.success(isBn ? 'অন্য সব অ্যাডমিন সেশন লগআউট হয়েছে।' : 'All other admin sessions signed out.');
                  else toast.error(res.error ?? (isBn ? 'সেশন বাতিল ব্যর্থ।' : 'Could not revoke other sessions.'));
                }}
                className="btn-xs w-full rounded-[var(--admin-radius-control)] border border-[#E5484D] bg-[#E5484D] px-3.5 py-2.5 text-white hover:bg-[#EE5B60] text-left flex items-center gap-2 font-medium transition-colors"
              >
                <ShieldAlert className="h-4 w-4 shrink-0 text-white" />
                <span>{isBn ? 'অন্য সব সেশন লগআউট করুন' : 'Sign Out All Other Sessions'}</span>
              </button>
            </div>
          </AdminCard>
        </div>
      )}

      <AdminConfirmDialog
        open={Boolean(revokeTarget)}
        title={isBn ? 'অ্যাডমিন অ্যাক্সেস বাতিল করবেন?' : 'Revoke Admin Access?'}
        description={
          isBn
            ? `${revokeTarget?.email || revokeTarget?.user_id} অ্যাকাউন্টের অ্যাডমিন অনুমতি অবিলম্বে বন্ধ হবে।`
            : `Revoking ${revokeTarget?.email || revokeTarget?.user_id} removes their admin panel access immediately.`
        }
        confirmLabel={isBn ? 'বাতিল করুন' : 'Revoke Access'}
        cancelLabel={isBn ? 'ফিরে যান' : 'Cancel'}
        requireReason
        reasonLabel={isBn ? 'বাতিলের কারণ (অডিট লগ)' : 'Reason (recorded in audit log)'}
        busy={busy}
        onConfirm={(reason) => revokeTarget && void handleConfirmToggleActive(revokeTarget, reason)}
        onCancel={() => setRevokeTarget(null)}
      />
    </div>
  );
};
