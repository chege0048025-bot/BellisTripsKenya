import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  Clock,
  Moon,
  Plus,
  Search,
  ShoppingCart,
  Sparkles,
  Sun,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { ListPanelSkeleton } from '../components/LoadingSkeletons';
import type { AuthUser, Kitchen, Meal, MealPlanSlot } from '../types/bellis';

interface MealPlannerPageProps {
  user: AuthUser | null;
  campusLocation: string;
  meals: Meal[];
  kitchens: Kitchen[];
  slots: MealPlanSlot[];
  loading: boolean;
  isOnline: boolean;
  onSaveSlot: (input: {
    dayOfWeek: number;
    slotType: 'LUNCH' | 'DINNER';
    meal: Meal;
    quantity: number;
    preferredTime: string;
    deliveryZone: string;
    notes: string;
  }) => Promise<void>;
  onRemoveSlot: (dayOfWeek: number, slotType: 'LUNCH' | 'DINNER') => Promise<void>;
  onAddMealsToCart: (mealsToAdd: Array<{ meal: Meal; quantity: number }>) => void;
  onRequireAuth: () => void;
}

const WEEK_DAYS = [
  { index: 0, short: 'Mon', full: 'Monday' },
  { index: 1, short: 'Tue', full: 'Tuesday' },
  { index: 2, short: 'Wed', full: 'Wednesday' },
  { index: 3, short: 'Thu', full: 'Thursday' },
  { index: 4, short: 'Fri', full: 'Friday' },
  { index: 5, short: 'Sat', full: 'Saturday' },
  { index: 6, short: 'Sun', full: 'Sunday' },
];

const LUNCH_TIMES = ['12:00', '12:30', '13:00', '13:30', '14:00'];
const DINNER_TIMES = ['18:30', '19:00', '19:30', '20:00', '20:30'];

function getTodayDayIndex(): number {
  const jsDay = new Date().getDay(); // 0=Sun..6=Sat
  return jsDay === 0 ? 6 : jsDay - 1;
}

function getEffectiveMealPrice(meal: Meal): number {
  return meal.is_student_deal && meal.deal_price && meal.deal_price < meal.base_price
    ? meal.deal_price
    : meal.base_price;
}

export const MealPlannerPage: React.FC<MealPlannerPageProps> = ({
  user,
  campusLocation,
  meals,
  kitchens,
  slots,
  loading,
  isOnline,
  onSaveSlot,
  onRemoveSlot,
  onAddMealsToCart,
  onRequireAuth,
}) => {
  const todayIndex = getTodayDayIndex();
  const kitchenById = useMemo(() => new Map(kitchens.map((k) => [k.id, k])), [kitchens]);
  const mealById = useMemo(() => new Map(meals.map((m) => [m.id, m])), [meals]);

  const [editingTarget, setEditingTarget] = useState<{
    dayOfWeek: number;
    slotType: 'LUNCH' | 'DINNER';
  } | null>(null);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerTime, setPickerTime] = useState('12:30');
  const [pickerQty, setPickerQty] = useState(1);
  const [pickerNotes, setPickerNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const slotMap = useMemo(() => {
    const map = new Map<string, MealPlanSlot>();
    for (const s of slots) {
      map.set(`${s.day_of_week}::${s.slot_type}`, s);
    }
    return map;
  }, [slots]);

  const weeklyStats = useMemo(() => {
    let totalKsh = 0;
    let count = 0;
    for (const s of slots) {
      const m = mealById.get(s.meal_id);
      const unit = m
        ? getEffectiveMealPrice(m)
        : Number(s.meal_deal_price || s.meal_base_price || 0);
      totalKsh += unit * (s.quantity || 1);
      count += 1;
    }
    return {
      count,
      totalKsh,
      avgMeal: count > 0 ? Math.round(totalKsh / count) : 0,
    };
  }, [slots, mealById]);

  const openPicker = (dayOfWeek: number, slotType: 'LUNCH' | 'DINNER') => {
    const existing = slotMap.get(`${dayOfWeek}::${slotType}`);
    setEditingTarget({ dayOfWeek, slotType });
    setPickerSearch('');
    setPickerTime(existing?.preferred_time ?? (slotType === 'LUNCH' ? '12:30' : '19:30'));
    setPickerQty(existing?.quantity ?? 1);
    setPickerNotes(existing?.notes ?? '');
  };

  const handleChooseMeal = async (meal: Meal) => {
    if (!editingTarget) return;
    setSaving(true);
    try {
      await onSaveSlot({
        dayOfWeek: editingTarget.dayOfWeek,
        slotType: editingTarget.slotType,
        meal,
        quantity: pickerQty,
        preferredTime: pickerTime,
        deliveryZone: user?.campus_location || campusLocation,
        notes: pickerNotes,
      });
      setEditingTarget(null);
    } finally {
      setSaving(false);
    }
  };

  const handleQueueDay = (dayIdx: number) => {
    const lunch = slotMap.get(`${dayIdx}::LUNCH`);
    const dinner = slotMap.get(`${dayIdx}::DINNER`);
    const list: Array<{ meal: Meal; quantity: number }> = [];
    for (const s of [lunch, dinner]) {
      if (!s) continue;
      const meal = mealById.get(s.meal_id);
      if (meal && meal.is_available) {
        list.push({ meal, quantity: s.quantity || 1 });
      }
    }
    if (list.length > 0) {
      onAddMealsToCart(list);
    }
  };

  const handleAutoFillWeek = async () => {
    const curatedPool = meals.filter(
      (m) => m.is_available && (m.is_student_deal || m.is_popular) && m.base_price <= 280
    );
    const fallbackPool = meals.filter((m) => m.is_available);
    const pool = curatedPool.length >= 6 ? curatedPool : fallbackPool;
    if (pool.length === 0) return;

    setSaving(true);
    try {
      let cursor = 0;
      for (const day of WEEK_DAYS) {
        for (const slotType of ['LUNCH', 'DINNER'] as const) {
          if (slotMap.has(`${day.index}::${slotType}`)) continue;
          const meal = pool[cursor % pool.length];
          cursor += 1;
          await onSaveSlot({
            dayOfWeek: day.index,
            slotType,
            meal,
            quantity: 1,
            preferredTime: slotType === 'LUNCH' ? '12:30' : '19:30',
            deliveryZone: user?.campus_location || campusLocation,
            notes: 'Student weekly plan',
          });
        }
      }
    } finally {
      setSaving(false);
    }
  };

  const filteredMeals = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return meals
      .filter((m) => {
        if (!m.is_available) return false;
        if (!q) return true;
        const kName = kitchenById.get(m.kitchen_id)?.name.toLowerCase() ?? '';
        return (
          m.name.toLowerCase().includes(q) ||
          m.category.toLowerCase().includes(q) ||
          kName.includes(q)
        );
      })
      .slice(0, 24);
  }, [meals, pickerSearch, kitchenById]);

  const todayLunch = slotMap.get(`${todayIndex}::LUNCH`);
  const todayDinner = slotMap.get(`${todayIndex}::DINNER`);
  const hasTodayMeals = Boolean(todayLunch || todayDinner);

  return (
    <div className="mx-auto max-w-7xl px-4 pb-24 pt-6 sm:px-6 lg:pb-14">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <p className="text-xs font-semibold text-amber-400">
            Weekly Campus Schedule
            {!user && (
              <>
                <span aria-hidden="true" className="mx-2 text-stone-600">·</span>
                <span className="text-stone-400">Saved locally until you sign in</span>
              </>
            )}
          </p>
          <h1 className="mt-1 font-display text-2xl font-extrabold text-white sm:text-3xl">
            Weekly Student Meal Planner
          </h1>
          <p className="mt-1 text-sm text-stone-400">
            Pre-schedule your daily Monday–Sunday lunches and dinners, control your weekly food budget, and queue meals in one tap.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {hasTodayMeals && (
            <button
              type="button"
              onClick={() => handleQueueDay(todayIndex)}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-4 py-2 text-xs font-extrabold text-[#12100E] hover:brightness-105 cursor-pointer whitespace-nowrap"
            >
              <ShoppingCart className="h-4 w-4" />
              <span>Order Today&apos;s Plan</span>
            </button>
          )}
          <button
            type="button"
            disabled={saving || meals.length === 0}
            onClick={handleAutoFillWeek}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/20 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="h-4 w-4" />
            <span>{saving ? 'Updating...' : 'Auto-Fill Balanced Week'}</span>
          </button>
          {!user && (
            <button
              type="button"
              onClick={onRequireAuth}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/15 bg-[#181614] px-4 py-2 text-xs font-semibold text-white hover:border-amber-500/40 cursor-pointer whitespace-nowrap"
            >
              Sign In to Sync
            </button>
          )}
        </div>
      </div>

      {/* Weekly Budget & Status Strip */}
      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-white/[0.08] bg-[#161412] p-4">
          <p className="text-[11px] font-medium text-stone-400">Scheduled Slots</p>
          <p className="mt-1 font-display text-2xl font-extrabold text-white tabular-nums">
            {weeklyStats.count} <span className="text-sm font-medium text-stone-500">/ 14</span>
          </p>
        </div>
        <div className="rounded-2xl border border-amber-500/25 bg-[#181511] p-4">
          <p className="text-[11px] font-medium text-amber-300">Weekly Meal Estimate</p>
          <p className="mt-1 font-display text-2xl font-extrabold text-amber-400 tabular-nums">
            KSh {weeklyStats.totalKsh}
          </p>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#161412] p-4">
          <p className="text-[11px] font-medium text-stone-400">Average Per Meal</p>
          <p className="mt-1 font-display text-2xl font-extrabold text-white tabular-nums">
            KSh {weeklyStats.avgMeal}
          </p>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#161412] p-4">
          <p className="text-[11px] font-medium text-stone-400">Default Drop-Off</p>
          <p className="mt-1 font-display text-lg font-extrabold text-white truncate">
            {user?.campus_location || campusLocation}
          </p>
          {!isOnline && <p className="text-[10px] text-amber-400">Offline cache mode</p>}
        </div>
      </div>

      {/* 7-Day Schedule Grid */}
      {loading ? (
        <div className="mt-6">
          <ListPanelSkeleton rows={4} />
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {WEEK_DAYS.map((day) => {
            const lunchSlot = slotMap.get(`${day.index}::LUNCH`);
            const dinnerSlot = slotMap.get(`${day.index}::DINNER`);
            const isToday = day.index === todayIndex;

            return (
              <section
                key={day.index}
                aria-label={`${day.full} meal schedule`}
                className={`flex flex-col justify-between rounded-3xl border p-4 sm:p-5 ${
                  isToday
                    ? 'border-amber-500/45 bg-[#191612]'
                    : 'border-white/[0.08] bg-[#151311]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
                    <div className="flex items-center gap-2">
                      <CalendarDays className={`h-4 w-4 ${isToday ? 'text-amber-400' : 'text-stone-400'}`} />
                      <h2 className="font-display text-base font-extrabold text-white">
                        {day.full}
                      </h2>
                      {isToday && (
                        <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                          · Today
                        </span>
                      )}
                    </div>

                    {(lunchSlot || dinnerSlot) && (
                      <button
                        type="button"
                        onClick={() => handleQueueDay(day.index)}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-bold text-amber-300 hover:bg-amber-500/20 cursor-pointer whitespace-nowrap"
                      >
                        <ShoppingCart className="h-3 w-3" />
                        <span>Queue Day</span>
                      </button>
                    )}
                  </div>

                  {/* Lunch & Dinner Slots */}
                  <div className="mt-3.5 space-y-3">
                    {(
                      [
                        { type: 'LUNCH' as const, label: 'Lunch', icon: Sun, slot: lunchSlot },
                        { type: 'DINNER' as const, label: 'Dinner', icon: Moon, slot: dinnerSlot },
                      ] as const
                    ).map(({ type, label, icon: SlotIcon, slot }) => {
                      const meal = slot ? mealById.get(slot.meal_id) : undefined;
                      const mealName = meal?.name ?? slot?.meal_name ?? '';
                      const mealImg = meal?.image_url ?? slot?.meal_image_url ?? '/images/food/beef_pilau.jpg';
                      const kitchenName =
                        (meal ? kitchenById.get(meal.kitchen_id)?.name : slot?.kitchen_name) ??
                        'Egerton Partner Kitchen';
                      const unitPrice = meal
                        ? getEffectiveMealPrice(meal)
                        : Number(slot?.meal_deal_price || slot?.meal_base_price || 0);

                      return (
                        <div
                          key={type}
                          className="rounded-2xl border border-white/[0.07] bg-[#100F0D] p-3"
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-stone-300">
                              <SlotIcon className="h-3.5 w-3.5 text-amber-400" />
                              {label}
                            </span>
                            {slot && (
                              <span className="inline-flex items-center gap-1 text-stone-400 tabular-nums">
                                <Clock className="h-3 w-3" />
                                {slot.preferred_time}
                              </span>
                            )}
                          </div>

                          {slot && mealName ? (
                            <div className="mt-2.5 flex items-center gap-3">
                              <img
                                src={mealImg}
                                alt={mealName}
                                referrerPolicy="no-referrer"
                                className="h-12 w-12 rounded-xl object-cover shrink-0 bg-[#1B1815]"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-bold text-white truncate">
                                  {slot.quantity > 1 ? `${slot.quantity}x ` : ''}
                                  {mealName}
                                </p>
                                <p className="text-[11px] text-stone-400 truncate">
                                  {kitchenName} · KSh {unitPrice * (slot.quantity || 1)}
                                </p>
                                <div className="mt-1.5 flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => openPicker(day.index, type)}
                                    className="text-[11px] font-semibold text-amber-400 hover:underline cursor-pointer"
                                  >
                                    Swap Meal
                                  </button>
                                  {meal && meal.is_available && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onAddMealsToCart([{ meal, quantity: slot.quantity || 1 }])
                                      }
                                      className="text-[11px] font-semibold text-stone-300 hover:text-white cursor-pointer"
                                    >
                                      · Order Now
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    aria-label={`Remove ${day.full} ${label}`}
                                    onClick={() => onRemoveSlot(day.index, type)}
                                    className="ml-auto text-stone-500 hover:text-red-400 cursor-pointer p-0.5"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openPicker(day.index, type)}
                              className="mt-2 flex w-full min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/15 bg-[#151311] text-xs font-semibold text-stone-300 hover:border-amber-500/45 hover:text-amber-300 transition-colors cursor-pointer"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              <span>Schedule {label}</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Meal Picker Modal */}
      {editingTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="planner-picker-title"
        >
          <div className="w-full max-w-2xl rounded-3xl border border-white/[0.1] bg-[#161412] p-5 sm:p-6 shadow-2xl my-auto">
            <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] pb-4">
              <div>
                <p className="text-xs font-semibold text-amber-400">
                  {WEEK_DAYS[editingTarget.dayOfWeek]?.full} · {editingTarget.slotType}
                </p>
                <h2 id="planner-picker-title" className="mt-0.5 font-display text-xl font-extrabold text-white">
                  Choose Your Scheduled Meal
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setEditingTarget(null)}
                aria-label="Close meal picker"
                className="rounded-xl border border-white/10 p-2 text-stone-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Schedule Preferences */}
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-[11px] font-medium text-stone-400">Delivery Window</label>
                <select
                  value={pickerTime}
                  onChange={(e) => setPickerTime(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                >
                  {(editingTarget.slotType === 'LUNCH' ? LUNCH_TIMES : DINNER_TIMES).map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-stone-400">Quantity</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={pickerQty}
                  onChange={(e) => setPickerQty(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-stone-400">Note (Optional)</label>
                <input
                  type="text"
                  value={pickerNotes}
                  onChange={(e) => setPickerNotes(e.target.value)}
                  placeholder="e.g., Extra soup"
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-xs text-white placeholder:text-stone-500 focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>

            {/* Search Menu */}
            <div className="relative mt-4">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                type="search"
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                placeholder="Search pilau, ugali, chapati, fries, or hotel..."
                className="w-full rounded-xl border border-white/10 bg-[#0E0D0C] py-2.5 pl-10 pr-4 text-xs text-white placeholder:text-stone-500 focus:border-amber-500 focus:outline-none"
              />
            </div>

            {/* Menu Results */}
            <div className="mt-3 max-h-72 overflow-y-auto space-y-2 pr-1">
              {filteredMeals.length === 0 ? (
                <div className="rounded-2xl border border-white/[0.06] bg-[#100F0D] p-6 text-center text-xs text-stone-400">
                  <UtensilsCrossed className="mx-auto mb-2 h-5 w-5 text-stone-500" />
                  No available meals matched your search.
                </div>
              ) : (
                filteredMeals.map((m) => {
                  const kitchenName = kitchenById.get(m.kitchen_id)?.name ?? 'Partner Kitchen';
                  const price = getEffectiveMealPrice(m);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      disabled={saving}
                      onClick={() => handleChooseMeal(m)}
                      className="flex w-full items-center justify-between gap-3 rounded-2xl border border-white/[0.06] bg-[#100F0D] p-2.5 text-left hover:border-amber-500/45 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={m.image_url}
                          alt={m.name}
                          referrerPolicy="no-referrer"
                          className="h-12 w-12 rounded-xl object-cover shrink-0 bg-[#1B1815]"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">{m.name}</p>
                          <p className="text-[11px] text-stone-400 truncate">
                            {kitchenName} · {m.category}
                          </p>
                        </div>
                      </div>
                      <span className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-extrabold text-[#12100E] shrink-0 tabular-nums">
                        KSh {price}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
