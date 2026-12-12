import React, { useState } from 'react';
import { Clock, Heart, Plus, Star, Utensils } from 'lucide-react';
import type { Kitchen, Meal } from '../types/bellis';

interface MealCardProps {
  meal: Meal;
  kitchen?: Kitchen;
  isFavourite: boolean;
  onOpenDetail: (meal: Meal) => void;
  onQuickAdd: (meal: Meal) => void;
  onToggleFavourite: (mealId: string) => void;
}

export const MealCard: React.FC<MealCardProps> = ({
  meal,
  kitchen,
  isFavourite,
  onOpenDetail,
  onQuickAdd,
  onToggleFavourite,
}) => {
  const [imgError, setImgError] = useState(false);

  const effectivePrice =
    meal.is_student_deal && meal.deal_price && meal.deal_price < meal.base_price
      ? meal.deal_price
      : meal.base_price;

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#181614] transition-all duration-200 hover:-translate-y-0.5 hover:border-amber-500/35">
      {/* Photo Area */}
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#221F1C]">
        <button
          type="button"
          onClick={() => onOpenDetail(meal)}
          className="block h-full w-full cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-amber-500"
          aria-label={`View details for ${meal.name}`}
        >
          {imgError ? (
            <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#231F1B] to-[#141210] p-4 text-stone-400">
              <Utensils className="h-7 w-7 text-amber-400/80" />
              <span className="mt-2 text-xs font-medium text-stone-300 text-center">{meal.name}</span>
            </div>
          ) : (
            <img
              src={meal.image_url}
              alt={meal.name}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          )}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#181614]/85 via-transparent to-black/25" />
        </button>

        {/* Single subtle text tag if Bestseller or Student Deal */}
        {(meal.is_bestseller || meal.is_student_deal) && (
          <span className="pointer-events-none absolute left-3 top-3 rounded-lg bg-[#EA580C] px-2.5 py-1 text-[11px] font-bold tracking-tight text-white shadow-sm">
            {meal.is_student_deal ? 'Student Deal' : 'Bestseller'}
          </span>
        )}

        {/* Favourite Heart Button */}
        <button
          type="button"
          onClick={() => onToggleFavourite(meal.id)}
          aria-label={isFavourite ? `Remove ${meal.name} from favourites` : `Save ${meal.name} to favourites`}
          className="absolute right-2.5 top-2.5 flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm hover:bg-black/75 transition-colors cursor-pointer"
        >
          <Heart className={`h-4 w-4 ${isFavourite ? 'fill-amber-400 text-amber-400' : 'text-white'}`} />
        </button>
      </div>

      {/* Content Area */}
      <div className="flex flex-1 flex-col justify-between p-4">
        <div>
          <button
            type="button"
            onClick={() => onOpenDetail(meal)}
            className="text-left w-full cursor-pointer"
          >
            <h3 className="text-[15px] font-bold text-white leading-snug line-clamp-1 group-hover:text-amber-300 transition-colors">
              {meal.name}
            </h3>
          </button>

          <p className="mt-1 text-xs text-stone-400 truncate">
            {kitchen ? kitchen.name : meal.category}
          </p>

          <div className="mt-2 flex items-center gap-2 text-xs text-stone-300 tabular-nums">
            <span className="inline-flex items-center gap-1 font-semibold text-amber-400">
              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
              {Number.isFinite(Number(meal.rating)) ? Number(meal.rating).toFixed(1) : '5.0'}
            </span>
            <span className="text-stone-500">({meal.review_count})</span>
            <span aria-hidden="true" className="text-stone-600">·</span>
            <span className="inline-flex items-center gap-1 text-stone-400">
              <Clock className="h-3 w-3" />
              {meal.prep_time_label}
            </span>
          </div>
        </div>

        {/* Bottom Price + Quick Add */}
        <div className="mt-3.5 flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
          <div className="flex items-baseline gap-1.5 tabular-nums">
            <span className="text-base font-extrabold text-white">
              KSh {effectivePrice}
            </span>
            {meal.is_student_deal && meal.deal_price && meal.deal_price < meal.base_price && (
              <span className="text-xs text-stone-500 line-through">
                KSh {meal.base_price}
              </span>
            )}
          </div>

          {meal.is_available ? (
            <button
              type="button"
              onClick={() => onQuickAdd(meal)}
              aria-label={`Add ${meal.name} to cart`}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 text-[#12100E] shadow-md shadow-amber-500/20 hover:brightness-110 active:scale-95 transition-all cursor-pointer"
            >
              <Plus className="h-4.5 w-4.5 stroke-[2.5]" />
            </button>
          ) : (
            <span className="text-xs font-semibold text-stone-500">Sold out</span>
          )}
        </div>
      </div>
    </article>
  );
};
