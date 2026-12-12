import React, { useEffect, useMemo, useState } from 'react';
import { Search, SlidersHorizontal } from 'lucide-react';
import { MealCard } from '../components/MealCard';
import type { Kitchen, Meal } from '../types/bellis';

interface FoodPageProps {
  meals: Meal[];
  kitchens: Kitchen[];
  favouriteIds: string[];
  initialCategory?: string;
  onOpenMeal: (meal: Meal) => void;
  onQuickAdd: (meal: Meal) => void;
  onToggleFavourite: (mealId: string) => void;
}

const FOOD_CATEGORIES = [
  'All',
  'Rice',
  'Ugali',
  'Chapati',
  'Fast Food',
  'Githeri & Mukimo',
  'Meat & Stews',
  'Breakfast & Snacks',
  'Drinks',
];

export const FoodPage: React.FC<FoodPageProps> = ({
  meals,
  kitchens,
  favouriteIds,
  initialCategory = 'All',
  onOpenMeal,
  onQuickAdd,
  onToggleFavourite,
}) => {
  const catalogMaxPrice = useMemo(
    () =>
      Math.max(
        650,
        ...meals.map((m) =>
          m.is_student_deal && m.deal_price ? Math.max(m.base_price, m.deal_price) : m.base_price
        )
      ),
    [meals]
  );

  const [selectedCategory, setSelectedCategory] = useState(initialCategory);
  const [selectedKitchen, setSelectedKitchen] = useState('ALL');
  const [maxPrice, setMaxPrice] = useState<number>(catalogMaxPrice);
  const [onlyAvailable, setOnlyAvailable] = useState(true);
  const [onlyPopular, setOnlyPopular] = useState(false);
  const [onlyDeals, setOnlyDeals] = useState(false);
  const [onlyFast, setOnlyFast] = useState(false);
  const [sortBy, setSortBy] = useState<'popular' | 'price_asc' | 'rating' | 'fastest'>('popular');
  const [query, setQuery] = useState('');

  useEffect(() => {
    setSelectedCategory(initialCategory);
  }, [initialCategory]);

  useEffect(() => {
    setMaxPrice((prev) => (prev === 650 && catalogMaxPrice > 650 ? catalogMaxPrice : Math.min(prev, catalogMaxPrice)));
  }, [catalogMaxPrice]);

  const kitchenById = useMemo(() => new Map(kitchens.map((k) => [k.id, k])), [kitchens]);

  const filteredMeals = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = meals.filter((m) => {
      if (selectedCategory !== 'All' && m.category !== selectedCategory) return false;
      if (selectedKitchen !== 'ALL' && m.kitchen_id !== selectedKitchen) return false;
      const price = m.is_student_deal && m.deal_price ? m.deal_price : m.base_price;
      if (price > maxPrice) return false;
      if (onlyAvailable && !m.is_available) return false;
      if (onlyPopular && !m.is_popular) return false;
      if (onlyDeals && !(m.is_student_deal && m.deal_price && m.deal_price < m.base_price)) return false;
      if (onlyFast && (kitchenById.get(m.kitchen_id)?.est_delivery_min ?? 25) > 20) return false;
      if (q && !m.name.toLowerCase().includes(q) && !m.description.toLowerCase().includes(q)) return false;
      return true;
    });

    return list.sort((a, b) => {
      const pa = a.is_student_deal && a.deal_price ? a.deal_price : a.base_price;
      const pb = b.is_student_deal && b.deal_price ? b.deal_price : b.base_price;
      if (sortBy === 'price_asc') return pa - pb;
      if (sortBy === 'rating') return b.rating - a.rating;
      if (sortBy === 'fastest') {
        const ka = kitchenById.get(a.kitchen_id)?.est_delivery_min ?? 25;
        const kb = kitchenById.get(b.kitchen_id)?.est_delivery_min ?? 25;
        return ka - kb;
      }
      return (b.is_popular ? 1 : 0) - (a.is_popular ? 1 : 0) || b.review_count - a.review_count;
    });
  }, [meals, selectedCategory, selectedKitchen, maxPrice, onlyAvailable, onlyPopular, onlyDeals, onlyFast, sortBy, query, kitchenById]);

  return (
    <div className="mx-auto max-w-7xl px-4 pb-24 pt-6 sm:px-6 lg:pb-12">
      <div className="flex flex-col gap-4 border-b border-white/[0.08] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-extrabold text-white">Discover Kenyan Meals</h1>
          <p className="mt-1 text-sm text-stone-400">
            Browse every authentic dish across campus kitchens. Prices in KSh.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-stone-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter dishes..."
            className="w-full rounded-xl border border-white/10 bg-[#181614] pl-10 pr-3 py-2.5 text-xs text-white placeholder:text-stone-500 focus:border-amber-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Category Buttons */}
      <div className="mt-5 flex gap-2 overflow-x-auto pb-2 no-scrollbar">
        {FOOD_CATEGORIES.map((cat) => {
          const active = selectedCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`min-h-[38px] rounded-xl px-4 py-2 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-[#12100E] shadow-sm'
                  : 'border border-white/[0.08] bg-[#181614] text-stone-300 hover:border-white/25'
              }`}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {/* Filters Toolbar */}
      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-white/[0.08] bg-[#161412] p-3.5 text-xs">
        <div className="flex items-center gap-1.5 text-stone-400">
          <SlidersHorizontal className="h-4 w-4 text-amber-400" />
          <span className="font-semibold text-stone-200">Filters:</span>
        </div>

        <select
          aria-label="Filter by kitchen"
          value={selectedKitchen}
          onChange={(e) => setSelectedKitchen(e.target.value)}
          className="rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-xs text-stone-200 focus:border-amber-500 focus:outline-none"
        >
          <option value="ALL">All Kitchens</option>
          {kitchens.map((k) => (
            <option key={k.id} value={k.id}>
              {k.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Sort meals"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
          className="rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-xs text-stone-200 focus:border-amber-500 focus:outline-none"
        >
          <option value="popular">Most Popular</option>
          <option value="price_asc">Lowest Price</option>
          <option value="rating">Highest Rated</option>
          <option value="fastest">Fastest Delivery</option>
        </select>

        <label className="flex items-center gap-2 text-stone-300 tabular-nums">
          <span>Max KSh {maxPrice}</span>
          <input
            type="range"
            min={20}
            max={catalogMaxPrice}
            step={10}
            value={maxPrice}
            onChange={(e) => setMaxPrice(Number(e.target.value))}
            className="w-24 accent-amber-500 cursor-pointer"
          />
        </label>

        <button
          type="button"
          onClick={() => setMaxPrice((p) => (p === 150 ? catalogMaxPrice : 150))}
          className={`rounded-xl border px-3 py-2 font-semibold cursor-pointer transition-colors whitespace-nowrap ${
            maxPrice <= 150
              ? 'border-amber-500 bg-amber-500/15 text-amber-300'
              : 'border-white/10 bg-[#0E0D0C] text-stone-300'
          }`}
        >
          Under KSh 150
        </button>

        <button
          type="button"
          onClick={() => setOnlyDeals((v) => !v)}
          className={`rounded-xl border px-3 py-2 font-semibold cursor-pointer transition-colors whitespace-nowrap ${
            onlyDeals
              ? 'border-amber-500 bg-amber-500/15 text-amber-300'
              : 'border-white/10 bg-[#0E0D0C] text-stone-300'
          }`}
        >
          Student Deals
        </button>

        <button
          type="button"
          onClick={() => setOnlyFast((v) => !v)}
          className={`rounded-xl border px-3 py-2 font-semibold cursor-pointer transition-colors whitespace-nowrap ${
            onlyFast
              ? 'border-amber-500 bg-amber-500/15 text-amber-300'
              : 'border-white/10 bg-[#0E0D0C] text-stone-300'
          }`}
        >
          Fast &le; 20 min
        </button>

        <button
          type="button"
          onClick={() => setOnlyPopular((v) => !v)}
          className={`rounded-xl border px-3 py-2 font-semibold cursor-pointer transition-colors whitespace-nowrap ${
            onlyPopular
              ? 'border-amber-500 bg-amber-500/15 text-amber-300'
              : 'border-white/10 bg-[#0E0D0C] text-stone-300'
          }`}
        >
          Popular Picks
        </button>

        <button
          type="button"
          onClick={() => setOnlyAvailable((v) => !v)}
          className={`rounded-xl border px-3 py-2 font-semibold cursor-pointer transition-colors whitespace-nowrap ${
            onlyAvailable
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
              : 'border-white/10 bg-[#0E0D0C] text-stone-300'
          }`}
        >
          In Stock Only
        </button>
      </div>

      {/* Results Grid */}
      {filteredMeals.length === 0 ? (
        <div className="mt-10 rounded-3xl border border-white/[0.08] bg-[#181614] p-12 text-center">
          <h2 className="font-display text-lg font-bold text-white">No meals match those filters</h2>
          <p className="mt-1 text-sm text-stone-400">
            Try raising your max price or switching back to &ldquo;All&rdquo; categories.
          </p>
          <button
            type="button"
            onClick={() => {
              setSelectedCategory('All');
              setSelectedKitchen('ALL');
              setMaxPrice(catalogMaxPrice);
              setOnlyPopular(false);
              setOnlyDeals(false);
              setOnlyFast(false);
              setQuery('');
            }}
            className="mt-4 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-[#12100E] cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredMeals.map((meal) => (
            <MealCard
              key={meal.id}
              meal={meal}
              kitchen={kitchenById.get(meal.kitchen_id)}
              isFavourite={favouriteIds.includes(meal.id)}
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
