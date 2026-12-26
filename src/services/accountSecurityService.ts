import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { createMySupportTicket } from './supportService';

export interface SecurityActionResult {
  ok: boolean;
  mode?: 'deletion_table' | 'support_ticket_fallback' | 'signed_out_others';
  message?: string;
}

export async function signOutOtherDevices(isDemo?: boolean): Promise<SecurityActionResult> {
  if (isDemo) {
    return {
      ok: false,
      message: 'Demo accounts do not maintain live multi-device cloud sessions.',
    };
  }
  if (!isSupabaseConfigured || !supabase) {
    return {
      ok: false,
      message: 'Cloud authentication is not configured in this environment.',
    };
  }

  try {
    const { error } = await supabase.auth.signOut({ scope: 'others' });
    if (error) {
      return { ok: false, message: error.message };
    }
    return { ok: true, mode: 'signed_out_others' };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Unable to revoke other sessions.',
    };
  }
}

export async function submitAccountDeletionRequest(params: {
  userId: string;
  userEmail?: string | null;
  publicId?: string | null;
  reason?: string;
  isDemo?: boolean;
}): Promise<SecurityActionResult> {
  if (params.isDemo) {
    return {
      ok: false,
      message: 'Demo accounts are temporary and cannot submit a live deletion request.',
    };
  }
  if (!isSupabaseConfigured || !supabase) {
    return {
      ok: false,
      message: 'Cloud database is not configured. Please try again when online.',
    };
  }

  const trimmedReason = (params.reason ?? '').trim().slice(0, 600);

  try {
    const { error } = await supabase.from('account_deletion_requests').insert({
      user_id: params.userId,
      public_id: params.publicId ?? null,
      user_email: (params.userEmail ?? '').trim().toLowerCase(),
      reason: trimmedReason || 'User requested account deletion from profile security panel.',
      status: 'pending',
    });

    if (!error) {
      return { ok: true, mode: 'deletion_table' };
    }

    // If Migration 019 table isn't applied yet, gracefully file a high-priority support ticket
    const fallbackRes = await createMySupportTicket({
      category: 'support',
      priority: 'high',
      subject: 'Account Deletion Request',
      message:
        `I confirm that I want to permanently delete my BetonHisab account and associated personal data.\n` +
        `Public ID: ${params.publicId || 'N/A'}\n` +
        `Reason: ${trimmedReason || 'No reason provided'}`,
      publicId: params.publicId,
      userEmail: params.userEmail,
      isDemo: false,
    });

    if (fallbackRes.ok) {
      return { ok: true, mode: 'support_ticket_fallback' };
    }

    return {
      ok: false,
      message: fallbackRes.message || error.message || 'Unable to submit deletion request.',
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Unable to submit deletion request.',
    };
  }
}
