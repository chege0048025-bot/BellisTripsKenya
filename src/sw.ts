import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { ExpirationPlugin } from 'workbox-expiration';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkFirst } from 'workbox-strategies';

interface SwPushEvent extends Event {
  data?: {
    json: () => Record<string, unknown>;
    text: () => string;
  } | null;
  waitUntil: (promise: Promise<unknown>) => void;
}

interface SwNotificationEvent extends Event {
  action?: string;
  notification: {
    data?: { url?: string; notificationId?: string };
    close: () => void;
  };
  waitUntil: (promise: Promise<unknown>) => void;
}

interface SwWindowClient {
  url: string;
  focused?: boolean;
  visibilityState?: DocumentVisibilityState;
  focus: () => Promise<unknown>;
  navigate?: (url: string) => Promise<unknown>;
  postMessage?: (message: unknown) => void;
}

interface SwGlobalScope {
  __WB_MANIFEST: Array<string | { url: string; revision: string | null }>;
  location: Location;
  skipWaiting: () => Promise<void>;
  clients: {
    claim: () => Promise<void>;
    matchAll: (opts: { type: 'window'; includeUncontrolled?: boolean }) => Promise<SwWindowClient[]>;
    openWindow: (url: string) => Promise<unknown>;
  };
  registration: {
    showNotification: (
      title: string,
      options: {
        body?: string;
        icon?: string;
        badge?: string;
        tag?: string;
        renotify?: boolean;
        vibrate?: number[];
        requireInteraction?: boolean;
        timestamp?: number;
        actions?: Array<{ action: string; title: string }>;
        data?: Record<string, unknown>;
      }
    ) => Promise<void>;
  };
  addEventListener: (
    type: string,
    listener: (event: Event) => void
  ) => void;
}

declare global {
  interface Window {
    __WB_MANIFEST?: Array<string | { url: string; revision: string | null }>;
  }
}

const sw = globalThis as unknown as SwGlobalScope;

const precacheEntries = self.__WB_MANIFEST ?? [];
precacheAndRoute(precacheEntries);
cleanupOutdatedCaches();

if (
  precacheEntries.some((entry) => {
    const url = typeof entry === 'string' ? entry : entry.url;
    return url === '/index.html' || url === 'index.html';
  })
) {
  registerRoute(
    new NavigationRoute(createHandlerBoundToURL('/index.html'), {
      denylist: [/^\/api\//, /^\/ws/],
    })
  );
}

registerRoute(
  ({ url }) => url.pathname === '/api/catalog',
  new NetworkFirst({
    cacheName: 'bellis-catalog-cache',
    networkTimeoutSeconds: 4,
    plugins: [
      new ExpirationPlugin({
        maxEntries: 5,
        maxAgeSeconds: 60 * 60 * 24 * 7,
      }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  }),
  'GET'
);

registerRoute(
  ({ url }) => url.pathname.startsWith('/images/food/'),
  new CacheFirst({
    cacheName: 'bellis-food-images',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 80,
        maxAgeSeconds: 60 * 60 * 24 * 30,
      }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  }),
  'GET'
);

registerRoute(
  ({ url }) => url.origin === 'https://fonts.googleapis.com',
  new CacheFirst({
    cacheName: 'google-fonts-cache',
    plugins: [
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  }),
  'GET'
);

registerRoute(
  ({ url }) => url.origin === 'https://fonts.gstatic.com',
  new CacheFirst({
    cacheName: 'gstatic-fonts-cache',
    plugins: [
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  }),
  'GET'
);

sw.addEventListener('install', () => {
  void sw.skipWaiting();
});

sw.addEventListener('activate', (event) => {
  const extendEvent = event as unknown as { waitUntil: (p: Promise<unknown>) => void };
  extendEvent.waitUntil(sw.clients.claim());
});

sw.addEventListener('push', (rawEvent) => {
  const event = rawEvent as SwPushEvent;
  let title = 'BellisTrips Update';
  let body = 'You have a new update on BellisTrips.';
  let url = '/?tab=notifications';
  let tag = 'bellis-alert';
  let category = 'SYSTEM';
  let notificationId: string | undefined;
  let urgent = false;

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (typeof parsed.title === 'string' && parsed.title) title = parsed.title;
      if (typeof parsed.body === 'string' && parsed.body) body = parsed.body;
      if (typeof parsed.url === 'string' && parsed.url.startsWith('/')) url = parsed.url;
      if (typeof parsed.tag === 'string' && parsed.tag) tag = parsed.tag;
      if (typeof parsed.category === 'string' && parsed.category) category = parsed.category;
      if (typeof parsed.notificationId === 'string' && parsed.notificationId) {
        notificationId = parsed.notificationId;
      }
      if (typeof parsed.urgent === 'boolean') urgent = parsed.urgent;
    } catch {
      const txt = event.data.text();
      if (txt) body = txt;
    }
  }

  event.waitUntil(
    sw.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientList) => {
      let hasFocusedVisibleClient = false;
      for (const client of clientList) {
        if (client.url.startsWith(sw.location.origin)) {
          client.postMessage?.({
            type: 'BELLIS_PUSH_RECEIVED',
            notificationId,
            title,
            body,
            url,
            category,
          });
          if (client.focused && client.visibilityState === 'visible') {
            hasFocusedVisibleClient = true;
          }
        }
      }

      // When a focused tab is open, the live WS stream handles the in-app card + deduplicated OS pop-up
      if (hasFocusedVisibleClient) {
        return;
      }

      await sw.registration.showNotification(title, {
        body,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag,
        renotify: true,
        vibrate: urgent ? [200, 80, 200, 80, 240] : [140, 70, 140],
        requireInteraction: urgent,
        timestamp: Date.now(),
        actions: [
          { action: 'open', title: 'View Live' },
          { action: 'dismiss', title: 'Dismiss' },
        ],
        data: { url, notificationId },
      });
    })
  );
});

sw.addEventListener('notificationclick', (rawEvent) => {
  const event = rawEvent as SwNotificationEvent;
  event.notification.close();
  if (event.action === 'dismiss') {
    return;
  }

  const targetUrl = event.notification.data?.url || '/?tab=notifications';
  const notificationId = event.notification.data?.notificationId;

  event.waitUntil(
    sw.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientList) => {
      for (const client of clientList) {
        if (client.url.startsWith(sw.location.origin)) {
          await client.focus();
          if (client.postMessage) {
            client.postMessage({
              type: 'BELLIS_NAVIGATE_TAB',
              url: targetUrl,
              notificationId,
            });
            return;
          }
          if (client.navigate) {
            await client.navigate(targetUrl);
          }
          return;
        }
      }
      return sw.clients.openWindow(targetUrl);
    })
  );
});
