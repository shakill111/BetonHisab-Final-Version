import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound, LogOut, RefreshCw, ShieldAlert, UserPlus } from 'lucide-react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AdminCard,
  AdminErrorBanner,
  AdminLoadingRows,
  AdminPageHeader,
} from '../../components/admin/AdminUI';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useApp } from '../../context/AppContext';
import { ADMIN_ROLES, getAdminRoleLabel } from '../../services/adminAuthHelpers';
import { assignAdminRoleByEmail, fetchAdminRoleRecords } from '../../services/adminService';
import type { AdminRole, AdminRoleRecord } from '../../types/admin';

type AccountTab = 'profile' | 'access' | 'security';

export const AdminAccountPage: React.FC<{ initialTab?: AccountTab }> = ({ initialTab = 'profile' }) => {
  const { i18n } = useTranslation();
  const isBn = i18n.language === 'bn';
  const navigate = useNavigate();
  const {
    email,
    userId,
    adminRole,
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

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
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
    else setRolesError(res.message ?? 'Apply Migration 018 to manage multi-role admin access.');
    setLoadingRoles(false);
  }, [can]);

  useEffect(() => {
    if (tab === 'access') void loadRoles();
  }, [loadRoles, tab]);

  const handleAssignRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignEmail.trim()) return;
    setBusy(true);
    const res = await assignAdminRoleByEmail({
      email: assignEmail,
      adminRole: assignRole,
      notes: assignNote,
      isActive: true,
      meta: { adminEmail: email ?? '', adminRole: adminRole ?? '' },
    });
    setBusy(false);
    if (res.ok) {
      toast.success('Admin role saved.');
      setAssignEmail('');
      setAssignNote('');
      void loadRoles();
    } else toast.error(res.message ?? 'Could not assign role.');
  };

  const handleToggleRoleActive = async (rec: AdminRoleRecord) => {
    if (!rec.email || rec.user_id === userId) return;
    const res = await assignAdminRoleByEmail({
      email: rec.email,
      adminRole: rec.admin_role,
      notes: rec.notes || 'Status toggled by super_admin',
      isActive: !rec.is_active,
      meta: { adminEmail: email ?? '', adminRole: adminRole ?? '' },
    });
    if (res.ok) void loadRoles();
    else toast.error(res.message ?? 'Failed to update role.');
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error('Password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('Passwords do not match.');
      return;
    }
    setBusy(true);
    const res = await changeAdminPassword(newPassword);
    setBusy(false);
    if (res.ok) {
      setNewPassword('');
      setConfirmPassword('');
      toast.success(isBn ? 'অ্যাডমিন পাসওয়ার্ড আপডেট হয়েছে' : 'Admin password updated.');
    } else toast.error(res.error ?? 'Failed to change password.');
  };

  const handleLogout = async () => {
    await signOutAdmin();
    await signOutApp();
    navigate('/login', { replace: true });
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title={isBn ? 'অ্যাডমিন অ্যাকাউন্ট ও অ্যাক্সেস' : 'Admin Account & Access'}
        description={
          isBn
            ? 'অ্যাডমিন প্রোফাইল, RBAC রোল ব্যবস্থাপনা, পাসওয়ার্ড পরিবর্তন ও সেশন নিয়ন্ত্রণ।'
            : 'Manage your authorized admin credentials, active sessions, and least-privilege role assignments.'
        }
      />

      <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-[#101216] border border-[#242830] w-fit">
        {([
          { id: 'profile', label: isBn ? 'প্রোফাইল' : 'Profile' },
          ...(can('manage_admin_roles') ? [{ id: 'access', label: isBn ? 'অ্যাডমিন অ্যাক্সেস' : 'RBAC Roles' }] : []),
          { id: 'security', label: isBn ? 'পাসওয়ার্ড ও সেশন' : 'Password & Security' },
        ] as Array<{ id: AccountTab; label: string }>).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === item.id ? 'bg-[#FF303B] text-white' : 'text-[#A7ADB7] hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'profile' ? (
        <AdminCard title={isBn ? 'বর্তমান অ্যাডমিন পরিচয়' : 'Current Admin Session'}>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
            <div className="rounded-xl border border-[#242830] bg-[#101216] p-4">
              <p className="text-xs text-[#767D89]">Email</p>
              <p className="mt-1 font-semibold text-white truncate">{email || '—'}</p>
            </div>
            <div className="rounded-xl border border-[#242830] bg-[#101216] p-4">
              <p className="text-xs text-[#767D89]">Authorized Role</p>
              <p className="mt-1 font-semibold text-[#FF303B]">{getAdminRoleLabel(adminRole, isBn)}</p>
            </div>
            <div className="rounded-xl border border-[#242830] bg-[#101216] p-4">
              <p className="text-xs text-[#767D89]">User UUID</p>
              <p className="mt-1 font-mono text-xs text-[#A7ADB7] truncate">{userId || '—'}</p>
            </div>
          </div>
          <div className="mt-5">
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-2 rounded-xl bg-[#FF303B] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#FF1744]"
            >
              <LogOut className="h-4 w-4" />
              <span>{isBn ? 'লগআউট' : 'Sign Out'}</span>
            </button>
          </div>
        </AdminCard>
      ) : tab === 'access' ? (
        <div className="space-y-5">
          {rolesError && <AdminErrorBanner variant="warning" title="Setup Required" message={rolesError} />}
          <AdminCard title="Assign Admin Role (Super Admin Only)">
            <p className="text-xs text-[#A7ADB7] mb-3">
              Users must already exist via Supabase Auth. No public admin signup exists, and plain passwords are never handled here.
            </p>
            <form onSubmit={handleAssignRole} className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <input type="email" className="admin-input" placeholder="Registered user email" value={assignEmail} onChange={(e) => setAssignEmail(e.target.value)} />
              <select className="admin-input" value={assignRole} onChange={(e) => setAssignRole(e.target.value as AdminRole)}>
                {ADMIN_ROLES.map((r) => (
                  <option key={r} value={r}>{getAdminRoleLabel(r, false)}</option>
                ))}
              </select>
              <input className="admin-input" placeholder="Note / reason" value={assignNote} onChange={(e) => setAssignNote(e.target.value)} />
              <button type="submit" disabled={busy} className="admin-primary-btn inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold">
                <UserPlus className="h-4 w-4" />
                <span>Assign Role</span>
              </button>
            </form>
          </AdminCard>

          <AdminCard
            title={`Authorized Admins (${roles.length})`}
            right={
              <button type="button" onClick={() => void loadRoles()} className="rounded-lg border border-[#2C313B] p-1.5 text-[#A7ADB7] hover:text-white">
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            }
          >
            {loadingRoles ? (
              <AdminLoadingRows rows={3} />
            ) : (
              <div className="divide-y divide-[#242830]">
                {roles.map((r) => (
                  <div key={r.user_id} className="py-3 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-white">{r.email || r.user_id}</p>
                      <p className="text-xs text-[#767D89]">{getAdminRoleLabel(r.admin_role, false)} · {r.is_active ? 'Active' : 'Revoked'}</p>
                    </div>
                    {r.user_id !== userId && (
                      <button
                        type="button"
                        onClick={() => void handleToggleRoleActive(r)}
                        className="rounded-lg border border-[#2C313B] px-3 py-1.5 text-xs font-semibold text-white hover:border-[#FF303B]/50"
                      >
                        {r.is_active ? 'Revoke' : 'Restore'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </AdminCard>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <AdminCard title={isBn ? 'পাসওয়ার্ড পরিবর্তন' : 'Change Admin Password'}>
            <form onSubmit={handlePasswordChange} className="space-y-3">
              <input type="password" className="admin-input" placeholder="New password (min 8 chars)" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
              <input type="password" className="admin-input" placeholder="Confirm new password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
              <button type="submit" disabled={busy} className="admin-primary-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold">
                <KeyRound className="h-3.5 w-3.5" />
                <span>Update Password</span>
              </button>
            </form>
          </AdminCard>

          <AdminCard title={isBn ? 'সেশন ও পুনরুদ্ধার' : 'Sessions & Recovery'}>
            <div className="space-y-3">
              <button
                type="button"
                disabled={busy || !email}
                onClick={async () => {
                  if (!email) return;
                  const res = await requestAdminPasswordReset(email);
                  if (res.ok) toast.success('Recovery email sent to your admin inbox.');
                  else toast.error(res.error ?? 'Failed to send reset email.');
                }}
                className="w-full rounded-xl border border-[#2C313B] bg-[#101216] px-4 py-2.5 text-sm font-semibold text-white hover:border-[#FF303B]/50 text-left"
              >
                Send Password Reset Email ({email})
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  const res = await signOutOtherSessions();
                  if (res.ok) toast.success('All other admin sessions signed out.');
                  else toast.error(res.error ?? 'Could not revoke other sessions.');
                }}
                className="w-full rounded-xl border border-[#FF303B]/35 bg-[#FF303B]/10 px-4 py-2.5 text-sm font-semibold text-[#FF6B73] hover:bg-[#FF303B]/18 text-left flex items-center gap-2"
              >
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>Sign Out All Other Sessions</span>
              </button>
            </div>
          </AdminCard>
        </div>
      )}
    </div>
  );
};
