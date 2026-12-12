import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  Check,
  Copy,
  Link2,
  MessageCircle,
  Send,
  Share2,
} from 'lucide-react';
import type { AuthUser, PromoCode, WalletSummary } from '../types/bellis';

interface ViralReferralCardProps {
  user: AuthUser | null;
  wallet?: WalletSummary;
  promoCodes: PromoCode[];
  variant?: 'profile' | 'full' | 'home';
  onRequireAuth: () => void;
  onOpenRewards?: () => void;
  onApplyInstantCode?: (code: string) => void;
  onCelebration?: () => void;
}

export const ViralReferralCard: React.FC<ViralReferralCardProps> = ({
  user,
  wallet,
  promoCodes,
  variant = 'profile',
  onRequireAuth,
  onOpenRewards,
  onApplyInstantCode,
  onCelebration,
}) => {
  const [selectedShareMode, setSelectedShareMode] = useState<'personal' | 'campus'>(
    user ? 'personal' : 'campus'
  );
  const [copiedType, setCopiedType] = useState<'code' | 'link' | 'caption' | null>(null);

  const primaryCampusPromo = promoCodes[0] ?? {
    code: 'CAMPUS15',
    discount_type: 'percent' as const,
    discount_value: 15,
    min_order: 150,
    is_active: 1,
    description: '15% off Egerton orders over KSh 150',
  };

  const activeMode = user ? selectedShareMode : 'campus';
  const activeCode =
    activeMode === 'personal' && user ? user.referral_code : primaryCampusPromo.code;

  const shareUrl = useMemo(() => {
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://bellistrips.co.ke';
    const param =
      activeMode === 'personal' && user
        ? `ref=${encodeURIComponent(activeCode)}`
        : `promo=${encodeURIComponent(activeCode)}`;
    return `${origin}/?${param}`;
  }, [activeCode, activeMode, user]);

  const offerHeadline =
    activeMode === 'personal' && user
      ? 'Give KSh 30 Off · Earn +15 Pts'
      : primaryCampusPromo.discount_type === 'percent'
        ? `${primaryCampusPromo.discount_value}% Instant Campus Discount`
        : `KSh ${primaryCampusPromo.discount_value} Instant Campus Discount`;

  const shareCaption = useMemo(() => {
    if (activeMode === 'personal' && user) {
      return `Hungry at Egerton? Use my BellisTrips friend code ${activeCode} at checkout for KSh 30 instant off orders KSh 150+ (delivered hot from 12 Njokerio & Ahero kitchens). Order here: ${shareUrl}`;
    }
    const benefit =
      primaryCampusPromo.discount_type === 'percent'
        ? `${primaryCampusPromo.discount_value}% OFF`
        : `KSh ${primaryCampusPromo.discount_value} OFF`;
    return `Ordering lunch or supper around Egerton? Apply instant BellisTrips code ${activeCode} for ${benefit} (orders KSh ${primaryCampusPromo.min_order}+): ${shareUrl}`;
  }, [activeCode, activeMode, primaryCampusPromo, shareUrl, user]);

  const encodedCaption = encodeURIComponent(shareCaption);
  const encodedUrl = encodeURIComponent(shareUrl);

  const whatsappHref = `https://wa.me/?text=${encodedCaption}`;
  const xShareHref = `https://twitter.com/intent/tweet?text=${encodedCaption}`;
  const telegramHref = `https://t.me/share/url?url=${encodedUrl}&text=${encodedCaption}`;

  const copyValue = async (text: string, type: 'code' | 'link' | 'caption') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      onCelebration?.();
      window.setTimeout(() => setCopiedType(null), 2200);
    } catch {
      setCopiedType(null);
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'BellisTrips Egerton Instant Discount',
          text: shareCaption,
          url: shareUrl,
        });
        onCelebration?.();
        return;
      } catch {
        // Fallback to copying share caption below
      }
    }
    copyValue(shareCaption, 'caption');
  };

  const isWideSplit = variant === 'profile';

  return (
    <section
      aria-label="Personal referral and campus discount pass"
      className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-[#161412]"
    >
      {/* Subtle top warm hairline accent without heavy boxes */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-amber-500/[0.07] blur-3xl"
      />

      {/* Top Editorial Header */}
      <div className="relative flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.08] px-6 py-5 sm:px-7 sm:py-6">
        <div className="max-w-xl space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-stone-400">
            <span className="font-semibold text-amber-400">BellisTrips Campus Pass</span>
            {user && wallet && (
              <>
                <span aria-hidden="true" className="text-stone-600">·</span>
                <span className="text-stone-300 tabular-nums">
                  {wallet.availablePoints} approved pts
                </span>
              </>
            )}
            {user && wallet && wallet.pendingPoints > 0 && (
              <>
                <span aria-hidden="true" className="text-stone-600">·</span>
                <span className="text-stone-400 tabular-nums">
                  {wallet.pendingPoints} pending
                </span>
              </>
            )}
          </div>

          <h2
            style={{ textWrap: 'balance' }}
            className="font-display text-xl font-extrabold tracking-tight text-white sm:text-2xl"
          >
            {offerHeadline}
          </h2>

          <p className="text-xs leading-relaxed text-stone-400 sm:text-sm">
            {activeMode === 'personal' && user
              ? 'Friends enter your code at checkout for KSh 30 instant off (min KSh 150). You earn +15 verified points once their first delivery completes.'
              : `Share instant code ${primaryCampusPromo.code} on WhatsApp, class groups, or socials for immediate checkout savings.`}
          </p>
        </div>

        {/* Interactive Pass Mode Switcher */}
        {user ? (
          <div
            role="group"
            aria-label="Choose shareable discount type"
            className="inline-flex items-center rounded-xl border border-white/[0.08] bg-[#100F0D] p-1 shrink-0"
          >
            <button
              type="button"
              onClick={() => setSelectedShareMode('personal')}
              className={`min-h-[36px] rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeMode === 'personal'
                  ? 'bg-amber-500 text-[#12100E]'
                  : 'text-stone-400 hover:text-white'
              }`}
            >
              Friend Pass
            </button>
            <button
              type="button"
              onClick={() => setSelectedShareMode('campus')}
              className={`min-h-[36px] rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeMode === 'campus'
                  ? 'bg-amber-500 text-[#12100E]'
                  : 'text-stone-400 hover:text-white'
              }`}
            >
              Campus Promo
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onRequireAuth}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-extrabold text-[#12100E] hover:brightness-105 transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Award className="h-3.5 w-3.5" />
            <span>Unlock Personal Code</span>
          </button>
        )}
      </div>

      {/* Architectural Body: Code Spotlight + Clean Share Dispatch */}
      <div
        className={`relative grid grid-cols-1 ${
          isWideSplit ? 'lg:grid-cols-12' : ''
        }`}
      >
        {/* Code Column */}
        <div
          className={`flex flex-col justify-between gap-5 px-6 py-6 sm:px-7 ${
            isWideSplit
              ? 'lg:col-span-6 border-b border-white/[0.08] lg:border-b-0 lg:border-r'
              : 'border-b border-white/[0.08]'
          }`}
        >
          <div>
            <p className="text-xs font-medium text-stone-400">
              {activeMode === 'personal' && user
                ? 'Personal Referral & KSh 30 Checkout Code'
                : 'Verified Instant Checkout Code'}
            </p>
            <p className="mt-2 font-mono text-3xl font-extrabold tracking-[0.14em] text-amber-400 sm:text-4xl tabular-nums select-all">
              {activeCode}
            </p>
            <p className="mt-2 text-xs text-stone-300">
              {activeMode === 'personal' && user
                ? 'KSh 30 off friend’s order · +15 pts you'
                : primaryCampusPromo.description}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => copyValue(activeCode, 'code')}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-amber-500 px-4.5 py-2 text-xs font-extrabold text-[#12100E] hover:brightness-105 transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedType === 'code' ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copiedType === 'code' ? 'Code Copied' : 'Copy Code'}</span>
            </button>

            <button
              type="button"
              onClick={() => copyValue(shareUrl, 'link')}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-white/10 bg-[#1D1A17] px-4 py-2 text-xs font-semibold text-stone-200 hover:border-amber-500/40 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedType === 'link' ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Link2 className="h-3.5 w-3.5 text-stone-400" />
              )}
              <span>{copiedType === 'link' ? 'Link Copied' : 'Copy Invite Link'}</span>
            </button>

            {onApplyInstantCode && activeMode === 'campus' && (
              <button
                type="button"
                onClick={() => onApplyInstantCode(activeCode)}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Use Now</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Share Channels Column */}
        <div
          className={`flex flex-col justify-between gap-4 px-6 py-6 sm:px-7 ${
            isWideSplit ? 'lg:col-span-6' : ''
          }`}
        >
          <div>
            <p className="text-xs font-medium text-stone-400">
              Share with Campus Friends
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onCelebration?.()}
                className="inline-flex min-h-[42px] items-center justify-between rounded-xl border border-white/10 bg-[#1B1815] px-3.5 py-2 text-xs font-semibold text-stone-200 hover:border-amber-500/40 hover:text-white transition-colors whitespace-nowrap"
              >
                <span className="inline-flex items-center gap-2">
                  <MessageCircle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                  <span>WhatsApp</span>
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 text-stone-500 shrink-0" />
              </a>

              <a
                href={xShareHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onCelebration?.()}
                className="inline-flex min-h-[42px] items-center justify-between rounded-xl border border-white/10 bg-[#1B1815] px-3.5 py-2 text-xs font-semibold text-stone-200 hover:border-amber-500/40 hover:text-white transition-colors whitespace-nowrap"
              >
                <span className="inline-flex items-center gap-2">
                  <Share2 className="h-3.5 w-3.5 text-stone-400 shrink-0" />
                  <span>Share on X</span>
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 text-stone-500 shrink-0" />
              </a>

              <a
                href={telegramHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onCelebration?.()}
                className="inline-flex min-h-[42px] items-center justify-between rounded-xl border border-white/10 bg-[#1B1815] px-3.5 py-2 text-xs font-semibold text-stone-200 hover:border-amber-500/40 hover:text-white transition-colors whitespace-nowrap"
              >
                <span className="inline-flex items-center gap-2">
                  <Send className="h-3.5 w-3.5 text-stone-400 shrink-0" />
                  <span>Telegram</span>
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 text-stone-500 shrink-0" />
              </a>

              <button
                type="button"
                onClick={handleNativeShare}
                className="inline-flex min-h-[42px] items-center justify-between rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/20 transition-colors whitespace-nowrap cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <Share2 className="h-3.5 w-3.5 shrink-0" />
                  <span>{copiedType === 'caption' ? 'Caption Copied' : 'IG / TikTok Share'}</span>
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
              </button>
            </div>
          </div>

          {onOpenRewards && (
            <div className="flex items-center justify-between border-t border-white/[0.06] pt-3">
              <span className="text-[11px] text-stone-400">
                Track pending &amp; approved referral points
              </span>
              <button
                type="button"
                onClick={onOpenRewards}
                className="inline-flex items-center gap-1 text-xs font-semibold text-amber-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>View Rewards Wallet</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
