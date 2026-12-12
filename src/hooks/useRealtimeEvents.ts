import { useEffect, useRef, useState } from 'react';
import { getAuthToken } from '../api/client';
import type { GroupOrderDetail, NotificationItem } from '../types/bellis';
import { isBrowserPushPaused } from './useWebPush';

export interface RealtimeOrderEventPayload {
  orderId?: string;
  orderNumber?: string;
  orderType?: string;
  status?: string;
  paymentStatus?: string;
  note?: string;
}

export interface RealtimeSecurityPayload {
  action?: string;
  actorId?: string;
  targetId?: string;
  suspicious?: boolean;
}

export interface RealtimeGroupPayload {
  shareCode?: string;
  actorName?: string;
  actionLabel?: string;
  state?: GroupOrderDetail;
}

interface RealtimeEnvelope {
  eventId?: string;
  type: string;
  payload?: Record<string, unknown>;
  timestamp?: string;
}

interface UseRealtimeEventsOptions {
  authKey: string | null;
  activeGroupCode?: string | null;
  onNotification?: (notif: NotificationItem) => void;
  onOrderEvent?: (type: 'order:created' | 'order:updated', payload: RealtimeOrderEventPayload) => void;
  onCatalogUpdated?: () => void;
  onSecurityAlert?: (payload: RealtimeSecurityPayload) => void;
  onGroupUpdated?: (payload: RealtimeGroupPayload) => void;
  onRiderUpdated?: (payload: Record<string, unknown>) => void;
  onSyncRequired?: () => void;
}

export const SOUND_PREF_KEY = 'bellis_sound_enabled';
export const DESKTOP_ALWAYS_POP_KEY = 'bellis_desktop_always_pop';

let sharedAudioCtx: AudioContext | null = null;
let audioUnlockWired = false;

function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

function wireAudioUnlockOnce(): void {
  if (typeof window === 'undefined' || audioUnlockWired) return;
  audioUnlockWired = true;
  const unlock = () => {
    const ctx = getOrCreateAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });
}

if (typeof window !== 'undefined') {
  wireAudioUnlockOnce();
}

export function isNotificationSoundEnabled(): boolean {
  try {
    return window.localStorage.getItem(SOUND_PREF_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function isAlwaysDesktopPopEnabled(): boolean {
  try {
    return window.localStorage.getItem(DESKTOP_ALWAYS_POP_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function setAlwaysDesktopPopEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(DESKTOP_ALWAYS_POP_KEY, String(enabled));
  } catch {
    // Ignore storage restriction
  }
}

export function playAlertChime(urgent = false): void {
  if (urgent && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate([120, 60, 140]);
    } catch {
      // Ignore unsupported vibrate calls
    }
  }
  if (!isNotificationSoundEnabled()) return;
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;

    const playTone = (freqStart: number, freqEnd: number, offsetSec: number, durationSec: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freqStart, now + offsetSec);
      osc.frequency.exponentialRampToValueAtTime(freqEnd, now + offsetSec + durationSec * 0.6);
      gain.gain.setValueAtTime(0.065, now + offsetSec);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offsetSec + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offsetSec);
      osc.stop(now + offsetSec + durationSec + 0.02);
    };

    playTone(660, 880, 0, 0.15);
    playTone(880, urgent ? 1174 : 1046, 0.1, 0.22);
    if (urgent) {
      playTone(1046, 1318, 0.22, 0.24);
    }
  } catch {
    // Ignore browser autoplay restrictions until user interacts
  }
}

function triggerNativeBrowserAlert(notif: NotificationItem, authKey: string | null): void {
  if (
    typeof document === 'undefined' ||
    typeof Notification === 'undefined' ||
    Notification.permission !== 'granted' ||
    isBrowserPushPaused(authKey)
  ) {
    return;
  }
  const shouldShow = document.visibilityState === 'hidden' || isAlwaysDesktopPopEnabled();
  if (!shouldShow) return;

  const targetUrl = notif.link_tab
    ? `/?tab=${encodeURIComponent(notif.link_tab)}`
    : '/?tab=notifications';
  const unifiedTag = `bellis-ntf-${notif.id}`;
  const isUrgent =
    notif.category === 'ORDER' || notif.category === 'ERRANDS' || notif.category === 'RIDER';

  const swOptions = {
    body: notif.message,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: unifiedTag,
    renotify: true,
    vibrate: isUrgent ? [180, 80, 180] : [120, 60, 120],
    requireInteraction: isUrgent,
    data: { url: targetUrl, notificationId: notif.id },
  };

  if ('serviceWorker' in navigator) {
    void navigator.serviceWorker
      .getRegistration()
      .then((reg) => {
        if (reg) {
          return reg.showNotification(notif.title, swOptions);
        }
        new Notification(notif.title, {
          body: notif.message,
          icon: '/pwa-192x192.png',
          tag: unifiedTag,
        });
      })
      .catch(() => {
        try {
          new Notification(notif.title, {
            body: notif.message,
            icon: '/pwa-192x192.png',
            tag: unifiedTag,
          });
        } catch {
          // Ignore browser restriction
        }
      });
  } else {
    try {
      new Notification(notif.title, {
        body: notif.message,
        icon: '/pwa-192x192.png',
        tag: unifiedTag,
      });
    } catch {
      // Ignore browser restriction
    }
  }
}

export function useRealtimeEvents({
  authKey,
  activeGroupCode = null,
  onNotification,
  onOrderEvent,
  onCatalogUpdated,
  onSecurityAlert,
  onGroupUpdated,
  onRiderUpdated,
  onSyncRequired,
}: UseRealtimeEventsOptions): { connected: boolean; authenticated: boolean; lastEventAt: string | null } {
  const [connected, setConnected] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [lastEventAt, setLastEventAt] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const hasConnectedOnceRef = useRef(false);
  const authKeyRef = useRef<string | null>(authKey);
  const activeGroupCodeRef = useRef<string | null>(activeGroupCode);
  const callbacksRef = useRef({
    onNotification,
    onOrderEvent,
    onCatalogUpdated,
    onSecurityAlert,
    onGroupUpdated,
    onRiderUpdated,
    onSyncRequired,
  });

  useEffect(() => {
    authKeyRef.current = authKey;
  }, [authKey]);

  useEffect(() => {
    activeGroupCodeRef.current = activeGroupCode;
  }, [activeGroupCode]);

  useEffect(() => {
    callbacksRef.current = {
      onNotification,
      onOrderEvent,
      onCatalogUpdated,
      onSecurityAlert,
      onGroupUpdated,
      onRiderUpdated,
      onSyncRequired,
    };
  }, [
    onNotification,
    onOrderEvent,
    onCatalogUpdated,
    onSecurityAlert,
    onGroupUpdated,
    onRiderUpdated,
    onSyncRequired,
  ]);

  useEffect(() => {
    let cancelled = false;
    let attempt = 0;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;

    const connect = () => {
      if (cancelled) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) return;
        const isReconnect = hasConnectedOnceRef.current;
        hasConnectedOnceRef.current = true;
        attempt = 0;
        setConnected(true);
        setLastEventAt(new Date().toISOString());

        const token = getAuthToken();
        if (token) {
          ws.send(JSON.stringify({ type: 'auth', token }));
        } else {
          setAuthenticated(false);
        }
        if (activeGroupCodeRef.current) {
          ws.send(JSON.stringify({ type: 'group:subscribe', shareCode: activeGroupCodeRef.current }));
        }
        if (isReconnect) {
          callbacksRef.current.onSyncRequired?.();
        }
        pingTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25000);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as RealtimeEnvelope;
          if (!msg || typeof msg.type !== 'string') return;
          if (msg.eventId) {
            if (seenIdsRef.current.has(msg.eventId)) return;
            seenIdsRef.current.add(msg.eventId);
            if (seenIdsRef.current.size > 250) {
              const first = seenIdsRef.current.values().next().value;
              if (first) seenIdsRef.current.delete(first);
            }
          }

          setLastEventAt(msg.timestamp || new Date().toISOString());

          if (msg.type === 'ws:connected') {
            if (msg.payload?.authenticated) {
              setAuthenticated(true);
            }
            return;
          }

          if (msg.type === 'ws:authenticated') {
            setAuthenticated(Boolean(msg.payload?.authenticated));
            return;
          }

          if (msg.type === 'notification:created' && msg.payload) {
            const rawNotif =
              (msg.payload as { notification?: NotificationItem }).notification ??
              (msg.payload as unknown as NotificationItem);
            if (rawNotif && rawNotif.id) {
              playAlertChime(
                rawNotif.category === 'RIDER' ||
                  rawNotif.category === 'ORDER' ||
                  rawNotif.category === 'ERRANDS'
              );
              callbacksRef.current.onNotification?.(rawNotif);
              triggerNativeBrowserAlert(rawNotif, authKeyRef.current);
            }
            return;
          }

          if (msg.type === 'order:created' || msg.type === 'order:updated') {
            playAlertChime(msg.type === 'order:created');
            callbacksRef.current.onOrderEvent?.(
              msg.type,
              (msg.payload ?? {}) as RealtimeOrderEventPayload
            );
            return;
          }

          if (msg.type === 'catalog:updated') {
            callbacksRef.current.onCatalogUpdated?.();
            return;
          }

          if (msg.type === 'security:alert' && msg.payload) {
            playAlertChime(true);
            callbacksRef.current.onSecurityAlert?.(msg.payload as RealtimeSecurityPayload);
            return;
          }

          if (msg.type === 'group:updated' && msg.payload) {
            callbacksRef.current.onGroupUpdated?.(msg.payload as RealtimeGroupPayload);
            return;
          }

          if (msg.type === 'rider:updated' && msg.payload) {
            callbacksRef.current.onRiderUpdated?.(msg.payload);
          }
        } catch {
          // Ignore malformed WS payloads
        }
      };

      ws.onclose = () => {
        if (pingTimer !== null) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        setConnected(false);
        setAuthenticated(false);
        if (!cancelled) {
          const delayMs = Math.min(15000, 1000 * 2 ** Math.min(attempt, 4));
          attempt += 1;
          reconnectTimer = window.setTimeout(connect, delayMs);
        }
      };
    };

    const handleOnline = () => {
      callbacksRef.current.onSyncRequired?.();
      const ws = wsRef.current;
      if (!ws || ws.readyState === WebSocket.CLOSED) {
        if (reconnectTimer !== null) {
          window.clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
        attempt = 0;
        connect();
      }
    };

    window.addEventListener('online', handleOnline);
    connect();

    return () => {
      cancelled = true;
      window.removeEventListener('online', handleOnline);
      if (pingTimer !== null) window.clearInterval(pingTimer);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      try {
        wsRef.current?.close();
      } catch {
        // Ignore cleanup close error
      }
      wsRef.current = null;
    };
  }, []);

  // Re-authenticate active socket whenever user signs in or signs out
  const prevAuthKeyRef = useRef<string | null>(authKey);
  useEffect(() => {
    const prevAuthKey = prevAuthKeyRef.current;
    prevAuthKeyRef.current = authKey;
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const token = getAuthToken();
    if (token) {
      ws.send(JSON.stringify({ type: 'auth', token }));
    } else if (prevAuthKey !== null && authKey === null) {
      ws.send(JSON.stringify({ type: 'auth', token: null }));
    }
  }, [authKey]);

  // Join or leave Group Order room whenever activeGroupCode changes
  useEffect(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    if (activeGroupCode) {
      ws.send(JSON.stringify({ type: 'group:subscribe', shareCode: activeGroupCode }));
    } else {
      ws.send(JSON.stringify({ type: 'group:unsubscribe' }));
    }
  }, [activeGroupCode]);

  return { connected, authenticated, lastEventAt };
}
