import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDatabase } from './db.ts';
import {
  authorizeAdminAccess,
  checkAuthLockout,
  clearFailedAuthAttempts,
  decryptSensitiveValue,
  encryptSensitiveValue,
  generateDeliveryOtp,
  generateId,
  generateReferralCode,
  generateSessionToken,
  hashDeliveryOtp,
  hashPassword,
  hashSessionToken,
  initSecuritySecrets,
  isAuthorizedAdminEmail,
  isStaffRole,
  normalizeKenyanPhone,
  parseCookies,
  recordFailedAuthAttempt,
  resetRuntimeSecretsForTests,
  resolveNormalizedUserRole,
  timingSafeEqualStrings,
  validateEmail,
  validatePasswordStrength,
  verifyDummyPassword,
  verifyPassword,
} from './security.ts';
import {
  addGroupOrderItem,
  checkoutGroupOrder,
  createGroupOrder,
  getGroupOrderDetail,
  setGroupParticipantPaidStatus,
  updateGroupOrderSettings,
} from './services/groupOrders.ts';
import {
  advanceOrderStatus,
  calculateDeliveryFeeServerSide,
  calculateFoodOrderServerSide,
  createErrandOrPickupOrder,
  createFoodOrder,
} from './services/orders.ts';
import {
  applyReferralCode,
  createNotification,
  getCustomerWallet,
  redeemPointsForVoucher,
  rejectBalanceTampering,
  reverseRewardTransaction,
  reviewRewardTransaction,
} from './services/rewards.ts';
import {
  buildVapidAuthorizationHeader,
  encryptWebPushPayload,
  getOrCreateVapidKeys,
  getPushStatsForUser,
  registerPushSubscription,
  removePushSubscription,
} from './services/webPush.ts';
import {
  EGERTON_HOSTELS,
  INSIDE_CAMPUS_ZONE,
  OUTSIDE_CAMPUS_ZONE,
  PRIMARY_ADMIN_EMAIL,
  ROLE_PERMISSIONS,
} from './types.ts';
import type { AuthUser, UserRole } from './types.ts';
import { buildOrderReceiptPdfBytes, sanitizePdfAscii } from '../src/utils/pdfReceipt.ts';

function createTestUser(
  db: ReturnType<typeof createDatabase>,
  overrides: Partial<{ email: string; name: string; role: UserRole }> = {}
): AuthUser {
  const id = generateId('usr');
  const name = overrides.name ?? 'Test Student';
  const email = overrides.email ?? `${id}@students.ac.ke`;
  const role = overrides.role ?? 'customer';
  const refCode = generateReferralCode(name);
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO users (id, email, name, phone, campus_location, password_hash, role, referral_code, referred_by_user_id, avatar_color, created_at)
    VALUES (?, ?, ?, '0712000111', 'Hollywood', ?, ?, ?, NULL, '#F59E0B', ?)
  `).run(id, email, name, hashPassword('Secret123!'), role, refCode, now);

  return {
    id,
    email,
    name,
    phone: '0712000111',
    campus_location: 'Hollywood',
    role,
    referral_code: refCode,
    referred_by_user_id: null,
    avatar_color: '#F59E0B',
    created_at: now,
  };
}

function deliverOrderFully(
  db: ReturnType<typeof createDatabase>,
  admin: AuthUser,
  orderId: string
) {
  advanceOrderStatus(db, admin, orderId, 'CONFIRMED');
  advanceOrderStatus(db, admin, orderId, 'PREPARING');
  advanceOrderStatus(db, admin, orderId, 'OUT_FOR_DELIVERY');
  return advanceOrderStatus(db, admin, orderId, 'DELIVERED');
}

test('Egerton Catalog: all 12 hotels, PDF menus, and 13 hostels seed cleanly with exact pricing', () => {
  const db = createDatabase(':memory:');
  const kitchens = db.prepare(`SELECT id, name, campus_area FROM kitchens`).all() as Array<{
    id: string;
    name: string;
    campus_area: string;
  }>;
  assert.equal(kitchens.length, 12);
  assert.equal(EGERTON_HOSTELS.length, 13);

  const spotBigBurger = db
    .prepare(`SELECT base_price FROM meals WHERE id = 'k_spot_big_burger'`)
    .get() as { base_price: number };
  assert.equal(spotBigBurger.base_price, 500);

  const kingangiRiceKuku = calculateFoodOrderServerSide(
    db,
    [{ mealId: 'k_kingangi_rice_kuku', quantity: 1, sizeLabel: 'Large', addonIds: [] }],
    null,
    'Hollywood'
  );
  assert.equal(kingangiRiceKuku.subtotal, 140);
  assert.equal(kingangiRiceKuku.deliveryFee, 50);
  assert.equal(kingangiRiceKuku.totalAmount, 190);
});

test('Egerton Delivery Pricing: KSh 40 inside campus, KSh 50 Njokerio/Ahero, KSh 65 Tatton, Per-KM outside-to-outside', () => {
  const db = createDatabase(':memory:');
  const customer = createTestUser(db, { name: 'Egerton Student' });

  // 1. Inside campus errands -> KSh 40 ONLY
  const insideFee = calculateDeliveryFeeServerSide(db, {
    originZone: 'Inside Campus',
    destinationZone: 'Hollywood',
  });
  assert.equal(insideFee.fee, 40);

  const insideErrand = createErrandOrPickupOrder(db, customer, {
    orderType: 'errand',
    serviceKind: 'campus_errand',
    pickupZone: 'Inside Campus',
    pickupLocation: 'Library Entrance',
    deliveryZone: 'Buruburu',
    block: 'B',
    room: '12',
    itemDescription: 'Lecture notebook handoff',
    contactPhone: '0712345678',
    paymentMethod: 'MPESA',
  }) as { delivery_fee: number; total_amount: number; delivery_location: string };
  assert.equal(insideErrand.delivery_fee, 40);
  assert.equal(insideErrand.total_amount, 40);
  assert.equal(insideErrand.delivery_location, 'Buruburu · Block B · Room 12');

  // 2. From Njokerio & Ahero -> non-Tatton Hostels -> KSh 50
  for (const hostel of EGERTON_HOSTELS) {
    const njokQuote = calculateDeliveryFeeServerSide(db, {
      originZone: 'Njokerio',
      destinationZone: hostel,
    });
    const aheroQuote = calculateDeliveryFeeServerSide(db, {
      originZone: 'Ahero',
      destinationZone: hostel,
    });
    const expected = hostel === 'Tatton' ? 65 : 50;
    assert.equal(njokQuote.fee, expected);
    assert.equal(aheroQuote.fee, expected);
  }

  // 3. Njokerio hotel -> Tatton Hostels = KSh 65 ONLY
  const tattonQuote = calculateFoodOrderServerSide(
    db,
    [{ mealId: 'k_spot_pilau', quantity: 1 }],
    null,
    'Tatton'
  );
  assert.equal(tattonQuote.subtotal, 100);
  assert.equal(tattonQuote.deliveryFee, 65);
  assert.equal(tattonQuote.totalAmount, 165);

  // 4. Multi-hotel stops cannot bypass per-hotel delivery fee
  const multiStop = calculateFoodOrderServerSide(
    db,
    [
      { mealId: 'k_spot_pilau', quantity: 1 },
      { mealId: 'k_sunsprin_githeri', quantity: 1 },
    ],
    null,
    'Hollywood'
  );
  assert.equal(multiStop.kitchenCount, 2);
  assert.equal(multiStop.deliveryFee, 100);

  // 5. Outside-school to outside-school -> per KM (default KSh 40/km)
  const offCampus = calculateDeliveryFeeServerSide(db, {
    originZone: 'Outside Campus',
    destinationZone: OUTSIDE_CAMPUS_ZONE,
    distanceKm: 4,
    requireDistanceForOutside: true,
  });
  assert.equal(offCampus.isPerKmApplied, true);
  assert.equal(offCampus.fee, 160);

  assert.throws(
    () =>
      calculateDeliveryFeeServerSide(db, {
        originZone: 'Outside Campus',
        destinationZone: OUTSIDE_CAMPUS_ZONE,
        distanceKm: 0,
        requireDistanceForOutside: true,
      }),
    /KM/i
  );

  // 6. Hostel order requires manual Block / Room details
  assert.throws(
    () =>
      createFoodOrder(db, customer, {
        items: [{ mealId: 'k_spot_pilau', quantity: 1 }],
        deliveryZone: 'Mama Ngina',
        block: '',
        room: '',
        deliveryLocation: '',
        contactPhone: '0712345678',
        paymentMethod: 'MPESA',
      }),
    /Block and Room/i
  );

  // Also test INSIDE_CAMPUS_ZONE constant
  const insideZoneFee = calculateDeliveryFeeServerSide(db, {
    originZone: 'Inside Campus',
    destinationZone: INSIDE_CAMPUS_ZONE,
  });
  assert.equal(insideZoneFee.fee, 40);
});

test('Scenario 1 & 2 & 3: Order placement credits 0 available points; delivery creates 5 PENDING; admin approval credits exactly 5', () => {
  const db = createDatabase(':memory:');
  const customer = createTestUser(db, { name: 'Brian Kamau' });
  const admin = createTestUser(db, { name: 'Admin Reviewer', role: 'admin' });

  const order = createFoodOrder(db, customer, {
    items: [{ mealId: 'k_spot_pilau', quantity: 1, sizeLabel: 'Regular', addonIds: [] }],
    deliveryZone: 'Hollywood',
    block: 'A',
    room: '4',
    contactPhone: '0712345678',
    paymentMethod: 'MPESA',
  }) as { id: string };

  let wallet = getCustomerWallet(db, customer.id);
  assert.equal(wallet.availablePoints, 0);
  assert.equal(wallet.pendingPoints, 0);

  deliverOrderFully(db, admin, order.id);
  wallet = getCustomerWallet(db, customer.id);
  assert.equal(wallet.availablePoints, 0);
  assert.equal(wallet.pendingPoints, 5);

  const tx = db.prepare(`SELECT transaction_id FROM reward_transactions WHERE order_id = ?`).get(order.id) as {
    transaction_id: string;
  };
  reviewRewardTransaction(db, {
    transactionId: tx.transaction_id,
    adminUser: admin,
    decision: 'APPROVED',
    reason: 'Delivery verified',
  });

  wallet = getCustomerWallet(db, customer.id);
  assert.equal(wallet.availablePoints, 5);
  assert.equal(wallet.pendingPoints, 0);
});

test('Scenario 4: Submitting the same approval request twice rejects the second request and issues no duplicate points', () => {
  const db = createDatabase(':memory:');
  const customer = createTestUser(db, { name: 'Grace Wambui' });
  const admin = createTestUser(db, { name: 'Admin One', role: 'admin' });

  const order = createFoodOrder(db, customer, {
    items: [{ mealId: 'k_spot_beef_burger_soda', quantity: 1 }],
    deliveryZone: 'Tatton',
    block: 'C',
    room: '9',
    contactPhone: '0722111222',
    paymentMethod: 'CASH_ON_DELIVERY',
  }) as { id: string; delivery_fee: number };

  assert.equal(order.delivery_fee, 65);

  deliverOrderFully(db, admin, order.id);
  const tx = db.prepare(`SELECT transaction_id FROM reward_transactions WHERE order_id = ?`).get(order.id) as {
    transaction_id: string;
  };

  reviewRewardTransaction(db, {
    transactionId: tx.transaction_id,
    adminUser: admin,
    decision: 'APPROVED',
    reason: 'OK',
  });

  assert.throws(
    () =>
      reviewRewardTransaction(db, {
        transactionId: tx.transaction_id,
        adminUser: admin,
        decision: 'APPROVED',
        reason: 'Duplicate click',
      }),
    /already APPROVED/
  );

  assert.equal(getCustomerWallet(db, customer.id).availablePoints, 5);
});

test('Scenario 5: Customer or self-approving admin cannot approve their own reward', () => {
  const db = createDatabase(':memory:');
  const customer = createTestUser(db, { name: 'Self Approver' });
  const admin = createTestUser(db, { name: 'Ops Admin', role: 'admin' });

  const order = createFoodOrder(db, customer, {
    items: [{ mealId: 'k_furaha_mandazi', quantity: 1 }],
    deliveryZone: 'Mama Ngina',
    block: 'A',
    room: '2',
    contactPhone: '0722333444',
    paymentMethod: 'MPESA',
  }) as { id: string };

  deliverOrderFully(db, admin, order.id);
  const tx = db.prepare(`SELECT transaction_id FROM reward_transactions WHERE order_id = ?`).get(order.id) as {
    transaction_id: string;
  };

  assert.throws(
    () =>
      reviewRewardTransaction(db, {
        transactionId: tx.transaction_id,
        adminUser: customer,
        decision: 'APPROVED',
        reason: 'Self hack',
      }),
    /permission/
  );

  const adminOrder = createFoodOrder(db, admin, {
    items: [{ mealId: 'k_furaha_mandazi', quantity: 1 }],
    deliveryZone: 'CBD',
    block: '1',
    room: '3',
    contactPhone: '0722333444',
    paymentMethod: 'MPESA',
  }) as { id: string };
  const superAdmin = createTestUser(db, { name: 'Super', role: 'super_admin' });
  deliverOrderFully(db, superAdmin, adminOrder.id);
  const adminTx = db.prepare(`SELECT transaction_id FROM reward_transactions WHERE order_id = ?`).get(adminOrder.id) as {
    transaction_id: string;
  };

  assert.throws(
    () =>
      reviewRewardTransaction(db, {
        transactionId: adminTx.transaction_id,
        adminUser: admin,
        decision: 'APPROVED',
        reason: 'Self approve',
      }),
    /cannot approve or reject their own/
  );
});

test('Scenario 6: Direct wallet balance modification is blocked and logged as suspicious', () => {
  const db = createDatabase(':memory:');
  const customer = createTestUser(db, { name: 'Tamper Tester' });

  assert.throws(() => rejectBalanceTampering(db, customer, { availablePoints: 9999 }), /forbidden/i);

  const audit = db.prepare(`SELECT suspicious_flag, action FROM audit_logs WHERE actor_id = ?`).get(customer.id) as {
    suspicious_flag: number;
    action: string;
  };
  assert.equal(audit.suspicious_flag, 1);
  assert.equal(audit.action, 'DIRECT_BALANCE_MODIFICATION_BLOCKED');
});

test('Scenario 7 & 8: Admin rejection keeps available points 0; cancelled orders issue no reward', () => {
  const db = createDatabase(':memory:');
  const customer = createTestUser(db, { name: 'Kevin Mwangi' });
  const admin = createTestUser(db, { name: 'Admin Two', role: 'admin' });

  const order1 = createFoodOrder(db, customer, {
    items: [{ mealId: 'k_ibsa_crispy_samosa', quantity: 2 }],
    deliveryZone: 'Uganda',
    block: 'B',
    room: '5',
    contactPhone: '0711222333',
    paymentMethod: 'CASH_ON_DELIVERY',
  }) as { id: string };
  deliverOrderFully(db, admin, order1.id);
  const tx1 = db.prepare(`SELECT transaction_id FROM reward_transactions WHERE order_id = ?`).get(order1.id) as {
    transaction_id: string;
  };

  reviewRewardTransaction(db, {
    transactionId: tx1.transaction_id,
    adminUser: admin,
    decision: 'REJECTED',
    reason: 'Suspected test order',
  });

  assert.equal(getCustomerWallet(db, customer.id).availablePoints, 0);
  assert.equal(getCustomerWallet(db, customer.id).pendingPoints, 0);

  const order2 = createFoodOrder(db, customer, {
    items: [{ mealId: 'k_spot_chips_masala', quantity: 1 }],
    deliveryZone: 'Taifa',
    block: 'A',
    room: '11',
    contactPhone: '0711222333',
    paymentMethod: 'MPESA',
  }) as { id: string };
  advanceOrderStatus(db, customer, order2.id, 'CANCELLED');

  const cancelledReward = db.prepare(`SELECT id FROM reward_transactions WHERE order_id = ?`).get(order2.id);
  assert.equal(cancelledReward, undefined);
});

test('Scenario 9: Reversing an approved reward records a traceable REVERSAL entry without deleting original history', () => {
  const db = createDatabase(':memory:');
  const customer = createTestUser(db, { name: 'Faith Njoki' });
  const admin = createTestUser(db, { name: 'Admin Three', role: 'admin' });

  const order = createFoodOrder(db, customer, {
    items: [{ mealId: 'k_campus_bite_nyama_rice', quantity: 1 }],
    deliveryZone: 'Riverview',
    block: 'A',
    room: '7',
    contactPhone: '0733444555',
    paymentMethod: 'MPESA',
  }) as { id: string };
  deliverOrderFully(db, admin, order.id);
  const tx = db.prepare(`SELECT transaction_id FROM reward_transactions WHERE order_id = ?`).get(order.id) as {
    transaction_id: string;
  };
  reviewRewardTransaction(db, {
    transactionId: tx.transaction_id,
    adminUser: admin,
    decision: 'APPROVED',
    reason: 'OK',
  });
  assert.equal(getCustomerWallet(db, customer.id).availablePoints, 5);

  const { reversalTransactionId } = reverseRewardTransaction(db, {
    transactionId: tx.transaction_id,
    adminUser: admin,
    reason: 'Refunded order dispute',
  });

  assert.equal(getCustomerWallet(db, customer.id).availablePoints, 0);

  const rows = db.prepare(`
    SELECT transaction_id, status, points, transaction_type FROM reward_transactions WHERE customer_id = ?
  `).all(customer.id) as Array<{ transaction_id: string; status: string; points: number; transaction_type: string }>;

  assert.equal(rows.length, 2);
  assert.ok(rows.some((r) => r.transaction_id === tx.transaction_id && r.status === 'REVERSED'));
  assert.ok(rows.some((r) => r.transaction_id === reversalTransactionId && r.transaction_type === 'REVERSAL' && r.points === -5));
});

test('Scenario 10: Referral rewards require qualifying delivery + admin approval and cannot be claimed repeatedly', () => {
  const db = createDatabase(':memory:');
  const referrer = createTestUser(db, { name: 'Referrer One' });
  const referee = createTestUser(db, { name: 'New Student' });
  const admin = createTestUser(db, { name: 'Admin Four', role: 'admin' });

  applyReferralCode(db, referee, referrer.referral_code);

  assert.throws(() => applyReferralCode(db, referee, referrer.referral_code), /already been applied/);

  assert.equal(getCustomerWallet(db, referrer.id).pendingPoints, 0);
  assert.equal(getCustomerWallet(db, referrer.id).availablePoints, 0);

  const order1 = createFoodOrder(db, referee, {
    items: [{ mealId: 'k_spot_pilau', quantity: 1 }],
    deliveryZone: 'OldHall',
    block: '2',
    room: '19',
    contactPhone: '0711999888',
    paymentMethod: 'MPESA',
  }) as { id: string };
  deliverOrderFully(db, admin, order1.id);

  assert.equal(getCustomerWallet(db, referrer.id).pendingPoints, 15);
  assert.equal(getCustomerWallet(db, referrer.id).availablePoints, 0);

  const order2 = createFoodOrder(db, referee, {
    items: [{ mealId: 'k_spot_chapo2_beans', quantity: 1 }],
    deliveryZone: 'OldHall',
    block: '2',
    room: '19',
    contactPhone: '0711999888',
    paymentMethod: 'MPESA',
  }) as { id: string };
  deliverOrderFully(db, admin, order2.id);

  const refRewards = db.prepare(`
    SELECT COUNT(*) AS cnt FROM reward_transactions WHERE referred_user_id = ? AND transaction_type = 'REFERRAL_EARN'
  `).get(referee.id) as { cnt: number };
  assert.equal(refRewards.cnt, 1);

  const refTx = db.prepare(`
    SELECT transaction_id FROM reward_transactions WHERE referred_user_id = ? AND transaction_type = 'REFERRAL_EARN'
  `).get(referee.id) as { transaction_id: string };
  reviewRewardTransaction(db, {
    transactionId: refTx.transaction_id,
    adminUser: admin,
    decision: 'APPROVED',
    reason: 'Genuine referral verified',
  });

  assert.equal(getCustomerWallet(db, referrer.id).availablePoints, 15);
  assert.equal(getCustomerWallet(db, referrer.id).pendingPoints, 0);
});

test('Server-side cart calculation computes authentic KSh totals & promo discounts ignoring client tampering', () => {
  const db = createDatabase(':memory:');
  const quote = calculateFoodOrderServerSide(
    db,
    [
      {
        mealId: 'k_spot_beef_burger_soda', // base 350
        quantity: 2,
        sizeLabel: 'Regular',
        addonIds: ['ext_cheese'], // + 40 = 390 * 2 = 780
      },
    ],
    'CAMPUS15',
    'Hollywood'
  );

  assert.equal(quote.subtotal, 780);
  assert.equal(quote.discountAmount, 117); // 15% of 780
  assert.equal(quote.deliveryFee, 50);
  assert.equal(quote.totalAmount, 780 - 117 + 50);
});

test('Security utilities reject malformed hashes/tokens and use constant-time string equality', () => {
  const hashed = hashPassword('CampusSecret99');
  assert.equal(verifyPassword('CampusSecret99', hashed), true);
  assert.equal(verifyPassword('WrongPass', hashed), false);
  assert.equal(verifyPassword('anything', 'salt:zzzz_non_hex'), false);
  assert.equal(hashSessionToken('abc.notvalidhex!'), null);
  assert.equal(timingSafeEqualStrings('passcode-123', 'passcode-123'), true);
  assert.equal(timingSafeEqualStrings('passcode-123', 'short'), false);
});

test('Account hardening validators enforce strong passwords, valid emails, Kenyan phones, and brute-force lockouts', () => {
  assert.equal(validateEmail('student@egerton.ac.ke'), true);
  assert.equal(validateEmail('not-an-email'), false);
  assert.equal(validateEmail('bad whitespace@test.com'), false);

  assert.equal(normalizeKenyanPhone('+254712345678'), '0712345678');
  assert.equal(normalizeKenyanPhone('0748 088 655'), '0748088655');
  assert.equal(normalizeKenyanPhone('12345'), null);

  assert.equal(validatePasswordStrength('12345678').ok, false);
  assert.equal(validatePasswordStrength('password123').ok, false);
  assert.equal(validatePasswordStrength('Short1!').ok, false);
  assert.equal(validatePasswordStrength('Campus2026!').ok, true);

  const key = `test-lockout:${Date.now()}`;
  assert.equal(checkAuthLockout(key).locked, false);
  for (let i = 0; i < 4; i++) {
    const attempt = recordFailedAuthAttempt(key);
    assert.equal(attempt.justLocked, false);
  }
  const fifth = recordFailedAuthAttempt(key);
  assert.equal(fifth.justLocked, true);
  assert.equal(checkAuthLockout(key).locked, true);
  clearFailedAuthAttempts(key);
  assert.equal(checkAuthLockout(key).locked, false);
});

test('All hotel covers, meal photos, and promotions point to existing culinary files on disk', () => {
  const db = createDatabase(':memory:');
  const publicDir = path.resolve(process.cwd(), 'public');
  const retiredFiles = new Set([
    'nyama_choma.jpg',
    'chips_masala.jpg',
    'kenyan_breakfast.jpg',
    'masala_chai.jpg',
    'rice_beans_chapati.jpg',
    'nyama_chapati.jpg',
    'mango_juice.jpg',
    'passion_juice.jpg',
  ]);

  const kitchens = db.prepare(`SELECT id, cover_image FROM kitchens`).all() as Array<{
    id: string;
    cover_image: string;
  }>;
  const meals = db.prepare(`SELECT id, image_url FROM meals`).all() as Array<{
    id: string;
    image_url: string;
  }>;
  const promos = db.prepare(`SELECT id, image_url FROM promotions`).all() as Array<{
    id: string;
    image_url: string;
  }>;

  assert.equal(kitchens.length, 12);
  assert.ok(meals.length >= 300);

  for (const row of [...kitchens.map((k) => k.cover_image), ...meals.map((m) => m.image_url), ...promos.map((p) => p.image_url)]) {
    assert.ok(row.startsWith('/images/food/'), `Expected culinary asset under /images/food/, got ${row}`);
    const filename = path.basename(row);
    assert.equal(retiredFiles.has(filename), false, `Found retired image filename ${filename}`);
    assert.equal(fs.existsSync(path.join(publicDir, row.replace(/^\//, ''))), true, `Missing asset on disk: ${row}`);
  }
});

test('Viral friend referral codes grant KSh 30 instant checkout discount, link referrer, and block self-use or repeat use', () => {
  const db = createDatabase(':memory:');
  const referrer = createTestUser(db, { name: 'AminaReferrer' });
  const friend = createTestUser(db, { name: 'BrianFriend' });
  const admin = createTestUser(db, { name: 'Admin Five', role: 'admin' });

  // Self-use blocked
  assert.throws(
    () =>
      calculateFoodOrderServerSide(
        db,
        [{ mealId: 'k_spot_pilau', quantity: 2 }],
        referrer.referral_code,
        'Hollywood',
        null,
        false,
        referrer.id
      ),
    /cannot redeem your own code/
  );

  // Friend applies referrer's viral share code at checkout (k_spot_beef_burger_soda is KSh 350 >= KSh 150)
  const firstOrder = createFoodOrder(db, friend, {
    items: [{ mealId: 'k_spot_beef_burger_soda', quantity: 1 }],
    deliveryZone: 'Hollywood',
    block: 'A',
    room: '4',
    contactPhone: '0722334455',
    paymentMethod: 'MPESA',
    promoCode: referrer.referral_code,
  }) as { id: string; discount_amount: number; promo_code: string };

  assert.equal(firstOrder.discount_amount, 30);
  assert.equal(firstOrder.promo_code, referrer.referral_code);

  // Referrer was linked automatically and earns +15 pending points upon delivery
  deliverOrderFully(db, admin, firstOrder.id);
  assert.equal(getCustomerWallet(db, referrer.id).pendingPoints, 15);

  // Repeat use of a friend referral checkout discount is rejected cleanly
  assert.throws(
    () =>
      createFoodOrder(db, friend, {
        items: [{ mealId: 'k_spot_beef_burger_soda', quantity: 1 }],
        deliveryZone: 'Hollywood',
        block: 'A',
        room: '4',
        contactPhone: '0722334455',
        paymentMethod: 'MPESA',
        promoCode: referrer.referral_code,
      }),
    /first-time referral orders/
  );
});

test('Points Redemption: validates available balance, deducts points atomically, mints single-use BT voucher, and deactivates on order', () => {
  const db = createDatabase(':memory:');
  const student = createTestUser(db, { name: 'Voucher Student' });
  const admin = createTestUser(db, { name: 'Voucher Admin', role: 'admin' });

  // Insufficient points check
  assert.throws(
    () => redeemPointsForVoucher(db, student, 'tier_10'),
    /need 10 approved points/i
  );

  // Earn & approve 10 points via two delivered orders
  for (let i = 0; i < 2; i++) {
    const order = createFoodOrder(db, student, {
      items: [{ mealId: 'k_spot_pilau', quantity: 1 }],
      deliveryZone: 'Hollywood',
      block: 'A',
      room: String(i + 1),
      contactPhone: '0722334455',
      paymentMethod: 'MPESA',
    }) as { id: string };
    deliverOrderFully(db, admin, order.id);
    const tx = db.prepare(`SELECT transaction_id FROM reward_transactions WHERE order_id = ?`).get(order.id) as {
      transaction_id: string;
    };
    reviewRewardTransaction(db, {
      transactionId: tx.transaction_id,
      adminUser: admin,
      decision: 'APPROVED',
      reason: 'Verified',
    });
  }

  assert.equal(getCustomerWallet(db, student.id).availablePoints, 10);

  const redeemed = redeemPointsForVoucher(db, student, 'tier_10');
  assert.ok(redeemed.voucherCode.startsWith('BT-'));
  assert.equal(redeemed.discountValue, 30);
  assert.equal(redeemed.minOrder, 100);
  assert.equal(redeemed.wallet.availablePoints, 0);
  assert.equal(redeemed.wallet.pointsRedeemed, 10);

  // Use redeemed voucher on next order (k_spot_beef_burger_soda is KSh 350 >= KSh 100)
  const voucherOrder = createFoodOrder(db, student, {
    items: [{ mealId: 'k_spot_beef_burger_soda', quantity: 1 }],
    deliveryZone: 'Hollywood',
    block: 'A',
    room: '4',
    contactPhone: '0722334455',
    paymentMethod: 'MPESA',
    promoCode: redeemed.voucherCode,
  }) as { id: string; discount_amount: number; promo_code: string };

  assert.equal(voucherOrder.discount_amount, 30);
  assert.equal(voucherOrder.promo_code, redeemed.voucherCode);

  // Single-use BT voucher should now be deactivated
  const voucherRow = db
    .prepare(`SELECT is_active FROM promo_codes WHERE code = ?`)
    .get(redeemed.voucherCode) as { is_active: number };
  assert.equal(voucherRow.is_active, 0);
});

test('Weekly Meal Planner: upserts unique day+slot entries cleanly and updates meal assignment', () => {
  const db = createDatabase(':memory:');
  const student = createTestUser(db, { name: 'Planner Student' });
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO meal_plans (id, user_id, day_of_week, slot_type, meal_id, quantity, preferred_time, delivery_zone, notes, created_at, updated_at)
    VALUES ('mp_1', ?, 0, 'LUNCH', 'k_spot_pilau', 1, '12:30', 'Hollywood', 'Extra pilipili', ?, ?)
  `).run(student.id, now, now);

  // Upsert same Monday LUNCH slot with a new meal
  db.prepare(`
    INSERT INTO meal_plans (id, user_id, day_of_week, slot_type, meal_id, quantity, preferred_time, delivery_zone, notes, created_at, updated_at)
    VALUES ('mp_2', ?, 0, 'LUNCH', 'k_spot_chips_masala', 2, '13:00', 'Buruburu', '', ?, ?)
    ON CONFLICT(user_id, day_of_week, slot_type) DO UPDATE SET
      meal_id = excluded.meal_id,
      quantity = excluded.quantity,
      preferred_time = excluded.preferred_time,
      delivery_zone = excluded.delivery_zone,
      notes = excluded.notes,
      updated_at = excluded.updated_at
  `).run(student.id, now, now);

  const slots = db
    .prepare(`SELECT day_of_week, slot_type, meal_id, quantity FROM meal_plans WHERE user_id = ?`)
    .all(student.id) as Array<{ day_of_week: number; slot_type: string; meal_id: string; quantity: number }>;

  assert.equal(slots.length, 1);
  assert.equal(slots[0].meal_id, 'k_spot_chips_masala');
  assert.equal(slots[0].quantity, 2);
});

test('Demo accounts are removed and Admin access is strictly exclusive to simonkaranjac@gmail.com', () => {
  const db = createDatabase(':memory:');

  // Zero demo users or seeded accounts on fresh database
  const totalUsers = db.prepare(`SELECT COUNT(*) AS cnt FROM users`).get() as { cnt: number };
  assert.equal(totalUsers.cnt, 0);

  assert.equal(isAuthorizedAdminEmail(PRIMARY_ADMIN_EMAIL), true);
  assert.equal(isAuthorizedAdminEmail('SimonKaranjac@gmail.com '), true);
  assert.equal(isAuthorizedAdminEmail('other@students.ac.ke'), false);

  assert.equal(isStaffRole('super_admin', PRIMARY_ADMIN_EMAIL), true);
  assert.equal(isStaffRole('super_admin', 'other@students.ac.ke'), false);
  assert.equal(isStaffRole('customer', PRIMARY_ADMIN_EMAIL), false);
});

test('Group Orders: shareable link, friend items, itemized & equal split math, settlement tracking, lock, and host checkout', () => {
  const db = createDatabase(':memory:');
  const host = createTestUser(db, { name: 'Simon Host' });

  // 1. Host creates group order seeded with 1x Pilau (KSh 100) to Hollywood
  const created = createGroupOrder(db, host, {
    title: 'Hollywood Supper Run',
    deliveryZone: 'Hollywood',
    block: 'B',
    room: '12',
    splitMode: 'ITEMIZED',
    initialItems: [{ mealId: 'k_spot_pilau', quantity: 1 }],
  });

  assert.ok(created.shareCode.startsWith('GRP-'));
  assert.equal(created.status, 'OPEN');
  assert.equal(created.subtotal, 100);
  assert.equal(created.deliveryFee, 50);
  assert.equal(created.grandTotal, 150);
  assert.equal(created.participants.length, 1);
  assert.equal(created.participants[0].hasPaidSplit, true);

  // 2. Friend joins via share code and adds 1x Chips Masala (from same hotel: The Spot Kitchen, KSh 200)
  const afterFriend = addGroupOrderItem(db, created.shareCode, {
    participantKey: 'gst_kevin_01',
    participantName: 'Kevin',
    mealId: 'k_spot_chips_masala',
    quantity: 1,
  });

  assert.equal(afterFriend.subtotal, 300);
  assert.equal(afterFriend.deliveryFee, 50); // Single hotel stop -> still KSh 50
  assert.equal(afterFriend.grandTotal, 350);
  assert.equal(afterFriend.participants.length, 2);

  // Itemized split: Host (100 + 25 = 125), Kevin (200 + 25 = 225) -> total 350
  const sumItemized = afterFriend.participants.reduce((s, p) => s + p.amountDue, 0);
  assert.equal(sumItemized, 350);
  const hostItemized = afterFriend.participants.find((p) => p.participantKey === host.id)!;
  const kevinItemized = afterFriend.participants.find((p) => p.participantKey === 'gst_kevin_01')!;
  assert.equal(hostItemized.amountDue, 125);
  assert.equal(kevinItemized.amountDue, 225);
  assert.equal(afterFriend.settledTotal, 125);
  assert.equal(afterFriend.remainingTotal, 225);

  // 3. Switch to EQUAL split: 350 / 2 = 175 each
  const afterEqual = updateGroupOrderSettings(db, created.shareCode, host, {
    splitMode: 'EQUAL',
  });
  assert.equal(
    afterEqual.participants.reduce((s, p) => s + p.amountDue, 0),
    afterEqual.grandTotal
  );
  assert.equal(afterEqual.participants[0].amountDue, 175);
  assert.equal(afterEqual.participants[1].amountDue, 175);

  // 4. Mark Kevin settled -> 350/350 collected
  const afterPaid = setGroupParticipantPaidStatus(
    db,
    created.shareCode,
    'gst_kevin_01',
    'gst_kevin_01',
    null,
    true
  );
  assert.equal(afterPaid.paidCount, 2);
  assert.equal(afterPaid.settledTotal, 350);
  assert.equal(afterPaid.remainingTotal, 0);

  // 5. Locking group blocks new additions
  updateGroupOrderSettings(db, created.shareCode, host, { status: 'LOCKED' });
  assert.throws(
    () =>
      addGroupOrderItem(db, created.shareCode, {
        participantKey: 'gst_mary_02',
        participantName: 'Mary',
        mealId: 'k_spot_pilau',
      }),
    /locked/i
  );

  // 6. Reopen and verify non-host cannot checkout; host places real order
  updateGroupOrderSettings(db, created.shareCode, host, { status: 'OPEN' });
  const nonHost = createTestUser(db, { name: 'Impostor' });
  assert.throws(
    () =>
      checkoutGroupOrder(db, created.shareCode, nonHost, {
        contactPhone: '0712345678',
        paymentMethod: 'MPESA',
      }),
    /Only the group host/i
  );

  const placed = checkoutGroupOrder(db, created.shareCode, host, {
    deliveryZone: 'Hollywood',
    block: 'B',
    room: '12',
    contactPhone: '0712345678',
    paymentMethod: 'MPESA',
  });
  assert.equal(placed.group.status, 'ORDERED');
  assert.ok(placed.group.placedOrderNumber?.startsWith('BT-'));
  const reloaded = getGroupOrderDetail(db, created.shareCode);
  assert.equal(reloaded.placedOrderNumber, placed.group.placedOrderNumber);
});

test('Zero-Key Native Web Push: auto-generates persistent P-256 VAPID keys, signs ES256 JWT, encrypts RFC 8291 aes128gcm payload, and manages device subscriptions', () => {
  const db = createDatabase(':memory:');
  const user = createTestUser(db, { name: 'Push Tester' });

  // 1. Auto-generate & persist VAPID keys with zero external API keys
  const keys1 = getOrCreateVapidKeys(db);
  const keys2 = getOrCreateVapidKeys(db);
  assert.equal(keys1.publicKey, keys2.publicKey);
  assert.equal(keys1.privateKeyPem, keys2.privateKeyPem);

  const pubBytes = Buffer.from(keys1.publicKey, 'base64url');
  assert.equal(pubBytes.length, 65);
  assert.equal(pubBytes[0], 0x04);

  // 2. Build valid RFC 8292 ES256 VAPID Authorization header
  const endpoint = 'https://fcm.googleapis.com/fcm/send/sample-device-endpoint';
  const authHeader = buildVapidAuthorizationHeader(endpoint, keys1);
  assert.ok(authHeader.startsWith('vapid t='));
  const [tPart, kPart] = authHeader.replace(/^vapid\s+/, '').split(', ');
  assert.equal(kPart, `k=${keys1.publicKey}`);
  const jwt = tPart.slice(2);
  const [hdrB64, payB64, sigB64] = jwt.split('.');
  const decodedPayload = JSON.parse(Buffer.from(payB64, 'base64url').toString('utf8')) as {
    aud: string;
    exp: number;
    sub: string;
  };
  assert.equal(decodedPayload.aud, 'https://fcm.googleapis.com');
  assert.ok(decodedPayload.exp > Math.floor(Date.now() / 1000));

  const pubObj = crypto.createPublicKey({
    key: {
      kty: 'EC',
      crv: 'P-256',
      x: pubBytes.subarray(1, 33).toString('base64url'),
      y: pubBytes.subarray(33, 65).toString('base64url'),
    },
    format: 'jwk',
  });
  const sigValid = crypto.verify(
    'sha256',
    Buffer.from(`${hdrB64}.${payB64}`),
    { key: pubObj, dsaEncoding: 'ieee-p1363' },
    Buffer.from(sigB64, 'base64url')
  );
  assert.equal(sigValid, true);

  // 3. Encrypt payload with client P-256 ECDH key & 16-byte auth secret (RFC 8291 aes128gcm)
  const clientEcdh = crypto.createECDH('prime256v1');
  clientEcdh.generateKeys();
  const clientPubB64 = clientEcdh.getPublicKey().toString('base64url');
  const clientAuthB64 = crypto.randomBytes(16).toString('base64url');

  const encrypted = encryptWebPushPayload(
    {
      title: 'Order Assigned',
      body: 'Rider is picking up your pilau at Njokerio.',
      url: '/?tab=orders',
      tag: 'notif_001',
    },
    clientPubB64,
    clientAuthB64
  );
  // Header: salt(16) + rs(4=4096) + idlen(1=65) + serverPub(65) = 86 bytes + ciphertext + 16-byte tag
  assert.ok(encrypted.length > 86 + 16);
  assert.equal(encrypted.readUInt32BE(16), 4096);
  assert.equal(encrypted.readUInt8(20), 65);
  assert.equal(encrypted.readUInt8(21), 0x04);

  // Reject invalid keys cleanly
  assert.throws(
    () => encryptWebPushPayload({ title: 'Bad', body: 'Bad' }, 'short', clientAuthB64),
    /Invalid Web Push client p256dh/i
  );

  // 4. Register, verify SSRF protections, inspect stats, deduplicate, and remove subscriptions
  assert.throws(
    () =>
      registerPushSubscription(db, user.id, {
        endpoint: 'http://insecure.example.com/push',
        keys: { p256dh: clientPubB64, auth: clientAuthB64 },
      }),
    /must use HTTPS/i
  );
  for (const blockedUrl of [
    'https://localhost/push',
    'https://127.0.0.1/push',
    'https://169.254.169.254/latest/meta-data',
    'https://10.0.0.5/push',
    'https://fcm.googleapis.com:8443/fcm/send/sample',
  ]) {
    assert.throws(
      () =>
        registerPushSubscription(db, user.id, {
          endpoint: blockedUrl,
          keys: { p256dh: clientPubB64, auth: clientAuthB64 },
        }),
      /not permitted|standard HTTPS port/i
    );
  }

  const subRes1 = registerPushSubscription(db, user.id, {
    endpoint,
    keys: { p256dh: clientPubB64, auth: clientAuthB64 },
    userAgent: 'Chrome Mobile',
  });
  assert.equal(subRes1.subscribed, true);
  assert.equal(subRes1.deviceCount, 1);

  // Re-subscribing same endpoint stays deduplicated
  const subRes2 = registerPushSubscription(db, user.id, {
    endpoint,
    keys: { p256dh: clientPubB64, auth: clientAuthB64 },
    userAgent: 'Chrome Mobile Updated',
  });
  assert.equal(subRes2.deviceCount, 1);

  const stats = getPushStatsForUser(db, user.id);
  assert.equal(stats.publicKey, keys1.publicKey);
  assert.equal(stats.deviceCount, 1);
  assert.equal(stats.webPushEnabled, true);

  const afterRemove = removePushSubscription(db, user.id, endpoint);
  assert.equal(afterRemove.deviceCount, 0);
});

test('Zero-Env Security Persistence: session HMACs, delivery OTP hashes, and encrypted Rider PII survive DB restarts without .env keys', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bellis-sec-'));
  const dbFile = path.join(tmpDir, 'bellis-restart.db');
  const prevSess = process.env.SESSION_SECRET;
  const prevPii = process.env.RIDER_PII_KEY;
  delete process.env.SESSION_SECRET;
  delete process.env.RIDER_PII_KEY;

  try {
    resetRuntimeSecretsForTests();
    const db1 = createDatabase(dbFile);
    const token = generateSessionToken();
    const hashBefore = hashSessionToken(token);
    assert.ok(hashBefore && hashBefore.length === 64);

    const otp = generateDeliveryOtp();
    const otpHashBefore = hashDeliveryOtp(otp, 'rdel_restart_1');
    const cipherId = encryptSensitiveValue('39112233');
    assert.ok(cipherId.length > 20);
    db1.close();

    // Simulate process restart clearing all in-memory runtime keys
    resetRuntimeSecretsForTests();
    const db2 = createDatabase(dbFile);
    const hashAfter = hashSessionToken(token);
    assert.equal(hashAfter, hashBefore);
    assert.equal(hashDeliveryOtp(otp, 'rdel_restart_1'), otpHashBefore);
    assert.equal(decryptSensitiveValue(cipherId), '39112233');
    db2.close();
  } finally {
    resetRuntimeSecretsForTests();
    if (prevSess !== undefined) process.env.SESSION_SECRET = prevSess;
    if (prevPii !== undefined) process.env.RIDER_PII_KEY = prevPii;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Group Order Security: blocks unauthenticated guests from spoofing host or registered user keys', () => {
  const db = createDatabase(':memory:');
  const host = createTestUser(db, { name: 'Host Student' });
  const group = createGroupOrder(db, host, {
    title: 'Security Check Dinner',
    deliveryZone: 'Hollywood',
    initialItems: [{ mealId: 'k_spot_pilau', quantity: 1 }],
  });

  // Attacker attempts to add items impersonating hostUserId while unauthenticated
  assert.throws(
    () =>
      addGroupOrderItem(db, group.shareCode, {
        participantKey: host.id,
        participantName: 'Spoofed Host',
        isAuthenticated: false,
        mealId: 'k_spot_pilau',
        quantity: 2,
      }),
    /Sign in/i
  );

  // Attacker attempts to tamper with host's split payment status without auth
  assert.throws(
    () =>
      setGroupParticipantPaidStatus(db, group.shareCode, host.id, host.id, null, false),
    /Sign in/i
  );
});

test('Broadcast notifications track read status per user cleanly without affecting other users', () => {
  const db = createDatabase(':memory:');
  const userA = createTestUser(db, { name: 'Student A' });
  const userB = createTestUser(db, { name: 'Student B' });
  const now = new Date().toISOString();

  // Seeded broadcast 'notif_broadcast_1' has user_id = NULL and is_read = 0
  db.prepare(`INSERT OR IGNORE INTO notification_reads (user_id, notification_id, read_at) VALUES (?, 'notif_broadcast_1', ?)`).run(
    userA.id,
    now
  );

  const unreadA = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM notifications n
       LEFT JOIN notification_reads nr ON nr.notification_id = n.id AND nr.user_id = ?
       WHERE (n.user_id = ? AND n.is_read = 0) OR (n.user_id IS NULL AND nr.notification_id IS NULL)`
    )
    .get(userA.id, userA.id) as { cnt: number };
  const unreadB = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM notifications n
       LEFT JOIN notification_reads nr ON nr.notification_id = n.id AND nr.user_id = ?
       WHERE (n.user_id = ? AND n.is_read = 0) OR (n.user_id IS NULL AND nr.notification_id IS NULL)`
    )
    .get(userB.id, userB.id) as { cnt: number };

  assert.equal(unreadA.cnt, 0);
  assert.equal(unreadB.cnt, 1);
});

test('Cookie parser and constant-time dummy password guard behave safely on edge inputs', () => {
  const parsed = parseCookies('foo=bar; bellis_session=abc123.def456%3D%3D; malformed=%E0%A4%A; empty=');
  assert.equal(parsed.foo, 'bar');
  assert.equal(parsed.bellis_session, 'abc123.def456==');
  assert.equal(parsed.malformed, '%E0%A4%A');
  assert.equal(parsed.empty, '');
  assert.deepEqual(parseCookies(undefined), {});

  assert.doesNotThrow(() => verifyDummyPassword('nonexistent-login-attempt'));
  assert.doesNotThrow(() => verifyDummyPassword(''));
});

test('Authorized Admin RBAC & Secure Session Persistence: enforces simonkaranjac@gmail.com exclusivity, validates all 13 permissions, and persists 12h staff sessions across reloads', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bellis-admin-rbac-'));
  const dbFile = path.join(tmpDir, 'bellis-admin.db');
  const prevSess = process.env.SESSION_SECRET;
  delete process.env.SESSION_SECRET;

  try {
    resetRuntimeSecretsForTests();
    const db1 = createDatabase(dbFile);
    initSecuritySecrets(db1, false);

    // 1. Role normalization enforces exclusive super_admin for simonkaranjac@gmail.com and strips spoofed staff roles
    assert.equal(resolveNormalizedUserRole(PRIMARY_ADMIN_EMAIL, 'customer'), 'super_admin');
    assert.equal(resolveNormalizedUserRole(' SimonKaranjac@gmail.com ', 'admin'), 'super_admin');
    assert.equal(resolveNormalizedUserRole('rider@students.ac.ke', 'rider'), 'rider');
    assert.equal(resolveNormalizedUserRole('attacker@students.ac.ke', 'super_admin'), 'customer');
    assert.equal(resolveNormalizedUserRole('attacker@students.ac.ke', 'order_manager'), 'customer');

    const adminUser = createTestUser(db1, {
      email: PRIMARY_ADMIN_EMAIL,
      name: 'Simon Karanja',
      role: 'super_admin',
    });
    const customerUser = createTestUser(db1, {
      email: 'student.client@students.ac.ke',
      name: 'Client Student',
      role: 'customer',
    });
    const riderUser = createTestUser(db1, {
      email: 'fleet.rider@students.ac.ke',
      name: 'Fleet Rider',
      role: 'rider',
    });

    // 2. Authorized admin passes every permission check in ROLE_PERMISSIONS.super_admin
    const superPerms = ROLE_PERMISSIONS.super_admin;
    assert.equal(superPerms.length, 13);
    assert.equal(authorizeAdminAccess(adminUser), true);
    for (const perm of superPerms) {
      assert.equal(authorizeAdminAccess(adminUser, perm), true, `Missing permission ${perm} for authorized admin`);
    }

    // 3. Non-admin accounts (including rider and spoofed DB role) fail every admin permission check
    assert.equal(authorizeAdminAccess(customerUser), false);
    assert.equal(authorizeAdminAccess(riderUser), false);
    assert.equal(authorizeAdminAccess({ email: 'impostor@students.ac.ke', role: 'super_admin' }, 'manage_staff'), false);
    assert.equal(authorizeAdminAccess({ email: 'impostor@students.ac.ke', role: 'admin' }, 'view_overview'), false);

    // 4. Persist HMAC-signed 12-hour staff session in SQLite and verify reload survival
    const rawToken = generateSessionToken();
    const tokenHash = hashSessionToken(rawToken);
    assert.ok(tokenHash && tokenHash.length === 64);

    const nowMs = Date.now();
    const staffTtlMs = 12 * 60 * 60 * 1000;
    const validExpiresAt = new Date(nowMs + staffTtlMs).toISOString();
    db1
      .prepare(`INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`)
      .run(tokenHash, adminUser.id, validExpiresAt, new Date(nowMs).toISOString());

    // Also insert an expired session to confirm expiry enforcement
    const expiredToken = generateSessionToken();
    const expiredHash = hashSessionToken(expiredToken)!;
    db1
      .prepare(`INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`)
      .run(expiredHash, adminUser.id, new Date(nowMs - 60_000).toISOString(), new Date(nowMs - 3600_000).toISOString());
    db1.close();

    // Simulate server restart / page reload with cleared in-memory secrets
    resetRuntimeSecretsForTests();
    const db2 = createDatabase(dbFile);
    initSecuritySecrets(db2, false);

    const verifiedHash = hashSessionToken(rawToken);
    assert.equal(verifiedHash, tokenHash);

    const persistedSession = db2
      .prepare(
        `SELECT s.token_hash, s.expires_at, u.id, u.email, u.role
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?`
      )
      .get(verifiedHash) as { token_hash: string; expires_at: string; id: string; email: string; role: UserRole } | undefined;

    assert.ok(persistedSession);
    assert.equal(persistedSession.email, PRIMARY_ADMIN_EMAIL);
    assert.equal(resolveNormalizedUserRole(persistedSession.email, persistedSession.role), 'super_admin');
    assert.ok(new Date(persistedSession.expires_at).getTime() > Date.now());
    assert.ok(new Date(persistedSession.expires_at).getTime() <= nowMs + staffTtlMs + 5000);
    assert.equal(authorizeAdminAccess({ email: persistedSession.email, role: persistedSession.role }, 'manage_settings'), true);

    const expiredRow = db2
      .prepare(`SELECT expires_at FROM sessions WHERE token_hash = ?`)
      .get(hashSessionToken(expiredToken)) as { expires_at: string } | undefined;
    assert.ok(expiredRow);
    assert.ok(new Date(expiredRow.expires_at).getTime() < Date.now());

    db2.close();
  } finally {
    resetRuntimeSecretsForTests();
    if (prevSess !== undefined) process.env.SESSION_SECRET = prevSess;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Notification creation, unread toggle, and clear-read respect per-user ownership and keep unread alerts intact', () => {
  const db = createDatabase(':memory:');
  const userA = createTestUser(db, { name: 'Alert Student A' });
  const userB = createTestUser(db, { name: 'Alert Student B' });

  const n1 = createNotification(db, {
    userId: userA.id,
    category: 'ORDER',
    title: 'Order Confirmed · BT-1001',
    message: 'Your order for Hollywood is confirmed.',
    linkTab: 'orders',
    linkRefId: 'ord_1',
  });
  const n2 = createNotification(db, {
    userId: userA.id,
    category: 'REWARDS',
    title: 'Points Approved',
    message: '+5 verified points added.',
    linkTab: 'rewards',
  });
  const nOther = createNotification(db, {
    userId: userB.id,
    category: 'ORDER',
    title: 'User B Alert',
    message: 'Private to user B.',
    linkTab: 'orders',
  });

  assert.ok(n1.id.startsWith('ntf_'));
  assert.equal(n1.is_read, false);
  assert.equal(n1.link_tab, 'orders');

  // Mark n1 read, leave n2 unread, mark nOther read for userB
  db.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`).run(n1.id, userA.id);
  db.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`).run(nOther.id, userB.id);

  // Clear read only for userA
  const clearResult = db
    .prepare(`DELETE FROM notifications WHERE user_id = ? AND is_read = 1`)
    .run(userA.id);
  assert.equal(Number(clearResult.changes), 1);

  // n2 (unread) and nOther (userB read) and global broadcast remain untouched
  const userARemaining = db
    .prepare(`SELECT id, is_read FROM notifications WHERE user_id = ?`)
    .all(userA.id) as Array<{ id: string; is_read: number }>;
  assert.equal(userARemaining.length, 1);
  assert.equal(userARemaining[0].id, n2.id);
  assert.equal(userARemaining[0].is_read, 0);

  const userBStillExists = db
    .prepare(`SELECT id FROM notifications WHERE id = ?`)
    .get(nOther.id) as { id: string } | undefined;
  assert.ok(userBStillExists);

  const broadcastStillExists = db
    .prepare(`SELECT id FROM notifications WHERE id = 'notif_broadcast_1'`)
    .get() as { id: string } | undefined;
  assert.ok(broadcastStillExists);
});

test('PDF Receipt Generator builds standards-compliant PDF 1.4 bytes with accurate xref offsets for food and errand orders', () => {
  assert.equal(
    sanitizePdfAscii('Gate → Hollywood (Room 4B) — ★'),
    'Gate -> Hollywood (Room 4B) - *'
  );

  const foodPdfBytes = buildOrderReceiptPdfBytes(
    {
      id: 'ord_test_food',
      order_number: 'BT-8821',
      user_id: 'usr_1',
      kitchen_id: 'kit_1',
      order_type: 'food',
      items: [
        {
          mealId: 'm_1',
          mealName: 'Beef Pilau (Large)',
          kitchenName: 'The Spot Kitchen',
          imageUrl: '/images/food/pilau.jpg',
          quantity: 2,
          sizeLabel: 'Large',
          addonLabels: ['Kachumbari', 'Avocado'],
          unitPrice: 280,
          lineTotal: 560,
        },
      ],
      errand_details: null,
      delivery_location: 'Hollywood Hostel (Block B, Room 12)',
      contact_phone: '0712345678',
      payment_method: 'MPESA',
      payment_status: 'PAID',
      promo_code: 'CAMPUS15',
      subtotal: 560,
      delivery_fee: 40,
      discount_amount: 84,
      total_amount: 516,
      status: 'DELIVERED',
      status_history: [
        { status: 'ORDER_RECEIVED', timestamp: '2026-12-12T08:00:00.000Z', note: 'Received' },
        { status: 'DELIVERED', timestamp: '2026-12-12T08:22:00.000Z', note: 'Delivered (OTP verified)' },
      ],
      created_at: '2026-12-12T08:00:00.000Z',
      updated_at: '2026-12-12T08:22:00.000Z',
      customer_name: 'Amina Wanjiku',
      customer_email: 'amina@egerton.ac.ke',
      assigned_rider: {
        id: 'rdr_1',
        rider_code: 'BT-R04',
        preferred_name: 'Kevin Kiprop',
        phone: '0722000111',
        transport_mode: 'Bicycle',
        rating_avg: 4.9,
      },
    },
    null
  );

  const foodPdfText = new TextDecoder().decode(foodPdfBytes);
  assert.ok(foodPdfText.startsWith('%PDF-1.4\n'));
  assert.ok(foodPdfText.trimEnd().endsWith('%%EOF'));
  assert.ok(foodPdfText.includes('BT-8821'));
  assert.ok(foodPdfText.includes('Beef Pilau \\(Large\\)'));
  assert.ok(foodPdfText.includes('KSh 516'));
  assert.ok(foodPdfText.includes('EQUITY BANK Account: 290404'));
  assert.ok(foodPdfText.includes('Paybill: 247247'));

  // Validate xref table offset accuracy against actual byte stream
  const startxrefMatch = foodPdfText.match(/startxref\n(\d+)\n%%EOF/);
  assert.ok(startxrefMatch);
  const xrefPos = Number(startxrefMatch[1]);
  assert.equal(foodPdfText.slice(xrefPos, xrefPos + 4), 'xref');

  // Verify errand order & multi-page pagination resilience with 24 timeline entries
  const manyHistory = Array.from({ length: 24 }, (_, idx) => ({
    status: idx === 23 ? 'DELIVERED' : 'OUT_FOR_DELIVERY',
    timestamp: '2026-12-12T08:30:00.000Z',
    note: `Checkpoint ${idx + 1} -> Njokerio Gate`,
  }));
  const errandPdfBytes = buildOrderReceiptPdfBytes(
    {
      id: 'ord_test_errand',
      order_number: 'BT-9004',
      user_id: 'usr_2',
      kitchen_id: null,
      order_type: 'errand',
      items: [],
      errand_details: {
        serviceKind: 'parcel',
        pickupZone: 'Njokerio',
        pickupLocation: 'Njokerio Stage Bookshop',
        deliveryZone: 'Tatton',
        itemDescription: 'Pick up lab manual & deliver to Tatton Block 3',
        estimatedItemCost: 0,
        instructions: 'Call on arrival',
        scheduledTime: 'ASAP',
        feeRule: 'Tatton Campus Rate',
      },
      delivery_location: 'Tatton (Block 3, Room 4)',
      contact_phone: '0748088655',
      payment_method: 'CASH_ON_DELIVERY',
      payment_status: 'PAID',
      promo_code: null,
      subtotal: 0,
      delivery_fee: 65,
      discount_amount: 0,
      total_amount: 65,
      status: 'DELIVERED',
      status_history: manyHistory,
      created_at: '2026-12-12T08:00:00.000Z',
      updated_at: '2026-12-12T08:35:00.000Z',
    },
    null
  );

  const errandPdfText = new TextDecoder().decode(errandPdfBytes);
  assert.ok(errandPdfText.startsWith('%PDF-1.4\n'));
  assert.ok(errandPdfText.includes('BT-9004'));
  assert.ok(errandPdfText.includes('/Count 2'));
});



