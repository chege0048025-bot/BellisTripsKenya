import React, { useEffect, useState } from 'react';
import { BellRing, Download, ShieldCheck, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { playAlertChime } from '../hooks/useRealtimeEvents';
import { useWebPush } from '../hooks/useWebPush';
import type { AppTab, AuthUser } from '../types/bellis';

interface WebPushPermissionBannerProps {
  user: AuthUser | null;
  activeTab: AppTab;
  onNavigate?: (tab: AppTab) => void;
  onToast?: (msg: string) => void;
}

function dismissKey(userId: string | null): string {
  return `bellis_push_banner_dismissed:${userId ?? 'guest'}`;
}

export const WebPushPermissionBanner: React.FC<WebPushPermissionBannerProps> = ({
  user,
  activeTab,
  onNavigate,
  onToast,
}) => {
  const userId = user?.id ?? null;
  const webPush = useWebPush(userId);
  const { isInstallable, isInstalled, justInstalled, needsStandaloneNotifPrompt, install } =
    usePWAInstall();

  const [dismissed, setDismissed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(dismissKey(userId)) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined') {
      setDismissed(false);
      return;
    }
    try {
      setDismissed(window.localStorage.getItem(dismissKey(userId)) === 'true');
    } catch {
      setDismissed(false);
    }
  }, [userId]);

  // Do not overlap with the post-install onboarding modal
  if (justInstalled || needsStandaloneNotifPrompt) return null;
  if (!webPush.supported || webPush.subscribed) return null;
  if (dismissed) return null;
  if (activeTab === 'admin' || activeTab === 'notifications') return null;

  const isBlocked = webPush.permission === 'denied';
  if (isBlocked && !webPush.error) return null;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(dismissKey(userId), 'true');
    } catch {
      // Ignore storage error
    }
  };

  const handleEnable = async () => {
    const ok = await webPush.enablePush();
    if (ok) {
      playAlertChime(true);
      try {
        window.localStorage.removeItem(dismissKey(userId));
      } catch {
        // Ignore storage error
      }
      onToast?.('Instant push & browser alerts enabled on this device.');
    }
  };

  const isRider = user?.role === 'rider';

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pt-3 sm:px-6">
      <div
        role="region"
        aria-label="Enable push notifications"
        className="rounded-2xl border border-amber-500/25 bg-[#151311] px-4 py-3"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3 min-w-0">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400 shrink-0">
              <BellRing className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-bold text-white leading-snug">
                {isRider
                  ? 'Turn on instant delivery dispatch alerts'
                  : isInstalled
                    ? 'Enable live notifications for your BellisTrips app'
                    : 'Get live order & rider arrival alerts'}
              </p>
              <p className="mt-0.5 text-xs text-stone-300 leading-relaxed">
                {isRider
                  ? 'Receive offer countdowns and admin updates directly in your browser or phone.'
                  : 'Know when your kitchen prepares your meal, rider dispatches, and your handover OTP is ready.'}
                <span aria-hidden="true" className="mx-1.5 text-stone-500">·</span>
                <span className="inline-flex items-center gap-1 text-stone-400">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                  Native encrypted push
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
            {isInstallable && !isInstalled && (
              <button
                type="button"
                onClick={() => void install()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download App</span>
              </button>
            )}
            {onNavigate && user && (
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                className="min-h-[40px] rounded-xl border border-white/10 bg-[#1B1815] px-3.5 py-2 text-xs font-semibold text-stone-200 hover:border-white/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Settings
              </button>
            )}
            <button
              type="button"
              disabled={webPush.busy || isBlocked}
              onClick={() => void handleEnable()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-2 text-xs font-extrabold text-[#12100E] hover:brightness-105 disabled:opacity-50 transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BellRing className="h-3.5 w-3.5" />
              <span>{webPush.busy ? 'Enabling...' : 'Enable Alerts'}</span>
            </button>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Dismiss notification permission banner"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-white/10 text-stone-400 hover:text-white transition-colors shrink-0 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {webPush.error && (
          <p role="alert" className="mt-2 text-xs font-medium text-red-300">
            {webPush.error}
          </p>
        )}
      </div>
    </div>
  );
};
