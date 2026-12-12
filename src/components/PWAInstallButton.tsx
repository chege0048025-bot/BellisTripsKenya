import React, { useState } from 'react';
import { BellRing, Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall, type InstallOutcome } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  onInstalled?: (outcome: InstallOutcome) => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  onInstalled,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => {
          void install().then((outcome) => {
            if (outcome === 'installed_granted' || outcome === 'installed_needs_prompt') {
              onInstalled?.(outcome);
            }
          });
        }}
        className={`inline-flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/12 font-bold text-amber-300 hover:bg-amber-500/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? 'h-9 px-2.5 sm:px-3 text-xs' : 'min-h-[42px] px-4 py-2 text-xs'
        }`}
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#181614] font-semibold text-stone-200 hover:border-amber-500/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            compact ? 'h-9 px-2.5 sm:px-3 text-xs' : 'min-h-[42px] px-4 py-2 text-xs'
          }`}
        >
          <Smartphone className="h-3.5 w-3.5 text-amber-400 shrink-0" />
          <span>Install App</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="w-full max-w-sm rounded-3xl border border-white/10 bg-[#161412] p-6 shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <h3 id="ios-install-title" className="font-display text-lg font-extrabold text-white">
                  Install BellisTrips on iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install instructions"
                  className="rounded-lg p-1 text-stone-400 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-3 space-y-2.5 text-xs leading-relaxed text-stone-300">
                <li>
                  1. Tap the <strong className="text-white">Share</strong> icon in Safari&apos;s toolbar.
                </li>
                <li>
                  2. Scroll down and select <strong className="text-white">Add to Home Screen</strong>.
                </li>
                <li>
                  3. Open <strong className="text-amber-400">BellisTrips</strong> from your Home Screen and tap <strong className="text-white">Allow Notifications</strong> for live order &amp; rider updates.
                </li>
              </ol>
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                <BellRing className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span>iOS unlocks real push notifications automatically once opened from your Home Screen.</span>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full min-h-[40px] rounded-xl bg-amber-500 text-xs font-extrabold text-[#12100E] cursor-pointer"
              >
                Got It
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
