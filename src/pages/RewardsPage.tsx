import React, { useCallback, useEffect, useState } from 'react';
import { Award, Check, Clock, Copy, Info, ShieldCheck, Sparkles, Tag, Users } from 'lucide-react';
import { apiRequest } from '../api/client';
import { ListPanelSkeleton } from '../components/LoadingSkeletons';
import { ViralReferralCard } from '../components/ViralReferralCard';
import type {
  AuthUser,
  PromoCode,
  RedeemTier,
  RedeemedVoucher,
  RewardTransaction,
  WalletSummary,
} from '../types/bellis';

interface RewardsPageProps {
  user: AuthUser | null;
  wallet: WalletSummary;
  promoCodes?: PromoCode[];
  onWalletUpdated: (wallet: WalletSummary) => void;
  onRequireAuth: () => void;
  onCelebration?: () => void;
  onApplyVoucherCode?: (code: string) => void;
}

interface ReferralRow {
  id: string;
  name: string;
  created_at: string;
  reward_status: string | null;
}

export const RewardsPage: React.FC<RewardsPageProps> = ({
  user,
  wallet,
  promoCodes = [],
  onWalletUpdated,
  onRequireAuth,
  onCelebration,
  onApplyVoucherCode,
}) => {
  const [transactions, setTransactions] = useState<RewardTransaction[]>([]);
  const [referrals, setReferrals] = useState<ReferralRow[]>([]);
  const [redeemTiers, setRedeemTiers] = useState<RedeemTier[]>([]);
  const [vouchers, setVouchers] = useState<RedeemedVoucher[]>([]);
  const [redeemingTierId, setRedeemingTierId] = useState<string | null>(null);
  const [redeemNotice, setRedeemNotice] = useState<{ ok: boolean; msg: string; code?: string } | null>(null);
  const [copiedVoucher, setCopiedVoucher] = useState<string | null>(null);
  const [referredBy, setReferredBy] = useState<string | null>(user?.referred_by_user_id ?? null);
  const [applyInput, setApplyInput] = useState('');
  const [applyStatus, setApplyStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadRewards = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setLoadError(null);
    try {
      const data = await apiRequest<{
        wallet: WalletSummary;
        referralCode: string;
        referredByUserId: string | null;
        transactions: RewardTransaction[];
        referrals: ReferralRow[];
        redeemTiers?: RedeemTier[];
        redeemedVouchers?: RedeemedVoucher[];
      }>('/api/rewards');
      onWalletUpdated(data.wallet);
      setReferredBy(data.referredByUserId);
      setTransactions(data.transactions);
      setReferrals(data.referrals);
      if (Array.isArray(data.redeemTiers)) setRedeemTiers(data.redeemTiers);
      if (Array.isArray(data.redeemedVouchers)) setVouchers(data.redeemedVouchers);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load rewards ledger.');
    } finally {
      setLoading(false);
    }
  }, [user, onWalletUpdated]);

  const handleRedeemTier = async (tierId: string) => {
    setRedeemNotice(null);
    setRedeemingTierId(tierId);
    try {
      const res = await apiRequest<{
        voucherCode: string;
        pointsSpent: number;
        discountValue: number;
        minOrder: number;
        wallet: WalletSummary;
      }>('/api/rewards/redeem', {
        method: 'POST',
        body: JSON.stringify({ tierId }),
      });
      onWalletUpdated(res.wallet);
      setRedeemNotice({
        ok: true,
        code: res.voucherCode,
        msg: `Unlocked ${res.voucherCode} for KSh ${res.discountValue} off orders KSh ${res.minOrder}+!`,
      });
      onCelebration?.();
      loadRewards();
    } catch (err) {
      setRedeemNotice({
        ok: false,
        msg: err instanceof Error ? err.message : 'Unable to redeem points right now.',
      });
    } finally {
      setRedeemingTierId(null);
    }
  };

  const handleCopyVoucher = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedVoucher(code);
      window.setTimeout(() => setCopiedVoucher(null), 2000);
    } catch {
      setCopiedVoucher(null);
    }
  };

  useEffect(() => {
    loadRewards();
  }, [loadRewards]);

  if (!user) {
    return (
      <div className="mx-auto max-w-4xl px-4 pb-24 pt-10 sm:px-6 space-y-6">
        <div className="rounded-3xl border border-white/[0.08] bg-[#181614] p-8 sm:p-10 text-center">
          <Award className="mx-auto h-10 w-10 text-amber-400" />
          <h1 className="mt-4 font-display text-2xl font-extrabold text-white">
            BellisTrips Points &amp; Referrals
          </h1>
          <p className="mt-2 text-sm text-stone-400 max-w-md mx-auto">
            Earn +5 verified points on every delivered order and +15 points when a friend completes their first order.
          </p>
          <button
            type="button"
            onClick={onRequireAuth}
            className="mt-6 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-6 py-3 text-sm font-extrabold text-[#12100E] cursor-pointer"
          >
            Sign In to View Wallet
          </button>
        </div>

        <ViralReferralCard
          user={null}
          promoCodes={promoCodes}
          variant="full"
          onRequireAuth={onRequireAuth}
          onCelebration={onCelebration}
        />
      </div>
    );
  }

  const handleApplyReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    setApplyStatus(null);
    try {
      const res = await apiRequest<{ ok: boolean; referrerName: string }>('/api/referrals/apply', {
        method: 'POST',
        body: JSON.stringify({ referralCode: applyInput }),
      });
      setApplyStatus({
        ok: true,
        msg: `Linked to ${res.referrerName}. Their +15 bonus points will enter admin review once your first order is delivered and paid.`,
      });
      setApplyInput('');
      loadRewards();
    } catch (err) {
      setApplyStatus({
        ok: false,
        msg: err instanceof Error ? err.message : 'Unable to apply referral code.',
      });
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 pb-24 pt-6 sm:px-6 lg:pb-12">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <h1 className="font-display text-3xl font-extrabold text-white">Rewards &amp; Referral Centre</h1>
          <p className="mt-1 text-sm text-stone-400">
            Verified loyalty points wallet backed by delivery confirmation and administrator audit approval.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-300">
          <ShieldCheck className="h-4 w-4" />
          <span>Ledger-Protected Balances</span>
        </div>
      </div>

      {loadError && (
        <div
          role="alert"
          className="mt-5 rounded-2xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs font-medium text-red-200"
        >
          {loadError}
        </div>
      )}

      {/* Wallet KPI Strip */}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-3xl border border-amber-500/35 bg-gradient-to-br from-[#251E15] to-[#171411] p-5">
          <p className="text-xs font-semibold text-amber-300">Available Points (Approved)</p>
          <p className="mt-2 font-display text-4xl font-extrabold text-white tabular-nums">
            {wallet.availablePoints}
          </p>
          <p className="mt-1 text-[11px] text-stone-400">Approved &amp; ready to redeem</p>
        </div>

        <div className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5">
          <p className="text-xs font-semibold text-stone-400">Pending Review Points</p>
          <p className="mt-2 font-display text-4xl font-extrabold text-amber-400 tabular-nums">
            {wallet.pendingPoints}
          </p>
          <p className="mt-1 text-[11px] text-stone-500">Credited after order delivery + admin check</p>
        </div>

        <div className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5">
          <p className="text-xs font-semibold text-stone-400">Lifetime Earned</p>
          <p className="mt-2 font-display text-4xl font-extrabold text-white tabular-nums">
            {wallet.lifetimeEarned}
          </p>
          <p className="mt-1 text-[11px] text-stone-500">All approved order &amp; referral rewards</p>
        </div>

        <div className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5">
          <p className="text-xs font-semibold text-stone-400">Points Redeemed</p>
          <p className="mt-2 font-display text-4xl font-extrabold text-stone-200 tabular-nums">
            {wallet.pointsRedeemed}
          </p>
          <p className="mt-1 text-[11px] text-stone-500">Used on meal discounts</p>
        </div>
      </div>

      {/* Rules + Referral Share Box */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5 rounded-3xl border border-white/[0.08] bg-[#181614] p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Info className="h-5 w-5 text-amber-400" />
            <h2 className="font-display text-lg font-extrabold text-white">How Points Work</h2>
          </div>
          <ul className="space-y-3 text-xs leading-relaxed text-stone-300">
            <li className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-5 w-5 items-center justify-center rounded-md bg-amber-500/15 font-bold text-amber-400 shrink-0">
                1
              </span>
              <span>
                <strong className="text-white">+5 points</strong> are created as <strong className="text-amber-300">Pending</strong> only after your order status reaches <strong className="text-white">Delivered</strong>. Placing an order does not credit instant points.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-5 w-5 items-center justify-center rounded-md bg-amber-500/15 font-bold text-amber-400 shrink-0">
                2
              </span>
              <span>
                <strong className="text-white">+15 referral points</strong> enter <strong className="text-amber-300">Pending</strong> once your invited friend completes &amp; pays for their first delivered order.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-5 w-5 items-center justify-center rounded-md bg-amber-500/15 font-bold text-amber-400 shrink-0">
                3
              </span>
              <span>
                BellisTrips administrators inspect &amp; approve pending transactions before they unlock inside your <strong className="text-white">Available Points</strong> balance.
              </span>
            </li>
          </ul>
        </div>

        <div className="lg:col-span-7 space-y-5">
          <ViralReferralCard
            user={user}
            wallet={wallet}
            promoCodes={promoCodes}
            variant="full"
            onRequireAuth={onRequireAuth}
            onCelebration={onCelebration}
          />

          {/* Redeem Approved Points for Meal Vouchers */}
          <div className="rounded-3xl border border-amber-500/25 bg-[#181614] p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-extrabold text-white">
                  Redeem Approved Points
                </h2>
                <p className="text-xs text-stone-400">
                  Convert approved loyalty points into instant single-use meal discount vouchers.
                </p>
              </div>
              <span className="font-mono text-xs font-bold text-amber-400 tabular-nums">
                {wallet.availablePoints} pts available
              </span>
            </div>

            {redeemNotice && (
              <div
                className={`rounded-2xl border p-3.5 text-xs ${
                  redeemNotice.ok
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                    : 'border-red-500/35 bg-red-500/10 text-red-300'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{redeemNotice.msg}</span>
                  {redeemNotice.code && onApplyVoucherCode && (
                    <button
                      type="button"
                      onClick={() => onApplyVoucherCode(redeemNotice.code!)}
                      className="rounded-lg bg-emerald-400 px-3 py-1 text-[11px] font-extrabold text-[#12100E] cursor-pointer"
                    >
                      Apply in Checkout
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {(redeemTiers.length > 0
                ? redeemTiers
                : [
                    { id: 'tier_10', points: 10, kshValue: 30, minOrder: 100, label: 'KSh 30 Meal Voucher' },
                    { id: 'tier_20', points: 20, kshValue: 70, minOrder: 150, label: 'KSh 70 Meal Voucher' },
                    { id: 'tier_50', points: 50, kshValue: 200, minOrder: 300, label: 'KSh 200 Feast Voucher' },
                  ]
              ).map((tier) => {
                const eligible = wallet.availablePoints >= tier.points;
                return (
                  <div
                    key={tier.id}
                    className={`flex flex-col justify-between rounded-2xl border p-3.5 ${
                      eligible
                        ? 'border-amber-500/35 bg-[#12100E]'
                        : 'border-white/[0.06] bg-[#12100E]/70 opacity-75'
                    }`}
                  >
                    <div>
                      <p className="font-mono text-xs font-bold text-amber-400 tabular-nums">
                        {tier.points} pts
                      </p>
                      <p className="mt-1 font-display text-base font-extrabold text-white">
                        KSh {tier.kshValue} Off
                      </p>
                      <p className="text-[11px] text-stone-400">Orders KSh {tier.minOrder}+</p>
                    </div>
                    <button
                      type="button"
                      disabled={!eligible || redeemingTierId === tier.id}
                      onClick={() => handleRedeemTier(tier.id)}
                      className={`mt-3 inline-flex min-h-[36px] w-full items-center justify-center gap-1 rounded-xl text-xs font-extrabold transition-all ${
                        eligible
                          ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-[#12100E] hover:brightness-105 cursor-pointer'
                          : 'border border-white/10 bg-[#1B1815] text-stone-500 cursor-not-allowed'
                      }`}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>
                        {redeemingTierId === tier.id
                          ? 'Redeeming...'
                          : eligible
                            ? 'Redeem'
                            : `Need ${tier.points - wallet.availablePoints} more`}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>

            {vouchers.length > 0 && (
              <div className="border-t border-white/[0.08] pt-3.5 space-y-2">
                <p className="text-xs font-bold text-stone-200 flex items-center gap-1.5">
                  <Tag className="h-3.5 w-3.5 text-amber-400" />
                  <span>Your Unlocked Vouchers</span>
                </p>
                <div className="space-y-2">
                  {vouchers.slice(0, 4).map((v) => (
                    <div
                      key={v.code}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-[#100F0D] px-3.5 py-2.5 text-xs"
                    >
                      <div>
                        <span className="font-mono font-extrabold text-amber-400">{v.code}</span>
                        <span className="mx-2 text-stone-600">·</span>
                        <span className="text-stone-300">
                          KSh {v.discount_value} off KSh {v.min_order}+
                        </span>
                        <span className="mx-2 text-stone-600">·</span>
                        <span className={v.is_active ? 'text-emerald-400 font-semibold' : 'text-stone-500'}>
                          {v.is_active ? 'Ready' : 'Used'}
                        </span>
                      </div>
                      {Boolean(v.is_active) && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCopyVoucher(v.code)}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#181614] px-2.5 py-1 text-[11px] text-stone-200 hover:text-white cursor-pointer"
                          >
                            {copiedVoucher === v.code ? (
                              <Check className="h-3 w-3 text-emerald-400" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            {copiedVoucher === v.code ? 'Copied' : 'Copy'}
                          </button>
                          {onApplyVoucherCode && (
                            <button
                              type="button"
                              onClick={() => onApplyVoucherCode(v.code)}
                              className="rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-[#12100E] cursor-pointer"
                            >
                              Use
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5 sm:p-6 space-y-5">
            {!referredBy && (
            <form onSubmit={handleApplyReferral} className="space-y-2 border-t border-white/[0.08] pt-4">
              <label htmlFor="apply-ref-code" className="block text-xs font-semibold text-stone-300">
                Have a friend&apos;s referral code?
              </label>
              <div className="flex gap-2">
                <input
                  id="apply-ref-code"
                  type="text"
                  value={applyInput}
                  onChange={(e) => setApplyInput(e.target.value.toUpperCase())}
                  placeholder="Enter code (e.g. AMIN-2026)"
                  className="flex-1 rounded-xl border border-white/10 bg-[#0E0D0C] px-3.5 py-2 text-sm text-white placeholder:text-stone-500 focus:border-amber-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-xl border border-amber-500/40 bg-amber-500/15 px-4 text-xs font-bold text-amber-300 hover:bg-amber-500/25 cursor-pointer"
                >
                  Apply Code
                </button>
              </div>
              {applyStatus && (
                <p className={`text-xs ${applyStatus.ok ? 'text-emerald-400' : 'text-red-300'}`}>
                  {applyStatus.msg}
                </p>
              )}
            </form>
          )}

          {/* Invited Friends List */}
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-stone-200">
              <Users className="h-4 w-4 text-amber-400" />
              <span>Referred Friends ({referrals.length})</span>
            </div>
            {referrals.length === 0 ? (
              <p className="mt-2 text-xs text-stone-500">
                No friends have signed up with your code yet.
              </p>
            ) : (
              <div className="mt-2 space-y-2">
                {referrals.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#12100E] px-3.5 py-2 text-xs"
                  >
                    <span className="font-semibold text-white">{r.name}</span>
                    <span className="text-stone-400">
                      {r.reward_status ? `Reward: ${r.reward_status}` : 'Awaiting 1st Delivered Order'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
          </div>
        </div>
      </div>

      {/* Points Transaction Ledger */}
      <section className="mt-8 rounded-3xl border border-white/[0.08] bg-[#181614] p-5 sm:p-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-extrabold text-white">Points Activity Ledger</h2>
            <p className="text-xs text-stone-400">
              Immutable history of every pending, approved, rejected, or reversed reward entry.
            </p>
          </div>
          {loading && <span className="text-xs text-stone-400">Syncing...</span>}
        </div>

        {loading && transactions.length === 0 ? (
          <div className="mt-4">
            <ListPanelSkeleton rows={3} />
          </div>
        ) : transactions.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-white/[0.06] bg-[#12100E] p-8 text-center text-xs text-stone-400">
            <Clock className="mx-auto mb-2 h-6 w-6 text-stone-500" />
            Complete your first delivered order to generate a pending +5 points verification record.
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-stone-400">
                  <th className="py-2.5 pr-4 font-semibold">Transaction</th>
                  <th className="py-2.5 pr-4 font-semibold">Type</th>
                  <th className="py-2.5 pr-4 font-semibold">Order / Ref</th>
                  <th className="py-2.5 pr-4 font-semibold">Points</th>
                  <th className="py-2.5 pr-4 font-semibold">Status</th>
                  <th className="py-2.5 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] tabular-nums">
                {transactions.map((tx) => (
                  <tr key={tx.id} className="text-stone-200">
                    <td className="py-3 pr-4 font-mono text-[11px] text-stone-400">
                      {tx.transaction_id}
                    </td>
                    <td className="py-3 pr-4 font-semibold">
                      {tx.transaction_type === 'ORDER_EARN'
                        ? 'Order Reward'
                        : tx.transaction_type === 'REFERRAL_EARN'
                          ? 'Referral Bonus'
                          : tx.transaction_type}
                    </td>
                    <td className="py-3 pr-4 text-stone-300">{tx.order_number ?? 'Referral'}</td>
                    <td
                      className={`py-3 pr-4 font-extrabold ${
                        tx.points > 0 ? 'text-amber-400' : 'text-red-300'
                      }`}
                    >
                      {tx.points > 0 ? `+${tx.points}` : tx.points}
                    </td>
                    <td className="py-3 pr-4">
                      <span
                        className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-bold ${
                          tx.status === 'APPROVED'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : tx.status === 'PENDING'
                              ? 'bg-amber-500/15 text-amber-300'
                              : 'bg-red-500/15 text-red-300'
                        }`}
                      >
                        {tx.status}
                      </span>
                    </td>
                    <td className="py-3 text-stone-400">
                      {tx.rejection_reason
                        ? tx.rejection_reason
                        : tx.notes || new Date(tx.created_at).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
