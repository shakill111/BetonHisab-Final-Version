import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { AdminContextState, AdminRole } from '../types/admin';
import { hasAdminPermission, type AdminPermission } from '../services/adminAuthHelpers';
import { fetchMyAdminContext, recordAdminAuditLog } from '../services/adminService';
import { isTransientAuthError } from '../utils/authSessionHelpers';

interface AdminAuthContextValue extends AdminContextState {
  loading: boolean;
  error: string | null;
  refreshAdminContext: (options?: { silent?: boolean }) => Promise<AdminContextState>;
  can: (permission: AdminPermission) => boolean;
  signOutAdmin: () => Promise<void>;
  signOutOtherSessions: () => Promise<{ ok: boolean; error?: string }>;
  changeAdminPassword: (newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  requestAdminPasswordReset: (email: string) => Promise<{ ok: boolean; error?: string }>;
}

const DEFAULT_STATE: AdminContextState = {
  isAdmin: false,
  adminRole: null,
  isBanned: false,
  email: null,
  userId: null,
  migrationReady: true,
};

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

export const AdminAuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<AdminContextState>(DEFAULT_STATE);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const stateRef = useRef<AdminContextState>(state);
  stateRef.current = state;

  const refreshAdminContext = useCallback(
    async (options?: { silent?: boolean }): Promise<AdminContextState> => {
      const silent = Boolean(options?.silent);
      if (!silent) {
        setLoading(true);
      }
      setError(null);
      try {
        const res = await fetchMyAdminContext();
        if (res.ok && res.data) {
          setState(res.data);
          return res.data;
        }
        // Keep currently verified admin active during silent background refreshes on transient outages.
        if (
          silent &&
          stateRef.current.isAdmin &&
          res.errorCode !== 'UNAUTHORIZED' &&
          isTransientAuthError(res.message)
        ) {
          setError(res.message ?? 'Unable to refresh admin authorization.');
          return stateRef.current;
        }
        setState(DEFAULT_STATE);
        if (res.errorCode !== 'NOT_CONFIGURED') {
          setError(res.message ?? 'Unable to verify admin authorization.');
        }
        return DEFAULT_STATE;
      } catch (err) {
        if (silent && stateRef.current.isAdmin && isTransientAuthError(err)) {
          setError(err instanceof Error ? err.message : 'Unable to refresh admin authorization.');
          return stateRef.current;
        }
        setState(DEFAULT_STATE);
        setError(err instanceof Error ? err.message : 'Unable to verify admin authorization.');
        return DEFAULT_STATE;
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    let active = true;
    const deferredTimers: number[] = [];
    void refreshAdminContext();

    if (!isSupabaseConfigured || !supabase) return;

    const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === 'SIGNED_OUT') {
        setState(DEFAULT_STATE);
        setLoading(false);
        return;
      }
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        const sameVerifiedUser =
          Boolean(session?.user?.id) && stateRef.current.userId === session?.user?.id;
        const shouldSilent =
          sameVerifiedUser &&
          (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED' || event === 'SIGNED_IN');
        // Defer async Supabase check outside the auth callback to avoid lock deadlocks.
        const timerId = window.setTimeout(() => {
          if (!active) return;
          const idx = deferredTimers.indexOf(timerId);
          if (idx >= 0) deferredTimers.splice(idx, 1);
          void refreshAdminContext({ silent: shouldSilent });
        }, 0);
        deferredTimers.push(timerId);
      }
    });

    return () => {
      active = false;
      for (const timerId of deferredTimers) {
        window.clearTimeout(timerId);
      }
      subscription.subscription.unsubscribe();
    };
  }, [refreshAdminContext]);

  const can = useCallback(
    (permission: AdminPermission) => hasAdminPermission(state.adminRole as AdminRole | null, permission),
    [state.adminRole]
  );

  const signOutAdmin = useCallback(async () => {
    if (state.isAdmin) {
      await recordAdminAuditLog({
        action: 'admin_logout',
        targetTable: 'auth.sessions',
        targetId: state.userId ?? '',
        adminEmail: state.email ?? '',
        adminRole: state.adminRole ?? '',
      });
    }
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut();
    }
    setState(DEFAULT_STATE);
  }, [state.adminRole, state.email, state.isAdmin, state.userId]);

  const signOutOtherSessions = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    if (!isSupabaseConfigured || !supabase) {
      return { ok: false, error: 'Supabase is not configured.' };
    }
    const { error: err } = await supabase.auth.signOut({ scope: 'others' });
    if (err) return { ok: false, error: err.message };
    await recordAdminAuditLog({
      action: 'admin_other_sessions_revoked',
      targetTable: 'auth.sessions',
      targetId: state.userId ?? '',
      adminEmail: state.email ?? '',
      adminRole: state.adminRole ?? '',
    });
    return { ok: true };
  }, [state.adminRole, state.email, state.userId]);

  const changeAdminPassword = useCallback(
    async (newPassword: string): Promise<{ ok: boolean; error?: string }> => {
      if (!isSupabaseConfigured || !supabase) {
        return { ok: false, error: 'Supabase is not configured.' };
      }
      if (newPassword.trim().length < 8) {
        return { ok: false, error: 'Password must be at least 8 characters.' };
      }
      const { error: err } = await supabase.auth.updateUser({ password: newPassword });
      if (err) return { ok: false, error: err.message };
      await recordAdminAuditLog({
        action: 'admin_password_changed',
        targetTable: 'auth.users',
        targetId: state.userId ?? '',
        adminEmail: state.email ?? '',
        adminRole: state.adminRole ?? '',
      });
      return { ok: true };
    },
    [state.adminRole, state.email, state.userId]
  );

  const requestAdminPasswordReset = useCallback(
    async (email: string): Promise<{ ok: boolean; error?: string }> => {
      if (!isSupabaseConfigured || !supabase) {
        return { ok: false, error: 'Supabase is not configured.' };
      }
      const redirectTo =
        typeof window !== 'undefined' ? `${window.location.origin}/login?mode=recovery` : undefined;
      const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo });
      if (err) return { ok: false, error: err.message };
      await recordAdminAuditLog({
        action: 'admin_password_reset_requested',
        targetTable: 'auth.users',
        targetId: email.trim(),
        adminEmail: state.email ?? '',
        adminRole: state.adminRole ?? '',
      });
      return { ok: true };
    },
    [state.adminRole, state.email]
  );

  const value = useMemo<AdminAuthContextValue>(
    () => ({
      ...state,
      loading,
      error,
      refreshAdminContext,
      can,
      signOutAdmin,
      signOutOtherSessions,
      changeAdminPassword,
      requestAdminPasswordReset,
    }),
    [
      state,
      loading,
      error,
      refreshAdminContext,
      can,
      signOutAdmin,
      signOutOtherSessions,
      changeAdminPassword,
      requestAdminPasswordReset,
    ]
  );

  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>;
};

export function useAdminAuth(): AdminAuthContextValue {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) {
    throw new Error('useAdminAuth must be used inside AdminAuthProvider');
  }
  return ctx;
}
