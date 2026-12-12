import React from 'react';
import { Award, Bike, Footprints, Star, Trophy, Truck } from 'lucide-react';
import type { TopRiderLeaderboardEntry } from '../types/bellis';

interface TopRidersLeaderboardProps {
  riders: TopRiderLeaderboardEntry[];
  variant: 'admin' | 'recruitment';
  onOpenRiderManagement?: () => void;
  onApplyClick?: () => void;
}

function getTransportIcon(mode: string) {
  const lower = mode.toLowerCase();
  if (lower.includes('motor')) return Truck;
  if (lower.includes('bicycle') || lower.includes('bike')) return Bike;
  return Footprints;
}

function getRankStyle(index: number): string {
  if (index === 0) return 'bg-amber-500 text-[#12100E]';
  if (index === 1) return 'bg-stone-200 text-[#12100E]';
  if (index === 2) return 'bg-orange-400/90 text-[#12100E]';
  return 'bg-white/[0.06] text-stone-300';
}

export const TopRidersLeaderboard: React.FC<TopRidersLeaderboardProps> = ({
  riders,
  variant,
  onOpenRiderManagement,
  onApplyClick,
}) => {
  const isAdmin = variant === 'admin';

  return (
    <section
      aria-label="Top Riders Leaderboard"
      className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5 sm:p-6 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
            <Trophy className="h-5 w-5" />
          </div>
          <div>
            <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-amber-400">
              {isAdmin ? 'Weekly Fleet Performance · Last 7 Days' : 'Last 7 Days · Verified Campus Drops'}
            </p>
            <h2 className="font-display text-lg font-extrabold text-white">
              {isAdmin ? 'Top Riders Leaderboard' : "This Week's Top Campus Riders"}
            </h2>
          </div>
        </div>

        {isAdmin && onOpenRiderManagement && (
          <button
            type="button"
            onClick={onOpenRiderManagement}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#12100E] px-3.5 text-xs font-bold text-stone-200 hover:border-amber-500/40 hover:text-white cursor-pointer whitespace-nowrap shrink-0"
          >
            <Award className="h-3.5 w-3.5 text-amber-400" />
            Manage Fleet
          </button>
        )}

        {!isAdmin && onApplyClick && (
          <button
            type="button"
            onClick={onApplyClick}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-amber-500/15 border border-amber-500/35 px-3.5 text-xs font-bold text-amber-300 hover:bg-amber-500/25 cursor-pointer whitespace-nowrap shrink-0"
          >
            Join the Leaderboard
          </button>
        )}
      </div>

      {riders.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.06] bg-[#12100E] px-4 py-8 text-center space-y-1.5">
          <p className="text-sm font-semibold text-stone-200">
            No completed rider deliveries recorded this week yet
          </p>
          <p className="text-xs text-stone-400">
            {isAdmin
              ? 'Approved riders automatically appear here once they complete verified OTP deliveries.'
              : 'Be among the first approved campus riders to complete drops and climb the weekly standings.'}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-white/[0.06] rounded-2xl border border-white/[0.06] bg-[#12100E] overflow-hidden">
          {riders.map((rider, idx) => {
            const TransportIcon = getTransportIcon(rider.transport_mode);
            const hasRatings = rider.rating_count > 0;
            const ratingDisplay = hasRatings ? rider.rating_avg.toFixed(1) : 'New';

            return (
              <div
                key={rider.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-white/[0.02]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-extrabold tabular-nums ${getRankStyle(
                      idx
                    )}`}
                  >
                    #{idx + 1}
                  </span>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-semibold text-sm text-white">
                        {rider.preferred_name}
                      </span>
                      <span className="font-mono text-[11px] text-amber-400">
                        {rider.rider_code}
                      </span>
                      {isAdmin && typeof rider.is_online === 'boolean' && (
                        <span
                          className={`text-[10px] font-bold uppercase tracking-wide ${
                            rider.is_online ? 'text-emerald-400' : 'text-stone-500'
                          }`}
                        >
                          · {rider.is_online ? 'Online' : 'Offline'}
                        </span>
                      )}
                    </div>

                    <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-stone-400">
                      <TransportIcon className="h-3 w-3 text-stone-400 shrink-0" />
                      <span>{rider.campus_zone}</span>
                      <span>·</span>
                      <span>{rider.transport_mode}</span>
                      {isAdmin && (
                        <>
                          <span>·</span>
                          <span className="tabular-nums">{rider.punctuality_rate}% on-time</span>
                        </>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-5 shrink-0 tabular-nums">
                  <div className="text-right">
                    <p className="font-mono text-base font-extrabold text-white leading-none">
                      {rider.weekly_deliveries}
                    </p>
                    <p className="mt-1 text-[10px] uppercase tracking-wide text-stone-400">
                      This week · {rider.completed_deliveries} total
                    </p>
                  </div>

                  <div className="min-w-[78px] text-right border-l border-white/[0.08] pl-4">
                    <p className="inline-flex items-center justify-end gap-1 font-mono text-sm font-extrabold text-amber-400 leading-none">
                      <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                      <span>{ratingDisplay}</span>
                    </p>
                    <p className="mt-1 text-[10px] text-stone-400">
                      {hasRatings
                        ? `${rider.rating_count} ${rider.rating_count === 1 ? 'review' : 'reviews'}`
                        : 'No ratings yet'}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
