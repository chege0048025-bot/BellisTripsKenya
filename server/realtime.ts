import type http from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { WebSocket, WebSocketServer } from 'ws';
import { generateId, hashSessionToken, isStaffRole, parseCookies } from './security.ts';
import type { UserRole } from './types.ts';

export type RealtimeEventType =
  | 'ws:connected'
  | 'ws:authenticated'
  | 'pong'
  | 'notification:created'
  | 'order:created'
  | 'order:updated'
  | 'catalog:updated'
  | 'security:alert'
  | 'group:updated'
  | 'rider:updated';

export type RealtimeTarget = 'all' | 'admins' | { userId: string | null };

interface ClientMeta {
  userId: string | null;
  role: UserRole | 'guest';
  isStaff: boolean;
  groupCode: string | null;
  isAlive: boolean;
}

const clientMetaMap = new Map<WebSocket, ClientMeta>();
let activeWss: WebSocketServer | null = null;

function safeSend(ws: WebSocket, data: unknown): void {
  if (ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(data));
  } catch {
    // Ignore transient closed-socket send errors
  }
}

export function emitRealtimeEvent(
  target: RealtimeTarget,
  type: RealtimeEventType,
  payload: Record<string, unknown>
): void {
  if (!activeWss) return;
  const envelope = {
    eventId: generateId('evt'),
    type,
    payload,
    timestamp: new Date().toISOString(),
  };

  for (const client of activeWss.clients) {
    if (client.readyState !== WebSocket.OPEN) continue;
    const meta = clientMetaMap.get(client);
    if (!meta) continue;

    if (target === 'all') {
      safeSend(client, envelope);
      continue;
    }
    if (target === 'admins') {
      if (meta.isStaff) safeSend(client, envelope);
      continue;
    }
    if (target.userId === null) {
      safeSend(client, envelope);
    } else if (meta.userId === target.userId) {
      safeSend(client, envelope);
    }
  }
}

export function emitGroupEvent(
  shareCode: string,
  type: 'group:updated',
  payload: Record<string, unknown>
): void {
  if (!activeWss) return;
  const normalizedCode = shareCode.trim().toUpperCase();
  if (!normalizedCode) return;

  const envelope = {
    eventId: generateId('evt'),
    type,
    payload,
    timestamp: new Date().toISOString(),
  };

  for (const client of activeWss.clients) {
    if (client.readyState !== WebSocket.OPEN) continue;
    const meta = clientMetaMap.get(client);
    if (meta?.groupCode === normalizedCode) {
      safeSend(client, envelope);
    }
  }
}

function authenticateToken(
  db: DatabaseSync,
  rawToken: unknown
): { userId: string; role: UserRole; isStaff: boolean } | null {
  if (typeof rawToken !== 'string' || !rawToken.trim()) return null;
  const tokenHash = hashSessionToken(rawToken.trim());
  if (!tokenHash) return null;

  const row = db
    .prepare(
      `
      SELECT s.expires_at, u.id, u.email, u.role
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?
    `
    )
    .get(tokenHash) as { expires_at: string; id: string; email: string; role: UserRole } | undefined;

  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(tokenHash);
    return null;
  }

  return {
    userId: row.id,
    role: row.role,
    isStaff: isStaffRole(row.role, row.email),
  };
}

function isSameOriginUpgrade(req: http.IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // Non-browser clients / CLI health checks
  const hostHeader = (req.headers['x-forwarded-host'] || req.headers.host || '')
    .toString()
    .split(',')[0]
    .trim();
  if (!hostHeader) return true;
  try {
    const parsedOrigin = new URL(origin);
    return parsedOrigin.host === hostHeader;
  } catch {
    return false;
  }
}

export function attachRealtimeWebSocket(
  httpServer: http.Server,
  db: DatabaseSync
): WebSocketServer {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 16 * 1024,
  });
  activeWss = wss;

  // Periodic server-side ping/pong liveness check for 24/7 socket stability
  const heartbeatTimer = setInterval(() => {
    for (const client of wss.clients) {
      const meta = clientMetaMap.get(client);
      if (!meta) continue;
      if (!meta.isAlive) {
        clientMetaMap.delete(client);
        try {
          client.terminate();
        } catch {
          // Ignore terminate error
        }
        continue;
      }
      meta.isAlive = false;
      try {
        client.ping();
      } catch {
        // Ignore transient ping error
      }
    }
  }, 30_000);
  heartbeatTimer.unref();

  wss.once('close', () => {
    clearInterval(heartbeatTimer);
  });

  // In development, Vite injects /@vite/client which opens a WebSocket using subprotocol
  // "vite-hmr" (or "vite-ping") on "/" even when HMR is disabled. Handle it on an isolated
  // silent shim so the browser handshake opens cleanly without touching port 24678 or
  // exposing BellisTrips realtime events.
  const isDev = process.env.NODE_ENV !== 'production';
  const viteShimWss = isDev
    ? new WebSocketServer({
        noServer: true,
        maxPayload: 4 * 1024,
        handleProtocols: (protocols) => {
          if (protocols.has('vite-hmr')) return 'vite-hmr';
          if (protocols.has('vite-ping')) return 'vite-ping';
          return false;
        },
      })
    : null;

  if (viteShimWss) {
    wss.once('close', () => {
      try {
        viteShimWss.close();
      } catch {
        // ignore close errors
      }
    });
  }

  httpServer.on('upgrade', (req, socket, head) => {
    const urlPath = (req.url || '').split('?')[0];

    if (urlPath === '/ws') {
      if (!isSameOriginUpgrade(req)) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
      return;
    }

    if (viteShimWss) {
      const rawProtocols = String(req.headers['sec-websocket-protocol'] || '')
        .split(',')
        .map((p) => p.trim().toLowerCase());
      const isViteHmr = rawProtocols.includes('vite-hmr');
      const isVitePing = rawProtocols.includes('vite-ping');

      if (isViteHmr || isVitePing) {
        if (!isSameOriginUpgrade(req)) {
          socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
          socket.destroy();
          return;
        }

        viteShimWss.handleUpgrade(req, socket, head, (ws) => {
          if (isVitePing) {
            const safetyClose = setTimeout(() => {
              if (ws.readyState === WebSocket.OPEN) {
                ws.close(1000);
              }
            }, 5000);
            safetyClose.unref();
            ws.once('close', () => clearTimeout(safetyClose));
            ws.on('error', () => {});
            return;
          }

          safeSend(ws, { type: 'connected' });
          ws.on('message', (raw) => {
            try {
              const msg = JSON.parse(raw.toString('utf8')) as { type?: string };
              if (msg?.type === 'ping') {
                safeSend(ws, { type: 'ping' });
              }
            } catch {
              // Ignore malformed frames on dev vite-hmr shim
            }
          });
          ws.on('error', () => {});
        });
        return;
      }
    }

    socket.destroy();
  });

  wss.on('connection', (ws, req: http.IncomingMessage) => {
    const cookies = parseCookies(req?.headers?.cookie);
    const cookieAuth = authenticateToken(db, cookies.bellis_session);

    clientMetaMap.set(ws, {
      userId: cookieAuth?.userId ?? null,
      role: cookieAuth?.role ?? 'guest',
      isStaff: cookieAuth?.isStaff ?? false,
      groupCode: null,
      isAlive: true,
    });

    ws.on('pong', () => {
      const meta = clientMetaMap.get(ws);
      if (meta) meta.isAlive = true;
    });

    safeSend(ws, {
      eventId: generateId('evt'),
      type: 'ws:connected',
      payload: {
        authenticated: Boolean(cookieAuth),
        userId: cookieAuth?.userId ?? null,
        role: cookieAuth?.role ?? 'guest',
        isStaff: cookieAuth?.isStaff ?? false,
      },
      timestamp: new Date().toISOString(),
    });

    ws.on('message', (raw) => {
      try {
        const meta = clientMetaMap.get(ws);
        if (meta) meta.isAlive = true;

        const msg = JSON.parse(raw.toString('utf8')) as {
          type?: string;
          token?: unknown;
          shareCode?: unknown;
        };
        if (!msg || typeof msg !== 'object') return;

        if (msg.type === 'ping') {
          safeSend(ws, {
            eventId: generateId('evt'),
            type: 'pong',
            payload: {},
            timestamp: new Date().toISOString(),
          });
          return;
        }

        if (msg.type === 'group:subscribe') {
          const code = typeof msg.shareCode === 'string' ? msg.shareCode.trim().toUpperCase().slice(0, 20) : '';
          const prev = clientMetaMap.get(ws) ?? {
            userId: null,
            role: 'guest' as const,
            isStaff: false,
            groupCode: null,
            isAlive: true,
          };
          clientMetaMap.set(ws, { ...prev, groupCode: code || null });
          return;
        }

        if (msg.type === 'group:unsubscribe') {
          const prev = clientMetaMap.get(ws);
          if (prev) clientMetaMap.set(ws, { ...prev, groupCode: null });
          return;
        }

        if (msg.type === 'auth') {
          const currentGroup = clientMetaMap.get(ws)?.groupCode ?? null;
          if (!msg.token) {
            clientMetaMap.set(ws, {
              userId: null,
              role: 'guest',
              isStaff: false,
              groupCode: currentGroup,
              isAlive: true,
            });
            safeSend(ws, {
              eventId: generateId('evt'),
              type: 'ws:authenticated',
              payload: { authenticated: false, userId: null, isStaff: false },
              timestamp: new Date().toISOString(),
            });
            return;
          }

          const verified = authenticateToken(db, msg.token);
          if (verified) {
            clientMetaMap.set(ws, { ...verified, groupCode: currentGroup, isAlive: true });
            safeSend(ws, {
              eventId: generateId('evt'),
              type: 'ws:authenticated',
              payload: {
                authenticated: true,
                userId: verified.userId,
                role: verified.role,
                isStaff: verified.isStaff,
              },
              timestamp: new Date().toISOString(),
            });
          } else {
            clientMetaMap.set(ws, {
              userId: null,
              role: 'guest',
              isStaff: false,
              groupCode: currentGroup,
              isAlive: true,
            });
            safeSend(ws, {
              eventId: generateId('evt'),
              type: 'ws:authenticated',
              payload: { authenticated: false, userId: null, isStaff: false },
              timestamp: new Date().toISOString(),
            });
          }
        }
      } catch {
        // Ignore malformed frames
      }
    });

    ws.on('close', () => {
      clientMetaMap.delete(ws);
    });
  });

  return wss;
}

export function getRealtimeStats(): { connectedClients: number; staffClients: number } {
  if (!activeWss) return { connectedClients: 0, staffClients: 0 };
  let connectedClients = 0;
  let staffClients = 0;
  for (const client of activeWss.clients) {
    if (client.readyState !== WebSocket.OPEN) continue;
    connectedClients += 1;
    if (clientMetaMap.get(client)?.isStaff) {
      staffClients += 1;
    }
  }
  return { connectedClients, staffClients };
}
