import React from 'react';

interface AppSplashScreenProps {
  visible: boolean;
}

export const AppSplashScreen: React.FC<AppSplashScreenProps> = ({ visible }) => {
  return (
    <div
      aria-hidden={!visible}
      className={`fixed inset-0 z-[70] flex flex-col items-center justify-center bg-[#0E0D0C] px-6 transition-opacity duration-500 ${
        visible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
      }`}
    >
      {/* Subtle Ambient Culinary Gold Radiance */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute h-72 w-72 rounded-full bg-amber-500/10 blur-3xl"
      />

      <div className="relative flex flex-col items-center text-center">
        {/* Geometric Emblem */}
        <div className="relative flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br from-amber-400 to-orange-500 shadow-2xl shadow-amber-500/25">
          <span className="font-display text-3xl font-extrabold tracking-tight text-[#12100E]">
            BT
          </span>
          <span
            aria-hidden="true"
            className="absolute -inset-2 rounded-[28px] border border-amber-400/25"
          />
        </div>

        <h1 className="mt-6 font-display text-3xl font-extrabold tracking-tight text-white">
          Bellis<span className="text-amber-400">Trips</span>
        </h1>
        <p className="mt-1.5 text-xs font-medium tracking-widest uppercase text-stone-400">
          Food · Errands · Campus Life
        </p>

        {/* Sleek Linear Progress Bar */}
        <div className="mt-8 h-1 w-44 overflow-hidden rounded-full bg-white/[0.08]">
          <div className="h-full w-2/3 animate-[pulse_1.1s_ease-in-out_infinite] rounded-full bg-gradient-to-r from-amber-400 to-orange-500" />
        </div>
        <p className="mt-3 text-[11px] text-stone-500">
          Loading Egerton kitchens &amp; live menus...
        </p>
      </div>
    </div>
  );
};
