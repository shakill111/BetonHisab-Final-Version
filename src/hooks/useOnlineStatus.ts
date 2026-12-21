import { useEffect, useState } from 'react';
import {
  type ConnectionState,
  evaluateConnectionState,
  getNetworkHealthSnapshot,
  recordCloudSuccess,
  subscribeNetworkHealth,
} from '../utils/pwaLifecycle';

export interface ConnectionStatusInfo {
  browserOnline: boolean;
  supabaseUnreachable: boolean;
  state: ConnectionState;
}

export function useConnectionStatus(): ConnectionStatusInfo {
  const [browserOnline, setBrowserOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [supabaseUnreachable, setSupabaseUnreachable] = useState(
    () => getNetworkHealthSnapshot().supabaseUnreachable
  );

  useEffect(() => {
    const handleOnline = () => {
      setBrowserOnline(true);
      // Clear previous outage flag so next real request can re-verify connectivity honestly.
      recordCloudSuccess();
    };
    const handleOffline = () => setBrowserOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    const unsubHealth = subscribeNetworkHealth(() => {
      setSupabaseUnreachable(getNetworkHealthSnapshot().supabaseUnreachable);
    });

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      unsubHealth();
    };
  }, []);

  return {
    browserOnline,
    supabaseUnreachable,
    state: evaluateConnectionState({ browserOnline, supabaseUnreachable }),
  };
}

export function useOnlineStatus(): boolean {
  return useConnectionStatus().browserOnline;
}
