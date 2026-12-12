import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { createDatabase } from './server/db.ts';
import {
  attachRealtimeWebSocket,
  emitRealtimeEvent,
  getRealtimeStats,
} from './server/realtime.ts';
import {
  authorizeAdminAccess,
  checkAuthLockout,
  checkRateLimit,
  clearFailedAuthAttempts,
  generateId,
  generateReferralCode,
  generateSessionToken,
  getActiveLockoutCount,
  hashPassword,
  hashSessionToken,
  isAuthorizedAdminEmail,
  isStaffRole,
  normalizeKenyanPhone,
  parseCookies,
  recordFailedAuthAttempt,
  resolveNormalizedUserRole,
  sanitizeText,
  validateEmail,
  validatePasswordStrength,
  verifyDummyPassword,
  verifyPassword,
} from './server/security.ts';
import { getAdminAnalytics } from './server/services/analytics.ts';
import {
  addGroupOrderItem,
  checkoutGroupOrder,
  createGroupOrder,
  getGroupOrderDetail,
  listUserGroupOrders,
  setGroupParticipantPaidStatus,
  updateGroupOrderItemQuantity,
  updateGroupOrderSettings,
} from './server/services/groupOrders.ts';
import {
  advanceOrderStatus,
  calculateDeliveryFeeServerSide,
  calculateFoodOrderServerSide,
  createErrandOrPickupOrder,
  createFoodOrder,
  getOffCampusPerKmRate,
} from './server/services/orders.ts';
import {
  REWARD_REDEEM_TIERS,
  ServiceError,
  applyReferralCode,
  createNotification,
  getCustomerWallet,
  redeemPointsForVoucher,
  rejectBalanceTampering,
  reverseRewardTransaction,
  reviewRewardTransaction,
  writeAuditLog,
} from './server/services/rewards.ts';
import {
  adminAssignOrderToRider,
  adminGetApplicationIdentity,
  adminManageRiderStatus,
  adminResolveRiderIncident,
  adminReviewRiderApplication,
  adminReviewRiderEarning,
  adminVerifyRiderDocument,
  getAdminRiderOverviewData,
  getMyRiderApplication,
  getRiderDashboardData,
  getRiderProfileByUserId,
  getRiderSettings,
  getTopRidersLeaderboard,
  markRiderNotificationsRead,
  readRiderDocumentFile,
  resubmitApplicantInfo,
  riderAdvanceDeliveryStage,
  riderAppealIncident,
  riderRespondToDeliveryOffer,
  saveRiderApplicationDraft,
  saveRiderDocument,
  setRiderOnlineStatus,
  submitCustomerRiderReview,
  submitRiderApplication,
  updateRiderAvailabilitySettings,
  withdrawRiderApplication,
} from './server/services/riders.ts';
import {
  getPushStatsForUser,
  registerPushSubscription,
  removePushSubscription,
  sendWebPushToUser,
} from './server/services/webPush.ts';
import {
  ALLOWED_SETTING_KEYS,
  CAMPUS_ZONES,
  EGERTON_HOSTELS,
  FEE_INSIDE_CAMPUS,
  FEE_NJOKERIO_AHERO_STANDARD,
  FEE_NJOKERIO_AHERO_TATTON,
  INSIDE_CAMPUS_ZONE,
  ORIGIN_ZONES,
  OUTSIDE_CAMPUS_ZONE,
  ROLE_PERMISSIONS,
} from './server/types.ts';
import type { AdminPermission, AuthUser, OrderStatus, UserRole } from './server/types.ts';

interface AuthedRequest extends Request {
  user?: AuthUser;
  sessionTokenHash?: string;
}

function resolvePort(): number {
  const portFlagIdx = process.argv.indexOf('--port');
  if (portFlagIdx !== -1 && process.argv[portFlagIdx + 1]) {
    const parsed = Number(process.argv[portFlagIdx + 1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  if (process.env.BELLIS_PORT) return Number(process.env.BELLIS_PORT);
  if (process.env.DEFAULT_APP_PORT) return Number(process.env.DEFAULT_APP_PORT);
  if (!process.env.NGINX_PORT && process.env.PORT) return Number(process.env.PORT);
  return 3000;
}

function resolveHost(): string {
  const hostFlagIdx = process.argv.indexOf('--host');
  if (hostFlagIdx !== -1 && process.argv[hostFlagIdx + 1]) {
    return process.argv[hostFlagIdx + 1];
  }
  return '0.0.0.0';
}

const PORT = resolvePort();
const HOST = resolveHost();
const db = createDatabase();

function mapUserRow(row: Record<string, unknown>): AuthUser {
  return {
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    phone: String(row.phone),
    campus_location: String(row.campus_location),
    role: row.role as UserRole,
    account_type: row.account_type === 'rider' ? 'rider' : 'client',
    referral_code: String(row.referral_code),
    referred_by_user_id: row.referred_by_user_id ? String(row.referred_by_user_id) : null,
    avatar_color: String(row.avatar_color ?? '#F59E0B'),
    created_at: String(row.created_at),
  };
}

const SESSION_COOKIE_NAME = 'bellis_session';

function getSessionTtlMs(role: UserRole, email?: string): number {
  return isStaffRole(role, email) ? 12 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
}

function isSecureRequest(req: Request): boolean {
  const protoHeader = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return req.secure || protoHeader === 'https';
}

function setSessionCookie(req: Request, res: Response, token: string, role: UserRole, email?: string): void {
  const maxAgeSec = Math.floor(getSessionTtlMs(role, email) / 1000);
  const secure = isSecureRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const secure = isSecureRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function isTrustedCookieMutationOrigin(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (req.headers['x-requested-with'] === 'BellisTrips-App') return true;

  const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();
  const origin = req.headers.origin;
  if (origin && hostHeader) {
    try {
      return new URL(origin).host === hostHeader;
    } catch {
      return false;
    }
  }
  return false;
}

function createUserSession(userId: string, role: UserRole = 'customer', email?: string): string {
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  if (!tokenHash) throw new Error('Failed to generate session');
  const now = new Date();
  const ttlMs = getSessionTtlMs(role, email);
  const expiresAt = new Date(now.getTime() + ttlMs).toISOString();
  db.prepare(`
    INSERT INTO sessions (token_hash, user_id, expires_at, created_at)
    VALUES (?, ?, ?, ?)
  `).run(tokenHash, userId, expiresAt, now.toISOString());
  return token;
}

function extractBearerUser(req: AuthedRequest): AuthUser | null {
  const header = req.headers.authorization;
  let token = '';
  let viaCookie = false;

  if (header && header.startsWith('Bearer ')) {
    token = header.slice('Bearer '.length).trim();
  } else {
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[SESSION_COOKIE_NAME]) {
      token = cookies[SESSION_COOKIE_NAME].trim();
      viaCookie = true;
    }
  }

  if (!token) return null;
  if (viaCookie && !isTrustedCookieMutationOrigin(req)) {
    return null;
  }

  const tokenHash = hashSessionToken(token);
  if (!tokenHash) return null;

  const session = db.prepare(`
    SELECT s.token_hash, s.expires_at, u.*
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?
  `).get(tokenHash) as (Record<string, unknown> & { expires_at: string }) | undefined;

  if (!session) return null;
  if (new Date(session.expires_at).getTime() < Date.now()) {
    db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(tokenHash);
    return null;
  }
  req.sessionTokenHash = tokenHash;
  let mapped = mapUserRow(session);
  const normalizedRole = resolveNormalizedUserRole(mapped.email, mapped.role);
  if (mapped.role !== normalizedRole) {
    db.prepare(`UPDATE users SET role = ? WHERE id = ?`).run(normalizedRole, mapped.id);
    mapped = { ...mapped, role: normalizedRole };
  }
  return mapped;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const user = extractBearerUser(req);
  if (!user) {
    res.status(401).json({ error: 'Please sign in to continue.' });
    return;
  }
  req.user = user;
  next();
}

function requirePerm(permission: AdminPermission) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const user = extractBearerUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!authorizeAdminAccess(user, permission)) {
      res.status(403).json({ error: 'Admin access is restricted to the authorized administrator account.' });
      return;
    }
    req.user = user;
    next();
  };
}

function requireRiderRecord(req: AuthedRequest, res: Response, next: NextFunction): void {
  const user = extractBearerUser(req);
  if (!user) {
    res.status(401).json({ error: 'Please sign in to access your Rider Dashboard.' });
    return;
  }
  const profile = getRiderProfileByUserId(db, user.id);
  if (!profile || (user.role !== 'rider' && !isAuthorizedAdminEmail(user.email))) {
    res.status(403).json({ error: 'Rider Dashboard access is unlocked after your rider application is approved.' });
    return;
  }
  req.user = user;
  next();
}

function handleError(res: Response, err: unknown): void {
  if (err instanceof ServiceError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }
  console.error('[BellisTrips API Error]', err);
  res.status(500).json({ error: 'Something went wrong on our side. Please try again shortly.' });
}

function safeParseJson<T>(raw: unknown, fallback: T): T {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    return fallback;
  }
}

function formatCatalog() {
  const kitchens = db.prepare(`SELECT * FROM kitchens ORDER BY rating DESC`).all() as Array<
    Record<string, unknown>
  >;
  const meals = db.prepare(`SELECT * FROM meals ORDER BY is_popular DESC, rating DESC`).all() as Array<
    Record<string, unknown>
  >;
  const promoCodes = db.prepare(`SELECT * FROM promo_codes WHERE is_active = 1`).all();
  const promotions = db
    .prepare(`SELECT * FROM promotions WHERE is_active = 1 ORDER BY created_at DESC`)
    .all();
  const reviews = db
    .prepare(`SELECT * FROM reviews ORDER BY created_at DESC LIMIT 40`)
    .all();

  return {
    campusZones: CAMPUS_ZONES,
    egertonHostels: EGERTON_HOSTELS,
    originZones: ORIGIN_ZONES,
    insideCampusZone: INSIDE_CAMPUS_ZONE,
    outsideCampusZone: OUTSIDE_CAMPUS_ZONE,
    pricingConfig: {
      insideCampusFee: FEE_INSIDE_CAMPUS,
      njokerioAheroStandardFee: FEE_NJOKERIO_AHERO_STANDARD,
      tattonFee: FEE_NJOKERIO_AHERO_TATTON,
      offCampusPerKmRate: getOffCampusPerKmRate(db),
    },
    verifiedPaymentChannels: {
      summary: 'EQUITY BANK Account: 290404 or Lipa na M-Pesa Paybill 247247, Account No: 290404',
      equityBank: { bank: 'EQUITY BANK', accountNumber: '290404' },
      mpesaPaybill: { paybill: '247247', accountNumber: '290404' },
    },
    kitchens: kitchens.map((k) => ({
      ...k,
      is_open: Boolean(k.is_open),
      categories: safeParseJson<string[]>(k.categories_json, []),
    })),
    meals: meals.map((m) => ({
      ...m,
      is_available: Boolean(m.is_available),
      is_featured: Boolean(m.is_featured),
      is_popular: Boolean(m.is_popular),
      is_bestseller: Boolean(m.is_bestseller),
      is_student_deal: Boolean(m.is_student_deal),
      sizes: safeParseJson(m.sizes_json, []),
      addons: safeParseJson(m.addons_json, []),
    })),
    promoCodes,
    promotions,
    reviews,
  };
}

function getClientIp(req: Request): string {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  return ip.replace(/^::ffff:/, '');
}

function enforceRateLimit(
  res: Response,
  bucketKey: string,
  maxRequests: number,
  windowMs: number,
  messagePrefix = 'Too many requests'
): void {
  const rl = checkRateLimit(bucketKey, maxRequests, windowMs);
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.retryAfterSec));
    throw new ServiceError(429, `${messagePrefix}. Please wait ${rl.retryAfterSec}s.`);
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    next();
  });
  app.use(express.json({ limit: '4mb' }));
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (!err) {
      next();
      return;
    }
    const status = typeof (err as { status?: number }).status === 'number' ? (err as { status: number }).status : 400;
    if (status === 413) {
      res.status(413).json({ error: 'Request payload is too large (max 4 MB).' });
      return;
    }
    if (err instanceof SyntaxError || req.path.startsWith('/api/')) {
      res.status(status >= 400 && status < 500 ? status : 400).json({
        error: 'Malformed request body. Please check your input and try again.',
      });
      return;
    }
    next(err);
  });

  app.get('/api/health', (_req, res) => {
    try {
      db.prepare('SELECT 1 AS ok').get();
      res.json({
        ok: true,
        db: 'connected',
        realtime: getRealtimeStats(),
        uptimeSec: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
      });
    } catch {
      res.status(503).json({
        ok: false,
        db: 'unavailable',
        timestamp: new Date().toISOString(),
      });
    }
  });

  // Public Catalog & Search
  app.get('/api/catalog', (_req, res) => {
    try {
      res.json(formatCatalog());
    } catch (err) {
      handleError(res, err);
    }
  });

  app.get('/api/search', (req, res) => {
    try {
      enforceRateLimit(res, `search:${getClientIp(req)}`, 60, 60_000, 'Too many search requests');
      const q = sanitizeText(req.query.q ?? '', 80).toLowerCase();
      if (!q) {
        res.json({ meals: [], kitchens: [], categories: [] });
        return;
      }
      const like = `%${q}%`;
      const meals = db
        .prepare(
          `SELECT * FROM meals WHERE LOWER(name) LIKE ? OR LOWER(category) LIKE ? OR LOWER(description) LIKE ? LIMIT 20`
        )
        .all(like, like, like) as Array<Record<string, unknown>>;
      const kitchens = db
        .prepare(
          `SELECT * FROM kitchens WHERE LOWER(name) LIKE ? OR LOWER(campus_area) LIKE ? OR LOWER(description) LIKE ? LIMIT 10`
        )
        .all(like, like, like) as Array<Record<string, unknown>>;

      res.json({
        meals: meals.map((m) => ({
          ...m,
          is_available: Boolean(m.is_available),
          is_featured: Boolean(m.is_featured),
          is_popular: Boolean(m.is_popular),
          is_bestseller: Boolean(m.is_bestseller),
          is_student_deal: Boolean(m.is_student_deal),
          sizes: safeParseJson(m.sizes_json, []),
          addons: safeParseJson(m.addons_json, []),
        })),
        kitchens: kitchens.map((k) => ({
          ...k,
          is_open: Boolean(k.is_open),
          categories: safeParseJson<string[]>(k.categories_json, []),
        })),
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  // Authentication
  app.post('/api/auth/register', (req, res) => {
    try {
      const rl = checkRateLimit(`register:${getClientIp(req)}`, 10, 60_000);
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSec));
        throw new ServiceError(429, `Too many signup attempts. Try again in ${rl.retryAfterSec}s.`);
      }
      const name = sanitizeText(req.body?.name, 80);
      const email = sanitizeText(req.body?.email, 120).toLowerCase();
      const rawPhone = sanitizeText(req.body?.phone, 24);
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const campusLocation = sanitizeText(req.body?.campusLocation, 100) || EGERTON_HOSTELS[0];
      const referralCodeInput = sanitizeText(req.body?.referralCode ?? '', 24).toUpperCase();
      const rawAccountType = sanitizeText(req.body?.accountType ?? 'client', 20).toLowerCase();
      const accountType = rawAccountType === 'rider' ? 'rider' : 'client';

      if (name.length < 2) throw new ServiceError(400, 'Please enter your full name.');
      if (!validateEmail(email)) throw new ServiceError(400, 'Please enter a valid email address.');
      const normalizedPhone = normalizeKenyanPhone(rawPhone);
      if (!normalizedPhone) {
        throw new ServiceError(400, 'Please enter a valid Kenyan phone number (e.g. 0712 345 678 or +254712345678).');
      }
      const pwCheck = validatePasswordStrength(password);
      if (!pwCheck.ok) {
        throw new ServiceError(400, pwCheck.reason || 'Please choose a stronger password.');
      }

      const id = generateId('usr');
      const now = new Date().toISOString();
      const ownCode = generateReferralCode(name);
      const assignedRole: UserRole = isAuthorizedAdminEmail(email) ? 'super_admin' : 'customer';
      const passwordHash = hashPassword(password);

      db.exec('BEGIN IMMEDIATE');
      try {
        const existing = db.prepare(`SELECT id FROM users WHERE email = ?`).get(email);
        if (existing) {
          throw new ServiceError(409, 'An account with this email already exists.');
        }

        let referredById: string | null = null;
        if (referralCodeInput) {
          const refRow = db.prepare(`SELECT id FROM users WHERE referral_code = ?`).get(referralCodeInput) as
            | { id: string }
            | undefined;
          if (!refRow) throw new ServiceError(400, 'Referral code not found.');
          referredById = refRow.id;
        }

        db.prepare(`
          INSERT INTO users (id, email, name, phone, campus_location, password_hash, role, account_type, referral_code, referred_by_user_id, avatar_color, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '#F59E0B', ?)
        `).run(
          id,
          email,
          name,
          normalizedPhone,
          campusLocation,
          passwordHash,
          assignedRole,
          accountType,
          ownCode,
          referredById,
          now
        );

        if (assignedRole === 'super_admin') {
          writeAuditLog(db, {
            actorId: id,
            actorRole: 'super_admin',
            action: 'PRIMARY_ADMIN_REGISTERED',
            targetType: 'user',
            targetId: id,
            details: { email, accountType },
          });
        }

        createNotification(db, {
          userId: id,
          category: accountType === 'rider' && assignedRole !== 'super_admin' ? 'RIDER' : 'ACCOUNT',
          title:
            assignedRole === 'super_admin'
              ? 'Welcome, BellisTrips Administrator!'
              : accountType === 'rider'
                ? 'Welcome! Complete Your BellisTrips Rider Application'
                : 'Welcome to BellisTrips!',
          message:
            assignedRole === 'super_admin'
              ? 'Your account has full Super Admin access to manage orders, hotels, menus, errands, riders, and verified rewards.'
              : accountType === 'rider'
                ? 'Your Rider applicant account is ready. Finish your 8-step application to unlock live deliveries and payouts.'
                : 'Order campus meals, book errands, and earn +5 verified points on every delivered order.',
          linkTab:
            assignedRole === 'super_admin' ? 'admin' : accountType === 'rider' ? 'riders' : 'home',
        });

        db.exec('COMMIT');
      } catch (txErr) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // Ignore rollback failure
        }
        const msg = txErr instanceof Error ? txErr.message : '';
        if (msg.includes('UNIQUE constraint failed')) {
          throw new ServiceError(409, 'An account with this email already exists.');
        }
        throw txErr;
      }

      const userRow = db.prepare(`SELECT * FROM users WHERE id = ?`).get(id) as Record<string, unknown>;
      const user = mapUserRow(userRow);
      const token = createUserSession(user.id, user.role, user.email);
      const wallet = getCustomerWallet(db, user.id);
      setSessionCookie(req, res, token, user.role, user.email);

      res.status(201).json({
        token,
        user,
        wallet,
        permissions: isAuthorizedAdminEmail(user.email) ? ROLE_PERMISSIONS[user.role] : [],
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/auth/login', (req, res) => {
    try {
      const clientIp = getClientIp(req);
      const rl = checkRateLimit(`login:${clientIp}`, 15, 60_000);
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSec));
        throw new ServiceError(429, `Too many login attempts. Please wait ${rl.retryAfterSec}s.`);
      }
      const email = sanitizeText(req.body?.email, 120).toLowerCase();
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!email || !password) {
        throw new ServiceError(400, 'Email and password are required.');
      }

      const ipLockoutKey = `login_ip:${clientIp}`;
      const acctLockoutKey = `login_acct:${email}`;
      const ipLock = checkAuthLockout(ipLockoutKey);
      const acctLock = checkAuthLockout(acctLockoutKey);
      if (ipLock.locked || acctLock.locked) {
        const waitSec = Math.max(ipLock.retryAfterSec, acctLock.retryAfterSec);
        res.setHeader('Retry-After', String(waitSec));
        throw new ServiceError(429, `Account temporarily locked due to failed sign-in attempts. Try again in ${waitSec}s.`);
      }

      const userRow = db.prepare(`SELECT * FROM users WHERE email = ?`).get(email) as
        | (Record<string, unknown> & { password_hash: string })
        | undefined;

      let passwordValid = false;
      if (userRow) {
        passwordValid = verifyPassword(password, userRow.password_hash);
      } else {
        // Constant-time timing guard prevents email enumeration via response latency
        verifyDummyPassword(password);
      }

      if (!userRow || !passwordValid) {
        const acctFail = recordFailedAuthAttempt(acctLockoutKey);
        const ipFail = recordFailedAuthAttempt(ipLockoutKey);
        if (acctFail.justLocked || ipFail.justLocked) {
          const lockedUntil = Math.max(acctFail.lockedUntil, ipFail.lockedUntil);
          const waitSec = Math.max(1, Math.ceil((lockedUntil - Date.now()) / 1000));
          writeAuditLog(db, {
            actorId: userRow ? String(userRow.id) : email,
            actorRole: userRow ? String(userRow.role) : 'anonymous',
            action: 'AUTH_LOCKOUT',
            targetType: 'auth',
            targetId: email,
            details: { email, ip: clientIp, failures: Math.max(acctFail.failures, ipFail.failures) },
            suspicious: true,
          });
          res.setHeader('Retry-After', String(waitSec));
          throw new ServiceError(429, `Too many failed sign-in attempts. Please wait ${waitSec}s.`);
        }
        throw new ServiceError(401, 'Invalid email or password.');
      }

      clearFailedAuthAttempts(acctLockoutKey);
      clearFailedAuthAttempts(ipLockoutKey);
      let user = mapUserRow(userRow);

      // Enforce exclusive Admin assignment strictly for simonkaranjac@gmail.com (preserving operational 'rider' role)
      if (isAuthorizedAdminEmail(user.email) && user.role !== 'super_admin') {
        db.prepare(`UPDATE users SET role = 'super_admin' WHERE id = ?`).run(user.id);
        user = { ...user, role: 'super_admin' };
      } else if (!isAuthorizedAdminEmail(user.email) && user.role !== 'customer' && user.role !== 'rider') {
        db.prepare(`UPDATE users SET role = 'customer' WHERE id = ?`).run(user.id);
        user = { ...user, role: 'customer' };
      }

      const token = createUserSession(user.id, user.role, user.email);
      const wallet = getCustomerWallet(db, user.id);
      setSessionCookie(req, res, token, user.role, user.email);

      if (isStaffRole(user.role, user.email)) {
        writeAuditLog(db, {
          actorId: user.id,
          actorRole: user.role,
          action: 'STAFF_LOGIN_SUCCESS',
          targetType: 'session',
          targetId: user.id,
          details: { email: user.email, ip: clientIp },
        });
      }

      res.json({
        token,
        user,
        wallet,
        permissions: isAuthorizedAdminEmail(user.email) ? ROLE_PERMISSIONS[user.role] : [],
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/auth/logout', (req: AuthedRequest, res) => {
    const authed = extractBearerUser(req);
    if (authed && req.sessionTokenHash) {
      db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(req.sessionTokenHash);
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res) => {
    try {
      enforceRateLimit(res, `chpw:${req.user!.id}`, 8, 60_000, 'Too many password update attempts');
      const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
      if (!currentPassword || !newPassword) {
        throw new ServiceError(400, 'Current password and new password are required.');
      }

      const row = db
        .prepare(`SELECT password_hash FROM users WHERE id = ?`)
        .get(req.user!.id) as { password_hash: string } | undefined;
      if (!row || !verifyPassword(currentPassword, row.password_hash)) {
        throw new ServiceError(401, 'Current password is incorrect.');
      }
      if (currentPassword === newPassword) {
        throw new ServiceError(400, 'New password must be different from your current password.');
      }

      const pwCheck = validatePasswordStrength(newPassword);
      if (!pwCheck.ok) {
        throw new ServiceError(400, pwCheck.reason || 'Please choose a stronger password.');
      }

      const nextHash = hashPassword(newPassword);
      db.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).run(nextHash, req.user!.id);

      let revokedOtherSessions = 0;
      if (req.sessionTokenHash) {
        const resDel = db
          .prepare(`DELETE FROM sessions WHERE user_id = ? AND token_hash != ?`)
          .run(req.user!.id, req.sessionTokenHash);
        revokedOtherSessions = Number(resDel.changes ?? 0);
      }

      writeAuditLog(db, {
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: 'PASSWORD_CHANGED',
        targetType: 'user',
        targetId: req.user!.id,
        details: { revokedOtherSessions },
      });

      res.json({ ok: true, revokedOtherSessions });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/auth/logout-other-sessions', requireAuth, (req: AuthedRequest, res) => {
    try {
      enforceRateLimit(res, `logout_other:${req.user!.id}`, 10, 60_000);
      const result = req.sessionTokenHash
        ? db
            .prepare(`DELETE FROM sessions WHERE user_id = ? AND token_hash != ?`)
            .run(req.user!.id, req.sessionTokenHash)
        : db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(req.user!.id);
      const revokedCount = Number(result.changes ?? 0);

      writeAuditLog(db, {
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: 'OTHER_SESSIONS_REVOKED',
        targetType: 'session',
        targetId: req.user!.id,
        details: { revokedCount },
      });

      res.json({ ok: true, revokedCount });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    const wallet = getCustomerWallet(db, user.id);
    const unreadRow = db
      .prepare(
        `SELECT COUNT(*) as cnt
         FROM notifications n
         LEFT JOIN notification_reads nr ON nr.notification_id = n.id AND nr.user_id = ?
         WHERE (n.user_id = ? AND n.is_read = 0)
            OR (n.user_id IS NULL AND nr.notification_id IS NULL)`
      )
      .get(user.id, user.id) as { cnt: number };

    res.json({
      user,
      wallet,
      permissions: isAuthorizedAdminEmail(user.email) ? ROLE_PERMISSIONS[user.role] : [],
      unreadNotifications: unreadRow.cnt,
    });
  });

  // Admin role is granted automatically upon registration/login of the authorized administrator email
  app.get('/api/admin/bootstrap-status', (_req, res) => {
    res.json({
      canClaim: false,
      envConfigured: false,
    });
  });

  app.post('/api/admin/claim', (_req, res) => {
    res.status(403).json({
      error: 'Admin setup claim is disabled. Register with the authorized administrator email to access Admin Console.',
    });
  });

  // Server-Side Quote (Food Cart + Zone Pricing)
  app.post('/api/cart/quote', (req, res) => {
    try {
      enforceRateLimit(res, `quote:${getClientIp(req)}`, 60, 60_000, 'Too many quote calculations');
      const items = Array.isArray(req.body?.items) ? req.body.items : [];
      const promoCode = req.body?.promoCode ? String(req.body.promoCode) : null;
      const deliveryZone = req.body?.deliveryZone ? String(req.body.deliveryZone) : null;
      const distanceKm = req.body?.distanceKm !== undefined ? Number(req.body.distanceKm) : null;
      const authedUser = extractBearerUser(req);
      const quote = calculateFoodOrderServerSide(
        db,
        items,
        promoCode,
        deliveryZone,
        distanceKm,
        false,
        authedUser?.id ?? null
      );
      res.json(quote);
    } catch (err) {
      handleError(res, err);
    }
  });

  // Server-Side Errand Delivery Fee Quote
  app.post('/api/errands/quote', (req, res) => {
    try {
      enforceRateLimit(res, `quote:${getClientIp(req)}`, 60, 60_000, 'Too many quote calculations');
      const pickupZone = sanitizeText(req.body?.pickupZone ?? 'Inside Campus', 80);
      const deliveryZone = sanitizeText(req.body?.deliveryZone ?? 'Hollywood', 80);
      const distanceKm = req.body?.distanceKm !== undefined ? Number(req.body.distanceKm) : null;
      const result = calculateDeliveryFeeServerSide(db, {
        originZone: pickupZone,
        destinationZone: deliveryZone,
        distanceKm,
        requireDistanceForOutside: false,
      });
      res.json(result);
    } catch (err) {
      handleError(res, err);
    }
  });

  // Shared Group Orders & Split Billing
  app.get('/api/group-orders/mine', requireAuth, (req: AuthedRequest, res) => {
    try {
      const groups = listUserGroupOrders(db, req.user!.id);
      res.json({ groups });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/group-orders', requireAuth, (req: AuthedRequest, res) => {
    try {
      enforceRateLimit(res, `grp_create:${req.user!.id}`, 10, 60_000, 'Too many group order creations');
      const group = createGroupOrder(db, req.user!, {
        title: req.body?.title,
        deliveryZone: req.body?.deliveryZone,
        block: req.body?.block,
        room: req.body?.room,
        splitMode: req.body?.splitMode,
        initialItems: Array.isArray(req.body?.initialItems) ? req.body.initialItems : undefined,
      });
      res.status(201).json({ group });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.get('/api/group-orders/:code', (req, res) => {
    try {
      enforceRateLimit(res, `grp_get:${getClientIp(req)}`, 60, 60_000);
      const group = getGroupOrderDetail(db, String(req.params.code ?? ''));
      res.json({ group });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/group-orders/:code/items', (req: AuthedRequest, res) => {
    try {
      const authed = extractBearerUser(req);
      enforceRateLimit(
        res,
        `grp_item:${authed?.id ?? getClientIp(req)}`,
        30,
        60_000,
        'Too many group cart updates'
      );
      const participantKey = authed
        ? authed.id
        : sanitizeText(req.body?.participantKey ?? '', 80);
      const participantName = authed
        ? authed.name
        : sanitizeText(req.body?.participantName ?? '', 60);

      const group = addGroupOrderItem(db, String(req.params.code ?? ''), {
        participantKey,
        participantName,
        participantColor: authed?.avatar_color,
        isAuthenticated: Boolean(authed),
        mealId: req.body?.mealId,
        quantity: req.body?.quantity !== undefined ? Number(req.body.quantity) : 1,
        sizeLabel: req.body?.sizeLabel,
        addonIds: Array.isArray(req.body?.addonIds) ? req.body.addonIds : [],
      });
      res.status(201).json({ group });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.patch('/api/group-orders/:code/items/:itemId', (req: AuthedRequest, res) => {
    try {
      const authed = extractBearerUser(req);
      enforceRateLimit(
        res,
        `grp_item:${authed?.id ?? getClientIp(req)}`,
        30,
        60_000,
        'Too many group cart updates'
      );
      const actorKey = authed
        ? authed.id
        : sanitizeText(req.body?.participantKey ?? '', 80);
      const group = updateGroupOrderItemQuantity(
        db,
        String(req.params.code ?? ''),
        String(req.params.itemId ?? ''),
        actorKey,
        authed?.id ?? null,
        Number(req.body?.quantity ?? 0)
      );
      res.json({ group });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.patch('/api/group-orders/:code/settings', requireAuth, (req: AuthedRequest, res) => {
    try {
      const group = updateGroupOrderSettings(db, String(req.params.code ?? ''), req.user!, {
        title: req.body?.title,
        deliveryZone: req.body?.deliveryZone,
        block: req.body?.block,
        room: req.body?.room,
        splitMode: req.body?.splitMode,
        status: req.body?.status,
      });
      res.json({ group });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.patch('/api/group-orders/:code/participants/paid', (req: AuthedRequest, res) => {
    try {
      const authed = extractBearerUser(req);
      const actorKey = authed
        ? authed.id
        : sanitizeText(req.body?.actorKey ?? '', 80);
      const group = setGroupParticipantPaidStatus(
        db,
        String(req.params.code ?? ''),
        sanitizeText(req.body?.participantKey ?? '', 80),
        actorKey,
        authed?.id ?? null,
        Boolean(req.body?.paid)
      );
      res.json({ group });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/group-orders/:code/checkout', requireAuth, (req: AuthedRequest, res) => {
    try {
      const result = checkoutGroupOrder(db, String(req.params.code ?? ''), req.user!, {
        deliveryZone: req.body?.deliveryZone,
        block: req.body?.block,
        room: req.body?.room,
        distanceKm: req.body?.distanceKm !== undefined ? Number(req.body.distanceKm) : null,
        contactPhone: req.body?.contactPhone,
        paymentMethod: req.body?.paymentMethod,
        promoCode: req.body?.promoCode,
      });
      const orderRow = result.order as Record<string, unknown>;
      res.status(201).json({
        group: result.group,
        order: {
          ...orderRow,
          items: safeParseJson(orderRow.items_json, []),
          status_history: safeParseJson(orderRow.status_history_json, []),
        },
        wallet: getCustomerWallet(db, req.user!.id),
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  // Customer Orders
  app.get('/api/orders', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare(`
        SELECT o.*,
          rp.id AS rp_id, rp.rider_code AS rp_code, rp.preferred_name AS rp_name,
          rp.phone AS rp_phone, rp.transport_mode AS rp_transport, rp.rating_avg AS rp_rating,
          rp.profile_photo_url AS rp_photo,
          rd.assignment_status AS rd_status,
          rr.id AS rider_review_id
        FROM orders o
        LEFT JOIN rider_profiles rp ON rp.id = o.assigned_rider_id
        LEFT JOIN rider_deliveries rd ON rd.order_id = o.id AND rd.assignment_status NOT IN ('DECLINED', 'TIMED_OUT', 'CANCELLED')
        LEFT JOIN rider_reviews rr ON rr.order_id = o.id AND rr.customer_id = o.user_id
        WHERE o.user_id = ?
        ORDER BY o.created_at DESC
        LIMIT 50
      `)
      .all(req.user!.id) as Array<Record<string, unknown>>;

    res.json({
      orders: rows.map((o) => {
        const {
          delivery_otp_hash: _otpHash,
          delivery_otp_plain: otpPlain,
          rp_id,
          rp_code,
          rp_name,
          rp_phone,
          rp_transport,
          rp_rating,
          rp_photo,
          rd_status,
          rider_review_id,
          ...rest
        } = o;
        const canShowOtp =
          typeof otpPlain === 'string' &&
          otpPlain.length === 4 &&
          o.status !== 'DELIVERED' &&
          o.status !== 'CANCELLED' &&
          Boolean(rp_id);

        return {
          ...rest,
          items: safeParseJson(o.items_json, []),
          errand_details: o.errand_details_json ? safeParseJson(o.errand_details_json, null) : null,
          status_history: safeParseJson(o.status_history_json, []),
          delivery_otp_plain: canShowOtp ? otpPlain : null,
          delivery_assignment_status: rd_status ? String(rd_status) : null,
          has_rated_rider: Boolean(rider_review_id),
          assigned_rider: rp_id
            ? {
                id: String(rp_id),
                rider_code: String(rp_code || ''),
                preferred_name: String(rp_name || ''),
                phone: String(rp_phone || ''),
                transport_mode: String(rp_transport || ''),
                rating_avg: Number(rp_rating || 5),
                profile_photo_url: String(rp_photo || ''),
              }
            : null,
        };
      }),
    });
  });

  app.post('/api/orders', requireAuth, (req: AuthedRequest, res) => {
    try {
      enforceRateLimit(res, `order_create:${req.user!.id}`, 12, 60_000, 'Too many orders placed too quickly');
      const order = createFoodOrder(db, req.user!, {
        items: req.body?.items,
        deliveryLocation: req.body?.deliveryLocation,
        deliveryZone: req.body?.deliveryZone,
        block: req.body?.block,
        room: req.body?.room,
        distanceKm: req.body?.distanceKm !== undefined ? Number(req.body.distanceKm) : null,
        contactPhone: req.body?.contactPhone,
        paymentMethod: req.body?.paymentMethod,
        promoCode: req.body?.promoCode,
      }) as Record<string, unknown>;

      res.status(201).json({
        order: {
          ...order,
          items: safeParseJson(order.items_json, []),
          status_history: safeParseJson(order.status_history_json, []),
        },
        wallet: getCustomerWallet(db, req.user!.id),
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/orders/errand', requireAuth, (req: AuthedRequest, res) => {
    try {
      enforceRateLimit(res, `order_create:${req.user!.id}`, 12, 60_000, 'Too many errand requests too quickly');
      const orderType = req.body?.orderType === 'shop_pickup' ? 'shop_pickup' : 'errand';
      const order = createErrandOrPickupOrder(db, req.user!, {
        orderType,
        serviceKind: req.body?.serviceKind,
        pickupZone: req.body?.pickupZone,
        pickupLocation: req.body?.pickupLocation,
        deliveryZone: req.body?.deliveryZone,
        block: req.body?.block,
        room: req.body?.room,
        deliveryLocation: req.body?.deliveryLocation,
        distanceKm: req.body?.distanceKm !== undefined ? Number(req.body.distanceKm) : null,
        itemDescription: req.body?.itemDescription,
        estimatedItemCost: req.body?.estimatedItemCost,
        contactPhone: req.body?.contactPhone,
        instructions: req.body?.instructions,
        scheduledTime: req.body?.scheduledTime,
        paymentMethod: req.body?.paymentMethod === 'CASH_ON_DELIVERY' ? 'CASH_ON_DELIVERY' : 'MPESA',
      }) as Record<string, unknown>;

      res.status(201).json({
        order: {
          ...order,
          items: [],
          errand_details: order.errand_details_json ? safeParseJson(order.errand_details_json, null) : null,
          status_history: safeParseJson(order.status_history_json, []),
        },
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/orders/:id/cancel', requireAuth, (req: AuthedRequest, res) => {
    try {
      const updated = advanceOrderStatus(db, req.user!, String(req.params.id), 'CANCELLED', 'Cancelled by customer');
      res.json({ order: updated });
    } catch (err) {
      handleError(res, err);
    }
  });

  // Rewards & Referrals
  app.get('/api/rewards', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    const wallet = getCustomerWallet(db, user.id);
    const transactions = db
      .prepare(`
        SELECT rt.*, o.order_number
        FROM reward_transactions rt
        LEFT JOIN orders o ON o.id = rt.order_id
        WHERE rt.customer_id = ?
        ORDER BY rt.created_at DESC
        LIMIT 50
      `)
      .all(user.id);

    const referrals = db
      .prepare(`
        SELECT u.id, u.name, u.created_at,
          (SELECT status FROM reward_transactions rt WHERE rt.referred_user_id = u.id AND rt.transaction_type = 'REFERRAL_EARN' LIMIT 1) as reward_status
        FROM users u
        WHERE u.referred_by_user_id = ?
        ORDER BY u.created_at DESC
      `)
      .all(user.id);

    const redeemedVouchers = db
      .prepare(`
        SELECT rt.notes, rt.created_at, pc.code, pc.discount_value, pc.min_order, pc.is_active
        FROM reward_transactions rt
        JOIN promo_codes pc ON rt.notes LIKE ('Voucher ' || pc.code || '%')
        WHERE rt.customer_id = ? AND rt.transaction_type = 'REDEEM'
        ORDER BY rt.created_at DESC
        LIMIT 20
      `)
      .all(user.id);

    res.json({
      wallet,
      referralCode: user.referral_code,
      referredByUserId: user.referred_by_user_id,
      transactions,
      referrals,
      redeemTiers: REWARD_REDEEM_TIERS,
      redeemedVouchers,
    });
  });

  app.post('/api/rewards/redeem', requireAuth, (req: AuthedRequest, res) => {
    try {
      enforceRateLimit(res, `redeem:${req.user!.id}`, 10, 60_000, 'Too many reward redemptions');
      const tierId = sanitizeText(req.body?.tierId ?? '', 30);
      const result = redeemPointsForVoucher(db, req.user!, tierId);
      res.status(201).json(result);
    } catch (err) {
      handleError(res, err);
    }
  });

  // Weekly Student Meal Planner
  app.get('/api/meal-plans', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare(`
        SELECT
          mp.*,
          m.name AS meal_name,
          m.base_price AS meal_base_price,
          m.is_student_deal AS meal_is_student_deal,
          m.deal_price AS meal_deal_price,
          m.image_url AS meal_image_url,
          m.category AS meal_category,
          m.kitchen_id AS kitchen_id,
          k.name AS kitchen_name
        FROM meal_plans mp
        JOIN meals m ON m.id = mp.meal_id
        JOIN kitchens k ON k.id = m.kitchen_id
        WHERE mp.user_id = ?
        ORDER BY mp.day_of_week ASC, mp.slot_type ASC
      `)
      .all(req.user!.id);
    res.json({ slots: rows });
  });

  app.put('/api/meal-plans/slot', requireAuth, (req: AuthedRequest, res) => {
    try {
      const dayOfWeek = Math.floor(Number(req.body?.dayOfWeek));
      const slotType = req.body?.slotType === 'DINNER' ? 'DINNER' : req.body?.slotType === 'LUNCH' ? 'LUNCH' : '';
      const mealId = sanitizeText(req.body?.mealId ?? '', 80);
      const sizeLabel = sanitizeText(req.body?.sizeLabel ?? 'Regular', 30) || 'Regular';
      const quantity = Math.max(1, Math.min(10, Math.floor(Number(req.body?.quantity) || 1)));
      const preferredTime = sanitizeText(req.body?.preferredTime ?? (slotType === 'LUNCH' ? '12:30' : '19:30'), 16);
      const deliveryZone = sanitizeText(req.body?.deliveryZone ?? req.user!.campus_location, 80) || 'Hollywood';
      const block = sanitizeText(req.body?.block ?? '', 30);
      const room = sanitizeText(req.body?.room ?? '', 30);
      const notes = sanitizeText(req.body?.notes ?? '', 180);

      if (!Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6) {
        throw new ServiceError(400, 'Day of week must be between Monday (0) and Sunday (6).');
      }
      if (!slotType) {
        throw new ServiceError(400, 'Slot type must be LUNCH or DINNER.');
      }
      const meal = db.prepare(`SELECT id, is_available FROM meals WHERE id = ?`).get(mealId) as
        | { id: string; is_available: number }
        | undefined;
      if (!meal) {
        throw new ServiceError(404, 'Selected meal was not found.');
      }

      const now = new Date().toISOString();
      const id = generateId('mp');

      db.prepare(`
        INSERT INTO meal_plans (
          id, user_id, day_of_week, slot_type, meal_id, size_label, quantity,
          preferred_time, delivery_zone, block, room, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, day_of_week, slot_type) DO UPDATE SET
          meal_id = excluded.meal_id,
          size_label = excluded.size_label,
          quantity = excluded.quantity,
          preferred_time = excluded.preferred_time,
          delivery_zone = excluded.delivery_zone,
          block = excluded.block,
          room = excluded.room,
          notes = excluded.notes,
          updated_at = excluded.updated_at
      `).run(
        id,
        req.user!.id,
        dayOfWeek,
        slotType,
        mealId,
        sizeLabel,
        quantity,
        preferredTime,
        deliveryZone,
        block,
        room,
        notes,
        now,
        now
      );

      const slots = db
        .prepare(`
          SELECT
            mp.*,
            m.name AS meal_name,
            m.base_price AS meal_base_price,
            m.is_student_deal AS meal_is_student_deal,
            m.deal_price AS meal_deal_price,
            m.image_url AS meal_image_url,
            m.category AS meal_category,
            m.kitchen_id AS kitchen_id,
            k.name AS kitchen_name
          FROM meal_plans mp
          JOIN meals m ON m.id = mp.meal_id
          JOIN kitchens k ON k.id = m.kitchen_id
          WHERE mp.user_id = ?
          ORDER BY mp.day_of_week ASC, mp.slot_type ASC
        `)
        .all(req.user!.id);

      res.json({ ok: true, slots });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.delete('/api/meal-plans/slot', requireAuth, (req: AuthedRequest, res) => {
    try {
      const dayOfWeek = Math.floor(Number(req.body?.dayOfWeek ?? req.query?.dayOfWeek));
      const slotType =
        (req.body?.slotType ?? req.query?.slotType) === 'DINNER' ? 'DINNER' : 'LUNCH';
      db.prepare(`DELETE FROM meal_plans WHERE user_id = ? AND day_of_week = ? AND slot_type = ?`).run(
        req.user!.id,
        dayOfWeek,
        slotType
      );
      const slots = db
        .prepare(`
          SELECT
            mp.*,
            m.name AS meal_name,
            m.base_price AS meal_base_price,
            m.is_student_deal AS meal_is_student_deal,
            m.deal_price AS meal_deal_price,
            m.image_url AS meal_image_url,
            m.category AS meal_category,
            m.kitchen_id AS kitchen_id,
            k.name AS kitchen_name
          FROM meal_plans mp
          JOIN meals m ON m.id = mp.meal_id
          JOIN kitchens k ON k.id = m.kitchen_id
          WHERE mp.user_id = ?
          ORDER BY mp.day_of_week ASC, mp.slot_type ASC
        `)
        .all(req.user!.id);
      res.json({ ok: true, slots });
    } catch (err) {
      handleError(res, err);
    }
  });

  // Explicit guard rejecting direct wallet modification attempts
  app.put('/api/rewards/wallet', requireAuth, (req: AuthedRequest, res) => {
    try {
      rejectBalanceTampering(db, req.user!, req.body ?? {});
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/referrals/apply', requireAuth, (req: AuthedRequest, res) => {
    try {
      enforceRateLimit(res, `referral:${req.user!.id}`, 10, 60_000);
      const result = applyReferralCode(db, req.user!, String(req.body?.referralCode ?? ''));
      res.json({ ok: true, referrerName: result.referrerName });
    } catch (err) {
      handleError(res, err);
    }
  });

  // Notifications
  app.get('/api/notifications', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare(`
        SELECT n.*,
          CASE WHEN n.user_id IS NULL THEN CASE WHEN nr.notification_id IS NOT NULL THEN 1 ELSE 0 END ELSE n.is_read END AS effective_is_read
        FROM notifications n
        LEFT JOIN notification_reads nr ON nr.notification_id = n.id AND nr.user_id = ?
        WHERE n.user_id = ? OR n.user_id IS NULL
        ORDER BY n.created_at DESC
        LIMIT 120
      `)
      .all(req.user!.id, req.user!.id) as Array<Record<string, unknown>>;

    const notifications = rows.map(({ effective_is_read, ...n }) => ({
      ...n,
      is_read: Boolean(effective_is_read),
    }));
    const unreadCount = notifications.reduce((sum, n) => sum + (n.is_read ? 0 : 1), 0);

    res.json({
      notifications,
      unreadCount,
      serverTime: new Date().toISOString(),
    });
  });

  app.post('/api/notifications/:id/read', requireAuth, (req: AuthedRequest, res) => {
    const notifId = sanitizeText(req.params.id, 80);
    const notif = db
      .prepare(`SELECT id, user_id FROM notifications WHERE id = ?`)
      .get(notifId) as { id: string; user_id: string | null } | undefined;

    if (notif) {
      if (notif.user_id === req.user!.id) {
        db.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`).run(
          notif.id,
          req.user!.id
        );
      } else if (notif.user_id === null) {
        db.prepare(
          `INSERT OR IGNORE INTO notification_reads (user_id, notification_id, read_at) VALUES (?, ?, ?)`
        ).run(req.user!.id, notif.id, new Date().toISOString());
      }
    }
    res.json({ ok: true });
  });

  app.post('/api/notifications/:id/unread', requireAuth, (req: AuthedRequest, res) => {
    const notifId = sanitizeText(req.params.id, 80);
    const notif = db
      .prepare(`SELECT id, user_id FROM notifications WHERE id = ?`)
      .get(notifId) as { id: string; user_id: string | null } | undefined;

    if (notif) {
      if (notif.user_id === req.user!.id) {
        db.prepare(`UPDATE notifications SET is_read = 0 WHERE id = ? AND user_id = ?`).run(
          notif.id,
          req.user!.id
        );
      } else if (notif.user_id === null) {
        db.prepare(
          `DELETE FROM notification_reads WHERE user_id = ? AND notification_id = ?`
        ).run(req.user!.id, notif.id);
      }
    }
    res.json({ ok: true });
  });

  app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
    const now = new Date().toISOString();
    db.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0`).run(req.user!.id);
    db.prepare(`
      INSERT OR IGNORE INTO notification_reads (user_id, notification_id, read_at)
      SELECT ?, id, ? FROM notifications WHERE user_id IS NULL
    `).run(req.user!.id, now);
    res.json({ ok: true });
  });

  app.delete('/api/notifications/clear-read', requireAuth, (req: AuthedRequest, res) => {
    const result = db
      .prepare(`DELETE FROM notifications WHERE user_id = ? AND is_read = 1`)
      .run(req.user!.id);
    res.json({ ok: true, cleared: Number(result.changes ?? 0) });
  });

  app.delete('/api/notifications/:id', requireAuth, (req: AuthedRequest, res) => {
    db.prepare(`DELETE FROM notifications WHERE id = ? AND user_id = ?`).run(
      sanitizeText(req.params.id, 80),
      req.user!.id
    );
    res.json({ ok: true });
  });

  // Native Web Push (VAPID) — zero-external-key alternative to FCM_SERVER_KEY
  app.get('/api/push/vapid-public-key', (req: AuthedRequest, res) => {
    try {
      const authedUser = extractBearerUser(req);
      const stats = getPushStatsForUser(db, authedUser?.id ?? null);
      res.json({
        supported: true,
        publicKey: stats.publicKey,
        deviceCount: stats.deviceCount,
        webPushEnabled: stats.webPushEnabled,
        totalRegisteredDevices: authedUser && isAuthorizedAdminEmail(authedUser.email) ? stats.totalRegisteredDevices : undefined,
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/push/subscribe', requireAuth, (req: AuthedRequest, res) => {
    try {
      const rl = checkRateLimit(`push_sub:${req.user!.id}`, 20, 60_000);
      if (!rl.allowed) {
        res.status(429).json({ error: `Too many push updates. Try again in ${rl.retryAfterSec}s.` });
        return;
      }
      const result = registerPushSubscription(db, req.user!.id, {
        endpoint: req.body?.endpoint,
        keys: req.body?.keys,
        userAgent: req.headers['user-agent'] || '',
      });
      res.json(result);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.delete('/api/push/unsubscribe', requireAuth, (req: AuthedRequest, res) => {
    try {
      const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : undefined;
      const result = removePushSubscription(db, req.user!.id, endpoint);
      res.json({ ok: true, ...result });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/push/test', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const rl = checkRateLimit(`push_test:${req.user!.id}`, 8, 60_000);
      if (!rl.allowed) {
        res.status(429).json({ error: `Please wait ${rl.retryAfterSec}s before sending another test alert.` });
        return;
      }
      const linkTab = req.user!.role === 'rider' ? 'rider_dashboard' : 'notifications';
      const nowClock = new Date().toLocaleTimeString('en-KE', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      const created = createNotification(db, {
        userId: req.user!.id,
        category: req.user!.role === 'rider' ? 'RIDER' : 'ACCOUNT',
        title: `Live Alert Verified · ${nowClock}`,
        message: `24/7 WebSocket stream, screen pop-up, audio chime, and device push pipeline verified for ${req.user!.name}.`,
        linkTab,
      });
      const pushResult = await sendWebPushToUser(db, req.user!.id, {
        title: created.title,
        body: created.message,
        url: `/?tab=${linkTab}`,
        tag: created.id,
        category: created.category,
      });
      res.json({
        ok: true,
        inAppSent: true,
        notification: created,
        webPushAttempted: pushResult.attempted,
        webPushDelivered: pushResult.delivered,
        webPushFailed: pushResult.failed,
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  // Profile, Saved Locations & Favourites
  app.get('/api/profile', requireAuth, (req: AuthedRequest, res) => {
    const userRow = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user!.id) as
      | Record<string, unknown>
      | undefined;
    if (!userRow) {
      res.status(404).json({ error: 'Account profile not found.' });
      return;
    }
    const locations = db.prepare(`SELECT * FROM saved_locations WHERE user_id = ?`).all(req.user!.id);
    const favRows = db.prepare(`SELECT meal_id FROM favourites WHERE user_id = ?`).all(req.user!.id) as Array<{
      meal_id: string;
    }>;

    res.json({
      user: mapUserRow(userRow),
      notificationPrefs: safeParseJson(userRow.notification_prefs_json, {}),
      paymentPref: String(userRow.payment_pref ?? 'MPESA'),
      locations,
      favouriteMealIds: favRows.map((f) => f.meal_id),
    });
  });

  app.patch('/api/profile', requireAuth, (req: AuthedRequest, res) => {
    try {
      const name = sanitizeText(req.body?.name, 80);
      const rawPhone = sanitizeText(req.body?.phone, 24);
      const campusLocation = sanitizeText(req.body?.campusLocation, 100);
      const paymentPref = req.body?.paymentPref === 'CASH_ON_DELIVERY' ? 'CASH_ON_DELIVERY' : 'MPESA';
      const prefs = req.body?.notificationPrefs;

      if (name.length < 2) throw new ServiceError(400, 'Name must be at least 2 characters.');
      const normalizedPhone = normalizeKenyanPhone(rawPhone);
      if (!normalizedPhone) throw new ServiceError(400, 'Please enter a valid Kenyan phone number (07XX or +2547XX).');

      const safePrefs = JSON.stringify({
        orders: Boolean(prefs?.orders ?? true),
        rewards: Boolean(prefs?.rewards ?? true),
        promotions: Boolean(prefs?.promotions ?? true),
      });

      db.prepare(`
        UPDATE users
        SET name = ?, phone = ?, campus_location = ?, payment_pref = ?, notification_prefs_json = ?
        WHERE id = ?
      `).run(name, normalizedPhone, campusLocation || req.user!.campus_location, paymentPref, safePrefs, req.user!.id);

      createNotification(db, {
        userId: req.user!.id,
        category: 'ACCOUNT',
        title: 'Your profile has been updated successfully.',
        message: 'Delivery preferences and campus settings saved.',
        linkTab: 'profile',
      });

      const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user!.id) as Record<string, unknown>;
      res.json({ user: mapUserRow(updated) });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/profile/locations', requireAuth, (req: AuthedRequest, res) => {
    try {
      const label = sanitizeText(req.body?.label, 40);
      const campusZone = sanitizeText(req.body?.campusZone, 80);
      const details = sanitizeText(req.body?.details, 140);
      if (label.length < 2 || details.length < 3) {
        throw new ServiceError(400, 'Please enter a label and drop-off details.');
      }
      const id = generateId('loc');
      db.prepare(`
        INSERT INTO saved_locations (id, user_id, label, campus_zone, details, is_default)
        VALUES (?, ?, ?, ?, ?, 0)
      `).run(id, req.user!.id, label, campusZone || CAMPUS_ZONES[0], details);
      res.status(201).json({ locations: db.prepare(`SELECT * FROM saved_locations WHERE user_id = ?`).all(req.user!.id) });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.delete('/api/profile/locations/:id', requireAuth, (req: AuthedRequest, res) => {
    db.prepare(`DELETE FROM saved_locations WHERE id = ? AND user_id = ?`).run(
      String(req.params.id),
      req.user!.id
    );
    res.json({ locations: db.prepare(`SELECT * FROM saved_locations WHERE user_id = ?`).all(req.user!.id) });
  });

  app.post('/api/favourites/toggle', requireAuth, (req: AuthedRequest, res) => {
    try {
      const mealId = sanitizeText(req.body?.mealId, 80);
      if (!mealId) throw new ServiceError(400, 'Meal ID is required.');
      const mealRow = db.prepare(`SELECT id FROM meals WHERE id = ?`).get(mealId);
      if (!mealRow) throw new ServiceError(404, 'Meal not found.');

      const exists = db
        .prepare(`SELECT 1 FROM favourites WHERE user_id = ? AND meal_id = ?`)
        .get(req.user!.id, mealId);
      if (exists) {
        db.prepare(`DELETE FROM favourites WHERE user_id = ? AND meal_id = ?`).run(req.user!.id, mealId);
      } else {
        db.prepare(`INSERT INTO favourites (user_id, meal_id, created_at) VALUES (?, ?, ?)`).run(
          req.user!.id,
          mealId,
          new Date().toISOString()
        );
      }
      const favRows = db.prepare(`SELECT meal_id FROM favourites WHERE user_id = ?`).all(req.user!.id) as Array<{
        meal_id: string;
      }>;
      res.json({ favouriteMealIds: favRows.map((f) => f.meal_id) });
    } catch (err) {
      handleError(res, err);
    }
  });

  // Reviews
  app.post('/api/reviews', requireAuth, (req: AuthedRequest, res) => {
    try {
      enforceRateLimit(res, `review:${req.user!.id}`, 10, 60_000, 'Too many review submissions');
      const mealId = sanitizeText(req.body?.mealId, 80) || null;
      const kitchenId = sanitizeText(req.body?.kitchenId, 80);
      const rating = Math.round(Number(req.body?.rating));
      const comment = sanitizeText(req.body?.comment, 350);

      if (!kitchenId || !Number.isFinite(rating) || rating < 1 || rating > 5 || comment.length < 4) {
        throw new ServiceError(400, 'Please select a 1–5 rating and write a short review.');
      }

      const kitchenRow = db.prepare(`SELECT id FROM kitchens WHERE id = ?`).get(kitchenId);
      if (!kitchenRow) throw new ServiceError(404, 'Kitchen not found.');

      if (mealId) {
        const mealRow = db.prepare(`SELECT id FROM meals WHERE id = ? AND kitchen_id = ?`).get(mealId, kitchenId);
        if (!mealRow) throw new ServiceError(404, 'Meal not found in this kitchen.');
      }

      const id = generateId('rev');
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO reviews (id, meal_id, kitchen_id, user_id, user_name, rating, comment, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, mealId, kitchenId, req.user!.id, req.user!.name, rating, comment, now);

      res.status(201).json({
        review: { id, meal_id: mealId, kitchen_id: kitchenId, user_id: req.user!.id, user_name: req.user!.name, rating, comment, created_at: now },
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  // Support Tickets
  app.get('/api/support', requireAuth, (req: AuthedRequest, res) => {
    const tickets = db
      .prepare(`SELECT * FROM support_tickets WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`)
      .all(req.user!.id);
    res.json({ tickets });
  });

  app.post('/api/support', requireAuth, (req: AuthedRequest, res) => {
    try {
      enforceRateLimit(res, `support:${req.user!.id}`, 6, 60_000, 'Too many support requests');
      const subject = sanitizeText(req.body?.subject, 120);
      const message = sanitizeText(req.body?.message, 600);
      const orderNumber = sanitizeText(req.body?.orderNumber ?? '', 30) || null;
      if (subject.length < 3 || message.length < 8) {
        throw new ServiceError(400, 'Please enter a subject and message describing your request.');
      }
      const id = generateId('sup');
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO support_tickets (id, user_id, order_number, subject, message, status, created_at)
        VALUES (?, ?, ?, ?, ?, 'OPEN', ?)
      `).run(id, req.user!.id, orderNumber, subject, message, now);
      res.status(201).json({ id, status: 'OPEN' });
    } catch (err) {
      handleError(res, err);
    }
  });

  // ===================== ADMIN DASHBOARD ROUTES (RBAC PROTECTED) =====================

  app.get('/api/admin/overview', requirePerm('view_overview'), (_req, res) => {
    const counts = db.prepare(`
      SELECT
        COUNT(*) AS totalOrders,
        SUM(CASE WHEN status NOT IN ('DELIVERED','CANCELLED') THEN 1 ELSE 0 END) AS pendingOrders,
        SUM(CASE WHEN status = 'DELIVERED' THEN 1 ELSE 0 END) AS completedOrders,
        SUM(CASE WHEN status = 'CANCELLED' THEN 1 ELSE 0 END) AS cancelledOrders,
        COALESCE(SUM(CASE WHEN status != 'CANCELLED' THEN total_amount ELSE 0 END), 0) AS totalSales,
        COALESCE(SUM(CASE WHEN payment_status IN ('PENDING','COD_DUE') AND status != 'CANCELLED' THEN total_amount ELSE 0 END), 0) AS pendingPayments
      FROM orders
    `).get();

    const customersRow = db.prepare(`SELECT COUNT(*) AS cnt FROM users WHERE role = 'customer'`).get() as {
      cnt: number;
    };
    const pendingRewardsRow = db
      .prepare(`SELECT COUNT(*) AS cnt FROM reward_transactions WHERE status = 'PENDING'`)
      .get() as { cnt: number };
    const issuedRow = db
      .prepare(`SELECT COALESCE(SUM(points), 0) AS pts FROM reward_transactions WHERE status = 'APPROVED' AND points > 0`)
      .get() as { pts: number };

    const popularMeals = db
      .prepare(`SELECT id, name, base_price, rating, review_count, image_url FROM meals ORDER BY review_count DESC LIMIT 5`)
      .all();
    const activeKitchens = db
      .prepare(`SELECT id, name, campus_area, rating, is_open FROM kitchens ORDER BY review_count DESC`)
      .all();
    const topRiders = getTopRidersLeaderboard(db, 8);

    res.json({
      stats: {
        ...(counts as Record<string, number>),
        activeCustomers: customersRow.cnt,
        pendingRewardApprovals: pendingRewardsRow.cnt,
        pointsIssued: issuedRow.pts,
      },
      popularMeals,
      activeKitchens,
      topRiders,
    });
  });

  app.get('/api/admin/analytics', requirePerm('view_overview'), (req, res) => {
    try {
      const days = Number(req.query.days ?? 14);
      res.json(getAdminAnalytics(db, days));
    } catch (err) {
      handleError(res, err);
    }
  });

  app.get('/api/admin/orders', requirePerm('manage_orders'), (_req, res) => {
    const rows = db.prepare(`
      SELECT o.*, u.name AS customer_name, u.email AS customer_email,
        rp.id AS rp_id, rp.rider_code AS rp_code, rp.preferred_name AS rp_name,
        rp.phone AS rp_phone, rp.transport_mode AS rp_transport, rp.rating_avg AS rp_rating,
        rd.assignment_status AS rd_status
      FROM orders o
      JOIN users u ON u.id = o.user_id
      LEFT JOIN rider_profiles rp ON rp.id = o.assigned_rider_id
      LEFT JOIN rider_deliveries rd ON rd.order_id = o.id AND rd.assignment_status NOT IN ('DECLINED', 'TIMED_OUT', 'CANCELLED')
      ORDER BY o.created_at DESC
      LIMIT 100
    `).all() as Array<Record<string, unknown>>;

    res.json({
      orders: rows.map((o) => {
        const {
          delivery_otp_plain: _otpPlain,
          delivery_otp_hash: _otpHash,
          rp_id,
          rp_code,
          rp_name,
          rp_phone,
          rp_transport,
          rp_rating,
          rd_status,
          ...rest
        } = o;
        return {
          ...rest,
          items: safeParseJson(o.items_json, []),
          errand_details: o.errand_details_json ? safeParseJson(o.errand_details_json, null) : null,
          status_history: safeParseJson(o.status_history_json, []),
          delivery_assignment_status: rd_status ? String(rd_status) : null,
          assigned_rider: rp_id
            ? {
                id: String(rp_id),
                rider_code: String(rp_code || ''),
                preferred_name: String(rp_name || ''),
                phone: String(rp_phone || ''),
                transport_mode: String(rp_transport || ''),
                rating_avg: Number(rp_rating || 5),
              }
            : null,
        };
      }),
    });
  });

  app.patch('/api/admin/orders/:id/status', requirePerm('manage_orders'), (req: AuthedRequest, res) => {
    try {
      const nextStatus = sanitizeText(req.body?.status, 40) as OrderStatus;
      const note = sanitizeText(req.body?.note ?? '', 180);
      const updated = advanceOrderStatus(db, req.user!, String(req.params.id), nextStatus, note);
      res.json({ order: updated });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.patch('/api/admin/orders/:id/payment', requirePerm('manage_orders'), (req: AuthedRequest, res) => {
    try {
      const orderId = sanitizeText(req.params.id, 60);
      const order = db
        .prepare(`SELECT id, user_id, order_number, order_type FROM orders WHERE id = ?`)
        .get(orderId) as { id: string; user_id: string; order_number: string; order_type: string } | undefined;
      if (!order) throw new ServiceError(404, 'Order not found.');

      const paymentStatus = sanitizeText(req.body?.paymentStatus, 20);
      if (!['PENDING', 'PAID', 'COD_DUE', 'FAILED', 'REFUNDED'].includes(paymentStatus)) {
        throw new ServiceError(400, 'Invalid payment status.');
      }
      db.prepare(`UPDATE orders SET payment_status = ?, updated_at = ? WHERE id = ?`).run(
        paymentStatus,
        new Date().toISOString(),
        orderId
      );
      writeAuditLog(db, {
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: 'PAYMENT_STATUS_UPDATED',
        targetType: 'order',
        targetId: orderId,
        details: { paymentStatus },
      });

      if (paymentStatus === 'PAID' || paymentStatus === 'REFUNDED' || paymentStatus === 'FAILED') {
        const category = order.order_type === 'food' ? 'ORDER' : 'ERRANDS';
        createNotification(db, {
          userId: order.user_id,
          category,
          title: `Payment update for ${order.order_number}: ${paymentStatus}`,
          message:
            paymentStatus === 'PAID'
              ? 'Your M-Pesa/cash payment has been verified by BellisTrips operations.'
              : paymentStatus === 'REFUNDED'
                ? 'A refund has been processed on your order.'
                : 'Payment verification failed. Contact 0748 088 655 if you need assistance.',
          linkTab: 'orders',
          linkRefId: order.id,
        });
      }

      emitRealtimeEvent('admins', 'order:updated', {
        orderId: order.id,
        orderNumber: order.order_number,
        orderType: order.order_type,
        paymentStatus,
      });
      emitRealtimeEvent({ userId: order.user_id }, 'order:updated', {
        orderId: order.id,
        orderNumber: order.order_number,
        orderType: order.order_type,
        paymentStatus,
      });

      res.json({ ok: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.get('/api/admin/customers', requirePerm('view_overview'), (_req, res) => {
    const users = db.prepare(`
      SELECT id, email, name, phone, campus_location, role, account_type, referral_code, created_at
      FROM users WHERE role IN ('customer', 'rider') ORDER BY created_at DESC LIMIT 120
    `).all() as Array<Record<string, unknown>>;

    const enriched = users.map((u) => {
      const wallet = getCustomerWallet(db, String(u.id));
      const ordRow = db.prepare(`SELECT COUNT(*) AS cnt FROM orders WHERE user_id = ?`).get(String(u.id)) as {
        cnt: number;
      };
      return {
        ...u,
        account_type: u.account_type === 'rider' ? 'rider' : 'client',
        wallet,
        orderCount: ordRow.cnt,
      };
    });

    res.json({ customers: enriched });
  });

  app.post('/api/admin/customers/:userId/notify', requirePerm('send_announcements'), (req: AuthedRequest, res) => {
    try {
      const targetUserId = sanitizeText(req.params.userId, 60);
      const title = sanitizeText(req.body?.title, 100);
      const message = sanitizeText(req.body?.message, 280);
      if (title.length < 3 || message.length < 5) {
        throw new ServiceError(400, 'Notification title and message are required.');
      }
      const userExists = db.prepare(`SELECT id, role FROM users WHERE id = ?`).get(targetUserId) as
        | { id: string; role: string }
        | undefined;
      if (!userExists) {
        throw new ServiceError(404, 'Customer or rider account not found.');
      }
      createNotification(db, {
        userId: targetUserId,
        category: userExists.role === 'rider' ? 'RIDER' : 'ACCOUNT',
        title,
        message,
        linkTab: userExists.role === 'rider' ? 'rider_dashboard' : 'notifications',
      });
      writeAuditLog(db, {
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: 'ADMIN_DIRECT_USER_ALERT',
        targetType: 'user',
        targetId: targetUserId,
        details: { title },
      });
      res.status(201).json({ ok: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.patch('/api/admin/kitchens/:id', requirePerm('manage_kitchens'), (req: AuthedRequest, res) => {
    try {
      const kitchenId = sanitizeText(req.params.id, 60);
      const exists = db
        .prepare(`SELECT id, name, is_open FROM kitchens WHERE id = ?`)
        .get(kitchenId) as { id: string; name: string; is_open: number } | undefined;
      if (!exists) throw new ServiceError(404, 'Kitchen not found.');

      const isOpen = req.body?.isOpen !== undefined ? (req.body.isOpen ? 1 : 0) : undefined;
      const deliveryFee = req.body?.deliveryFee !== undefined ? Math.max(0, Math.min(2000, Math.round(Number(req.body.deliveryFee)))) : undefined;
      if (isOpen !== undefined) {
        db.prepare(`UPDATE kitchens SET is_open = ? WHERE id = ?`).run(isOpen, kitchenId);
        if (isOpen !== exists.is_open) {
          createNotification(db, {
            userId: null,
            category: 'PROMOTIONS',
            title: `${exists.name} is now ${isOpen ? 'OPEN' : 'CLOSED'}`,
            message: isOpen
              ? `Fresh meals from ${exists.name} are now available for campus delivery!`
              : `${exists.name} has closed for now. Check back soon or explore open Egerton kitchens.`,
            linkTab: 'food',
          });
        }
      }
      if (deliveryFee !== undefined && Number.isFinite(deliveryFee)) {
        db.prepare(`UPDATE kitchens SET delivery_fee = ? WHERE id = ?`).run(deliveryFee, kitchenId);
      }
      writeAuditLog(db, {
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: 'KITCHEN_UPDATED',
        targetType: 'kitchen',
        targetId: kitchenId,
        details: { isOpen, deliveryFee },
      });
      emitRealtimeEvent('all', 'catalog:updated', { type: 'kitchen', kitchenId });
      res.json({ ok: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.patch('/api/admin/meals/:id', requirePerm('manage_meals'), (req: AuthedRequest, res) => {
    try {
      const mealId = sanitizeText(req.params.id, 80);
      const existing = db.prepare(`SELECT * FROM meals WHERE id = ?`).get(mealId) as Record<string, unknown> | undefined;
      if (!existing) throw new ServiceError(404, 'Meal not found.');

      const name = req.body?.name !== undefined ? sanitizeText(req.body.name, 80) : undefined;
      if (name !== undefined && name.length < 2) throw new ServiceError(400, 'Meal name must be at least 2 characters.');
      const category = req.body?.category !== undefined ? sanitizeText(req.body.category, 40) : undefined;
      const description = req.body?.description !== undefined ? sanitizeText(req.body.description, 260) : undefined;
      const prepTimeLabel = req.body?.prepTimeLabel !== undefined ? sanitizeText(req.body.prepTimeLabel, 30) : undefined;
      const isAvailable = req.body?.isAvailable !== undefined ? (req.body.isAvailable ? 1 : 0) : undefined;
      const isPopular = req.body?.isPopular !== undefined ? (req.body.isPopular ? 1 : 0) : undefined;
      const isFeatured = req.body?.isFeatured !== undefined ? (req.body.isFeatured ? 1 : 0) : undefined;
      const isStudentDeal = req.body?.isStudentDeal !== undefined ? (req.body.isStudentDeal ? 1 : 0) : undefined;
      const basePrice =
        req.body?.basePrice !== undefined
          ? Math.max(10, Math.min(20000, Math.round(Number(req.body.basePrice))))
          : undefined;
      const rawDealPrice =
        req.body?.dealPrice !== undefined
          ? req.body.dealPrice === null || req.body.dealPrice === ''
            ? null
            : Math.max(10, Math.min(20000, Math.round(Number(req.body.dealPrice))))
          : undefined;
      const rawImg = req.body?.imageUrl !== undefined ? sanitizeText(req.body.imageUrl, 240) : undefined;
      const imageUrl = rawImg && rawImg.startsWith('/images/') ? rawImg : undefined;

      db.prepare(`
        UPDATE meals SET
          name = COALESCE(?, name),
          category = COALESCE(?, category),
          description = COALESCE(?, description),
          prep_time_label = COALESCE(?, prep_time_label),
          base_price = COALESCE(?, base_price),
          image_url = COALESCE(?, image_url),
          is_available = COALESCE(?, is_available),
          is_popular = COALESCE(?, is_popular),
          is_featured = COALESCE(?, is_featured),
          is_student_deal = COALESCE(?, is_student_deal),
          deal_price = CASE WHEN ? THEN ? ELSE deal_price END
        WHERE id = ?
      `).run(
        name ?? null,
        category || null,
        description ?? null,
        prepTimeLabel || null,
        basePrice !== undefined && Number.isFinite(basePrice) ? basePrice : null,
        imageUrl ?? null,
        isAvailable ?? null,
        isPopular ?? null,
        isFeatured ?? null,
        isStudentDeal ?? null,
        rawDealPrice !== undefined ? 1 : 0,
        rawDealPrice ?? null,
        mealId
      );

      writeAuditLog(db, {
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: 'MEAL_UPDATED',
        targetType: 'meal',
        targetId: mealId,
        details: { name, isAvailable, basePrice, isStudentDeal },
      });
      emitRealtimeEvent('all', 'catalog:updated', { type: 'meal', mealId });
      res.json({ ok: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.delete('/api/admin/meals/:id', requirePerm('manage_meals'), (req: AuthedRequest, res) => {
    try {
      const mealId = sanitizeText(req.params.id, 80);
      const exists = db.prepare(`SELECT id, name FROM meals WHERE id = ?`).get(mealId) as
        | { id: string; name: string }
        | undefined;
      if (!exists) throw new ServiceError(404, 'Meal not found.');
      db.prepare(`DELETE FROM meal_plan_slots WHERE meal_id = ?`).run(mealId);
      db.prepare(`DELETE FROM meals WHERE id = ?`).run(mealId);
      writeAuditLog(db, {
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: 'MEAL_DELETED',
        targetType: 'meal',
        targetId: mealId,
        details: { name: exists.name },
      });
      emitRealtimeEvent('all', 'catalog:updated', { type: 'meal_deleted', mealId });
      res.json({ ok: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/admin/meals', requirePerm('manage_meals'), (req: AuthedRequest, res) => {
    try {
      const kitchenId = sanitizeText(req.body?.kitchenId, 60);
      const name = sanitizeText(req.body?.name, 80);
      const category = sanitizeText(req.body?.category, 40) || 'Fast Food';
      const description = sanitizeText(req.body?.description, 260) || 'Freshly prepared campus meal.';
      const basePrice = Math.max(10, Math.min(20000, Math.round(Number(req.body?.basePrice) || 100)));
      const rawImg = sanitizeText(req.body?.imageUrl, 240);
      const imageUrl = rawImg.startsWith('/images/') ? rawImg : '/images/food/beef_pilau.jpg';
      const prepTimeLabel = sanitizeText(req.body?.prepTimeLabel, 30) || '15-25 min';

      if (!kitchenId || name.length < 3) {
        throw new ServiceError(400, 'Kitchen and meal name are required.');
      }
      const kitchenExists = db.prepare(`SELECT id FROM kitchens WHERE id = ?`).get(kitchenId);
      if (!kitchenExists) throw new ServiceError(404, 'Kitchen not found.');

      const id = generateId('meal');
      const sizesJson = JSON.stringify([
        { label: 'Regular', delta: 0 },
        { label: 'Large', delta: 80 },
      ]);
      const addonsJson = JSON.stringify([
        { id: 'kachumbari', label: 'Extra Kachumbari', price: 30 },
        { id: 'sauce', label: 'Chilli Sauce', price: 20 },
      ]);

      db.prepare(`
        INSERT INTO meals (id, kitchen_id, name, category, description, base_price, image_url, is_available, is_featured, is_popular, is_bestseller, is_student_deal, deal_price, prep_time_label, rating, review_count, sizes_json, addons_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, 1, 0, 0, NULL, ?, 4.8, 1, ?, ?)
      `).run(id, kitchenId, name, category, description, basePrice, imageUrl, prepTimeLabel, sizesJson, addonsJson);

      writeAuditLog(db, {
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: 'MEAL_CREATED',
        targetType: 'meal',
        targetId: id,
        details: { name, basePrice, kitchenId },
      });

      emitRealtimeEvent('all', 'catalog:updated', { type: 'meal_created', mealId: id });
      res.status(201).json({ id });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.get('/api/admin/rewards', requirePerm('view_overview'), (req, res) => {
    const statusFilter = sanitizeText(req.query.status ?? '', 20);
    const search = sanitizeText(req.query.q ?? '', 80).toLowerCase();

    const rows = db.prepare(`
      SELECT
        rt.*,
        u.name AS customer_name,
        u.email AS customer_email,
        o.order_number,
        o.total_amount AS order_amount,
        o.payment_status AS order_payment_status,
        o.status AS order_status,
        o.created_at AS order_created_at,
        rev.name AS reviewer_name,
        (SELECT COUNT(*) FROM reward_transactions rt2 WHERE rt2.customer_id = rt.customer_id) AS customer_tx_count
      FROM reward_transactions rt
      JOIN users u ON u.id = rt.customer_id
      LEFT JOIN orders o ON o.id = rt.order_id
      LEFT JOIN users rev ON rev.id = rt.reviewed_by
      ORDER BY rt.created_at DESC
      LIMIT 150
    `).all() as Array<Record<string, unknown>>;

    const filtered = rows.filter((r) => {
      if (statusFilter && statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (search) {
        const hay = `${r.customer_name} ${r.customer_email} ${r.order_number ?? ''} ${r.transaction_id}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    res.json({ transactions: filtered });
  });

  app.post('/api/admin/rewards/:txId/review', requirePerm('approve_rewards'), (req: AuthedRequest, res) => {
    try {
      const decision = req.body?.decision === 'REJECTED' ? 'REJECTED' : 'APPROVED';
      const reason = sanitizeText(req.body?.reason ?? '', 240);
      const result = reviewRewardTransaction(db, {
        transactionId: String(req.params.txId),
        adminUser: req.user!,
        decision,
        reason,
      });
      res.json(result);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/admin/rewards/:txId/reverse', requirePerm('reverse_rewards'), (req: AuthedRequest, res) => {
    try {
      const reason = sanitizeText(req.body?.reason ?? '', 240);
      const result = reverseRewardTransaction(db, {
        transactionId: String(req.params.txId),
        adminUser: req.user!,
        reason,
      });
      res.json(result);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/admin/rewards/bulk-approve', requirePerm('approve_rewards'), (req: AuthedRequest, res) => {
    try {
      const txIds = Array.isArray(req.body?.transactionIds) ? (req.body.transactionIds as string[]) : [];
      let approved = 0;
      const skipped: string[] = [];
      for (const txId of txIds.slice(0, 25)) {
        try {
          reviewRewardTransaction(db, {
            transactionId: String(txId),
            adminUser: req.user!,
            decision: 'APPROVED',
            reason: 'Bulk verified by admin',
          });
          approved += 1;
        } catch {
          skipped.push(String(txId));
        }
      }
      res.json({ approved, skipped });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.get('/api/admin/promotions', requirePerm('view_overview'), (_req, res) => {
    res.json({
      promotions: db.prepare(`SELECT * FROM promotions ORDER BY created_at DESC`).all(),
      promoCodes: db.prepare(`SELECT * FROM promo_codes`).all(),
    });
  });

  app.post('/api/admin/promo-codes', requirePerm('manage_promotions'), (req: AuthedRequest, res) => {
    try {
      const code = sanitizeText(req.body?.code, 20).toUpperCase().replace(/[^A-Z0-9]/g, '');
      const discountType = req.body?.discountType === 'fixed' ? 'fixed' : 'percent';
      const rawVal = Math.round(Number(req.body?.discountValue));
      if (!Number.isFinite(rawVal) || rawVal < 1) {
        throw new ServiceError(400, 'Promo discount value must be at least 1.');
      }
      if (discountType === 'percent' && rawVal > 90) {
        throw new ServiceError(400, 'Percentage promo discount cannot exceed 90%.');
      }
      const discountValue = discountType === 'percent' ? rawVal : Math.min(5000, rawVal);
      const minOrder = Math.max(0, Math.round(Number(req.body?.minOrder) || 0));
      const description = sanitizeText(req.body?.description, 140) || `${discountValue} off`;
      if (code.length < 3) throw new ServiceError(400, 'Promo code must be at least 3 alphanumeric characters.');

      db.prepare(`
        INSERT OR REPLACE INTO promo_codes (code, discount_type, discount_value, min_order, is_active, description)
        VALUES (?, ?, ?, ?, 1, ?)
      `).run(code, discountType, discountValue, minOrder, description);

      writeAuditLog(db, {
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: 'PROMO_CODE_SAVED',
        targetType: 'promo_code',
        targetId: code,
        details: { discountType, discountValue, minOrder },
      });

      emitRealtimeEvent('all', 'catalog:updated', { type: 'promo_code', code });
      res.status(201).json({ promoCodes: db.prepare(`SELECT * FROM promo_codes`).all() });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.patch('/api/admin/promo-codes/:code', requirePerm('manage_promotions'), (req: AuthedRequest, res) => {
    const code = sanitizeText(req.params.code, 20).toUpperCase();
    const isActive = req.body?.isActive ? 1 : 0;
    db.prepare(`UPDATE promo_codes SET is_active = ? WHERE code = ?`).run(isActive, code);
    writeAuditLog(db, {
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: 'PROMO_CODE_TOGGLED',
      targetType: 'promo_code',
      targetId: code,
      details: { isActive },
    });
    emitRealtimeEvent('all', 'catalog:updated', { type: 'promo_code', code });
    res.json({ promoCodes: db.prepare(`SELECT * FROM promo_codes`).all() });
  });

  app.delete('/api/admin/promo-codes/:code', requirePerm('manage_promotions'), (req: AuthedRequest, res) => {
    const code = sanitizeText(req.params.code, 20).toUpperCase();
    db.prepare(`DELETE FROM promo_codes WHERE code = ?`).run(code);
    writeAuditLog(db, {
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: 'PROMO_CODE_DELETED',
      targetType: 'promo_code',
      targetId: code,
      details: {},
    });
    emitRealtimeEvent('all', 'catalog:updated', { type: 'promo_code', code });
    res.json({ promoCodes: db.prepare(`SELECT * FROM promo_codes`).all() });
  });

  app.post('/api/admin/promotions', requirePerm('manage_promotions'), (req: AuthedRequest, res) => {
    try {
      const title = sanitizeText(req.body?.title, 80);
      const subtitle = sanitizeText(req.body?.subtitle, 160);
      const badgeText = sanitizeText(req.body?.badgeText, 40) || 'Campus Special';
      const promoCode = sanitizeText(req.body?.promoCode ?? '', 20).toUpperCase() || null;
      const ctaLabel = sanitizeText(req.body?.ctaLabel, 30) || 'Order Now';
      const rawPromoImg = sanitizeText(req.body?.imageUrl, 240);
      const imageUrl = rawPromoImg.startsWith('/images/') ? rawPromoImg : '/images/food/hero_egerton_feast.jpg';

      if (title.length < 3 || subtitle.length < 5) {
        throw new ServiceError(400, 'Banner title and subtitle are required.');
      }

      const id = generateId('promo');
      db.prepare(`
        INSERT INTO promotions (id, title, subtitle, badge_text, promo_code, cta_label, image_url, is_active, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
      `).run(id, title, subtitle, badgeText, promoCode, ctaLabel, imageUrl, new Date().toISOString());

      writeAuditLog(db, {
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: 'PROMOTION_CREATED',
        targetType: 'promotion',
        targetId: id,
        details: { title, promoCode },
      });
      createNotification(db, {
        userId: null,
        category: 'PROMOTIONS',
        title,
        message: subtitle,
        linkTab: 'food',
        linkRefId: id,
      });
      emitRealtimeEvent('all', 'catalog:updated', { type: 'promotion', id });
      res.status(201).json({ promotions: db.prepare(`SELECT * FROM promotions ORDER BY created_at DESC`).all() });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.patch('/api/admin/promotions/:id', requirePerm('manage_promotions'), (req: AuthedRequest, res) => {
    const id = sanitizeText(req.params.id, 60);
    const isActive = req.body?.isActive ? 1 : 0;
    db.prepare(`UPDATE promotions SET is_active = ? WHERE id = ?`).run(isActive, id);
    writeAuditLog(db, {
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: 'PROMOTION_TOGGLED',
      targetType: 'promotion',
      targetId: id,
      details: { isActive },
    });
    emitRealtimeEvent('all', 'catalog:updated', { type: 'promotion', id });
    res.json({ promotions: db.prepare(`SELECT * FROM promotions ORDER BY created_at DESC`).all() });
  });

  app.delete('/api/admin/promotions/:id', requirePerm('manage_promotions'), (req: AuthedRequest, res) => {
    const id = sanitizeText(req.params.id, 60);
    db.prepare(`DELETE FROM promotions WHERE id = ?`).run(id);
    writeAuditLog(db, {
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: 'PROMOTION_DELETED',
      targetType: 'promotion',
      targetId: id,
      details: {},
    });
    emitRealtimeEvent('all', 'catalog:updated', { type: 'promotion', id });
    res.json({ promotions: db.prepare(`SELECT * FROM promotions ORDER BY created_at DESC`).all() });
  });

  app.get('/api/admin/reviews', requirePerm('view_overview'), (_req, res) => {
    const reviews = db.prepare(`
      SELECT r.*, k.name AS kitchen_name, m.name AS meal_name
      FROM reviews r
      LEFT JOIN kitchens k ON k.id = r.kitchen_id
      LEFT JOIN meals m ON m.id = r.meal_id
      ORDER BY r.created_at DESC
      LIMIT 60
    `).all();
    res.json({ reviews });
  });

  app.post('/api/admin/announcements', requirePerm('send_announcements'), (req: AuthedRequest, res) => {
    try {
      const title = sanitizeText(req.body?.title, 100);
      const message = sanitizeText(req.body?.message, 240);
      const category = req.body?.category === 'ORDER' ? 'ORDER' : 'PROMOTIONS';
      if (title.length < 3 || message.length < 5) {
        throw new ServiceError(400, 'Title and message are required.');
      }
      createNotification(db, {
        userId: null,
        category,
        title,
        message,
        linkTab: 'food',
      });
      writeAuditLog(db, {
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: 'ANNOUNCEMENT_BROADCAST',
        targetType: 'notification',
        targetId: 'broadcast',
        details: { title },
      });
      res.status(201).json({ ok: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.get('/api/admin/support', requirePerm('manage_support'), (_req, res) => {
    const tickets = db.prepare(`
      SELECT st.*, u.name AS customer_name, u.email AS customer_email
      FROM support_tickets st
      JOIN users u ON u.id = st.user_id
      ORDER BY st.created_at DESC
      LIMIT 50
    `).all();
    res.json({ tickets });
  });

  app.patch('/api/admin/support/:id', requirePerm('manage_support'), (req: AuthedRequest, res) => {
    const ticketId = sanitizeText(req.params.id, 60);
    const ticket = db
      .prepare(`SELECT id, user_id, subject FROM support_tickets WHERE id = ?`)
      .get(ticketId) as { id: string; user_id: string; subject: string } | undefined;
    const status = req.body?.status === 'RESOLVED' ? 'RESOLVED' : 'OPEN';
    const adminReply = sanitizeText(req.body?.adminReply ?? '', 400);
    db.prepare(`UPDATE support_tickets SET status = ? WHERE id = ?`).run(status, ticketId);
    writeAuditLog(db, {
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: 'SUPPORT_TICKET_UPDATED',
      targetType: 'support_ticket',
      targetId: ticketId,
      details: { status, hasReply: Boolean(adminReply) },
    });
    if (ticket && (status === 'RESOLVED' || adminReply.length >= 3)) {
      createNotification(db, {
        userId: ticket.user_id,
        category: 'ACCOUNT',
        title:
          status === 'RESOLVED'
            ? `Support ticket resolved: ${ticket.subject}`
            : `Support update: ${ticket.subject}`,
        message:
          adminReply ||
          'Our support team has marked your support ticket as resolved. Thank you for using BellisTrips!',
        linkTab: 'profile',
        linkRefId: ticket.id,
      });
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/staff', requirePerm('manage_staff'), (_req, res) => {
    const users = db
      .prepare(`SELECT id, email, name, phone, role, created_at FROM users ORDER BY created_at DESC LIMIT 100`)
      .all();
    res.json({ users, rolePermissions: ROLE_PERMISSIONS });
  });

  app.patch('/api/admin/staff/:userId/role', requirePerm('manage_staff'), (req: AuthedRequest, res) => {
    try {
      const targetUserId = sanitizeText(req.params.userId, 60);
      const targetUser = db
        .prepare(`SELECT id, email, role FROM users WHERE id = ?`)
        .get(targetUserId) as { id: string; email: string; role: UserRole } | undefined;
      if (!targetUser) throw new ServiceError(404, 'User not found.');

      const role = sanitizeText(req.body?.role, 30) as UserRole;
      if (!Object.keys(ROLE_PERMISSIONS).includes(role)) {
        throw new ServiceError(400, 'Invalid role.');
      }
      if (targetUser.role === 'rider' && role !== 'rider') {
        throw new ServiceError(409, 'Approved riders are managed in Rider Management (suspend or deactivate there).');
      }
      if (role === 'rider' && targetUser.role !== 'rider') {
        throw new ServiceError(409, 'Rider role is granted automatically upon approving a rider application.');
      }
      if (!isAuthorizedAdminEmail(targetUser.email) && role !== 'customer' && role !== 'rider') {
        throw new ServiceError(403, 'Admin privileges are strictly reserved for the designated administrator account.');
      }
      if (targetUserId === req.user!.id && role !== 'super_admin') {
        throw new ServiceError(400, 'Primary Administrator cannot demote themselves.');
      }
      db.prepare(`UPDATE users SET role = ? WHERE id = ?`).run(role, targetUserId);
      writeAuditLog(db, {
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: 'USER_ROLE_UPDATED',
        targetType: 'user',
        targetId: targetUserId,
        details: { role },
      });
      res.json({ ok: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.get('/api/admin/security-summary', requirePerm('view_audit_logs'), (_req, res) => {
    const nowIso = new Date().toISOString();
    db.prepare(`DELETE FROM sessions WHERE expires_at < ?`).run(nowIso);

    const activeRows = db.prepare(`
      SELECT s.user_id, s.expires_at, s.created_at, u.name, u.email, u.role
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      ORDER BY s.created_at DESC
      LIMIT 60
    `).all() as Array<{
      user_id: string;
      expires_at: string;
      created_at: string;
      name: string;
      email: string;
      role: UserRole;
    }>;

    const cutoff24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const suspiciousRow = db
      .prepare(`SELECT COUNT(*) AS cnt FROM audit_logs WHERE suspicious_flag = 1 AND created_at >= ?`)
      .get(cutoff24h) as { cnt: number };

    const staffSessionsCount = activeRows.filter((r) => isStaffRole(r.role, r.email)).length;
    const customerSessionsCount = activeRows.length - staffSessionsCount;

    res.json({
      activeSessions: activeRows.length,
      staffSessionsCount,
      customerSessionsCount,
      suspiciousLast24h: suspiciousRow.cnt,
      activeLockoutsCount: getActiveLockoutCount(),
      realtime: getRealtimeStats(),
      sessions: activeRows,
    });
  });

  app.post('/api/admin/sessions/revoke-user', requirePerm('manage_staff'), (req: AuthedRequest, res) => {
    try {
      const targetUserId = sanitizeText(req.body?.userId, 60);
      if (!targetUserId) throw new ServiceError(400, 'Target user ID is required.');
      if (targetUserId === req.user!.id) {
        const result = db
          .prepare(`DELETE FROM sessions WHERE user_id = ? AND token_hash != ?`)
          .run(targetUserId, req.sessionTokenHash ?? '');
        writeAuditLog(db, {
          actorId: req.user!.id,
          actorRole: req.user!.role,
          action: 'USER_OTHER_SESSIONS_REVOKED',
          targetType: 'session',
          targetId: targetUserId,
          details: { revokedCount: result.changes },
        });
        res.json({ ok: true, revokedCount: result.changes });
        return;
      }

      const result = db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(targetUserId);
      writeAuditLog(db, {
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: 'USER_SESSIONS_REVOKED',
        targetType: 'session',
        targetId: targetUserId,
        details: { revokedCount: result.changes },
      });
      res.json({ ok: true, revokedCount: result.changes });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/admin/sessions/revoke-all-staff', requirePerm('manage_staff'), (req: AuthedRequest, res) => {
    try {
      const result = db
        .prepare(`
          DELETE FROM sessions
          WHERE token_hash != ?
            AND user_id IN (SELECT id FROM users WHERE role NOT IN ('customer', 'rider'))
        `)
        .run(req.sessionTokenHash ?? '');

      writeAuditLog(db, {
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: 'ALL_STAFF_SESSIONS_REVOKED',
        targetType: 'session',
        targetId: 'staff_sessions',
        details: { revokedCount: result.changes },
        suspicious: true,
      });

      res.json({ ok: true, revokedCount: result.changes });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.get('/api/admin/audit-logs', requirePerm('view_audit_logs'), (_req, res) => {
    const logs = db
      .prepare(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 120`)
      .all() as Array<Record<string, unknown>>;
    res.json({
      logs: logs.map((l) => ({
        ...l,
        suspicious_flag: Boolean(l.suspicious_flag),
        details: safeParseJson(l.details_json, {}),
      })),
    });
  });

  app.get('/api/admin/settings', requirePerm('view_overview'), (_req, res) => {
    res.json({
      settings: db
        .prepare(
          `SELECT * FROM app_settings WHERE key NOT IN ('catalog_version', 'vapid_private_key', 'vapid_public_key') ORDER BY key ASC`
        )
        .all(),
    });
  });

  app.patch('/api/admin/settings', requirePerm('manage_settings'), (req: AuthedRequest, res) => {
    try {
      const key = sanitizeText(req.body?.key, 60);
      const value = sanitizeText(req.body?.value, 320);
      if (!key || !(ALLOWED_SETTING_KEYS as readonly string[]).includes(key)) {
        throw new ServiceError(400, 'Unsupported setting key.');
      }
      if (key === 'off_campus_per_km_rate') {
        const rate = Number(value);
        if (!Number.isFinite(rate) || rate < 10 || rate > 500) {
          throw new ServiceError(400, 'Per-KM rate must be between KSh 10 and KSh 500.');
        }
      }
      if (key === 'order_reward_points' || key === 'referral_reward_points') {
        const pts = Number(value);
        if (!Number.isFinite(pts) || pts < 0 || pts > 100) {
          throw new ServiceError(400, 'Reward points setting must be between 0 and 100.');
        }
      }
      if (
        key === 'rider_base_pay_inside_campus' ||
        key === 'rider_base_pay_njokerio_ahero' ||
        key === 'rider_base_pay_tatton'
      ) {
        const pay = Number(value);
        if (!Number.isFinite(pay) || pay < 10 || pay > 500) {
          throw new ServiceError(400, 'Rider base payout must be between KSh 10 and KSh 500.');
        }
      }
      if (key === 'rider_off_campus_share_percent') {
        const pct = Number(value);
        if (!Number.isFinite(pct) || pct < 20 || pct > 95) {
          throw new ServiceError(400, 'Off-campus rider fee share must be between 20% and 95%.');
        }
      }
      if (key === 'rider_offer_timeout_seconds') {
        const sec = Number(value);
        if (!Number.isFinite(sec) || sec < 30 || sec > 900) {
          throw new ServiceError(400, 'Assignment countdown must be between 30 and 900 seconds.');
        }
      }
      if (key === 'rider_min_age') {
        const minAge = Number(value);
        if (!Number.isFinite(minAge) || minAge < 16 || minAge > 25) {
          throw new ServiceError(400, 'Minimum rider age must be between 16 and 25.');
        }
      }
      db.prepare(`INSERT OR REPLACE INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)`).run(
        key,
        value,
        new Date().toISOString()
      );
      writeAuditLog(db, {
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: 'SETTING_UPDATED',
        targetType: 'setting',
        targetId: key,
        details: { value },
      });
      emitRealtimeEvent('all', 'catalog:updated', { type: 'setting', key });
      res.json({
        settings: db
          .prepare(
            `SELECT * FROM app_settings WHERE key NOT IN ('catalog_version', 'vapid_private_key', 'vapid_public_key') ORDER BY key ASC`
          )
          .all(),
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  // ===================== RIDER & RUNNER MANAGEMENT SYSTEM =====================

  app.get('/api/riders/recruitment-info', (_req, res) => {
    try {
      const publicTopRiders = getTopRidersLeaderboard(db, 6).map(
        ({ is_online: _omitOnline, ...publicFields }) => publicFields
      );
      res.json({
        settings: getRiderSettings(db),
        campusZones: CAMPUS_ZONES,
        egertonHostels: EGERTON_HOSTELS,
        topRiders: publicTopRiders,
        verifiedPaymentChannels: {
          summary: 'EQUITY BANK Account: 290404 or Lipa na M-Pesa Paybill 247247, Account No: 290404',
          equityBank: { bank: 'EQUITY BANK', accountNumber: '290404' },
          mpesaPaybill: { paybill: '247247', accountNumber: '290404' },
        },
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.get('/api/riders/application/me', requireAuth, (req: AuthedRequest, res) => {
    try {
      const application = getMyRiderApplication(db, req.user!.id);
      const riderProfile = getRiderProfileByUserId(db, req.user!.id);
      res.json({
        application,
        isApprovedRider: Boolean(riderProfile),
        riderAccountStatus: riderProfile ? String(riderProfile.account_status) : null,
        settings: getRiderSettings(db),
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.put('/api/riders/application/draft', requireAuth, (req: AuthedRequest, res) => {
    try {
      const application = saveRiderApplicationDraft(db, req.user!, req.body ?? {});
      res.json({ application });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/riders/application/submit', requireAuth, (req: AuthedRequest, res) => {
    try {
      const application = submitRiderApplication(db, req.user!, req.body ?? {});
      res.status(201).json({ application });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/riders/application/:id/resubmit', requireAuth, (req: AuthedRequest, res) => {
    try {
      const application = resubmitApplicantInfo(db, req.user!, String(req.params.id), req.body ?? {});
      res.json({ application });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/riders/application/:id/withdraw', requireAuth, (req: AuthedRequest, res) => {
    try {
      const application = withdrawRiderApplication(db, req.user!, String(req.params.id), req.body?.reason);
      res.json({ application });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/riders/documents', requireAuth, (req: AuthedRequest, res) => {
    try {
      enforceRateLimit(res, `rider_doc:${req.user!.id}`, 12, 60_000, 'Too many document uploads');
      const doc = saveRiderDocument(db, req.user!, {
        applicationId: String(req.body?.applicationId ?? ''),
        docType: req.body?.docType,
        fileName: String(req.body?.fileName ?? 'document'),
        dataUri: String(req.body?.dataUri ?? ''),
        expiresAt: req.body?.expiresAt ?? null,
      });
      res.status(201).json({ document: doc });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.get('/api/riders/documents/:id', requireAuth, (req: AuthedRequest, res) => {
    try {
      const file = readRiderDocumentFile(db, req.user!, String(req.params.id));
      const safeHeaderFileName = file.fileName.replace(/["\r\n\\;]/g, '_');
      res.setHeader('Content-Type', file.mimeType);
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.setHeader('Content-Disposition', `inline; filename="${safeHeaderFileName}"`);
      res.sendFile(file.filePath);
    } catch (err) {
      handleError(res, err);
    }
  });

  // Rider Operational Dashboard & Live Delivery Execution
  app.get('/api/rider/dashboard', requireRiderRecord, (req: AuthedRequest, res) => {
    try {
      const data = getRiderDashboardData(db, req.user!);
      res.json(data);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.patch('/api/rider/status', requireRiderRecord, (req: AuthedRequest, res) => {
    try {
      const result = setRiderOnlineStatus(db, req.user!, Boolean(req.body?.isOnline));
      res.json(result);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.patch('/api/rider/availability', requireRiderRecord, (req: AuthedRequest, res) => {
    try {
      const data = updateRiderAvailabilitySettings(db, req.user!, req.body ?? {});
      res.json(data);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/rider/deliveries/:id/respond', requireRiderRecord, (req: AuthedRequest, res) => {
    try {
      const action = req.body?.action === 'DECLINE' ? 'DECLINE' : 'ACCEPT';
      const delivery = riderRespondToDeliveryOffer(db, req.user!, String(req.params.id), action, req.body?.reason);
      res.json({ delivery });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/rider/deliveries/:id/stage', requireRiderRecord, (req: AuthedRequest, res) => {
    try {
      const stage = sanitizeText(req.body?.stage ?? '', 30) as
        | 'ARRIVED_PICKUP'
        | 'PICKED_UP'
        | 'ON_THE_WAY'
        | 'DELIVERED';
      if (!['ARRIVED_PICKUP', 'PICKED_UP', 'ON_THE_WAY', 'DELIVERED'].includes(stage)) {
        throw new ServiceError(400, 'Invalid delivery stage.');
      }
      const delivery = riderAdvanceDeliveryStage(
        db,
        req.user!,
        String(req.params.id),
        stage,
        req.body?.otpCode,
        req.body?.proofNote
      );
      res.json({ delivery });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/rider/incidents/:id/appeal', requireRiderRecord, (req: AuthedRequest, res) => {
    try {
      const result = riderAppealIncident(db, req.user!, String(req.params.id), String(req.body?.appealText ?? ''));
      res.json(result);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/rider/notifications/read-all', requireRiderRecord, (req: AuthedRequest, res) => {
    try {
      markRiderNotificationsRead(db, req.user!);
      res.json({ ok: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  // Customer Rating for Completed Rider Delivery
  app.post('/api/orders/:id/rate-rider', requireAuth, (req: AuthedRequest, res) => {
    try {
      const result = submitCustomerRiderReview(db, req.user!, String(req.params.id), {
        rating: Number(req.body?.rating),
        punctualityRating: req.body?.punctualityRating !== undefined ? Number(req.body.punctualityRating) : undefined,
        comment: req.body?.comment,
      });
      res.status(201).json(result);
    } catch (err) {
      handleError(res, err);
    }
  });

  // Admin Rider Management, Dispatch, Analytics & Ledger Payouts
  app.get('/api/admin/riders/overview', requirePerm('manage_riders'), (_req, res) => {
    try {
      res.json(getAdminRiderOverviewData(db));
    } catch (err) {
      handleError(res, err);
    }
  });

  app.get('/api/admin/riders/applications/:id/identity', requirePerm('manage_riders'), (req: AuthedRequest, res) => {
    try {
      const identity = adminGetApplicationIdentity(db, req.user!, String(req.params.id));
      res.json(identity);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/admin/riders/applications/:id/review', requirePerm('manage_riders'), (req: AuthedRequest, res) => {
    try {
      const result = adminReviewRiderApplication(db, req.user!, String(req.params.id), req.body ?? {});
      res.json(result);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/admin/riders/documents/:docId/verify', requirePerm('manage_riders'), (req: AuthedRequest, res) => {
    try {
      const status = req.body?.status === 'REJECTED' ? 'REJECTED' : 'VERIFIED';
      const result = adminVerifyRiderDocument(
        db,
        req.user!,
        String(req.params.docId),
        status,
        typeof req.body?.reason === 'string' ? req.body.reason : undefined
      );
      res.json(result);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/admin/riders/orders/:orderId/assign', requirePerm('manage_riders'), (req: AuthedRequest, res) => {
    try {
      const riderId = sanitizeText(req.body?.riderId ?? '', 60);
      if (!riderId) throw new ServiceError(400, 'Please select a rider.');
      const delivery = adminAssignOrderToRider(db, req.user!, String(req.params.orderId), riderId);
      res.status(201).json({ delivery });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/admin/riders/:riderId/manage', requirePerm('manage_riders'), (req: AuthedRequest, res) => {
    try {
      const result = adminManageRiderStatus(db, req.user!, String(req.params.riderId), req.body ?? {});
      res.json(result);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.patch('/api/admin/riders/incidents/:id/resolve', requirePerm('manage_riders'), (req: AuthedRequest, res) => {
    try {
      const status = req.body?.status === 'DISMISSED' ? 'DISMISSED' : 'RESOLVED';
      const result = adminResolveRiderIncident(
        db,
        req.user!,
        String(req.params.id),
        status,
        String(req.body?.resolutionNotes ?? '')
      );
      res.json(result);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/admin/riders/earnings/:txId/review', requirePerm('manage_riders'), (req: AuthedRequest, res) => {
    try {
      const action = req.body?.action === 'MARK_PAID' ? 'MARK_PAID' : 'APPROVE';
      const result = adminReviewRiderEarning(
        db,
        req.user!,
        String(req.params.txId),
        action,
        req.body?.paymentMethod,
        req.body?.paymentReference
      );
      res.json(result);
    } catch (err) {
      handleError(res, err);
    }
  });

  // Helper to check if a user has staff/admin access
  app.get('/api/staff/check', requireAuth, (req: AuthedRequest, res) => {
    res.json({
      isStaff: isStaffRole(req.user!.role, req.user!.email),
      role: req.user!.role,
    });
  });

  // Return clean JSON 404 for unknown API paths instead of falling through to SPA HTML
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Global fallback API error middleware to prevent unhandled errors from crashing or leaking HTML stacks
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    if (req.path.startsWith('/api/')) {
      handleError(res, err);
      return;
    }
    next(err);
  });

  const httpServer = http.createServer(app);
  const wss = attachRealtimeWebSocket(httpServer, db);
  let viteInstance: Awaited<ReturnType<typeof createViteServer>> | null = null;

  // Periodic background housekeeping for 10,000+ user operation: prune expired sessions
  const cleanupTimer = setInterval(() => {
    try {
      db.prepare(`DELETE FROM sessions WHERE expires_at < ?`).run(new Date().toISOString());
    } catch {
      // ignore background cleanup errors on shutdown
    }
  }, 30 * 60 * 1000);
  cleanupTimer.unref();

  // Vite / Static Frontend Serving
  if (process.env.NODE_ENV !== 'production') {
    viteInstance = await createViteServer({
      plugins: [
        {
          name: 'bellis-disable-vite-hmr-socket',
          enforce: 'post',
          transform(code, id) {
            if (
              id.endsWith('/vite/dist/client/client.mjs') ||
              id.endsWith('\\vite\\dist\\client\\client.mjs')
            ) {
              return code
                .replace(
                  'transport.connect(createHMRHandler(handleMessage));',
                  '/* HMR WebSocket disabled */'
                )
                .replace(
                  'else throw new SendBeforeConnectError("send was called before connect");',
                  'else return;'
                );
            }
          },
        },
      ],
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: false,
        ws: false,
        watch: process.env.DISABLE_HMR === 'true' ? null : undefined,
      },
      appType: 'spa',
    });
    app.use(viteInstance.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    clearInterval(cleanupTimer);
    const forceExit = setTimeout(() => process.exit(0), 1500);
    forceExit.unref();

    try {
      wss.close();
    } catch {
      // ignore ws close errors
    }

    httpServer.close(() => {
      try {
        db.close();
      } catch {
        // ignore db close errors
      }
      process.exit(0);
    });
    httpServer.closeAllConnections?.();

    try {
      await viteInstance?.close();
    } catch {
      // ignore close errors during shutdown
    }
  };

  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
  process.once('SIGHUP', shutdown);

  httpServer.on('error', (err) => {
    console.error('BellisTrips server failed to start:', err);
    process.exit(1);
  });

  httpServer.listen(PORT, HOST, () => {
    console.log(`BellisTrips server listening on http://${HOST}:${PORT}`);
  });
}

process.on('unhandledRejection', (reason) => {
  console.error('[BellisTrips Unhandled Rejection]', reason);
});

startServer().catch((err) => {
  console.error('BellisTrips startup error:', err);
  process.exit(1);
});
