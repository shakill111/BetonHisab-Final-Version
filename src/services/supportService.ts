import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { SupportTicket, SupportTicketCategory, SupportTicketPriority } from '../types/admin';
import {
  computeWorkerUnreadSummary,
  getWorkerSeenRepliesMap,
  validateSupportTicketInput,
  type WorkerUnreadSummary,
} from '../utils/supportHelpers';

export interface SupportServiceResult<T> {
  ok: boolean;
  data?: T;
  errorCode?:
    | 'NOT_CONFIGURED'
    | 'DEMO_MODE'
    | 'UNAUTHENTICATED'
    | 'MIGRATION_REQUIRED'
    | 'VALIDATION_ERROR'
    | 'ERROR';
  message?: string;
}

function isMissingTableError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = String(err.message ?? '').toLowerCase();
  return err.code === '42P01' || err.code === 'PGRST205' || msg.includes('support_tickets');
}

export async function fetchMySupportTickets(params?: {
  isDemo?: boolean;
}): Promise<SupportServiceResult<SupportTicket[]>> {
  if (params?.isDemo) {
    return {
      ok: true,
      data: [],
      errorCode: 'DEMO_MODE',
    };
  }
  if (!isSupabaseConfigured || !supabase) {
    return {
      ok: false,
      errorCode: 'NOT_CONFIGURED',
      message: 'Cloud database is not configured in this environment.',
    };
  }

  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const uid = sessionData?.session?.user?.id;
    if (!uid) {
      return {
        ok: false,
        errorCode: 'UNAUTHENTICATED',
        message: 'Please sign in to view your submitted tickets.',
      };
    }

    const { data, error } = await supabase
      .from('support_tickets')
      .select(
        'id, user_id, public_id, user_email, category, subject, message, status, priority, admin_response, resolved_by, resolved_at, created_at, updated_at'
      )
      .eq('user_id', uid)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) {
      if (isMissingTableError(error)) {
        return {
          ok: false,
          errorCode: 'MIGRATION_REQUIRED',
          message: 'Support ticket system is being initialized (Migration 018 required).',
        };
      }
      return { ok: false, errorCode: 'ERROR', message: error.message };
    }

    return { ok: true, data: (data ?? []) as SupportTicket[] };
  } catch (err) {
    return {
      ok: false,
      errorCode: 'ERROR',
      message: err instanceof Error ? err.message : 'Unable to load support tickets.',
    };
  }
}

export async function createMySupportTicket(input: {
  category: SupportTicketCategory;
  priority: SupportTicketPriority;
  subject: string;
  message: string;
  publicId?: string | null;
  userEmail?: string | null;
  isDemo?: boolean;
}): Promise<SupportServiceResult<SupportTicket>> {
  if (input.isDemo) {
    return {
      ok: false,
      errorCode: 'DEMO_MODE',
      message: 'Demo accounts cannot send tickets to the live support team.',
    };
  }

  const validation = validateSupportTicketInput({
    category: input.category,
    priority: input.priority,
    subject: input.subject,
    message: input.message,
  });

  if (!validation.ok || !validation.sanitized) {
    return {
      ok: false,
      errorCode: 'VALIDATION_ERROR',
      message: 'Please enter a valid subject and detailed message.',
    };
  }

  if (!isSupabaseConfigured || !supabase) {
    return {
      ok: false,
      errorCode: 'NOT_CONFIGURED',
      message: 'Cloud database is not configured in this environment.',
    };
  }

  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const authUser = sessionData?.session?.user;
    if (!authUser?.id) {
      return {
        ok: false,
        errorCode: 'UNAUTHENTICATED',
        message: 'Please sign in with a real account to submit a request.',
      };
    }

    const row = {
      user_id: authUser.id,
      public_id: input.publicId ?? null,
      user_email: (input.userEmail || authUser.email || '').trim().toLowerCase(),
      category: validation.sanitized.category,
      priority: validation.sanitized.priority,
      subject: validation.sanitized.subject,
      message: validation.sanitized.message,
      status: 'new',
    };

    const { data, error } = await supabase
      .from('support_tickets')
      .insert(row)
      .select(
        'id, user_id, public_id, user_email, category, subject, message, status, priority, admin_response, resolved_by, resolved_at, created_at, updated_at'
      )
      .single();

    if (error) {
      if (isMissingTableError(error)) {
        return {
          ok: false,
          errorCode: 'MIGRATION_REQUIRED',
          message: 'Support ticket system requires Migration 018 in Supabase.',
        };
      }
      return { ok: false, errorCode: 'ERROR', message: error.message };
    }

    return { ok: true, data: data as SupportTicket };
  } catch (err) {
    return {
      ok: false,
      errorCode: 'ERROR',
      message: err instanceof Error ? err.message : 'Failed to submit your request.',
    };
  }
}

export async function fetchMySupportUnreadSummary(params?: {
  userId?: string | null;
  isDemo?: boolean;
}): Promise<WorkerUnreadSummary> {
  const empty: WorkerUnreadSummary = {
    unreadReplies: 0,
    unreadUpdates: 0,
    totalUnread: 0,
    unreadReplyIds: [],
    unreadUpdateIds: [],
  };

  if (params?.isDemo || !isSupabaseConfigured || !supabase) return empty;

  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const uid = params?.userId || sessionData?.session?.user?.id;
    if (!uid) return empty;

    const { data, error } = await supabase
      .from('support_tickets')
      .select('id, status, admin_response, updated_at')
      .eq('user_id', uid)
      .order('updated_at', { ascending: false })
      .limit(100);

    if (error || !data) return empty;
    const seenMap = getWorkerSeenRepliesMap(uid);
    return computeWorkerUnreadSummary(
      data as Array<{
        id: string;
        status: SupportTicket['status'];
        admin_response?: string | null;
        updated_at?: string | null;
      }>,
      seenMap
    );
  } catch {
    return empty;
  }
}

export async function fetchMySupportTicketsForNotifications(params?: {
  userId?: string | null;
  isDemo?: boolean;
}): Promise<
  Array<{
    id: string;
    category: SupportTicketCategory;
    subject: string;
    status: SupportTicket['status'];
    admin_response: string;
    created_at: string;
    updated_at: string;
  }>
> {
  if (params?.isDemo || !isSupabaseConfigured || !supabase) return [];

  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const uid = params?.userId || sessionData?.session?.user?.id;
    if (!uid) return [];

    const { data, error } = await supabase
      .from('support_tickets')
      .select('id, category, subject, status, admin_response, created_at, updated_at')
      .eq('user_id', uid)
      .order('updated_at', { ascending: false })
      .limit(50);

    if (error || !data) return [];
    return data as Array<{
      id: string;
      category: SupportTicketCategory;
      subject: string;
      status: SupportTicket['status'];
      admin_response: string;
      created_at: string;
      updated_at: string;
    }>;
  } catch {
    return [];
  }
}

export interface UploadedSupportAttachment {
  name: string;
  path: string;
  signedUrl?: string | null;
}

/**
 * Uploads compressed screenshot blobs to the `support-attachments` Storage bucket
 * under `<uid>/<ticketId>/<filename>`. Gracefully returns an empty list with
 * `bucketUnavailable: true` if Migration 019 has not been applied yet.
 */
export async function uploadSupportAttachments(params: {
  ticketId: string;
  files: ReadonlyArray<{ name: string; blob: Blob; contentType: string }>;
  isDemo?: boolean;
}): Promise<{
  uploaded: UploadedSupportAttachment[];
  failedCount: number;
  bucketUnavailable: boolean;
}> {
  if (params.isDemo || !isSupabaseConfigured || !supabase || params.files.length === 0) {
    return { uploaded: [], failedCount: 0, bucketUnavailable: false };
  }

  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const uid = sessionData?.session?.user?.id;
    if (!uid) {
      return { uploaded: [], failedCount: params.files.length, bucketUnavailable: false };
    }

    const uploaded: UploadedSupportAttachment[] = [];
    let failedCount = 0;
    let bucketUnavailable = false;

    for (let i = 0; i < Math.min(3, params.files.length); i++) {
      const f = params.files[i];
      const safeName = (f.name || `screenshot_${i + 1}.jpg`)
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .slice(0, 60);
      const path = `${uid}/${params.ticketId}/${Date.now()}_${i}_${safeName}`;
      const { error } = await supabase.storage
        .from('support-attachments')
        .upload(path, f.blob, {
          contentType: f.contentType || 'image/jpeg',
          upsert: false,
        });

      if (error) {
        const msg = String(error.message || '').toLowerCase();
        if (msg.includes('bucket') || msg.includes('not found')) {
          bucketUnavailable = true;
          break;
        }
        failedCount += 1;
        continue;
      }

      const { data: signed } = await supabase.storage
        .from('support-attachments')
        .createSignedUrl(path, 60 * 60 * 24 * 7);

      uploaded.push({
        name: safeName,
        path,
        signedUrl: signed?.signedUrl ?? null,
      });
    }

    return { uploaded, failedCount, bucketUnavailable };
  } catch {
    return { uploaded: [], failedCount: params.files.length, bucketUnavailable: true };
  }
}

