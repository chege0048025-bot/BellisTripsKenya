import React, { useMemo, useState } from 'react';
import type { Kitchen, Meal } from '../types/bellis';

interface HotelBrandCoverProps {
  kitchen: Kitchen;
  meals: Meal[];
  variant?: 'card' | 'banner' | 'compact';
  showStatusBadge?: boolean;
  rightOverlay?: React.ReactNode;
}

const FALLBACK_FOOD_IMG = '/images/food/beef_pilau.jpg';

export const HotelBrandCover: React.FC<HotelBrandCoverProps> = ({
  kitchen,
  meals,
  variant = 'card',
  showStatusBadge = true,
  rightOverlay,
}) => {
  const [failedSrcs, setFailedSrcs] = useState<Record<string, boolean>>({});

  const collageImages = useMemo(() => {
    const kitchenMeals = meals.filter((m) => m.kitchen_id === kitchen.id);
    const seen = new Set<string>();
    const list: Array<{ src: string; alt: string }> = [];

    if (kitchen.cover_image) {
      seen.add(kitchen.cover_image);
      list.push({ src: kitchen.cover_image, alt: `${kitchen.name} signature dish` });
    }

    for (const m of kitchenMeals) {
      if (m.image_url && !seen.has(m.image_url)) {
        seen.add(m.image_url);
        list.push({ src: m.image_url, alt: `${kitchen.name} - ${m.name}` });
      }
      if (list.length >= 4) break;
    }

    while (list.length < 3) {
      const nextFallback = kitchenMeals[list.length]?.image_url || kitchen.cover_image || FALLBACK_FOOD_IMG;
      list.push({ src: nextFallback, alt: `${kitchen.name} meal` });
    }

    return list.slice(0, 4);
  }, [kitchen.id, kitchen.name, kitchen.cover_image, meals]);

  const resolveSrc = (src: string) => (failedSrcs[src] ? FALLBACK_FOOD_IMG : src);
  const markFailed = (src: string) => {
    setFailedSrcs((prev) => (prev[src] ? prev : { ...prev, [src]: true }));
  };

  if (variant === 'compact') {
    return (
      <div className="relative h-14 w-20 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#1B1815]">
        <div className="grid h-full w-full grid-cols-2 grid-rows-2 gap-0.5 bg-[#0E0D0C]">
          {collageImages.slice(0, 4).map((item, idx) => (
            <img
              key={`${item.src}-${idx}`}
              src={resolveSrc(item.src)}
              alt={item.alt}
              onError={() => markFailed(item.src)}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          ))}
        </div>
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
        <span className="pointer-events-none absolute bottom-1 left-1 right-1 truncate text-[9px] font-extrabold tracking-tight text-amber-300">
          {kitchen.name.toUpperCase()}
        </span>
      </div>
    );
  }

  const isBanner = variant === 'banner';

  return (
    <div
      className={`relative w-full overflow-hidden bg-[#161412] ${
        isBanner ? 'h-60 sm:h-76' : 'aspect-[16/10]'
      }`}
    >
      {/* Multi-Dish Branded Collage */}
      <div className="grid h-full w-full grid-cols-12 gap-0.5 bg-[#0E0D0C]">
        <div className="col-span-7 h-full overflow-hidden">
          <img
            src={resolveSrc(collageImages[0].src)}
            alt={collageImages[0].alt}
            loading={isBanner ? 'eager' : 'lazy'}
            onError={() => markFailed(collageImages[0].src)}
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        </div>

        <div className="col-span-5 grid h-full grid-rows-2 gap-0.5">
          <div className="overflow-hidden">
            <img
              src={resolveSrc(collageImages[1].src)}
              alt={collageImages[1].alt}
              loading={isBanner ? 'eager' : 'lazy'}
              onError={() => markFailed(collageImages[1].src)}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
          </div>
          <div className="grid grid-cols-2 gap-0.5 overflow-hidden">
            <img
              src={resolveSrc(collageImages[2].src)}
              alt={collageImages[2].alt}
              loading={isBanner ? 'eager' : 'lazy'}
              onError={() => markFailed(collageImages[2].src)}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
            <img
              src={resolveSrc((collageImages[3] ?? collageImages[1]).src)}
              alt={(collageImages[3] ?? collageImages[1]).alt}
              loading={isBanner ? 'eager' : 'lazy'}
              onError={() => markFailed((collageImages[3] ?? collageImages[1]).src)}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          </div>
        </div>
      </div>

      {/* Editorial Obsidian Scrim */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0E0D0C]/95 via-[#0E0D0C]/45 to-black/25" />

      {/* Top Overlay: Area + Optional Single Open/Closed Status */}
      <div className="pointer-events-none absolute left-3 right-3 top-3 flex items-center justify-between gap-2">
        <span className="rounded-lg border border-white/15 bg-[#0E0D0C]/80 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-amber-300 backdrop-blur-sm">
          {kitchen.campus_area}
        </span>

        {showStatusBadge && (
          <span
            className={`rounded-lg px-2.5 py-0.5 text-[11px] font-bold ${
              kitchen.is_open ? 'bg-emerald-500 text-black' : 'bg-stone-800/90 text-stone-200'
            }`}
          >
            {kitchen.is_open ? (isBanner ? 'Open Now' : 'Open') : isBanner ? 'Currently Closed' : 'Closed'}
          </span>
        )}
      </div>

      {/* Bottom Hotel Brand Name Artwork Overlay */}
      <div
        className={`absolute bottom-3 left-3.5 right-3.5 flex items-end justify-between gap-3 ${
          isBanner ? 'sm:bottom-5 sm:left-6 sm:right-6' : ''
        }`}
      >
        <div className="min-w-0">
          <div className="mb-1 h-0.5 w-8 rounded-full bg-amber-400" />
          {isBanner ? (
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-white drop-shadow sm:text-4xl truncate">
              {kitchen.name}
            </h1>
          ) : (
            <p className="font-display text-base font-extrabold tracking-tight text-white drop-shadow truncate group-hover:text-amber-300 transition-colors">
              {kitchen.name}
            </p>
          )}
          <p className="text-[11px] font-medium text-stone-300/90 truncate">
            {isBanner
              ? `${kitchen.categories.slice(0, 4).join(' · ')}`
              : `${kitchen.categories.slice(0, 2).join(' · ')}`}
          </p>
        </div>

        {rightOverlay}
      </div>
    </div>
  );
};
