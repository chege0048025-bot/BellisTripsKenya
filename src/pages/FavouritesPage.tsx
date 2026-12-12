import React from 'react';
import { ArrowRight, Heart, UtensilsCrossed } from 'lucide-react';
import { MealCard } from '../components/MealCard';
import type { AppTab, AuthUser, Kitchen, Meal } from '../types/bellis';

interface FavouritesPageProps {
  user: AuthUser | null;
  meals: Meal[];
  kitchens: Kitchen[];
  favouriteIds: string[];
  onToggleFavourite: (mealId: string) => void;
  onOpenMeal: (meal: Meal) => void;
  onQuickAdd: (meal: Meal) => void;
  onNavigate: (tab: AppTab) => void;
}

export const FavouritesPage: React.FC<FavouritesPageProps> = ({
  user,
  meals,
  kitchens,
  favouriteIds,
  onToggleFavourite,
  onOpenMeal,
  onQuickAdd,
  onNavigate,
}) => {
  const kitchenById = new Map(kitchens.map((k) => [k.id, k]));
  const favouriteMeals = meals.filter((m) => favouriteIds.includes(m.id));

  return (
    <div className="mx-auto max-w-6xl px-4 pb-24 pt-6 sm:px-6 lg:pb-12 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <p className="text-xs font-semibold text-amber-400">
            {user ? `${user.name.split(' ')[0]}’s Saved Dishes` : 'Saved Dishes'}
          </p>
          <h1 className="mt-1 font-display text-2xl font-extrabold text-white sm:text-3xl">
            Favourite Campus Meals
          </h1>
          <p className="mt-1 text-xs text-stone-400 sm:text-sm">
            One-tap access to your favourite Njokerio and Ahero dishes whenever hunger strikes.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('food')}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-white/10 bg-[#161412] px-4 py-2 text-xs font-semibold text-stone-200 hover:border-amber-500/40 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
        >
          <UtensilsCrossed className="h-4 w-4 text-amber-400" />
          <span>Browse Full Menu</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {favouriteMeals.length === 0 ? (
        <div className="rounded-3xl border border-white/[0.08] bg-[#161412] p-10 text-center space-y-4">
          <Heart className="mx-auto h-10 w-10 text-amber-400" />
          <div>
            <h2 className="font-display text-lg font-bold text-white">No saved favourites yet</h2>
            <p className="mt-1 text-xs text-stone-400 max-w-md mx-auto">
              Tap the heart icon on any Kenyan meal across Home, Menu, or Kitchen pages to save it here for instant reordering.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('food')}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-xs font-extrabold text-[#12100E] hover:brightness-105 transition-all cursor-pointer"
          >
            <span>Explore Campus Dishes</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {favouriteMeals.map((m) => (
            <MealCard
              key={m.id}
              meal={m}
              kitchen={kitchenById.get(m.kitchen_id)}
              isFavourite
              onOpenDetail={onOpenMeal}
              onQuickAdd={onQuickAdd}
              onToggleFavourite={onToggleFavourite}
            />
          ))}
        </div>
      )}
    </div>
  );
};
