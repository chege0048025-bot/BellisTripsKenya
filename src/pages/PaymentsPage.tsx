import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  Phone,
  ReceiptText,
  ShieldCheck,
  User,
} from 'lucide-react';
import { VerifiedPaymentAlert } from '../components/VerifiedPaymentAlert';
import type { AppTab, AuthUser, OrderRecord, PricingConfig } from '../types/bellis';

interface PaymentsPageProps {
  user: AuthUser | null;
  pricingConfig: PricingConfig;
  orders: OrderRecord[];
  onNavigate: (tab: AppTab) => void;
  onRequireAuth: () => void;
}

export const PaymentsPage: React.FC<PaymentsPageProps> = ({
  user,
  pricingConfig,
  orders,
  onNavigate,
  onRequireAuth,
}) => {
  const paidOrders = orders.filter((o) => o.payment_status === 'PAID');
  const pendingOrders = orders.filter(
    (o) => o.status !== 'CANCELLED' && (o.payment_status === 'PENDING' || o.payment_status === 'COD_DUE')
  );

  return (
    <div className="mx-auto max-w-5xl px-4 pb-24 pt-6 sm:px-6 lg:pb-12 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <button
            type="button"
            onClick={() => onNavigate('profile')}
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-stone-400 hover:text-amber-400 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Profile</span>
          </button>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
            Payments &amp; Verified Settlement Channels
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-stone-400">
            Official Equity Bank and Lipa na M-Pesa delivery fee accounts, transparent campus rates, and payment safety.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('orders')}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#181614] px-3.5 text-xs font-semibold text-stone-200 hover:border-amber-500/40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ReceiptText className="h-3.5 w-3.5 text-amber-400" />
            <span>Order Receipts</span>
          </button>
        </div>
      </div>

      {/* Main Fintech Payment Channels Card */}
      <VerifiedPaymentAlert audience="client" />

      {/* Campus Delivery Fee Schedule & User Account Payment Summary */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="lg:col-span-7 rounded-3xl border border-white/[0.08] bg-[#181614] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-extrabold text-white">
                Transparent Egerton Delivery Rates
              </h2>
              <p className="text-xs text-stone-400">
                Standardized flat rates set by BellisTrips Operations — no surprise rider markups.
              </p>
            </div>
            <CreditCard className="h-5 w-5 text-amber-400 shrink-0" />
          </div>

          <div className="divide-y divide-white/[0.06] rounded-2xl border border-white/[0.06] bg-[#12100E] text-xs">
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="font-bold text-white">Inside Campus → Inside Campus</p>
                <p className="text-[11px] text-stone-400">Lecture halls, library, gates &amp; internal errands</p>
              </div>
              <span className="font-mono text-sm font-extrabold text-amber-400 tabular-nums shrink-0">
                KSh {pricingConfig.insideCampusFee}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="font-bold text-white">Njokerio / Ahero → Campus Hostels</p>
                <p className="text-[11px] text-stone-400">Hollywood, Buruburu, Mama Ngina, Taifa, Uganda &amp; more</p>
              </div>
              <span className="font-mono text-sm font-extrabold text-white tabular-nums shrink-0">
                KSh {pricingConfig.njokerioAheroStandardFee}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="font-bold text-white">Njokerio / Ahero → Tatton Hostels</p>
                <p className="text-[11px] text-stone-400">Extended distance zone across Tatton Road</p>
              </div>
              <span className="font-mono text-sm font-extrabold text-white tabular-nums shrink-0">
                KSh {pricingConfig.tattonFee}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="font-bold text-white">Off-Campus ↔ Off-Campus</p>
                <p className="text-[11px] text-stone-400">Distance-metered community deliveries around Njoro</p>
              </div>
              <span className="font-mono text-sm font-extrabold text-emerald-400 tabular-nums shrink-0">
                KSh {pricingConfig.offCampusPerKmRate}/km
              </span>
            </div>
          </div>
        </section>

        <section className="lg:col-span-5 rounded-3xl border border-white/[0.08] bg-[#181614] p-5 sm:p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-emerald-400 shrink-0" />
              <h2 className="font-display text-lg font-extrabold text-white">
                {user ? 'Your Settlement Summary' : 'Student & Community Safety'}
              </h2>
            </div>

            {user ? (
              <div className="space-y-3 text-xs tabular-nums">
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-2xl border border-white/[0.06] bg-[#12100E] p-3.5">
                    <p className="text-stone-400">Verified Paid Orders</p>
                    <p className="mt-1 font-mono text-xl font-extrabold text-emerald-400">
                      {paidOrders.length}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/[0.06] bg-[#12100E] p-3.5">
                    <p className="text-stone-400">Pending / COD Active</p>
                    <p className="mt-1 font-mono text-xl font-extrabold text-amber-300">
                      {pendingOrders.length}
                    </p>
                  </div>
                </div>
                <p className="flex items-start gap-2 text-[11px] text-stone-400 leading-relaxed">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 text-emerald-400 shrink-0" />
                  <span>
                    After paying via Equity Bank (<strong className="font-mono text-white">290404</strong>) or Lipa na M-Pesa (<strong className="font-mono text-white">247247</strong> / Acc <strong className="font-mono text-white">290404</strong>), dispatch verifies settlement and updates your receipt automatically.
                  </span>
                </p>
              </div>
            ) : (
              <div className="space-y-3 text-xs text-stone-400 leading-relaxed">
                <p>
                  Sign in to view your live M-Pesa &amp; Cash on Delivery payment ledger, save your default payment preference, and track order OTP handovers.
                </p>
                <button
                  type="button"
                  onClick={onRequireAuth}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-amber-500 px-4 text-xs font-extrabold text-[#12100E] cursor-pointer"
                >
                  <User className="h-3.5 w-3.5" />
                  <span>Sign In / Register</span>
                </button>
              </div>
            )}
          </div>

          <div className="space-y-2 border-t border-white/[0.08] pt-4 text-xs">
            <div className="flex items-center justify-between gap-2 text-stone-300">
              <span className="inline-flex items-center gap-1.5">
                <Phone className="h-3.5 w-3.5 text-amber-400" />
                Dispatch Verification Desk
              </span>
              <span className="font-mono font-bold text-white">0748 088 655</span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="flex w-full min-h-[40px] items-center justify-between rounded-xl border border-white/10 bg-[#12100E] px-3.5 text-xs font-semibold text-stone-200 hover:border-amber-500/40 cursor-pointer"
            >
              <span>Manage Personal Payment Preference</span>
              <ArrowRight className="h-3.5 w-3.5 text-amber-400" />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
