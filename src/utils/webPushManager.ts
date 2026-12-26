import { isSupabaseConfigured, supabase } from '../lib/supabase';

export type WebPushStatus =
  | 'unsupported'
  | 'vapid_missing'
  | 'permission_denied'
  | 'ready_unsubscribed'
  | 'subscribed'
  | 'error';

export interface WebPushState {
  status: WebPushStatus;
  permission: NotificationPermission | 'unsupported';
  endpoint?: string | null;
  syncedToCloud: boolean;
  message?: string;
}

const VAPID_PUBLIC_KEY = (import.meta.env.VITE_VAPID_PUBLIC_KEY ?? '').trim();

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isWebPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function isVapidConfigured(): boolean {
  return VAPID_PUBLIC_KEY.length > 20;
}

export async function getWebPushState(): Promise<WebPushState> {
  if (!isWebPushSupported()) {
    return {
      status: 'unsupported',
      permission: 'unsupported',
      syncedToCloud: false,
    };
  }

  const permission = Notification.permission;
  if (permission === 'denied') {
    return { status: 'permission_denied', permission, syncedToCloud: false };
  }

  if (!isVapidConfigured()) {
    return { status: 'vapid_missing', permission, syncedToCloud: false };
  }

  try {
    const registration = await navigator.serviceWorker.ready;
    const sub = await registration.pushManager.getSubscription();
    if (sub) {
      return {
        status: 'subscribed',
        permission,
        endpoint: sub.endpoint,
        syncedToCloud: true,
      };
    }
    return { status: 'ready_unsubscribed', permission, syncedToCloud: false };
  } catch (err) {
    return {
      status: 'error',
      permission,
      syncedToCloud: false,
      message: err instanceof Error ? err.message : 'Unable to check push status',
    };
  }
}

export async function subscribeToWebPush(params: {
  userId?: string | null;
  isDemo?: boolean;
}): Promise<WebPushState> {
  if (!isWebPushSupported()) {
    return { status: 'unsupported', permission: 'unsupported', syncedToCloud: false };
  }
  if (!isVapidConfigured()) {
    // Still allow user to grant standard notification permission for in-app reminders
    if (Notification.permission === 'default') {
      try {
        await Notification.requestPermission();
      } catch {
        // Ignore
      }
    }
    return {
      status: 'vapid_missing',
      permission: Notification.permission,
      syncedToCloud: false,
    };
  }

  try {
    const permission =
      Notification.permission === 'granted'
        ? 'granted'
        : await Notification.requestPermission();

    if (permission !== 'granted') {
      return { status: 'permission_denied', permission, syncedToCloud: false };
    }

    const registration = await navigator.serviceWorker.ready;
    let sub = await registration.pushManager.getSubscription();
    if (!sub) {
      const appServerKey = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);
      sub = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey.buffer as ArrayBuffer,
      });
    }

    const json = sub.toJSON();
    let syncedToCloud = false;

    if (
      !params.isDemo &&
      params.userId &&
      isSupabaseConfigured &&
      supabase &&
      json.endpoint &&
      json.keys?.p256dh &&
      json.keys?.auth
    ) {
      const { error } = await supabase.from('push_subscriptions').upsert(
        {
          user_id: params.userId,
          endpoint: json.endpoint,
          p256dh: json.keys.p256dh,
          auth: json.keys.auth,
          user_agent: navigator.userAgent.slice(0, 280),
          is_active: true,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,endpoint' }
      );
      syncedToCloud = !error;
    }

    return {
      status: 'subscribed',
      permission,
      endpoint: sub.endpoint,
      syncedToCloud,
    };
  } catch (err) {
    return {
      status: 'error',
      permission: Notification.permission,
      syncedToCloud: false,
      message: err instanceof Error ? err.message : 'Push subscription failed',
    };
  }
}

export async function unsubscribeFromWebPush(params: {
  userId?: string | null;
  isDemo?: boolean;
}): Promise<WebPushState> {
  if (!isWebPushSupported()) {
    return { status: 'unsupported', permission: 'unsupported', syncedToCloud: false };
  }
  try {
    const registration = await navigator.serviceWorker.ready;
    const sub = await registration.pushManager.getSubscription();
    const endpoint = sub?.endpoint ?? null;
    if (sub) {
      await sub.unsubscribe();
    }
    if (endpoint && !params.isDemo && params.userId && isSupabaseConfigured && supabase) {
      await supabase
        .from('push_subscriptions')
        .update({ is_active: false, updated_at: new Date().toISOString() })
        .eq('user_id', params.userId)
        .eq('endpoint', endpoint);
    }
    return {
      status: isVapidConfigured() ? 'ready_unsubscribed' : 'vapid_missing',
      permission: Notification.permission,
      syncedToCloud: false,
    };
  } catch (err) {
    return {
      status: 'error',
      permission: Notification.permission,
      syncedToCloud: false,
      message: err instanceof Error ? err.message : 'Unable to unsubscribe',
    };
  }
}
