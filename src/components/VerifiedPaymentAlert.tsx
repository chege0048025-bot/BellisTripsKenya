import React, { useState } from 'react';
import {
  Building2,
  Check,
  Copy,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';

interface VerifiedPaymentAlertProps {
  audience: 'client' | 'rider';
  compact?: boolean;
  className?: string;
}

export const VerifiedPaymentAlert: React.FC<VerifiedPaymentAlertProps> = ({
  audience,
  compact = false,
  className = '',
}) => {
  const [copiedKey, setCopiedKey] = useState<'paybill' | 'account' | null>(null);

  const copyValue = async (val: string, key: 'paybill' | 'account') => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setCopiedKey(null);
    }
  };

  if (compact) {
    return (
      <div
        role="note"
        aria-label="Verified BellisTrips Delivery Fee Channels"
        className={`rounded-2xl border border-white/[0.1] bg-[#141210] p-3.5 text-xs space-y-2.5 ${className}`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] pb-2">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
            <p className="font-bold text-white truncate">
              Official Verified Delivery Fee Channels
            </p>
          </div>
          <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-400 shrink-0">
            <Lock className="h-3 w-3" />
            Verified
          </span>
        </div>

        <p className="text-[11px] text-stone-400 leading-relaxed">
          {audience === 'rider'
            ? 'Riders must direct clients to pay delivery fees strictly to the official BellisTrips accounts below — never to personal phone numbers.'
            : 'Pay delivery fees strictly to Equity Bank or Lipa na M-Pesa below. Never send delivery fees to unverified personal numbers.'}
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#0E0D0C] px-3 py-2.5">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                Equity Bank
              </p>
              <p className="font-mono text-xs font-extrabold text-white tabular-nums">
                Account: 290404
              </p>
            </div>
            <button
              type="button"
              onClick={() => copyValue('290404', 'account')}
              className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-white/10 bg-[#1B1815] px-2.5 text-[10px] font-bold text-stone-200 hover:border-amber-500/45 cursor-pointer shrink-0 whitespace-nowrap"
            >
              {copiedKey === 'account' ? (
                <>
                  <Check className="h-3 w-3 text-emerald-400" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3 text-amber-400" />
                  <span>290404</span>
                </>
              )}
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#0E0D0C] px-3 py-2.5">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                Lipa na M-Pesa
              </p>
              <p className="font-mono text-xs font-extrabold text-white tabular-nums">
                Paybill 247247 · Acc 290404
              </p>
            </div>
            <button
              type="button"
              onClick={() => copyValue('247247', 'paybill')}
              className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-white/10 bg-[#1B1815] px-2.5 text-[10px] font-bold text-stone-200 hover:border-emerald-500/45 cursor-pointer shrink-0 whitespace-nowrap"
            >
              {copiedKey === 'paybill' ? (
                <>
                  <Check className="h-3 w-3 text-emerald-400" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3 text-emerald-400" />
                  <span>247247</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <section
      role="region"
      aria-label="Official BellisTrips Payment Channels"
      className={`rounded-3xl border border-white/[0.1] bg-[#161412] overflow-hidden ${className}`}
    >
      {/* Institutional Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-[#12100E] px-5 py-4 sm:px-6">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-400 shrink-0">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
              BellisTrips Official Settlement · Clients &amp; Riders
            </p>
            <h2 className="font-display text-base sm:text-lg font-extrabold text-white truncate">
              Verified Delivery Fee Channels
            </h2>
          </div>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-[11px] font-bold text-emerald-300 whitespace-nowrap shrink-0">
          <Lock className="h-3 w-3" />
          Anti-Fraud Verified
        </span>
      </div>

      {/* Credential Cards */}
      <div className="p-5 sm:p-6 space-y-5">
        <p className="text-xs sm:text-sm text-stone-300 leading-relaxed">
          {audience === 'rider'
            ? 'Riders must strictly verify and direct all client delivery fee settlements ONLY to the official Equity Bank and Lipa na M-Pesa channels below. Requesting transfers to personal numbers is strictly prohibited.'
            : 'For your financial security, pay BellisTrips delivery fees exclusively via the verified Equity Bank or Lipa na M-Pesa details below. Never transfer delivery fees to unverified personal numbers.'}
        </p>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* Equity Bank */}
          <div className="rounded-2xl border border-amber-500/25 bg-[#12100E] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400 shrink-0">
                  <Building2 className="h-4.5 w-4.5" />
                </span>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                    Direct Bank Deposit / App
                  </p>
                  <p className="text-sm font-extrabold text-white">EQUITY BANK</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => copyValue('290404', 'account')}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-white/10 bg-[#1B1815] px-3 text-xs font-bold text-stone-200 hover:border-amber-500/45 cursor-pointer whitespace-nowrap shrink-0"
              >
                {copiedKey === 'account' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-amber-400" />
                    <span>Copy Acc</span>
                  </>
                )}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 border-t border-white/[0.06] pt-3 text-xs">
              <div>
                <p className="text-[11px] text-stone-500">Account Number</p>
                <p className="mt-0.5 font-mono text-base font-extrabold text-white tabular-nums">
                  290404
                </p>
              </div>
              <div>
                <p className="text-[11px] text-stone-500">Settlement Currency</p>
                <p className="mt-0.5 font-mono text-sm font-bold text-stone-200">KES (KSh)</p>
              </div>
            </div>
          </div>

          {/* Lipa na M-Pesa */}
          <div className="rounded-2xl border border-emerald-500/25 bg-[#12100E] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400 shrink-0">
                  <Smartphone className="h-4.5 w-4.5" />
                </span>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                    Safaricom Mobile Money
                  </p>
                  <p className="text-sm font-extrabold text-white">Lipa na M-Pesa</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => copyValue('247247', 'paybill')}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-white/10 bg-[#1B1815] px-2.5 text-xs font-bold text-stone-200 hover:border-emerald-500/45 cursor-pointer whitespace-nowrap"
                >
                  {copiedKey === 'paybill' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-emerald-400" />
                      <span>247247</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 border-t border-white/[0.06] pt-3 text-xs">
              <div>
                <p className="text-[11px] text-stone-500">Paybill Number</p>
                <p className="mt-0.5 font-mono text-base font-extrabold text-emerald-300 tabular-nums">
                  247247
                </p>
              </div>
              <div>
                <p className="text-[11px] text-stone-500">Account Number</p>
                <p className="mt-0.5 font-mono text-base font-extrabold text-white tabular-nums">
                  290404
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* 3-Step Settlement Guide */}
        <div className="grid grid-cols-1 gap-2.5 border-t border-white/[0.08] pt-4 text-xs sm:grid-cols-3">
          <div className="rounded-xl border border-white/[0.06] bg-[#12100E] px-3.5 py-2.5">
            <span className="font-mono text-[10px] font-bold text-amber-400">STEP 01</span>
            <p className="mt-0.5 font-semibold text-white">Open M-Pesa → Pay Bill</p>
            <p className="text-[11px] text-stone-400">Or select Equity Bank transfer.</p>
          </div>
          <div className="rounded-xl border border-white/[0.06] bg-[#12100E] px-3.5 py-2.5">
            <span className="font-mono text-[10px] font-bold text-amber-400">STEP 02</span>
            <p className="mt-0.5 font-semibold text-white">Paybill 247247 · Acc 290404</p>
            <p className="text-[11px] text-stone-400">Verify recipient prompt before PIN.</p>
          </div>
          <div className="rounded-xl border border-white/[0.06] bg-[#12100E] px-3.5 py-2.5">
            <span className="font-mono text-[10px] font-bold text-amber-400">STEP 03</span>
            <p className="mt-0.5 font-semibold text-white">Keep Confirmation SMS</p>
            <p className="text-[11px] text-stone-400">Share M-Pesa code if requested by dispatch.</p>
          </div>
        </div>

        <p className="flex items-start gap-2 text-[11px] font-medium text-amber-200/90">
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 text-amber-400 shrink-0" />
          <span>
            Fraud Prevention Notice: Only Equity Bank Account <strong className="font-mono text-white">290404</strong> and Lipa na M-Pesa Paybill{' '}
            <strong className="font-mono text-white">247247</strong> (Account <strong className="font-mono text-white">290404</strong>) are authorized by BellisTrips. Support hotline: <strong className="font-mono text-white">0748 088 655</strong>.
          </span>
        </p>
      </div>
    </section>
  );
};
