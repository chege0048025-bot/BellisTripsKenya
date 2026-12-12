import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const STANDALONE_PROMPTED_KEY = 'bellis_standalone_notif_prompted';
export const APP_INSTALLED_EVENT = 'bellis:app-installed';
export const NOTIF_PERMISSION_EVENT = 'bellis:notification-permission-updated';

export type InstallOutcome = 'installed_granted' | 'installed_needs_prompt' | 'dismissed' | 'unavailable';

async function fireWelcomeNotification(): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  const title = 'BellisTrips Installed · Live Alerts Ready';
  const options = {
    body: 'You will receive instant campus meal updates, rider dispatch tracking, and handover alerts 24/7.',
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: 'bellis-welcome-installed',
    renotify: true,
    vibrate: [140, 60, 180],
    data: { url: '/?tab=notifications' },
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, options);
        return;
      }
    }
    new Notification(title, options);
  } catch {
    // Non-fatal if browser blocks immediate welcome banner
  }
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [justInstalled, setJustInstalled] = useState(false);
  const [needsStandaloneNotifPrompt, setNeedsStandaloneNotifPrompt] = useState(false);

  useEffect(() => {
    const checkStandalone = () =>
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;

    const standalone = checkStandalone();
    setIsInstalled(standalone);

    const userAgent = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(userAgent));

    // When launched as an installed standalone PWA for the first time, ask to enable notifications
    if (
      standalone &&
      'Notification' in window &&
      Notification.permission === 'default'
    ) {
      try {
        if (window.localStorage.getItem(STANDALONE_PROMPTED_KEY) !== 'done') {
          setNeedsStandaloneNotifPrompt(true);
        }
      } catch {
        setNeedsStandaloneNotifPrompt(true);
      }
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setJustInstalled(true);
      if ('Notification' in window && Notification.permission === 'default') {
        setNeedsStandaloneNotifPrompt(true);
      }
      window.dispatchEvent(new CustomEvent(APP_INSTALLED_EVENT));
    };

    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const handleDisplayChange = (mq: MediaQueryListEvent) => {
      if (mq.matches) {
        setIsInstalled(true);
        if ('Notification' in window && Notification.permission === 'default') {
          setNeedsStandaloneNotifPrompt(true);
        }
      }
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    mediaQuery.addEventListener?.('change', handleDisplayChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      mediaQuery.removeEventListener?.('change', handleDisplayChange);
    };
  }, []);

  const dismissInstallNotifPrompt = useCallback(() => {
    setJustInstalled(false);
    setNeedsStandaloneNotifPrompt(false);
    try {
      window.localStorage.setItem(STANDALONE_PROMPTED_KEY, 'done');
    } catch {
      // Ignore storage error
    }
  }, []);

  const install = useCallback(async (): Promise<InstallOutcome> => {
    if (!deferredPrompt) return 'unavailable';
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome !== 'accepted') {
      return 'dismissed';
    }

    setIsInstalled(true);
    setDeferredPrompt(null);
    setJustInstalled(true);
    window.dispatchEvent(new CustomEvent(APP_INSTALLED_EVENT));

    if ('Notification' in window && Notification.permission === 'default') {
      try {
        const perm = await Notification.requestPermission();
        window.dispatchEvent(
          new CustomEvent(NOTIF_PERMISSION_EVENT, { detail: { permission: perm } })
        );
        if (perm === 'granted') {
          await fireWelcomeNotification();
          dismissInstallNotifPrompt();
          return 'installed_granted';
        }
      } catch {
        // Browser expired gesture during native install prompt; show 1-tap modal
      }
      setNeedsStandaloneNotifPrompt(true);
      return 'installed_needs_prompt';
    }

    if ('Notification' in window && Notification.permission === 'granted') {
      await fireWelcomeNotification();
      dismissInstallNotifPrompt();
      return 'installed_granted';
    }

    return 'installed_needs_prompt';
  }, [deferredPrompt, dismissInstallNotifPrompt]);

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    justInstalled,
    needsStandaloneNotifPrompt,
    dismissInstallNotifPrompt,
    install,
  };
}
