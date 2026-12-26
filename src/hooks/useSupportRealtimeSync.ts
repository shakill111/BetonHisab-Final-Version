import { useEffect } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { emitSupportCountsUpdated } from '../utils/supportHelpers';

/**
 * Subscribes to Supabase Realtime postgres_changes on `public.support_tickets`
 * scoped strictly to the signed-in worker's `user_id`, so admin replies and status
 * changes appear immediately while keeping the 60s polling fallback intact.
 */
export function useSupportRealtimeSync(params: {
  userId?: string | null;
  enabled: boolean;
  onEvent?: () => void;
}) {
  const { userId, enabled, onEvent } = params;

  useEffect(() => {
    if (!enabled || !userId || !isSupabaseConfigured || !supabase) return;

    const client = supabase;
    const channelName = `support-tickets-worker-${userId}`;
    const channel = client
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'support_tickets',
          filter: `user_id=eq.${userId}`,
        },
        () => {
          emitSupportCountsUpdated();
          onEvent?.();
        }
      )
      .subscribe();

    return () => {
      try {
        void client.removeChannel(channel);
      } catch {
        // Ignore cleanup errors during unmount/logout
      }
    };
  }, [userId, enabled, onEvent]);
}
