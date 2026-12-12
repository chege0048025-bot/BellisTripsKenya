import {
  EGERTON_HOSTELS,
  INSIDE_CAMPUS_ZONE,
  OUTSIDE_CAMPUS_ZONE,
} from '../types/bellis';
import type {
  CartItem,
  Kitchen,
  Meal,
  MealPlanSlot,
  OrderRecord,
  PricingConfig,
  PromoCode,
} from '../types/bellis';

export interface CampusTimeContext {
  slot: 'Breakfast' | 'Lunch' | 'Supper';
  windowLabel: string;
  headline: string;
  subline: string;
  preferredCategories: string[];
  weekday: string;
  plannerDayIndex: number; // 0 = Mon .. 6 = Sun
  plannerSlotType: 'LUNCH' | 'DINNER';
  plannerSlotLabel: string;
}

export interface SmartMealRecommendation {
  meal: Meal;
  kitchen?: Kitchen;
  reason: string;
  price: number;
}

export interface SmartCartSavingsHint {
  kind: 'READY' | 'THRESHOLD';
  code: string;
  label: string;
  estimatedSaving?: number;
}

export interface CartPairingSuggestion {
  meal: Meal;
  kitchenName: string;
  price: number;
  reason: string;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

export function getMealEffectivePrice(meal: Meal): number {
  return meal.is_student_deal && meal.deal_price && meal.deal_price < meal.base_price
    ? meal.deal_price
    : meal.base_price;
}

export function getCampusTimeContext(date = new Date()): CampusTimeContext {
  // Prefer East Africa Time (EAT / Africa/Nairobi) when supported, fallback to local clock
  let hour = date.getHours();
  let dayIdx = date.getDay();
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Nairobi',
      hour: 'numeric',
      hour12: false,
      weekday: 'long',
    }).formatToParts(date);
    const hourStr = parts.find((p) => p.type === 'hour')?.value;
    const weekdayStr = parts.find((p) => p.type === 'weekday')?.value;
    if (hourStr !== undefined) {
      const parsed = Number(hourStr);
      if (Number.isFinite(parsed)) hour = parsed % 24;
    }
    if (weekdayStr) {
      const found = WEEKDAYS.findIndex((d) => d.toLowerCase() === weekdayStr.toLowerCase());
      if (found >= 0) dayIdx = found;
    }
  } catch {
    // Fallback cleanly to local client clock
  }

  const weekday = WEEKDAYS[dayIdx] ?? 'Monday';
  const plannerDayIndex = (dayIdx + 6) % 7;

  if (hour >= 5 && hour < 11) {
    return {
      slot: 'Breakfast',
      windowLabel: 'Morning Campus Hours',
      headline: 'Chai, Mandazi & Warm Morning Plates',
      subline: 'Fast-prep kitchens open for early lectures & morning study sessions.',
      preferredCategories: ['Breakfast & Snacks', 'Chapati', 'Drinks'],
      weekday,
      plannerDayIndex,
      plannerSlotType: 'LUNCH',
      plannerSlotLabel: 'Lunch',
    };
  }

  if (hour >= 11 && hour < 16) {
    return {
      slot: 'Lunch',
      windowLabel: 'Egerton Lunch Window',
      headline: 'Hot Pilau, Ugali Combos & Quick Campus Lunch',
      subline: 'Prioritizing open Njokerio & Ahero kitchens with the fastest current dispatch.',
      preferredCategories: ['Rice', 'Ugali', 'Chapati', 'Fast Food', 'Githeri & Mukimo'],
      weekday,
      plannerDayIndex,
      plannerSlotType: 'LUNCH',
      plannerSlotLabel: 'Lunch',
    };
  }

  return {
    slot: 'Supper',
    windowLabel: 'Supper & Late Study Hours',
    headline: 'Hearty Supper Bowls, Nyama & Student Deals',
    subline: 'Curated evening meals & combo pairings delivered straight to your hostel block.',
    preferredCategories: ['Meat & Stews', 'Rice', 'Fast Food', 'Chapati', 'Ugali'],
    weekday,
    plannerDayIndex,
    plannerSlotType: 'DINNER',
    plannerSlotLabel: 'Dinner',
  };
}

export function computeZoneDeliveryEta(
  campusLocation: string,
  kitchens: Kitchen[]
): { rangeLabel: string; openCount: number } {
  const openKitchens = kitchens.filter((k) => k.is_open);
  const pool = openKitchens.length > 0 ? openKitchens : kitchens;
  if (pool.length === 0) {
    return { rangeLabel: '20–35 min', openCount: 0 };
  }

  const avgMin = Math.round(pool.reduce((s, k) => s + k.est_delivery_min, 0) / pool.length);
  const avgMax = Math.round(pool.reduce((s, k) => s + k.est_delivery_max, 0) / pool.length);

  const norm = campusLocation.trim().toLowerCase();
  const zoneOffset =
    norm === 'tatton'
      ? 6
      : norm.includes('inside campus')
        ? -2
        : 2;

  const lo = Math.max(12, avgMin + zoneOffset);
  const hi = Math.max(lo + 8, avgMax + zoneOffset);
  return {
    rangeLabel: `${lo}–${hi} min`,
    openCount: openKitchens.length,
  };
}

export function buildSmartCampusPicks(params: {
  meals: Meal[];
  kitchens: Kitchen[];
  favouriteIds: string[];
  recentMealIds: string[];
  frequentMealIds: string[];
  mealPlanSlots?: MealPlanSlot[];
  orders?: OrderRecord[];
  limit?: number;
}): { context: CampusTimeContext; picks: SmartMealRecommendation[] } {
  const {
    meals,
    kitchens,
    favouriteIds,
    recentMealIds,
    frequentMealIds,
    mealPlanSlots = [],
    orders = [],
    limit = 3,
  } = params;

  const context = getCampusTimeContext();
  const kitchenById = new Map(kitchens.map((k) => [k.id, k]));
  const mealById = new Map(meals.map((m) => [m.id, m]));
  const favSet = new Set(favouriteIds);
  const recentSet = new Set(recentMealIds);
  const freqRank = new Map(frequentMealIds.map((id, idx) => [id, idx]));

  // Check if user scheduled a meal for today's day & slot
  const todaysPlannedSlot = mealPlanSlots.find(
    (s) =>
      s.day_of_week === context.plannerDayIndex &&
      s.slot_type === context.plannerSlotType
  );
  const plannedMealId = todaysPlannedSlot?.meal_id ?? null;

  // Infer preferred budget comfort from user's past food orders if available
  const foodTotals = orders
    .filter((o) => o.order_type === 'food' && o.subtotal > 0)
    .map((o) => o.subtotal);
  const avgOrderBudget =
    foodTotals.length > 0
      ? foodTotals.reduce((a, b) => a + b, 0) / foodTotals.length
      : null;

  const scored: Array<{ meal: Meal; score: number; reason: string }> = [];

  for (const meal of meals) {
    if (!meal.is_available) continue;
    const kitchen = kitchenById.get(meal.kitchen_id);
    if (kitchen && !kitchen.is_open) continue;

    const price = getMealEffectivePrice(meal);
    let score = meal.rating * 10 + Math.min(20, meal.review_count * 0.4);
    let reason = `${kitchen?.name ?? meal.category} · ${meal.prep_time_label}`;

    if (plannedMealId && meal.id === plannedMealId) {
      score += 120;
      reason = `On your ${context.weekday} ${context.plannerSlotLabel} plan`;
    } else if (freqRank.has(meal.id)) {
      score += 60 - Math.min(20, (freqRank.get(meal.id) ?? 0) * 5);
      reason = `Your frequent reorder · ${kitchen?.est_delivery_min ?? 20} min`;
    } else if (favSet.has(meal.id)) {
      score += 48;
      reason = `Saved favourite · Ready in ${meal.prep_time_label}`;
    } else if (meal.is_student_deal && meal.deal_price && meal.deal_price < meal.base_price) {
      const pct = Math.round(((meal.base_price - meal.deal_price) / meal.base_price) * 100);
      score += 38;
      reason = `Student deal · Save ${pct}% today`;
    } else if (context.preferredCategories.includes(meal.category)) {
      score += 28;
      reason = `Great for ${context.slot.toLowerCase()} · ${kitchen?.est_delivery_min ?? 20} min`;
    } else if (recentSet.has(meal.id)) {
      score += 18;
      reason = `Recently viewed · ${meal.prep_time_label}`;
    }

    if (kitchen && kitchen.est_delivery_min <= 20) {
      score += 10;
    }
    if (avgOrderBudget !== null && price <= avgOrderBudget * 1.15) {
      score += 8;
    }

    scored.push({ meal, score, reason });
  }

  // Diversify across kitchens and categories so recommendations don't repeat the same kitchen twice
  scored.sort((a, b) => b.score - a.score);
  const picks: SmartMealRecommendation[] = [];
  const usedKitchens = new Set<string>();
  const usedIds = new Set<string>();

  for (const candidate of scored) {
    if (picks.length >= limit) break;
    if (usedIds.has(candidate.meal.id)) continue;
    if (usedKitchens.has(candidate.meal.kitchen_id) && scored.length > limit * 2) continue;

    usedIds.add(candidate.meal.id);
    usedKitchens.add(candidate.meal.kitchen_id);
    picks.push({
      meal: candidate.meal,
      kitchen: kitchenById.get(candidate.meal.kitchen_id),
      reason: candidate.reason,
      price: getMealEffectivePrice(candidate.meal),
    });
  }

  // Fallback fill if strict kitchen diversity left empty slots
  if (picks.length < limit) {
    for (const candidate of scored) {
      if (picks.length >= limit) break;
      if (usedIds.has(candidate.meal.id)) continue;
      usedIds.add(candidate.meal.id);
      picks.push({
        meal: candidate.meal,
        kitchen: kitchenById.get(candidate.meal.kitchen_id),
        reason: candidate.reason,
        price: getMealEffectivePrice(candidate.meal),
      });
    }
  }

  // Ensure planned meal stays valid even if mealById check needed
  void mealById;

  return { context, picks };
}

export function suggestSameKitchenPairings(params: {
  cartItems: CartItem[];
  meals: Meal[];
  kitchens: Kitchen[];
}): CartPairingSuggestion[] {
  const { cartItems, meals, kitchens } = params;
  if (cartItems.length === 0 || meals.length === 0) return [];

  const cartMealIds = new Set(cartItems.map((c) => c.meal.id));
  const cartKitchenIds = new Set(cartItems.map((c) => c.meal.kitchen_id));
  const hasDrinkInCart = cartItems.some((c) => c.meal.category === 'Drinks');
  const kitchenById = new Map(kitchens.map((k) => [k.id, k]));

  const candidates = meals
    .filter((m) => m.is_available && !cartMealIds.has(m.id) && cartKitchenIds.has(m.kitchen_id))
    .map((m) => {
      const price = getMealEffectivePrice(m);
      let score = m.rating * 5;
      let reason = 'Same kitchen · +KSh 0 extra delivery';

      if (!hasDrinkInCart && m.category === 'Drinks') {
        score += 45;
        reason = 'Add a drink · +KSh 0 extra delivery';
      } else if (m.category === 'Chapati' || m.category === 'Breakfast & Snacks') {
        score += 30;
        reason = 'Side pairing · +KSh 0 extra delivery';
      } else if (price <= 150) {
        score += 20;
      }

      if (price <= 180) score += 10;

      return { meal: m, score, price, reason };
    })
    .sort((a, b) => b.score - a.score);

  return candidates.slice(0, 2).map((c) => ({
    meal: c.meal,
    kitchenName: kitchenById.get(c.meal.kitchen_id)?.name ?? 'Same Kitchen',
    price: c.price,
    reason: c.reason,
  }));
}

export function analyzeCartSavings(params: {
  subtotal: number;
  promoCodes: PromoCode[];
  appliedPromo: string | null;
}): SmartCartSavingsHint | null {
  const { subtotal, promoCodes, appliedPromo } = params;
  if (appliedPromo || subtotal <= 0) return null;

  const activePromos = promoCodes.filter((p) => p.is_active);
  let bestReady: { code: string; saving: number } | null = null;
  let closestThreshold: { code: string; needed: number; desc: string } | null = null;

  for (const promo of activePromos) {
    if (subtotal >= promo.min_order) {
      const saving =
        promo.discount_type === 'percent'
          ? Math.round((subtotal * promo.discount_value) / 100)
          : Math.min(subtotal, promo.discount_value);
      if (!bestReady || saving > bestReady.saving) {
        bestReady = { code: promo.code, saving };
      }
    } else {
      const needed = promo.min_order - subtotal;
      if (needed > 0 && needed <= 100 && (!closestThreshold || needed < closestThreshold.needed)) {
        const benefit =
          promo.discount_type === 'percent'
            ? `${promo.discount_value}% off`
            : `KSh ${promo.discount_value} off`;
        closestThreshold = { code: promo.code, needed, desc: benefit };
      }
    }
  }

  if (bestReady && bestReady.saving > 0) {
    return {
      kind: 'READY',
      code: bestReady.code,
      estimatedSaving: bestReady.saving,
      label: `Save KSh ${bestReady.saving} with ${bestReady.code}`,
    };
  }

  if (closestThreshold) {
    return {
      kind: 'THRESHOLD',
      code: closestThreshold.code,
      label: `Add KSh ${closestThreshold.needed} more to unlock ${closestThreshold.desc} (${closestThreshold.code})`,
    };
  }

  return null;
}

export function estimateCheckoutDeliveryFee(
  deliveryZone: string,
  distanceKm: number,
  pricingConfig: PricingConfig,
  kitchenCount = 1
): number {
  const stops = Math.max(1, kitchenCount);
  let perStop = pricingConfig.njokerioAheroStandardFee;
  if (deliveryZone === OUTSIDE_CAMPUS_ZONE) {
    perStop = Math.round(Math.max(1, Math.min(100, distanceKm || 1)) * pricingConfig.offCampusPerKmRate);
  } else if (deliveryZone === INSIDE_CAMPUS_ZONE) {
    perStop = pricingConfig.insideCampusFee;
  } else if (deliveryZone === 'Tatton') {
    perStop = pricingConfig.tattonFee;
  } else if ((EGERTON_HOSTELS as readonly string[]).includes(deliveryZone)) {
    perStop = pricingConfig.njokerioAheroStandardFee;
  }
  return perStop * stops;
}
