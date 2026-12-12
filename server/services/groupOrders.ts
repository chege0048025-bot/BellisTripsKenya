import type { DatabaseSync } from 'node:sqlite';
import { emitGroupEvent } from '../realtime.ts';
import {
  generateGroupShareCode,
  generateId,
  sanitizeText,
} from '../security.ts';
import {
  EGERTON_HOSTELS,
  OUTSIDE_CAMPUS_ZONE,
} from '../types.ts';
import type {
  AuthUser,
  CartOrderItemInput,
  GroupOrderStatus,
  GroupSplitMode,
  MealAddonOption,
  MealSizeOption,
} from '../types.ts';
import {
  calculateDeliveryFeeServerSide,
  createFoodOrder,
} from './orders.ts';
import { ServiceError } from './rewards.ts';

const PARTICIPANT_PALETTE = [
  '#F59E0B',
  '#10B981',
  '#38BDF8',
  '#FB7185',
  '#A78BFA',
  '#34D399',
  '#F97316',
];

function safeParseJsonArray<T>(raw: string, fallback: T[]): T[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : fallback;
  } catch {
    return fallback;
  }
}

function pickParticipantColor(key: string): string {
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return PARTICIPANT_PALETTE[hash % PARTICIPANT_PALETTE.length];
}

function priceSingleGroupMeal(
  db: DatabaseSync,
  input: CartOrderItemInput
): {
  mealId: string;
  mealName: string;
  kitchenId: string;
  kitchenName: string;
  kitchenArea: string;
  sizeLabel: string;
  addonIds: string[];
  quantity: number;
  unitPrice: number;
  lineTotal: number;
} {
  const mealId = sanitizeText(input.mealId, 80);
  const qty = Math.floor(Number(input.quantity) || 1);
  if (!mealId) throw new ServiceError(400, 'Meal ID is required.');
  if (qty < 1 || qty > 25) {
    throw new ServiceError(400, 'Item quantity must be between 1 and 25.');
  }

  const meal = db
    .prepare(`
      SELECT
        m.id, m.kitchen_id, m.name, m.base_price, m.is_available,
        m.is_student_deal, m.deal_price, m.sizes_json, m.addons_json,
        k.name AS kitchen_name, k.campus_area AS kitchen_area, k.is_open AS kitchen_open
      FROM meals m
      JOIN kitchens k ON k.id = m.kitchen_id
      WHERE m.id = ?
    `)
    .get(mealId) as
    | {
        id: string;
        kitchen_id: string;
        name: string;
        base_price: number;
        is_available: number;
        is_student_deal: number;
        deal_price: number | null;
        sizes_json: string;
        addons_json: string;
        kitchen_name: string;
        kitchen_area: string;
        kitchen_open: number;
      }
    | undefined;

  if (!meal) throw new ServiceError(404, 'Selected meal was not found.');
  if (!meal.is_available) {
    throw new ServiceError(400, `${meal.name} is currently sold out.`);
  }
  if (!meal.kitchen_open) {
    throw new ServiceError(400, `${meal.kitchen_name} is currently closed.`);
  }

  const sizes = safeParseJsonArray<MealSizeOption>(meal.sizes_json, [
    { label: 'Regular', delta: 0 },
  ]);
  const addons = safeParseJsonArray<MealAddonOption>(meal.addons_json, []);

  const requestedSize = sanitizeText(input.sizeLabel ?? '', 40);
  const matchedSize = sizes.find((s) => s.label === requestedSize) ?? sizes[0] ?? {
    label: 'Regular',
    delta: 0,
  };

  const requestedAddons = Array.isArray(input.addonIds) ? input.addonIds : [];
  const validAddons = addons.filter((a) => requestedAddons.includes(a.id));
  const addonIds = validAddons.map((a) => a.id).sort();
  const addonSum = validAddons.reduce((sum, a) => sum + Number(a.price || 0), 0);

  const effectiveBase =
    meal.is_student_deal && meal.deal_price && meal.deal_price < meal.base_price
      ? meal.deal_price
      : meal.base_price;

  const unitPrice = Math.max(0, effectiveBase + Number(matchedSize.delta || 0) + addonSum);

  return {
    mealId: meal.id,
    mealName: meal.name,
    kitchenId: meal.kitchen_id,
    kitchenName: meal.kitchen_name,
    kitchenArea: meal.kitchen_area,
    sizeLabel: matchedSize.label,
    addonIds,
    quantity: qty,
    unitPrice,
    lineTotal: unitPrice * qty,
  };
}

export interface GroupOrderParticipantBreakdown {
  participantKey: string;
  participantName: string;
  participantColor: string;
  isHost: boolean;
  itemCount: number;
  itemsSubtotal: number;
  deliveryShare: number;
  amountDue: number;
  hasPaidSplit: boolean;
}

export interface HydratedGroupOrderItem {
  id: string;
  participantKey: string;
  participantName: string;
  participantColor: string;
  mealId: string;
  mealName: string;
  kitchenId: string;
  kitchenName: string;
  imageUrl: string;
  sizeLabel: string;
  addonIds: string[];
  addonLabels: string[];
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  hasPaidSplit: boolean;
}

export interface GroupOrderDetail {
  id: string;
  shareCode: string;
  title: string;
  hostUserId: string;
  hostName: string;
  deliveryZone: string;
  block: string;
  room: string;
  splitMode: GroupSplitMode;
  status: GroupOrderStatus;
  placedOrderId: string | null;
  placedOrderNumber: string | null;
  createdAt: string;
  updatedAt: string;
  items: HydratedGroupOrderItem[];
  participants: GroupOrderParticipantBreakdown[];
  subtotal: number;
  deliveryFee: number;
  deliveryRuleLabel: string;
  kitchenCount: number;
  grandTotal: number;
  paidCount: number;
  settledTotal: number;
  remainingTotal: number;
}

export function getGroupOrderDetail(db: DatabaseSync, rawShareCode: string): GroupOrderDetail {
  const shareCode = sanitizeText(rawShareCode, 24).toUpperCase();
  if (!shareCode) {
    throw new ServiceError(400, 'Group order share code is required.');
  }

  const group = db
    .prepare(`SELECT * FROM group_orders WHERE share_code = ?`)
    .get(shareCode) as
    | {
        id: string;
        share_code: string;
        title: string;
        host_user_id: string;
        host_name: string;
        delivery_zone: string;
        block: string;
        room: string;
        split_mode: GroupSplitMode;
        status: GroupOrderStatus;
        placed_order_id: string | null;
        placed_order_number: string | null;
        created_at: string;
        updated_at: string;
      }
    | undefined;

  if (!group) {
    throw new ServiceError(404, 'Group order not found. Check your share link or code.');
  }

  const rawRows = db
    .prepare(`
      SELECT
        gi.*,
        m.name AS meal_name,
        m.image_url AS meal_image_url,
        m.addons_json AS meal_addons_json,
        m.kitchen_id AS kitchen_id,
        k.name AS kitchen_name,
        k.campus_area AS kitchen_area
      FROM group_order_items gi
      JOIN meals m ON m.id = gi.meal_id
      JOIN kitchens k ON k.id = m.kitchen_id
      WHERE gi.group_order_id = ?
      ORDER BY gi.created_at ASC
    `)
    .all(group.id) as Array<{
    id: string;
    participant_key: string;
    participant_name: string;
    participant_color: string;
    meal_id: string;
    size_label: string;
    addon_ids_json: string;
    quantity: number;
    unit_price: number;
    line_total: number;
    has_paid_split: number;
    meal_name: string;
    meal_image_url: string;
    meal_addons_json: string;
    kitchen_id: string;
    kitchen_name: string;
    kitchen_area: string;
  }>;

  const uniqueKitchenZones = new Map<string, string>();
  const items: HydratedGroupOrderItem[] = [];

  for (const row of rawRows) {
    if (!uniqueKitchenZones.has(row.kitchen_id)) {
      uniqueKitchenZones.set(row.kitchen_id, row.kitchen_area || 'Njokerio');
    }
    const allAddons = safeParseJsonArray<MealAddonOption>(row.meal_addons_json, []);
    const addonIds = safeParseJsonArray<string>(row.addon_ids_json, []);
    const addonLabels = allAddons.filter((a) => addonIds.includes(a.id)).map((a) => a.label);

    items.push({
      id: row.id,
      participantKey: row.participant_key,
      participantName: row.participant_name,
      participantColor: row.participant_color,
      mealId: row.meal_id,
      mealName: row.meal_name,
      kitchenId: row.kitchen_id,
      kitchenName: row.kitchen_name,
      imageUrl: row.meal_image_url,
      sizeLabel: row.size_label,
      addonIds,
      addonLabels,
      quantity: row.quantity,
      unitPrice: row.unit_price,
      lineTotal: row.line_total,
      hasPaidSplit: Boolean(row.has_paid_split),
    });
  }

  const subtotal = items.reduce((s, item) => s + item.lineTotal, 0);

  let deliveryFee = 0;
  let deliveryRuleLabel = 'Add meals to calculate Egerton delivery fee';
  const kitchenCount = uniqueKitchenZones.size;

  if (kitchenCount > 0) {
    let totalFee = 0;
    const ruleLabels: string[] = [];
    for (const originArea of uniqueKitchenZones.values()) {
      const leg = calculateDeliveryFeeServerSide(db, {
        originZone: originArea,
        destinationZone: group.delivery_zone,
      });
      totalFee += leg.fee;
      ruleLabels.push(leg.ruleLabel);
    }
    deliveryFee = totalFee;
    deliveryRuleLabel =
      kitchenCount > 1
        ? `${kitchenCount} partner hotels × delivery fee (${ruleLabels[0]})`
        : ruleLabels[0];
  }

  const grandTotal = subtotal + deliveryFee;

  // Build deterministic participant split billing breakdown
  const participantMap = new Map<
    string,
    {
      participantKey: string;
      participantName: string;
      participantColor: string;
      isHost: boolean;
      itemCount: number;
      itemsSubtotal: number;
      allPaid: boolean;
    }
  >();

  for (const item of items) {
    const existing = participantMap.get(item.participantKey);
    if (existing) {
      existing.itemCount += item.quantity;
      existing.itemsSubtotal += item.lineTotal;
      existing.allPaid = existing.allPaid && item.hasPaidSplit;
    } else {
      participantMap.set(item.participantKey, {
        participantKey: item.participantKey,
        participantName: item.participantName,
        participantColor: item.participantColor,
        isHost: item.participantKey === group.host_user_id,
        itemCount: item.quantity,
        itemsSubtotal: item.lineTotal,
        allPaid: item.hasPaidSplit,
      });
    }
  }

  const rawParticipants = Array.from(participantMap.values()).sort((a, b) => {
    if (a.isHost && !b.isHost) return -1;
    if (!a.isHost && b.isHost) return 1;
    return a.participantName.localeCompare(b.participantName);
  });

  const participantCount = rawParticipants.length;
  const participants: GroupOrderParticipantBreakdown[] = [];

  if (participantCount > 0) {
    if (group.split_mode === 'EQUAL') {
      const baseEven = Math.floor(grandTotal / participantCount);
      const remainder = grandTotal - baseEven * participantCount;
      const baseDelivery = Math.floor(deliveryFee / participantCount);
      const delRemainder = deliveryFee - baseDelivery * participantCount;

      rawParticipants.forEach((p, idx) => {
        const amountDue = baseEven + (idx === 0 ? remainder : 0);
        const deliveryShare = baseDelivery + (idx === 0 ? delRemainder : 0);
        participants.push({
          participantKey: p.participantKey,
          participantName: p.participantName,
          participantColor: p.participantColor,
          isHost: p.isHost,
          itemCount: p.itemCount,
          itemsSubtotal: p.itemsSubtotal,
          deliveryShare,
          amountDue,
          hasPaidSplit: p.allPaid,
        });
      });
    } else {
      // ITEMIZED: Each person pays their exact food subtotal + equal share of delivery fee
      const baseDelivery = Math.floor(deliveryFee / participantCount);
      const delRemainder = deliveryFee - baseDelivery * participantCount;

      rawParticipants.forEach((p, idx) => {
        const deliveryShare = baseDelivery + (idx === 0 ? delRemainder : 0);
        participants.push({
          participantKey: p.participantKey,
          participantName: p.participantName,
          participantColor: p.participantColor,
          isHost: p.isHost,
          itemCount: p.itemCount,
          itemsSubtotal: p.itemsSubtotal,
          deliveryShare,
          amountDue: p.itemsSubtotal + deliveryShare,
          hasPaidSplit: p.allPaid,
        });
      });
    }
  }

  const paidCount = participants.filter((p) => p.hasPaidSplit).length;
  const settledTotal = participants
    .filter((p) => p.hasPaidSplit)
    .reduce((s, p) => s + p.amountDue, 0);
  const remainingTotal = Math.max(0, grandTotal - settledTotal);

  return {
    id: group.id,
    shareCode: group.share_code,
    title: group.title,
    hostUserId: group.host_user_id,
    hostName: group.host_name,
    deliveryZone: group.delivery_zone,
    block: group.block,
    room: group.room,
    splitMode: group.split_mode,
    status: group.status,
    placedOrderId: group.placed_order_id,
    placedOrderNumber: group.placed_order_number,
    createdAt: group.created_at,
    updatedAt: group.updated_at,
    items,
    participants,
    subtotal,
    deliveryFee,
    deliveryRuleLabel,
    kitchenCount,
    grandTotal,
    paidCount,
    settledTotal,
    remainingTotal,
  };
}

export function listUserGroupOrders(
  db: DatabaseSync,
  userId: string
): GroupOrderDetail[] {
  const rows = db
    .prepare(`
      SELECT DISTINCT go.share_code, go.updated_at
      FROM group_orders go
      LEFT JOIN group_order_items gi ON gi.group_order_id = go.id
      WHERE go.host_user_id = ? OR gi.participant_key = ?
      ORDER BY go.updated_at DESC
      LIMIT 12
    `)
    .all(userId, userId) as Array<{ share_code: string }>;

  return rows.map((r) => getGroupOrderDetail(db, r.share_code));
}

export function createGroupOrder(
  db: DatabaseSync,
  hostUser: AuthUser,
  input: {
    title?: string;
    deliveryZone?: string;
    block?: string;
    room?: string;
    splitMode?: GroupSplitMode;
    initialItems?: CartOrderItemInput[];
  }
): GroupOrderDetail {
  const title =
    sanitizeText(input.title ?? '', 80) || `${hostUser.name.split(' ')[0]}'s Group Order`;
  const deliveryZone =
    sanitizeText(input.deliveryZone ?? '', 80) || hostUser.campus_location || EGERTON_HOSTELS[0];
  const block = sanitizeText(input.block ?? '', 30);
  const room = sanitizeText(input.room ?? '', 30);
  const splitMode: GroupSplitMode = input.splitMode === 'EQUAL' ? 'EQUAL' : 'ITEMIZED';
  const now = new Date().toISOString();

  let shareCode = generateGroupShareCode();
  while (db.prepare(`SELECT id FROM group_orders WHERE share_code = ?`).get(shareCode)) {
    shareCode = generateGroupShareCode();
  }

  const groupId = generateId('grp');

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare(`
      INSERT INTO group_orders (
        id, share_code, title, host_user_id, host_name, delivery_zone, block, room,
        split_mode, status, placed_order_id, placed_order_number, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', NULL, NULL, ?, ?)
    `).run(groupId, shareCode, title, hostUser.id, hostUser.name, deliveryZone, block, room, splitMode, now, now);

    if (Array.isArray(input.initialItems) && input.initialItems.length > 0) {
      const insertItem = db.prepare(`
        INSERT INTO group_order_items (
          id, group_order_id, participant_key, participant_name, participant_color,
          meal_id, size_label, addon_ids_json, quantity, unit_price, line_total,
          has_paid_split, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      `);
      for (const rawItem of input.initialItems.slice(0, 20)) {
        const priced = priceSingleGroupMeal(db, rawItem);
        insertItem.run(
          generateId('gri'),
          groupId,
          hostUser.id,
          hostUser.name,
          hostUser.avatar_color || '#F59E0B',
          priced.mealId,
          priced.sizeLabel,
          JSON.stringify(priced.addonIds),
          priced.quantity,
          priced.unitPrice,
          priced.lineTotal,
          now,
          now
        );
      }
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  return getGroupOrderDetail(db, shareCode);
}

export function addGroupOrderItem(
  db: DatabaseSync,
  rawShareCode: string,
  input: {
    participantKey: string;
    participantName: string;
    participantColor?: string;
    isAuthenticated?: boolean;
    mealId: string;
    quantity?: number;
    sizeLabel?: string;
    addonIds?: string[];
  }
): GroupOrderDetail {
  const shareCode = sanitizeText(rawShareCode, 24).toUpperCase();
  const participantKey = sanitizeText(input.participantKey, 80);
  const participantName = sanitizeText(input.participantName, 60);

  if (!participantKey) throw new ServiceError(400, 'Participant identity is required.');
  if (participantName.length < 2) {
    throw new ServiceError(400, 'Please enter your name (at least 2 characters) to add items.');
  }

  const group = db
    .prepare(`SELECT id, host_user_id, status FROM group_orders WHERE share_code = ?`)
    .get(shareCode) as { id: string; host_user_id: string; status: GroupOrderStatus } | undefined;

  if (!group) throw new ServiceError(404, 'Group order not found.');
  if (
    !input.isAuthenticated &&
    (participantKey === group.host_user_id ||
      participantKey.startsWith('usr_') ||
      !/^gst_[a-zA-Z0-9_-]{6,60}$/.test(participantKey))
  ) {
    throw new ServiceError(403, 'Sign in to add items under a registered member account.');
  }
  if (group.status === 'LOCKED') {
    throw new ServiceError(400, 'Host has locked this group cart for checkout.');
  }
  if (group.status !== 'OPEN') {
    throw new ServiceError(400, 'This group order has already been completed or cancelled.');
  }

  const priced = priceSingleGroupMeal(db, {
    mealId: input.mealId,
    quantity: input.quantity ?? 1,
    sizeLabel: input.sizeLabel,
    addonIds: input.addonIds,
  });

  const addonJson = JSON.stringify(priced.addonIds);
  const color = sanitizeText(input.participantColor ?? '', 16) || pickParticipantColor(participantKey);
  const now = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE;');
  try {
    const existing = db
      .prepare(`
        SELECT id, quantity
        FROM group_order_items
        WHERE group_order_id = ?
          AND participant_key = ?
          AND meal_id = ?
          AND size_label = ?
          AND addon_ids_json = ?
      `)
      .get(group.id, participantKey, priced.mealId, priced.sizeLabel, addonJson) as
      | { id: string; quantity: number }
      | undefined;

    if (existing) {
      const nextQty = Math.min(25, existing.quantity + priced.quantity);
      const nextTotal = priced.unitPrice * nextQty;
      db.prepare(`
        UPDATE group_order_items
        SET quantity = ?, unit_price = ?, line_total = ?, participant_name = ?, updated_at = ?
        WHERE id = ?
      `).run(nextQty, priced.unitPrice, nextTotal, participantName, now, existing.id);
    } else {
      db.prepare(`
        INSERT INTO group_order_items (
          id, group_order_id, participant_key, participant_name, participant_color,
          meal_id, size_label, addon_ids_json, quantity, unit_price, line_total,
          has_paid_split, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
      `).run(
        generateId('gri'),
        group.id,
        participantKey,
        participantName,
        color,
        priced.mealId,
        priced.sizeLabel,
        addonJson,
        priced.quantity,
        priced.unitPrice,
        priced.lineTotal,
        now,
        now
      );
    }

    db.prepare(`UPDATE group_orders SET updated_at = ? WHERE id = ?`).run(now, group.id);
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  const detail = getGroupOrderDetail(db, shareCode);
  emitGroupEvent(shareCode, 'group:updated', {
    shareCode,
    actorName: participantName,
    actionLabel: `${participantName} added ${priced.quantity}x ${priced.mealName}`,
    state: detail,
  });
  return detail;
}

export function updateGroupOrderItemQuantity(
  db: DatabaseSync,
  rawShareCode: string,
  itemId: string,
  actorKey: string,
  hostUserId: string | null,
  rawQuantity: number
): GroupOrderDetail {
  const shareCode = sanitizeText(rawShareCode, 24).toUpperCase();
  const cleanItemId = sanitizeText(itemId, 80);

  const group = db
    .prepare(`SELECT id, host_user_id, status FROM group_orders WHERE share_code = ?`)
    .get(shareCode) as { id: string; host_user_id: string; status: GroupOrderStatus } | undefined;
  if (!group) throw new ServiceError(404, 'Group order not found.');
  if (
    hostUserId === null &&
    (actorKey === group.host_user_id ||
      actorKey.startsWith('usr_') ||
      !/^gst_[a-zA-Z0-9_-]{6,60}$/.test(actorKey))
  ) {
    throw new ServiceError(403, 'Sign in to edit a registered member’s items.');
  }
  if (group.status !== 'OPEN' && !(group.status === 'LOCKED' && hostUserId === group.host_user_id)) {
    throw new ServiceError(400, 'Group cart is locked or already placed.');
  }

  const item = db
    .prepare(`SELECT * FROM group_order_items WHERE id = ? AND group_order_id = ?`)
    .get(cleanItemId, group.id) as
    | { id: string; participant_key: string; participant_name: string; unit_price: number }
    | undefined;
  if (!item) throw new ServiceError(404, 'Group item not found.');

  const isAllowed =
    item.participant_key === actorKey || (hostUserId !== null && hostUserId === group.host_user_id);
  if (!isAllowed) {
    throw new ServiceError(403, 'You can only edit items you added unless you are the group host.');
  }

  const qty = Math.floor(Number(rawQuantity));
  const now = new Date().toISOString();

  if (!Number.isFinite(qty) || qty <= 0) {
    db.prepare(`DELETE FROM group_order_items WHERE id = ?`).run(item.id);
  } else {
    const clampedQty = Math.min(25, qty);
    db.prepare(`
      UPDATE group_order_items
      SET quantity = ?, line_total = ?, updated_at = ?
      WHERE id = ?
    `).run(clampedQty, item.unit_price * clampedQty, now, item.id);
  }
  db.prepare(`UPDATE group_orders SET updated_at = ? WHERE id = ?`).run(now, group.id);

  const detail = getGroupOrderDetail(db, shareCode);
  emitGroupEvent(shareCode, 'group:updated', {
    shareCode,
    actorName: item.participant_name,
    actionLabel: qty <= 0 ? 'Item removed from group cart' : 'Group cart quantity updated',
    state: detail,
  });
  return detail;
}

export function updateGroupOrderSettings(
  db: DatabaseSync,
  rawShareCode: string,
  hostUser: AuthUser,
  input: {
    title?: string;
    deliveryZone?: string;
    block?: string;
    room?: string;
    splitMode?: GroupSplitMode;
    status?: 'OPEN' | 'LOCKED';
  }
): GroupOrderDetail {
  const shareCode = sanitizeText(rawShareCode, 24).toUpperCase();
  const group = db
    .prepare(`SELECT * FROM group_orders WHERE share_code = ?`)
    .get(shareCode) as
    | {
        id: string;
        host_user_id: string;
        title: string;
        delivery_zone: string;
        block: string;
        room: string;
        split_mode: GroupSplitMode;
        status: GroupOrderStatus;
      }
    | undefined;
  if (!group) throw new ServiceError(404, 'Group order not found.');
  if (group.host_user_id !== hostUser.id) {
    throw new ServiceError(403, 'Only the group host can update delivery or split-bill settings.');
  }
  if (group.status === 'ORDERED' || group.status === 'CANCELLED') {
    throw new ServiceError(400, 'Completed group orders cannot be edited.');
  }

  const title =
    input.title !== undefined ? sanitizeText(input.title, 80) || group.title : group.title;
  const deliveryZone =
    input.deliveryZone !== undefined
      ? sanitizeText(input.deliveryZone, 80) || group.delivery_zone
      : group.delivery_zone;
  const block = input.block !== undefined ? sanitizeText(input.block, 30) : group.block;
  const room = input.room !== undefined ? sanitizeText(input.room, 30) : group.room;
  const splitMode: GroupSplitMode =
    input.splitMode === 'EQUAL' || input.splitMode === 'ITEMIZED'
      ? input.splitMode
      : group.split_mode;
  const nextStatus: GroupOrderStatus =
    input.status === 'LOCKED' || input.status === 'OPEN' ? input.status : group.status;

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE group_orders
    SET title = ?, delivery_zone = ?, block = ?, room = ?, split_mode = ?, status = ?, updated_at = ?
    WHERE id = ?
  `).run(title, deliveryZone, block, room, splitMode, nextStatus, now, group.id);

  const detail = getGroupOrderDetail(db, shareCode);
  emitGroupEvent(shareCode, 'group:updated', {
    shareCode,
    actorName: hostUser.name,
    actionLabel: 'Host updated group order settings',
    state: detail,
  });
  return detail;
}

export function setGroupParticipantPaidStatus(
  db: DatabaseSync,
  rawShareCode: string,
  targetParticipantKey: string,
  actorKey: string,
  hostUserId: string | null,
  paid: boolean
): GroupOrderDetail {
  const shareCode = sanitizeText(rawShareCode, 24).toUpperCase();
  const targetKey = sanitizeText(targetParticipantKey, 80);

  const group = db
    .prepare(`SELECT id, host_user_id, status FROM group_orders WHERE share_code = ?`)
    .get(shareCode) as { id: string; host_user_id: string; status: GroupOrderStatus } | undefined;
  if (!group) throw new ServiceError(404, 'Group order not found.');

  if (
    hostUserId === null &&
    (actorKey === group.host_user_id ||
      actorKey.startsWith('usr_') ||
      !/^gst_[a-zA-Z0-9_-]{6,60}$/.test(actorKey))
  ) {
    throw new ServiceError(403, 'Sign in to update a registered member’s payment status.');
  }

  const isAllowed =
    targetKey === actorKey || (hostUserId !== null && hostUserId === group.host_user_id);
  if (!isAllowed) {
    throw new ServiceError(403, 'Only the host or participant can toggle split payment status.');
  }

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE group_order_items
    SET has_paid_split = ?, updated_at = ?
    WHERE group_order_id = ? AND participant_key = ?
  `).run(paid ? 1 : 0, now, group.id, targetKey);
  db.prepare(`UPDATE group_orders SET updated_at = ? WHERE id = ?`).run(now, group.id);

  const detail = getGroupOrderDetail(db, shareCode);
  emitGroupEvent(shareCode, 'group:updated', {
    shareCode,
    actionLabel: paid ? 'Split payment marked settled' : 'Split payment marked pending',
    state: detail,
  });
  return detail;
}

export function checkoutGroupOrder(
  db: DatabaseSync,
  rawShareCode: string,
  hostUser: AuthUser,
  input: {
    deliveryZone?: string;
    block?: string;
    room?: string;
    distanceKm?: number | null;
    contactPhone: string;
    paymentMethod: 'MPESA' | 'CASH_ON_DELIVERY';
    promoCode?: string | null;
  }
) {
  const shareCode = sanitizeText(rawShareCode, 24).toUpperCase();
  const detailBefore = getGroupOrderDetail(db, shareCode);

  if (detailBefore.hostUserId !== hostUser.id) {
    throw new ServiceError(403, 'Only the group host can place the final checkout order.');
  }
  if (detailBefore.status === 'ORDERED') {
    throw new ServiceError(409, `This group order was already placed (${detailBefore.placedOrderNumber}).`);
  }
  if (detailBefore.status === 'CANCELLED') {
    throw new ServiceError(400, 'Cancelled group orders cannot be checked out.');
  }
  if (detailBefore.items.length === 0) {
    throw new ServiceError(400, 'Add at least one meal to the shared cart before placing the order.');
  }

  const deliveryZone =
    sanitizeText(input.deliveryZone ?? '', 80) || detailBefore.deliveryZone || 'Hollywood';
  const block = sanitizeText(input.block ?? detailBefore.block, 30);
  const room = sanitizeText(input.room ?? detailBefore.room, 30);

  if (deliveryZone === OUTSIDE_CAMPUS_ZONE && (!input.distanceKm || input.distanceKm < 1)) {
    throw new ServiceError(400, 'Please enter estimated distance in KM for off-campus delivery.');
  }

  const cartItems: CartOrderItemInput[] = detailBefore.items.map((item) => ({
    mealId: item.mealId,
    quantity: item.quantity,
    sizeLabel: item.sizeLabel,
    addonIds: item.addonIds,
  }));

  const claimNow = new Date().toISOString();
  const claimed = db
    .prepare(
      `UPDATE group_orders
       SET status = 'LOCKED', updated_at = ?
       WHERE id = ? AND status IN ('OPEN', 'LOCKED')`
    )
    .run(claimNow, detailBefore.id);
  if (claimed.changes === 0) {
    throw new ServiceError(409, 'This group order was already placed or closed.');
  }

  let createdOrder: {
    id: string;
    order_number: string;
    status_history_json: string;
  };
  try {
    createdOrder = createFoodOrder(db, hostUser, {
      items: cartItems,
      deliveryZone,
      block,
      room,
      distanceKm: input.distanceKm ?? null,
      contactPhone: input.contactPhone,
      paymentMethod: input.paymentMethod,
      promoCode: input.promoCode ?? null,
    }) as {
      id: string;
      order_number: string;
      status_history_json: string;
    };
  } catch (err) {
    // Restore OPEN state if order placement failed validation/promo check
    db.prepare(
      `UPDATE group_orders SET status = ?, updated_at = ? WHERE id = ? AND status = 'LOCKED'`
    ).run(detailBefore.status, new Date().toISOString(), detailBefore.id);
    throw err;
  }

  const splitSummaryNote = `Group Order ${shareCode} (${detailBefore.participants.length} participants · ${detailBefore.splitMode} split): ${detailBefore.participants
    .map((p) => `${p.participantName}: KSh ${p.amountDue}`)
    .join(', ')}`;

  const history = safeParseJsonArray<{ status: string; timestamp: string; note?: string }>(
    createdOrder.status_history_json,
    []
  );
  history.push({
    status: 'ORDER_RECEIVED',
    timestamp: new Date().toISOString(),
    note: splitSummaryNote,
  });

  const now = new Date().toISOString();
  db.prepare(`UPDATE orders SET status_history_json = ?, updated_at = ? WHERE id = ?`).run(
    JSON.stringify(history),
    now,
    createdOrder.id
  );

  db.prepare(`
    UPDATE group_orders
    SET status = 'ORDERED',
        delivery_zone = ?,
        block = ?,
        room = ?,
        placed_order_id = ?,
        placed_order_number = ?,
        updated_at = ?
    WHERE id = ?
  `).run(deliveryZone, block, room, createdOrder.id, createdOrder.order_number, now, detailBefore.id);

  const detailAfter = getGroupOrderDetail(db, shareCode);
  emitGroupEvent(shareCode, 'group:updated', {
    shareCode,
    actorName: hostUser.name,
    actionLabel: `Order ${createdOrder.order_number} placed by ${hostUser.name}!`,
    state: detailAfter,
  });

  return {
    group: detailAfter,
    order: db.prepare(`SELECT * FROM orders WHERE id = ?`).get(createdOrder.id),
  };
}
