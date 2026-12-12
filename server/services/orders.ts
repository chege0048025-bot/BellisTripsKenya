import type { DatabaseSync } from 'node:sqlite';
import { emitRealtimeEvent } from '../realtime.ts';
import { generateId, generateOrderNumber, hasPermission, normalizeKenyanPhone, sanitizeText } from '../security.ts';
import {
  DEFAULT_OFF_CAMPUS_PER_KM_RATE,
  EGERTON_HOSTELS,
  FEE_INSIDE_CAMPUS,
  FEE_NJOKERIO_AHERO_STANDARD,
  FEE_NJOKERIO_AHERO_TATTON,
  INSIDE_CAMPUS_ZONE,
  OUTSIDE_CAMPUS_ZONE,
} from '../types.ts';
import type {
  AuthUser,
  CartOrderItemInput,
  MealAddonOption,
  MealSizeOption,
  OrderStatus,
} from '../types.ts';
import {
  ServiceError,
  createNotification,
  issuePendingOrderReward,
  writeAuditLog,
} from './rewards.ts';

export interface PricedOrderLine {
  mealId: string;
  mealName: string;
  kitchenId: string;
  kitchenName: string;
  imageUrl: string;
  quantity: number;
  sizeLabel: string;
  addonLabels: string[];
  unitPrice: number;
  lineTotal: number;
}

export interface ServerQuote {
  items: PricedOrderLine[];
  kitchenId: string | null;
  kitchenCount: number;
  deliveryZone: string;
  deliveryRuleLabel: string;
  perKmRate: number;
  isPerKmApplied: boolean;
  subtotal: number;
  deliveryFee: number;
  discountAmount: number;
  totalAmount: number;
  appliedPromoCode: string | null;
}

const VALID_STATUS_FLOW: Record<OrderStatus, OrderStatus[]> = {
  ORDER_RECEIVED: ['AWAITING_CONFIRMATION', 'CONFIRMED', 'CANCELLED'],
  AWAITING_CONFIRMATION: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['PREPARING', 'CANCELLED'],
  PREPARING: ['READY_FOR_PICKUP', 'OUT_FOR_DELIVERY', 'CANCELLED'],
  READY_FOR_PICKUP: ['OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'CANCELLED'],
  DELIVERED: [],
  CANCELLED: [],
};

const HOSTEL_SET = new Set(EGERTON_HOSTELS.map((h) => h.toLowerCase()));

function isTattonZone(zone: string): boolean {
  const norm = zone.trim().toLowerCase();
  return norm === 'tatton' || norm.startsWith('tatton ');
}

export function isEgertonHostel(zone: string): boolean {
  const norm = zone.trim().toLowerCase();
  if (HOSTEL_SET.has(norm)) return true;
  for (const h of HOSTEL_SET) {
    if (norm.startsWith(`${h} `)) return true;
  }
  return false;
}

export function isInsideCampusLocation(zone: string): boolean {
  const norm = zone.trim().toLowerCase();
  return (
    norm === 'inside campus' ||
    norm === INSIDE_CAMPUS_ZONE.toLowerCase() ||
    norm.startsWith('inside campus') ||
    isEgertonHostel(zone)
  );
}

export function isNjokerioOrAhero(zone: string): boolean {
  const norm = zone.trim().toLowerCase();
  return norm === 'njokerio' || norm === 'ahero';
}

export function isOutsideCampusLocation(zone: string): boolean {
  const norm = zone.trim().toLowerCase();
  return (
    norm === 'outside campus' ||
    norm === OUTSIDE_CAMPUS_ZONE.toLowerCase() ||
    norm.startsWith('outside campus')
  );
}

export function getOffCampusPerKmRate(db: DatabaseSync): number {
  const row = db
    .prepare(`SELECT value FROM app_settings WHERE key = 'off_campus_per_km_rate'`)
    .get() as { value: string } | undefined;
  const parsed = Number(row?.value);
  if (Number.isFinite(parsed) && parsed >= 10 && parsed <= 500) {
    return Math.round(parsed);
  }
  return DEFAULT_OFF_CAMPUS_PER_KM_RATE;
}

export function calculateDeliveryFeeServerSide(
  db: DatabaseSync,
  params: {
    originZone: string;
    destinationZone: string;
    distanceKm?: number | null;
    requireDistanceForOutside?: boolean;
  }
): {
  fee: number;
  ruleLabel: string;
  perKmRate: number;
  isPerKmApplied: boolean;
} {
  const origin = sanitizeText(params.originZone, 80);
  const destination = sanitizeText(params.destinationZone, 80) || 'Hollywood';
  const perKmRate = getOffCampusPerKmRate(db);

  // Rule 1: Outside-school (or any leg to/from Outside Campus) -> per KM
  if (isOutsideCampusLocation(origin) || isOutsideCampusLocation(destination)) {
    const rawKm = params.distanceKm;
    const hasValidKm = rawKm !== undefined && rawKm !== null && Number.isFinite(Number(rawKm)) && Number(rawKm) > 0;
    if (params.requireDistanceForOutside && !hasValidKm) {
      throw new ServiceError(400, 'Please enter the estimated distance in KM (1–100 km) for off-campus delivery.');
    }
    const km = hasValidKm ? Number(rawKm) : 2;
    if (km < 1 || km > 100) {
      throw new ServiceError(400, 'Off-campus distance must be between 1 and 100 KM.');
    }
    const fee = Math.round(km * perKmRate);
    return {
      fee,
      ruleLabel: `Outside-school delivery · ${km} km × KSh ${perKmRate}/km`,
      perKmRate,
      isPerKmApplied: true,
    };
  }

  // Rule 2: Inside Campus -> Inside Campus / Hostels -> KSh 40 ONLY
  if (isInsideCampusLocation(origin) && isInsideCampusLocation(destination)) {
    return {
      fee: FEE_INSIDE_CAMPUS,
      ruleLabel: 'Inside Egerton Campus flat rate (KSh 40 ONLY)',
      perKmRate,
      isPerKmApplied: false,
    };
  }

  // Rule 3: From Njokerio or Ahero -> Tatton Hostels = KSh 65 ONLY; all other campus hostels = KSh 50
  if (isNjokerioOrAhero(origin) && isInsideCampusLocation(destination)) {
    if (isTattonZone(destination)) {
      return {
        fee: FEE_NJOKERIO_AHERO_TATTON,
        ruleLabel: `${origin} → Tatton Hostels (KSh 65 ONLY due to distance)`,
        perKmRate,
        isPerKmApplied: false,
      };
    }
    return {
      fee: FEE_NJOKERIO_AHERO_STANDARD,
      ruleLabel: `${origin} → ${destination} (KSh 50 standard gate rate)`,
      perKmRate,
      isPerKmApplied: false,
    };
  }

  // Rule 4: Inside Campus -> Njokerio or Ahero (gate pickup/drop)
  if (isInsideCampusLocation(origin) && isNjokerioOrAhero(destination)) {
    const fee = isTattonZone(origin) ? FEE_NJOKERIO_AHERO_TATTON : FEE_NJOKERIO_AHERO_STANDARD;
    return {
      fee,
      ruleLabel:
        fee === FEE_NJOKERIO_AHERO_TATTON
          ? `Tatton Hostels ↔ ${destination} (KSh 65 ONLY due to distance)`
          : `${origin} ↔ ${destination} (KSh 50 gate rate)`,
      perKmRate,
      isPerKmApplied: false,
    };
  }

  // Rule 5: Njokerio <-> Ahero
  if (isNjokerioOrAhero(origin) && isNjokerioOrAhero(destination)) {
    return {
      fee: FEE_NJOKERIO_AHERO_STANDARD,
      ruleLabel: `${origin} ↔ ${destination} (KSh 50 rate)`,
      perKmRate,
      isPerKmApplied: false,
    };
  }

  return {
    fee: FEE_NJOKERIO_AHERO_STANDARD,
    ruleLabel: 'Standard Egerton hostel delivery rate',
    perKmRate,
    isPerKmApplied: false,
  };
}

function safeParseJsonArray<T>(raw: string, fallback: T[]): T[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : fallback;
  } catch {
    return fallback;
  }
}

export function calculateFoodOrderServerSide(
  db: DatabaseSync,
  rawItems: CartOrderItemInput[],
  promoCodeInput?: string | null,
  deliveryZoneInput?: string | null,
  distanceKmInput?: number | null,
  requireDistanceForOutside = false,
  customerUserId?: string | null
): ServerQuote {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new ServiceError(400, 'Your cart is empty.');
  }
  if (rawItems.length > 30) {
    throw new ServiceError(400, 'Too many distinct items in a single order.');
  }

  const deliveryZone = sanitizeText(deliveryZoneInput ?? '', 80) || 'Hollywood';
  const pricedItems: PricedOrderLine[] = [];
  let primaryKitchenId: string | null = null;
  const uniqueKitchenZones = new Map<string, string>();

  for (const item of rawItems) {
    if (!item || typeof item !== 'object') {
      throw new ServiceError(400, 'Invalid cart item payload.');
    }
    const mealId = sanitizeText(item.mealId, 80);
    if (!mealId) {
      throw new ServiceError(400, 'Meal ID is required.');
    }
    const qty = Math.floor(Number(item.quantity));
    if (!Number.isFinite(qty) || qty < 1 || qty > 25) {
      throw new ServiceError(400, 'Item quantity must be between 1 and 25.');
    }

    const meal = db.prepare(`
      SELECT
        m.id, m.kitchen_id, m.name, m.base_price, m.is_available,
        m.is_student_deal, m.deal_price, m.image_url, m.sizes_json, m.addons_json,
        k.name AS kitchen_name, k.is_open AS kitchen_open, k.campus_area AS kitchen_zone
      FROM meals m
      JOIN kitchens k ON k.id = m.kitchen_id
      WHERE m.id = ?
    `).get(mealId) as
      | {
          id: string;
          kitchen_id: string;
          name: string;
          base_price: number;
          is_available: number;
          is_student_deal: number;
          deal_price: number | null;
          image_url: string;
          sizes_json: string;
          addons_json: string;
          kitchen_name: string;
          kitchen_open: number;
          kitchen_zone: string;
        }
      | undefined;

    if (!meal) {
      throw new ServiceError(404, `Meal not found: ${mealId}`);
    }
    if (!meal.is_available) {
      throw new ServiceError(409, `${meal.name} is currently unavailable.`);
    }
    if (!meal.kitchen_open) {
      throw new ServiceError(409, `${meal.kitchen_name} is currently closed.`);
    }

    if (!primaryKitchenId) {
      primaryKitchenId = meal.kitchen_id;
    }
    uniqueKitchenZones.set(meal.kitchen_id, meal.kitchen_zone);

    const activeBase =
      meal.is_student_deal && meal.deal_price && meal.deal_price < meal.base_price
        ? meal.deal_price
        : meal.base_price;

    const sizes = safeParseJsonArray<MealSizeOption>(meal.sizes_json, [{ label: 'Regular', delta: 0 }]);
    const chosenSize =
      sizes.find((s) => s.label === item.sizeLabel) ?? sizes[0] ?? { label: 'Regular', delta: 0 };

    const addons = safeParseJsonArray<MealAddonOption>(meal.addons_json, []);
    const requestedIds = Array.isArray(item.addonIds)
      ? item.addonIds.filter((id): id is string => typeof id === 'string')
      : [];
    const matchedAddons = addons.filter((a) => requestedIds.includes(a.id));

    const addonSum = matchedAddons.reduce((sum, a) => sum + Math.max(0, Number(a.price) || 0), 0);
    const unitPrice = Math.max(0, activeBase + (Number(chosenSize.delta) || 0) + addonSum);
    const lineTotal = unitPrice * qty;

    pricedItems.push({
      mealId: meal.id,
      mealName: meal.name,
      kitchenId: meal.kitchen_id,
      kitchenName: meal.kitchen_name,
      imageUrl: meal.image_url,
      quantity: qty,
      sizeLabel: chosenSize.label,
      addonLabels: matchedAddons.map((a) => a.label),
      unitPrice,
      lineTotal,
    });
  }

  // Sum delivery fee cleanly per unique hotel stop so riders are never underpaid on multi-hotel orders
  let totalDeliveryFee = 0;
  let primaryRuleLabel = '';
  let perKmRate = DEFAULT_OFF_CAMPUS_PER_KM_RATE;
  let isPerKmApplied = false;

  for (const originZone of uniqueKitchenZones.values()) {
    const leg = calculateDeliveryFeeServerSide(db, {
      originZone,
      destinationZone: deliveryZone,
      distanceKm: distanceKmInput,
      requireDistanceForOutside,
    });
    totalDeliveryFee += leg.fee;
    if (!primaryRuleLabel) primaryRuleLabel = leg.ruleLabel;
    perKmRate = leg.perKmRate;
    if (leg.isPerKmApplied) isPerKmApplied = true;
  }

  if (uniqueKitchenZones.size > 1) {
    primaryRuleLabel = `${uniqueKitchenZones.size} hotels × ${primaryRuleLabel}`;
  }

  const subtotal = pricedItems.reduce((sum, line) => sum + line.lineTotal, 0);
  const { discountAmount, appliedPromoCode } = resolvePromoDiscount(
    db,
    subtotal,
    promoCodeInput,
    customerUserId
  );
  const totalAmount = Math.max(0, subtotal - discountAmount + totalDeliveryFee);

  return {
    items: pricedItems,
    kitchenId: primaryKitchenId,
    kitchenCount: uniqueKitchenZones.size,
    deliveryZone,
    deliveryRuleLabel: primaryRuleLabel,
    perKmRate,
    isPerKmApplied,
    subtotal,
    deliveryFee: totalDeliveryFee,
    discountAmount,
    totalAmount,
    appliedPromoCode,
  };
}

export const REFERRAL_INSTANT_DISCOUNT_KSH = 30;
export const REFERRAL_MIN_ORDER_KSH = 150;

export function resolvePromoDiscount(
  db: DatabaseSync,
  subtotal: number,
  promoCodeInput?: string | null,
  customerUserId?: string | null
): { discountAmount: number; appliedPromoCode: string | null } {
  const cleanCode = sanitizeText(promoCodeInput ?? '', 30).toUpperCase();
  if (!cleanCode) return { discountAmount: 0, appliedPromoCode: null };

  const promo = db.prepare(`
    SELECT code, discount_type, discount_value, min_order, is_active
    FROM promo_codes
    WHERE code = ?
  `).get(cleanCode) as
    | {
        code: string;
        discount_type: string;
        discount_value: number;
        min_order: number;
        is_active: number;
      }
    | undefined;

  if (promo) {
    if (!promo.is_active) {
      throw new ServiceError(400, `Promo code "${cleanCode}" is invalid or expired.`);
    }
    if (subtotal < promo.min_order) {
      throw new ServiceError(400, `Promo code "${cleanCode}" requires a minimum order of KSh ${promo.min_order}.`);
    }

    const rawDiscount =
      promo.discount_type === 'percent'
        ? Math.round((subtotal * Math.min(90, Math.max(1, promo.discount_value))) / 100)
        : Math.min(subtotal, Math.max(0, promo.discount_value));

    return { discountAmount: Math.min(subtotal, Math.max(0, rawDiscount)), appliedPromoCode: promo.code };
  }

  // Fallback: check if code matches a fellow student's referral code for an instant friend discount
  const referrer = db
    .prepare(`SELECT id, referral_code FROM users WHERE referral_code = ?`)
    .get(cleanCode) as { id: string; referral_code: string } | undefined;

  if (!referrer) {
    throw new ServiceError(400, `Promo code "${cleanCode}" is invalid or expired.`);
  }

  if (customerUserId && referrer.id === customerUserId) {
    throw new ServiceError(400, 'Share your referral code with friends — you cannot redeem your own code at checkout.');
  }

  if (customerUserId) {
    const alreadyUsedReferralPromo = db
      .prepare(
        `SELECT o.id FROM orders o
         JOIN users u ON u.referral_code = o.promo_code
         WHERE o.user_id = ? AND o.status != 'CANCELLED'
         LIMIT 1`
      )
      .get(customerUserId) as { id: string } | undefined;
    if (alreadyUsedReferralPromo) {
      throw new ServiceError(
        400,
        'Friend referral discount is for first-time referral orders — try CAMPUS15 or BELLIS30!'
      );
    }
  }

  if (subtotal < REFERRAL_MIN_ORDER_KSH) {
    throw new ServiceError(
      400,
      `Friend referral code "${cleanCode}" requires a minimum food order of KSh ${REFERRAL_MIN_ORDER_KSH}.`
    );
  }

  return {
    discountAmount: Math.min(subtotal, REFERRAL_INSTANT_DISCOUNT_KSH),
    appliedPromoCode: referrer.referral_code,
  };
}

export function formatHostelDeliveryLocation(params: {
  deliveryZone?: string | null;
  block?: string | null;
  room?: string | null;
  deliveryLocation?: string | null;
}): string {
  const zone = sanitizeText(params.deliveryZone ?? '', 80);
  const block = sanitizeText(params.block ?? '', 40);
  const room = sanitizeText(params.room ?? '', 40);
  const rawLoc = sanitizeText(params.deliveryLocation ?? '', 140);

  if (zone && isEgertonHostel(zone)) {
    if (!block && !room && rawLoc.length < 4) {
      throw new ServiceError(400, `Please fill in your Block and Room details for ${zone} delivery.`);
    }
    const parts = [zone];
    if (block) parts.push(block.toLowerCase().includes('block') ? block : `Block ${block}`);
    if (room) parts.push(room.toLowerCase().includes('room') ? room : `Room ${room}`);
    if (parts.length === 1 && rawLoc) {
      return rawLoc.toLowerCase().startsWith(zone.toLowerCase()) ? rawLoc : `${zone} · ${rawLoc}`;
    }
    return parts.join(' · ');
  }

  if (zone && rawLoc) {
    return `${zone} · ${rawLoc}`;
  }
  return rawLoc || zone;
}

export function createFoodOrder(
  db: DatabaseSync,
  user: AuthUser,
  payload: {
    items: CartOrderItemInput[];
    deliveryLocation?: string;
    deliveryZone?: string;
    block?: string;
    room?: string;
    distanceKm?: number | null;
    contactPhone: string;
    paymentMethod: 'MPESA' | 'CASH_ON_DELIVERY';
    promoCode?: string | null;
  }
) {
  const deliveryZone = sanitizeText(payload.deliveryZone ?? '', 80) || 'Hollywood';
  const formattedLocation = formatHostelDeliveryLocation({
    deliveryZone: payload.deliveryZone,
    block: payload.block,
    room: payload.room,
    deliveryLocation: payload.deliveryLocation,
  });
  const rawPhone = sanitizeText(payload.contactPhone, 30);
  const contactPhone = normalizeKenyanPhone(rawPhone) ?? rawPhone;

  if (formattedLocation.length < 3) {
    throw new ServiceError(400, 'Please provide a valid hostel or campus delivery location.');
  }
  if (!normalizeKenyanPhone(rawPhone)) {
    throw new ServiceError(400, 'Please provide a valid Kenyan phone number (e.g. 0712 345 678).');
  }
  if (payload.paymentMethod !== 'MPESA' && payload.paymentMethod !== 'CASH_ON_DELIVERY') {
    throw new ServiceError(400, 'Unsupported payment method.');
  }

  const now = new Date().toISOString();
  const orderId = generateId('ord');
  const orderNumber = generateOrderNumber();
  const paymentStatus = payload.paymentMethod === 'CASH_ON_DELIVERY' ? 'COD_DUE' : 'PENDING';
  const initialStatus: OrderStatus = 'ORDER_RECEIVED';

  let quote: ServerQuote;
  let createdRow: Record<string, unknown> | undefined;

  db.exec('BEGIN IMMEDIATE;');
  try {
    // 100% server-computed totals inside atomic lock (never trusts client subtotal/fee/discount!)
    quote = calculateFoodOrderServerSide(
      db,
      payload.items,
      payload.promoCode,
      deliveryZone,
      payload.distanceKm,
      true,
      user.id
    );

    // If checkout applied a friend's referral code, auto-link referral when eligible (no mutual loops)
    if (quote.appliedPromoCode) {
      const isStandardPromo = db
        .prepare(`SELECT code FROM promo_codes WHERE code = ?`)
        .get(quote.appliedPromoCode);
      if (!isStandardPromo) {
        const refOwner = db
          .prepare(`SELECT id, referred_by_user_id FROM users WHERE referral_code = ?`)
          .get(quote.appliedPromoCode) as { id: string; referred_by_user_id: string | null } | undefined;
        const freshCustomer = db
          .prepare(`SELECT referred_by_user_id FROM users WHERE id = ?`)
          .get(user.id) as { referred_by_user_id: string | null } | undefined;
        if (
          refOwner &&
          refOwner.id !== user.id &&
          refOwner.referred_by_user_id !== user.id &&
          freshCustomer &&
          !freshCustomer.referred_by_user_id
        ) {
          db.prepare(`UPDATE users SET referred_by_user_id = ? WHERE id = ? AND referred_by_user_id IS NULL`).run(
            refOwner.id,
            user.id
          );
        }
      }
    }

    // Consume single-use redeemed voucher promo codes atomically before inserting order
    if (quote.appliedPromoCode && quote.appliedPromoCode.startsWith('BT-')) {
      const voucherUpdate = db
        .prepare(`UPDATE promo_codes SET is_active = 0 WHERE code = ? AND is_active = 1`)
        .run(quote.appliedPromoCode);
      if (voucherUpdate.changes === 0) {
        throw new ServiceError(409, 'This reward voucher was already redeemed on another order.');
      }
    }

    const statusHistory = [
      {
        status: initialStatus,
        timestamp: now,
        note: `Order received (${quote.deliveryRuleLabel}). Points are awarded after delivery & admin verification.`,
      },
    ];

    db.prepare(`
      INSERT INTO orders (
        id, order_number, user_id, kitchen_id, order_type, items_json, errand_details_json,
        delivery_location, contact_phone, payment_method, payment_status, promo_code,
        subtotal, delivery_fee, discount_amount, total_amount, status, status_history_json,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'food', ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      orderId,
      orderNumber,
      user.id,
      quote.kitchenId,
      JSON.stringify(quote.items),
      formattedLocation,
      contactPhone,
      payload.paymentMethod,
      paymentStatus,
      quote.appliedPromoCode,
      quote.subtotal,
      quote.deliveryFee,
      quote.discountAmount,
      quote.totalAmount,
      initialStatus,
      JSON.stringify(statusHistory),
      now,
      now
    );

    createdRow = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId) as Record<string, unknown> | undefined;
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  createNotification(db, {
    userId: user.id,
    category: 'ORDER',
    title: "Your order has been received. We're getting things ready!",
    message: `Order ${orderNumber} (KSh ${quote.totalAmount}, delivery KSh ${quote.deliveryFee}) sent to kitchen.`,
    linkTab: 'orders',
    linkRefId: orderId,
  });

  emitRealtimeEvent('admins', 'order:created', {
    orderId,
    orderNumber,
    orderType: 'food',
    customerName: user.name,
    deliveryLocation: formattedLocation,
    totalAmount: quote.totalAmount,
    deliveryFee: quote.deliveryFee,
    status: initialStatus,
  });

  return createdRow;
}

export function createErrandOrPickupOrder(
  db: DatabaseSync,
  user: AuthUser,
  payload: {
    orderType: 'errand' | 'shop_pickup';
    serviceKind: string;
    pickupZone?: string;
    pickupLocation: string;
    deliveryZone?: string;
    block?: string;
    room?: string;
    deliveryLocation?: string;
    distanceKm?: number | null;
    itemDescription: string;
    estimatedItemCost?: number;
    contactPhone: string;
    instructions?: string;
    scheduledTime?: string;
    paymentMethod: 'MPESA' | 'CASH_ON_DELIVERY';
  }
) {
  const pickupZone = sanitizeText(payload.pickupZone ?? '', 80) || 'Inside Campus';
  const pickupLocation = sanitizeText(payload.pickupLocation, 140);
  const deliveryZone = sanitizeText(payload.deliveryZone ?? '', 80) || 'Hollywood';
  const formattedDest = formatHostelDeliveryLocation({
    deliveryZone: payload.deliveryZone,
    block: payload.block,
    room: payload.room,
    deliveryLocation: payload.deliveryLocation,
  });
  const itemDescription = sanitizeText(payload.itemDescription, 500);
  const rawPhone = sanitizeText(payload.contactPhone, 30);
  const contactPhone = normalizeKenyanPhone(rawPhone) ?? rawPhone;
  const serviceKind = sanitizeText(payload.serviceKind, 40) || 'custom';

  if (pickupLocation.length < 3 || formattedDest.length < 3 || itemDescription.length < 4) {
    throw new ServiceError(400, 'Please fill pickup location, hostel/destination details, and item description.');
  }
  if (!normalizeKenyanPhone(rawPhone)) {
    throw new ServiceError(400, 'Please enter a valid Kenyan contact phone number (e.g. 0712 345 678).');
  }
  if (payload.paymentMethod !== 'MPESA' && payload.paymentMethod !== 'CASH_ON_DELIVERY') {
    throw new ServiceError(400, 'Unsupported payment method.');
  }

  const feeQuote = calculateDeliveryFeeServerSide(db, {
    originZone: pickupZone,
    destinationZone: deliveryZone,
    distanceKm: payload.distanceKm,
    requireDistanceForOutside: true,
  });

  const estItemCost = Math.max(0, Math.min(50000, Math.round(Number(payload.estimatedItemCost) || 0)));
  const subtotal = payload.orderType === 'shop_pickup' ? estItemCost : 0;
  const totalAmount = subtotal + feeQuote.fee;

  const now = new Date().toISOString();
  const orderId = generateId('ord');
  const orderNumber = generateOrderNumber();
  const initialStatus: OrderStatus = 'ORDER_RECEIVED';

  const details = {
    serviceKind,
    pickupZone,
    pickupLocation,
    deliveryZone,
    distanceKm: feeQuote.isPerKmApplied ? Number(payload.distanceKm) : null,
    feeRule: feeQuote.ruleLabel,
    itemDescription,
    estimatedItemCost: estItemCost,
    instructions: sanitizeText(payload.instructions ?? '', 300),
    scheduledTime: sanitizeText(payload.scheduledTime ?? 'ASAP', 60),
  };

  const statusHistory = [
    {
      status: initialStatus,
      timestamp: now,
      note: `${payload.orderType === 'shop_pickup' ? 'Shop pickup' : 'Errand dispatch'} received (${feeQuote.ruleLabel})`,
    },
  ];

  db.prepare(`
    INSERT INTO orders (
      id, order_number, user_id, kitchen_id, order_type, items_json, errand_details_json,
      delivery_location, contact_phone, payment_method, payment_status, promo_code,
      subtotal, delivery_fee, discount_amount, total_amount, status, status_history_json,
      created_at, updated_at
    ) VALUES (?, ?, ?, NULL, ?, '[]', ?, ?, ?, ?, ?, NULL, ?, ?, 0, ?, ?, ?, ?, ?)
  `).run(
    orderId,
    orderNumber,
    user.id,
    payload.orderType,
    JSON.stringify(details),
    formattedDest,
    contactPhone,
    payload.paymentMethod,
    payload.paymentMethod === 'CASH_ON_DELIVERY' ? 'COD_DUE' : 'PENDING',
    subtotal,
    feeQuote.fee,
    totalAmount,
    initialStatus,
    JSON.stringify(statusHistory),
    now,
    now
  );

  createNotification(db, {
    userId: user.id,
    category: 'ERRANDS',
    title:
      payload.orderType === 'shop_pickup'
        ? 'Your pickup request is being processed.'
        : 'Your campus dispatch request has been received.',
    message: `Request ${orderNumber} (${pickupLocation} → ${formattedDest}). Delivery fee: KSh ${feeQuote.fee}.`,
    linkTab: 'orders',
    linkRefId: orderId,
  });

  emitRealtimeEvent('admins', 'order:created', {
    orderId,
    orderNumber,
    orderType: payload.orderType,
    customerName: user.name,
    pickupLocation,
    deliveryLocation: formattedDest,
    totalAmount,
    deliveryFee: feeQuote.fee,
    status: initialStatus,
  });

  return db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId);
}

export function advanceOrderStatus(
  db: DatabaseSync,
  actor: AuthUser,
  orderId: string,
  nextStatus: OrderStatus,
  note?: string
) {
  const order = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId) as
    | {
        id: string;
        order_number: string;
        user_id: string;
        order_type: string;
        delivery_location: string;
        total_amount: number;
        status: OrderStatus;
        payment_status: string;
        status_history_json: string;
      }
    | undefined;

  if (!order) {
    throw new ServiceError(404, 'Order not found.');
  }

  // Customers may only cancel their own order BEFORE preparation starts
  const isOwnerCancelling =
    order.user_id === actor.id &&
    nextStatus === 'CANCELLED' &&
    ['ORDER_RECEIVED', 'AWAITING_CONFIRMATION'].includes(order.status);

  if (!isOwnerCancelling && !hasPermission(actor.role, 'manage_orders')) {
    throw new ServiceError(403, 'You do not have permission to update order status.');
  }

  const allowedNext = VALID_STATUS_FLOW[order.status] ?? [];
  if (!allowedNext.includes(nextStatus)) {
    throw new ServiceError(409, `Cannot transition order from ${order.status} to ${nextStatus}.`);
  }

  const now = new Date().toISOString();
  const history = safeParseJsonArray<{
    status: string;
    timestamp: string;
    note?: string;
  }>(order.status_history_json, []);
  history.push({
    status: nextStatus,
    timestamp: now,
    note: sanitizeText(note ?? '', 180) || `Updated to ${nextStatus.replace(/_/g, ' ').toLowerCase()}`,
  });

  const nextPaymentStatus =
    nextStatus === 'DELIVERED' && order.payment_status === 'COD_DUE'
      ? 'PAID'
      : nextStatus === 'CANCELLED' && order.payment_status === 'PENDING'
        ? 'FAILED'
        : order.payment_status;

  const activeDelivery = db
    .prepare(
      `SELECT d.*, r.user_id AS rider_profile_user_id, r.is_online AS rider_is_online
       FROM rider_deliveries d
       JOIN rider_profiles r ON r.id = d.rider_id
       WHERE d.order_id = ?
         AND d.assignment_status NOT IN ('DECLINED', 'TIMED_OUT', 'CANCELLED', 'DELIVERED')
       LIMIT 1`
    )
    .get(order.id) as
    | {
        id: string;
        rider_id: string;
        rider_profile_user_id: string;
        rider_is_online: number;
        assignment_status: string;
        pickup_location: string;
        delivery_destination: string;
        rider_earning_amount: number;
        offered_at: string;
        timeline_json: string;
      }
    | undefined;

  let riderNoticePayload: {
    userId: string;
    title: string;
    message: string;
    category: string;
    linkRefId: string;
  } | null = null;

  db.exec('BEGIN IMMEDIATE;');
  try {
    if (nextStatus === 'CANCELLED') {
      db.prepare(`
        UPDATE orders
        SET status = ?, payment_status = ?, assigned_rider_id = NULL, delivery_otp_plain = NULL, delivery_otp_hash = NULL, status_history_json = ?, updated_at = ?
        WHERE id = ?
      `).run(nextStatus, nextPaymentStatus, JSON.stringify(history), now, order.id);

      if (activeDelivery) {
        const delTimeline = safeParseJsonArray<{ status: string; timestamp: string; note?: string }>(
          activeDelivery.timeline_json,
          []
        );
        delTimeline.push({
          status: 'CANCELLED',
          timestamp: now,
          note: `Order ${order.order_number} cancelled — delivery assignment closed`,
        });
        db.prepare(`
          UPDATE rider_deliveries
          SET assignment_status = 'CANCELLED', timeline_json = ?, updated_at = ?
          WHERE id = ?
        `).run(JSON.stringify(delTimeline), now, activeDelivery.id);

        const otherActive = db
          .prepare(
            `SELECT id FROM rider_deliveries
             WHERE rider_id = ? AND id != ?
               AND assignment_status IN ('ACCEPTED', 'ARRIVED_PICKUP', 'PICKED_UP', 'ON_THE_WAY')
             LIMIT 1`
          )
          .get(activeDelivery.rider_id, activeDelivery.id);
        const nextMode = !activeDelivery.rider_is_online
          ? 'OFFLINE'
          : otherActive
            ? 'ON_DELIVERY'
            : 'AVAILABLE';
        db.prepare(`UPDATE rider_profiles SET availability_mode = ?, updated_at = ? WHERE id = ?`).run(
          nextMode,
          now,
          activeDelivery.rider_id
        );

        riderNoticePayload = {
          userId: activeDelivery.rider_profile_user_id,
          category: 'RIDER_DELIVERY',
          title: `Assignment cancelled: ${order.order_number}`,
          message: `Order ${order.order_number} was cancelled before completion. You are free for new deliveries.`,
          linkRefId: activeDelivery.id,
        };
      }
    } else if (nextStatus === 'DELIVERED') {
      if (activeDelivery && activeDelivery.assignment_status === 'OFFERED') {
        db.prepare(`
          UPDATE orders
          SET status = ?, payment_status = ?, assigned_rider_id = NULL, delivery_otp_plain = NULL, delivery_otp_hash = NULL, status_history_json = ?, updated_at = ?
          WHERE id = ?
        `).run(nextStatus, nextPaymentStatus, JSON.stringify(history), now, order.id);

        const delTimeline = safeParseJsonArray<{ status: string; timestamp: string; note?: string }>(
          activeDelivery.timeline_json,
          []
        );
        delTimeline.push({
          status: 'CANCELLED',
          timestamp: now,
          note: 'Order marked delivered by admin before rider acceptance',
        });
        db.prepare(`
          UPDATE rider_deliveries
          SET assignment_status = 'CANCELLED', timeline_json = ?, updated_at = ?
          WHERE id = ?
        `).run(JSON.stringify(delTimeline), now, activeDelivery.id);

        riderNoticePayload = {
          userId: activeDelivery.rider_profile_user_id,
          category: 'RIDER_DELIVERY',
          title: `Offer closed: ${order.order_number}`,
          message: `Order ${order.order_number} was already completed by operations.`,
          linkRefId: activeDelivery.id,
        };
      } else {
        db.prepare(`
          UPDATE orders
          SET status = ?, payment_status = ?, delivery_otp_plain = NULL, delivery_otp_hash = NULL, status_history_json = ?, updated_at = ?
          WHERE id = ?
        `).run(nextStatus, nextPaymentStatus, JSON.stringify(history), now, order.id);

        if (activeDelivery) {
          const delTimeline = safeParseJsonArray<{ status: string; timestamp: string; note?: string }>(
            activeDelivery.timeline_json,
            []
          );
          delTimeline.push({
            status: 'DELIVERED',
            timestamp: now,
            note: 'Completed by BellisTrips Admin',
          });
          db.prepare(`
            UPDATE rider_deliveries
            SET assignment_status = 'DELIVERED',
                delivered_at = COALESCE(delivered_at, ?),
                proof_note = CASE WHEN proof_note = '' THEN 'Completed by Admin' ELSE proof_note END,
                timeline_json = ?,
                updated_at = ?
            WHERE id = ?
          `).run(now, JSON.stringify(delTimeline), now, activeDelivery.id);

          const otherActive = db
            .prepare(
              `SELECT id FROM rider_deliveries
               WHERE rider_id = ? AND id != ?
                 AND assignment_status IN ('ACCEPTED', 'ARRIVED_PICKUP', 'PICKED_UP', 'ON_THE_WAY')
               LIMIT 1`
            )
            .get(activeDelivery.rider_id, activeDelivery.id);
          const nextMode = !activeDelivery.rider_is_online
            ? 'OFFLINE'
            : otherActive
              ? 'ON_DELIVERY'
              : 'AVAILABLE';
          const offeredMs = new Date(String(activeDelivery.offered_at)).getTime();
          const isOnTime = !Number.isNaN(offeredMs) && Date.now() - offeredMs <= 45 * 60 * 1000;

          db.prepare(`
            UPDATE rider_profiles
            SET completed_deliveries = completed_deliveries + 1,
                on_time_deliveries = on_time_deliveries + ?,
                total_timed_deliveries = total_timed_deliveries + 1,
                availability_mode = ?,
                updated_at = ?
            WHERE id = ?
          `).run(isOnTime ? 1 : 0, nextMode, now, activeDelivery.rider_id);

          const earningAmt = Number(activeDelivery.rider_earning_amount);
          const earnRef = `EARN-${String(order.order_number).replace(/[^A-Z0-9]/gi, '')}`;
          const earnRes = db.prepare(`
            INSERT OR IGNORE INTO rider_earnings_transactions (
              id, reference_code, rider_id, delivery_id, order_id, transaction_type,
              amount_ksh, status, notes, created_at
            ) VALUES (?, ?, ?, ?, ?, 'DELIVERY_EARN', ?, 'PENDING', ?, ?)
          `).run(
            generateId('retx'),
            earnRef,
            activeDelivery.rider_id,
            activeDelivery.id,
            order.id,
            earningAmt,
            `Delivery payout for ${order.order_number} (${activeDelivery.pickup_location} → ${activeDelivery.delivery_destination})`,
            now
          );

          if (earnRes.changes > 0) {
            db.prepare(`
              INSERT INTO rider_earnings (rider_id, pending_ksh, approved_ksh, paid_ksh, lifetime_ksh, updated_at)
              VALUES (?, ?, 0, 0, ?, ?)
              ON CONFLICT(rider_id) DO UPDATE SET
                pending_ksh = pending_ksh + excluded.pending_ksh,
                lifetime_ksh = lifetime_ksh + excluded.lifetime_ksh,
                updated_at = excluded.updated_at
            `).run(activeDelivery.rider_id, earningAmt, earningAmt, now);
          }

          riderNoticePayload = {
            userId: activeDelivery.rider_profile_user_id,
            category: 'RIDER_EARNING',
            title: `Delivery completed · +KSh ${earningAmt}`,
            message: `${order.order_number} marked delivered. KSh ${earningAmt} added to your pending earnings ledger.`,
            linkRefId: activeDelivery.id,
          };
        }
      }
    } else {
      db.prepare(`
        UPDATE orders
        SET status = ?, payment_status = ?, status_history_json = ?, updated_at = ?
        WHERE id = ?
      `).run(nextStatus, nextPaymentStatus, JSON.stringify(history), now, order.id);
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  writeAuditLog(db, {
    actorId: actor.id,
    actorRole: actor.role,
    action: 'ORDER_STATUS_UPDATED',
    targetType: 'order',
    targetId: order.id,
    details: { orderNumber: order.order_number, from: order.status, to: nextStatus },
  });

  if (riderNoticePayload) {
    db.prepare(`
      INSERT INTO rider_notifications (
        id, recipient_user_id, recipient_role, category, title, message,
        channel, delivery_status, link_tab, link_ref_id, is_read, created_at
      ) VALUES (?, ?, 'RIDER', ?, ?, ?, 'IN_APP', 'SENT', 'rider_dashboard', ?, 0, ?)
    `).run(
      generateId('rntf'),
      riderNoticePayload.userId,
      riderNoticePayload.category,
      riderNoticePayload.title,
      riderNoticePayload.message,
      riderNoticePayload.linkRefId,
      now
    );

    createNotification(db, {
      userId: riderNoticePayload.userId,
      category: 'RIDER',
      title: riderNoticePayload.title,
      message: riderNoticePayload.message,
      linkTab: 'rider_dashboard',
      linkRefId: riderNoticePayload.linkRefId,
    });

    emitRealtimeEvent({ userId: riderNoticePayload.userId }, 'rider:updated', {
      orderId: order.id,
      orderNumber: order.order_number,
      status: nextStatus,
    });
    emitRealtimeEvent('admins', 'rider:updated', {
      orderId: order.id,
      orderNumber: order.order_number,
      status: nextStatus,
    });
  }

  const destinationLabel = String(order.delivery_location || 'your campus drop-off');
  const statusMessages: Partial<Record<OrderStatus, { title: string; msg: string }>> = {
    CONFIRMED: {
      title: `Order Confirmed · ${order.order_number}`,
      msg: `Good news! Order ${order.order_number} (KSh ${order.total_amount}) for ${destinationLabel} is confirmed and queued.`,
    },
    PREPARING: {
      title: `Preparing Your Order · ${order.order_number}`,
      msg: `Our kitchen team is freshly preparing ${order.order_number} for delivery to ${destinationLabel}.`,
    },
    OUT_FOR_DELIVERY: {
      title: `Rider En Route · ${order.order_number}`,
      msg: `Your BellisTrips courier is heading to ${destinationLabel} with ${order.order_number}. Keep your handover OTP ready.`,
    },
    DELIVERED: {
      title:
        order.order_type === 'food'
          ? `Delivered · Enjoy Your Meal (${order.order_number})`
          : `Delivery Completed · ${order.order_number}`,
      msg: `Order ${order.order_number} has arrived at ${destinationLabel}. +5 verified loyalty points queued for review.`,
    },
    CANCELLED: {
      title: `Order Cancelled · ${order.order_number}`,
      msg: `Order ${order.order_number} has been cancelled. No reward points were issued.`,
    },
  };

  const info = statusMessages[nextStatus];
  if (info) {
    createNotification(db, {
      userId: order.user_id,
      category: order.order_type === 'food' ? 'ORDER' : 'ERRANDS',
      title: info.title,
      message: info.msg,
      linkTab: 'orders',
      linkRefId: order.id,
    });
  }

  emitRealtimeEvent('admins', 'order:updated', {
    orderId: order.id,
    orderNumber: order.order_number,
    orderType: order.order_type,
    status: nextStatus,
    paymentStatus: nextPaymentStatus,
  });
  emitRealtimeEvent({ userId: order.user_id }, 'order:updated', {
    orderId: order.id,
    orderNumber: order.order_number,
    orderType: order.order_type,
    status: nextStatus,
    paymentStatus: nextPaymentStatus,
  });

  if (nextStatus === 'DELIVERED') {
    issuePendingOrderReward(db, order.id);
  }

  return db.prepare(`SELECT * FROM orders WHERE id = ?`).get(order.id);
}
