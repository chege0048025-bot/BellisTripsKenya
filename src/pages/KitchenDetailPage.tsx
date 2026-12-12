import React, { useState } from 'react';
import { ChevronLeft, Clock, MapPin, Star } from 'lucide-react';
import { HotelBrandCover } from '../components/HotelBrandCover';
import { MealCard } from '../components/MealCard';
import type { Kitchen, Meal, Review } from '../types/bellis';

interface KitchenDetailPageProps {
  kitchen: Kitchen;
  meals: Meal[];
  reviews: Review[];
  favouriteIds: string[];
  onBack: () => void;
  onOpenMeal: (meal: Meal) => void;
  onQuickAdd: (meal: Meal) => void;
  onToggleFavourite: (mealId: string) => void;
}

export const KitchenDetailPage: React.FC<KitchenDetailPageProps> = ({
  kitchen,
  meals,
  reviews,
  favouriteIds,
  onBack,
  onOpenMeal,
  onQuickAdd,
  onToggleFavourite,
}) => {
  const [catFilter, setCatFilter] = useState('All');

  const kitchenMeals = meals.filter((m) => m.kitchen_id === kitchen.id);
  const categories = ['All', ...Array.from(new Set(kitchenMeals.map((m) => m.category)))];
  const visibleMeals =
    catFilter === 'All' ? kitchenMeals : kitchenMeals.filter((m) => m.category === catFilter);
  const kitchenReviews = reviews.filter((r) => r.kitchen_id === kitchen.id);

  return (
    <div className="mx-auto max-w-7xl px-4 pb-24 pt-5 sm:px-6 lg:pb-12">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#181614] px-3 py-2 text-xs font-semibold text-stone-200 hover:border-amber-500/40 cursor-pointer"
      >
        <ChevronLeft className="h-4 w-4" />
        <span>Back</span>
      </button>

      {/* Kitchen Branded Multi-Dish Hero Cover */}
      <div className="mt-4 overflow-hidden rounded-3xl border border-white/[0.08] bg-[#181614]">
        <HotelBrandCover
          kitchen={kitchen}
          meals={meals}
          variant="banner"
          rightOverlay={
            <div className="hidden sm:flex items-center gap-3 rounded-xl border border-white/10 bg-[#0E0D0C]/80 px-3.5 py-2 text-xs text-stone-200 tabular-nums backdrop-blur-sm shrink-0">
              <span className="inline-flex items-center gap-1 font-bold text-amber-400">
                <Star className="h-4 w-4 fill-amber-400" />
                {Number.isFinite(Number(kitchen.rating)) ? Number(kitchen.rating).toFixed(1) : '5.0'} ({kitchen.review_count})
              </span>
              <span aria-hidden="true">·</span>
              <span>KSh {kitchen.delivery_fee} hostels (Tatton KSh 65)</span>
            </div>
          }
        />

        <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-3 text-xs text-stone-300 border-t border-white/[0.06]">
          <div className="flex items-start gap-2">
            <MapPin className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-white">{kitchen.campus_area}</p>
              <p className="text-stone-400">{kitchen.location_detail}</p>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <Clock className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-white">Opening Hours</p>
              <p className="text-stone-400">{kitchen.opening_hours}</p>
            </div>
          </div>
          <div>
            <p className="font-semibold text-white">About this Kitchen</p>
            <p className="text-stone-400 leading-relaxed">{kitchen.description}</p>
          </div>
        </div>
      </div>

      {/* Menu Category Filter */}
      <div className="mt-6 flex gap-2 overflow-x-auto pb-2 no-scrollbar">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCatFilter(cat)}
            className={`min-h-[38px] rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap ${
              catFilter === cat
                ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-[#12100E]'
                : 'border border-white/10 bg-[#181614] text-stone-300 hover:border-white/25'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Complete Menu */}
      <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {visibleMeals.map((meal) => (
          <MealCard
            key={meal.id}
            meal={meal}
            kitchen={kitchen}
            isFavourite={favouriteIds.includes(meal.id)}
            onOpenDetail={onOpenMeal}
            onQuickAdd={onQuickAdd}
            onToggleFavourite={onToggleFavourite}
          />
        ))}
      </div>

      {/* Kitchen Reviews */}
      {kitchenReviews.length > 0 && (
        <section className="mt-10">
          <h2 className="font-display text-xl font-extrabold text-white">Verified Customer Reviews</h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {kitchenReviews.map((r) => (
              <div key={r.id} className="rounded-2xl border border-white/[0.08] bg-[#181614] p-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-white">{r.user_name}</span>
                  <span className="inline-flex items-center gap-1 font-bold text-amber-400">
                    <Star className="h-3.5 w-3.5 fill-amber-400" />
                    {r.rating}.0
                  </span>
                </div>
                <p className="mt-1.5 text-sm text-stone-300">{r.comment}</p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
