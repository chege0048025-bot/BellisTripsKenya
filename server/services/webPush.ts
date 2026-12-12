import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { generateId, sanitizeText, ServiceError } from '../security.ts';

export interface VapidKeyPair {
  publicKey: string;
  privateKeyPem: string;
}

export interface WebPushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  category?: string;
  notificationId?: string;
  urgent?: boolean;
}

export interface StoredPushSubscription {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string;
  last_status: string;
  last_sent_at: string | null;
  created_at: string;
  updated_at: string;
}

const vapidCache = new WeakMap<DatabaseSync, VapidKeyPair>();

function toUrlSafeBase64(input: string): string {
  return input.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Any(input: string): Buffer {
  const normalized = input.trim().replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64');
}

export function getOrCreateVapidKeys(db: DatabaseSync): VapidKeyPair {
  const cached = vapidCache.get(db);
  if (cached) return cached;

  const envPub = process.env.VAPID_PUBLIC_KEY?.trim();
  const envPrivPem = process.env.VAPID_PRIVATE_KEY?.trim();
  if (envPub && envPrivPem && envPrivPem.includes('BEGIN PRIVATE KEY')) {
    const pair = { publicKey: toUrlSafeBase64(envPub), privateKeyPem: envPrivPem };
    vapidCache.set(db, pair);
    return pair;
  }

  const rows = db
    .prepare(`SELECT key, value FROM app_settings WHERE key IN ('vapid_public_key', 'vapid_private_key')`)
    .all() as Array<{ key: string; value: string }>;
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const storedPub = map.get('vapid_public_key');
  const storedPriv = map.get('vapid_private_key');

  if (storedPub && storedPriv) {
    const pair = { publicKey: storedPub, privateKeyPem: storedPriv };
    vapidCache.set(db, pair);
    return pair;
  }

  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  });

  const jwk = publicKey.export({ format: 'jwk' }) as { x?: string; y?: string };
  if (!jwk.x || !jwk.y) {
    throw new Error('Failed to export VAPID P-256 public key.');
  }
  const uncompressedPub = Buffer.concat([
    Buffer.from([0x04]),
    Buffer.from(jwk.x, 'base64url'),
    Buffer.from(jwk.y, 'base64url'),
  ]);
  const publicKeyB64 = uncompressedPub.toString('base64url');
  const privateKeyPem = privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();

  const now = new Date().toISOString();
  const upsert = db.prepare(`
    INSERT INTO app_settings (key, value, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `);
  upsert.run('vapid_public_key', publicKeyB64, now);
  upsert.run('vapid_private_key', privateKeyPem, now);

  const pair = { publicKey: publicKeyB64, privateKeyPem };
  vapidCache.set(db, pair);
  return pair;
}

export function buildVapidAuthorizationHeader(
  endpoint: string,
  vapid: VapidKeyPair,
  subject = 'mailto:dispatch@bellistrips.co.ke'
): string {
  const parsed = new URL(endpoint);
  const audience = `${parsed.protocol}//${parsed.host}`;
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;

  const headerB64 = Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })).toString('base64url');
  const payloadB64 = Buffer.from(
    JSON.stringify({ aud: audience, exp, sub: subject })
  ).toString('base64url');
  const signingInput = `${headerB64}.${payloadB64}`;

  const signature = crypto.sign('sha256', Buffer.from(signingInput), {
    key: vapid.privateKeyPem,
    dsaEncoding: 'ieee-p1363',
  });
  const jwt = `${signingInput}.${signature.toString('base64url')}`;
  return `vapid t=${jwt}, k=${vapid.publicKey}`;
}

export function encryptWebPushPayload(
  payload: WebPushPayload,
  p256dhKey: string,
  authKey: string
): Buffer {
  const uaPublic = fromBase64Any(p256dhKey);
  const authSecret = fromBase64Any(authKey);
  if (uaPublic.length !== 65 || uaPublic[0] !== 0x04) {
    throw new ServiceError(400, 'Invalid Web Push client p256dh public key.');
  }
  if (authSecret.length !== 16) {
    throw new ServiceError(400, 'Invalid Web Push client auth secret.');
  }

  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const sharedSecret = ecdh.computeSecret(uaPublic);
  const salt = crypto.randomBytes(16);

  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0', 'utf8'), uaPublic, asPublic]);
  const prk = Buffer.from(crypto.hkdfSync('sha256', sharedSecret, authSecret, keyInfo, 32));
  const cek = Buffer.from(
    crypto.hkdfSync('sha256', prk, salt, Buffer.from('Content-Encoding: aes128gcm\0', 'utf8'), 16)
  );
  const nonce = Buffer.from(
    crypto.hkdfSync('sha256', prk, salt, Buffer.from('Content-Encoding: nonce\0', 'utf8'), 12)
  );

  const plaintext = Buffer.concat([Buffer.from(JSON.stringify(payload), 'utf8'), Buffer.from([0x02])]);
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const header = Buffer.alloc(16 + 4 + 1 + asPublic.length);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header.writeUInt8(asPublic.length, 20);
  asPublic.copy(header, 21);

  return Buffer.concat([header, encrypted, authTag]);
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    (host.includes(':') &&
      (host === '::1' ||
        host === '::' ||
        host.startsWith('fe80:') ||
        host.startsWith('fc') ||
        host.startsWith('fd') ||
        host.startsWith('::ffff:')))
  ) {
    return true;
  }
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    ) {
      return true;
    }
  }
  return false;
}

function validatePushEndpoint(rawEndpoint: unknown): string {
  const cleaned = typeof rawEndpoint === 'string' ? rawEndpoint.trim() : '';
  if (!cleaned || cleaned.length > 1000) {
    throw new ServiceError(400, 'Valid push subscription endpoint URL is required.');
  }
  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    throw new ServiceError(400, 'Malformed push subscription endpoint URL.');
  }
  if (parsed.protocol !== 'https:') {
    throw new ServiceError(400, 'Push subscription endpoint must use HTTPS.');
  }
  if (parsed.username || parsed.password) {
    throw new ServiceError(400, 'Push subscription endpoint must not contain credentials.');
  }
  if (parsed.port && parsed.port !== '443') {
    throw new ServiceError(400, 'Push subscription endpoint must use standard HTTPS port 443.');
  }
  if (isPrivateOrLocalHostname(parsed.hostname)) {
    throw new ServiceError(400, 'Push subscription endpoint hostname is not permitted.');
  }
  return parsed.toString();
}

export function registerPushSubscription(
  db: DatabaseSync,
  userId: string,
  body: {
    endpoint?: unknown;
    keys?: { p256dh?: unknown; auth?: unknown };
    userAgent?: unknown;
  }
): { subscribed: boolean; deviceCount: number } {
  const endpoint = validatePushEndpoint(body?.endpoint);
  const rawP256dh = typeof body?.keys?.p256dh === 'string' ? body.keys.p256dh.trim() : '';
  const rawAuth = typeof body?.keys?.auth === 'string' ? body.keys.auth.trim() : '';

  if (fromBase64Any(rawP256dh).length !== 65 || fromBase64Any(rawAuth).length !== 16) {
    throw new ServiceError(400, 'Invalid Web Push subscription encryption keys.');
  }

  const ua = sanitizeText(typeof body?.userAgent === 'string' ? body.userAgent : '', 200);
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO push_subscriptions (
      id, user_id, endpoint, p256dh, auth, user_agent, last_status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)
    ON CONFLICT(endpoint) DO UPDATE SET
      user_id = excluded.user_id,
      p256dh = excluded.p256dh,
      auth = excluded.auth,
      user_agent = excluded.user_agent,
      last_status = 'ACTIVE',
      updated_at = excluded.updated_at
  `).run(generateId('psub'), userId, endpoint, rawP256dh, rawAuth, ua, now, now);

  const countRow = db
    .prepare(`SELECT COUNT(*) AS c FROM push_subscriptions WHERE user_id = ?`)
    .get(userId) as { c: number };

  if (countRow.c > 8) {
    db.prepare(`
      DELETE FROM push_subscriptions
      WHERE user_id = ? AND id NOT IN (
        SELECT id FROM push_subscriptions WHERE user_id = ? ORDER BY updated_at DESC LIMIT 8
      )
    `).run(userId, userId);
  }

  const finalCount = db
    .prepare(`SELECT COUNT(*) AS c FROM push_subscriptions WHERE user_id = ?`)
    .get(userId) as { c: number };

  return { subscribed: true, deviceCount: finalCount.c };
}

export function removePushSubscription(
  db: DatabaseSync,
  userId: string,
  endpoint?: string
): { deviceCount: number } {
  if (endpoint && endpoint.trim()) {
    db.prepare(`DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?`).run(
      userId,
      endpoint.trim()
    );
  } else {
    db.prepare(`DELETE FROM push_subscriptions WHERE user_id = ?`).run(userId);
  }
  const countRow = db
    .prepare(`SELECT COUNT(*) AS c FROM push_subscriptions WHERE user_id = ?`)
    .get(userId) as { c: number };
  return { deviceCount: countRow.c };
}

export function getPushStatsForUser(
  db: DatabaseSync,
  userId: string | null
): { publicKey: string; deviceCount: number; webPushEnabled: boolean; totalRegisteredDevices: number } {
  const vapid = getOrCreateVapidKeys(db);
  const enabledRow = db
    .prepare(`SELECT value FROM app_settings WHERE key = 'rider_notifications_web_push_enabled'`)
    .get() as { value: string } | undefined;
  const totalRow = db.prepare(`SELECT COUNT(*) AS c FROM push_subscriptions`).get() as { c: number };
  const userRow = userId
    ? (db.prepare(`SELECT COUNT(*) AS c FROM push_subscriptions WHERE user_id = ?`).get(userId) as {
        c: number;
      })
    : { c: 0 };

  return {
    publicKey: vapid.publicKey,
    deviceCount: userRow.c,
    webPushEnabled: enabledRow?.value !== 'false',
    totalRegisteredDevices: totalRow.c,
  };
}

export async function sendWebPushToUser(
  db: DatabaseSync,
  userId: string,
  payload: WebPushPayload
): Promise<{ attempted: number; delivered: number; failed: number }> {
  const subs = db
    .prepare(`SELECT * FROM push_subscriptions WHERE user_id = ?`)
    .all(userId) as unknown as StoredPushSubscription[];

  if (subs.length === 0) {
    return { attempted: 0, delivered: 0, failed: 0 };
  }

  const vapid = getOrCreateVapidKeys(db);
  let delivered = 0;
  let failed = 0;
  const now = new Date().toISOString();

  for (const sub of subs) {
    try {
      const body = encryptWebPushPayload(payload, sub.p256dh, sub.auth);
      const authHeader = buildVapidAuthorizationHeader(sub.endpoint, vapid);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      timer.unref?.();

      const resp = await fetch(sub.endpoint, {
        method: 'POST',
        redirect: 'error',
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Encoding': 'aes128gcm',
          TTL: '86400',
          Urgency: 'high',
          Authorization: authHeader,
        },
        body: new Uint8Array(body),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (resp.status >= 200 && resp.status < 300) {
        delivered += 1;
        db.prepare(`UPDATE push_subscriptions SET last_status = 'SENT', last_sent_at = ?, updated_at = ? WHERE id = ?`).run(
          now,
          now,
          sub.id
        );
      } else if (resp.status === 404 || resp.status === 410) {
        // Subscription revoked or expired by browser push service — clean up automatically
        failed += 1;
        db.prepare(`DELETE FROM push_subscriptions WHERE id = ?`).run(sub.id);
      } else {
        failed += 1;
        db.prepare(`UPDATE push_subscriptions SET last_status = ?, updated_at = ? WHERE id = ?`).run(
          `HTTP_${resp.status}`,
          now,
          sub.id
        );
      }
    } catch {
      failed += 1;
    }
  }

  return { attempted: subs.length, delivered, failed };
}
