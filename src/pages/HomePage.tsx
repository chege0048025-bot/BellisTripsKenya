import React, { useState } from 'react';
import {
  ArrowRight,
  Bike,
  CalendarDays,
  ChevronDown,
  Clock,
  Coffee,
  Drumstick,
  Flame,
  MapPin,
  Package,
  Search,
  ShoppingBag,
  Sparkles,
  Star,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { HotelBrandCover } from '../components/HotelBrandCover';
import { MealCard } from '../components/MealCard';
import type {
  AppTab,
  AuthUser,
  Kitchen,
  Meal,
  MealPlanSlot,
  OrderRecord,
  PricingConfig,
  PromotionBanner,
} from '../types/bellis';
import {
  buildSmartCampusPicks,
  computeZoneDeliveryEta,
} from '../utils/campusIntelligence';

interface HomePageProps {
  user: AuthUser | null;
  campusLocation: string;
  campusZones?: string[];
  onChangeCampus?: (zone: string) => void;
  pricingConfig?: PricingConfig;
  meals: Meal[];
  kitchens: Kitchen[];
  promotions: PromotionBanner[];
  favouriteIds: string[];
  recentMealIds: string[];
  frequentMealIds: string[];
  recentSearches: string[];
  mealPlanSlots?: MealPlanSlot[];
  orders?: OrderRecord[];
  onRecordSearch: (q: string) => void;
  onNavigate: (tab: AppTab) => void;
  onSelectCategoryForFood: (category: string) => void;
  onOpenMeal: (meal: Meal) => void;
  onQuickAdd: (meal: Meal) => void;
  onToggleFavourite: (mealId: string) => void;
  onOpenKitchen: (kitchenId: string) => void;
}

const HOME_CATEGORIES = [
  { id: 'All', label: 'All Meals', icon: UtensilsCrossed },
  { id: 'Rice', label: 'Pilau & Rice', icon: Flame },
  { id: 'Ugali', label: 'Ugali Meals', icon: UtensilsCrossed },
  { id: 'Chapati', label: 'Chapati Combos', icon: Sparkles },
  { id: 'Fast Food', label: 'Burgers & Chips', icon: Drumstick },
  { id: 'Githeri & Mukimo', label: 'Githeri & Mukimo', icon: UtensilsCrossed },
  { id: 'Meat & Stews', label: 'Meat & Stews', icon: Drumstick },
  { id: 'Breakfast & Snacks', label: 'Chai & Snacks', icon: Coffee },
  { id: 'Drinks', label: 'Juices & Drinks', icon: Coffee },
];

export const HomePage: React.FC<HomePageProps> = ({
  user,
  campusLocation,
  campusZones = [],
  onChangeCampus,
  pricingConfig,
  meals,
  kitchens,
  promotions: _promotions,
  favouriteIds,
  recentMealIds,
  frequentMealIds,
  recentSearches: _recentSearches,
  mealPlanSlots = [],
  orders = [],
  onRecordSearch,
  onNavigate,
  onSelectCategoryForFood,
  onOpenMeal,
  onQuickAdd,
  onToggleFavourite,
  onOpenKitchen,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [mealShowcaseTab, setMealShowcaseTab] = useState<'smart' | 'popular' | 'deals' | 'again'>('smart');
  const [kitchenFilter, setKitchenFilter] = useState<'all' | 'njokerio' | 'ahero' | 'open'>('all');

  const kitchenById = new Map(kitchens.map((k) => [k.id, k]));

  const normalizedQ = searchQuery.trim().toLowerCase();
  const matchingMeals = normalizedQ
    ? meals.filter(
        (m) =>
          m.name.toLowerCase().includes(normalizedQ) ||
          m.category.toLowerCase().includes(normalizedQ) ||
          m.description.toLowerCase().includes(normalizedQ) ||
          (kitchenById.get(m.kitchen_id)?.name.toLowerCase().includes(normalizedQ) ?? false)
      )
    : [];

  const matchingKitchens = normalizedQ
    ? kitchens.filter(
        (k) =>
          k.name.toLowerCase().includes(normalizedQ) ||
          k.campus_area.toLowerCase().includes(normalizedQ) ||
          k.location_detail.toLowerCase().includes(normalizedQ)
      )
    : [];

  const popularMeals = meals.filter((m) => m.is_popular).slice(0, 6);
  const studentDeals = meals.filter((m) => m.is_student_deal).slice(0, 6);
  const recentMeals = recentMealIds
    .map((id) => meals.find((m) => m.id === id))
    .filter((m): m is Meal => Boolean(m));
  const frequentMeals = frequentMealIds
    .map((id) => meals.find((m) => m.id === id))
    .filter((m): m is Meal => Boolean(m));

  const orderAgainMeals = Array.from(
    new Map([...frequentMeals, ...recentMeals].map((m) => [m.id, m])).values()
  ).slice(0, 6);

  const { context: smartContext, picks: smartPicks } = buildSmartCampusPicks({
    meals,
    kitchens,
    favouriteIds,
    recentMealIds,
    frequentMealIds,
    mealPlanSlots,
    orders,
    limit: 6,
  });
  const smartReasonByMealId = new Map(smartPicks.map((p) => [p.meal.id, p.reason]));
  const zoneEta = computeZoneDeliveryEta(campusLocation, kitchens);

  const hasOrderAgain = orderAgainMeals.length > 0;
  const activeMealTab =
    mealShowcaseTab === 'again' && !hasOrderAgain
      ? 'smart'
      : mealShowcaseTab === 'smart' && smartPicks.length === 0
        ? 'popular'
        : mealShowcaseTab;
  const displayedMeals =
    activeMealTab === 'smart'
      ? smartPicks.map((p) => p.meal)
      : activeMealTab === 'deals'
        ? studentDeals
        : activeMealTab === 'again'
          ? orderAgainMeals
          : popularMeals;

  const filteredKitchens = kitchens.filter((k) => {
    if (kitchenFilter === 'njokerio') return k.campus_area.toLowerCase().includes('njokerio');
    if (kitchenFilter === 'ahero') return k.campus_area.toLowerCase().includes('ahero');
    if (kitchenFilter === 'open') return k.is_open;
    return true;
  });

  const firstName = user ? user.name.split(' ')[0] : 'Karibu';

  const insideFee = pricingConfig?.insideCampusFee ?? 40;
  const standardFee = pricingConfig?.njokerioAheroStandardFee ?? 50;
  const tattonFee = pricingConfig?.tattonFee ?? 65;

  const zoneOptions = campusZones.length > 0 ? campusZones : [campusLocation];

  return (
    <div className="mx-auto max-w-7xl px-4 pb-24 pt-5 sm:px-6 lg:pb-14">
      {/* SECTION 1: Iconic Delivery-Company Hero Stage (Uncluttered Editorial Photography + Unified Delivery Command Bar) */}
      <section
        aria-label="Order campus meals and errands"
        className="relative overflow-hidden rounded-[28px] border border-white/[0.08] bg-[#12100E] shadow-2xl"
      >
        {/* Full-Bleed Culinary Photography with Asymmetric Scrim Preserving Open Food Showcase on Right */}
        <div className="pointer-events-none absolute inset-0">
          <img
            src="/images/food/hero_egerton_feast.jpg"
            alt="Steaming beef pilau, crispy fries, grilled chicken, and golden chapatis from Egerton partner kitchens"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover object-[72%_32%] opacity-75 sm:opacity-85"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0D0C0B] via-[#0D0C0B]/88 lg:via-[#0D0C0B]/72 to-[#0D0C0B]/15" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0D0C0B]/92 via-transparent to-[#0D0C0B]/30" />
        </div>

        <div className="relative flex min-h-[410px] flex-col justify-between gap-10 px-6 py-8 sm:px-10 sm:py-11 lg:min-h-[470px] lg:px-12 lg:py-12">
          {/* Top Editorial Pitch + Unified Delivery Command Bar */}
          <div className="max-w-2xl space-y-5">
            <p className="text-xs font-medium tracking-wide text-stone-300">
              <span className="font-semibold text-amber-400">
                {user ? `Karibu back, ${firstName}` : 'Egerton University & Njoro'}
              </span>
              <span aria-hidden="true" className="mx-2 text-stone-600">·</span>
              <span>{kitchens.length || 12} Verified Partner Kitchens</span>
            </p>

            <h1
              style={{ textWrap: 'balance' }}
              className="font-display text-[clamp(2.35rem,4.7vw,3.95rem)] font-extrabold tracking-tight text-white leading-[1.03]"
            >
              Order hot campus meals.{' '}
              <span className="bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 bg-clip-text text-transparent">
                Delivered fast.
              </span>
            </h1>

            <p className="max-w-xl text-sm leading-relaxed text-stone-200 sm:text-base">
              Fresh Kenyan dishes from Njokerio &amp; Ahero kitchens and hostel errands brought to your door in{' '}
              <span className="font-semibold text-white tabular-nums">{zoneEta.rangeLabel}</span>.
            </p>

            {/* Unified Delivery Company Command Bar: Zone Selector + Dish Search + Single Primary CTA */}
            <div className="rounded-2xl border border-white/15 bg-[#151311]/95 p-1.5 shadow-2xl backdrop-blur-md">
              <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center">
                {/* Delivery Zone Picker */}
                <div className="relative flex min-h-[46px] items-center gap-2 rounded-xl px-3 sm:w-[195px] sm:shrink-0 sm:border-r sm:border-white/[0.08] sm:rounded-r-none">
                  <MapPin className="h-4 w-4 text-amber-400 shrink-0" />
                  <label htmlFor="hero-campus-zone" className="sr-only">
                    Delivery zone
                  </label>
                  <select
                    id="hero-campus-zone"
                    value={campusLocation}
                    onChange={(e) => onChangeCampus?.(e.target.value)}
                    disabled={!onChangeCampus}
                    className="w-full appearance-none bg-transparent pr-5 text-xs font-semibold text-white focus:outline-none cursor-pointer truncate"
                  >
                    {zoneOptions.map((zone) => (
                      <option key={zone} value={zone} className="bg-[#161412] text-white">
                        {zone}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-stone-400" />
                </div>

                {/* Live Search Input */}
                <div className="relative flex-1 min-w-0">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && searchQuery.trim()) {
                        onRecordSearch(searchQuery.trim());
                      }
                    }}
                    aria-label="Search meals, kitchens, or dishes"
                    placeholder="Search pilau, burgers, chapati, or kitchens..."
                    className="w-full min-h-[46px] rounded-xl bg-transparent py-2.5 pl-9 pr-9 text-sm text-white placeholder:text-stone-400 focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-stone-400 hover:text-white cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {/* Single Dominant Primary CTA */}
                <button
                  type="button"
                  onClick={() => {
                    if (searchQuery.trim()) onRecordSearch(searchQuery.trim());
                    onNavigate('food');
                  }}
                  className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-6 py-2.5 text-sm font-extrabold text-[#12100E] shadow-lg shadow-amber-500/20 hover:brightness-105 transition-all cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>Find Food</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Bottom Clean Single-Line Delivery Metadata + Quiet Text Actions */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.08] pt-4 text-xs text-stone-300">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
              <span>
                Inside Campus <strong className="text-amber-400">KSh {insideFee}</strong>
              </span>
              <span aria-hidden="true" className="text-stone-600">·</span>
              <span>
                Hostels <strong className="text-white">KSh {standardFee}</strong>
              </span>
              <span aria-hidden="true" className="text-stone-600">·</span>
              <span>
                Tatton <strong className="text-white">KSh {tattonFee}</strong>
              </span>
              <span aria-hidden="true" className="text-stone-600">·</span>
              <span>{zoneEta.openCount || kitchens.length || 12} Open Now</span>
            </div>

            <div className="flex items-center gap-5 font-semibold">
              <button
                type="button"
                onClick={() => onNavigate('errands')}
                className="inline-flex items-center gap-1 text-stone-200 hover:text-amber-400 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Book an Errand</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('group')}
                className="inline-flex items-center gap-1 text-stone-200 hover:text-amber-400 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Group Order</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Instant Live Search Results Drawer Right Beneath Hero */}
      {normalizedQ && (
        <section aria-label="Search results" className="mt-4 rounded-2xl border border-amber-500/30 bg-[#151311] p-5 shadow-2xl">
          <div className="flex items-center justify-between gap-4 border-b border-white/[0.08] pb-3">
            <h2 className="font-display text-base font-bold text-white sm:text-lg">
              Results for &ldquo;{searchQuery}&rdquo; · {matchingMeals.length} meals · {matchingKitchens.length} kitchens
            </h2>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-xs font-semibold text-amber-400 hover:underline cursor-pointer whitespace-nowrap"
            >
              Clear Search
            </button>
          </div>

          {matchingMeals.length === 0 && matchingKitchens.length === 0 ? (
            <p className="mt-4 text-sm text-stone-400">
              No exact meal or kitchen matched &ldquo;{searchQuery}&rdquo;. Try &ldquo;pilau&rdquo;, &ldquo;burger&rdquo;, &ldquo;chapati&rdquo;, or{' '}
              <button
                type="button"
                onClick={() => onNavigate('errands')}
                className="font-semibold text-amber-400 underline cursor-pointer"
              >
                book a custom campus errand
              </button>
              .
            </p>
          ) : (
            <div className="mt-4 space-y-5">
              {matchingKitchens.length > 0 && (
                <div>
                  <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-stone-400">
                    Matching Kitchens
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {matchingKitchens.slice(0, 4).map((k) => (
                      <button
                        key={k.id}
                        type="button"
                        onClick={() => onOpenKitchen(k.id)}
                        className="flex items-center gap-3 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#181614] p-2.5 text-left hover:border-amber-500/40 transition-colors cursor-pointer"
                      >
                        <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-white/[0.06]">
                          <HotelBrandCover kitchen={k} meals={meals} variant="compact" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-white truncate">{k.name}</p>
                          <p className="mt-0.5 text-[11px] text-stone-400 truncate">
                            {k.campus_area} · {k.is_open ? 'Open' : 'Closed'} · {Number.isFinite(Number(k.rating)) ? Number(k.rating).toFixed(1) : '5.0'}★
                          </p>
                          <p className="mt-0.5 text-[11px] font-semibold text-amber-400 tabular-nums">
                            {k.est_delivery_min}–{k.est_delivery_max} min
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {matchingMeals.length > 0 && (
                <div>
                  <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-stone-400">
                    Matching Meals
                  </p>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {matchingMeals.slice(0, 8).map((meal) => (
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
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* SECTION 1C: Horizontal Category Discovery Bar */}
      <section aria-label="Food categories" className="mt-7">
        <div className="flex gap-2.5 overflow-x-auto pb-1 no-scrollbar">
          {HOME_CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategoryForFood(cat.id)}
                className="flex min-w-[104px] flex-col items-center gap-2 rounded-2xl border border-white/[0.08] bg-[#161412] px-3.5 py-3 text-center hover:border-amber-500/45 hover:bg-[#1E1A16] transition-colors cursor-pointer shrink-0"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#241F1A] text-amber-400">
                  <Icon className="h-4.5 w-4.5" />
                </span>
                <span className="text-xs font-semibold text-stone-200 whitespace-nowrap">
                  {cat.label}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* SECTION 2: Curated Campus Food Showcase (Smart Time-Aware + Segmented Tabs) */}
      <section aria-label="Curated campus meals" className="mt-10">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
          <div>
            <h2 className="font-display text-xl font-extrabold text-white sm:text-2xl">
              {activeMealTab === 'smart'
                ? smartContext.headline
                : 'Curated Campus Meals'}
            </h2>
            <p className="mt-0.5 text-xs text-stone-400">
              {activeMealTab === 'smart'
                ? `${smartContext.windowLabel} · ${smartContext.subline}`
                : 'Authentic student favourites, verified deals, and quick reorders'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div
              role="tablist"
              aria-label="Filter curated meals"
              className="flex flex-wrap items-center gap-1 rounded-xl border border-white/[0.08] bg-[#161412] p-1"
            >
              {smartPicks.length > 0 && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeMealTab === 'smart'}
                  onClick={() => setMealShowcaseTab('smart')}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    activeMealTab === 'smart'
                      ? 'bg-amber-500 text-[#12100E]'
                      : 'text-stone-300 hover:text-white'
                  }`}
                >
                  For {smartContext.slot}
                </button>
              )}
              <button
                type="button"
                role="tab"
                aria-selected={activeMealTab === 'popular'}
                onClick={() => setMealShowcaseTab('popular')}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  activeMealTab === 'popular'
                    ? 'bg-amber-500 text-[#12100E]'
                    : 'text-stone-300 hover:text-white'
                }`}
              >
                Popular Now
              </button>
              {studentDeals.length > 0 && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeMealTab === 'deals'}
                  onClick={() => setMealShowcaseTab('deals')}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    activeMealTab === 'deals'
                      ? 'bg-amber-500 text-[#12100E]'
                      : 'text-stone-300 hover:text-white'
                  }`}
                >
                  Student Deals
                </button>
              )}
              {hasOrderAgain && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeMealTab === 'again'}
                  onClick={() => setMealShowcaseTab('again')}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    activeMealTab === 'again'
                      ? 'bg-amber-500 text-[#12100E]'
                      : 'text-stone-300 hover:text-white'
                  }`}
                >
                  Order Again
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => onNavigate('food')}
              className="text-xs font-bold text-amber-400 hover:underline cursor-pointer whitespace-nowrap"
            >
              Full Menu ({meals.length}) &rarr;
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {displayedMeals.map((meal) => {
            const smartReason =
              activeMealTab === 'smart' ? smartReasonByMealId.get(meal.id) : undefined;
            return (
              <div key={meal.id} className="flex flex-col">
                {smartReason && (
                  <p className="mb-1.5 px-1 text-[11px] font-semibold text-amber-300/90 truncate">
                    {smartReason}
                  </p>
                )}
                <div className="flex-1">
                  <MealCard
                    meal={meal}
                    kitchen={kitchenById.get(meal.kitchen_id)}
                    isFavourite={favouriteIds.includes(meal.id)}
                    onOpenDetail={onOpenMeal}
                    onQuickAdd={onQuickAdd}
                    onToggleFavourite={onToggleFavourite}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* SECTION 3: Symmetrical 4-Column Campus Services & Logistics Strip */}
      <section aria-label="Campus delivery and dispatch services" className="mt-10">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-4">
          <div>
            <p className="text-xs font-semibold text-amber-400">Beyond Hot Meals</p>
            <h2 className="mt-0.5 font-display text-xl font-extrabold text-white sm:text-2xl">
              Campus Errands, Group Orders &amp; Weekly Plans
            </h2>
          </div>

          <button
            type="button"
            onClick={() => onNavigate(user?.role === 'rider' ? 'rider_dashboard' : 'riders')}
            className="inline-flex items-center gap-2 text-xs font-semibold text-stone-300 hover:text-amber-400 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Bike className="h-4 w-4 text-amber-400 shrink-0" />
            <span>
              {user?.role === 'rider' ? 'Open Rider Hub & Offers' : 'Deliver with BellisTrips'}
            </span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => onNavigate('errands')}
            className="group flex flex-col justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#161412] p-5 text-left hover:border-amber-500/40 hover:-translate-y-0.5 transition-all cursor-pointer"
          >
            <div className="flex items-center justify-between">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/12 text-amber-400">
                <Package className="h-5 w-5" />
              </span>
              <span className="text-xs font-semibold text-stone-400 tabular-nums">
                From KSh {insideFee}
              </span>
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-white group-hover:text-amber-300 transition-colors">
                Campus Errands
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-stone-400">
                Printing, parcel drops, and hostel-to-gate handoffs across campus.
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-400">
              <span>Book Errand</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('errands')}
            className="group flex flex-col justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#161412] p-5 text-left hover:border-amber-500/40 hover:-translate-y-0.5 transition-all cursor-pointer"
          >
            <div className="flex items-center justify-between">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/12 text-amber-400">
                <ShoppingBag className="h-5 w-5" />
              </span>
              <span className="text-xs font-semibold text-stone-400 tabular-nums">
                Hostels KSh {standardFee}
              </span>
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-white group-hover:text-amber-300 transition-colors">
                Shop Pickups
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-stone-400">
                Supermarket, pharmacy, and kiosk runs delivered to your room.
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-400">
              <span>Request Pickup</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('planner')}
            className="group flex flex-col justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#161412] p-5 text-left hover:border-amber-500/40 hover:-translate-y-0.5 transition-all cursor-pointer"
          >
            <div className="flex items-center justify-between">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/12 text-amber-400">
                <CalendarDays className="h-5 w-5" />
              </span>
              <span className="text-xs font-semibold text-stone-400">Mon–Sun</span>
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-white group-hover:text-amber-300 transition-colors">
                Weekly Meal Planner
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-stone-400">
                Pre-schedule lectures-week lunches and suppers with one-tap checkout.
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-400">
              <span>Plan Week</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('group')}
            className="group flex flex-col justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#161412] p-5 text-left hover:border-amber-500/40 hover:-translate-y-0.5 transition-all cursor-pointer"
          >
            <div className="flex items-center justify-between">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/12 text-amber-400">
                <Users className="h-5 w-5" />
              </span>
              <span className="text-xs font-semibold text-stone-400">Live Split</span>
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-white group-hover:text-amber-300 transition-colors">
                Group Order
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-stone-400">
                Share one live link with roommates and split delivery automatically.
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-400">
              <span>Start Group</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </button>
        </div>
      </section>

      {/* SECTION 4: Egerton Partner Kitchens with Branded Multi-Dish Covers */}
      <section aria-label="Egerton partner kitchens" className="mt-10">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
          <div>
            <h2 className="font-display text-xl font-extrabold text-white sm:text-2xl">
              Egerton Partner Kitchens
            </h2>
            <p className="mt-0.5 text-xs text-stone-400">
              {kitchens.length} verified hotels with authentic campus menus and live kitchen hours
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Filter partner kitchens"
            className="flex flex-wrap items-center gap-1 rounded-xl border border-white/[0.08] bg-[#161412] p-1"
          >
            {(
              [
                ['all', `All (${kitchens.length})`],
                ['njokerio', 'Njokerio'],
                ['ahero', 'Ahero'],
                ['open', 'Open Now'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={kitchenFilter === key}
                onClick={() => setKitchenFilter(key)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  kitchenFilter === key
                    ? 'bg-amber-500 text-[#12100E]'
                    : 'text-stone-300 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {filteredKitchens.map((k) => (
            <button
              key={k.id}
              type="button"
              onClick={() => onOpenKitchen(k.id)}
              className="group overflow-hidden rounded-2xl border border-white/[0.08] bg-[#161412] text-left hover:border-amber-500/35 transition-all cursor-pointer"
            >
              <HotelBrandCover kitchen={k} meals={meals} variant="card" />
              <div className="p-3.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 text-stone-300 truncate">
                    <MapPin className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                    {k.location_detail}
                  </span>
                  <span className="inline-flex items-center gap-1 font-bold text-amber-400 tabular-nums shrink-0">
                    <Star className="h-3.5 w-3.5 fill-amber-400" />
                    {Number.isFinite(Number(k.rating)) ? Number(k.rating).toFixed(1) : '5.0'}
                  </span>
                </div>
                <div className="mt-2.5 flex items-center justify-between text-xs text-stone-300 tabular-nums border-t border-white/[0.06] pt-2">
                  <span className="inline-flex items-center gap-1 text-stone-400">
                    <Clock className="h-3 w-3" />
                    {k.est_delivery_min}-{k.est_delivery_max} min
                  </span>
                  <span className="font-semibold text-stone-200">
                    KSh {k.delivery_fee} · Tatton {tattonFee}
                  </span>
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
