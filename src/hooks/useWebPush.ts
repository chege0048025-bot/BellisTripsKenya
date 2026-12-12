import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import { APP_INSTALLED_EVENT, NOTIF_PERMISSION_EVENT } from './usePWAInstall';

const PUSH_PREF_CHANGED_EVENT = 'bellis:push-pref-changed';

function pushPauseKey(userId: string): string {
  return `bellis_webpush_paused:${userId}`;
}

export function isBrowserPushPaused(userId: string | null): boolean {
  if (!userId || typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(pushPauseKey(userId)) === 'true';
  } catch {
    return false;
  }
}

function setBrowserPushPaused(userId: string, paused: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (paused) {
      window.localStorage.setItem(pushPauseKey(userId), 'true');
    } else {
      window.localStorage.removeItem(pushPauseKey(userId));
    }
    window.dispatchEvent(new CustomEvent(PUSH_PREF_CHANGED_EVENT, { detail: { userId, paused } }));
  } catch {
    // Ignore storage restriction
  }
}

async function getSwRegistrationSafe(timeoutMs = 2500): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (existing) return existing;
    const readyPromise = navigator.serviceWorker.ready.then((reg) => reg).catch(() => null);
    const timeoutPromise = new Promise<null>((resolve) => {
      window.setTimeout(() => resolve(null), timeoutMs);
    });
    return await Promise.race([readyPromise, timeoutPromise]);
  } catch {
    return null;
  }
}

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

export interface WebPushState {
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
  subscribed: boolean;
  isPaused: boolean;
  deviceCount: number;
  channelMode: 'web_push' | 'browser_realtime' | 'blocked' | 'inactive' | 'unsupported';
  busy: boolean;
  error: string | null;
  lastTestMessage: string | null;
  enablePush: () => Promise<boolean>;
  disablePush: () => Promise<void>;
  togglePush: () => Promise<boolean>;
  sendTestPush: () => Promise<void>;
}

export function useWebPush(userId: string | null): WebPushState {
  const [supported] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return 'Notification' in window;
  });
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });
  const [subscribed, setSubscribed] = useState(false);
  const [isPaused, setIsPaused] = useState<boolean>(() => isBrowserPushPaused(userId));
  const [hasSwPushSub, setHasSwPushSub] = useState(false);
  const [deviceCount, setDeviceCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastTestMessage, setLastTestMessage] = useState<string | null>(null);

  const registerVapidOnBackend = useCallback(async (uid: string): Promise<boolean> => {
    if (!('PushManager' in window)) return false;
    try {
      const { publicKey } = await apiRequest<{ publicKey: string }>('/api/push/vapid-public-key');
      const reg = await getSwRegistrationSafe(2500);
      if (!reg?.pushManager) return false;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
        });
      }
      const json = sub.toJSON();
      if (json.endpoint && json.keys?.p256dh && json.keys?.auth) {
        const res = await apiRequest<{ subscribed: boolean; deviceCount: number }>(
          '/api/push/subscribe',
          {
            method: 'POST',
            body: JSON.stringify({
              endpoint: json.endpoint,
              keys: {
                p256dh: json.keys.p256dh,
                auth: json.keys.auth,
              },
            }),
          }
        );
        setDeviceCount(res.deviceCount);
        setHasSwPushSub(true);
        void uid;
        return true;
      }
    } catch {
      // Browser PushManager may be restricted in embedded preview iframes; local Notification + WS remains active
    }
    return false;
  }, []);

  const syncSubscriptionStatus = useCallback(async () => {
    const currentPerm =
      typeof window !== 'undefined' && 'Notification' in window
        ? Notification.permission
        : 'unsupported';
    setPermission(currentPerm);

    const paused = isBrowserPushPaused(userId);
    setIsPaused(paused);

    if (!supported) {
      setSubscribed(false);
      setHasSwPushSub(false);
      setDeviceCount(0);
      return;
    }

    if (!userId) {
      // Guest device can still hold granted browser notifications prior to login
      setSubscribed(currentPerm === 'granted');
      setHasSwPushSub(false);
      setDeviceCount(0);
      return;
    }

    try {
      const serverStats = await apiRequest<{
        publicKey: string;
        deviceCount: number;
        webPushEnabled: boolean;
      }>('/api/push/vapid-public-key');
      setDeviceCount(serverStats.deviceCount);

      let activeSwPush = false;
      if ('PushManager' in window && currentPerm === 'granted') {
        const reg = await getSwRegistrationSafe(1200);
        if (reg?.pushManager) {
          const existing = await reg.pushManager.getSubscription();
          activeSwPush = Boolean(existing);
          // Auto-link VAPID Web Push once permission is already granted & user is signed in
          if (!paused && (!existing || serverStats.deviceCount === 0)) {
            const linked = await registerVapidOnBackend(userId);
            if (linked) activeSwPush = true;
          }
        }
      }
      setHasSwPushSub(activeSwPush);

      if (paused || currentPerm !== 'granted') {
        setSubscribed(false);
      } else {
        setSubscribed(activeSwPush || serverStats.deviceCount > 0 || currentPerm === 'granted');
      }
    } catch {
      setSubscribed(!paused && currentPerm === 'granted');
    }
  }, [supported, userId, registerVapidOnBackend]);

  useEffect(() => {
    void syncSubscriptionStatus();
  }, [syncSubscriptionStatus]);

  useEffect(() => {
    const onSync = () => {
      void syncSubscriptionStatus();
    };
    window.addEventListener(PUSH_PREF_CHANGED_EVENT, onSync);
    window.addEventListener(NOTIF_PERMISSION_EVENT, onSync);
    window.addEventListener(APP_INSTALLED_EVENT, onSync);

    let permStatus: PermissionStatus | null = null;
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'notifications' as PermissionName })
        .then((status) => {
          permStatus = status;
          status.onchange = onSync;
        })
        .catch(() => {});
    }

    return () => {
      window.removeEventListener(PUSH_PREF_CHANGED_EVENT, onSync);
      window.removeEventListener(NOTIF_PERMISSION_EVENT, onSync);
      window.removeEventListener(APP_INSTALLED_EVENT, onSync);
      if (permStatus) {
        permStatus.onchange = null;
      }
    };
  }, [syncSubscriptionStatus]);

  const enablePush = useCallback(async (): Promise<boolean> => {
    if (!supported) {
      setError('This browser does not support desktop or mobile push notifications.');
      return false;
    }

    setBusy(true);
    setError(null);
    setLastTestMessage(null);
    try {
      const nextPermission = await Notification.requestPermission();
      setPermission(nextPermission);
      window.dispatchEvent(
        new CustomEvent(NOTIF_PERMISSION_EVENT, { detail: { permission: nextPermission } })
      );

      if (nextPermission !== 'granted') {
        setSubscribed(false);
        setError(
          nextPermission === 'denied'
            ? 'Notifications are blocked in your browser site settings. Allow notifications in the address bar lock icon and retry.'
            : 'Notification permission request was dismissed.'
        );
        return false;
      }

      if (!userId) {
        setSubscribed(true);
        setLastTestMessage(
          'Device notifications enabled! Sign in anytime to sync encrypted background push.'
        );
        try {
          const reg = await getSwRegistrationSafe(1000);
          const welcomeOpts = {
            body: 'Live order tracking, kitchen updates, and campus alerts are now active.',
            icon: '/pwa-192x192.png',
            badge: '/pwa-192x192.png',
            tag: 'bellis-alerts-enabled',
            renotify: true,
            vibrate: [140, 60, 160],
            data: { url: '/?tab=notifications' },
          };
          if (reg) {
            await reg.showNotification('BellisTrips Live Alerts Activated', welcomeOpts);
          } else {
            new Notification('BellisTrips Live Alerts Activated', welcomeOpts);
          }
        } catch {
          // Ignore preview restriction
        }
        return true;
      }

      setBrowserPushPaused(userId, false);
      setIsPaused(false);

      const registeredVapidPush = await registerVapidOnBackend(userId);
      setSubscribed(true);
      setLastTestMessage(
        registeredVapidPush
          ? 'Native Web Push active — alerts work even when this app is closed.'
          : 'Browser & live WebSocket alerts active — no external push keys required.'
      );
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to activate push notifications.');
      return false;
    } finally {
      setBusy(false);
    }
  }, [supported, userId, registerVapidOnBackend]);

  const disablePush = useCallback(async () => {
    if (!userId) return;
    setBusy(true);
    setError(null);
    setLastTestMessage(null);
    try {
      setBrowserPushPaused(userId, true);
      setIsPaused(true);

      let endpoint: string | undefined;
      if ('PushManager' in window) {
        const reg = await getSwRegistrationSafe(1200);
        if (reg?.pushManager) {
          const sub = await reg.pushManager.getSubscription();
          if (sub) {
            endpoint = sub.endpoint;
            await sub.unsubscribe();
          }
        }
      }
      const res = await apiRequest<{ deviceCount: number }>('/api/push/unsubscribe', {
        method: 'DELETE',
        body: JSON.stringify({ endpoint }),
      });
      setDeviceCount(res.deviceCount);
      setHasSwPushSub(false);
      setSubscribed(false);
      setLastTestMessage('Device push alerts paused for this browser.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to pause device push.');
    } finally {
      setBusy(false);
    }
  }, [userId]);

  const togglePush = useCallback(async (): Promise<boolean> => {
    if (subscribed) {
      await disablePush();
      return false;
    }
    return enablePush();
  }, [subscribed, disablePush, enablePush]);

  const sendTestPush = useCallback(async () => {
    if (!userId) return;
    setBusy(true);
    setError(null);
    setLastTestMessage(null);
    try {
      const res = await apiRequest<{
        ok: boolean;
        inAppSent: boolean;
        notification?: { id: string; title: string; message: string; link_tab?: string | null };
        webPushAttempted: number;
        webPushDelivered: number;
      }>('/api/push/test', { method: 'POST' });

      if (supported && Notification.permission === 'granted' && !isBrowserPushPaused(userId)) {
        const tag = res.notification?.id ? `bellis-ntf-${res.notification.id}` : 'bellis-live-test';
        const title = res.notification?.title ?? 'BellisTrips Live Alert Test';
        const body =
          res.notification?.message ??
          'Instant browser + WebSocket notifications are active on your device.';
        try {
          const reg = await getSwRegistrationSafe(1000);
          if (reg) {
            await reg.showNotification(title, {
              body,
              icon: '/pwa-192x192.png',
              badge: '/pwa-192x192.png',
              tag,
              data: { url: `/?tab=${res.notification?.link_tab || 'notifications'}` },
            });
          } else {
            new Notification(title, {
              body,
              icon: '/pwa-192x192.png',
              tag,
            });
          }
        } catch {
          // Ignore browser restriction
        }
      }

      setLastTestMessage(
        res.webPushDelivered > 0
          ? `Test delivered to ${res.webPushDelivered} Web Push device(s) + live screen alert.`
          : 'Live screen pop-up & WebSocket alert fired successfully.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send test alert.');
    } finally {
      setBusy(false);
    }
  }, [supported, userId]);

  const channelMode: WebPushState['channelMode'] = !supported
    ? 'unsupported'
    : permission === 'denied'
      ? 'blocked'
      : !subscribed
        ? 'inactive'
        : hasSwPushSub || deviceCount > 0
          ? 'web_push'
          : 'browser_realtime';

  return {
    supported,
    permission,
    subscribed,
    isPaused,
    deviceCount,
    channelMode,
    busy,
    error,
    lastTestMessage,
    enablePush,
    disablePush,
    togglePush,
    sendTestPush,
  };
}
