import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { PRIMARY_ADMIN_EMAIL, ROLE_PERMISSIONS } from './types.ts';
import type { AdminPermission, UserRole } from './types.ts';

export class ServiceError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');
let persistedSessionSecret: string | null = null;
let persistedPiiKey: string | null = null;

const HEX_PATTERN = /^[0-9a-f]+$/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const KENYAN_PHONE_PATTERN = /^(?:\+?254|0)(7\d{8}|1\d{8})$/;

const COMMON_WEAK_PASSWORDS = new Set([
  'password',
  'password1',
  'password123',
  '12345678',
  '123456789',
  '1234567890',
  'qwerty123',
  'qwertyui',
  'admin123',
  'admin1234',
  'bellistrips',
  'egerton1',
  'egerton123',
  'campus123',
  'letmein1',
  'welcome1',
]);

export function initSecuritySecrets(db: DatabaseSync, isMemory = false): void {
  if (isMemory) return;
  const now = new Date().toISOString();

  const ensureSecret = (key: 'session_secret' | 'rider_pii_key'): string => {
    const existing = db
      .prepare(`SELECT value FROM server_secrets WHERE key = ?`)
      .get(key) as { value: string } | undefined;
    if (existing?.value && existing.value.length >= 32) {
      return existing.value;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    db.prepare(`INSERT OR IGNORE INTO server_secrets (key, value, updated_at) VALUES (?, ?, ?)`).run(
      key,
      generated,
      now
    );
    const saved = db
      .prepare(`SELECT value FROM server_secrets WHERE key = ?`)
      .get(key) as { value: string } | undefined;
    return saved?.value || generated;
  };

  persistedSessionSecret = ensureSecret('session_secret');
  persistedPiiKey = ensureSecret('rider_pii_key');
}

export function resetRuntimeSecretsForTests(): void {
  persistedSessionSecret = null;
  persistedPiiKey = null;
}

function getSigningSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  return persistedSessionSecret || EPHEMERAL_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

const DUMMY_SCRYPT_SALT = 'bellistrips_timing_guard_v1';
const DUMMY_SCRYPT_HASH_BUF = crypto.scryptSync('BellisTripsDummyPass#2026', DUMMY_SCRYPT_SALT, 64);

export function verifyDummyPassword(password: string): void {
  const derived = crypto.scryptSync(password || 'dummy', DUMMY_SCRYPT_SALT, 64);
  crypto.timingSafeEqual(derived, DUMMY_SCRYPT_HASH_BUF);
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex || keyHex.length % 2 !== 0 || !HEX_PATTERN.test(keyHex)) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return cookies;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const eqIdx = pair.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = pair.slice(0, eqIdx).trim();
    const rawVal = pair.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(rawVal);
    } catch {
      cookies[key] = rawVal;
    }
  }
  return cookies;
}

export function timingSafeEqualStrings(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a).digest();
  const digestB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

export function generateSessionToken(): string {
  const raw = crypto.randomBytes(32).toString('hex');
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(raw).digest('hex');
  return `${raw}.${sig}`;
}

export function hashSessionToken(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [raw, sig] = parts;
  if (!raw || !sig || sig.length % 2 !== 0 || !HEX_PATTERN.test(sig)) return null;
  const expected = crypto.createHmac('sha256', getSigningSecret()).update(raw).digest('hex');
  const sigBuf = Buffer.from(sig, 'hex');
  const expBuf = Buffer.from(expected, 'hex');
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function isAuthorizedAdminEmail(email: string): boolean {
  return email.trim().toLowerCase() === PRIMARY_ADMIN_EMAIL;
}

export function hasPermission(role: UserRole, permission: AdminPermission): boolean {
  const perms = ROLE_PERMISSIONS[role] ?? [];
  return perms.includes(permission);
}

export function isStaffRole(role: UserRole, email?: string): boolean {
  if (email !== undefined && !isAuthorizedAdminEmail(email)) {
    return false;
  }
  return role !== 'customer' && role !== 'rider';
}

export function resolveNormalizedUserRole(email: string, storedRole: UserRole): UserRole {
  if (isAuthorizedAdminEmail(email)) {
    return 'super_admin';
  }
  if (storedRole === 'rider') {
    return 'rider';
  }
  return 'customer';
}

export function authorizeAdminAccess(
  user: { email: string; role: UserRole },
  permission?: AdminPermission
): boolean {
  if (!isAuthorizedAdminEmail(user.email)) return false;
  if (user.role !== 'super_admin' && !isStaffRole(user.role, user.email)) return false;
  if (!permission) return true;
  return hasPermission(user.role, permission);
}

function getPiiKey(): Buffer {
  const raw =
    (process.env.RIDER_PII_KEY && process.env.RIDER_PII_KEY.length >= 16 ? process.env.RIDER_PII_KEY : '') ||
    (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16 ? process.env.SESSION_SECRET : '') ||
    persistedPiiKey ||
    persistedSessionSecret ||
    EPHEMERAL_SECRET;
  return crypto.createHash('sha256').update(raw).digest();
}

export function encryptSensitiveValue(plain: string): string {
  const clean = plain.trim();
  if (!clean) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getPiiKey(), iv);
  const encrypted = Buffer.concat([cipher.update(clean, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}.${tag.toString('hex')}.${encrypted.toString('hex')}`;
}

export function decryptSensitiveValue(stored: string): string | null {
  if (!stored) return null;
  const parts = stored.split('.');
  if (parts.length !== 3) return null;
  try {
    const iv = Buffer.from(parts[0], 'hex');
    const tag = Buffer.from(parts[1], 'hex');
    const data = Buffer.from(parts[2], 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getPiiKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

export function maskSensitiveId(last4: string): string {
  const tail = last4.trim().slice(-4);
  return tail ? `••••${tail}` : 'Not provided';
}

export function generateDeliveryOtp(): string {
  return String(crypto.randomInt(1000, 10000));
}

export function hashDeliveryOtp(otp: string, deliveryId: string): string {
  return crypto.createHmac('sha256', getSigningSecret()).update(`${deliveryId}:${otp.trim()}`).digest('hex');
}

export function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function validateEmail(email: string): boolean {
  const trimmed = email.trim();
  if (trimmed.length < 5 || trimmed.length > 120) return false;
  if (/[\r\n\t\s]/.test(trimmed)) return false;
  return EMAIL_PATTERN.test(trimmed);
}

export function normalizeKenyanPhone(input: string): string | null {
  const cleaned = input.replace(/[\s\-()]/g, '');
  const match = KENYAN_PHONE_PATTERN.exec(cleaned);
  if (!match) return null;
  return `0${match[1]}`;
}

export function validatePasswordStrength(password: string): { ok: boolean; reason?: string } {
  if (typeof password !== 'string') {
    return { ok: false, reason: 'Password is required.' };
  }
  if (password.length < 8) {
    return { ok: false, reason: 'Password must be at least 8 characters long.' };
  }
  if (password.length > 128) {
    return { ok: false, reason: 'Password must not exceed 128 characters.' };
  }
  if (/^\s+$/.test(password)) {
    return { ok: false, reason: 'Password cannot be only spaces.' };
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return { ok: false, reason: 'Password must include at least one letter and one number.' };
  }
  if (COMMON_WEAK_PASSWORDS.has(password.toLowerCase())) {
    return { ok: false, reason: 'Please choose a stronger, less predictable password.' };
  }
  if (/^(.)\1+$/.test(password)) {
    return { ok: false, reason: 'Password cannot consist of a single repeated character.' };
  }
  return { ok: true };
}

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

export function generateOrderNumber(): string {
  const tsTail = Date.now().toString().slice(-4);
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `BT-${tsTail}${rand}`;
}

export function generateApplicationReference(): string {
  const yr = new Date().getFullYear();
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `BTR-${yr}-${rand}`;
}

export function generateRiderCode(): string {
  const num = crypto.randomInt(1000, 9999);
  const suffix = crypto.randomBytes(1).toString('hex').toUpperCase();
  return `RDR-${num}${suffix}`;
}

export function generateReferralCode(name: string): string {
  const clean = name.replace(/[^a-zA-Z]/g, '').toUpperCase().slice(0, 4) || 'BELL';
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `${clean}-${suffix}`;
}

export function generateGroupShareCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += alphabet[bytes[i] % alphabet.length];
  }
  return `GRP-${code}`;
}

// In-memory sliding-window rate limiter for sensitive auth & admin endpoints
const rateWindows = new Map<string, number[]>();

export function checkRateLimit(
  bucketKey: string,
  maxRequests = 15,
  windowMs = 60_000
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - windowMs;
  const existing = (rateWindows.get(bucketKey) ?? []).filter((ts) => ts > cutoff);
  if (existing.length >= maxRequests) {
    const oldest = existing[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    rateWindows.set(bucketKey, existing);
    return { allowed: false, retryAfterSec };
  }
  existing.push(now);
  rateWindows.set(bucketKey, existing);
  if (rateWindows.size > 5000) {
    for (const [k, list] of rateWindows.entries()) {
      if (list.every((ts) => ts <= cutoff)) {
        rateWindows.delete(k);
      }
    }
  }
  return { allowed: true, retryAfterSec: 0 };
}

// Failed login / passcode exponential lockout tracker
interface LockoutRecord {
  failures: number;
  lastFailureAt: number;
  lockedUntil: number;
}

const authLockouts = new Map<string, LockoutRecord>();
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;

export function checkAuthLockout(bucketKey: string): { locked: boolean; retryAfterSec: number } {
  const rec = authLockouts.get(bucketKey);
  if (!rec) return { locked: false, retryAfterSec: 0 };
  const now = Date.now();
  if (rec.lockedUntil > now) {
    return { locked: true, retryAfterSec: Math.max(1, Math.ceil((rec.lockedUntil - now) / 1000)) };
  }
  if (now - rec.lastFailureAt > LOCKOUT_WINDOW_MS) {
    authLockouts.delete(bucketKey);
  }
  return { locked: false, retryAfterSec: 0 };
}

export function recordFailedAuthAttempt(bucketKey: string): {
  failures: number;
  lockedUntil: number;
  justLocked: boolean;
} {
  const now = Date.now();
  const existing = authLockouts.get(bucketKey);
  const withinWindow = existing && now - existing.lastFailureAt <= LOCKOUT_WINDOW_MS;
  const failures = withinWindow ? existing.failures + 1 : 1;

  let lockedUntil = 0;
  let justLocked = false;
  if (failures >= 5) {
    const durationSec = Math.min(900, 30 * 2 ** (failures - 5));
    lockedUntil = now + durationSec * 1000;
    justLocked = failures === 5 || (existing?.lockedUntil ?? 0) <= now;
  }

  authLockouts.set(bucketKey, {
    failures,
    lastFailureAt: now,
    lockedUntil,
  });

  if (authLockouts.size > 5000) {
    for (const [k, r] of authLockouts.entries()) {
      if (r.lockedUntil <= now && now - r.lastFailureAt > LOCKOUT_WINDOW_MS) {
        authLockouts.delete(k);
      }
    }
  }

  return { failures, lockedUntil, justLocked };
}

export function clearFailedAuthAttempts(bucketKey: string): void {
  authLockouts.delete(bucketKey);
}

export function getActiveLockoutCount(): number {
  const now = Date.now();
  let count = 0;
  for (const r of authLockouts.values()) {
    if (r.lockedUntil > now) count += 1;
  }
  return count;
}
