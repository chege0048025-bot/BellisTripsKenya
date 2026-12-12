import type {
  Kitchen,
  Meal,
  MealPlanSlot,
  OrderRecord,
  PricingConfig,
  PromoCode,
  PromotionBanner,
  Review,
} from '../types/bellis';

const CATALOG_CACHE_KEY = 'bellis_offline_catalog_v2';
const PLANNER_CACHE_KEY = 'bellis_meal_planner_v1';
const ORDERS_CACHE_KEY = 'bellis_offline_orders_v1';

export interface CachedCatalogPayload {
  campusZones: string[];
  pricingConfig?: PricingConfig;
  kitchens: Kitchen[];
  meals: Meal[];
  promoCodes?: PromoCode[];
  promotions: PromotionBanner[];
  reviews: Review[];
  cachedAt: string;
}

export function saveOfflineCatalog(payload: Omit<CachedCatalogPayload, 'cachedAt'>): void {
  try {
    const record: CachedCatalogPayload = {
      ...payload,
      cachedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify(record));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadOfflineCatalog(): CachedCatalogPayload | null {
  try {
    const raw = window.localStorage.getItem(CATALOG_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedCatalogPayload;
    if (!Array.isArray(parsed.kitchens) || !Array.isArray(parsed.meals)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveOfflineMealPlan(slots: MealPlanSlot[]): void {
  try {
    window.localStorage.setItem(PLANNER_CACHE_KEY, JSON.stringify(slots));
  } catch {
    // Ignore storage errors
  }
}

export function loadOfflineMealPlan(): MealPlanSlot[] {
  try {
    const raw = window.localStorage.getItem(PLANNER_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? (parsed.filter((item) => item && typeof item === 'object') as MealPlanSlot[])
      : [];
  } catch {
    return [];
  }
}

export function saveOfflineOrders(orders: OrderRecord[]): void {
  try {
    window.localStorage.setItem(ORDERS_CACHE_KEY, JSON.stringify(orders.slice(0, 30)));
  } catch {
    // Ignore storage errors
  }
}

export function loadOfflineOrders(): OrderRecord[] {
  try {
    const raw = window.localStorage.getItem(ORDERS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? (parsed.filter((item) => item && typeof item === 'object' && 'id' in item) as OrderRecord[])
      : [];
  } catch {
    return [];
  }
}

export function clearOfflineUserCaches(): void {
  try {
    window.localStorage.removeItem(PLANNER_CACHE_KEY);
    window.localStorage.removeItem(ORDERS_CACHE_KEY);
  } catch {
    // Ignore storage errors
  }
}
