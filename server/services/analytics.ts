import type { DatabaseSync } from 'node:sqlite';

export interface DailyRevenuePoint {
  date: string;
  label: string;
  grossRevenue: number;
  paidRevenue: number;
  deliveryFees: number;
  ordersCount: number;
  foodOrders: number;
  errandOrders: number;
}

export interface PeakHourPoint {
  hour: number;
  hourLabel: string;
  shortLabel: string;
  ordersCount: number;
  grossRevenue: number;
  foodCount: number;
  errandCount: number;
  isPeak: boolean;
}

export interface TopKitchenMetric {
  kitchenId: string;
  kitchenName: string;
  campusArea: string;
  grossRevenue: number;
  ordersCount: number;
  unitsSold: number;
  avgOrderValue: number;
  rating: number;
  isOpen: boolean;
}

export interface AdminAnalyticsPayload {
  daysWindow: number;
  timezone: string;
  generatedAt: string;
  summary: {
    todayGrossRevenue: number;
    todayOrdersCount: number;
    windowGrossRevenue: number;
    windowPaidRevenue: number;
    windowOrdersCount: number;
    avgOrderValue: number;
    peakHourLabel: string;
    peakHourOrders: number;
    topKitchenName: string;
    topKitchenRevenue: number;
    completionRate: number;
    paidSharePercent: number;
  };
  dailyRevenue: DailyRevenuePoint[];
  peakHours: PeakHourPoint[];
  topKitchens: TopKitchenMetric[];
}

const NAIROBI_DATE_FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Nairobi',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const NAIROBI_HOUR_FMT = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Nairobi',
  hour: '2-digit',
  hour12: false,
});

const NAIROBI_SHORT_DATE_FMT = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Africa/Nairobi',
  month: 'short',
  day: 'numeric',
});

function toNairobiDateAndHour(iso: string): { dateKey: string; hour: number } | null {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return null;
  const dateKey = NAIROBI_DATE_FMT.format(dt);
  const rawHour = Number.parseInt(NAIROBI_HOUR_FMT.format(dt), 10);
  const hour = Number.isFinite(rawHour) ? rawHour % 24 : 0;
  return { dateKey, hour };
}

function buildHourLabels(hour: number): { hourLabel: string; shortLabel: string } {
  const padded = String(hour).padStart(2, '0');
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  const suffix = hour < 12 ? 'a' : 'p';
  return {
    hourLabel: `${padded}:00`,
    shortLabel: `${hour12}${suffix}`,
  };
}

function safeParseOrderItems(raw: unknown): Array<{
  kitchenId?: string;
  kitchenName?: string;
  quantity?: number;
  lineTotal?: number;
}> {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function getAdminAnalytics(
  db: DatabaseSync,
  rawDays = 14,
  nowDate: Date = new Date()
): AdminAnalyticsPayload {
  const daysWindow = Math.max(7, Math.min(30, Math.round(Number(rawDays) || 14)));
  const dailyMap = new Map<string, DailyRevenuePoint>();
  const dayKeys: string[] = [];

  // Build gap-free date buckets in Africa/Nairobi ending on nowDate
  const baseMs = nowDate.getTime();
  for (let offset = daysWindow - 1; offset >= 0; offset -= 1) {
    const sample = new Date(baseMs - offset * 86_400_000);
    const dateKey = NAIROBI_DATE_FMT.format(sample);
    if (!dailyMap.has(dateKey)) {
      dayKeys.push(dateKey);
      dailyMap.set(dateKey, {
        date: dateKey,
        label: NAIROBI_SHORT_DATE_FMT.format(sample),
        grossRevenue: 0,
        paidRevenue: 0,
        deliveryFees: 0,
        ordersCount: 0,
        foodOrders: 0,
        errandOrders: 0,
      });
    }
  }
  const todayKey = dayKeys[dayKeys.length - 1] ?? NAIROBI_DATE_FMT.format(nowDate);
  const windowStartKey = dayKeys[0] ?? todayKey;

  const peakHours: PeakHourPoint[] = Array.from({ length: 24 }, (_, hour) => {
    const labels = buildHourLabels(hour);
    return {
      hour,
      hourLabel: labels.hourLabel,
      shortLabel: labels.shortLabel,
      ordersCount: 0,
      grossRevenue: 0,
      foodCount: 0,
      errandCount: 0,
      isPeak: false,
    };
  });

  const kitchenRows = db
    .prepare(`SELECT id, name, campus_area, rating, is_open FROM kitchens`)
    .all() as Array<{
    id: string;
    name: string;
    campus_area: string;
    rating: number;
    is_open: number;
  }>;

  const kitchenById = new Map(kitchenRows.map((k) => [k.id, k]));
  const kitchenStats = new Map<
    string,
    {
      kitchenId: string;
      kitchenName: string;
      campusArea: string;
      grossRevenue: number;
      orderIds: Set<string>;
      unitsSold: number;
      rating: number;
      isOpen: boolean;
    }
  >();

  for (const k of kitchenRows) {
    kitchenStats.set(k.id, {
      kitchenId: k.id,
      kitchenName: k.name,
      campusArea: k.campus_area,
      grossRevenue: 0,
      orderIds: new Set<string>(),
      unitsSold: 0,
      rating: Number(k.rating || 0),
      isOpen: Boolean(k.is_open),
    });
  }

  const allOrders = db
    .prepare(
      `SELECT id, order_type, kitchen_id, items_json, subtotal, delivery_fee, total_amount, payment_status, status, created_at
       FROM orders
       ORDER BY created_at ASC`
    )
    .all() as Array<{
    id: string;
    order_type: string;
    kitchen_id: string | null;
    items_json: string;
    subtotal: number;
    delivery_fee: number;
    total_amount: number;
    payment_status: string;
    status: string;
    created_at: string;
  }>;

  let totalNonCancelled = 0;
  let totalCompleted = 0;
  let windowGrossRevenue = 0;
  let windowPaidRevenue = 0;
  let windowOrdersCount = 0;

  for (const ord of allOrders) {
    if (ord.status === 'CANCELLED') continue;
    totalNonCancelled += 1;
    if (ord.status === 'DELIVERED') {
      totalCompleted += 1;
    }

    const totalAmt = Math.max(0, Number(ord.total_amount || 0));
    const deliveryFee = Math.max(0, Number(ord.delivery_fee || 0));
    const isPaid = ord.payment_status === 'PAID';
    const isFood = ord.order_type === 'food';

    const local = toNairobiDateAndHour(ord.created_at);
    if (local) {
      // Peak order hours include all active orders across history for clear campus rhythm
      const hourBucket = peakHours[local.hour];
      if (hourBucket) {
        hourBucket.ordersCount += 1;
        hourBucket.grossRevenue += totalAmt;
        if (isFood) hourBucket.foodCount += 1;
        else hourBucket.errandCount += 1;
      }

      if (local.dateKey >= windowStartKey && local.dateKey <= todayKey) {
        windowGrossRevenue += totalAmt;
        if (isPaid) windowPaidRevenue += totalAmt;
        windowOrdersCount += 1;
      }

      const dayBucket = dailyMap.get(local.dateKey);
      if (dayBucket) {
        dayBucket.grossRevenue += totalAmt;
        if (isPaid) dayBucket.paidRevenue += totalAmt;
        dayBucket.deliveryFees += deliveryFee;
        dayBucket.ordersCount += 1;
        if (isFood) dayBucket.foodOrders += 1;
        else dayBucket.errandOrders += 1;
      }
    }

    if (isFood) {
      const items = safeParseOrderItems(ord.items_json);
      if (items.length > 0) {
        for (const item of items) {
          const kId = (item.kitchenId && String(item.kitchenId)) || ord.kitchen_id || '';
          const kMeta = kitchenById.get(kId);
          const kName =
            kMeta?.name ||
            (item.kitchenName && String(item.kitchenName)) ||
            'BellisTrips Partner';
          const key = kId || `name:${kName}`;
          let agg = kitchenStats.get(key);
          if (!agg) {
            agg = {
              kitchenId: key,
              kitchenName: kName,
              campusArea: kMeta?.campus_area ?? 'Egerton',
              grossRevenue: 0,
              orderIds: new Set<string>(),
              unitsSold: 0,
              rating: Number(kMeta?.rating || 0),
              isOpen: Boolean(kMeta?.is_open ?? 1),
            };
            kitchenStats.set(key, agg);
          }
          agg.grossRevenue += Math.max(0, Number(item.lineTotal || 0));
          agg.unitsSold += Math.max(0, Number(item.quantity || 0));
          agg.orderIds.add(ord.id);
        }
      } else if (ord.kitchen_id) {
        const kMeta = kitchenById.get(ord.kitchen_id);
        let agg = kitchenStats.get(ord.kitchen_id);
        if (!agg) {
          agg = {
            kitchenId: ord.kitchen_id,
            kitchenName: kMeta?.name ?? 'BellisTrips Partner',
            campusArea: kMeta?.campus_area ?? 'Egerton',
            grossRevenue: 0,
            orderIds: new Set<string>(),
            unitsSold: 0,
            rating: Number(kMeta?.rating || 0),
            isOpen: Boolean(kMeta?.is_open ?? 1),
          };
          kitchenStats.set(ord.kitchen_id, agg);
        }
        agg.grossRevenue += Math.max(0, Number(ord.subtotal || totalAmt));
        agg.orderIds.add(ord.id);
      }
    }
  }

  let maxHourOrders = 0;
  for (const h of peakHours) {
    if (h.ordersCount > maxHourOrders) maxHourOrders = h.ordersCount;
  }
  let peakHourBucket: PeakHourPoint | null = null;
  for (const h of peakHours) {
    if (maxHourOrders > 0 && h.ordersCount === maxHourOrders) {
      h.isPeak = true;
      if (!peakHourBucket) peakHourBucket = h;
    }
  }

  const topKitchens: TopKitchenMetric[] = Array.from(kitchenStats.values())
    .map((k) => {
      const ordersCount = k.orderIds.size;
      return {
        kitchenId: k.kitchenId,
        kitchenName: k.kitchenName,
        campusArea: k.campusArea,
        grossRevenue: Math.round(k.grossRevenue),
        ordersCount,
        unitsSold: k.unitsSold,
        avgOrderValue: ordersCount > 0 ? Math.round(k.grossRevenue / ordersCount) : 0,
        rating: k.rating,
        isOpen: k.isOpen,
      };
    })
    .sort((a, b) => {
      if (b.grossRevenue !== a.grossRevenue) return b.grossRevenue - a.grossRevenue;
      if (b.ordersCount !== a.ordersCount) return b.ordersCount - a.ordersCount;
      return b.rating - a.rating;
    });

  const todayBucket = dailyMap.get(todayKey);
  const topKitchen = topKitchens[0];
  const peakHourLabel =
    peakHourBucket && maxHourOrders > 0
      ? `${peakHourBucket.hourLabel} – ${String((peakHourBucket.hour + 1) % 24).padStart(2, '0')}:00 EAT`
      : 'Awaiting live orders';

  return {
    daysWindow,
    timezone: 'Africa/Nairobi (EAT)',
    generatedAt: nowDate.toISOString(),
    summary: {
      todayGrossRevenue: todayBucket?.grossRevenue ?? 0,
      todayOrdersCount: todayBucket?.ordersCount ?? 0,
      windowGrossRevenue,
      windowPaidRevenue,
      windowOrdersCount,
      avgOrderValue: windowOrdersCount > 0 ? Math.round(windowGrossRevenue / windowOrdersCount) : 0,
      peakHourLabel,
      peakHourOrders: maxHourOrders,
      topKitchenName: topKitchen && topKitchen.grossRevenue > 0 ? topKitchen.kitchenName : 'No orders yet',
      topKitchenRevenue: topKitchen?.grossRevenue ?? 0,
      completionRate: totalNonCancelled > 0 ? Math.round((totalCompleted / totalNonCancelled) * 100) : 0,
      paidSharePercent:
        windowGrossRevenue > 0 ? Math.round((windowPaidRevenue / windowGrossRevenue) * 100) : 0,
    },
    dailyRevenue: dayKeys.map((k) => dailyMap.get(k)!),
    peakHours,
    topKitchens,
  };
}
