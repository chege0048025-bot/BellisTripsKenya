import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { EGERTON_KITCHENS, EGERTON_MEALS } from './menuData.ts';
import { initSecuritySecrets } from './security.ts';
import { DEFAULT_OFF_CAMPUS_PER_KM_RATE, PRIMARY_ADMIN_EMAIL } from './types.ts';

const CURRENT_CATALOG_VERSION = 'egerton_real_v2';

export function createDatabase(dbPath?: string): DatabaseSync {
  const resolvedPath =
    dbPath ?? process.env.BELLIS_DB_PATH ?? path.resolve(process.cwd(), 'data', 'bellistrips.db');
  const isMemory = resolvedPath === ':memory:';
  if (!isMemory) {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const db = new DatabaseSync(resolvedPath);
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec('PRAGMA foreign_keys = ON;');
  if (!isMemory) {
    try {
      db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
    } catch {
      // Fallback: continue with default journal mode if pragma cannot be altered
    }
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      campus_location TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'customer',
      account_type TEXT NOT NULL DEFAULT 'client',
      referral_code TEXT NOT NULL UNIQUE,
      referred_by_user_id TEXT,
      avatar_color TEXT NOT NULL DEFAULT '#F59E0B',
      notification_prefs_json TEXT NOT NULL DEFAULT '{"orders":true,"rewards":true,"promotions":true}',
      payment_pref TEXT NOT NULL DEFAULT 'MPESA',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS kitchens (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      campus_area TEXT NOT NULL,
      location_detail TEXT NOT NULL,
      cover_image TEXT NOT NULL,
      opening_hours TEXT NOT NULL,
      is_open INTEGER NOT NULL DEFAULT 1,
      est_delivery_min INTEGER NOT NULL,
      est_delivery_max INTEGER NOT NULL,
      delivery_fee INTEGER NOT NULL,
      rating REAL NOT NULL DEFAULT 0,
      review_count INTEGER NOT NULL DEFAULT 0,
      description TEXT NOT NULL,
      categories_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS meals (
      id TEXT PRIMARY KEY,
      kitchen_id TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      base_price INTEGER NOT NULL,
      image_url TEXT NOT NULL,
      is_available INTEGER NOT NULL DEFAULT 1,
      is_featured INTEGER NOT NULL DEFAULT 0,
      is_popular INTEGER NOT NULL DEFAULT 0,
      is_bestseller INTEGER NOT NULL DEFAULT 0,
      is_student_deal INTEGER NOT NULL DEFAULT 0,
      deal_price INTEGER,
      prep_time_label TEXT NOT NULL,
      rating REAL NOT NULL DEFAULT 0,
      review_count INTEGER NOT NULL DEFAULT 0,
      sizes_json TEXT NOT NULL,
      addons_json TEXT NOT NULL,
      FOREIGN KEY (kitchen_id) REFERENCES kitchens(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      meal_id TEXT,
      kitchen_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      comment TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (kitchen_id) REFERENCES kitchens(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      order_number TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL,
      kitchen_id TEXT,
      order_type TEXT NOT NULL,
      items_json TEXT NOT NULL,
      errand_details_json TEXT,
      delivery_location TEXT NOT NULL,
      contact_phone TEXT NOT NULL,
      payment_method TEXT NOT NULL,
      payment_status TEXT NOT NULL,
      promo_code TEXT,
      subtotal INTEGER NOT NULL,
      delivery_fee INTEGER NOT NULL,
      discount_amount INTEGER NOT NULL DEFAULT 0,
      total_amount INTEGER NOT NULL,
      status TEXT NOT NULL,
      status_history_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reward_transactions (
      id TEXT PRIMARY KEY,
      transaction_id TEXT NOT NULL UNIQUE,
      customer_id TEXT NOT NULL,
      order_id TEXT,
      referred_user_id TEXT,
      points INTEGER NOT NULL,
      transaction_type TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      reviewed_at TEXT,
      reviewed_by TEXT,
      rejection_reason TEXT,
      notes TEXT,
      FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_order_reward
      ON reward_transactions(order_id)
      WHERE transaction_type = 'ORDER_EARN' AND order_id IS NOT NULL;

    CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_referral_reward
      ON reward_transactions(referred_user_id)
      WHERE transaction_type = 'REFERRAL_EARN' AND referred_user_id IS NOT NULL;

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      link_tab TEXT,
      link_ref_id TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS saved_locations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      label TEXT NOT NULL,
      campus_zone TEXT NOT NULL,
      details TEXT NOT NULL,
      is_default INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS favourites (
      user_id TEXT NOT NULL,
      meal_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, meal_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (meal_id) REFERENCES meals(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS promo_codes (
      code TEXT PRIMARY KEY,
      discount_type TEXT NOT NULL,
      discount_value INTEGER NOT NULL,
      min_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      description TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS promotions (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      badge_text TEXT NOT NULL,
      promo_code TEXT,
      cta_label TEXT NOT NULL,
      image_url TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS support_tickets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      order_number TEXT,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'OPEN',
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      details_json TEXT NOT NULL,
      suspicious_flag INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS meal_plans (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      day_of_week INTEGER NOT NULL,
      slot_type TEXT NOT NULL,
      meal_id TEXT NOT NULL,
      size_label TEXT NOT NULL DEFAULT 'Regular',
      quantity INTEGER NOT NULL DEFAULT 1,
      preferred_time TEXT NOT NULL DEFAULT '12:30',
      delivery_zone TEXT NOT NULL DEFAULT 'Hollywood',
      block TEXT NOT NULL DEFAULT '',
      room TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, day_of_week, slot_type),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (meal_id) REFERENCES meals(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS group_orders (
      id TEXT PRIMARY KEY,
      share_code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      host_user_id TEXT NOT NULL,
      host_name TEXT NOT NULL,
      delivery_zone TEXT NOT NULL DEFAULT 'Hollywood',
      block TEXT NOT NULL DEFAULT '',
      room TEXT NOT NULL DEFAULT '',
      split_mode TEXT NOT NULL DEFAULT 'ITEMIZED',
      status TEXT NOT NULL DEFAULT 'OPEN',
      placed_order_id TEXT,
      placed_order_number TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (host_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS group_order_items (
      id TEXT PRIMARY KEY,
      group_order_id TEXT NOT NULL,
      participant_key TEXT NOT NULL,
      participant_name TEXT NOT NULL,
      participant_color TEXT NOT NULL DEFAULT '#F59E0B',
      meal_id TEXT NOT NULL,
      size_label TEXT NOT NULL DEFAULT 'Regular',
      addon_ids_json TEXT NOT NULL DEFAULT '[]',
      quantity INTEGER NOT NULL DEFAULT 1,
      unit_price INTEGER NOT NULL,
      line_total INTEGER NOT NULL,
      has_paid_split INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (group_order_id) REFERENCES group_orders(id) ON DELETE CASCADE,
      FOREIGN KEY (meal_id) REFERENCES meals(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_group_orders_share_code ON group_orders(share_code);
    CREATE INDEX IF NOT EXISTS idx_group_order_items_group ON group_order_items(group_order_id);

    -- ============================================================
    -- RIDER & RUNNER MANAGEMENT SYSTEM TABLES
    -- ============================================================

    CREATE TABLE IF NOT EXISTS rider_applications (
      id TEXT PRIMARY KEY,
      reference_code TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'DRAFT',
      application_step INTEGER NOT NULL DEFAULT 1,
      -- Step 1: Personal Info
      full_legal_name TEXT NOT NULL DEFAULT '',
      preferred_name TEXT NOT NULL DEFAULT '',
      date_of_birth TEXT NOT NULL DEFAULT '',
      is_under_18 INTEGER NOT NULL DEFAULT 0,
      phone TEXT NOT NULL DEFAULT '',
      whatsapp_number TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      gender TEXT NOT NULL DEFAULT '',
      profile_photo_url TEXT NOT NULL DEFAULT '',
      nationality TEXT NOT NULL DEFAULT '',
      id_document_type TEXT NOT NULL DEFAULT 'NATIONAL_ID',
      id_number_encrypted TEXT NOT NULL DEFAULT '',
      id_number_last4 TEXT NOT NULL DEFAULT '',
      -- Step 2: Education & Campus
      student_status TEXT NOT NULL DEFAULT 'University',
      institution_name TEXT NOT NULL DEFAULT '',
      campus_branch TEXT NOT NULL DEFAULT '',
      course_programme TEXT NOT NULL DEFAULT '',
      year_of_study TEXT NOT NULL DEFAULT '',
      expected_grad_year TEXT NOT NULL DEFAULT '',
      employment_status TEXT NOT NULL DEFAULT 'Not employed',
      current_availability_summary TEXT NOT NULL DEFAULT '',
      -- Step 3: Residential & Delivery Location
      county TEXT NOT NULL DEFAULT 'Nakuru',
      town_locality TEXT NOT NULL DEFAULT 'Njoro',
      preferred_zone TEXT NOT NULL DEFAULT 'Hollywood',
      nearest_landmark TEXT NOT NULL DEFAULT '',
      operating_areas_json TEXT NOT NULL DEFAULT '[]',
      map_pin_lat REAL,
      map_pin_lng REAL,
      map_pin_label TEXT NOT NULL DEFAULT '',
      -- Step 4: Delivery Capabilities
      transport_modes_json TEXT NOT NULL DEFAULT '["Walking"]',
      owns_transport INTEGER NOT NULL DEFAULT 0,
      has_transport_access INTEGER NOT NULL DEFAULT 1,
      has_driving_licence INTEGER NOT NULL DEFAULT 0,
      previous_experience TEXT NOT NULL DEFAULT '',
      prior_platforms TEXT NOT NULL DEFAULT '',
      languages_json TEXT NOT NULL DEFAULT '["English","Kiswahili"]',
      -- Step 5: Availability Details
      hours_per_day INTEGER NOT NULL DEFAULT 4,
      unavailable_days_json TEXT NOT NULL DEFAULT '[]',
      weekend_available INTEGER NOT NULL DEFAULT 1,
      holiday_available INTEGER NOT NULL DEFAULT 1,
      flexible_acknowledged INTEGER NOT NULL DEFAULT 1,
      -- Step 6: Experience & Personality
      q_why_bellistrips TEXT NOT NULL DEFAULT '',
      q_balance_schedule TEXT NOT NULL DEFAULT '',
      q_customer_unavailable TEXT NOT NULL DEFAULT '',
      q_delayed_order TEXT NOT NULL DEFAULT '',
      q_missing_item TEXT NOT NULL DEFAULT '',
      q_unhappy_customer TEXT NOT NULL DEFAULT '',
      q_good_service TEXT NOT NULL DEFAULT '',
      optional_intro TEXT NOT NULL DEFAULT '',
      -- Step 7: Declarations
      decl_accurate INTEGER NOT NULL DEFAULT 0,
      decl_policies INTEGER NOT NULL DEFAULT 0,
      decl_conduct INTEGER NOT NULL DEFAULT 0,
      decl_app_comms INTEGER NOT NULL DEFAULT 0,
      decl_privacy INTEGER NOT NULL DEFAULT 0,
      decl_verification INTEGER NOT NULL DEFAULT 0,
      decl_marketing_opt_in INTEGER NOT NULL DEFAULT 0,
      -- Review & Audit Metadata
      reviewer_id TEXT,
      review_notes TEXT NOT NULL DEFAULT '',
      requested_info_details TEXT NOT NULL DEFAULT '',
      interview_instructions TEXT NOT NULL DEFAULT '',
      interview_scheduled_at TEXT,
      rejection_category TEXT NOT NULL DEFAULT '',
      rejection_reason TEXT NOT NULL DEFAULT '',
      applicant_resubmission_note TEXT NOT NULL DEFAULT '',
      history_json TEXT NOT NULL DEFAULT '[]',
      submitted_at TEXT,
      decision_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_rider_apps_user ON rider_applications(user_id);
    CREATE INDEX IF NOT EXISTS idx_rider_apps_status ON rider_applications(status);

    CREATE TABLE IF NOT EXISTS rider_profiles (
      id TEXT PRIMARY KEY,
      rider_code TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL UNIQUE,
      application_id TEXT NOT NULL UNIQUE,
      preferred_name TEXT NOT NULL,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      whatsapp_number TEXT NOT NULL DEFAULT '',
      profile_photo_url TEXT NOT NULL DEFAULT '',
      campus_zone TEXT NOT NULL DEFAULT 'Hollywood',
      transport_mode TEXT NOT NULL DEFAULT 'Walking',
      account_status TEXT NOT NULL DEFAULT 'ACTIVE',
      verification_status TEXT NOT NULL DEFAULT 'VERIFIED',
      is_online INTEGER NOT NULL DEFAULT 0,
      availability_mode TEXT NOT NULL DEFAULT 'OFFLINE',
      rating_avg REAL NOT NULL DEFAULT 5.0,
      rating_count INTEGER NOT NULL DEFAULT 0,
      completed_deliveries INTEGER NOT NULL DEFAULT 0,
      accepted_assignments INTEGER NOT NULL DEFAULT 0,
      declined_assignments INTEGER NOT NULL DEFAULT 0,
      on_time_deliveries INTEGER NOT NULL DEFAULT 0,
      total_timed_deliveries INTEGER NOT NULL DEFAULT 0,
      warnings_count INTEGER NOT NULL DEFAULT 0,
      suspension_reason TEXT NOT NULL DEFAULT '',
      suspended_until TEXT,
      approved_by TEXT NOT NULL,
      approved_at TEXT NOT NULL,
      last_online_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (application_id) REFERENCES rider_applications(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS rider_availability (
      id TEXT PRIMARY KEY,
      application_id TEXT NOT NULL,
      rider_id TEXT,
      day_of_week TEXT NOT NULL,
      morning INTEGER NOT NULL DEFAULT 0,
      afternoon INTEGER NOT NULL DEFAULT 0,
      evening INTEGER NOT NULL DEFAULT 0,
      flexible INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      UNIQUE(application_id, day_of_week),
      FOREIGN KEY (application_id) REFERENCES rider_applications(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS rider_documents (
      id TEXT PRIMARY KEY,
      application_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      doc_type TEXT NOT NULL,
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      storage_path TEXT NOT NULL,
      verification_status TEXT NOT NULL DEFAULT 'PENDING',
      expires_at TEXT,
      uploaded_at TEXT NOT NULL,
      FOREIGN KEY (application_id) REFERENCES rider_applications(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_rider_docs_app ON rider_documents(application_id);

    CREATE TABLE IF NOT EXISTS rider_deliveries (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL UNIQUE,
      order_number TEXT NOT NULL,
      rider_id TEXT NOT NULL,
      rider_user_id TEXT NOT NULL,
      assigned_by TEXT NOT NULL,
      assignment_status TEXT NOT NULL DEFAULT 'OFFERED',
      pickup_location TEXT NOT NULL,
      delivery_destination TEXT NOT NULL,
      distance_km REAL,
      customer_delivery_fee INTEGER NOT NULL,
      rider_earning_amount INTEGER NOT NULL,
      offer_expires_at TEXT NOT NULL,
      offered_at TEXT NOT NULL,
      responded_at TEXT,
      decline_reason TEXT NOT NULL DEFAULT '',
      arrived_pickup_at TEXT,
      picked_up_at TEXT,
      on_the_way_at TEXT,
      delivered_at TEXT,
      delivery_otp_hash TEXT NOT NULL,
      proof_note TEXT NOT NULL DEFAULT '',
      timeline_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
      FOREIGN KEY (rider_id) REFERENCES rider_profiles(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_rider_deliv_rider ON rider_deliveries(rider_id);
    CREATE INDEX IF NOT EXISTS idx_rider_deliv_status ON rider_deliveries(assignment_status);

    CREATE TABLE IF NOT EXISTS rider_earnings (
      rider_id TEXT PRIMARY KEY,
      pending_ksh INTEGER NOT NULL DEFAULT 0,
      approved_ksh INTEGER NOT NULL DEFAULT 0,
      paid_ksh INTEGER NOT NULL DEFAULT 0,
      lifetime_ksh INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (rider_id) REFERENCES rider_profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS rider_earnings_transactions (
      id TEXT PRIMARY KEY,
      reference_code TEXT NOT NULL UNIQUE,
      rider_id TEXT NOT NULL,
      delivery_id TEXT,
      order_id TEXT,
      transaction_type TEXT NOT NULL,
      amount_ksh INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      payment_method TEXT NOT NULL DEFAULT 'MPESA',
      payment_reference TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      approved_by TEXT,
      approved_at TEXT,
      paid_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (rider_id) REFERENCES rider_profiles(id) ON DELETE CASCADE
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_rider_delivery_earning
      ON rider_earnings_transactions(delivery_id)
      WHERE transaction_type = 'DELIVERY_EARN' AND delivery_id IS NOT NULL;

    CREATE TABLE IF NOT EXISTS rider_reviews (
      id TEXT PRIMARY KEY,
      rider_id TEXT NOT NULL,
      delivery_id TEXT NOT NULL UNIQUE,
      order_id TEXT NOT NULL,
      customer_id TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      punctuality_rating INTEGER NOT NULL CHECK (punctuality_rating BETWEEN 1 AND 5),
      comment TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (rider_id) REFERENCES rider_profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS rider_incidents (
      id TEXT PRIMARY KEY,
      rider_id TEXT NOT NULL,
      delivery_id TEXT,
      reported_by TEXT NOT NULL,
      category TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'MEDIUM',
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      documented_reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'OPEN',
      rider_appeal_text TEXT NOT NULL DEFAULT '',
      appealed_at TEXT,
      resolution_notes TEXT NOT NULL DEFAULT '',
      resolved_by TEXT,
      resolved_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (rider_id) REFERENCES rider_profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS rider_notifications (
      id TEXT PRIMARY KEY,
      recipient_user_id TEXT,
      recipient_role TEXT NOT NULL,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      channel TEXT NOT NULL DEFAULT 'IN_APP',
      delivery_status TEXT NOT NULL DEFAULT 'SENT',
      link_tab TEXT,
      link_ref_id TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_rider_notif_user ON rider_notifications(recipient_user_id);

    CREATE TABLE IF NOT EXISTS rider_admin_notes (
      id TEXT PRIMARY KEY,
      application_id TEXT,
      rider_id TEXT,
      author_id TEXT NOT NULL,
      author_name TEXT NOT NULL,
      note TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rider_audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      details_json TEXT NOT NULL,
      suspicious_flag INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      endpoint TEXT NOT NULL UNIQUE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      user_agent TEXT NOT NULL DEFAULT '',
      last_status TEXT NOT NULL DEFAULT 'ACTIVE',
      last_sent_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS server_secrets (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notification_reads (
      user_id TEXT NOT NULL,
      notification_id TEXT NOT NULL,
      read_at TEXT NOT NULL,
      PRIMARY KEY (user_id, notification_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (notification_id) REFERENCES notifications(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_push_subs_user ON push_subscriptions(user_id);
    CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
    CREATE INDEX IF NOT EXISTS idx_orders_user_created ON orders(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_orders_status_created ON orders(status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON notifications(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_reward_tx_customer ON reward_transactions(customer_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_reviews_kitchen_created ON reviews(kitchen_id, created_at DESC);
  `);

  initSecuritySecrets(db, isMemory);
  ensureOrderRiderColumns(db);
  seedAndMigrateCatalog(db);
  seedRiderSettingsDefaults(db);
  enforceSingleAdminAndPurgeDemos(db);
  return db;
}

function ensureOrderRiderColumns(db: DatabaseSync): void {
  const userCols = db.prepare(`PRAGMA table_info(users)`).all() as Array<{ name: string }>;
  const existingUsers = new Set(userCols.map((c) => c.name));
  if (!existingUsers.has('account_type')) {
    db.exec(`ALTER TABLE users ADD COLUMN account_type TEXT NOT NULL DEFAULT 'client';`);
  }

  const cols = db.prepare(`PRAGMA table_info(orders)`).all() as Array<{ name: string }>;
  const existing = new Set(cols.map((c) => c.name));
  if (!existing.has('assigned_rider_id')) {
    db.exec(`ALTER TABLE orders ADD COLUMN assigned_rider_id TEXT;`);
  }
  if (!existing.has('delivery_otp_plain')) {
    db.exec(`ALTER TABLE orders ADD COLUMN delivery_otp_plain TEXT;`);
  }
  if (!existing.has('delivery_otp_hash')) {
    db.exec(`ALTER TABLE orders ADD COLUMN delivery_otp_hash TEXT;`);
  }
}

function seedRiderSettingsDefaults(db: DatabaseSync): void {
  const now = new Date().toISOString();
  const ins = db.prepare(`INSERT OR IGNORE INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)`);
  ins.run('rider_recruitment_open', 'true', now);
  ins.run('rider_review_timeline', '24–48 hours', now);
  ins.run('rider_base_pay_inside_campus', '30', now);
  ins.run('rider_base_pay_njokerio_ahero', '40', now);
  ins.run('rider_base_pay_tatton', '50', now);
  ins.run('rider_off_campus_share_percent', '75', now);
  ins.run('rider_offer_timeout_seconds', '180', now);
  ins.run('rider_min_age', '18', now);
  ins.run(
    'rider_required_docs_note',
    'Profile photo required; National ID / Passport (18+); valid Driving Licence for motorcycle riders; optional Student ID for campus zone priority.',
    now
  );
  ins.run(
    'rider_eligibility_note',
    'Open to Egerton university, college, TVET students and responsible Njoro community youth aged 18+. Walking, bicycle, and licensed motorcycle deliveries supported.',
    now
  );
  ins.run('rider_notifications_whatsapp_enabled', 'false', now);
  ins.run('rider_notifications_fcm_enabled', 'false', now);
  ins.run('rider_notifications_web_push_enabled', 'true', now);
}

function seedAndMigrateCatalog(db: DatabaseSync): void {
  const now = new Date().toISOString();

  const versionRow = db
    .prepare(`SELECT value FROM app_settings WHERE key = 'catalog_version'`)
    .get() as { value: string } | undefined;

  if (versionRow?.value === CURRENT_CATALOG_VERSION) {
    return;
  }

  db.exec('BEGIN IMMEDIATE;');
  try {
    // Erase any previous sample hotels, meals, promotions, promo codes, reviews, and orphan favourites
    db.exec(`
      DELETE FROM favourites;
      DELETE FROM reviews;
      DELETE FROM meals;
      DELETE FROM kitchens;
      DELETE FROM promotions;
      DELETE FROM promo_codes;
    `);

    const insertKitchen = db.prepare(`
      INSERT INTO kitchens (
        id, name, slug, campus_area, location_detail, cover_image,
        opening_hours, is_open, est_delivery_min, est_delivery_max,
        delivery_fee, rating, review_count, description, categories_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const k of EGERTON_KITCHENS) {
      insertKitchen.run(
        k.id,
        k.name,
        k.slug,
        k.campus_area,
        k.location_detail,
        k.cover_image,
        k.opening_hours,
        k.is_open,
        k.est_delivery_min,
        k.est_delivery_max,
        k.delivery_fee,
        k.rating,
        k.review_count,
        k.description,
        JSON.stringify(k.categories)
      );
    }

    const insertMeal = db.prepare(`
      INSERT INTO meals (
        id, kitchen_id, name, category, description, base_price, image_url,
        is_available, is_featured, is_popular, is_bestseller, is_student_deal, deal_price,
        prep_time_label, rating, review_count, sizes_json, addons_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const m of EGERTON_MEALS) {
      insertMeal.run(
        m.id,
        m.kitchen_id,
        m.name,
        m.category,
        m.description,
        m.base_price,
        m.image_url,
        m.is_available ?? 1,
        m.is_featured ?? 0,
        m.is_popular ?? 0,
        m.is_bestseller ?? 0,
        0,
        null,
        m.prep_time_label,
        m.rating,
        m.review_count,
        JSON.stringify(m.sizes),
        JSON.stringify(m.addons)
      );
    }

    // Promo codes calibrated for real Egerton hotel prices (KSh 10 - KSh 600)
    const insertPromoCode = db.prepare(`
      INSERT INTO promo_codes (code, discount_type, discount_value, min_order, is_active, description)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    insertPromoCode.run('CAMPUS15', 'percent', 15, 150, 1, '15% off Egerton orders over KSh 150');
    insertPromoCode.run('BELLIS30', 'fixed', 30, 200, 1, 'KSh 30 instant off orders over KSh 200');

    const insertPromotion = db.prepare(`
      INSERT INTO promotions (id, title, subtitle, badge_text, promo_code, cta_label, image_url, is_active, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertPromotion.run(
      'promo_1',
      'Njokerio & Ahero Hot Drop',
      'Order from all 12 Egerton partner hotels — KSh 50 to hostels (Tatton KSh 65)',
      '15% OFF · CAMPUS15',
      'CAMPUS15',
      'Order Now',
      '/images/food/beef_pilau.jpg',
      1,
      now
    );
    insertPromotion.run(
      'promo_2',
      'Inside Campus Errands — KSh 40',
      'Send parcels, notes, or hostel drops anywhere inside Egerton for KSh 40 flat',
      'KSH 40 INSIDE CAMPUS',
      null,
      'Book Errand',
      '/images/food/hero_egerton_feast.jpg',
      1,
      now
    );

    // Seed verified culinary reviews cleanly without creating any demo user account
    db.prepare(`
      INSERT INTO reviews (id, meal_id, kitchen_id, user_id, user_name, rating, comment, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'rev_1',
      'k_spot_pilau',
      'k_spot',
      'usr_verified_diner_1',
      'Samuel K.',
      5,
      'Delivered piping hot from Njokerio straight to Hollywood Block B in 20 mins.',
      now
    );

    db.prepare(`
      INSERT INTO reviews (id, meal_id, kitchen_id, user_id, user_name, rating, comment, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'rev_2',
      'k_kingangi_rice_kuku',
      'k_kingangi',
      'usr_verified_diner_2',
      'Mercy W.',
      5,
      'Large Rice Kuku portion is generous and arrives fresh right to the hostel block.',
      now
    );

    db.prepare(`DELETE FROM notifications WHERE id IN ('notif_welcome_amina', 'notif_broadcast_1')`).run();
    db.prepare(`
      INSERT INTO notifications (id, user_id, category, title, message, link_tab, link_ref_id, is_read, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'notif_broadcast_1',
      null,
      'PROMOTIONS',
      'All 12 Egerton Hotels Now Live!',
      'Inside-campus errands KSh 40 flat · Njokerio & Ahero hostel deliveries KSh 50 (Tatton KSh 65). Use CAMPUS15 for 15% off.',
      'food',
      null,
      0,
      now
    );

    // Seed / update settings cleanly
    const upsertSetting = db.prepare(`INSERT OR IGNORE INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)`);
    upsertSetting.run('support_phone', '0748 088 655', now);
    upsertSetting.run('order_reward_points', '5', now);
    upsertSetting.run('referral_reward_points', '15', now);
    upsertSetting.run('currency', 'KSh', now);
    upsertSetting.run('off_campus_per_km_rate', String(DEFAULT_OFF_CAMPUS_PER_KM_RATE), now);

    db.prepare(`INSERT OR REPLACE INTO app_settings (key, value, updated_at) VALUES ('catalog_version', ?, ?)`).run(
      CURRENT_CATALOG_VERSION,
      now
    );

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

function enforceSingleAdminAndPurgeDemos(db: DatabaseSync): void {
  db.exec('BEGIN IMMEDIATE;');
  try {
    // Purge legacy demo & hardcoded admin accounts cleanly while preserving simonkaranjac@gmail.com
    db.prepare(`
      DELETE FROM notifications
      WHERE user_id IN (
        SELECT id FROM users
        WHERE LOWER(email) != ?
          AND (
            id IN ('usr_amina_01', 'usr_super_admin')
            OR LOWER(email) IN ('amina@students.ac.ke', 'admin@bellistrips.co.ke')
          )
      )
         OR id = 'notif_welcome_amina'
    `).run(PRIMARY_ADMIN_EMAIL);

    db.prepare(`
      DELETE FROM users
      WHERE LOWER(email) != ?
        AND (
          id IN ('usr_amina_01', 'usr_super_admin')
          OR LOWER(email) IN ('amina@students.ac.ke', 'admin@bellistrips.co.ke')
        )
    `).run(PRIMARY_ADMIN_EMAIL);

    // Ensure no other user holds admin/staff privileges (preserving operational 'rider' role)
    db.prepare(`
      UPDATE users
      SET role = 'customer'
      WHERE LOWER(email) != ? AND role NOT IN ('customer', 'rider')
    `).run(PRIMARY_ADMIN_EMAIL);

    // Ensure primary admin account holds super_admin if registered
    db.prepare(`
      UPDATE users
      SET role = 'super_admin'
      WHERE LOWER(email) = ? AND role != 'super_admin'
    `).run(PRIMARY_ADMIN_EMAIL);

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}
