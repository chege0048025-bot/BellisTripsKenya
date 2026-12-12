import React from 'react';
import { BellRing, Bike, CheckCircle2, PackageCheck, ShieldCheck, Sparkles, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { playAlertChime } from '../hooks/useRealtimeEvents';
import { useWebPush } from '../hooks/useWebPush';
import type { AuthUser } from '../types/bellis';

interface InstalledNotificationsModalProps {
  user: AuthUser | null;
  onToast?: (msg: string) => void;
}

export const InstalledNotificationsModal: React.FC<InstalledNotificationsModalProps> = ({
  user,
  onToast,
}) => {
  const { justInstalled, needsStandaloneNotifPrompt, dismissInstallNotifPrompt } = usePWAInstall();
  const webPush = useWebPush(user?.id ?? null);

  const visible =
    webPush.supported &&
    webPush.permission === 'default' &&
    !webPush.subscribed &&
    (justInstalled || needsStandaloneNotifPrompt);

  if (!visible) return null;

  const handleEnable = async () => {
    const granted = await webPush.enablePush();
    if (granted) {
      playAlertChime(true);
      dismissInstallNotifPrompt();
      onToast?.('BellisTrips live notifications are now active on your device.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="installed-notif-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-4 backdrop-blur-sm sm:items-center"
    >
      <div className="w-full max-w-md rounded-3xl border border-amber-500/35 bg-[#151311] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-[#12100E] shadow-lg shadow-amber-500/20 shrink-0">
              <BellRing className="h-6 w-6" />
            </span>
            <div>
              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                <CheckCircle2 className="h-3 w-3" />
                App Installed
              </span>
              <h2
                id="installed-notif-title"
                className="mt-1 font-display text-lg font-extrabold text-white"
              >
                Turn On Live Campus Alerts
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={dismissInstallNotifPrompt}
            aria-label="Skip for now"
            className="rounded-xl p-1.5 text-stone-400 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-stone-300">
          Now that BellisTrips is on your device, allow notifications so you never miss live kitchen
          updates, rider arrivals, or handover codes—even when the app is closed.
        </p>

        <div className="mt-4 space-y-2 rounded-2xl border border-white/[0.08] bg-[#100F0E] p-3.5 text-xs text-stone-200">
          <div className="flex items-center gap-2.5">
            <PackageCheck className="h-4 w-4 text-amber-400 shrink-0" />
            <span>Kitchen preparation &amp; instant handover OTP alerts</span>
          </div>
          <div className="flex items-center gap-2.5">
            <Bike className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>Live rider dispatch &amp; doorstep arrival pings</span>
          </div>
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-4 w-4 text-orange-400 shrink-0" />
            <span>Verified reward approvals &amp; campus promo drops</span>
          </div>
        </div>

        {webPush.error && (
          <p role="alert" className="mt-3 text-xs font-medium text-red-300">
            {webPush.error}
          </p>
        )}

        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            disabled={webPush.busy}
            onClick={() => void handleEnable()}
            className="flex-1 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-4 text-xs font-extrabold text-[#12100E] hover:brightness-105 disabled:opacity-50 cursor-pointer"
          >
            <BellRing className="h-4 w-4" />
            <span>{webPush.busy ? 'Activating...' : 'Allow Live Notifications'}</span>
          </button>
          <button
            type="button"
            onClick={dismissInstallNotifPrompt}
            className="min-h-[44px] rounded-xl border border-white/10 bg-[#1B1815] px-4 text-xs font-semibold text-stone-300 hover:text-white cursor-pointer"
          >
            Not Now
          </button>
        </div>

        <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-stone-500">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
          Encrypted Web Push · Zero spam · Pause anytime in Profile
        </p>
      </div>
    </div>
  );
};
