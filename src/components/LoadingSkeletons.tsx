import React from 'react';

export const HomeCatalogSkeleton: React.FC = () => (
  <div className="mx-auto max-w-7xl px-4 pb-24 pt-5 sm:px-6 space-y-8" aria-busy="true" aria-label="Loading BellisTrips">
    {/* Search Bar Skeleton */}
    <div className="rounded-2xl border border-white/[0.06] bg-[#151311] p-3">
      <div className="flex flex-col gap-2.5 lg:flex-row">
        <div className="h-11 flex-1 animate-pulse rounded-xl bg-[#201D1A]" />
        <div className="flex gap-2">
          <div className="h-11 w-28 animate-pulse rounded-xl bg-[#201D1A]" />
          <div className="h-11 w-32 animate-pulse rounded-xl bg-[#201D1A]" />
        </div>
      </div>
    </div>

    {/* Hero Split Skeleton */}
    <div className="rounded-[28px] border border-white/[0.06] bg-[#14110F] p-6 sm:p-10 grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="lg:col-span-7 space-y-4">
        <div className="h-3.5 w-44 animate-pulse rounded-md bg-[#221E1A]" />
        <div className="h-11 w-4/5 animate-pulse rounded-xl bg-[#25211D]" />
        <div className="h-11 w-3/5 animate-pulse rounded-xl bg-[#25211D]" />
        <div className="h-4 w-5/6 animate-pulse rounded-md bg-[#1D1A17]" />
        <div className="flex gap-3 pt-2">
          <div className="h-11 w-40 animate-pulse rounded-xl bg-amber-500/20" />
          <div className="h-11 w-44 animate-pulse rounded-xl bg-[#201D1A]" />
        </div>
      </div>
      <div className="lg:col-span-5 rounded-3xl border border-white/[0.06] bg-[#181512] p-5 space-y-3">
        <div className="aspect-[16/10] w-full animate-pulse rounded-2xl bg-[#24201C]" />
        <div className="h-6 w-2/3 animate-pulse rounded-lg bg-[#24201C]" />
        <div className="h-4 w-full animate-pulse rounded-md bg-[#1D1A17]" />
      </div>
    </div>

    {/* Category Tiles Skeleton */}
    <div className="flex gap-3 overflow-hidden">
      {[1, 2, 3, 4, 5, 6, 7].map((i) => (
        <div key={i} className="h-20 w-24 shrink-0 animate-pulse rounded-2xl border border-white/[0.05] bg-[#161412]" />
      ))}
    </div>

    {/* Meal Grid Skeleton */}
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {[1, 2, 3, 4, 5, 6].map((i) => (
        <div key={i} className="overflow-hidden rounded-2xl border border-white/[0.06] bg-[#161412]">
          <div className="aspect-[4/3] w-full animate-pulse bg-[#211D1A]" />
          <div className="p-4 space-y-2.5">
            <div className="h-3 w-28 animate-pulse rounded bg-[#211D1A]" />
            <div className="h-5 w-3/4 animate-pulse rounded bg-[#26221E]" />
            <div className="flex items-center justify-between pt-2">
              <div className="h-5 w-20 animate-pulse rounded bg-amber-500/15" />
              <div className="h-9 w-24 animate-pulse rounded-xl bg-[#211D1A]" />
            </div>
          </div>
        </div>
      ))}
    </div>
  </div>
);

export const ListPanelSkeleton: React.FC<{ rows?: number }> = ({ rows = 3 }) => (
  <div className="space-y-3" aria-busy="true">
    {Array.from({ length: rows }).map((_, idx) => (
      <div
        key={idx}
        className="rounded-2xl border border-white/[0.06] bg-[#161412] p-4 flex items-center justify-between gap-4"
      >
        <div className="flex items-center gap-3 flex-1">
          <div className="h-12 w-12 shrink-0 animate-pulse rounded-xl bg-[#221E1A]" />
          <div className="space-y-2 flex-1 max-w-md">
            <div className="h-4 w-2/3 animate-pulse rounded bg-[#25211D]" />
            <div className="h-3 w-1/2 animate-pulse rounded bg-[#1E1B18]" />
          </div>
        </div>
        <div className="h-8 w-24 shrink-0 animate-pulse rounded-lg bg-[#221E1A]" />
      </div>
    ))}
  </div>
);
