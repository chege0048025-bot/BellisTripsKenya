import test from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase } from './db.ts';
import { getAdminAnalytics } from './services/analytics.ts';

test('getAdminAnalytics aggregates daily gross revenue, EAT peak hours, and top kitchens while ignoring cancelled orders', () => {
  const db = createDatabase(':memory:');
  try {
    // Seed a test customer
    db.prepare(`
      INSERT INTO users (id, email, name, phone, campus_location, password_hash, role, account_type, referral_code, created_at)
      VALUES ('usr_test_ana', 'ana@students.ac.ke', 'Ana Student', '0712000111', 'Hollywood', 'hash', 'customer', 'client', 'BTANA1', '2026-12-01T08:00:00.000Z')
    `).run();

    // 2026-12-12T09:30:00.000Z = 12:30 Africa/Nairobi (hour 12)
    db.prepare(`
      INSERT INTO orders (
        id, order_number, user_id, kitchen_id, order_type, items_json, errand_details_json,
        delivery_location, contact_phone, payment_method, payment_status, promo_code,
        subtotal, delivery_fee, discount_amount, total_amount, status, status_history_json,
        created_at, updated_at
      ) VALUES
      (
        'ord_a1', 'BT-2026-9001', 'usr_test_ana', 'k_spot', 'food',
        '[{"mealId":"k_spot_pilau","mealName":"Beef Pilau","kitchenId":"k_spot","kitchenName":"The Spot Kitchen","quantity":2,"lineTotal":400}]',
        NULL, 'Hollywood', '0712000111', 'MPESA', 'PAID', NULL,
        400, 50, 0, 450, 'DELIVERED', '[]',
        '2026-12-12T09:30:00.000Z', '2026-12-12T10:00:00.000Z'
      ),
      (
        'ord_a2', 'BT-2026-9002', 'usr_test_ana', 'k_kingangi', 'food',
        '[{"mealId":"k_kingangi_rice_kuku","mealName":"Rice Kuku","kitchenId":"k_kingangi","kitchenName":"King''ang''i Hotel","quantity":3,"lineTotal":900}]',
        NULL, 'Buruburu', '0712000111', 'CASH_ON_DELIVERY', 'COD_DUE', NULL,
        900, 50, 0, 950, 'CONFIRMED', '[]',
        '2026-12-12T09:45:00.000Z', '2026-12-12T09:46:00.000Z'
      ),
      (
        'ord_a3', 'BT-2026-9003', 'usr_test_ana', NULL, 'errand',
        '[]',
        NULL, 'Taifa', '0712000111', 'MPESA', 'PAID', NULL,
        0, 40, 0, 40, 'DELIVERED', '[]',
        '2026-12-11T15:10:00.000Z', '2026-12-11T15:40:00.000Z'
      ),
      (
        'ord_cancelled', 'BT-2026-9004', 'usr_test_ana', 'k_spot', 'food',
        '[{"mealId":"k_spot_pilau","mealName":"Beef Pilau","kitchenId":"k_spot","kitchenName":"The Spot Kitchen","quantity":10,"lineTotal":2000}]',
        NULL, 'Hollywood', '0712000111', 'MPESA', 'PENDING', NULL,
        2000, 50, 0, 2050, 'CANCELLED', '[]',
        '2026-12-12T09:50:00.000Z', '2026-12-12T09:55:00.000Z'
      )
    `).run();

    const fixedNow = new Date('2026-12-12T11:00:00.000Z'); // 14:00 EAT on Dec 12
    const analytics = getAdminAnalytics(db, 7, fixedNow);

    assert.equal(analytics.daysWindow, 7);
    assert.equal(analytics.dailyRevenue.length, 7);
    assert.equal(analytics.peakHours.length, 24);

    // Today (Dec 12 EAT): 450 + 950 = 1400 (cancelled 2050 excluded)
    assert.equal(analytics.summary.todayGrossRevenue, 1400);
    assert.equal(analytics.summary.todayOrdersCount, 2);

    // 7-day window total: 1400 + 40 = 1440; paid = 450 + 40 = 490
    assert.equal(analytics.summary.windowGrossRevenue, 1440);
    assert.equal(analytics.summary.windowPaidRevenue, 490);
    assert.equal(analytics.summary.windowOrdersCount, 3);

    // Peak hour in EAT: 09:30Z and 09:45Z are both 12:xx EAT -> hour 12 has 2 orders
    const hour12 = analytics.peakHours.find((h) => h.hour === 12);
    assert.ok(hour12);
    assert.equal(hour12.ordersCount, 2);
    assert.equal(hour12.isPeak, true);
    assert.equal(analytics.summary.peakHourLabel, '12:00 – 13:00 EAT');

    // Top kitchen: King'ang'i Hotel (900) over The Spot Kitchen (400; cancelled 2000 ignored)
    assert.equal(analytics.topKitchens[0].kitchenId, 'k_kingangi');
    assert.equal(analytics.topKitchens[0].grossRevenue, 900);
    assert.equal(analytics.topKitchens[0].unitsSold, 3);
    assert.equal(analytics.topKitchens[1].kitchenId, 'k_spot');
    assert.equal(analytics.topKitchens[1].grossRevenue, 400);
  } finally {
    db.close();
  }
});
